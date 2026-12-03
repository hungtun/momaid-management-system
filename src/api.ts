import { invoke } from "@tauri-apps/api/core";
import type {
  AnomalyDto,
  BatchReceiveInput,
  CatalogOptionsDto,
  CatalogSummaryDto,
  CreateBatchOrderInput,
  DashboardStatsDto,
  ExportRequest,
  ImportPreviewDto,
  ImportResultDto,
  OrderLotDto,
  PatchLotStatusInput,
  ReceivingEntryDto,
  SavedColorDto,
  SavedModelDto,
  InstallOutcome,
  UpdateCheckResultDto,
  UpdateLotInput,
  UpdateReceivingInput,
  UpsertSavedColorInput,
  UpsertSavedModelInput,
} from "./types";

export const api = {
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
  clearAllData: () => invoke<void>("clear_all_data"),
  exportData: (req: ExportRequest) => invoke<string>("export_data", { req }),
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
};
