import { invoke } from "@tauri-apps/api/core";
import type {
  AnomalyDto,
  BatchReceiveInput,
  CatalogOptionsDto,
  CatalogSummaryDto,
  CreateBatchOrderInput,
  CreateExpenseInput,
  DashboardStatsDto,
  ExpenseBranchDto,
  ExpenseBudgetDto,
  ExpenseCategoryDto,
  ExpenseDto,
  ExpenseOptionsDto,
  ExpensePayerDto,
  ExportExpensesRequest,
  ExportRequest,
  GenerateRecurringResultDto,
  ImportPreviewDto,
  ImportResultDto,
  InstallOutcome,
  LocalUploadFileDto,
  OrderLotDto,
  ParsedCsvSnapshotDto,
  PatchLotStatusInput,
  ReceiptInfoDto,
  ReceivingEntryDto,
  RecurringExpenseDto,
  ReimbursementStatus,
  SavedColorDto,
  SavedModelDto,
  UpdateCheckResultDto,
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
} from "../types";

export const localApi = {
  listOrderLots: () => invoke<OrderLotDto[]>("list_order_lots"),
  getDashboardStats: () => invoke<DashboardStatsDto>("get_dashboard_stats"),
  getNextOrderCode: () => invoke<string>("get_next_order_code"),
  getCatalogOptions: () => invoke<CatalogOptionsDto>("get_catalog_options"),
  createBatchOrder: (input: CreateBatchOrderInput) =>
    invoke<number[]>("create_batch_order", { input }),
  updateOrderLot: (input: UpdateLotInput) =>
    invoke<void>("update_order_lot", { input }),
  patchLotStatus: (input: PatchLotStatusInput) =>
    invoke<void>("patch_lot_status", { input }),
  deleteOrderLot: (lotId: number) =>
    invoke<void>("delete_order_lot", { lotId }),
  listReceivingEntries: (lotId: number | null, unlinkedOnly: boolean) =>
    invoke<ReceivingEntryDto[]>("list_receiving_entries", {
      lotId,
      unlinkedOnly,
    }),
  createReceivingBatch: (input: BatchReceiveInput) =>
    invoke<number[]>("create_receiving_batch", { input }),
  updateReceivingEntry: (input: UpdateReceivingInput) =>
    invoke<void>("update_receiving_entry", { input }),
  deleteReceivingEntry: (id: number) =>
    invoke<void>("delete_receiving_entry", { id }),
  listAnomalies: (includeResolved: boolean) =>
    invoke<AnomalyDto[]>("list_anomalies", { includeResolved }),
  resolveAnomaly: (anomalyId: number, resolved: boolean) =>
    invoke<void>("resolve_anomaly", { anomalyId, resolved }),
  fixDuplicateSize: (lotId: number, oldSize: string, newSize: string) =>
    invoke<void>("fix_duplicate_size", { lotId, oldSize, newSize }),
  getCatalogSummary: () => invoke<CatalogSummaryDto[]>("get_catalog_summary"),
  previewCsvFiles: (
    ordersPath: string | null,
    receivingPath: string | null,
  ) =>
    invoke<ImportPreviewDto>("preview_csv_files", {
      ordersPath,
      receivingPath,
    }),
  importCsvFiles: (
    ordersPath: string | null,
    receivingPath: string | null,
    replaceExisting: boolean,
  ) =>
    invoke<ImportResultDto>("import_csv_files", {
      ordersPath,
      receivingPath,
      replaceExisting,
    }),
  parseCsvFilesSnapshot: (
    ordersPath: string | null,
    receivingPath: string | null,
  ) =>
    invoke<ParsedCsvSnapshotDto>("parse_csv_files_snapshot", {
      ordersPath,
      receivingPath,
    }),
  clearAllData: () => invoke<void>("clear_all_data"),
  exportData: (req: ExportRequest) => invoke<string>("export_data", { req }),
  exportFactoryPayload: (params: {
    format: string;
    outputPath: string;
    lots: OrderLotDto[];
    entries: ReceivingEntryDto[];
    catalog: CatalogSummaryDto[];
  }) => invoke<string>("export_factory_payload", params),
  revealInFinder: (path: string) => invoke<void>("reveal_in_finder", { path }),
  listSavedColors: () => invoke<SavedColorDto[]>("list_saved_colors"),
  upsertSavedColor: (input: UpsertSavedColorInput) =>
    invoke<SavedColorDto>("upsert_saved_color", { input }),
  deleteSavedColor: (id: number) => invoke<void>("delete_saved_color", { id }),
  listSavedModels: () => invoke<SavedModelDto[]>("list_saved_models"),
  upsertSavedModel: (input: UpsertSavedModelInput) =>
    invoke<SavedModelDto>("upsert_saved_model", { input }),
  deleteSavedModel: (id: number) => invoke<void>("delete_saved_model", { id }),
  getAppVersion: () => invoke<string>("get_app_version"),
  checkForUpdates: () => invoke<UpdateCheckResultDto>("check_for_updates"),
  installUpdate: (url: string, totalBytes: number | null) =>
    invoke<InstallOutcome>("install_update", { url, totalBytes }),
  openExternalUrl: (url: string) =>
    invoke<void>("open_external_url", { url }),
  sendNativeNotification: (title: string, body: string) =>
    invoke<void>("send_native_notification", { title, body }),

  /* Expenses Module */
  listExpenses: () => invoke<ExpenseDto[]>("list_expenses"),
  getExpenseOptions: () => invoke<ExpenseOptionsDto>("get_expense_options"),
  createExpense: (input: CreateExpenseInput) =>
    invoke<number>("create_expense", { input }),
  updateExpense: (input: UpdateExpenseInput) =>
    invoke<void>("update_expense", { input }),
  deleteExpense: (id: number) => invoke<void>("delete_expense", { id }),
  duplicateExpense: (id: number) => invoke<number>("duplicate_expense", { id }),
  setExpenseReimbursement: (id: number, status: ReimbursementStatus) =>
    invoke<void>("set_expense_reimbursement", { id, status }),
  reimbursePayerBatch: (params: {
    payer: string;
    expenseType?: string | null;
    branch?: string | null;
    billingMonth?: string | null;
  }) => invoke<number>("reimburse_payer_batch", params),
  upsertExpenseBranch: (input: UpsertBranchInput) =>
    invoke<ExpenseBranchDto>("upsert_expense_branch", { input }),
  deleteExpenseBranch: (id: number) =>
    invoke<void>("delete_expense_branch", { id }),
  setBranchSetupCompleted: (id: number, completed: boolean) =>
    invoke<ExpenseBranchDto>("set_branch_setup_completed", { id, completed }),
  upsertExpenseCategory: (input: UpsertExpenseCategoryInput) =>
    invoke<ExpenseCategoryDto>("upsert_expense_category", { input }),
  deleteExpenseCategory: (id: number) =>
    invoke<void>("delete_expense_category", { id }),
  upsertExpensePayer: (input: UpsertExpensePayerInput) =>
    invoke<ExpensePayerDto>("upsert_expense_payer", { input }),
  deleteExpensePayer: (id: number) =>
    invoke<void>("delete_expense_payer", { id }),
  upsertExpenseBudget: (input: UpsertExpenseBudgetInput) =>
    invoke<ExpenseBudgetDto>("upsert_expense_budget", { input }),
  deleteExpenseBudget: (id: number) =>
    invoke<void>("delete_expense_budget", { id }),
  upsertRecurringExpense: (input: UpsertRecurringExpenseInput) =>
    invoke<RecurringExpenseDto>("upsert_recurring_expense", { input }),
  deleteRecurringExpense: (id: number) =>
    invoke<void>("delete_recurring_expense", { id }),
  generateRecurringExpenses: (billingMonth: string, branch: string | null) =>
    invoke<GenerateRecurringResultDto>("generate_recurring_expenses", {
      billingMonth,
      branch,
    }),
  saveExpenseReceipt: (sourcePath: string) =>
    invoke<ReceiptInfoDto>("save_expense_receipt", { sourcePath }),
  readExpenseReceipt: (fileName: string, originalName: string) =>
    invoke<ReceiptInfoDto>("read_expense_receipt", { fileName, originalName }),
  deleteOrphanReceipt: (fileName: string) =>
    invoke<void>("delete_orphan_receipt", { fileName }),
  openExpenseReceipt: (fileName: string) =>
    invoke<void>("open_expense_receipt", { fileName }),
  revealExpenseReceipt: async (fileName: string) => {
    const info = await invoke<ReceiptInfoDto>("read_expense_receipt", {
      fileName,
      originalName: fileName,
    });
    if (!info.exists) throw new Error("Không tìm thấy tệp hóa đơn trên máy");
    await invoke<void>("reveal_in_finder", { path: info.fullPath });
  },
  exportExpensesData: (req: ExportExpensesRequest) =>
    invoke<string>("export_expenses_data", { req }),
  exportExpensesPayload: (params: {
    format: string;
    outputPath: string;
    expenses: ExpenseDto[];
    scopeLabel?: string | null;
  }) => invoke<string>("export_expenses_payload", params),
  readLocalFileForUpload: (sourcePath: string) =>
    invoke<LocalUploadFileDto>("read_local_file_for_upload", { sourcePath }),
  readLocalReceiptForMigration: (fileName: string) =>
    invoke<LocalUploadFileDto>("read_local_receipt_for_migration", { fileName }),
  cacheCloudReceipt: (fileName: string, base64: string) =>
    invoke<string>("cache_cloud_receipt", { fileName, base64 }),
  openCachedReceipt: (fileName: string) =>
    invoke<void>("open_cached_receipt", { fileName }),
};
