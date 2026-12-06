import type {
  BatchReceiveInput,
  CreateBatchOrderInput,
  CreateExpenseInput,
  ExportExpensesRequest,
  ExportRequest,
  PatchLotStatusInput,
  ReimbursementStatus,
  UpdateExpenseInput,
  UpdateLotInput,
  UpdateReceivingInput,
  UpsertBranchInput,
  UpsertExpenseBudgetInput,
  UpsertExpenseCategoryInput,
  UpsertExpensePayerInput,
  UpsertRecurringExpenseInput,
  UpsertSavedColorInput,
  UpsertSavedModelInput,
} from "./types";
import { localApi } from "./services/localApi";
import { supabaseApi } from "./services/supabaseApi";
import { isCloudActive } from "./services/supabaseClient";

const backend = () => (isCloudActive() ? supabaseApi : localApi);

export const api = {
  /* Factory Orders */
  listOrderLots: () => backend().listOrderLots(),
  getDashboardStats: () => backend().getDashboardStats(),
  getNextOrderCode: () => backend().getNextOrderCode(),
  getCatalogOptions: () => backend().getCatalogOptions(),
  createBatchOrder: (input: CreateBatchOrderInput) => backend().createBatchOrder(input),
  updateOrderLot: (input: UpdateLotInput) => backend().updateOrderLot(input),
  patchLotStatus: (input: PatchLotStatusInput) => backend().patchLotStatus(input),
  deleteOrderLot: (lotId: number) => backend().deleteOrderLot(lotId),
  listReceivingEntries: (lotId: number | null, unlinkedOnly: boolean) =>
    backend().listReceivingEntries(lotId, unlinkedOnly),
  createReceivingBatch: (input: BatchReceiveInput) => backend().createReceivingBatch(input),
  updateReceivingEntry: (input: UpdateReceivingInput) => backend().updateReceivingEntry(input),
  deleteReceivingEntry: (id: number) => backend().deleteReceivingEntry(id),
  listAnomalies: (includeResolved: boolean) => backend().listAnomalies(includeResolved),
  resolveAnomaly: (anomalyId: number, resolved: boolean) =>
    backend().resolveAnomaly(anomalyId, resolved),
  fixDuplicateSize: (lotId: number, oldSize: string, newSize: string) =>
    backend().fixDuplicateSize(lotId, oldSize, newSize),
  getCatalogSummary: () => backend().getCatalogSummary(),
  previewCsvFiles: (ordersPath: string | null, receivingPath: string | null) =>
    localApi.previewCsvFiles(ordersPath, receivingPath),
  importCsvFiles: (
    ordersPath: string | null,
    receivingPath: string | null,
    replaceExisting: boolean,
  ) => backend().importCsvFiles(ordersPath, receivingPath, replaceExisting),
  clearAllData: () => backend().clearAllData(),
  exportData: (req: ExportRequest) => backend().exportData(req),
  revealInFinder: (path: string) => localApi.revealInFinder(path),
  listSavedColors: () => backend().listSavedColors(),
  upsertSavedColor: (input: UpsertSavedColorInput) => backend().upsertSavedColor(input),
  deleteSavedColor: (id: number) => backend().deleteSavedColor(id),
  listSavedModels: () => backend().listSavedModels(),
  upsertSavedModel: (input: UpsertSavedModelInput) => backend().upsertSavedModel(input),
  deleteSavedModel: (id: number) => backend().deleteSavedModel(id),

  /* App & Updater (always native) */
  getAppVersion: () => localApi.getAppVersion(),
  checkForUpdates: () => localApi.checkForUpdates(),
  installUpdate: (url: string, totalBytes: number | null) =>
    localApi.installUpdate(url, totalBytes),
  openExternalUrl: (url: string) => localApi.openExternalUrl(url),
  sendNativeNotification: (title: string, body: string) =>
    localApi.sendNativeNotification(title, body),

  /* Expenses Module */
  listExpenses: () => backend().listExpenses(),
  getExpenseOptions: () => backend().getExpenseOptions(),
  createExpense: (input: CreateExpenseInput) => backend().createExpense(input),
  updateExpense: (input: UpdateExpenseInput) => backend().updateExpense(input),
  deleteExpense: (id: number) => backend().deleteExpense(id),
  duplicateExpense: (id: number) => backend().duplicateExpense(id),
  setExpenseReimbursement: (id: number, status: ReimbursementStatus) =>
    backend().setExpenseReimbursement(id, status),
  reimbursePayerBatch: (params: {
    payer: string;
    expenseType?: string | null;
    branch?: string | null;
    billingMonth?: string | null;
  }) => backend().reimbursePayerBatch(params),
  upsertExpenseBranch: (input: UpsertBranchInput) => backend().upsertExpenseBranch(input),
  deleteExpenseBranch: (id: number) => backend().deleteExpenseBranch(id),
  setBranchSetupCompleted: (id: number, completed: boolean) =>
    backend().setBranchSetupCompleted(id, completed),
  upsertExpenseCategory: (input: UpsertExpenseCategoryInput) =>
    backend().upsertExpenseCategory(input),
  deleteExpenseCategory: (id: number) => backend().deleteExpenseCategory(id),
  upsertExpensePayer: (input: UpsertExpensePayerInput) => backend().upsertExpensePayer(input),
  deleteExpensePayer: (id: number) => backend().deleteExpensePayer(id),
  upsertExpenseBudget: (input: UpsertExpenseBudgetInput) => backend().upsertExpenseBudget(input),
  deleteExpenseBudget: (id: number) => backend().deleteExpenseBudget(id),
  upsertRecurringExpense: (input: UpsertRecurringExpenseInput) =>
    backend().upsertRecurringExpense(input),
  deleteRecurringExpense: (id: number) => backend().deleteRecurringExpense(id),
  generateRecurringExpenses: (billingMonth: string, branch: string | null) =>
    backend().generateRecurringExpenses(billingMonth, branch),
  saveExpenseReceipt: (sourcePath: string) => backend().saveExpenseReceipt(sourcePath),
  readExpenseReceipt: (fileName: string, originalName: string) =>
    backend().readExpenseReceipt(fileName, originalName),
  deleteOrphanReceipt: (fileName: string) => backend().deleteOrphanReceipt(fileName),
  openExpenseReceipt: (fileName: string) => backend().openExpenseReceipt(fileName),
  revealExpenseReceipt: (fileName: string) => backend().revealExpenseReceipt(fileName),
  exportExpensesData: (req: ExportExpensesRequest) => backend().exportExpensesData(req),
};
