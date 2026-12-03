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
        ",
    )?;
    ensure_order_lot_columns(conn)?;
    backfill_saved_catalog(conn)?;
    Ok(())
}

fn ensure_order_lot_columns(conn: &Connection) -> AppResult<()> {
    let mut stmt = conn.prepare("PRAGMA table_info(order_lots)")?;
    let existing: std::collections::HashSet<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<Result<_, _>>()?;

    for (col, spec) in [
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

pub fn now_iso() -> String {
    chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()
}

pub fn today_iso() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}
