/**
 * IndexedDB データアクセス層（PersonalKakeiboDB v3）
 * - すべてのデータを端末ローカルに保存
 * - カテゴリ削除時の「未分類」一括移行およびJSON復元は単一の readwrite トランザクションで原子的に実行
 * - v2 で定型明細ストア（templates）を追加
 * - v3 で固定費・定期収支ルールストア（recurring）を追加
 */

const DB_NAME = 'PersonalKakeiboDB';
const DB_VERSION = 3;

export const STORE_CATEGORIES = 'categories';
export const STORE_TRANSACTIONS = 'transactions';
export const STORE_TEMPLATES = 'templates';
export const STORE_RECURRING = 'recurring';

export const SYSTEM_CATEGORY_IDS = {
  expense: 'uncategorized_expense',
  income: 'uncategorized_income',
};

export class DbUnavailableError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'DbUnavailableError';
    this.cause = cause;
  }
}

/**
 * QuotaExceededError 判定
 */
export function isQuotaExceededError(err) {
  if (!err) return false;
  return (
    err.name === 'QuotaExceededError' ||
    err.code === 22 ||
    err.code === 1014 ||
    (err.cause && isQuotaExceededError(err.cause))
  );
}

/**
 * 初回起動時の初期カテゴリ定義（個人情報を含まない一般的なカテゴリのみ）
 */
export function getInitialSeedCategories() {
  return [
    // 支出カテゴリ
    { id: 'cat_exp_food_home', name: '食費(自炊)', type: 'expense', color: '#FF7272', iconId: 'chef', order: 1, isSystem: false },
    { id: 'cat_exp_food_out', name: '食費(外食)', type: 'expense', color: '#EA0069', iconId: 'pizza', order: 2, isSystem: false },
    { id: 'cat_exp_housing', name: '住居', type: 'expense', color: '#EA580C', iconId: 'home', order: 3, isSystem: false },
    { id: 'cat_exp_utilities', name: '水道光熱', type: 'expense', color: '#FDBA74', iconId: 'bolt', order: 4, isSystem: false },
    { id: 'cat_exp_daily', name: '日用品', type: 'expense', color: '#FDE047', iconId: 'shopping-bag', order: 5, isSystem: false },
    { id: 'cat_exp_social', name: '交際', type: 'expense', color: '#EC5B7E', iconId: 'users', order: 6, isSystem: false },
    { id: 'cat_exp_clothes', name: '美容・被服', type: 'expense', color: '#854D0E', iconId: 'shirt', order: 7, isSystem: false },
    { id: 'cat_exp_telecom', name: '通信', type: 'expense', color: '#00FF25', iconId: 'wifi', order: 8, isSystem: false },
    { id: 'cat_exp_subscription', name: 'サブスクリプション', type: 'expense', color: '#86EFAC', iconId: 'cloud', order: 9, isSystem: false },
    { id: 'cat_exp_entertainment', name: '娯楽', type: 'expense', color: '#6B21A8', iconId: 'film', order: 10, isSystem: false },
    { id: 'cat_exp_transport', name: '交通費', type: 'expense', color: '#2563EB', iconId: 'train', order: 11, isSystem: false },
    { id: 'cat_exp_medical', name: '医療', type: 'expense', color: '#FF8DD7', iconId: 'heart-pulse', order: 12, isSystem: false },
    { id: 'cat_exp_misc', name: '雑費', type: 'expense', color: '#333333', iconId: 'bell', order: 13, isSystem: false },
    { id: SYSTEM_CATEGORY_IDS.expense, name: '未分類', type: 'expense', color: '#64748B', iconId: 'tag', order: 9999, isSystem: true },
    // 収入カテゴリ
    { id: 'cat_inc_salary', name: '給与', type: 'income', color: '#10B981', iconId: 'briefcase', order: 1, isSystem: false },
    { id: 'cat_inc_bonus', name: '賞与', type: 'income', color: '#0EA5E9', iconId: 'gift', order: 2, isSystem: false },
    { id: 'cat_inc_side', name: '副業', type: 'income', color: '#F59E0B', iconId: 'laptop', order: 3, isSystem: false },
    { id: SYSTEM_CATEGORY_IDS.income, name: '未分類', type: 'income', color: '#64748B', iconId: 'tag', order: 9999, isSystem: true },
  ];
}

