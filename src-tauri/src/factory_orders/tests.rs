#[cfg(test)]
mod tests {
    use crate::db::init_schema;
    use crate::factory_orders::csv_import::{import_csv_into_db, parse_vn_date};
    use crate::factory_orders::exporter::{
        export_orders_csv, export_receiving_csv, export_workbook_xlsx,
    };
    use crate::factory_orders::models::{
        BatchReceiveInput, CreateBatchOrderInput, CreateLotItemInput, PatchLotStatusInput,
        ReceiveLineInput, SizeInput, UpdateReceivingInput, UpsertSavedColorInput,
        UpsertSavedModelInput,
    };
    use crate::factory_orders::repository;
    use rusqlite::Connection;
    use std::path::PathBuf;

    const SAMPLE_ORDERS_CSV: &str = "\u{feff}ngày đặt ,mã đặt,mẫu,màu,size,số lượng đặt,số lượng đã nhập,còn thiếu,,,,,,,,,,
10/10/2025,mm33,KLW,Đen,S,72,52,20,\"Đã cắt 72c mỗi size
Nhưng chia ra may thành 2 lô.\",,,,,,,,,
,mm33,KLW,Đen,M,72,52,20,,\"Lô 1 (36c mỗi size).\",,,,,,,,
,mm33,KLW,Đen,L,72,51,21,,,,,,,,,,
31/7/2026,mm41,STR,Rêu,S,20,18,2,,,,,,,,,,
,mm41,STR,Rêu,M,30,31,-1,,,,,,,,,,
,mm41,STR,Rêu,S,20,20,0,DONE. ĐÃ TT,,,,,,,,,
,,,,,,0,0,,,,,,,,,,";

    const SAMPLE_RECEIVING_CSV: &str = "\u{feff}Cột 1,Màu,size,mã đặt,số lượng,ngày ,,
KLW,Đen,S,mm33,52,15/10/2025,,
KLW,Đen,M,mm33,52,15/10/2025,,
KLW,Đen,L,mm33,51,15/10/2025,,
STR,Rêu,S,mm41,18,05/08/2026,,
STR,Rêu,M,mm41,31,05/08/2026,,
STR,Rêu,L,mm41,20,05/08/2026,,
STR,Rêu,M,,5,06/08/2026,,Chưa rõ mã
KLW,Đen,S,mm33,1,,,Chuyển kho";

    fn memory_db() -> Connection {
        let conn = Connection::open_in_memory().expect("open in-memory db");
        init_schema(&conn).expect("init schema");
        conn
    }

    #[test]
    fn test_vn_date_parser() {
        assert_eq!(parse_vn_date("31/7/2026"), Some("2026-07-31".to_string()));
        assert_eq!(parse_vn_date("01/05/2025"), Some("2025-05-01".to_string()));
        assert_eq!(parse_vn_date("2026-11-16"), Some("2026-11-16".to_string()));
        assert_eq!(parse_vn_date(""), None);
    }

    #[test]
    fn test_csv_import_anomalies_and_clear() {
        let mut conn = memory_db();

        // Starts completely empty
        let empty_lots = repository::list_order_lots(&conn).expect("list empty");
        assert!(empty_lots.is_empty());

        let imported = import_csv_into_db(
            &mut conn,
            Some(SAMPLE_ORDERS_CSV),
            Some(SAMPLE_RECEIVING_CSV),
            true,
        )
        .expect("import works");

        assert_eq!(imported.order_lots_imported, 2);
        assert_eq!(imported.receiving_entries_imported, 8);
        assert!(imported.anomalies_detected >= 3);

        let lots = repository::list_order_lots(&conn).expect("list lots");
        let stats = repository::get_dashboard_stats(&conn).expect("stats");
        assert_eq!(stats.total_lots, 2);
        assert_eq!(stats.unlinked_receipts, 1);

        // Multi-line note preserved on mm33 KLW Đen
        let mm33 = lots
            .iter()
            .find(|l| l.order_code == "mm33" && l.model_code == "KLW")
            .expect("mm33 exists");
        assert!(mm33.notes.contains("Đã cắt 72c mỗi size"));
        assert!(mm33.notes.contains("Lô 1 (36c mỗi size)."));

        // Duplicate size detection + extra received L on mm41 STR Rêu
        let mm41 = lots
            .iter()
            .find(|l| l.order_code == "mm41" && l.model_code == "STR")
            .expect("mm41 exists");
        assert_eq!(mm41.order_date, "2026-07-31");
        assert_eq!(mm41.sizes.len(), 4);
        assert!(mm41.sizes.iter().any(|s| s.size.contains("(trùng")));
        assert!(mm41.sizes.iter().any(|s| s.size == "L" && s.is_extra_size));

        let dup_name = mm41
            .sizes
            .iter()
            .find(|s| s.size.contains("(trùng"))
            .unwrap()
            .size
            .clone();
        repository::fix_duplicate_size(&mut conn, mm41.id, &dup_name, "L")
            .expect("fix duplicate size");

        let lots_after = repository::list_order_lots(&conn).expect("list after fix");
        let mm41_after = lots_after.iter().find(|l| l.id == mm41.id).unwrap();
        assert_eq!(mm41_after.sizes.len(), 3);
        let l_size = mm41_after.sizes.iter().find(|s| s.size == "L").unwrap();
        assert_eq!(l_size.qty_ordered, 20);
        assert_eq!(l_size.qty_received, 20);
        assert_eq!(l_size.qty_remaining, 0);

        // Clear all data resets DB cleanly
        repository::clear_all_data(&mut conn).expect("clear all data");
        assert!(repository::list_order_lots(&conn).unwrap().is_empty());
        assert!(repository::list_receiving_entries(&conn, None, false).unwrap().is_empty());
    }

