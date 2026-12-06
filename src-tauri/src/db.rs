use rusqlite::Connection;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Lỗi cơ sở dữ liệu: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("Lỗi đọc/ghi tệp: {0}")]
    Io(#[from] std::io::Error),
    #[error("Lỗi đọc CSV: {0}")]
    Csv(#[from] csv::Error),
    #[error("Lỗi xuất Excel: {0}")]
    Xlsx(#[from] rust_xlsxwriter::XlsxError),
    #[error("Dữ liệu không hợp lệ: {0}")]
    Validation(String),
    #[error("Không tìm thấy dữ liệu: {0}")]
    NotFound(String),
}

pub type AppResult<T> = Result<T, AppError>;

pub fn open_connection(db_path: &Path) -> AppResult<Connection> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let conn = Connection::open(db_path)?;
    init_schema(&conn)?;
    Ok(conn)
}

pub fn init_schema(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS app_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS order_lots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_code TEXT NOT NULL,
            order_date TEXT NOT NULL,
            due_date TEXT NOT NULL DEFAULT '',
            model_code TEXT NOT NULL,
            color TEXT NOT NULL,
            color_hex TEXT NOT NULL DEFAULT '',
            is_done INTEGER NOT NULL DEFAULT 0,
            payment_status TEXT NOT NULL DEFAULT 'unpaid',
            unit_price INTEGER NOT NULL DEFAULT 0,
            subtotal_amount INTEGER NOT NULL DEFAULT 0,
            vat_rate INTEGER NOT NULL DEFAULT 8,
            total_amount INTEGER NOT NULL DEFAULT 0,
            paid_amount INTEGER NOT NULL DEFAULT 0,
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_order_lots_code ON order_lots(order_code);
        CREATE INDEX IF NOT EXISTS idx_order_lots_model_color ON order_lots(model_code, color);
        CREATE INDEX IF NOT EXISTS idx_order_lots_date ON order_lots(order_date);

        CREATE TABLE IF NOT EXISTS order_sizes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lot_id INTEGER NOT NULL REFERENCES order_lots(id) ON DELETE CASCADE,
            size TEXT NOT NULL,
            qty_ordered INTEGER NOT NULL DEFAULT 0,
            sheet_received_snapshot INTEGER,
            sort_order INTEGER NOT NULL DEFAULT 0,
            UNIQUE(lot_id, size)
        );

        CREATE INDEX IF NOT EXISTS idx_order_sizes_lot ON order_sizes(lot_id);

        CREATE TABLE IF NOT EXISTS receiving_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lot_id INTEGER REFERENCES order_lots(id) ON DELETE SET NULL,
            order_code TEXT NOT NULL DEFAULT '',
            model_code TEXT NOT NULL,
            color TEXT NOT NULL,
            size TEXT NOT NULL,
            qty_received INTEGER NOT NULL,
            received_date TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_receiving_lot ON receiving_entries(lot_id);
        CREATE INDEX IF NOT EXISTS idx_receiving_date ON receiving_entries(received_date);
        CREATE INDEX IF NOT EXISTS idx_receiving_model_color ON receiving_entries(model_code, color);

        CREATE TABLE IF NOT EXISTS import_anomalies (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kind TEXT NOT NULL,
            severity TEXT NOT NULL,
            summary TEXT NOT NULL,
            details TEXT NOT NULL,
            lot_id INTEGER REFERENCES order_lots(id) ON DELETE CASCADE,
            receiving_id INTEGER REFERENCES receiving_entries(id) ON DELETE CASCADE,
            resolved INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_anomalies_resolved ON import_anomalies(resolved);

        CREATE TABLE IF NOT EXISTS saved_colors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            norm_name TEXT NOT NULL UNIQUE,
            hex TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS saved_models (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT NOT NULL,
            norm_code TEXT NOT NULL UNIQUE,
            display_name TEXT NOT NULL DEFAULT '',
            default_unit_price INTEGER NOT NULL DEFAULT 0,
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS expense_branches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            norm_name TEXT NOT NULL UNIQUE,
            sort_order INTEGER NOT NULL DEFAULT 0,
            setup_completed INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS expense_categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            expense_type TEXT NOT NULL,
            name TEXT NOT NULL,
            norm_name TEXT NOT NULL,
            color_hex TEXT NOT NULL DEFAULT '#5c6234',
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(expense_type, norm_name)
        );

        CREATE TABLE IF NOT EXISTS expense_payers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            norm_name TEXT NOT NULL UNIQUE,
            is_fund INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS expense_budgets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            expense_type TEXT NOT NULL,
            branch TEXT NOT NULL,
            period_key TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT '',
            budget_amount INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            UNIQUE(expense_type, branch, period_key, category)
        );

        CREATE TABLE IF NOT EXISTS recurring_expenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            branch TEXT NOT NULL DEFAULT 'Nha Trang',
            category TEXT NOT NULL,
            title TEXT NOT NULL,
            payer TEXT NOT NULL DEFAULT 'Quỹ shop',
            payment_method TEXT NOT NULL DEFAULT 'bank',
            reimbursement_status TEXT NOT NULL DEFAULT 'fund',
            amount INTEGER NOT NULL DEFAULT 0,
            day_of_month INTEGER NOT NULL DEFAULT 1,
            vendor TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS expenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            expense_type TEXT NOT NULL,
            branch TEXT NOT NULL DEFAULT 'Nha Trang',
            expense_date TEXT NOT NULL,
            billing_month TEXT NOT NULL,
            category TEXT NOT NULL,
            title TEXT NOT NULL,
            payer TEXT NOT NULL,
            payment_method TEXT NOT NULL DEFAULT 'bank',
            reimbursement_status TEXT NOT NULL DEFAULT 'fund',
            reimbursed_at TEXT NOT NULL DEFAULT '',
            amount INTEGER NOT NULL DEFAULT 0,
            vendor TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            receipt_file TEXT NOT NULL DEFAULT '',
            receipt_name TEXT NOT NULL DEFAULT '',
            recurring_template_id INTEGER REFERENCES recurring_expenses(id) ON DELETE SET NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_expenses_type_branch ON expenses(expense_type, branch);
        CREATE INDEX IF NOT EXISTS idx_expenses_billing_month ON expenses(billing_month);
        CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
        CREATE INDEX IF NOT EXISTS idx_expenses_payer ON expenses(payer);
        CREATE INDEX IF NOT EXISTS idx_expenses_reimb ON expenses(reimbursement_status);
        CREATE INDEX IF NOT EXISTS idx_expenses_recurring_month ON expenses(recurring_template_id, billing_month);
        ",
    )?;
    ensure_order_lot_columns(conn)?;
    ensure_expense_branch_columns(conn)?;
    backfill_saved_catalog(conn)?;
    seed_expense_defaults(conn)?;
    Ok(())
}

