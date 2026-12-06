use crate::db::{AppError, AppResult};
use crate::expenses::exporter::{export_expenses_csv, export_expenses_xlsx};
use crate::expenses::models::{
    CreateExpenseInput, ExpenseBranchDto, ExpenseBudgetDto, ExpenseCategoryDto, ExpenseDto,
    ExpenseOptionsDto, ExpensePayerDto, ExportExpensesRequest, GenerateRecurringResultDto,
    LocalUploadFileDto, ReceiptInfoDto, RecurringExpenseDto, UpdateExpenseInput, UpsertBranchInput,
    UpsertExpenseBudgetInput, UpsertExpenseCategoryInput, UpsertExpensePayerInput,
    UpsertRecurringExpenseInput,
};
use crate::expenses::receipts::{
    copy_receipt_into_dir, read_file_for_upload, read_receipt_from_dir, remove_receipt_if_unused,
    resolve_receipt_path, write_cached_receipt,
};
use crate::expenses::repository;
use crate::factory_orders::commands::DbState;
use std::collections::HashSet;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};

fn map_err(e: AppError) -> String {
    e.to_string()
}

fn receipts_dir(app: &AppHandle) -> AppResult<PathBuf> {
    let data_dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| AppError::Validation(format!("Không xác định được thư mục dữ liệu: {}", e)))?;
    Ok(data_dir.join("receipts"))
}

#[tauri::command]
pub fn list_expenses(state: State<'_, DbState>) -> Result<Vec<ExpenseDto>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::list_expenses(&conn).map_err(map_err)
}

#[tauri::command]
pub fn get_expense_options(state: State<'_, DbState>) -> Result<ExpenseOptionsDto, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::get_expense_options(&conn).map_err(map_err)
}

#[tauri::command]
pub fn create_expense(
    state: State<'_, DbState>,
    input: CreateExpenseInput,
) -> Result<i64, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::create_expense(&mut conn, input).map_err(map_err)
}

#[tauri::command]
pub fn update_expense(
    app: AppHandle,
    state: State<'_, DbState>,
    input: UpdateExpenseInput,
) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    let obsolete = repository::update_expense(&mut conn, input).map_err(map_err)?;
    if let Some(old_file) = obsolete {
        if let Ok(dir) = receipts_dir(&app) {
            let _ = remove_receipt_if_unused(&conn, &dir, &old_file);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn delete_expense(
    app: AppHandle,
    state: State<'_, DbState>,
    id: i64,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let obsolete = repository::delete_expense(&conn, id).map_err(map_err)?;
    if let Some(old_file) = obsolete {
        if let Ok(dir) = receipts_dir(&app) {
            let _ = remove_receipt_if_unused(&conn, &dir, &old_file);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn duplicate_expense(state: State<'_, DbState>, id: i64) -> Result<i64, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::duplicate_expense(&mut conn, id).map_err(map_err)
}

#[tauri::command]
pub fn set_expense_reimbursement(
    state: State<'_, DbState>,
    id: i64,
    status: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::set_expense_reimbursement(&conn, id, &status).map_err(map_err)
}

#[tauri::command]
pub fn reimburse_payer_batch(
    state: State<'_, DbState>,
    payer: String,
    expense_type: Option<String>,
    branch: Option<String>,
    billing_month: Option<String>,
) -> Result<usize, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::reimburse_payer_batch(
        &mut conn,
        &payer,
        expense_type.as_deref(),
        branch.as_deref(),
        billing_month.as_deref(),
    )
    .map_err(map_err)
}

#[tauri::command]
pub fn upsert_expense_branch(
    state: State<'_, DbState>,
    input: UpsertBranchInput,
) -> Result<ExpenseBranchDto, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::upsert_expense_branch(&mut conn, input).map_err(map_err)
}

#[tauri::command]
pub fn delete_expense_branch(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::delete_expense_branch(&conn, id).map_err(map_err)
}

#[tauri::command]
pub fn set_branch_setup_completed(
    state: State<'_, DbState>,
    id: i64,
    completed: bool,
) -> Result<ExpenseBranchDto, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::set_branch_setup_completed(&conn, id, completed).map_err(map_err)
}

#[tauri::command]
pub fn upsert_expense_category(
    state: State<'_, DbState>,
    input: UpsertExpenseCategoryInput,
) -> Result<ExpenseCategoryDto, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::upsert_expense_category(&mut conn, input).map_err(map_err)
}

#[tauri::command]
pub fn delete_expense_category(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::delete_expense_category(&conn, id).map_err(map_err)
}

#[tauri::command]
pub fn upsert_expense_payer(
    state: State<'_, DbState>,
    input: UpsertExpensePayerInput,
) -> Result<ExpensePayerDto, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::upsert_expense_payer(&mut conn, input).map_err(map_err)
}

#[tauri::command]
pub fn delete_expense_payer(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::delete_expense_payer(&conn, id).map_err(map_err)
}

#[tauri::command]
pub fn upsert_expense_budget(
    state: State<'_, DbState>,
    input: UpsertExpenseBudgetInput,
) -> Result<ExpenseBudgetDto, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::upsert_expense_budget(&conn, input).map_err(map_err)
}