    #[test]
    fn test_crud_reconciliation_and_exports() {
        let mut conn = memory_db();
        import_csv_into_db(
            &mut conn,
            Some(SAMPLE_ORDERS_CSV),
            Some(SAMPLE_RECEIVING_CSV),
            true,
        )
        .expect("import works");

        let next_code = repository::get_next_order_code(&conn).expect("next code");
        assert_eq!(next_code, "mm42");

        let created_ids = repository::create_batch_order(
            &mut conn,
            CreateBatchOrderInput {
                order_code: "mm42".to_string(),
                order_date: "2026-12-03".to_string(),
                due_date: "2026-12-15".to_string(),
                items: vec![CreateLotItemInput {
                    model_code: "MMS".to_string(),
                    color: "Xanh bơ".to_string(),
                    color_hex: "2F6F4E".to_string(),
                    due_date: String::new(),
                    payment_status: "deposited".to_string(),
                    unit_price: 120_000,
                    subtotal_amount: 0,
                    vat_rate: 8,
                    total_amount: 0,
                    paid_amount: 2_000_000,
                    notes: "Đặt test".to_string(),
                    sizes: vec![
                        SizeInput {
                            size: "S".to_string(),
                            qty_ordered: 20,
                        },
                        SizeInput {
                            size: "M".to_string(),
                            qty_ordered: 30,
                        },
                    ],
                }],
            },
        )
        .expect("create batch order");

        assert_eq!(created_ids.len(), 1);
        let lot_id = created_ids[0];

        let rec_ids = repository::create_receiving_batch(
            &mut conn,
            BatchReceiveInput {
                received_date: "2026-12-04".to_string(),
                lines: vec![
                    ReceiveLineInput {
                        lot_id: Some(lot_id),
                        order_code: "mm42".to_string(),
                        model_code: "MMS".to_string(),
                        color: "Xanh bơ".to_string(),
                        size: "S".to_string(),
                        qty_received: 15,
                        notes: "Đợt 1".to_string(),
                    },
                    ReceiveLineInput {
                        lot_id: None,
                        order_code: "".to_string(),
                        model_code: "MMS".to_string(),
                        color: "Đen".to_string(),
                        size: "M".to_string(),
                        qty_received: 10,
                        notes: "Phiếu chưa gắn".to_string(),
                    },
                ],
            },
        )
        .expect("create receiving");

        let lots = repository::list_order_lots(&conn).expect("list");
        let lot = lots.iter().find(|l| l.id == lot_id).unwrap();
        assert_eq!(lot.due_date, "2026-12-15");
        assert_eq!(lot.total_ordered, 50);
        assert_eq!(lot.total_received, 15);
        assert_eq!(lot.total_remaining, 35);

        repository::update_receiving_entry(
            &mut conn,
            UpdateReceivingInput {
                id: rec_ids[1],
                lot_id: Some(lot_id),
                order_code: "mm42".to_string(),
                model_code: "MMS".to_string(),
                color: "Xanh bơ".to_string(),
                size: "M".to_string(),
                qty_received: 10,
                received_date: "2026-12-04".to_string(),
                notes: "Đã gắn".to_string(),
            },
        )
        .expect("link receipt");

        let lots2 = repository::list_order_lots(&conn).expect("list 2");
        let lot2 = lots2.iter().find(|l| l.id == lot_id).unwrap();
        assert_eq!(lot2.total_received, 25);
        assert_eq!(lot2.total_remaining, 25);
        assert_eq!(lot2.color_hex, "#2f6f4e");
        assert_eq!(lot2.unit_price, 120_000);
        assert_eq!(lot2.subtotal_amount, 6_000_000);
        assert_eq!(lot2.vat_rate, 8);
        assert_eq!(lot2.vat_amount, 480_000);
        assert_eq!(lot2.total_amount, 6_480_000);
        assert_eq!(lot2.paid_amount, 2_000_000);
        assert_eq!(lot2.remaining_amount, 4_480_000);

        let stats = repository::get_dashboard_stats(&conn).expect("stats");
        assert_eq!(stats.total_order_amount, 6_480_000);
        assert_eq!(stats.total_paid_amount, 2_000_000);
        assert_eq!(stats.total_unpaid_amount, 4_480_000);

        let tmp_dir = std::env::temp_dir();
        let orders_csv_path: PathBuf = tmp_dir.join("momaid_test_orders.csv");
        let rec_csv_path: PathBuf = tmp_dir.join("momaid_test_rec.csv");
        let xlsx_path: PathBuf = tmp_dir.join("momaid_test_workbook.xlsx");

        let entries = repository::list_receiving_entries(&conn, None, false).expect("entries");
        let linked_entry = entries.iter().find(|e| e.lot_id == Some(lot_id)).unwrap();
        assert_eq!(linked_entry.color_hex, "#2f6f4e");
        let catalog = repository::get_catalog_summary(&conn).expect("catalog");
        let cat_item = catalog.iter().find(|c| c.model_code == "MMS").unwrap();
        assert_eq!(cat_item.color_hex, "#2f6f4e");
        let opts = repository::get_catalog_options(&conn).expect("options");
        assert_eq!(opts.color_swatches.get("xanh bơ").map(String::as_str), Some("#2f6f4e"));

        export_orders_csv(&orders_csv_path, &lots2).expect("export orders csv");
        export_receiving_csv(&rec_csv_path, &entries).expect("export rec csv");
        export_workbook_xlsx(&xlsx_path, &lots2, &entries, &catalog).expect("export xlsx");

        let orders_bytes = std::fs::read(&orders_csv_path).unwrap();
        assert_eq!(&orders_bytes[0..3], &[0xEF, 0xBB, 0xBF]);
        let orders_text = String::from_utf8_lossy(&orders_bytes);
        assert!(orders_text.contains("Ngày đặt,Ngày hẹn trả,Mã đặt,Mẫu"));
        assert!(orders_text.contains("15/12/2026"));
        assert!(orders_text.contains("Đơn giá,Tiền hàng,VAT,Tổng tiền (VAT),Đã thanh toán,Còn nợ"));
        assert!(orders_text.contains("6480000"));

        let xlsx_bytes = std::fs::read(&xlsx_path).unwrap();
        assert!(xlsx_bytes.len() > 2000);
        assert_eq!(&xlsx_bytes[0..4], b"PK\x03\x04");

        let _ = std::fs::remove_file(orders_csv_path);
        let _ = std::fs::remove_file(rec_csv_path);
        let _ = std::fs::remove_file(xlsx_path);
    }