fn ensure_expense_branch_columns(conn: &Connection) -> AppResult<()> {
    let mut stmt = conn.prepare("PRAGMA table_info(expense_branches)")?;
    let existing: std::collections::HashSet<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<Result<_, _>>()?;

    if !existing.contains("setup_completed") {
        conn.execute_batch(
            "ALTER TABLE expense_branches ADD COLUMN setup_completed INTEGER NOT NULL DEFAULT 0;",
        )?;
    }
    Ok(())
}

fn ensure_order_lot_columns(conn: &Connection) -> AppResult<()> {
    let mut stmt = conn.prepare("PRAGMA table_info(order_lots)")?;
    let existing: std::collections::HashSet<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<Result<_, _>>()?;

    for (col, spec) in [
        ("due_date", "TEXT NOT NULL DEFAULT ''"),
        ("color_hex", "TEXT NOT NULL DEFAULT ''"),
        ("unit_price", "INTEGER NOT NULL DEFAULT 0"),
        ("subtotal_amount", "INTEGER NOT NULL DEFAULT 0"),
        ("vat_rate", "INTEGER NOT NULL DEFAULT 8"),
        ("total_amount", "INTEGER NOT NULL DEFAULT 0"),
        ("paid_amount", "INTEGER NOT NULL DEFAULT 0"),
    ] {
        if !existing.contains(col) {
            let sql = format!("ALTER TABLE order_lots ADD COLUMN {} {}", col, spec);
            conn.execute_batch(&sql)?;
        }
    }
    conn.execute_batch("CREATE INDEX IF NOT EXISTS idx_order_lots_due_date ON order_lots(due_date);")?;
    Ok(())
}