let dbPromise = null;
let onDataMutatedCallback = null;

/**
 * ユーザー操作による IndexedDB 書き込み完了時のフックを登録（GitHub 自動バックアップ用）
 * ※初回シード・復元・初期化では自動発火しない
 */
export function setOnDataMutated(callback) {
  onDataMutatedCallback = typeof callback === 'function' ? callback : null;
}

function notifyDataMutated() {
  if (onDataMutatedCallback) {
    try {
      onDataMutatedCallback();
    } catch (err) {
      console.error('[onDataMutated]', err);
    }
  }
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function transactionToPromise(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

/**
 * データベースを開く（初回起動時はスキーマ構築とシード投入を行う）
 * @returns {Promise<IDBDatabase>}
 */
export async function initDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = (async () => {
    if (typeof indexedDB === 'undefined') {
      throw new DbUnavailableError('このブラウザ環境ではIndexedDBが利用できません。');
    }

    const db = await new Promise((resolve, reject) => {
      let openRequest;
      try {
        openRequest = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (err) {
        reject(new DbUnavailableError('データベースの初期化に失敗しました。', err));
        return;
      }

      openRequest.onupgradeneeded = (event) => {
        const database = event.target.result;
        const tx = event.target.transaction;

        // categories ストア（既存レコードを消さず安全にスキーマ追加）
        let catStore;
        if (!database.objectStoreNames.contains(STORE_CATEGORIES)) {
          catStore = database.createObjectStore(STORE_CATEGORIES, { keyPath: 'id' });
        } else {
          catStore = tx.objectStore(STORE_CATEGORIES);
        }
        if (!catStore.indexNames.contains('type')) {
          catStore.createIndex('type', 'type', { unique: false });
        }
        if (!catStore.indexNames.contains('order')) {
          catStore.createIndex('order', 'order', { unique: false });
        }

        // transactions ストア
        let txStore;
        if (!database.objectStoreNames.contains(STORE_TRANSACTIONS)) {
          txStore = database.createObjectStore(STORE_TRANSACTIONS, { keyPath: 'id' });
        } else {
          txStore = tx.objectStore(STORE_TRANSACTIONS);
        }
        if (!txStore.indexNames.contains('date')) {
          txStore.createIndex('date', 'date', { unique: false });
        }
        if (!txStore.indexNames.contains('yearMonth')) {
          txStore.createIndex('yearMonth', 'yearMonth', { unique: false });
        }
        if (!txStore.indexNames.contains('fiscalYear')) {
          txStore.createIndex('fiscalYear', 'fiscalYear', { unique: false });
        }
        if (!txStore.indexNames.contains('categoryId')) {
          txStore.createIndex('categoryId', 'categoryId', { unique: false });
        }
        if (!txStore.indexNames.contains('type')) {
          txStore.createIndex('type', 'type', { unique: false });
        }

        // templates ストア（v2で追加：日付を持たない定型明細）
        let tplStore;
        if (!database.objectStoreNames.contains(STORE_TEMPLATES)) {
          tplStore = database.createObjectStore(STORE_TEMPLATES, { keyPath: 'id' });
        } else {
          tplStore = tx.objectStore(STORE_TEMPLATES);
        }
        if (!tplStore.indexNames.contains('type')) {
          tplStore.createIndex('type', 'type', { unique: false });
        }
        if (!tplStore.indexNames.contains('categoryId')) {
          tplStore.createIndex('categoryId', 'categoryId', { unique: false });
        }
        if (!tplStore.indexNames.contains('createdAt')) {
          tplStore.createIndex('createdAt', 'createdAt', { unique: false });
        }

        // recurring ストア（v3で追加：固定費・毎月の定期収支ルール）
        let recStore;
        if (!database.objectStoreNames.contains(STORE_RECURRING)) {
          recStore = database.createObjectStore(STORE_RECURRING, { keyPath: 'id' });
        } else {
          recStore = tx.objectStore(STORE_RECURRING);
        }
        if (!recStore.indexNames.contains('type')) {
          recStore.createIndex('type', 'type', { unique: false });
        }
        if (!recStore.indexNames.contains('categoryId')) {
          recStore.createIndex('categoryId', 'categoryId', { unique: false });
        }
        if (!recStore.indexNames.contains('dayOfMonth')) {
          recStore.createIndex('dayOfMonth', 'dayOfMonth', { unique: false });
        }
      };

      openRequest.onsuccess = () => resolve(openRequest.result);
      openRequest.onerror = () => {
        reject(
          new DbUnavailableError(
            'ローカルデータベースを開けませんでした。プライベートブラウジング等の制限を確認してください。',
            openRequest.error
          )
        );
      };
      openRequest.onblocked = () => {
        reject(
          new DbUnavailableError(
            '別のタブでデータベースが使用中のため更新できませんでした。他のタブを閉じて再読み込みしてください。'
          )
        );
      };
    });

    await seedInitialCategoriesIfEmpty(db);
    return db;
  })();

  try {
    return await dbPromise;
  } catch (err) {
    dbPromise = null;
    throw err;
  }
}

async function seedInitialCategoriesIfEmpty(db) {
  const countTx = db.transaction(STORE_CATEGORIES, 'readonly');
  const count = await requestToPromise(countTx.objectStore(STORE_CATEGORIES).count());
  if (count > 0) return;

  const writeTx = db.transaction(STORE_CATEGORIES, 'readwrite');
  const store = writeTx.objectStore(STORE_CATEGORIES);
  for (const cat of getInitialSeedCategories()) {
    store.put(cat);
  }
  await transactionToPromise(writeTx);
}

/**
 * 全カテゴリ取得
 */
export async function getAllCategories() {
  const db = await initDatabase();
  const tx = db.transaction(STORE_CATEGORIES, 'readonly');
  const rows = await requestToPromise(tx.objectStore(STORE_CATEGORIES).getAll());
  return rows.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ja'));
}

/**
 * 全トランザクション取得
 */
export async function getAllTransactions() {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TRANSACTIONS, 'readonly');
  return requestToPromise(tx.objectStore(STORE_TRANSACTIONS).getAll());
}

/**
 * 全定型明細取得
 */
export async function getAllTemplates() {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TEMPLATES, 'readonly');
  return requestToPromise(tx.objectStore(STORE_TEMPLATES).getAll());
}

