/**
 * IndexedDB データアクセス層（PersonalKakeiboDB v4）
 * 各機能別モジュール（js/db/*.js）を再エクスポートする互換バレル
 */
export {
  DbUnavailableError,
  STORE_CATEGORIES,
  STORE_RECEIPTS,
  STORE_RECURRING,
  STORE_TEMPLATES,
  STORE_TRANSACTIONS,
  SYSTEM_CATEGORY_IDS,
  getInitialSeedCategories,
  initDatabase,
  isQuotaExceededError,
  notifyDataMutated,
  setOnDataMutated,
} from './db/connection.js';

export {
  applyRecurringTransactionsBatch,
  clearAllCustomTags,
  countTransactionsByCategory,
  getAllCategories,
  getAllRecurringRules,
  getAllTemplates,
  getAllTransactions,
  putCategoriesBatch,
  putCategory,
  putRecurringRule,
  putTemplate,
  putTemplatesBatch,
  putTransaction,
  putTransactionsBatch,
  removeRecurringRule,
  removeTemplate,
  removeTransaction,
  setCategoryFavorite,
  setTransactionCustomTag,
  setTransactionFlagged,
  setTransactionHistoryDeleted,
} from './db/records.js';

export {
  deleteCategoryAndReassign,
  emptyTrashAll,
  moveCategoryToTrash,
  moveFiscalYearTransactionsToTrash,
  moveTemplateToTrash,
  moveTransactionToTrash,
  permanentlyDeleteCategory,
  purgeExpiredTrashItems,
  resetAllData,
  restoreAllData,
  restoreCategoryFromTrash,
  restoreTemplateFromTrash,
  restoreTransactionFromTrash,
} from './db/trash.js';

export {
  getAllReceiptMetas,
  getAllReceipts,
  getReceiptById,
  getReceiptsByIds,
  getReceiptsByTransactionId,
  putReceipt,
  putReceiptsBatch,
  removeReceiptsBatch,
} from './db/receipts.js';