    #[test]
    fn test_legacy_db_money_migration_and_patch() {
        let mut conn = Connection::open_in_memory().expect("open memory");
        conn.execute_batch(
            "
            CREATE TABLE order_lots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_code TEXT NOT NULL,
                order_date TEXT NOT NULL,
                model_code TEXT NOT NULL,
                color TEXT NOT NULL,
                is_done INTEGER NOT NULL DEFAULT 0,
                payment_status TEXT NOT NULL DEFAULT 'unpaid',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            INSERT INTO order_lots (order_code, order_date, model_code, color, is_done, payment_status, notes, created_at, updated_at)
            VALUES ('mm99', '2026-12-01', 'KLW', 'Đen', 0, 'unpaid', '', '2026-12-01T00:00:00', '2026-12-01T00:00:00');
            ",
        )
        .expect("create legacy schema");

        init_schema(&conn).expect("migrate legacy schema");
        let lots = repository::list_order_lots(&conn).expect("list migrated");
        assert_eq!(lots.len(), 1);
        assert_eq!(lots[0].due_date, "");
        assert_eq!(lots[0].total_amount, 0);
        assert_eq!(lots[0].paid_amount, 0);
        assert_eq!(lots[0].remaining_amount, 0);
        assert_eq!(lots[0].color_hex, "");

        repository::patch_lot_status(
            &mut conn,
            PatchLotStatusInput {
                id: lots[0].id,
                due_date: Some("2026-12-20".to_string()),
                is_done: None,
                payment_status: Some("paid".to_string()),
                color_hex: Some("#A3483B".to_string()),
                unit_price: Some(150_000),
                subtotal_amount: Some(3_000_000),
                vat_rate: Some(8),
                total_amount: None,
                paid_amount: Some(3_240_000),
                notes: None,
            },
        )
        .expect("patch lot amounts");

        let updated = repository::list_order_lots(&conn).expect("list updated");
        assert_eq!(updated[0].due_date, "2026-12-20");
        assert_eq!(updated[0].payment_status, "paid");
        assert_eq!(updated[0].color_hex, "#a3483b");
        assert_eq!(updated[0].subtotal_amount, 3_000_000);
        assert_eq!(updated[0].vat_amount, 240_000);
        assert_eq!(updated[0].total_amount, 3_240_000);
        assert_eq!(updated[0].paid_amount, 3_240_000);
        assert_eq!(updated[0].remaining_amount, 0);

        repository::patch_lot_status(
            &mut conn,
            PatchLotStatusInput {
                id: lots[0].id,
                due_date: Some(String::new()),
                is_done: None,
                payment_status: None,
                color_hex: None,
                unit_price: None,
                subtotal_amount: None,
                vat_rate: None,
                total_amount: None,
                paid_amount: None,
                notes: None,
            },
        )
        .expect("clear due_date");
        assert_eq!(repository::list_order_lots(&conn).unwrap()[0].due_date, "");
    }

