/**
 * IndexedDB ゴミ箱管理・期限自動削除・一括復元・初期化
 */
import {
  STORE_CATEGORIES,
  STORE_RECEIPTS,
  STORE_RECURRING,
  STORE_TEMPLATES,
  STORE_TRANSACTIONS,
  SYSTEM_CATEGORY_IDS,
  getInitialSeedCategories,
  initDatabase,
  notifyDataMutated,
  requestToPromise,
  transactionToPromise,
} from './connection.js';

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
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING, STORE_RECEIPTS],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);
  const receiptStore = tx.objectStore(STORE_RECEIPTS);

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
  const expiredTxIds = new Set();
  const expiredReceiptIds = new Set();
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
      expiredTxIds.add(item.id);
      if (Array.isArray(item.receiptIds)) {
        for (const rid of item.receiptIds) {
          if (typeof rid === 'string' && rid) expiredReceiptIds.add(rid);
        }
      }
      txStore.delete(item.id);
      purgedTransactions += 1;
    } else if (
      expiredCatIds.has(item.categoryId) ||
      (item.previousCategoryId && expiredCatIds.has(item.previousCategoryId))
    ) {
      const cleaned = { ...item, updatedAt: now };
      if (expiredCatIds.has(cleaned.categoryId)) {
        cleaned.categoryId = SYSTEM_CATEGORY_IDS[cleaned.type];
      }
      if (cleaned.previousCategoryId && expiredCatIds.has(cleaned.previousCategoryId)) {
        delete cleaned.previousCategoryId;
      }
      txStore.put(cleaned);
    }
  }

  if (expiredTxIds.size > 0) {
    const receiptTxIndex = receiptStore.index('transactionId');
    const keyLists = await Promise.all(
      Array.from(expiredTxIds).map((txId) =>
        requestToPromise(receiptTxIndex.getAllKeys(txId))
      )
    );
    for (const keys of keyLists) {
      for (const rid of keys || []) {
        expiredReceiptIds.add(rid);
      }
    }
    for (const rid of expiredReceiptIds) {
      receiptStore.delete(rid);
    }
  }

  for (const tpl of allTpls) {
    if (isExpired(tpl.deletedAt)) {
      tplStore.delete(tpl.id);
      purgedTemplates += 1;
    } else if (
      expiredCatIds.has(tpl.categoryId) ||
      (tpl.previousCategoryId && expiredCatIds.has(tpl.previousCategoryId))
    ) {
      const cleaned = { ...tpl, updatedAt: now };
      if (expiredCatIds.has(cleaned.categoryId)) {
        cleaned.categoryId = SYSTEM_CATEGORY_IDS[cleaned.type];
      }
      if (cleaned.previousCategoryId && expiredCatIds.has(cleaned.previousCategoryId)) {
        delete cleaned.previousCategoryId;
      }
      tplStore.put(cleaned);
    }
  }

  if (expiredCatIds.size > 0) {
    for (const rec of allRecs) {
      if (
        expiredCatIds.has(rec.categoryId) ||
        (rec.previousCategoryId && expiredCatIds.has(rec.previousCategoryId))
      ) {
        const cleaned = { ...rec, updatedAt: now };
        if (expiredCatIds.has(cleaned.categoryId)) {
          cleaned.categoryId = SYSTEM_CATEGORY_IDS[cleaned.type];
        }
        if (cleaned.previousCategoryId && expiredCatIds.has(cleaned.previousCategoryId)) {
          delete cleaned.previousCategoryId;
        }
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
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING, STORE_RECEIPTS],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);
  const receiptStore = tx.objectStore(STORE_RECEIPTS);

  const [allCats, allTxs, allTpls, allRecs] = await Promise.all([
    requestToPromise(catStore.getAll()),
    requestToPromise(txStore.getAll()),
    requestToPromise(tplStore.getAll()),
    requestToPromise(recStore.getAll()),
  ]);

  let mutated = false;
  const trashedCatIds = new Set();
  const deletedTxIds = new Set();
  const deletedReceiptIds = new Set();
  for (const c of allCats) {
    if (c.deletedAt && !c.isSystem) {
      trashedCatIds.add(c.id);
      catStore.delete(c.id);
      mutated = true;
    }
  }

  const now = Date.now();
  for (const item of allTxs) {
    if (item.deletedAt) {
      deletedTxIds.add(item.id);
      if (Array.isArray(item.receiptIds)) {
        for (const rid of item.receiptIds) {
          if (typeof rid === 'string' && rid) deletedReceiptIds.add(rid);
        }
      }
      txStore.delete(item.id);
      mutated = true;
    } else if (
      trashedCatIds.has(item.categoryId) ||
      (item.previousCategoryId && trashedCatIds.has(item.previousCategoryId))
    ) {
      const cleaned = { ...item, updatedAt: now };
      if (trashedCatIds.has(cleaned.categoryId)) {
        cleaned.categoryId = SYSTEM_CATEGORY_IDS[cleaned.type];
      }
      if (cleaned.previousCategoryId && trashedCatIds.has(cleaned.previousCategoryId)) {
        delete cleaned.previousCategoryId;
      }
      txStore.put(cleaned);
      mutated = true;
    }
  }

  if (deletedTxIds.size > 0) {
    const receiptTxIndex = receiptStore.index('transactionId');
    const keyLists = await Promise.all(
      Array.from(deletedTxIds).map((txId) =>
        requestToPromise(receiptTxIndex.getAllKeys(txId))
      )
    );
    for (const keys of keyLists) {
      for (const rid of keys || []) {
        deletedReceiptIds.add(rid);
      }
    }
    for (const rid of deletedReceiptIds) {
      receiptStore.delete(rid);
    }
  }

  for (const tpl of allTpls) {
    if (tpl.deletedAt) {
      tplStore.delete(tpl.id);
      mutated = true;
    } else if (
      trashedCatIds.has(tpl.categoryId) ||
      (tpl.previousCategoryId && trashedCatIds.has(tpl.previousCategoryId))
    ) {
      const cleaned = { ...tpl, updatedAt: now };
      if (trashedCatIds.has(cleaned.categoryId)) {
        cleaned.categoryId = SYSTEM_CATEGORY_IDS[cleaned.type];
      }
      if (cleaned.previousCategoryId && trashedCatIds.has(cleaned.previousCategoryId)) {
        delete cleaned.previousCategoryId;
      }
      tplStore.put(cleaned);
      mutated = true;
    }
  }

  for (const rec of allRecs) {
    if (
      trashedCatIds.has(rec.categoryId) ||
      (rec.previousCategoryId && trashedCatIds.has(rec.previousCategoryId))
    ) {
      const cleaned = { ...rec, updatedAt: now };
      if (trashedCatIds.has(cleaned.categoryId)) {
        cleaned.categoryId = SYSTEM_CATEGORY_IDS[cleaned.type];
      }
      if (cleaned.previousCategoryId && trashedCatIds.has(cleaned.previousCategoryId)) {
        delete cleaned.previousCategoryId;
      }
      recStore.put(cleaned);
      mutated = true;
    }
  }

  await transactionToPromise(tx);
  if (mutated) {
    notifyDataMutated();
  }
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
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING, STORE_RECEIPTS],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);
  const receiptStore = tx.objectStore(STORE_RECEIPTS);

  const referencedReceiptIds = new Set();
  for (const record of transactions) {
    if (Array.isArray(record.receiptIds)) {
      for (const rid of record.receiptIds) {
        if (rid) referencedReceiptIds.add(rid);
      }
    }
  }

  try {
    const existingReceiptKeys = await requestToPromise(receiptStore.getAllKeys());
    for (const key of existingReceiptKeys) {
      if (!referencedReceiptIds.has(key)) {
        receiptStore.delete(key);
      }
    }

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
 * 家計簿の全データを初期化（全明細・定型・固定費・レシート写真削除＋カテゴリを初期シードへ戻す）
 * 単一の IndexedDB readwrite トランザクションで原子的に実行する
 */
export async function resetAllData() {
  const db = await initDatabase();
  const tx = db.transaction(
    [STORE_CATEGORIES, STORE_TRANSACTIONS, STORE_TEMPLATES, STORE_RECURRING, STORE_RECEIPTS],
    'readwrite'
  );
  const catStore = tx.objectStore(STORE_CATEGORIES);
  const txStore = tx.objectStore(STORE_TRANSACTIONS);
  const tplStore = tx.objectStore(STORE_TEMPLATES);
  const recStore = tx.objectStore(STORE_RECURRING);
  const receiptStore = tx.objectStore(STORE_RECEIPTS);

  try {
    txStore.clear();
    tplStore.clear();
    recStore.clear();
    receiptStore.clear();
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
