/**
 * IndexedDB レシート・切符写真ストア操作（PersonalKakeiboDB v4）
 * - 画像本体（Blob）は専用 receipts ストアに分離し、起動時の明細全件読み込みを高速に維持
 */
import {
  STORE_RECEIPTS,
  initDatabase,
  notifyDataMutated,
  requestToPromise,
  transactionToPromise,
} from './connection.js';

function toReceiptMeta(record) {
  if (!record) return null;
  return {
    id: record.id,
    transactionId: record.transactionId,
    mimeType: record.mimeType || 'image/webp',
    ext: record.ext || (record.mimeType === 'image/jpeg' ? 'jpg' : 'webp'),
    width: Number(record.width) || 0,
    height: Number(record.height) || 0,
    size: Number(record.size) || (record.blob ? record.blob.size : 0),
    createdAt: record.createdAt || 0,
    updatedAt: record.updatedAt || 0,
  };
}

/**
 * ID指定でレシート1件（Blob含む）を取得
 */
export async function getReceiptById(id) {
  if (!id) return null;
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECEIPTS, 'readonly');
  const row = await requestToPromise(tx.objectStore(STORE_RECEIPTS).get(id));
  return row || null;
}

/**
 * 複数IDのレシート（Blob含む）を指定順に取得
 */
export async function getReceiptsByIds(ids) {
  if (!Array.isArray(ids) || !ids.length) return [];
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECEIPTS, 'readonly');
  const store = tx.objectStore(STORE_RECEIPTS);
  const rows = await Promise.all(
    ids.map((id) => requestToPromise(store.get(id)))
  );
  return rows.filter(Boolean);
}

/**
 * 明細IDに紐付くレシート一覧（Blob含む）を取得
 */
export async function getReceiptsByTransactionId(transactionId) {
  if (!transactionId) return [];
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECEIPTS, 'readonly');
  const index = tx.objectStore(STORE_RECEIPTS).index('transactionId');
  const rows = await requestToPromise(index.getAll(transactionId));
  return rows.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

/**
 * 全レシートレコード（Blob含む・GitHub同期用）を取得
 */
export async function getAllReceipts() {
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECEIPTS, 'readonly');
  return requestToPromise(tx.objectStore(STORE_RECEIPTS).getAll());
}

/**
 * 全レシートの軽量メタ情報一覧（Blob参照を除いたメタデータのみ）を取得
 */
export async function getAllReceiptMetas() {
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECEIPTS, 'readonly');
  const rows = await requestToPromise(tx.objectStore(STORE_RECEIPTS).getAll());
  return rows.map(toReceiptMeta).filter(Boolean);
}

/**
 * レシート1件を保存
 */
export async function putReceipt(record, { silent = false } = {}) {
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECEIPTS, 'readwrite');
  tx.objectStore(STORE_RECEIPTS).put(record);
  await transactionToPromise(tx);
  if (!silent) notifyDataMutated();
  return record;
}

/**
 * 複数レシートを単一トランザクションで一括保存
 */
export async function putReceiptsBatch(records, { silent = false } = {}) {
  if (!Array.isArray(records) || !records.length) return;
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECEIPTS, 'readwrite');
  const store = tx.objectStore(STORE_RECEIPTS);
  for (const record of records) {
    store.put(record);
  }
  await transactionToPromise(tx);
  if (!silent) notifyDataMutated();
}

/**
 * 指定ID群のレシートを一括削除
 */
export async function removeReceiptsBatch(ids, { silent = false } = {}) {
  if (!Array.isArray(ids) || !ids.length) return;
  const db = await initDatabase();
  const tx = db.transaction(STORE_RECEIPTS, 'readwrite');
  const store = tx.objectStore(STORE_RECEIPTS);
  for (const id of ids) {
    if (id) store.delete(id);
  }
  await transactionToPromise(tx);
  if (!silent) notifyDataMutated();
}
