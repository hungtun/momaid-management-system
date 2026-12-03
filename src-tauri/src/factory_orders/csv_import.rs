use crate::db::{now_iso, AppError, AppResult};
use crate::factory_orders::models::{ImportPreviewDto, ImportResultDto};
use rusqlite::{params, Connection};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone)]
struct ParsedOrderSize {
    size: String,
    qty_ordered: i64,
    sheet_received: Option<i64>,
    is_duplicate: bool,
    original_size: String,
}

#[derive(Debug, Clone)]
struct ParsedOrderLot {
    order_code: String,
    order_date: String,
    model_code: String,
    color: String,
    is_done: bool,
    payment_status: String,
    notes: Vec<String>,
    sizes: Vec<ParsedOrderSize>,
    duplicate_warnings: Vec<String>,
}

#[derive(Debug, Clone)]
struct ParsedReceiving {
    order_code: String,
    model_code: String,
    color: String,
    size: String,
    qty_received: i64,
    received_date: String,
    notes: String,
    row_number: usize,
}

pub fn norm_code(s: &str) -> String {
    s.trim().to_lowercase()
}

pub fn norm_model(s: &str) -> String {
    s.trim().to_uppercase()
}

pub fn norm_color(s: &str) -> String {
    s.trim().to_lowercase()
}

pub fn norm_size(s: &str) -> String {
    let t = s.trim();
    if t.eq_ignore_ascii_case("freesize") || t.eq_ignore_ascii_case("free size") || t.eq_ignore_ascii_case("fs") {
        "Freesize".to_string()
    } else if t.len() <= 3 && t.chars().all(|c| c.is_ascii_alphabetic()) {
        t.to_uppercase()
    } else {
        t.to_string()
    }
}

pub fn size_sort_order(size: &str) -> i64 {
    match size.trim().to_uppercase().as_str() {
        "XS" => 0,
        "S" => 1,
        "M" => 2,
        "L" => 3,
        "XL" => 4,
        "XXL" | "2XL" => 5,
        "FREESIZE" | "FREE SIZE" | "FS" => 6,
        _ => 50,
    }
}

pub fn parse_vn_date(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    // Already ISO YYYY-MM-DD
    if trimmed.len() == 10 && trimmed.chars().nth(4) == Some('-') && trimmed.chars().nth(7) == Some('-') {
        return Some(trimmed.to_string());
    }
    let parts: Vec<&str> = trimmed.split('/').collect();
    if parts.len() == 3 {
        let d: u32 = parts[0].trim().parse().ok()?;
        let m: u32 = parts[1].trim().parse().ok()?;
        let y: i32 = parts[2].trim().parse().ok()?;
        if (1..=31).contains(&d) && (1..=12).contains(&m) && (2000..=2100).contains(&y) {
            return Some(format!("{:04}-{:02}-{:02}", y, m, d));
        }
    }
    None
}

fn infer_status_from_notes(notes: &str) -> (bool, String) {
    let lower = notes.to_lowercase();
    let is_done = lower.contains("done");
    let payment_status = if lower.contains("chưa tt") || lower.contains("chua tt") {
        "partial".to_string()
    } else if lower.contains("đã tt") || lower.contains("da tt") {
        "paid".to_string()
    } else if lower.contains("cọc") || lower.contains("coc") {
        "deposited".to_string()
    } else {
        "unpaid".to_string()
    };
    (is_done, payment_status)
}