fn backfill_saved_catalog(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "
        INSERT OR IGNORE INTO saved_colors (name, norm_name, hex, created_at, updated_at)
        SELECT TRIM(color), LOWER(TRIM(color)),
               CASE WHEN TRIM(color_hex) != '' THEN LOWER(TRIM(color_hex)) ELSE '#9ca3af' END,
               created_at, updated_at
        FROM order_lots
        WHERE TRIM(color) != ''
        ORDER BY id DESC;

        INSERT OR IGNORE INTO saved_models (code, norm_code, display_name, default_unit_price, notes, created_at, updated_at)
        SELECT UPPER(TRIM(model_code)), UPPER(TRIM(model_code)), '', MAX(unit_price), '', MIN(created_at), MAX(updated_at)
        FROM order_lots
        WHERE TRIM(model_code) != ''
        GROUP BY UPPER(TRIM(model_code));
        ",
    )?;
    Ok(())
}

fn seed_expense_defaults(conn: &Connection) -> AppResult<()> {
    let seeded: Option<String> = conn
        .query_row(
            "SELECT value FROM app_meta WHERE key = 'expenses_seeded_v1'",
            [],
            |r| r.get(0),
        )
        .ok();
    if seeded.is_some() {
        return Ok(());
    }

    let now = now_iso();
    let existing_count: i64 = conn.query_row(
        "SELECT (SELECT COUNT(*) FROM expense_branches)
              + (SELECT COUNT(*) FROM expense_categories)
              + (SELECT COUNT(*) FROM expenses)",
        [],
        |r| r.get(0),
    )?;

    if existing_count == 0 {
        for (idx, branch_name) in ["Nha Trang", "Phú Quý"].iter().enumerate() {
            let norm = branch_name.trim().to_lowercase();
            conn.execute(
                "INSERT OR IGNORE INTO expense_branches (name, norm_name, sort_order, created_at)
                 VALUES (?1, ?2, ?3, ?4)",
                rusqlite::params![branch_name, norm, (idx + 1) as i64, now],
            )?;
        }

        let fund_name = "Quỹ shop";
        conn.execute(
            "INSERT OR IGNORE INTO expense_payers (name, norm_name, is_fund, created_at, updated_at)
             VALUES (?1, ?2, 1, ?3, ?3)",
            rusqlite::params![fund_name, fund_name.to_lowercase(), now],
        )?;

        let setup_categories = [
            ("Cọc mặt bằng", "#5c6234"),
            ("Sửa chữa & Cải tạo", "#9b6012"),
            ("Nội thất & Kệ sào", "#7c5c3e"),
            ("Bảng hiệu & Ánh sáng", "#2d6a3e"),
            ("Thiết bị cửa hàng", "#3b5b7a"),
            ("Mannequin & Decor", "#8a4f6d"),
            ("Pháp lý & Giấy phép", "#5c5a6e"),
            ("Khai trương & MKT", "#b8372c"),
            ("Phát sinh khác", "#6b705c"),
        ];
        for (idx, (name, hex)) in setup_categories.iter().enumerate() {
            conn.execute(
                "INSERT OR IGNORE INTO expense_categories
                 (expense_type, name, norm_name, color_hex, sort_order, created_at, updated_at)
                 VALUES ('setup', ?1, ?2, ?3, ?4, ?5, ?5)",
                rusqlite::params![name, name.trim().to_lowercase(), hex, (idx + 1) as i64, now],
            )?;
        }

        let monthly_categories = [
            ("Thuê mặt bằng", "#5c6234"),
            ("Điện · Nước · Mạng", "#3b5b7a"),
            ("Lương & Thưởng NV", "#2d6a3e"),
            ("Marketing & Ads", "#b8372c"),
            ("Đóng gói & Vận chuyển", "#9b6012"),
            ("Vật tư tiêu hao", "#7c5c3e"),
            ("Phần mềm & Phí NH", "#5c5a6e"),
            ("Bảo trì & Sửa vặt", "#8a4f6d"),
            ("Chi phí khác", "#6b705c"),
        ];
        for (idx, (name, hex)) in monthly_categories.iter().enumerate() {
            conn.execute(
                "INSERT OR IGNORE INTO expense_categories
                 (expense_type, name, norm_name, color_hex, sort_order, created_at, updated_at)
                 VALUES ('monthly', ?1, ?2, ?3, ?4, ?5, ?5)",
                rusqlite::params![name, name.trim().to_lowercase(), hex, (idx + 1) as i64, now],
            )?;
        }
    }

    conn.execute(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('expenses_seeded_v1', ?1)",
        rusqlite::params![now],
    )?;
    Ok(())
}

pub fn now_iso() -> String {
    chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()
}

pub fn today_iso() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}
