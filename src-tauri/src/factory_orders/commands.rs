use crate::db::{init_schema, AppError};
use crate::factory_orders::csv_import::{import_csv_into_db, preview_csv_import};
use crate::factory_orders::exporter::{
    export_orders_csv, export_receiving_csv, export_workbook_xlsx,
};
use crate::factory_orders::models::{
    AnomalyDto, BatchReceiveInput, CatalogOptionsDto, CatalogSummaryDto, CreateBatchOrderInput,
    DashboardStatsDto, ExportRequest, ImportPreviewDto, ImportResultDto, OrderLotDto,
    ParsedCsvSnapshotDto, PatchLotStatusInput, ReceivingEntryDto, SavedColorDto, SavedModelDto,
    UpdateLotInput, UpdateReceivingInput, UpsertSavedColorInput, UpsertSavedModelInput,
};
use crate::factory_orders::repository;
use rusqlite::Connection;
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

pub struct DbState {
    pub conn: Mutex<Connection>,
}

fn map_err(e: AppError) -> String {
    e.to_string()
}

#[tauri::command]
pub fn list_order_lots(state: State<'_, DbState>) -> Result<Vec<OrderLotDto>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::list_order_lots(&conn).map_err(map_err)
}

#[tauri::command]
pub fn get_dashboard_stats(state: State<'_, DbState>) -> Result<DashboardStatsDto, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::get_dashboard_stats(&conn).map_err(map_err)
}

#[tauri::command]
pub fn get_next_order_code(state: State<'_, DbState>) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::get_next_order_code(&conn).map_err(map_err)
}

#[tauri::command]
pub fn get_catalog_options(state: State<'_, DbState>) -> Result<CatalogOptionsDto, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::get_catalog_options(&conn).map_err(map_err)
}

#[tauri::command]
pub fn create_batch_order(
    state: State<'_, DbState>,
    input: CreateBatchOrderInput,
) -> Result<Vec<i64>, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::create_batch_order(&mut conn, input).map_err(map_err)
}

#[tauri::command]
pub fn update_order_lot(
    state: State<'_, DbState>,
    input: UpdateLotInput,
) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::update_order_lot(&mut conn, input).map_err(map_err)
}

#[tauri::command]
pub fn patch_lot_status(
    state: State<'_, DbState>,
    input: PatchLotStatusInput,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::patch_lot_status(&conn, input).map_err(map_err)
}

#[tauri::command]
pub fn delete_order_lot(state: State<'_, DbState>, lot_id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::delete_order_lot(&conn, lot_id).map_err(map_err)
}

#[tauri::command]
pub fn list_receiving_entries(
    state: State<'_, DbState>,
    lot_id: Option<i64>,
    unlinked_only: bool,
) -> Result<Vec<ReceivingEntryDto>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::list_receiving_entries(&conn, lot_id, unlinked_only).map_err(map_err)
}

#[tauri::command]
pub fn create_receiving_batch(
    state: State<'_, DbState>,
    input: BatchReceiveInput,
) -> Result<Vec<i64>, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::create_receiving_batch(&mut conn, input).map_err(map_err)
}

#[tauri::command]
pub fn update_receiving_entry(
    state: State<'_, DbState>,
    input: UpdateReceivingInput,
) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::update_receiving_entry(&mut conn, input).map_err(map_err)
}

#[tauri::command]
pub fn delete_receiving_entry(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::delete_receiving_entry(&conn, id).map_err(map_err)
}

#[tauri::command]
pub fn list_anomalies(
    state: State<'_, DbState>,
    include_resolved: bool,
) -> Result<Vec<AnomalyDto>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::list_anomalies(&conn, include_resolved).map_err(map_err)
}

#[tauri::command]
pub fn resolve_anomaly(
    state: State<'_, DbState>,
    anomaly_id: i64,
    resolved: bool,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::resolve_anomaly(&conn, anomaly_id, resolved).map_err(map_err)
}

#[tauri::command]
pub fn fix_duplicate_size(
    state: State<'_, DbState>,
    lot_id: i64,
    old_size: String,
    new_size: String,
) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::fix_duplicate_size(&mut conn, lot_id, &old_size, &new_size).map_err(map_err)
}

#[tauri::command]
pub fn get_catalog_summary(state: State<'_, DbState>) -> Result<Vec<CatalogSummaryDto>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::get_catalog_summary(&conn).map_err(map_err)
}

#[tauri::command]
pub fn preview_csv_files(
    orders_path: Option<String>,
    receiving_path: Option<String>,
) -> Result<ImportPreviewDto, String> {
    let orders_str = match orders_path {
        Some(p) if !p.trim().is_empty() => Some(std::fs::read_to_string(p).map_err(|e| e.to_string())?),
        _ => None,
    };
    let receiving_str = match receiving_path {
        Some(p) if !p.trim().is_empty() => Some(std::fs::read_to_string(p).map_err(|e| e.to_string())?),
        _ => None,
    };
    preview_csv_import(orders_str.as_deref(), receiving_str.as_deref()).map_err(map_err)
}

#[tauri::command]
pub fn import_csv_files(
    state: State<'_, DbState>,
    orders_path: Option<String>,
    receiving_path: Option<String>,
    replace_existing: bool,
) -> Result<ImportResultDto, String> {
    let orders_str = match orders_path {
        Some(p) if !p.trim().is_empty() => Some(std::fs::read_to_string(p).map_err(|e| e.to_string())?),
        _ => None,
    };
    let receiving_str = match receiving_path {
        Some(p) if !p.trim().is_empty() => Some(std::fs::read_to_string(p).map_err(|e| e.to_string())?),
        _ => None,
    };
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    import_csv_into_db(
        &mut conn,
        orders_str.as_deref(),
        receiving_str.as_deref(),
        replace_existing,
    )
    .map_err(map_err)
}

