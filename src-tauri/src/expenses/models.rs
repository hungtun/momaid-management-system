use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseDto {
    pub id: i64,
    pub expense_type: String,
    pub branch: String,
    pub expense_date: String,
    pub billing_month: String,
    pub category: String,
    pub category_color: String,
    pub title: String,
    pub payer: String,
    pub payment_method: String,
    pub reimbursement_status: String,
    pub reimbursed_at: String,
    pub amount: i64,
    pub vendor: String,
    pub notes: String,
    pub receipt_file: String,
    pub receipt_name: String,
    pub recurring_template_id: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateExpenseInput {
    pub expense_type: String,
    pub branch: String,
    pub expense_date: String,
    pub billing_month: Option<String>,
    pub category: String,
    pub title: String,
    pub payer: String,
    pub payment_method: String,
    pub reimbursement_status: String,
    pub amount: i64,
    pub vendor: String,
    pub notes: String,
    pub receipt_file: String,
    pub receipt_name: String,
    pub recurring_template_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateExpenseInput {
    pub id: i64,
    pub expense_type: String,
    pub branch: String,
    pub expense_date: String,
    pub billing_month: Option<String>,
    pub category: String,
    pub title: String,
    pub payer: String,
    pub payment_method: String,
    pub reimbursement_status: String,
    pub amount: i64,
    pub vendor: String,
    pub notes: String,
    pub receipt_file: String,
    pub receipt_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseBranchDto {
    pub id: i64,
    pub name: String,
    pub sort_order: i64,
    pub setup_completed: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertBranchInput {
    pub id: Option<i64>,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseCategoryDto {
    pub id: i64,
    pub expense_type: String,
    pub name: String,
    pub color_hex: String,
    pub sort_order: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertExpenseCategoryInput {
    pub id: Option<i64>,
    pub expense_type: String,
    pub name: String,
    pub color_hex: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpensePayerDto {
    pub id: i64,
    pub name: String,
    pub is_fund: bool,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertExpensePayerInput {
    pub id: Option<i64>,
    pub name: String,
    pub is_fund: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseBudgetDto {
    pub id: i64,
    pub expense_type: String,
    pub branch: String,
    pub period_key: String,
    pub category: String,
    pub budget_amount: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertExpenseBudgetInput {
    pub expense_type: String,
    pub branch: String,
    pub period_key: String,
    pub category: String,
    pub budget_amount: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecurringExpenseDto {
    pub id: i64,
    pub branch: String,
    pub category: String,
    pub category_color: String,
    pub title: String,
    pub payer: String,
    pub payment_method: String,
    pub reimbursement_status: String,
    pub amount: i64,
    pub day_of_month: i64,
    pub vendor: String,
    pub notes: String,
    pub is_active: bool,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertRecurringExpenseInput {
    pub id: Option<i64>,
    pub branch: String,
    pub category: String,
    pub title: String,
    pub payer: String,
    pub payment_method: String,
    pub reimbursement_status: String,
    pub amount: i64,
    pub day_of_month: i64,
    pub vendor: String,
    pub notes: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateRecurringResultDto {
    pub created_count: usize,
    pub skipped_count: usize,
    pub created_ids: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseOptionsDto {
    pub branches: Vec<ExpenseBranchDto>,
    pub categories: Vec<ExpenseCategoryDto>,
    pub payers: Vec<ExpensePayerDto>,
    pub budgets: Vec<ExpenseBudgetDto>,
    pub recurring_templates: Vec<RecurringExpenseDto>,
    pub months: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptInfoDto {
    pub file_name: String,
    pub original_name: String,
    pub full_path: String,
    pub exists: bool,
    pub size_bytes: u64,
    pub mime_type: String,
    pub preview_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportExpensesRequest {
    pub format: String,
    pub output_path: String,
    pub expense_ids: Option<Vec<i64>>,
    pub scope_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalUploadFileDto {
    pub original_name: String,
    pub ext: String,
    pub mime_type: String,
    pub size_bytes: u64,
    pub base64: String,
}