/**
 * 全固定費・定期収支ルール取得
 */
export async function getAllRecurringRules() {
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECURRING, 'readonly');
  return requestToPromise(tx.objectStore(STORE_RECURRING).getAll());
}

/**
 * 固定費・定期収支ルール保存（新規・更新）
 */
export async function putRecurringRule(rule) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECURRING, 'readwrite');
  tx.objectStore(STORE_RECURRING).put(rule);
  await transactionToPromise(tx);
  notifyDataMutated();
  return rule;
}

/**
 * 固定費・定期収支ルール削除
 */
export async function removeRecurringRule(id) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECURRING, 'readwrite');
  tx.objectStore(STORE_RECURRING).delete(id);
  await transactionToPromise(tx);
  notifyDataMutated();
}

/**
 * 固定費ルールによる自動明細生成とルール更新を単一トランザクションで原子的に実行
 */
export async function applyRecurringTransactionsBatch(newTransactions, updatedRules) {
  if (!newTransactions.length && !updatedRules.length) return;
  const db = await initDatabase();
  const tx = db.transaction([STORE_TRANSACTIONS, STORE_RECURRING], 'readwrite');
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const recStore = tx.objectStore(STORE_RECURRING);

  for (const record of newTransactions) {
    txStore.put(record);
  }
  for (const rule of updatedRules) {
    recStore.put(rule);
  }

  await transactionToPromise(tx);
  if (newTransactions.length > 0) {
    notifyDataMutated();
  }
}

/**
 * 定型明細保存（新規・更新）
 */
export async function putTemplate(template) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TEMPLATES, 'readwrite');
  tx.objectStore(STORE_TEMPLATES).put(template);
  await transactionToPromise(tx);
  notifyDataMutated();
  return template;
}

/**
 * 複数定型明細の順序等を単一トランザクションで一括更新
 */