fn parse_orders_csv(content: &str) -> AppResult<(usize, Vec<ParsedOrderLot>)> {
    let cleaned = content.trim_start_matches('\u{feff}');
    let mut reader = csv::ReaderBuilder::new()
        .has_headers(true)
        .flexible(true)
        .from_reader(cleaned.as_bytes());

    let mut last_date = String::new();
    let mut lots: Vec<ParsedOrderLot> = Vec::new();
    let mut lot_index: HashMap<(String, String, String), usize> = HashMap::new();
    let mut row_count = 0usize;

    for result in reader.records() {
        let record = result?;
        let raw_date = record.get(0).unwrap_or("").trim();
        let raw_code = record.get(1).unwrap_or("").trim();
        let raw_model = record.get(2).unwrap_or("").trim();
        let raw_color = record.get(3).unwrap_or("").trim();
        let raw_size = record.get(4).unwrap_or("").trim();
        let raw_qty_ordered = record.get(5).unwrap_or("").trim();
        let raw_qty_received = record.get(6).unwrap_or("").trim();

        if raw_code.is_empty() && raw_model.is_empty() && raw_color.is_empty() && raw_size.is_empty() {
            continue;
        }
        if raw_code.is_empty() || raw_model.is_empty() {
            continue;
        }
        row_count += 1;

        if let Some(parsed) = parse_vn_date(raw_date) {
            last_date = parsed;
        }
        let order_date = if last_date.is_empty() {
            "2025-01-01".to_string()
        } else {
            last_date.clone()
        };

        let qty_ordered: i64 = raw_qty_ordered.replace(',', "").parse().unwrap_or(0);
        let sheet_received: Option<i64> = if raw_qty_received.is_empty() {
            None
        } else {
            raw_qty_received.replace(',', "").parse().ok()
        };

        // Merge note columns (8..13), ignoring scratchpad amounts in column 17
        let mut row_notes: Vec<String> = Vec::new();
        for idx in 8..13 {
            if let Some(cell) = record.get(idx) {
                let t = cell.trim();
                if !t.is_empty() {
                    row_notes.push(t.to_string());
                }
            }
        }

        let model_display = norm_model(raw_model);
        let color_display = raw_color.trim().to_string();
        let code_display = raw_code.trim().to_string();
        let size_display = norm_size(raw_size);

        let key = (
            norm_code(&code_display),
            norm_model(&model_display),
            norm_color(&color_display),
        );

        let idx = if let Some(&existing) = lot_index.get(&key) {
            existing
        } else {
            let new_idx = lots.len();
            lot_index.insert(key, new_idx);
            lots.push(ParsedOrderLot {
                order_code: code_display.clone(),
                order_date: order_date.clone(),
                model_code: model_display.clone(),
                color: color_display.clone(),
                is_done: false,
                payment_status: "unpaid".to_string(),
                notes: Vec::new(),
                sizes: Vec::new(),
                duplicate_warnings: Vec::new(),
            });
            new_idx
        };

        let lot = &mut lots[idx];
        for n in row_notes {
            if !lot.notes.contains(&n) {
                lot.notes.push(n);
            }
        }

        let dup_count = lot
            .sizes
            .iter()
            .filter(|s| s.original_size.eq_ignore_ascii_case(&size_display))
            .count();

        if dup_count == 0 {
            lot.sizes.push(ParsedOrderSize {
                size: size_display.clone(),
                qty_ordered,
                sheet_received,
                is_duplicate: false,
                original_size: size_display,
            });
        } else {
            let unique_size = format!("{} (trùng #{})", size_display, dup_count + 1);
            lot.duplicate_warnings.push(format!(
                "Lô {} · {} {} có size \"{}\" bị lặp lại (đã đặt {} chiếc). Có thể bị nhập nhầm từ size L.",
                lot.order_code, lot.model_code, lot.color, size_display, qty_ordered
            ));
            lot.sizes.push(ParsedOrderSize {
                size: unique_size,
                qty_ordered,
                sheet_received,
                is_duplicate: true,
                original_size: size_display,
            });
        }
    }

    for lot in &mut lots {
        let joined = lot.notes.join(" | ");
        let (done, pay) = infer_status_from_notes(&joined);
        lot.is_done = done;
        lot.payment_status = pay;
    }

    Ok((row_count, lots))
}

