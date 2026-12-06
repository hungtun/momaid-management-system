pub mod db;
pub mod expenses;
pub mod factory_orders;
pub mod updater;

use db::open_connection;
use expenses::commands::{
    cache_cloud_receipt, create_expense, delete_expense, delete_expense_branch,
    delete_expense_budget, delete_expense_category, delete_expense_payer, delete_orphan_receipt,
    delete_recurring_expense, duplicate_expense, export_expenses_data, export_expenses_payload,
    generate_recurring_expenses, get_expense_options, list_expenses, open_cached_receipt,
    open_expense_receipt, read_expense_receipt, read_local_file_for_upload,
    read_local_receipt_for_migration, reimburse_payer_batch, save_expense_receipt,
    set_branch_setup_completed, set_expense_reimbursement, update_expense, upsert_expense_branch,
    upsert_expense_budget, upsert_expense_category, upsert_expense_payer, upsert_recurring_expense,
};
use factory_orders::commands::{
    clear_all_data, create_batch_order, create_receiving_batch, delete_order_lot,
    delete_receiving_entry, delete_saved_color, delete_saved_model, export_data,
    export_factory_payload, fix_duplicate_size, get_catalog_options, get_catalog_summary,
    get_dashboard_stats, get_next_order_code, import_csv_files, list_anomalies, list_order_lots,
    list_receiving_entries, list_saved_colors, list_saved_models, parse_csv_files_snapshot,
    patch_lot_status, preview_csv_files, resolve_anomaly, reveal_in_finder, send_native_notification,
    update_order_lot, update_receiving_entry, upsert_saved_color, upsert_saved_model, DbState,
};
use std::sync::Mutex;
use tauri::Manager;
use updater::{check_for_updates, get_app_version, install_update, open_external_url};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_local_data_dir()
                .expect("failed to resolve app local data dir");
            let db_path = data_dir.join("momaid.sqlite");
            let conn = open_connection(&db_path).expect("failed to open sqlite database");
            app.manage(DbState {
                conn: Mutex::new(conn),
            });

            #[cfg(target_os = "macos")]
            if let Some(window) = app.get_webview_window("main") {
                use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial};
                if let Err(err) =
                    apply_vibrancy(&window, NSVisualEffectMaterial::Sidebar, None, None)
                {
                    eprintln!("Warning: apply_vibrancy failed: {err}");
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_order_lots,
            get_dashboard_stats,
            get_next_order_code,
            get_catalog_options,
            create_batch_order,
            update_order_lot,
            patch_lot_status,
            delete_order_lot,
            list_receiving_entries,
            create_receiving_batch,
            update_receiving_entry,
            delete_receiving_entry,
            list_anomalies,
            resolve_anomaly,
            fix_duplicate_size,
            get_catalog_summary,
            preview_csv_files,
            import_csv_files,
            clear_all_data,
            export_data,
            export_factory_payload,
            parse_csv_files_snapshot,
            reveal_in_finder,
            list_saved_colors,
            upsert_saved_color,
            delete_saved_color,
            list_saved_models,
            upsert_saved_model,
            delete_saved_model,
            send_native_notification,
            list_expenses,
            get_expense_options,
            create_expense,
            update_expense,
            delete_expense,
            duplicate_expense,
            set_expense_reimbursement,
            reimburse_payer_batch,
            upsert_expense_branch,
            delete_expense_branch,
            set_branch_setup_completed,
            upsert_expense_category,
            delete_expense_category,
            upsert_expense_payer,
            delete_expense_payer,
            upsert_expense_budget,
            delete_expense_budget,
            upsert_recurring_expense,
            delete_recurring_expense,
            generate_recurring_expenses,
            save_expense_receipt,
            read_expense_receipt,
            delete_orphan_receipt,
            open_expense_receipt,
            export_expenses_data,
            export_expenses_payload,
            read_local_file_for_upload,
            read_local_receipt_for_migration,
            cache_cloud_receipt,
            open_cached_receipt,
            get_app_version,
            check_for_updates,
            install_update,
            open_external_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