export async function putTemplatesBatch(templates) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TEMPLATES, 'readwrite');
  const store = tx.objectStore(STORE_TEMPLATES);
  for (const tpl of templates) {
    store.put(tpl);
  }
  await transactionToPromise(tx);
  notifyDataMutated();
}

/**
 * 定型明細を完全削除
 */
export async function removeTemplate(id) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TEMPLATES, 'readwrite');
  tx.objectStore(STORE_TEMPLATES).delete(id);
  await transactionToPromise(tx);
  notifyDataMutated();
}

/**
 * 定型明細をゴミ箱へ移動（ソフトデリート）
 */
export async function moveTemplateToTrash(id) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TEMPLATES, 'readwrite');
  const store = tx.objectStore(STORE_TEMPLATES);
  const item = await requestToPromise(store.get(id));
  if (!item) {
    tx.abort();
    throw new Error('対象の定型明細が見つかりません。');
  }
  const now = Date.now();
  const updated = { ...item, deletedAt: now, updatedAt: now };
  store.put(updated);
  await transactionToPromise(tx);
  notifyDataMutated();
  return updated;
}

/**
 * ゴミ箱の定型明細を復元
 */
export async function restoreTemplateFromTrash(id) {
  const db = await initDatabase();
  const tx = db.transaction([STORE_CATEGORIES, STORE_TEMPLATES], 'readwrite');
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const tplStore = tx.objectStore(STORE_TEMPLATES);

  const item = await requestToPromise(tplStore.get(id));
  if (!item) {
    tx.abort();
    throw new Error('復元対象の定型明細が見つかりません。');
  }

  const cat = await requestToPromise(catStore.get(item.categoryId));
  const fallbackId = SYSTEM_CATEGORY_IDS[item.type];
  const next = { ...item, updatedAt: Date.now() };
  delete next.deletedAt;

  if (!cat || cat.deletedAt || cat.type !== item.type) {
    if (cat && cat.deletedAt && cat.type === item.type) {
      next.previousCategoryId = cat.id;
    }
    next.categoryId = fallbackId;
  }

  tplStore.put(next);
  await transactionToPromise(tx);
  notifyDataMutated();
  return next;
}

/**
 * トランザクションのフラグ状態を更新
 */
export async function setTransactionFlagged(id, flagged) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
  const store = tx.objectStore(STORE_TRANSACTIONS);
  const item = await requestToPromise(store.get(id));
  if (!item) {
    tx.abort();
    throw new Error('対象の記録が見つかりません。');
  }
  const updated = { ...item, flagged: Boolean(flagged), updatedAt: Date.now() };
  if (!updated.flagged) delete updated.flagged;
  store.put(updated);
  await transactionToPromise(tx);
  notifyDataMutated();
  return updated;
}

/**
 * トランザクションの履歴表示削除フラグを更新（null で復元）
 */
export async function setTransactionHistoryDeleted(id, deletedAt) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
  const store = tx.objectStore(STORE_TRANSACTIONS);
  const item = await requestToPromise(store.get(id));
  if (!item) {
    tx.abort();
    throw new Error('対象の記録が見つかりません。');
  }
  const updated = { ...item, updatedAt: Date.now() };
  if (deletedAt) {
    updated.historyDeletedAt = deletedAt;
  } else {
    delete updated.historyDeletedAt;
  }
  store.put(updated);
  await transactionToPromise(tx);
  notifyDataMutated();
  return updated;
}

/**
 * トランザクション保存（新規・更新）
 */
export async function putTransaction(record) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
  tx.objectStore(STORE_TRANSACTIONS).put(record);
  await transactionToPromise(tx);
  notifyDataMutated();
  return record;
}

/**
 * トランザクション削除
 */
export async function removeTransaction(id) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
  tx.objectStore(STORE_TRANSACTIONS).delete(id);
  await transactionToPromise(tx);
  notifyDataMutated();
}

/**
 * カテゴリのお気に入り状態を更新
 */
export async function setCategoryFavorite(id, favorite) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_CATEGORIES, 'readwrite');
  const store = tx.objectStore(STORE_CATEGORIES);
  const item = await requestToPromise(store.get(id));
  if (!item) {
    tx.abort();
    throw new Error('対象のカテゴリが見つかりません。');
  }
  const updated = { ...item };
  if (favorite) {
    updated.favorite = true;
  } else {
    delete updated.favorite;
  }
  store.put(updated);
  await transactionToPromise(tx);
  notifyDataMutated();
  return updated;
}

