/**
 * IndexedDB 基本レコード CRUD（明細・カテゴリ・定型明細・固定費ルール）
 */
import {
  STORE_CATEGORIES,
  STORE_RECEIPTS,
  STORE_RECURRING,
  STORE_TEMPLATES,
  STORE_TRANSACTIONS,
  initDatabase,
  notifyDataMutated,
  requestToPromise,
  transactionToPromise,
} from './connection.js';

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
  if (newTransactions.length > 0 || updatedRules.length > 0) {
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
 * トランザクションの任意タグ状態を更新
 */
export async function setTransactionCustomTag(id, customTag) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
  const store = tx.objectStore(STORE_TRANSACTIONS);
  const item = await requestToPromise(store.get(id));
  if (!item) {
    tx.abort();
    throw new Error('対象の記録が見つかりません。');
  }
  const updated = { ...item, customTag: Boolean(customTag), updatedAt: Date.now() };
  if (!updated.customTag) delete updated.customTag;
  store.put(updated);
  await transactionToPromise(tx);
  notifyDataMutated();
  return updated;
}

/**
 * 全明細・定型・固定費ルールから任意タグ（customTag）を一括削除（任意タグ削除時の整合性確保）
 */
export async function clearAllCustomTags() {
  const db = await initDatabase();
  const tx = db.transaction(
    [STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING],
    'readwrite'
  );
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);

  const [txs, tpls, recs] = await Promise.all([
    requestToPromise(txStore.getAll()),
    requestToPromise(tplStore.getAll()),
    requestToPromise(recStore.getAll()),
  ]);

  const now = Date.now();
  let mutated = false;
  for (const item of txs) {
    if (item && item.customTag) {
      const next = { ...item, updatedAt: now };
      delete next.customTag;
      txStore.put(next);
      mutated = true;
    }
  }
  for (const item of tpls) {
    if (item && item.customTag) {
      const next = { ...item, updatedAt: now };
      delete next.customTag;
      tplStore.put(next);
      mutated = true;
    }
  }
  for (const item of recs) {
    if (item && item.customTag) {
      const next = { ...item, updatedAt: now };
      delete next.customTag;
      recStore.put(next);
      mutated = true;
    }
  }

  await transactionToPromise(tx);
  if (mutated) {
    notifyDataMutated();
  }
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
 * 複数トランザクションの同日内順序等を単一トランザクションで一括更新
 */
export async function putTransactionsBatch(records) {
  if (!records || !records.length) return;
  const db = await initDatabase();
  const tx = db.transaction(STORE_TRANSACTIONS, 'readwrite');
  const store = tx.objectStore(STORE_TRANSACTIONS);
  for (const record of records) {
    store.put(record);
  }
  await transactionToPromise(tx);
  notifyDataMutated();
}

/**
 * トランザクション完全削除（紐付くレシート写真も同一トランザクションで削除）
 */
export async function removeTransaction(id) {
  const db = await initDatabase();
  const tx = db.transaction([STORE_TRANSACTIONS, STORE_RECEIPTS], 'readwrite');
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const receiptStore = tx.objectStore(STORE_RECEIPTS);
  const [txRecord, linkedReceiptKeys] = await Promise.all([
    requestToPromise(txStore.get(id)),
    requestToPromise(receiptStore.index('transactionId').getAllKeys(id)),
  ]);
  const receiptIdsToDelete = new Set(linkedReceiptKeys || []);
  if (txRecord && Array.isArray(txRecord.receiptIds)) {
    for (const rid of txRecord.receiptIds) {
      if (typeof rid === 'string' && rid) receiptIdsToDelete.add(rid);
    }
  }
  for (const rid of receiptIdsToDelete) {
    receiptStore.delete(rid);
  }
  txStore.delete(id);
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