#[tauri::command]
pub fn delete_expense_budget(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::delete_expense_budget(&conn, id).map_err(map_err)
}

#[tauri::command]
pub fn upsert_recurring_expense(
    state: State<'_, DbState>,
    input: UpsertRecurringExpenseInput,
) -> Result<RecurringExpenseDto, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::upsert_recurring_expense(&mut conn, input).map_err(map_err)
}

#[tauri::command]
pub fn delete_recurring_expense(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::delete_recurring_expense(&conn, id).map_err(map_err)
}

#[tauri::command]
pub fn generate_recurring_expenses(
    state: State<'_, DbState>,
    billing_month: String,
    branch: Option<String>,
) -> Result<GenerateRecurringResultDto, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::generate_recurring_expenses(&mut conn, &billing_month, branch.as_deref())
        .map_err(map_err)
}

#[tauri::command]
pub fn save_expense_receipt(app: AppHandle, source_path: String) -> Result<ReceiptInfoDto, String> {
    let dir = receipts_dir(&app).map_err(map_err)?;
    copy_receipt_into_dir(PathBuf::from(source_path).as_path(), &dir).map_err(map_err)
}

#[tauri::command]
pub fn read_expense_receipt(
    app: AppHandle,
    file_name: String,
    original_name: String,
) -> Result<ReceiptInfoDto, String> {
    let dir = receipts_dir(&app).map_err(map_err)?;
    read_receipt_from_dir(&file_name, &original_name, &dir).map_err(map_err)
}

#[tauri::command]
pub fn delete_orphan_receipt(
    app: AppHandle,
    state: State<'_, DbState>,
    file_name: String,
) -> Result<(), String> {
    let dir = receipts_dir(&app).map_err(map_err)?;
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    remove_receipt_if_unused(&conn, &dir, &file_name).map_err(map_err)
}

#[tauri::command]
pub fn open_expense_receipt(app: AppHandle, file_name: String) -> Result<(), String> {
    let dir = receipts_dir(&app).map_err(map_err)?;
    let full_path = resolve_receipt_path(&dir, &file_name).map_err(map_err)?;
    if !full_path.is_file() {
        return Err("Không tìm thấy tệp hóa đơn trên máy".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&full_path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn export_expenses_data(
    state: State<'_, DbState>,
    req: ExportExpensesRequest,
) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut expenses = repository::list_expenses(&conn).map_err(map_err)?;
    if let Some(ids) = &req.expense_ids {
        let filter: HashSet<i64> = ids.iter().copied().collect();
        expenses.retain(|e| filter.contains(&e.id));
    }

    let out_path = PathBuf::from(&req.output_path);
    match req.format.as_str() {
        "xlsx" => {
            export_expenses_xlsx(&out_path, &expenses, req.scope_label.as_deref()).map_err(map_err)?
        }
        "csv" => export_expenses_csv(&out_path, &expenses).map_err(map_err)?,
        other => return Err(format!("Định dạng xuất không hỗ trợ: {}", other)),
    }

    Ok(req.output_path)
}

#[tauri::command]
pub fn read_local_file_for_upload(source_path: String) -> Result<LocalUploadFileDto, String> {
    read_file_for_upload(PathBuf::from(source_path).as_path()).map_err(map_err)
}

#[tauri::command]
pub fn read_local_receipt_for_migration(
    app: AppHandle,
    file_name: String,
) -> Result<LocalUploadFileDto, String> {
    let dir = receipts_dir(&app).map_err(map_err)?;
    let full = resolve_receipt_path(&dir, &file_name).map_err(map_err)?;
    read_file_for_upload(&full).map_err(map_err)
}

#[tauri::command]
pub fn cache_cloud_receipt(
    app: AppHandle,
    file_name: String,
    base64: String,
) -> Result<String, String> {
    let data_dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Không xác định được thư mục dữ liệu: {}", e))?;
    let cache_dir = data_dir.join("receipts_cache");
    let dest = write_cached_receipt(&cache_dir, &file_name, &base64).map_err(map_err)?;
    Ok(dest.to_string_lossy().to_string())
}

#[tauri::command]
pub fn open_cached_receipt(app: AppHandle, file_name: String) -> Result<(), String> {
    let data_dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Không xác định được thư mục dữ liệu: {}", e))?;
    let cache_dir = data_dir.join("receipts_cache");
    let full_path = resolve_receipt_path(&cache_dir, &file_name).map_err(map_err)?;
    if !full_path.is_file() {
        return Err("Không tìm thấy tệp hóa đơn đã tải về".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&full_path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn export_expenses_payload(
    format: String,
    output_path: String,
    expenses: Vec<ExpenseDto>,
    scope_label: Option<String>,
) -> Result<String, String> {
    let out_path = PathBuf::from(&output_path);
    match format.as_str() {
        "xlsx" => {
            export_expenses_xlsx(&out_path, &expenses, scope_label.as_deref()).map_err(map_err)?
        }
        "csv" => export_expenses_csv(&out_path, &expenses).map_err(map_err)?,
        other => return Err(format!("Định dạng xuất không hỗ trợ: {}", other)),
    }
    Ok(output_path)
}
