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
  items: CreateLotItemInput[];
}

export interface UpdateLotInput {
  id: number;
  orderCode: string;
  orderDate: string;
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
