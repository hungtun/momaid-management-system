export type PaymentStatus = "unpaid" | "deposited" | "partial" | "paid";

export type FulfillmentStatus =
  | "done"
  | "complete"
  | "partial"
  | "not_started"
  | "over";

export interface OrderSizeDto {
  id: number;
  size: string;
  qtyOrdered: number;
  qtyReceived: number;
  qtyRemaining: number;
  sheetReceivedSnapshot: number | null;
  sortOrder: number;
  isExtraSize: boolean;
}

export interface OrderLotDto {
  id: number;
  orderCode: string;
  orderDate: string;
  dueDate: string;
  modelCode: string;
  color: string;
  colorHex: string;
  isDone: boolean;
  paymentStatus: PaymentStatus;
  unitPrice: number;
  subtotalAmount: number;
  vatRate: number;
  vatAmount: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  notes: string;
  sizes: OrderSizeDto[];
  totalOrdered: number;
  totalReceived: number;
  totalRemaining: number;
  fulfillmentStatus: FulfillmentStatus;
  receivingCount: number;
  hasSizeImbalance: boolean;
  updatedAt: string;
}

export interface ReceivingEntryDto {
  id: number;
  lotId: number | null;
  orderCode: string;
  modelCode: string;
  color: string;
  colorHex: string;
  size: string;
  qtyReceived: number;
  receivedDate: string;
  notes: string;
  createdAt: string;
}

export interface AnomalyDto {
  id: number;
  kind:
    | "duplicate_size"
    | "unlinked_receipt"
    | "unknown_lot_ref"
    | "sheet_mismatch"
    | "missing_date"
    | string;
  severity: "warning" | "info" | string;
  summary: string;
  details: string;
  lotId: number | null;
  receivingId: number | null;
  resolved: boolean;
  createdAt: string;
}

export interface DashboardStatsDto {
  totalLots: number;
  uniqueOrderCodes: number;
  totalOrdered: number;
  totalReceived: number;
  totalRemaining: number;
  shortageLots: number;
  completedLots: number;
  unpaidLots: number;
  totalOrderAmount: number;
  totalPaidAmount: number;
  totalUnpaidAmount: number;
  unlinkedReceipts: number;
  openAnomalies: number;
  sizeImbalanceLots: number;
}

export interface CatalogSummaryDto {
  modelCode: string;
  color: string;
  colorHex: string;
  lotCount: number;
  totalOrdered: number;
  totalReceived: number;
  totalRemaining: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  lastOrderDate: string;
}

export interface SavedColorDto {
  id: number;
  name: string;
  hex: string;
  updatedAt: string;
}

export interface UpsertSavedColorInput {
  id?: number | null;
  name: string;
  hex: string;
}

export interface SavedModelDto {
  id: number;
  code: string;
  displayName: string;
  defaultUnitPrice: number;
  notes: string;
  updatedAt: string;
}

export interface UpsertSavedModelInput {
  id?: number | null;
  code: string;
  displayName: string;
  defaultUnitPrice: number;
  notes: string;
}

export interface CatalogOptionsDto {
  modelCodes: string[];
  colors: string[];
  colorSwatches: Record<string, string>;
  savedColors: SavedColorDto[];
  savedModels: SavedModelDto[];
  orderCodes: string[];
}

export interface ImportPreviewDto {
  orderRowsParsed: number;
  orderLotsCount: number;
  receivingRowsParsed: number;
  duplicateSizeWarnings: number;
  unlinkedReceiptWarnings: number;
  unknownLotWarnings: number;
  missingDateWarnings: number;
  sampleWarnings: string[];
}

export interface ImportResultDto {
  orderLotsImported: number;
  orderSizesImported: number;
  receivingEntriesImported: number;
  anomaliesDetected: number;
}

export interface SizeInput {
  size: string;
  qtyOrdered: number;
}

export interface CreateLotItemInput {
  modelCode: string;
  color: string;
  colorHex: string;
  dueDate?: string;
  paymentStatus: PaymentStatus;
  unitPrice: number;
  subtotalAmount: number;
  vatRate: number;
  totalAmount: number;
  paidAmount: number;
  notes: string;
  sizes: SizeInput[];
}

export interface CreateBatchOrderInput {
  orderCode: string;
  orderDate: string;
  dueDate?: string;
  items: CreateLotItemInput[];
}

export interface UpdateLotInput {
  id: number;
  orderCode: string;
  orderDate: string;
  dueDate: string;
  modelCode: string;
  color: string;
  colorHex: string;
  isDone: boolean;
  paymentStatus: PaymentStatus;
  unitPrice: number;
  subtotalAmount: number;
  vatRate: number;
  totalAmount: number;
  paidAmount: number;
  notes: string;
  sizes: SizeInput[];
}

export interface PatchLotStatusInput {
  id: number;
  dueDate?: string;
  isDone?: boolean;
  paymentStatus?: PaymentStatus;
  colorHex?: string;
  unitPrice?: number;
  subtotalAmount?: number;
  vatRate?: number;
  totalAmount?: number;
  paidAmount?: number;
  notes?: string;
}

export interface ReceiveLineInput {
  lotId: number | null;
  orderCode: string;
  modelCode: string;
  color: string;
  size: string;
  qtyReceived: number;
  notes: string;
}

export interface BatchReceiveInput {
  receivedDate: string;
  lines: ReceiveLineInput[];
}

export interface UpdateReceivingInput {
  id: number;
  lotId: number | null;
  orderCode: string;
  modelCode: string;
  color: string;
  size: string;
  qtyReceived: number;
  receivedDate: string;
  notes: string;
}