/**
 * カテゴリ保存（新規・更新）
 */
export async function putCategory(category) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_CATEGORIES, 'readwrite');
  tx.objectStore(STORE_CATEGORIES).put(category);
  await transactionToPromise(tx);
  notifyDataMutated();
  return category;
}

/**
 * 複数カテゴリの順序等を単一トランザクションで一括更新
 */
export async function putCategoriesBatch(categories) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_CATEGORIES, 'readwrite');
  const store = tx.objectStore(STORE_CATEGORIES);
  for (const cat of categories) {
    store.put(cat);
  }
  await transactionToPromise(tx);
  notifyDataMutated();
}

/**
 * 指定カテゴリに紐付くアクティブなトランザクション件数を取得
 */
export async function countTransactionsByCategory(categoryId) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TRANSACTIONS, 'readonly');
  const index = tx.objectStore(STORE_TRANSACTIONS).index('categoryId');
  const rows = await requestToPromise(index.getAll(categoryId));
  return rows.filter((item) => !item.deletedAt).length;
}

/**
 * トランザクションをゴミ箱へ移動（ソフトデリート）
 */
export async function moveTransactionToTrash(id) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
  const store = tx.objectStore(STORE_TRANSACTIONS);
  const item = await requestToPromise(store.get(id));
  if (!item) {
    tx.abort();
    throw new Error('対象の記録が見つかりません。');
  }
  const now = Date.now();
  const updated = { ...item, deletedAt: now, updatedAt: now };
  store.put(updated);
  await transactionToPromise(tx);
  notifyDataMutated();
  return updated;
}

/**
 * ゴミ箱のトランザクションを復元（参照カテゴリが未存在またはゴミ箱中なら未分類へ安全に移行）
 */
export async function restoreTransactionFromTrash(id) {
  const db = await initDatabase();
  const tx = db.transaction([STORE_CATEGORIES, STORE_TRANSACTIONS], 'readwrite');
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);

  const item = await requestToPromise(txStore.get(id));
  if (!item) {
    tx.abort();
    throw new Error('復元対象の記録が見つかりません。');
  }

  const cat = await requestToPromise(catStore.get(item.categoryId));
  const fallbackId = SYSTEM_CATEGORY_IDS[item.type];
  const next = { ...item, updatedAt: Date.now() };
  delete next.deletedAt;

  if (!cat || cat.deletedAt || cat.type !== item.type) {
    if (cat && cat.deletedAt && cat.type === item.type) {
      next.previousCategoryId = cat.id;
    }
    next.categoryId = fallbackId;
  }

  txStore.put(next);
  await transactionToPromise(tx);
  notifyDataMutated();
  return next;
}

/**
 * カテゴリをゴミ箱へ移動し、紐付くトランザクション・定型明細・固定費ルールを同種別の「未分類」へ
 * 単一の IndexedDB readwrite トランザクション内で一括移行する（復元用に元カテゴリIDを保持）
 */