fn parse_receiving_csv(content: &str) -> AppResult<Vec<ParsedReceiving>> {
    let cleaned = content.trim_start_matches('\u{feff}');
    let mut reader = csv::ReaderBuilder::new()
        .has_headers(true)
        .flexible(true)
        .from_reader(cleaned.as_bytes());

    let mut entries = Vec::new();
    for (idx, result) in reader.records().enumerate() {
        let record = result?;
        let raw_model = record.get(0).unwrap_or("").trim();
        let raw_color = record.get(1).unwrap_or("").trim();
        let raw_size = record.get(2).unwrap_or("").trim();
        let raw_code = record.get(3).unwrap_or("").trim();
        let raw_qty = record.get(4).unwrap_or("").trim();
        let raw_date = record.get(5).unwrap_or("").trim();

        if raw_model.is_empty() && raw_color.is_empty() && raw_qty.is_empty() {
            continue;
        }
        let qty_received: i64 = match raw_qty.replace(',', "").parse() {
            Ok(v) if v != 0 => v,
            _ => continue,
        };

        let mut note_parts = Vec::new();
        for col in 6..10 {
            if let Some(cell) = record.get(col) {
                let t = cell.trim();
                if !t.is_empty() {
                    note_parts.push(t.to_string());
                }
            }
        }

        let parsed_date = parse_vn_date(raw_date).unwrap_or_default();
        entries.push(ParsedReceiving {
            order_code: raw_code.to_string(),
            model_code: norm_model(raw_model),
            color: raw_color.to_string(),
            size: norm_size(raw_size),
            qty_received,
            received_date: parsed_date,
            notes: note_parts.join(" | "),
            row_number: idx + 2,
        });
    }

    Ok(entries)
}

pub fn preview_csv_import(
    orders_csv: Option<&str>,
    receiving_csv: Option<&str>,
) -> AppResult<ImportPreviewDto> {
    let mut order_rows_parsed = 0usize;
    let mut order_lots_count = 0usize;
    let mut receiving_rows_parsed = 0usize;
    let mut duplicate_size_warnings = 0usize;
    let mut unlinked_receipt_warnings = 0usize;
    let mut unknown_lot_warnings = 0usize;
    let mut missing_date_warnings = 0usize;
    let mut sample_warnings: Vec<String> = Vec::new();

    let mut lot_keys: HashSet<(String, String, String)> = HashSet::new();

    if let Some(o_csv) = orders_csv {
        let (rows, lots) = parse_orders_csv(o_csv)?;
        order_rows_parsed = rows;
        order_lots_count = lots.len();
        for lot in &lots {
            lot_keys.insert((
                norm_code(&lot.order_code),
                norm_model(&lot.model_code),
                norm_color(&lot.color),
            ));
            for w in &lot.duplicate_warnings {
                duplicate_size_warnings += 1;
                if sample_warnings.len() < 8 {
                    sample_warnings.push(w.clone());
                }
            }
        }
    }

    if let Some(r_csv) = receiving_csv {
        let entries = parse_receiving_csv(r_csv)?;
        receiving_rows_parsed = entries.len();
        for entry in &entries {
            if entry.order_code.trim().is_empty() {
                unlinked_receipt_warnings += 1;
                if sample_warnings.len() < 8 {
                    sample_warnings.push(format!(
                        "Dòng {} Nhập hàng: {} {} size {} ({}c) chưa có mã đặt",
                        entry.row_number, entry.model_code, entry.color, entry.size, entry.qty_received
                    ));
                }
            } else if !lot_keys.is_empty() {
                let key = (
                    norm_code(&entry.order_code),
                    norm_model(&entry.model_code),
                    norm_color(&entry.color),
                );
                if !lot_keys.contains(&key) {
                    unknown_lot_warnings += 1;
                }
            }
            if entry.received_date.is_empty() {
                missing_date_warnings += 1;
            }
        }
    }

    Ok(ImportPreviewDto {
        order_rows_parsed,
        order_lots_count,
        receiving_rows_parsed,
        duplicate_size_warnings,
        unlinked_receipt_warnings,
        unknown_lot_warnings,
        missing_date_warnings,
        sample_warnings,
    })
}

