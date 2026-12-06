#[cfg(test)]
mod tests {
    use crate::db::init_schema;
    use crate::expenses::exporter::{export_expenses_csv, export_expenses_xlsx};
    use crate::expenses::models::{
        CreateExpenseInput, UpdateExpenseInput, UpsertBranchInput, UpsertExpenseBudgetInput,
        UpsertExpenseCategoryInput, UpsertRecurringExpenseInput,
    };
    use crate::expenses::receipts::{
        base64_decode, base64_encode, copy_receipt_into_dir, read_file_for_upload,
        read_receipt_from_dir, remove_receipt_if_unused, validate_safe_filename,
        write_cached_receipt,
    };
    use crate::expenses::repository::{
        clamp_date_for_month, create_expense, delete_expense_branch, duplicate_expense,
        generate_recurring_expenses, get_expense_options, list_expenses, reimburse_payer_batch,
        set_branch_setup_completed, update_expense, upsert_expense_branch, upsert_expense_budget,
        upsert_expense_category, upsert_recurring_expense,
    };
    use rusqlite::Connection;
    use std::fs;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(prefix: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("{}_{}", prefix, nanos));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn test_base64_and_receipt_security_and_cleanup() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"Momaid"), "TW9tYWlk");
        assert_eq!(base64_decode("TW9tYWlk").unwrap(), b"Momaid");
        assert_eq!(base64_decode("Zg==").unwrap(), b"f");
        assert_eq!(base64_decode("Zm8=").unwrap(), b"fo");
        assert_eq!(base64_decode("Zm9v").unwrap(), b"foo");
        assert!(base64_decode("not_valid!").is_err());

        assert!(validate_safe_filename("../secret.png").is_err());
        assert!(validate_safe_filename("a/b.png").is_err());
        assert!(validate_safe_filename("rcpt_123.png").is_ok());

        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        let dir = temp_dir("momaid_rcpt_test");
        let receipts_dir = dir.join("receipts");
        let src_png = dir.join("hoa_don.png");
        fs::write(&src_png, &[0x89, b'P', b'N', b'G', 1, 2, 3, 4]).unwrap();

        let saved = copy_receipt_into_dir(&src_png, &receipts_dir).unwrap();
        assert!(saved.exists);
        assert_eq!(saved.mime_type, "image/png");
        assert!(saved
            .preview_data_url
            .as_deref()
            .unwrap_or("")
            .starts_with("data:image/png;base64,"));

        let read_back = read_receipt_from_dir(&saved.file_name, "hoa_don.png", &receipts_dir).unwrap();
        assert!(read_back.exists);
        assert_eq!(read_back.original_name, "hoa_don.png");

        // Upload helper & cache roundtrip
        let upload_dto = read_file_for_upload(&src_png).unwrap();
        assert_eq!(upload_dto.ext, "png");
        let cache_dir = dir.join("receipts_cache");
        let cached_path = write_cached_receipt(&cache_dir, "cloud_1.png", &upload_dto.base64).unwrap();
        assert_eq!(fs::read(&cached_path).unwrap(), &[0x89, b'P', b'N', b'G', 1, 2, 3, 4]);

        // Orphan cleanup deletes unused file
        remove_receipt_if_unused(&conn, &receipts_dir, &saved.file_name).unwrap();
        let after = read_receipt_from_dir(&saved.file_name, "hoa_don.png", &receipts_dir).unwrap();
        assert!(!after.exists);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_seed_defaults_and_idempotency() {
        let mut conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        let opts = get_expense_options(&conn).unwrap();
        assert_eq!(opts.branches.len(), 2);
        assert_eq!(opts.branches[0].name, "Nha Trang");
        assert!(!opts.branches[0].setup_completed);
        assert_eq!(opts.branches[1].name, "Phú Quý");
        assert!(!opts.branches[1].setup_completed);

        let toggled = set_branch_setup_completed(&conn, opts.branches[0].id, true).unwrap();
        assert!(toggled.setup_completed);
        let toggled_back = set_branch_setup_completed(&conn, opts.branches[0].id, false).unwrap();
        assert!(!toggled_back.setup_completed);
        assert_eq!(opts.payers.len(), 1);
        assert_eq!(opts.payers[0].name, "Quỹ shop");
        assert!(opts.payers[0].is_fund);

        let setup_cats: Vec<_> = opts
            .categories
            .iter()
            .filter(|c| c.expense_type == "setup")
            .collect();
        let monthly_cats: Vec<_> = opts
            .categories
            .iter()
            .filter(|c| c.expense_type == "monthly")
            .collect();
        assert_eq!(setup_cats.len(), 9);
        assert_eq!(monthly_cats.len(), 9);

        // Delete Phú Quý (unused) and re-run init_schema: deleted default must NOT respawn
        delete_expense_branch(&conn, opts.branches[1].id).unwrap();
        init_schema(&conn).unwrap();
        let opts_after = get_expense_options(&conn).unwrap();
        assert_eq!(opts_after.branches.len(), 1);
        assert_eq!(opts_after.branches[0].name, "Nha Trang");

        // Deleting last remaining branch fails gracefully
        assert!(delete_expense_branch(&conn, opts_after.branches[0].id).is_err());

        // Re-adding works
        upsert_expense_branch(
            &mut conn,
            UpsertBranchInput {
                id: None,
                name: "Phú Quý".to_string(),
            },
        )
        .unwrap();
        assert_eq!(get_expense_options(&conn).unwrap().branches.len(), 2);
    }

    #[test]
    fn test_crud_reimbursement_duplicate_and_branch_rename() {
        let mut conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        let id1 = create_expense(
            &mut conn,
            CreateExpenseInput {
                expense_type: "setup".to_string(),
                branch: "Nha Trang".to_string(),
                expense_date: "2026-12-01".to_string(),
                billing_month: None,
                category: "Bảng hiệu & Ánh sáng".to_string(),
                title: "Làm bảng hiệu Alu chữ nổi".to_string(),
                payer: "Hưng".to_string(),
                payment_method: "bank".to_string(),
                reimbursement_status: "pending".to_string(),
                amount: 14_500_000,
                vendor: "Quảng cáo Minh Anh".to_string(),
                notes: "Cọc 50% đợt 1".to_string(),
                receipt_file: "rcpt_test.png".to_string(),
                receipt_name: "bill_alu.png".to_string(),
                recurring_template_id: None,
            },
        )
        .unwrap();

        let id2 = create_expense(
            &mut conn,
            CreateExpenseInput {
                expense_type: "setup".to_string(),
                branch: "Nha Trang".to_string(),
                expense_date: "2026-12-02".to_string(),
                billing_month: None,
                category: "Cọc mặt bằng".to_string(),
                title: "Đặt cọc mặt bằng 3 tháng".to_string(),
                payer: "Hưng".to_string(),
                payment_method: "bank".to_string(),
                reimbursement_status: "pending".to_string(),
                amount: 45_000_000,
                vendor: "Chủ nhà cô Lan".to_string(),
                notes: "".to_string(),
                receipt_file: "".to_string(),
                receipt_name: "".to_string(),
                recurring_template_id: None,
            },
        )
        .unwrap();

        // Phú Quý pending expense should NOT be affected when batch reimbursing Nha Trang
        let id_pq = create_expense(
            &mut conn,
            CreateExpenseInput {
                expense_type: "setup".to_string(),
                branch: "Phú Quý".to_string(),
                expense_date: "2026-12-02".to_string(),
                billing_month: None,
                category: "Phát sinh khác".to_string(),
                title: "Vé tàu vận chuyển".to_string(),
                payer: "Hưng".to_string(),
                payment_method: "cash".to_string(),
                reimbursement_status: "pending".to_string(),
                amount: 1_200_000,
                vendor: "".to_string(),
                notes: "".to_string(),
                receipt_file: "".to_string(),
                receipt_name: "".to_string(),
                recurring_template_id: None,
            },
        )
        .unwrap();

        // Batch reimburse Hưng for setup + Nha Trang
        let count = reimburse_payer_batch(
            &mut conn,
            "Hưng",
            Some("setup"),
            Some("Nha Trang"),
            None,
        )
        .unwrap();
        assert_eq!(count, 2);

        let all = list_expenses(&conn).unwrap();
        let e1 = all.iter().find(|e| e.id == id1).unwrap();
        let e2 = all.iter().find(|e| e.id == id2).unwrap();
        let epq = all.iter().find(|e| e.id == id_pq).unwrap();
        assert_eq!(e1.reimbursement_status, "reimbursed");
        assert!(!e1.reimbursed_at.is_empty());
        assert_eq!(e2.reimbursement_status, "reimbursed");
        assert_eq!(epq.reimbursement_status, "pending");

        // Duplicate reimbursed expense clears receipt and resets reimbursed -> pending
        let dup_id = duplicate_expense(&mut conn, id1).unwrap();
        let all2 = list_expenses(&conn).unwrap();
        let dup = all2.iter().find(|e| e.id == dup_id).unwrap();
        assert_eq!(dup.reimbursement_status, "pending");
        assert!(dup.receipt_file.is_empty());
        assert_eq!(dup.amount, 14_500_000);

        // Update expense replaces receipt and returns obsolete receipt filename
        let obsolete = update_expense(
            &mut conn,
            UpdateExpenseInput {
                id: id1,
                expense_type: "setup".to_string(),
                branch: "Nha Trang".to_string(),
                expense_date: "2026-12-01".to_string(),
                billing_month: Some("2026-12".to_string()),
                category: "Bảng hiệu & Ánh sáng".to_string(),
                title: "Làm bảng hiệu Alu".to_string(),
                payer: "Hưng".to_string(),
                payment_method: "bank".to_string(),
                reimbursement_status: "reimbursed".to_string(),
                amount: 15_000_000,
                vendor: "Quảng cáo Minh Anh".to_string(),
                notes: "Đã hoàn tất".to_string(),
                receipt_file: "rcpt_new.png".to_string(),
                receipt_name: "bill_final.png".to_string(),
            },
        )
        .unwrap();
        assert_eq!(obsolete.as_deref(), Some("rcpt_test.png"));

        // Renaming branch propagates to existing expenses & cannot delete used branch
        let opts = get_expense_options(&conn).unwrap();
        let nt = opts.branches.iter().find(|b| b.name == "Nha Trang").unwrap();
        assert!(delete_expense_branch(&conn, nt.id).is_err());

        upsert_expense_branch(
            &mut conn,
            UpsertBranchInput {
                id: Some(nt.id),
                name: "CN Nha Trang".to_string(),
            },
        )
        .unwrap();
        let updated_all = list_expenses(&conn).unwrap();
        assert!(updated_all.iter().any(|e| e.branch == "CN Nha Trang"));

        // Category color update propagates to expense DTOs
        upsert_expense_category(
            &mut conn,
            UpsertExpenseCategoryInput {
                id: None,
                expense_type: "setup".to_string(),
                name: "Bảng hiệu & Ánh sáng".to_string(),
                color_hex: "#123456".to_string(),
            },
        )
        .unwrap();
        let cat_all = list_expenses(&conn).unwrap();
        assert_eq!(
            cat_all.iter().find(|e| e.id == id1).unwrap().category_color,
            "#123456"
        );
    }

    #[test]
    fn test_recurring_generation_budgets_and_exports() {
        let mut conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();

        assert_eq!(clamp_date_for_month("2026-02", 31).unwrap(), "2026-02-28");
        assert_eq!(clamp_date_for_month("2024-02", 31).unwrap(), "2024-02-29");

        upsert_recurring_expense(
            &mut conn,
            UpsertRecurringExpenseInput {
                id: None,
                branch: "Nha Trang".to_string(),
                category: "Thuê mặt bằng".to_string(),
                title: "Tiền thuê shop Nha Trang".to_string(),
                payer: "Quỹ shop".to_string(),
                payment_method: "bank".to_string(),
                reimbursement_status: "fund".to_string(),
                amount: 18_000_000,
                day_of_month: 31,
                vendor: "Cô Lan".to_string(),
                notes: "Thanh toán mùng 5 hàng tháng".to_string(),
                is_active: true,
            },
        )
        .unwrap();

        upsert_recurring_expense(
            &mut conn,
            UpsertRecurringExpenseInput {
                id: None,
                branch: "Phú Quý".to_string(),
                category: "Phần mềm & Phí NH".to_string(),
                title: "KiotViet POS".to_string(),
                payer: "Quỹ shop".to_string(),
                payment_method: "bank".to_string(),
                reimbursement_status: "fund".to_string(),
                amount: 490_000,
                day_of_month: 10,
                vendor: "KiotViet".to_string(),
                notes: "".to_string(),
                is_active: true,
            },
        )
        .unwrap();

        let res1 = generate_recurring_expenses(&mut conn, "2026-02", None).unwrap();
        assert_eq!(res1.created_count, 2);
        assert_eq!(res1.skipped_count, 0);

        // Re-running same month skips both safely
        let res2 = generate_recurring_expenses(&mut conn, "2026-02", None).unwrap();
        assert_eq!(res2.created_count, 0);
        assert_eq!(res2.skipped_count, 2);

        let exps = list_expenses(&conn).unwrap();
        let nt_rent = exps
            .iter()
            .find(|e| e.title == "Tiền thuê shop Nha Trang")
            .unwrap();
        assert_eq!(nt_rent.expense_date, "2026-02-28");
        assert_eq!(nt_rent.billing_month, "2026-02");

        // Budget upsert
        let budget = upsert_expense_budget(
            &conn,
            UpsertExpenseBudgetInput {
                expense_type: "setup".to_string(),
                branch: "Nha Trang".to_string(),
                period_key: "all".to_string(),
                category: "".to_string(),
                budget_amount: 250_000_000,
            },
        )
        .unwrap();
        assert_eq!(budget.budget_amount, 250_000_000);

        // Export XLSX + CSV
        let dir = temp_dir("momaid_exp_export");
        let xlsx_path = dir.join("chi_phi.xlsx");
        let csv_path = dir.join("chi_phi.csv");
        export_expenses_xlsx(&xlsx_path, &exps, Some("Tháng 2/2026")).unwrap();
        export_expenses_csv(&csv_path, &exps).unwrap();

        assert!(fs::metadata(&xlsx_path).unwrap().len() > 1000);
        let csv_bytes = fs::read(&csv_path).unwrap();
        assert!(csv_bytes.starts_with(&[0xEF, 0xBB, 0xBF]));
        let csv_text = String::from_utf8_lossy(&csv_bytes[3..]);
        assert!(csv_text.contains("Tiền thuê shop Nha Trang"));

        let _ = fs::remove_dir_all(&dir);
    }
}