export async function moveCategoryToTrash(categoryId) {
  const db = await initDatabase();
  const tx = db.transaction(
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);

  const category = await requestToPromise(catStore.get(categoryId));
  if (!category) {
    tx.abort();
    throw new Error('削除対象のカテゴリが見つかりません。');
  }
  if (category.isSystem) {
    tx.abort();
    throw new Error('システム固定の「未分類」カテゴリは削除できません。');
  }

  const fallbackId = SYSTEM_CATEGORY_IDS[category.type];
  const fallbackCat = await requestToPromise(catStore.get(fallbackId));
  if (!fallbackCat) {
    tx.abort();
    throw new Error('移行先の「未分類」カテゴリが見つかりません。');
  }

  const index = txStore.index('categoryId');
  const linkedTransactions = await requestToPromise(index.getAll(categoryId));
  const tplIndex = tplStore.index('categoryId');
  const linkedTemplates = await requestToPromise(tplIndex.getAll(categoryId));
  const recIndex = recStore.index('categoryId');
  const linkedRecurring = await requestToPromise(recIndex.getAll(categoryId));
  const now = Date.now();
  let activeReassignedCount = 0;

  for (const item of linkedTransactions) {
    if (!item.deletedAt) activeReassignedCount += 1;
    txStore.put({
      ...item,
      categoryId: fallbackId,
      previousCategoryId: categoryId,
      updatedAt: now,
    });
  }

  for (const tpl of linkedTemplates) {
    tplStore.put({
      ...tpl,
      categoryId: fallbackId,
      previousCategoryId: categoryId,
      updatedAt: now,
    });
  }

  for (const rec of linkedRecurring) {
    recStore.put({
      ...rec,
      categoryId: fallbackId,
      previousCategoryId: categoryId,
      updatedAt: now,
    });
  }

  catStore.put({
    ...category,
    deletedAt: now,
  });
  await transactionToPromise(tx);
  notifyDataMutated();

  return {
    trashedCategory: category,
    reassignedCount: activeReassignedCount,
    fallbackCategoryId: fallbackId,
  };
}

/**
 * ゴミ箱のカテゴリを復元し、一時的に未分類へ移していた記録・定型明細・固定費ルールも元のカテゴリへ戻す
 */
export async function restoreCategoryFromTrash(categoryId) {
  const db = await initDatabase();
  const tx = db.transaction(
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);

  const category = await requestToPromise(catStore.get(categoryId));
  if (!category) {
    tx.abort();
    throw new Error('復元対象のカテゴリが見つかりません。');
  }

  const restoredCat = { ...category };
  delete restoredCat.deletedAt;
  catStore.put(restoredCat);

  const fallbackId = SYSTEM_CATEGORY_IDS[category.type];
  const [allTxs, allTpls, allRecs] = await Promise.all([
    requestToPromise(txStore.getAll()),
    requestToPromise(tplStore.getAll()),
    requestToPromise(recStore.getAll()),
  ]);
  const now = Date.now();
  let restoredTxCount = 0;

  for (const item of allTxs) {
    if (
      item.previousCategoryId === categoryId &&
      item.categoryId === fallbackId &&
      item.type === category.type
    ) {
      const updated = {
        ...item,
        categoryId,
        updatedAt: now,
      };
      delete updated.previousCategoryId;
      txStore.put(updated);
      if (!item.deletedAt) restoredTxCount += 1;
    }
  }

  for (const tpl of allTpls) {
    if (
      tpl.previousCategoryId === categoryId &&
      tpl.categoryId === fallbackId &&
      tpl.type === category.type
    ) {
      const updated = {
        ...tpl,
        categoryId,
        updatedAt: now,
      };
      delete updated.previousCategoryId;
      tplStore.put(updated);
    }
  }

  for (const rec of allRecs) {
    if (
      rec.previousCategoryId === categoryId &&
      rec.categoryId === fallbackId &&
      rec.type === category.type
    ) {
      const updated = {
        ...rec,
        categoryId,
        updatedAt: now,
      };
      delete updated.previousCategoryId;
      recStore.put(updated);
    }
  }

  await transactionToPromise(tx);
  notifyDataMutated();
  return { category: restoredCat, restoredTxCount };
}

/**
 * カテゴリを完全削除する（単一の IndexedDB readwrite トランザクション）
 */