pub fn import_csv_into_db(
    conn: &mut Connection,
    orders_csv: Option<&str>,
    receiving_csv: Option<&str>,
    replace_existing: bool,
) -> AppResult<ImportResultDto> {
    if orders_csv.is_none() && receiving_csv.is_none() {
        return Err(AppError::Validation(
            "Vui lòng chọn ít nhất một tệp CSV để nhập.".to_string(),
        ));
    }

    let ts = now_iso();
    let tx = conn.transaction()?;

    if replace_existing {
        tx.execute_batch(
            "
            DELETE FROM import_anomalies;
            DELETE FROM receiving_entries;
            DELETE FROM order_sizes;
            DELETE FROM order_lots;
            ",
        )?;
    }

    let mut lot_map: HashMap<(String, String, String), i64> = HashMap::new();
    {
        let mut stmt = tx.prepare("SELECT id, order_code, model_code, color FROM order_lots")?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
            ))
        })?;
        for r in rows {
            let (id, code, model, color) = r?;
            lot_map.insert((norm_code(&code), norm_model(&model), norm_color(&color)), id);
        }
    }

    let mut order_lots_imported = 0usize;
    let mut order_sizes_imported = 0usize;
    let mut anomalies_detected = 0usize;

    let mut snapshot_checks: Vec<(i64, String, String, String, String, i64)> = Vec::new();

    if let Some(o_csv) = orders_csv {
        let (_, parsed_lots) = parse_orders_csv(o_csv)?;
        for lot in parsed_lots {
            let key = (
                norm_code(&lot.order_code),
                norm_model(&lot.model_code),
                norm_color(&lot.color),
            );
            let joined_notes = lot.notes.join(" | ");

            let lot_id = if let Some(&existing_id) = lot_map.get(&key) {
                existing_id
            } else {
                tx.execute(
                    "INSERT INTO order_lots (order_code, order_date, model_code, color, is_done, payment_status, notes, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                    params![
                        lot.order_code,
                        lot.order_date,
                        lot.model_code,
                        lot.color,
                        if lot.is_done { 1 } else { 0 },
                        lot.payment_status,
                        joined_notes,
                        ts,
                        ts
                    ],
                )?;
                let id = tx.last_insert_rowid();
                lot_map.insert(key, id);
                order_lots_imported += 1;
                id
            };

            for (idx, sz) in lot.sizes.iter().enumerate() {
                let order_idx = if sz.is_duplicate {
                    100 + idx as i64
                } else {
                    size_sort_order(&sz.size)
                };
                tx.execute(
                    "INSERT INTO order_sizes (lot_id, size, qty_ordered, sheet_received_snapshot, sort_order)
                     VALUES (?1, ?2, ?3, ?4, ?5)
                     ON CONFLICT(lot_id, size) DO UPDATE SET
                        qty_ordered = excluded.qty_ordered,
                        sheet_received_snapshot = excluded.sheet_received_snapshot",
                    params![lot_id, sz.size, sz.qty_ordered, sz.sheet_received, order_idx],
                )?;
                order_sizes_imported += 1;

                if let Some(snap) = sz.sheet_received {
                    snapshot_checks.push((
                        lot_id,
                        lot.order_code.clone(),
                        lot.model_code.clone(),
                        lot.color.clone(),
                        sz.size.clone(),
                        snap,
                    ));
                }
            }

            for warn in lot.duplicate_warnings {
                tx.execute(
                    "INSERT INTO import_anomalies (kind, severity, summary, details, lot_id, receiving_id, resolved, created_at)
                     VALUES ('duplicate_size', 'warning', ?1, ?2, ?3, NULL, 0, ?4)",
                    params![
                        format!("Trùng size trong lô {} · {} {}", lot.order_code, lot.model_code, lot.color),
                        warn,
                        lot_id,
                        ts
                    ],
                )?;
                anomalies_detected += 1;
            }
        }
    }

    let mut receiving_entries_imported = 0usize;
    let mut live_sum_by_lot_size: HashMap<(i64, String), i64> = HashMap::new();

    if let Some(r_csv) = receiving_csv {
        let entries = parse_receiving_csv(r_csv)?;
        for entry in entries {
            let trimmed_code = entry.order_code.trim();
            let matched_lot_id = if trimmed_code.is_empty() {
                None
            } else {
                lot_map
                    .get(&(
                        norm_code(trimmed_code),
                        norm_model(&entry.model_code),
                        norm_color(&entry.color),
                    ))
                    .copied()
            };

            tx.execute(
                "INSERT INTO receiving_entries (lot_id, order_code, model_code, color, size, qty_received, received_date, notes, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    matched_lot_id,
                    trimmed_code,
                    entry.model_code,
                    entry.color,
                    entry.size,
                    entry.qty_received,
                    entry.received_date,
                    entry.notes,
                    ts
                ],
            )?;
            let rec_id = tx.last_insert_rowid();
            receiving_entries_imported += 1;

            if let Some(lid) = matched_lot_id {
                *live_sum_by_lot_size
                    .entry((lid, entry.size.to_uppercase()))
                    .or_insert(0) += entry.qty_received;
            } else if trimmed_code.is_empty() {
                tx.execute(
                    "INSERT INTO import_anomalies (kind, severity, summary, details, lot_id, receiving_id, resolved, created_at)
                     VALUES ('unlinked_receipt', 'warning', ?1, ?2, NULL, ?3, 0, ?4)",
                    params![
                        format!("Phiếu nhập chưa gắn mã đặt: {} {} ({})", entry.model_code, entry.color, entry.size),
                        format!("Dòng {} nhập {} chiếc ngày {} nhưng chưa ghi mã đặt.", entry.row_number, entry.qty_received, if entry.received_date.is_empty() { "trống" } else { &entry.received_date }),
                        rec_id,
                        ts
                    ],
                )?;
                anomalies_detected += 1;
            } else {
                tx.execute(
                    "INSERT INTO import_anomalies (kind, severity, summary, details, lot_id, receiving_id, resolved, created_at)
                     VALUES ('unknown_lot_ref', 'warning', ?1, ?2, NULL, ?3, 0, ?4)",
                    params![
                        format!("Không tìm thấy lô đặt {} · {} {}", trimmed_code, entry.model_code, entry.color),
                        format!("Dòng {} tham chiếu mã đặt \"{}\" nhưng không khớp lô nào trong sheet Đặt hàng.", entry.row_number, trimmed_code),
                        rec_id,
                        ts
                    ],
                )?;
                anomalies_detected += 1;
            }

            if entry.received_date.is_empty() {
                tx.execute(
                    "INSERT INTO import_anomalies (kind, severity, summary, details, lot_id, receiving_id, resolved, created_at)
                     VALUES ('missing_date', 'info', ?1, ?2, ?3, ?4, 0, ?5)",
                    params![
                        format!("Phiếu nhập thiếu ngày: {} {} {} ({})", if trimmed_code.is_empty() { "Chưa rõ mã" } else { trimmed_code }, entry.model_code, entry.color, entry.size),
                        format!("Dòng {} ({} chiếc) bị trống ngày nhập. Ghi chú: {}", entry.row_number, entry.qty_received, if entry.notes.is_empty() { "Không có" } else { &entry.notes }),
                        matched_lot_id,
                        rec_id,
                        ts
                    ],
                )?;
                anomalies_detected += 1;
            }
        }
    }

    // Recompute totals from DB so merge imports compare accurately too
    if !snapshot_checks.is_empty() {
        let mut db_sums: HashMap<(i64, String), i64> = HashMap::new();
        {
            let mut stmt = tx.prepare(
                "SELECT lot_id, UPPER(size), SUM(qty_received) FROM receiving_entries WHERE lot_id IS NOT NULL GROUP BY lot_id, UPPER(size)",
            )?;
            let rows = stmt.query_map([], |row| {
                Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?, row.get::<_, i64>(2)?))
            })?;
            for r in rows {
                let (lid, sz, total) = r?;
                db_sums.insert((lid, sz), total);
            }
        }

        for (lid, code, model, color, size, snap) in snapshot_checks {
            if size.contains("(trùng") {
                continue;
            }
            let live = db_sums.get(&(lid, size.to_uppercase())).copied().unwrap_or(0);
            if live != snap {
                tx.execute(
                    "INSERT INTO import_anomalies (kind, severity, summary, details, lot_id, receiving_id, resolved, created_at)
                     VALUES ('sheet_mismatch', 'info', ?1, ?2, ?3, NULL, 0, ?4)",
                    params![
                        format!("Lệch công thức sheet cũ: {} · {} {} size {}", code, model, color, size),
                        format!("Sheet Đặt hàng cũ ghi đã nhập {}c, nhưng tổng các phiếu trong sheet Nhập hàng là {}c (lệch {}c).", snap, live, live - snap),
                        lid,
                        ts
                    ],
                )?;
                anomalies_detected += 1;
            }
        }
    }

    tx.commit()?;

    Ok(ImportResultDto {
        order_lots_imported,
        order_sizes_imported,
        receiving_entries_imported,
        anomalies_detected,
    })
}