    #[test]
    fn test_saved_colors_and_models_library_persistence() {
        let mut conn = memory_db();

        let saved_color = repository::upsert_saved_color(
            &mut conn,
            UpsertSavedColorInput {
                id: None,
                name: "Be sữa".to_string(),
                hex: "#E8DCC8".to_string(),
            },
        )
        .expect("save color");
        assert_eq!(saved_color.hex, "#e8dcc8");

        let saved_model = repository::upsert_saved_model(
            &conn,
            UpsertSavedModelInput {
                id: None,
                code: "blz01".to_string(),
                display_name: "Blazer cổ K".to_string(),
                default_unit_price: 210_000,
                notes: "Vải tuyết mưa".to_string(),
            },
        )
        .expect("save model");
        assert_eq!(saved_model.code, "BLZ01");
        assert_eq!(saved_model.default_unit_price, 210_000);

        let created = repository::create_batch_order(
            &mut conn,
            CreateBatchOrderInput {
                order_code: "mm50".to_string(),
                order_date: "2026-12-03".to_string(),
                due_date: String::new(),
                items: vec![CreateLotItemInput {
                    model_code: "blz01".to_string(),
                    color: "Be sữa".to_string(),
                    color_hex: "#e8dcc8".to_string(),
                    due_date: String::new(),
                    payment_status: "unpaid".to_string(),
                    unit_price: 210_000,
                    subtotal_amount: 0,
                    vat_rate: 0,
                    total_amount: 0,
                    paid_amount: 0,
                    notes: "".to_string(),
                    sizes: vec![SizeInput {
                        size: "S".to_string(),
                        qty_ordered: 10,
                    }],
                }],
            },
        )
        .expect("create order with vat 0");
        assert_eq!(created.len(), 1);
        let lot = &repository::list_order_lots(&conn).unwrap()[0];
        assert_eq!(lot.subtotal_amount, 2_100_000);
        assert_eq!(lot.vat_amount, 0);
        assert_eq!(lot.total_amount, 2_100_000);

        // Updating saved color hex syncs matching order lots
        repository::upsert_saved_color(
            &mut conn,
            UpsertSavedColorInput {
                id: Some(saved_color.id),
                name: "Be sữa".to_string(),
                hex: "#d5c4a1".to_string(),
            },
        )
        .expect("update saved color");
        let synced_lot = &repository::list_order_lots(&conn).unwrap()[0];
        assert_eq!(synced_lot.color_hex, "#d5c4a1");

        // clear_all_data removes orders/receipts but preserves saved library
        repository::clear_all_data(&mut conn).expect("clear data");
        assert!(repository::list_order_lots(&conn).unwrap().is_empty());
        assert_eq!(repository::list_saved_colors(&conn).unwrap().len(), 1);
        assert_eq!(repository::list_saved_models(&conn).unwrap().len(), 1);

        repository::delete_saved_color(&conn, saved_color.id).expect("delete color");
        repository::delete_saved_model(&conn, saved_model.id).expect("delete model");
        assert!(repository::list_saved_colors(&conn).unwrap().is_empty());
        assert!(repository::list_saved_models(&conn).unwrap().is_empty());
    }
}