export async function permanentlyDeleteCategory(categoryId) {
  const db = await initDatabase();
  const tx = db.transaction(
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);

  const category = await requestToPromise(catStore.get(categoryId));
  if (!category) {
    tx.abort();
    throw new Error('完全削除対象のカテゴリが見つかりません。');
  }
  if (category.isSystem) {
    tx.abort();
    throw new Error('システム固定の「未分類」カテゴリは削除できません。');
  }

  const fallbackId = SYSTEM_CATEGORY_IDS[category.type];
  const [allTxs, allTpls, allRecs] = await Promise.all([
    requestToPromise(txStore.getAll()),
    requestToPromise(tplStore.getAll()),
    requestToPromise(recStore.getAll()),
  ]);
  const now = Date.now();

  for (const item of allTxs) {
    if (item.categoryId === categoryId || item.previousCategoryId === categoryId) {
      const updated = { ...item, updatedAt: now };
      if (updated.categoryId === categoryId) {
        updated.categoryId = fallbackId;
      }
      if (updated.previousCategoryId === categoryId) {
        delete updated.previousCategoryId;
      }
      txStore.put(updated);
    }
  }

  for (const tpl of allTpls) {
    if (tpl.categoryId === categoryId || tpl.previousCategoryId === categoryId) {
      const updated = { ...tpl, updatedAt: now };
      if (updated.categoryId === categoryId) {
        updated.categoryId = fallbackId;
      }
      if (updated.previousCategoryId === categoryId) {
        delete updated.previousCategoryId;
      }
      tplStore.put(updated);
    }
  }

  for (const rec of allRecs) {
    if (rec.categoryId === categoryId || rec.previousCategoryId === categoryId) {
      const updated = { ...rec, updatedAt: now };
      if (updated.categoryId === categoryId) {
        updated.categoryId = fallbackId;
      }
      if (updated.previousCategoryId === categoryId) {
        delete updated.previousCategoryId;
      }
      recStore.put(updated);
    }
  }

  catStore.delete(categoryId);
  await transactionToPromise(tx);
  notifyDataMutated();
}

/**
 * 指定年度のアクティブなトランザクションをすべてゴミ箱へ移動する
 */
export async function moveFiscalYearTransactionsToTrash(fiscalYear) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
  const store = tx.objectStore(STORE_TRANSACTIONS);
  const index = store.index('fiscalYear');
  const rows = await requestToPromise(index.getAll(Number(fiscalYear)));
  const now = Date.now();
  let movedCount = 0;

  for (const item of rows) {
    if (!item.deletedAt) {
      store.put({ ...item, deletedAt: now, updatedAt: now });
      movedCount += 1;
    }
  }

  await transactionToPromise(tx);
  if (movedCount > 0) notifyDataMutated();
  return movedCount;
}

/**
 * ゴミ箱へ移動してから指定期間（デフォルト30日）以上経過したアイテムを完全削除する
 * @param {number} retentionMs 保持期間（ミリ秒）
 * @returns {Promise<{ purgedTransactions: number, purgedCategories: number, purgedTemplates: number, totalPurged: number }>}
 */
export async function purgeExpiredTrashItems(
  retentionMs = 30 * 24 * 60 * 60 * 1000
) {
  const db = await initDatabase();
  const tx = db.transaction(
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);

  const [allCats, allTxs, allTpls, allRecs] = await Promise.all([
    requestToPromise(catStore.getAll()),
    requestToPromise(txStore.getAll()),
    requestToPromise(tplStore.getAll()),
    requestToPromise(recStore.getAll()),
  ]);

  const now = Date.now();
  const isExpired = (deletedAt) =>
    typeof deletedAt === 'number' &&
    Number.isFinite(deletedAt) &&
    now - deletedAt >= retentionMs;

  const expiredCatIds = new Set();
  let purgedCategories = 0;
  let purgedTransactions = 0;
  let purgedTemplates = 0;

  for (const c of allCats) {
    if (!c.isSystem && isExpired(c.deletedAt)) {
      expiredCatIds.add(c.id);
      catStore.delete(c.id);
      purgedCategories += 1;
    }
  }

  for (const item of allTxs) {
    if (isExpired(item.deletedAt)) {
      txStore.delete(item.id);
      purgedTransactions += 1;
    } else if (
      item.previousCategoryId &&
      expiredCatIds.has(item.previousCategoryId)
    ) {
      const cleaned = { ...item, updatedAt: now };
      delete cleaned.previousCategoryId;
      txStore.put(cleaned);
    }
  }

  for (const tpl of allTpls) {
    if (isExpired(tpl.deletedAt)) {
      tplStore.delete(tpl.id);
      purgedTemplates += 1;
    } else if (
      tpl.previousCategoryId &&
      expiredCatIds.has(tpl.previousCategoryId)
    ) {
      const cleaned = { ...tpl, updatedAt: now };
      delete cleaned.previousCategoryId;
      tplStore.put(cleaned);
    }
  }

  if (expiredCatIds.size > 0) {
    for (const rec of allRecs) {
      if (
        rec.previousCategoryId &&
        expiredCatIds.has(rec.previousCategoryId)
      ) {
        const cleaned = { ...rec, updatedAt: now };
        delete cleaned.previousCategoryId;
        recStore.put(cleaned);
      }
    }
  }

  await transactionToPromise(tx);
  const totalPurged = purgedTransactions + purgedCategories + purgedTemplates;
  if (totalPurged > 0) {
    notifyDataMutated();
  }
  return {
    purgedTransactions,
    purgedCategories,
    purgedTemplates,
    totalPurged,
  };
}

