use serde::{Deserialize, Serialize};
use std::collections::HashMap;

fn default_vat_rate() -> i64 {
    8
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderSizeDto {
    pub id: i64,
    pub size: String,
    pub qty_ordered: i64,
    pub qty_received: i64,
    pub qty_remaining: i64,
    pub sheet_received_snapshot: Option<i64>,
    pub sort_order: i64,
    pub is_extra_size: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderLotDto {
    pub id: i64,
    pub order_code: String,
    pub order_date: String,
    #[serde(default)]
    pub due_date: String,
    pub model_code: String,
    pub color: String,
    pub color_hex: String,
    pub is_done: bool,
    pub payment_status: String,
    pub unit_price: i64,
    pub subtotal_amount: i64,
    pub vat_rate: i64,
    pub vat_amount: i64,
    pub total_amount: i64,
    pub paid_amount: i64,
    pub remaining_amount: i64,
    pub notes: String,
    pub sizes: Vec<OrderSizeDto>,
    pub total_ordered: i64,
    pub total_received: i64,
    pub total_remaining: i64,
    pub fulfillment_status: String,
    pub receiving_count: i64,
    pub has_size_imbalance: bool,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceivingEntryDto {
    pub id: i64,
    pub lot_id: Option<i64>,
    pub order_code: String,
    pub model_code: String,
    pub color: String,
    pub color_hex: String,
    pub size: String,
    pub qty_received: i64,
    pub received_date: String,
    pub notes: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnomalyDto {
    pub id: i64,
    pub kind: String,
    pub severity: String,
    pub summary: String,
    pub details: String,
    pub lot_id: Option<i64>,
    pub receiving_id: Option<i64>,
    pub resolved: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardStatsDto {
    pub total_lots: i64,
    pub unique_order_codes: i64,
    pub total_ordered: i64,
    pub total_received: i64,
    pub total_remaining: i64,
    pub shortage_lots: i64,
    pub completed_lots: i64,
    pub unpaid_lots: i64,
    pub total_order_amount: i64,
    pub total_paid_amount: i64,
    pub total_unpaid_amount: i64,
    pub unlinked_receipts: i64,
    pub open_anomalies: i64,
    pub size_imbalance_lots: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSummaryDto {
    pub model_code: String,
    pub color: String,
    pub color_hex: String,
    pub lot_count: i64,
    pub total_ordered: i64,
    pub total_received: i64,
    pub total_remaining: i64,
    pub total_amount: i64,
    pub paid_amount: i64,
    pub remaining_amount: i64,
    pub last_order_date: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedColorDto {
    pub id: i64,
    pub name: String,
    pub hex: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertSavedColorInput {
    pub id: Option<i64>,
    pub name: String,
    pub hex: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedModelDto {
    pub id: i64,
    pub code: String,
    pub display_name: String,
    pub default_unit_price: i64,
    pub notes: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertSavedModelInput {
    pub id: Option<i64>,
    pub code: String,
    #[serde(default)]
    pub display_name: String,
    #[serde(default)]
    pub default_unit_price: i64,
    #[serde(default)]
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogOptionsDto {
    pub model_codes: Vec<String>,
    pub colors: Vec<String>,
    pub color_swatches: HashMap<String, String>,
    pub saved_colors: Vec<SavedColorDto>,
    pub saved_models: Vec<SavedModelDto>,
    pub order_codes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreviewDto {
    pub order_rows_parsed: usize,
    pub order_lots_count: usize,
    pub receiving_rows_parsed: usize,
    pub duplicate_size_warnings: usize,
    pub unlinked_receipt_warnings: usize,
    pub unknown_lot_warnings: usize,
    pub missing_date_warnings: usize,
    pub sample_warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResultDto {
    pub order_lots_imported: usize,
    pub order_sizes_imported: usize,
    pub receiving_entries_imported: usize,
    pub anomalies_detected: usize,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SizeInput {
    pub size: String,
    pub qty_ordered: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateLotItemInput {
    pub model_code: String,
    pub color: String,
    #[serde(default)]
    pub color_hex: String,
    #[serde(default)]
    pub due_date: String,
    pub payment_status: String,
    #[serde(default)]
    pub unit_price: i64,
    #[serde(default)]
    pub subtotal_amount: i64,
    #[serde(default = "default_vat_rate")]
    pub vat_rate: i64,
    #[serde(default)]
    pub total_amount: i64,
    #[serde(default)]
    pub paid_amount: i64,
    pub notes: String,
    pub sizes: Vec<SizeInput>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateBatchOrderInput {
    pub order_code: String,
    pub order_date: String,
    #[serde(default)]
    pub due_date: String,
    pub items: Vec<CreateLotItemInput>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateLotInput {
    pub id: i64,
    pub order_code: String,
    pub order_date: String,
    #[serde(default)]
    pub due_date: String,
    pub model_code: String,
    pub color: String,
    #[serde(default)]
    pub color_hex: String,
    pub is_done: bool,
    pub payment_status: String,
    #[serde(default)]
    pub unit_price: i64,
    #[serde(default)]
    pub subtotal_amount: i64,
    #[serde(default = "default_vat_rate")]
    pub vat_rate: i64,
    #[serde(default)]
    pub total_amount: i64,
    #[serde(default)]
    pub paid_amount: i64,
    pub notes: String,
    pub sizes: Vec<SizeInput>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchLotStatusInput {
    pub id: i64,
    pub due_date: Option<String>,
    pub is_done: Option<bool>,
    pub payment_status: Option<String>,
    pub color_hex: Option<String>,
    pub unit_price: Option<i64>,
    pub subtotal_amount: Option<i64>,
    pub vat_rate: Option<i64>,
    pub total_amount: Option<i64>,
    pub paid_amount: Option<i64>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiveLineInput {
    pub lot_id: Option<i64>,
    pub order_code: String,
    pub model_code: String,
    pub color: String,
    pub size: String,
    pub qty_received: i64,
    pub notes: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchReceiveInput {
    pub received_date: String,
    pub lines: Vec<ReceiveLineInput>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateReceivingInput {
    pub id: i64,
    pub lot_id: Option<i64>,
    pub order_code: String,
    pub model_code: String,
    pub color: String,
    pub size: String,
    pub qty_received: i64,
    pub received_date: String,
    pub notes: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest {
    pub format: String,
    pub output_path: String,
    pub lot_ids: Option<Vec<i64>>,
    pub receiving_ids: Option<Vec<i64>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedCsvSnapshotDto {
    pub lots: Vec<OrderLotDto>,
    pub receiving: Vec<ReceivingEntryDto>,
    pub result: ImportResultDto,
}
