pub mod db;
pub mod factory_orders;
pub mod updater;

use db::open_connection;
use factory_orders::commands::{
    clear_all_data, create_batch_order, create_receiving_batch, delete_order_lot,
    delete_receiving_entry, delete_saved_color, delete_saved_model, export_data,
    fix_duplicate_size, get_catalog_options, get_catalog_summary, get_dashboard_stats,
    get_next_order_code, import_csv_files, list_anomalies, list_order_lots,
    list_receiving_entries, list_saved_colors, list_saved_models, patch_lot_status,
    preview_csv_files, resolve_anomaly, reveal_in_finder, update_order_lot,
    update_receiving_entry, upsert_saved_color, upsert_saved_model, DbState,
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
            reveal_in_finder,
            list_saved_colors,
            upsert_saved_color,
            delete_saved_color,
            list_saved_models,
            upsert_saved_model,
            delete_saved_model,
            get_app_version,
            check_for_updates,
            install_update,
            open_external_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