/**
 * ゴミ箱内の全アイテム（明細・カテゴリ・定型明細）を完全に削除する
 */
export async function emptyTrashAll() {
  const db = await initDatabase();
  const tx = db.transaction(
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);

  const [allCats, allTxs, allTpls, allRecs] = await Promise.all([
    requestToPromise(catStore.getAll()),
    requestToPromise(txStore.getAll()),
    requestToPromise(tplStore.getAll()),
    requestToPromise(recStore.getAll()),
  ]);

  const trashedCatIds = new Set();
  for (const c of allCats) {
    if (c.deletedAt && !c.isSystem) {
      trashedCatIds.add(c.id);
      catStore.delete(c.id);
    }
  }

  const now = Date.now();
  for (const item of allTxs) {
    if (item.deletedAt) {
      txStore.delete(item.id);
    } else if (
      item.previousCategoryId &&
      trashedCatIds.has(item.previousCategoryId)
    ) {
      const cleaned = { ...item, updatedAt: now };
      delete cleaned.previousCategoryId;
      txStore.put(cleaned);
    }
  }

  for (const tpl of allTpls) {
    if (tpl.deletedAt) {
      tplStore.delete(tpl.id);
    } else if (
      tpl.previousCategoryId &&
      trashedCatIds.has(tpl.previousCategoryId)
    ) {
      const cleaned = { ...tpl, updatedAt: now };
      delete cleaned.previousCategoryId;
      tplStore.put(cleaned);
    }
  }

  for (const rec of allRecs) {
    if (
      rec.previousCategoryId &&
      trashedCatIds.has(rec.previousCategoryId)
    ) {
      const cleaned = { ...rec, updatedAt: now };
      delete cleaned.previousCategoryId;
      recStore.put(cleaned);
    }
  }

  await transactionToPromise(tx);
  notifyDataMutated();
}

/**
 * 後方互換エイリアス（カテゴリ削除＋未分類移行）
 */
export async function deleteCategoryAndReassign(categoryId) {
  return moveCategoryToTrash(categoryId);
}

/**
 * JSONバックアップからの完全復元を単一の IndexedDB readwrite トランザクションで原子的に実行する
 * （clear() → 全件 put()、失敗時は自動ロールバック）
 */
export async function restoreAllData(
  categories,
  transactions,
  templates = [],
  recurring = []
) {
  const db = await initDatabase();
  const tx = db.transaction(
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);

  try {
    catStore.clear();
    txStore.clear();
    tplStore.clear();
    recStore.clear();

    for (const cat of categories) {
      catStore.put(cat);
    }
    for (const record of transactions) {
      txStore.put(record);
    }
    for (const tpl of templates) {
      tplStore.put(tpl);
    }
    for (const rec of recurring) {
      recStore.put(rec);
    }

    await transactionToPromise(tx);
  } catch (err) {
    try {
      tx.abort();
    } catch {
      // 既に中断済みの場合は無視
    }
    throw err;
  }
}

/**
 * 家計簿の全データを初期化（全明細・定型・固定費削除＋カテゴリを初期シードへ戻す）
 * 単一の IndexedDB readwrite トランザクションで原子的に実行する
 */
export async function resetAllData() {
  const db = await initDatabase();
  const tx = db.transaction(
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);

  try {
    txStore.clear();
    tplStore.clear();
    recStore.clear();
    catStore.clear();
    for (const cat of getInitialSeedCategories()) {
      catStore.put(cat);
    }
    await transactionToPromise(tx);
  } catch (err) {
    try {
      tx.abort();
    } catch {
      // 既に中断済みの場合は無視
    }
    throw err;
  }
}