export interface ExportRequest {
  format: "xlsx" | "orders_csv" | "receiving_csv";
  outputPath: string;
  lotIds?: number[];
  receivingIds?: number[];
}

export interface UpdateInfoDto {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  downloadUrl: string;
  releasePageUrl: string;
  assetName: string | null;
  assetSizeBytes: number | null;
  releaseNotes: string;
}

export interface UpdateCheckResultDto {
  status: "update_available" | "up_to_date" | "error";
  info: UpdateInfoDto | null;
  currentVersion: string;
  errorMessage: string | null;
}

export interface UpdateProgressEvent {
  downloaded: number;
  total: number | null;
  stage: "downloading" | "installing" | string;
}

export type InstallOutcome =
  | "restarting"
  | "installer_launched"
  | "opened_manually";

/* ======================== Expenses Module ======================== */

export type ExpenseType = "setup" | "monthly";
export type ExpensePaymentMethod = "bank" | "cash" | "card";
export type ReimbursementStatus = "fund" | "pending" | "reimbursed";

export interface ExpenseDto {
  id: number;
  expenseType: ExpenseType;
  branch: string;
  expenseDate: string;
  billingMonth: string;
  category: string;
  categoryColor: string;
  title: string;
  payer: string;
  paymentMethod: ExpensePaymentMethod;
  reimbursementStatus: ReimbursementStatus;
  reimbursedAt: string;
  amount: number;
  vendor: string;
  notes: string;
  receiptFile: string;
  receiptName: string;
  recurringTemplateId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateExpenseInput {
  expenseType: ExpenseType;
  branch: string;
  expenseDate: string;
  billingMonth?: string | null;
  category: string;
  title: string;
  payer: string;
  paymentMethod: ExpensePaymentMethod;
  reimbursementStatus: ReimbursementStatus;
  amount: number;
  vendor: string;
  notes: string;
  receiptFile: string;
  receiptName: string;
  recurringTemplateId?: number | null;
}

export interface UpdateExpenseInput {
  id: number;
  expenseType: ExpenseType;
  branch: string;
  expenseDate: string;
  billingMonth?: string | null;
  category: string;
  title: string;
  payer: string;
  paymentMethod: ExpensePaymentMethod;
  reimbursementStatus: ReimbursementStatus;
  amount: number;
  vendor: string;
  notes: string;
  receiptFile: string;
  receiptName: string;
}

export interface ExpenseBranchDto {
  id: number;
  name: string;
  sortOrder: number;
  setupCompleted: boolean;
  createdAt: string;
}

export interface UpsertBranchInput {
  id?: number | null;
  name: string;
}

export interface ExpenseCategoryDto {
  id: number;
  expenseType: ExpenseType;
  name: string;
  colorHex: string;
  sortOrder: number;
  updatedAt: string;
}

export interface UpsertExpenseCategoryInput {
  id?: number | null;
  expenseType: ExpenseType;
  name: string;
  colorHex: string;
}

export interface ExpensePayerDto {
  id: number;
  name: string;
  isFund: boolean;
  updatedAt: string;
}

export interface UpsertExpensePayerInput {
  id?: number | null;
  name: string;
  isFund: boolean;
}

export interface ExpenseBudgetDto {
  id: number;
  expenseType: ExpenseType;
  branch: string;
  periodKey: string;
  category: string;
  budgetAmount: number;
  updatedAt: string;
}

export interface UpsertExpenseBudgetInput {
  expenseType: ExpenseType;
  branch: string;
  periodKey: string;
  category: string;
  budgetAmount: number;
}

export interface RecurringExpenseDto {
  id: number;
  branch: string;
  category: string;
  categoryColor: string;
  title: string;
  payer: string;
  paymentMethod: ExpensePaymentMethod;
  reimbursementStatus: ReimbursementStatus;
  amount: number;
  dayOfMonth: number;
  vendor: string;
  notes: string;
  isActive: boolean;
  updatedAt: string;
}

export interface UpsertRecurringExpenseInput {
  id?: number | null;
  branch: string;
  category: string;
  title: string;
  payer: string;
  paymentMethod: ExpensePaymentMethod;
  reimbursementStatus: ReimbursementStatus;
  amount: number;
  dayOfMonth: number;
  vendor: string;
  notes: string;
  isActive: boolean;
}

export interface GenerateRecurringResultDto {
  createdCount: number;
  skippedCount: number;
  createdIds: number[];
}

export interface ExpenseOptionsDto {
  branches: ExpenseBranchDto[];
  categories: ExpenseCategoryDto[];
  payers: ExpensePayerDto[];
  budgets: ExpenseBudgetDto[];
  recurringTemplates: RecurringExpenseDto[];
  months: string[];
}

export interface ReceiptInfoDto {
  fileName: string;
  originalName: string;
  fullPath: string;
  exists: boolean;
  sizeBytes: number;
  mimeType: string;
  previewDataUrl: string | null;
}

export interface ExportExpensesRequest {
  format: "xlsx" | "csv";
  outputPath: string;
  expenseIds?: number[];
  scopeLabel?: string;
}

export interface LocalUploadFileDto {
  originalName: string;
  ext: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
}

export interface ParsedCsvSnapshotDto {
  lots: OrderLotDto[];
  receiving: ReceivingEntryDto[];
  result: ImportResultDto;
}

export interface CloudMigrationResultDto {
  lotsMigrated: number;
  receivingMigrated: number;
  expensesMigrated: number;
  receiptsUploaded: number;
}