#[tauri::command]
pub fn clear_all_data(state: State<'_, DbState>) -> Result<(), String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::clear_all_data(&mut conn).map_err(map_err)
}

#[tauri::command]
pub fn export_data(state: State<'_, DbState>, req: ExportRequest) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut lots = repository::list_order_lots(&conn).map_err(map_err)?;
    if let Some(ids) = &req.lot_ids {
        let filter: HashSet<i64> = ids.iter().copied().collect();
        lots.retain(|l| filter.contains(&l.id));
    }

    let mut entries = repository::list_receiving_entries(&conn, None, false).map_err(map_err)?;
    if let Some(ids) = &req.receiving_ids {
        let filter: HashSet<i64> = ids.iter().copied().collect();
        entries.retain(|e| filter.contains(&e.id));
    }

    let catalog = repository::get_catalog_summary(&conn).map_err(map_err)?;
    let out_path = PathBuf::from(&req.output_path);

    match req.format.as_str() {
        "xlsx" => export_workbook_xlsx(&out_path, &lots, &entries, &catalog).map_err(map_err)?,
        "orders_csv" => export_orders_csv(&out_path, &lots).map_err(map_err)?,
        "receiving_csv" => export_receiving_csv(&out_path, &entries).map_err(map_err)?,
        other => return Err(format!("Định dạng xuất không hỗ trợ: {}", other)),
    }

    Ok(req.output_path)
}

#[tauri::command]
pub fn export_factory_payload(
    format: String,
    output_path: String,
    lots: Vec<OrderLotDto>,
    entries: Vec<ReceivingEntryDto>,
    catalog: Vec<CatalogSummaryDto>,
) -> Result<String, String> {
    let out_path = PathBuf::from(&output_path);
    match format.as_str() {
        "xlsx" => export_workbook_xlsx(&out_path, &lots, &entries, &catalog).map_err(map_err)?,
        "orders_csv" => export_orders_csv(&out_path, &lots).map_err(map_err)?,
        "receiving_csv" => export_receiving_csv(&out_path, &entries).map_err(map_err)?,
        other => return Err(format!("Định dạng xuất không hỗ trợ: {}", other)),
    }
    Ok(output_path)
}

#[tauri::command]
pub fn parse_csv_files_snapshot(
    orders_path: Option<String>,
    receiving_path: Option<String>,
) -> Result<ParsedCsvSnapshotDto, String> {
    let orders_str = match orders_path {
        Some(p) if !p.trim().is_empty() => {
            Some(std::fs::read_to_string(p).map_err(|e| e.to_string())?)
        }
        _ => None,
    };
    let receiving_str = match receiving_path {
        Some(p) if !p.trim().is_empty() => {
            Some(std::fs::read_to_string(p).map_err(|e| e.to_string())?)
        }
        _ => None,
    };
    let mut mem_conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
    init_schema(&mem_conn).map_err(map_err)?;
    let result = import_csv_into_db(
        &mut mem_conn,
        orders_str.as_deref(),
        receiving_str.as_deref(),
        true,
    )
    .map_err(map_err)?;
    let lots = repository::list_order_lots(&mem_conn).map_err(map_err)?;
    let receiving = repository::list_receiving_entries(&mem_conn, None, false).map_err(map_err)?;
    Ok(ParsedCsvSnapshotDto {
        lots,
        receiving,
        result,
    })
}

#[tauri::command]
pub fn reveal_in_finder(path: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(["-R", &path])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = path;
    }
    Ok(())
}

#[tauri::command]
pub fn list_saved_colors(state: State<'_, DbState>) -> Result<Vec<SavedColorDto>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::list_saved_colors(&conn).map_err(map_err)
}

#[tauri::command]
pub fn upsert_saved_color(
    state: State<'_, DbState>,
    input: UpsertSavedColorInput,
) -> Result<SavedColorDto, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::upsert_saved_color(&mut conn, input).map_err(map_err)
}

#[tauri::command]
pub fn delete_saved_color(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::delete_saved_color(&conn, id).map_err(map_err)
}

#[tauri::command]
pub fn list_saved_models(state: State<'_, DbState>) -> Result<Vec<SavedModelDto>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::list_saved_models(&conn).map_err(map_err)
}

#[tauri::command]
pub fn upsert_saved_model(
    state: State<'_, DbState>,
    input: UpsertSavedModelInput,
) -> Result<SavedModelDto, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::upsert_saved_model(&conn, input).map_err(map_err)
}

#[tauri::command]
pub fn delete_saved_model(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    repository::delete_saved_model(&conn, id).map_err(map_err)
}

#[tauri::command]
pub fn send_native_notification(title: String, body: String) -> Result<(), String> {
    let clean_title = title.replace(['\r', '\n'], " ").trim().to_string();
    let clean_body = body.replace(['\r', '\n'], " ").trim().to_string();
    if clean_title.is_empty() && clean_body.is_empty() {
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("osascript")
            .args([
                "-e",
                "on run argv",
                "-e",
                "display notification (item 2 of argv) with title (item 1 of argv) sound name \"Glass\"",
                "-e",
                "end run",
                "--",
                &clean_title,
                &clean_body,
            ])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (clean_title, clean_body);
    }
    Ok(())
}
