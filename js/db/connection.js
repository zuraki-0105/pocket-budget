/**
 * IndexedDB 接続・スキーマ定義・初期シード・トランザクション基盤（PersonalKakeiboDB v4）
 */

const DB_NAME = 'PersonalKakeiboDB';

const DB_VERSION = 4;

export const STORE_CATEGORIES = 'categories';

export const STORE_TRANSACTIONS = 'transactions';

export const STORE_TEMPLATES = 'templates';

export const STORE_RECURRING = 'recurring';

export const STORE_RECEIPTS = 'receipts';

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

export function notifyDataMutated() {
  if (onDataMutatedCallback) {
    try {
      onDataMutatedCallback();
    } catch (err) {
      console.error('[onDataMutated]', err);
    }
  }
}

export function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

export function transactionToPromise(tx) {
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

        // receipts ストア（v4で追加：レシート・切符写真のバイナリBlob保管）
        let receiptStore;
        if (!database.objectStoreNames.contains(STORE_RECEIPTS)) {
          receiptStore = database.createObjectStore(STORE_RECEIPTS, { keyPath: 'id' });
        } else {
          receiptStore = tx.objectStore(STORE_RECEIPTS);
        }
        if (!receiptStore.indexNames.contains('transactionId')) {
          receiptStore.createIndex('transactionId', 'transactionId', { unique: false });
        }
      };

      let settled = false;
      openRequest.onsuccess = () => {
        const database = openRequest.result;
        if (settled) {
          try {
            database.close();
          } catch {
            // 既にクローズ済みなら無視
          }
          return;
        }
        settled = true;
        // iOS PWA のバックグラウンド復帰等で OS 側が接続を閉じた場合に自動再接続できるようキャッシュを破棄
        database.onclose = () => {
          dbPromise = null;
        };
        database.onversionchange = () => {
          try {
            database.close();
          } catch {
            // 無視
          }
          dbPromise = null;
        };
        resolve(database);
      };
      openRequest.onerror = () => {
        if (settled) return;
        settled = true;
        reject(
          new DbUnavailableError(
            'ローカルデータベースを開けませんでした。プライベートブラウジング等の制限を確認してください。',
            openRequest.error
          )
        );
      };
      openRequest.onblocked = () => {
        if (settled) return;
        settled = true;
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
