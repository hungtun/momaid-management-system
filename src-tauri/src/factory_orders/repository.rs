use crate::db::{now_iso, AppError, AppResult};
use crate::factory_orders::csv_import::{norm_code, norm_color, norm_model, norm_size, size_sort_order};
use crate::factory_orders::models::{
    AnomalyDto, BatchReceiveInput, CatalogOptionsDto, CatalogSummaryDto, CreateBatchOrderInput,
    DashboardStatsDto, OrderLotDto, OrderSizeDto, PatchLotStatusInput, ReceivingEntryDto,
    SavedColorDto, SavedModelDto, UpdateLotInput, UpdateReceivingInput, UpsertSavedColorInput,
    UpsertSavedModelInput,
};
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::{BTreeSet, HashMap};

fn norm_color_hex(raw: &str) -> String {
    let s = raw.trim();
    let hex_part = s.strip_prefix('#').unwrap_or(s);
    if hex_part.len() == 6 && hex_part.chars().all(|c| c.is_ascii_hexdigit()) {
        format!("#{}", hex_part.to_ascii_lowercase())
    } else {
        String::new()
    }
}

fn norm_optional_date(raw: &str) -> AppResult<String> {
    let t = raw.trim();
    if t.is_empty() {
        return Ok(String::new());
    }
    chrono::NaiveDate::parse_from_str(t, "%Y-%m-%d").map_err(|_| {
        AppError::Validation("Ngày hẹn trả không đúng định dạng YYYY-MM-DD.".to_string())
    })?;
    Ok(t.to_string())
}

fn calc_vat(subtotal: i64, vat_rate: i64) -> (i64, i64) {
    let sub = subtotal.max(0);
    let rate = vat_rate.clamp(0, 100);
    let vat = (sub.saturating_mul(rate) + 50) / 100;
    (vat, sub.saturating_add(vat))
}

fn auto_save_color(conn: &Connection, color: &str, color_hex: &str, ts: &str) -> AppResult<()> {
    let clean_name = color.trim();
    if clean_name.is_empty() {
        return Ok(());
    }
    let norm = norm_color(clean_name);
    let clean_hex = norm_color_hex(color_hex);
    let effective_hex = if clean_hex.is_empty() {
        "#9ca3af".to_string()
    } else {
        clean_hex.clone()
    };

    if clean_hex.is_empty() {
        conn.execute(
            "INSERT INTO saved_colors (name, norm_name, hex, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(norm_name) DO UPDATE SET updated_at = excluded.updated_at",
            params![clean_name, norm, effective_hex, ts, ts],
        )?;
    } else {
        conn.execute(
            "INSERT INTO saved_colors (name, norm_name, hex, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(norm_name) DO UPDATE SET name = excluded.name, hex = excluded.hex, updated_at = excluded.updated_at",
            params![clean_name, norm, clean_hex, ts, ts],
        )?;
    }
    Ok(())
}

fn auto_save_model(conn: &Connection, model_code: &str, unit_price: i64, ts: &str) -> AppResult<()> {
    let clean_code = norm_model(model_code);
    if clean_code.is_empty() {
        return Ok(());
    }
    let price = unit_price.max(0);
    conn.execute(
        "INSERT INTO saved_models (code, norm_code, display_name, default_unit_price, notes, created_at, updated_at)
         VALUES (?1, ?2, '', ?3, '', ?4, ?5)
         ON CONFLICT(norm_code) DO UPDATE SET
            default_unit_price = CASE WHEN excluded.default_unit_price > 0 THEN excluded.default_unit_price ELSE saved_models.default_unit_price END,
            updated_at = excluded.updated_at",
        params![clean_code, clean_code, price, ts, ts],
    )?;
    Ok(())
}

pub fn list_saved_colors(conn: &Connection) -> AppResult<Vec<SavedColorDto>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, hex, updated_at FROM saved_colors ORDER BY LOWER(name) ASC, id ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(SavedColorDto {
            id: r.get(0)?,
            name: r.get(1)?,
            hex: r.get(2)?,
            updated_at: r.get(3)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn upsert_saved_color(
    conn: &mut Connection,
    input: UpsertSavedColorInput,
) -> AppResult<SavedColorDto> {
    let clean_name = input.name.trim().to_string();
    if clean_name.is_empty() {
        return Err(AppError::Validation("Tên màu không được để trống.".to_string()));
    }
    let norm = norm_color(&clean_name);
    let clean_hex = norm_color_hex(&input.hex);
    let hex = if clean_hex.is_empty() {
        "#9ca3af".to_string()
    } else {
        clean_hex
    };
    let ts = now_iso();
    let tx = conn.transaction()?;

    let id = if let Some(existing_id) = input.id {
        let conflict: Option<i64> = tx
            .query_row(
                "SELECT id FROM saved_colors WHERE norm_name = ?1 AND id != ?2",
                params![norm, existing_id],
                |r| r.get(0),
            )
            .optional()?;
        if conflict.is_some() {
            return Err(AppError::Validation(format!(
                "Màu \"{}\" đã tồn tại trong bảng màu.",
                clean_name
            )));
        }
        let updated = tx.execute(
            "UPDATE saved_colors SET name = ?1, norm_name = ?2, hex = ?3, updated_at = ?4 WHERE id = ?5",
            params![clean_name, norm, hex, ts, existing_id],
        )?;
        if updated == 0 {
            return Err(AppError::NotFound("Không tìm thấy màu trong thư viện.".to_string()));
        }
        existing_id
    } else {
        tx.execute(
            "INSERT INTO saved_colors (name, norm_name, hex, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(norm_name) DO UPDATE SET name = excluded.name, hex = excluded.hex, updated_at = excluded.updated_at",
            params![clean_name, norm, hex, ts, ts],
        )?;
        tx.query_row(
            "SELECT id FROM saved_colors WHERE norm_name = ?1",
            params![norm],
            |r| r.get(0),
        )?
    };

    tx.execute(
        "UPDATE order_lots SET color_hex = ?1 WHERE LOWER(TRIM(color)) = ?2",
        params![hex, norm],
    )?;
    tx.commit()?;

    Ok(SavedColorDto {
        id,
        name: clean_name,
        hex,
        updated_at: ts,
    })
}

pub fn delete_saved_color(conn: &Connection, id: i64) -> AppResult<()> {
    let deleted = conn.execute("DELETE FROM saved_colors WHERE id = ?1", params![id])?;
    if deleted == 0 {
        return Err(AppError::NotFound("Không tìm thấy màu cần xóa.".to_string()));
    }
    Ok(())
}

pub fn list_saved_models(conn: &Connection) -> AppResult<Vec<SavedModelDto>> {
    let mut stmt = conn.prepare(
        "SELECT id, code, display_name, default_unit_price, notes, updated_at
         FROM saved_models
         ORDER BY code ASC, id ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(SavedModelDto {
            id: r.get(0)?,
            code: r.get(1)?,
            display_name: r.get(2)?,
            default_unit_price: r.get(3)?,
            notes: r.get(4)?,
            updated_at: r.get(5)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn upsert_saved_model(conn: &Connection, input: UpsertSavedModelInput) -> AppResult<SavedModelDto> {
    let clean_code = norm_model(&input.code);
    if clean_code.is_empty() {
        return Err(AppError::Validation("Mã mẫu không được để trống.".to_string()));
    }
    let display_name = input.display_name.trim().to_string();
    let price = input.default_unit_price.max(0);
    let notes = input.notes.trim().to_string();
    let ts = now_iso();

    let id = if let Some(existing_id) = input.id {
        let conflict: Option<i64> = conn
            .query_row(
                "SELECT id FROM saved_models WHERE norm_code = ?1 AND id != ?2",
                params![clean_code, existing_id],
                |r| r.get(0),
            )
            .optional()?;
        if conflict.is_some() {
            return Err(AppError::Validation(format!(
                "Mẫu \"{}\" đã tồn tại trong thư viện.",
                clean_code
            )));
        }
        let updated = conn.execute(
            "UPDATE saved_models
             SET code = ?1, norm_code = ?2, display_name = ?3, default_unit_price = ?4, notes = ?5, updated_at = ?6
             WHERE id = ?7",
            params![clean_code, clean_code, display_name, price, notes, ts, existing_id],
        )?;
        if updated == 0 {
            return Err(AppError::NotFound("Không tìm thấy mẫu trong thư viện.".to_string()));
        }
        existing_id
    } else {
        conn.execute(
            "INSERT INTO saved_models (code, norm_code, display_name, default_unit_price, notes, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(norm_code) DO UPDATE SET
                code = excluded.code,
                display_name = excluded.display_name,
                default_unit_price = excluded.default_unit_price,
                notes = excluded.notes,
                updated_at = excluded.updated_at",
            params![clean_code, clean_code, display_name, price, notes, ts, ts],
        )?;
        conn.query_row(
            "SELECT id FROM saved_models WHERE norm_code = ?1",
            params![clean_code],
            |r| r.get(0),
        )?
    };

    Ok(SavedModelDto {
        id,
        code: clean_code,
        display_name,
        default_unit_price: price,
        notes,
        updated_at: ts,
    })
}

pub fn delete_saved_model(conn: &Connection, id: i64) -> AppResult<()> {
    let deleted = conn.execute("DELETE FROM saved_models WHERE id = ?1", params![id])?;
    if deleted == 0 {
        return Err(AppError::NotFound("Không tìm thấy mẫu cần xóa.".to_string()));
    }
    Ok(())
}

pub fn list_order_lots(conn: &Connection) -> AppResult<Vec<OrderLotDto>> {
    // 1. Load all receiving sums per (lot_id, UPPER(size)) + count per lot_id
    let mut received_map: HashMap<(i64, String), (String, i64)> = HashMap::new();
    let mut rec_count_map: HashMap<i64, i64> = HashMap::new();
    {
        let mut stmt = conn.prepare(
            "SELECT lot_id, size, SUM(qty_received), COUNT(*)
             FROM receiving_entries
             WHERE lot_id IS NOT NULL
             GROUP BY lot_id, UPPER(size)",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, i64>(2)?,
                row.get::<_, i64>(3)?,
            ))
        })?;
        for r in rows {
            let (lid, sz, qty, cnt) = r?;
            received_map.insert((lid, sz.to_uppercase()), (sz, qty));
            *rec_count_map.entry(lid).or_insert(0) += cnt;
        }
    }

    // 2. Load ordered sizes grouped by lot_id
    let mut sizes_by_lot: HashMap<i64, Vec<OrderSizeDto>> = HashMap::new();
    let mut seen_sizes_by_lot: HashMap<i64, std::collections::HashSet<String>> = HashMap::new();
    {
        let mut stmt = conn.prepare(
            "SELECT id, lot_id, size, qty_ordered, sheet_received_snapshot, sort_order
             FROM order_sizes
             ORDER BY sort_order ASC, id ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, Option<i64>>(4)?,
                row.get::<_, i64>(5)?,
            ))
        })?;
        for r in rows {
            let (id, lid, size, qty_ordered, snap, sort_order) = r?;
            let upper = size.to_uppercase();
            seen_sizes_by_lot.entry(lid).or_default().insert(upper.clone());
            let qty_received = received_map.get(&(lid, upper)).map(|v| v.1).unwrap_or(0);
            let qty_remaining = qty_ordered - qty_received;
            sizes_by_lot.entry(lid).or_default().push(OrderSizeDto {
                id,
                size,
                qty_ordered,
                qty_received,
                qty_remaining,
                sheet_received_snapshot: snap,
                sort_order,
                is_extra_size: false,
            });
        }
    }

    // Include any received sizes that were not part of ordered sizes so stock is never hidden
    for ((lid, upper), (orig_sz, qty_received)) in &received_map {
        let already_has = seen_sizes_by_lot
            .get(lid)
            .map(|set| set.contains(upper))
            .unwrap_or(false);
        if !already_has && *qty_received != 0 {
            sizes_by_lot.entry(*lid).or_default().push(OrderSizeDto {
                id: -(*lid * 1000 + size_sort_order(orig_sz)),
                size: orig_sz.clone(),
                qty_ordered: 0,
                qty_received: *qty_received,
                qty_remaining: -*qty_received,
                sheet_received_snapshot: None,
                sort_order: size_sort_order(orig_sz) + 200,
                is_extra_size: true,
            });
        }
    }

    // 3. Load lots
    let mut stmt = conn.prepare(
        "SELECT id, order_code, order_date, due_date, model_code, color, color_hex, is_done, payment_status, unit_price, subtotal_amount, vat_rate, total_amount, paid_amount, notes, updated_at
         FROM order_lots
         ORDER BY order_date DESC, id DESC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok((
            row.get::<_, i64>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, String>(3)?,
            row.get::<_, String>(4)?,
            row.get::<_, String>(5)?,
            row.get::<_, String>(6)?,
            row.get::<_, i64>(7)? != 0,
            row.get::<_, String>(8)?,
            row.get::<_, i64>(9)?,
            row.get::<_, i64>(10)?,
            row.get::<_, i64>(11)?,
            row.get::<_, i64>(12)?,
            row.get::<_, i64>(13)?,
            row.get::<_, String>(14)?,
            row.get::<_, String>(15)?,
        ))
    })?;

    let mut result = Vec::new();
    for r in rows {
        let (
            id,
            order_code,
            order_date,
            due_date,
            model_code,
            color,
            color_hex,
            is_done,
            payment_status,
            unit_price,
            raw_subtotal_amount,
            raw_vat_rate,
            raw_total_amount,
            paid_amount,
            notes,
            updated_at,
        ) = r?;
        let mut sizes = sizes_by_lot.remove(&id).unwrap_or_default();
        sizes.sort_by_key(|s| (s.sort_order, s.id));

        let total_ordered: i64 = sizes.iter().map(|s| s.qty_ordered).sum();
        let total_received: i64 = sizes.iter().map(|s| s.qty_received).sum();
        let total_remaining: i64 = total_ordered - total_received;

        let has_short_size = sizes.iter().any(|s| s.qty_remaining > 0);
        let has_over_size = sizes.iter().any(|s| s.qty_remaining < 0);
        let has_size_imbalance = has_short_size && has_over_size;

        let fulfillment_status = if is_done {
            "done".to_string()
        } else if total_received == 0 && total_ordered > 0 {
            "not_started".to_string()
        } else if total_remaining > 0 {
            "partial".to_string()
        } else if total_remaining < 0 || has_over_size {
            "over".to_string()
        } else {
            "complete".to_string()
        };

        let receiving_count = rec_count_map.get(&id).copied().unwrap_or(0);
        let subtotal_amount = if raw_subtotal_amount > 0 {
            raw_subtotal_amount
        } else if unit_price > 0 {
            unit_price.saturating_mul(total_ordered)
        } else if raw_total_amount > 0 {
            raw_total_amount
        } else {
            0
        };
        let vat_rate = raw_vat_rate.clamp(0, 100);
        let (vat_amount, total_amount) = calc_vat(subtotal_amount, vat_rate);
        let remaining_amount = total_amount - paid_amount;

        result.push(OrderLotDto {
            id,
            order_code,
            order_date,
            due_date,
            model_code,
            color,
            color_hex,
            is_done,
            payment_status,
            unit_price,
            subtotal_amount,
            vat_rate,
            vat_amount,
            total_amount,
            paid_amount,
            remaining_amount,
            notes,
            sizes,
            total_ordered,
            total_received,
            total_remaining,
            fulfillment_status,
            receiving_count,
            has_size_imbalance,
            updated_at,
        });
    }

    Ok(result)
}

pub fn get_dashboard_stats(conn: &Connection) -> AppResult<DashboardStatsDto> {
    let lots = list_order_lots(conn)?;
    let total_lots = lots.len() as i64;
    let unique_order_codes = lots
        .iter()
        .map(|l| norm_code(&l.order_code))
        .collect::<std::collections::HashSet<_>>()
        .len() as i64;
    let total_ordered = lots.iter().map(|l| l.total_ordered).sum();
    let total_received = lots.iter().map(|l| l.total_received).sum();
    let total_remaining = lots.iter().map(|l| l.total_remaining).sum();
    let shortage_lots = lots
        .iter()
        .filter(|l| !l.is_done && l.total_remaining > 0)
        .count() as i64;
    let completed_lots = lots
        .iter()
        .filter(|l| l.is_done || (l.total_remaining <= 0 && !l.has_size_imbalance))
        .count() as i64;
    let unpaid_lots = lots
        .iter()
        .filter(|l| l.payment_status != "paid")
        .count() as i64;
    let total_order_amount = lots.iter().map(|l| l.total_amount).sum();
    let total_paid_amount = lots.iter().map(|l| l.paid_amount).sum();
    let total_unpaid_amount = lots
        .iter()
        .map(|l| (l.total_amount - l.paid_amount).max(0))
        .sum();
    let size_imbalance_lots = lots.iter().filter(|l| l.has_size_imbalance).count() as i64;

    let unlinked_receipts: i64 = conn.query_row(
        "SELECT COUNT(*) FROM receiving_entries WHERE lot_id IS NULL",
        [],
        |r| r.get(0),
    )?;
    let open_anomalies: i64 = conn.query_row(
        "SELECT COUNT(*) FROM import_anomalies WHERE resolved = 0",
        [],
        |r| r.get(0),
    )?;

    Ok(DashboardStatsDto {
        total_lots,
        unique_order_codes,
        total_ordered,
        total_received,
        total_remaining,
        shortage_lots,
        completed_lots,
        unpaid_lots,
        total_order_amount,
        total_paid_amount,
        total_unpaid_amount,
        unlinked_receipts,
        open_anomalies,
        size_imbalance_lots,
    })
}

pub fn get_next_order_code(conn: &Connection) -> AppResult<String> {
    let mut stmt = conn.prepare("SELECT DISTINCT order_code FROM order_lots")?;
    let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
    let mut max_num = 0i64;
    for r in rows {
        let code = r?;
        let lower = code.trim().to_lowercase();
        if let Some(rest) = lower.strip_prefix("mm") {
            if let Ok(num) = rest.trim().parse::<i64>() {
                if num > max_num {
                    max_num = num;
                }
            }
        }
    }
    Ok(format!("mm{}", max_num + 1))
}

pub fn get_catalog_options(conn: &Connection) -> AppResult<CatalogOptionsDto> {
    let mut models = BTreeSet::new();
    let mut colors = BTreeSet::new();
    let mut codes = BTreeSet::new();
    let mut color_swatches: HashMap<String, String> = HashMap::new();

    let saved_colors = list_saved_colors(conn)?;
    let saved_models = list_saved_models(conn)?;

    let mut stmt = conn.prepare("SELECT order_code, model_code, color, color_hex FROM order_lots ORDER BY id ASC")?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
        ))
    })?;
    for r in rows {
        let (code, model, color, color_hex) = r?;
        if !code.trim().is_empty() {
            codes.insert(code);
        }
        if !model.trim().is_empty() {
            models.insert(model);
        }
        if !color.trim().is_empty() {
            let clean_hex = norm_color_hex(&color_hex);
            if !clean_hex.is_empty() {
                color_swatches.insert(norm_color(&color), clean_hex);
            }
            colors.insert(color);
        }
    }

    for sc in &saved_colors {
        colors.insert(sc.name.clone());
        let clean_hex = norm_color_hex(&sc.hex);
        if !clean_hex.is_empty() {
            color_swatches.insert(norm_color(&sc.name), clean_hex);
        }
    }
    for sm in &saved_models {
        models.insert(sm.code.clone());
    }

    Ok(CatalogOptionsDto {
        model_codes: models.into_iter().collect(),
        colors: colors.into_iter().collect(),
        color_swatches,
        saved_colors,
        saved_models,
        order_codes: codes.into_iter().collect(),
    })
}

fn compute_lot_amounts(
    unit_price: i64,
    subtotal_amount: i64,
    total_amount: i64,
    paid_amount: i64,
    vat_rate: i64,
    total_qty: i64,
) -> (i64, i64, i64, i64, i64) {
    let up = unit_price.max(0);
    let rate = vat_rate.clamp(0, 100);
    let subtotal = if subtotal_amount > 0 {
        subtotal_amount
    } else if up > 0 {
        up.saturating_mul(total_qty)
    } else if total_amount > 0 {
        total_amount
    } else {
        0
    };
    let (_, final_total) = calc_vat(subtotal, rate);
    let paid = paid_amount.max(0);
    (up, subtotal, rate, final_total, paid)
}

pub fn create_batch_order(
    conn: &mut Connection,
    input: CreateBatchOrderInput,
) -> AppResult<Vec<i64>> {
    let order_code = input.order_code.trim().to_string();
    let order_date = input.order_date.trim().to_string();
    if order_code.is_empty() {
        return Err(AppError::Validation("Mã đặt không được để trống.".to_string()));
    }
    if order_date.is_empty() {
        return Err(AppError::Validation("Ngày đặt không được để trống.".to_string()));
    }
    if input.items.is_empty() {
        return Err(AppError::Validation("Cần ít nhất 1 mẫu đặt hàng.".to_string()));
    }

    let ts = now_iso();
    let batch_due = norm_optional_date(&input.due_date)?;
    let tx = conn.transaction()?;
    let mut created_ids = Vec::new();

    for item in input.items {
        let model_code = norm_model(&item.model_code);
        let color = item.color.trim().to_string();
        let color_hex = norm_color_hex(&item.color_hex);
        let due_date = if item.due_date.trim().is_empty() {
            batch_due.clone()
        } else {
            norm_optional_date(&item.due_date)?
        };
        if model_code.is_empty() || color.is_empty() {
            return Err(AppError::Validation(
                "Mẫu và màu không được để trống.".to_string(),
            ));
        }

        let valid_sizes: Vec<(String, i64)> = item
            .sizes
            .into_iter()
            .filter(|s| !s.size.trim().is_empty() && s.qty_ordered > 0)
            .map(|s| (norm_size(&s.size), s.qty_ordered))
            .collect();

        if valid_sizes.is_empty() {
            return Err(AppError::Validation(format!(
                "Mẫu {} {} cần ít nhất 1 size có số lượng > 0.",
                model_code, color
            )));
        }

        // Prevent duplicate (order_code, model_code, color)
        let dup_exists: Option<i64> = tx
            .query_row(
                "SELECT id FROM order_lots WHERE LOWER(order_code) = ?1 AND UPPER(model_code) = ?2 AND LOWER(color) = ?3",
                params![norm_code(&order_code), model_code, norm_color(&color)],
                |r| r.get(0),
            )
            .optional()?;
        if dup_exists.is_some() {
            return Err(AppError::Validation(format!(
                "Lô {} · {} {} đã tồn tại. Vui lòng chỉnh sửa lô hiện có.",
                order_code, model_code, color
            )));
        }

        let total_qty: i64 = valid_sizes.iter().map(|(_, q)| *q).sum();
        let (unit_price, subtotal_amount, vat_rate, total_amount, paid_amount) =
            compute_lot_amounts(
                item.unit_price,
                item.subtotal_amount,
                item.total_amount,
                item.paid_amount,
                item.vat_rate,
                total_qty,
            );

        let pay = if item.payment_status.trim().is_empty() {
            if total_amount > 0 && paid_amount >= total_amount {
                "paid".to_string()
            } else if paid_amount > 0 {
                "deposited".to_string()
            } else {
                "unpaid".to_string()
            }
        } else {
            item.payment_status.trim().to_string()
        };

        tx.execute(
            "INSERT INTO order_lots (order_code, order_date, due_date, model_code, color, color_hex, is_done, payment_status, unit_price, subtotal_amount, vat_rate, total_amount, paid_amount, notes, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            params![
                order_code,
                order_date,
                due_date,
                model_code,
                color,
                color_hex,
                pay,
                unit_price,
                subtotal_amount,
                vat_rate,
                total_amount,
                paid_amount,
                item.notes.trim(),
                ts,
                ts
            ],
        )?;
        let lot_id = tx.last_insert_rowid();
        auto_save_color(&tx, &color, &color_hex, &ts)?;
        auto_save_model(&tx, &model_code, unit_price, &ts)?;

        let mut seen = std::collections::HashSet::new();
        for (sz, qty) in valid_sizes {
            if !seen.insert(sz.to_uppercase()) {
                return Err(AppError::Validation(format!(
                    "Size \"{}\" bị trùng trong mẫu {} {}.",
                    sz, model_code, color
                )));
            }
            tx.execute(
                "INSERT INTO order_sizes (lot_id, size, qty_ordered, sheet_received_snapshot, sort_order)
                 VALUES (?1, ?2, ?3, NULL, ?4)",
                params![lot_id, sz, qty, size_sort_order(&sz)],
            )?;
        }

        created_ids.push(lot_id);
    }

    tx.commit()?;
    Ok(created_ids)
}

pub fn update_order_lot(conn: &mut Connection, input: UpdateLotInput) -> AppResult<()> {
    let order_code = input.order_code.trim().to_string();
    let order_date = input.order_date.trim().to_string();
    let due_date = norm_optional_date(&input.due_date)?;
    let model_code = norm_model(&input.model_code);
    let color = input.color.trim().to_string();
    let color_hex = norm_color_hex(&input.color_hex);
    if order_code.is_empty() || model_code.is_empty() || color.is_empty() {
        return Err(AppError::Validation(
            "Mã đặt, mẫu và màu không được để trống.".to_string(),
        ));
    }

    let valid_sizes: Vec<(String, i64)> = input
        .sizes
        .into_iter()
        .filter(|s| !s.size.trim().is_empty() && s.qty_ordered >= 0)
        .map(|s| (norm_size(&s.size), s.qty_ordered))
        .collect();
    if valid_sizes.is_empty() {
        return Err(AppError::Validation("Cần ít nhất 1 size.".to_string()));
    }

    let total_qty: i64 = valid_sizes.iter().map(|(_, q)| *q).sum();
    let (unit_price, subtotal_amount, vat_rate, total_amount, paid_amount) = compute_lot_amounts(
        input.unit_price,
        input.subtotal_amount,
        input.total_amount,
        input.paid_amount,
        input.vat_rate,
        total_qty,
    );

    let ts = now_iso();
    let tx = conn.transaction()?;

    let updated = tx.execute(
        "UPDATE order_lots
         SET order_code = ?1, order_date = ?2, due_date = ?3, model_code = ?4, color = ?5, color_hex = ?6, is_done = ?7, payment_status = ?8, unit_price = ?9, subtotal_amount = ?10, vat_rate = ?11, total_amount = ?12, paid_amount = ?13, notes = ?14, updated_at = ?15
         WHERE id = ?16",
        params![
            order_code,
            order_date,
            due_date,
            model_code,
            color,
            color_hex,
            if input.is_done { 1 } else { 0 },
            input.payment_status.trim(),
            unit_price,
            subtotal_amount,
            vat_rate,
            total_amount,
            paid_amount,
            input.notes.trim(),
            ts,
            input.id
        ],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound("Không tìm thấy lô đặt hàng.".to_string()));
    }
    auto_save_color(&tx, &color, &color_hex, &ts)?;
    auto_save_model(&tx, &model_code, unit_price, &ts)?;

    // Keep linked receiving entries synchronized with lot metadata
    tx.execute(
        "UPDATE receiving_entries SET order_code = ?1, model_code = ?2, color = ?3 WHERE lot_id = ?4",
        params![order_code, model_code, color, input.id],
    )?;

    tx.execute("DELETE FROM order_sizes WHERE lot_id = ?1", params![input.id])?;
    let mut seen = std::collections::HashSet::new();
    for (idx, (sz, qty)) in valid_sizes.into_iter().enumerate() {
        if !seen.insert(sz.to_uppercase()) {
            return Err(AppError::Validation(format!("Size \"{}\" bị trùng.", sz)));
        }
        tx.execute(
            "INSERT INTO order_sizes (lot_id, size, qty_ordered, sheet_received_snapshot, sort_order)
             VALUES (?1, ?2, ?3, NULL, ?4)",
            params![input.id, sz, qty, size_sort_order(&sz).min(90) + idx as i64],
        )?;
    }

    tx.commit()?;
    Ok(())
}

pub fn patch_lot_status(conn: &Connection, input: PatchLotStatusInput) -> AppResult<()> {
    let ts = now_iso();
    let current: Option<(String, i64, String, String, String, i64, i64, i64, i64, i64, String)> = conn
        .query_row(
            "SELECT due_date, is_done, payment_status, color, color_hex, unit_price, subtotal_amount, vat_rate, total_amount, paid_amount, notes FROM order_lots WHERE id = ?1",
            params![input.id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                    r.get(8)?,
                    r.get(9)?,
                    r.get(10)?,
                ))
            },
        )
        .optional()?;

    let (
        cur_due_date,
        cur_done,
        cur_pay,
        cur_color,
        cur_color_hex,
        cur_unit_price,
        cur_subtotal_amount,
        cur_vat_rate,
        cur_total_amount,
        cur_paid_amount,
        cur_notes,
    ) = current.ok_or_else(|| AppError::NotFound("Không tìm thấy lô đặt hàng.".to_string()))?;

    let next_due_date = match input.due_date {
        Some(raw) => norm_optional_date(&raw)?,
        None => cur_due_date,
    };
    let next_done = input.is_done.map(|b| if b { 1 } else { 0 }).unwrap_or(cur_done);
    let next_pay = input.payment_status.unwrap_or(cur_pay);
    let color_hex_changed = input.color_hex.is_some();
    let next_color_hex = input
        .color_hex
        .map(|c| norm_color_hex(&c))
        .unwrap_or(cur_color_hex);
    let next_unit_price = input.unit_price.unwrap_or(cur_unit_price).max(0);
    let next_vat_rate = input.vat_rate.unwrap_or(cur_vat_rate).clamp(0, 100);

    let lot_qty: i64 = conn.query_row(
        "SELECT COALESCE(SUM(qty_ordered), 0) FROM order_sizes WHERE lot_id = ?1",
        params![input.id],
        |r| r.get(0),
    )?;

    let next_subtotal = if let Some(sub) = input.subtotal_amount {
        sub.max(0)
    } else if let Some(up) = input.unit_price {
        if up > 0 {
            up.max(0).saturating_mul(lot_qty)
        } else {
            cur_subtotal_amount
        }
    } else if cur_subtotal_amount > 0 {
        cur_subtotal_amount
    } else if cur_unit_price > 0 {
        cur_unit_price.saturating_mul(lot_qty)
    } else {
        cur_total_amount
    };

    let next_total_amount = if input.subtotal_amount.is_some()
        || input.unit_price.is_some()
        || input.vat_rate.is_some()
        || input.total_amount.is_none()
    {
        calc_vat(next_subtotal, next_vat_rate).1
    } else {
        input.total_amount.unwrap_or(cur_total_amount).max(0)
    };
    let next_paid_amount = input.paid_amount.unwrap_or(cur_paid_amount).max(0);
    let next_notes = input.notes.unwrap_or(cur_notes);

    conn.execute(
        "UPDATE order_lots
         SET due_date = ?1, is_done = ?2, payment_status = ?3, color_hex = ?4, unit_price = ?5, subtotal_amount = ?6, vat_rate = ?7, total_amount = ?8, paid_amount = ?9, notes = ?10, updated_at = ?11
         WHERE id = ?12",
        params![
            next_due_date,
            next_done,
            next_pay,
            next_color_hex,
            next_unit_price,
            next_subtotal,
            next_vat_rate,
            next_total_amount,
            next_paid_amount,
            next_notes,
            ts,
            input.id
        ],
    )?;
    if color_hex_changed && !next_color_hex.is_empty() {
        auto_save_color(conn, &cur_color, &next_color_hex, &ts)?;
    }
    Ok(())
}

pub fn delete_order_lot(conn: &Connection, lot_id: i64) -> AppResult<()> {
    let deleted = conn.execute("DELETE FROM order_lots WHERE id = ?1", params![lot_id])?;
    if deleted == 0 {
        return Err(AppError::NotFound("Không tìm thấy lô đặt hàng.".to_string()));
    }
    Ok(())
}

pub fn list_receiving_entries(
    conn: &Connection,
    lot_id: Option<i64>,
    unlinked_only: bool,
) -> AppResult<Vec<ReceivingEntryDto>> {
    let mut sql = "SELECT r.id, r.lot_id, r.order_code, r.model_code, r.color, COALESCE(l.color_hex, ''), r.size, r.qty_received, r.received_date, r.notes, r.created_at FROM receiving_entries r LEFT JOIN order_lots l ON r.lot_id = l.id".to_string();
    let mut clauses = Vec::new();
    if lot_id.is_some() {
        clauses.push("r.lot_id = ?1");
    } else if unlinked_only {
        clauses.push("r.lot_id IS NULL");
    }
    if !clauses.is_empty() {
        sql.push_str(" WHERE ");
        sql.push_str(&clauses.join(" AND "));
    }
    sql.push_str(" ORDER BY r.received_date DESC, r.id DESC");

    let mut stmt = conn.prepare(&sql)?;
    let map_row = |row: &rusqlite::Row<'_>| -> rusqlite::Result<ReceivingEntryDto> {
        Ok(ReceivingEntryDto {
            id: row.get(0)?,
            lot_id: row.get(1)?,
            order_code: row.get(2)?,
            model_code: row.get(3)?,
            color: row.get(4)?,
            color_hex: row.get(5)?,
            size: row.get(6)?,
            qty_received: row.get(7)?,
            received_date: row.get(8)?,
            notes: row.get(9)?,
            created_at: row.get(10)?,
        })
    };

    let mut entries = Vec::new();
    if let Some(lid) = lot_id {
        let rows = stmt.query_map(params![lid], map_row)?;
        for r in rows {
            entries.push(r?);
        }
    } else {
        let rows = stmt.query_map([], map_row)?;
        for r in rows {
            entries.push(r?);
        }
    }
    Ok(entries)
}

pub fn create_receiving_batch(
    conn: &mut Connection,
    input: BatchReceiveInput,
) -> AppResult<Vec<i64>> {
    let received_date = input.received_date.trim().to_string();
    if received_date.is_empty() {
        return Err(AppError::Validation("Ngày nhập không được để trống.".to_string()));
    }
    if input.lines.is_empty() {
        return Err(AppError::Validation("Cần ít nhất 1 dòng nhập hàng.".to_string()));
    }

    let ts = now_iso();
    let tx = conn.transaction()?;
    let mut ids = Vec::new();

    for line in input.lines {
        if line.qty_received == 0 {
            continue;
        }
        let mut resolved_lot_id = line.lot_id;
        let mut order_code = line.order_code.trim().to_string();
        let mut model_code = norm_model(&line.model_code);
        let mut color = line.color.trim().to_string();
        let size = norm_size(&line.size);

        if let Some(lid) = resolved_lot_id {
            let lot_meta: Option<(String, String, String)> = tx
                .query_row(
                    "SELECT order_code, model_code, color FROM order_lots WHERE id = ?1",
                    params![lid],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()?;
            if let Some((lc, lm, lcol)) = lot_meta {
                order_code = lc;
                model_code = lm;
                color = lcol;
            } else {
                return Err(AppError::NotFound("Không tìm thấy lô đặt hàng được chọn.".to_string()));
            }
        } else if !order_code.is_empty() && !model_code.is_empty() && !color.is_empty() {
            resolved_lot_id = tx
                .query_row(
                    "SELECT id FROM order_lots WHERE LOWER(order_code) = ?1 AND UPPER(model_code) = ?2 AND LOWER(color) = ?3",
                    params![norm_code(&order_code), model_code, norm_color(&color)],
                    |r| r.get(0),
                )
                .optional()?;
        }

        if model_code.is_empty() || color.is_empty() || size.is_empty() {
            return Err(AppError::Validation(
                "Mẫu, màu và size không được để trống.".to_string(),
            ));
        }

        tx.execute(
            "INSERT INTO receiving_entries (lot_id, order_code, model_code, color, size, qty_received, received_date, notes, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                resolved_lot_id,
                order_code,
                model_code,
                color,
                size,
                line.qty_received,
                received_date,
                line.notes.trim(),
                ts
            ],
        )?;
        let rec_id = tx.last_insert_rowid();
        ids.push(rec_id);

        if let Some(lid) = resolved_lot_id {
            tx.execute(
                "UPDATE order_lots SET updated_at = ?1 WHERE id = ?2",
                params![ts, lid],
            )?;
        }
    }

    if ids.is_empty() {
        return Err(AppError::Validation(
            "Cần ít nhất 1 dòng có số lượng khác 0.".to_string(),
        ));
    }

    tx.commit()?;
    Ok(ids)
}

pub fn update_receiving_entry(
    conn: &mut Connection,
    input: UpdateReceivingInput,
) -> AppResult<()> {
    let ts = now_iso();
    let tx = conn.transaction()?;

    let mut order_code = input.order_code.trim().to_string();
    let mut model_code = norm_model(&input.model_code);
    let mut color = input.color.trim().to_string();
    let size = norm_size(&input.size);

    if let Some(lid) = input.lot_id {
        let lot_meta: Option<(String, String, String)> = tx
            .query_row(
                "SELECT order_code, model_code, color FROM order_lots WHERE id = ?1",
                params![lid],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        if let Some((lc, lm, lcol)) = lot_meta {
            order_code = lc;
            model_code = lm;
            color = lcol;
        }
    }

    let updated = tx.execute(
        "UPDATE receiving_entries
         SET lot_id = ?1, order_code = ?2, model_code = ?3, color = ?4, size = ?5, qty_received = ?6, received_date = ?7, notes = ?8
         WHERE id = ?9",
        params![
            input.lot_id,
            order_code,
            model_code,
            color,
            size,
            input.qty_received,
            input.received_date.trim(),
            input.notes.trim(),
            input.id
        ],
    )?;

    if updated == 0 {
        return Err(AppError::NotFound("Không tìm thấy phiếu nhập hàng.".to_string()));
    }

    if input.lot_id.is_some() {
        // Resolve unlinked anomalies tied to this receiving row
        tx.execute(
            "UPDATE import_anomalies SET resolved = 1 WHERE receiving_id = ?1 AND kind IN ('unlinked_receipt', 'unknown_lot_ref')",
            params![input.id],
        )?;
    }
    if !input.received_date.trim().is_empty() {
        tx.execute(
            "UPDATE import_anomalies SET resolved = 1 WHERE receiving_id = ?1 AND kind = 'missing_date'",
            params![input.id],
        )?;
    }

    if let Some(lid) = input.lot_id {
        tx.execute(
            "UPDATE order_lots SET updated_at = ?1 WHERE id = ?2",
            params![ts, lid],
        )?;
    }

    tx.commit()?;
    Ok(())
}

pub fn delete_receiving_entry(conn: &Connection, id: i64) -> AppResult<()> {
    let deleted = conn.execute("DELETE FROM receiving_entries WHERE id = ?1", params![id])?;
    if deleted == 0 {
        return Err(AppError::NotFound("Không tìm thấy phiếu nhập hàng.".to_string()));
    }
    Ok(())
}

pub fn list_anomalies(conn: &Connection, include_resolved: bool) -> AppResult<Vec<AnomalyDto>> {
    let sql = if include_resolved {
        "SELECT id, kind, severity, summary, details, lot_id, receiving_id, resolved, created_at
         FROM import_anomalies
         ORDER BY resolved ASC, id ASC"
    } else {
        "SELECT id, kind, severity, summary, details, lot_id, receiving_id, resolved, created_at
         FROM import_anomalies
         WHERE resolved = 0
         ORDER BY id ASC"
    };

    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map([], |row| {
        Ok(AnomalyDto {
            id: row.get(0)?,
            kind: row.get(1)?,
            severity: row.get(2)?,
            summary: row.get(3)?,
            details: row.get(4)?,
            lot_id: row.get(5)?,
            receiving_id: row.get(6)?,
            resolved: row.get::<_, i64>(7)? != 0,
            created_at: row.get(8)?,
        })
    })?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn resolve_anomaly(conn: &Connection, anomaly_id: i64, resolved: bool) -> AppResult<()> {
    conn.execute(
        "UPDATE import_anomalies SET resolved = ?1 WHERE id = ?2",
        params![if resolved { 1 } else { 0 }, anomaly_id],
    )?;
    Ok(())
}

pub fn fix_duplicate_size(
    conn: &mut Connection,
    lot_id: i64,
    old_size: &str,
    new_size: &str,
) -> AppResult<()> {
    let clean_new = norm_size(new_size);
    if clean_new.is_empty() {
        return Err(AppError::Validation("Tên size mới không hợp lệ.".to_string()));
    }
    let tx = conn.transaction()?;
    let exists: Option<i64> = tx
        .query_row(
            "SELECT id FROM order_sizes WHERE lot_id = ?1 AND UPPER(size) = ?2",
            params![lot_id, clean_new.to_uppercase()],
            |r| r.get(0),
        )
        .optional()?;
    if exists.is_some() {
        return Err(AppError::Validation(format!(
            "Size \"{}\" đã có trong lô này.",
            clean_new
        )));
    }

    let updated = tx.execute(
        "UPDATE order_sizes SET size = ?1, sort_order = ?2 WHERE lot_id = ?3 AND size = ?4",
        params![clean_new, size_sort_order(&clean_new), lot_id, old_size],
    )?;
    if updated == 0 {
        return Err(AppError::NotFound("Không tìm thấy dòng size cần sửa.".to_string()));
    }

    tx.execute(
        "UPDATE import_anomalies SET resolved = 1 WHERE lot_id = ?1 AND kind = 'duplicate_size'",
        params![lot_id],
    )?;
    tx.commit()?;
    Ok(())
}

pub fn get_catalog_summary(conn: &Connection) -> AppResult<Vec<CatalogSummaryDto>> {
    let lots = list_order_lots(conn)?;
    let mut grouped: HashMap<(String, String), CatalogSummaryDto> = HashMap::new();

    for lot in lots {
        let key = (lot.model_code.clone(), lot.color.clone());
        let entry = grouped.entry(key).or_insert_with(|| CatalogSummaryDto {
            model_code: lot.model_code.clone(),
            color: lot.color.clone(),
            color_hex: lot.color_hex.clone(),
            lot_count: 0,
            total_ordered: 0,
            total_received: 0,
            total_remaining: 0,
            total_amount: 0,
            paid_amount: 0,
            remaining_amount: 0,
            last_order_date: lot.order_date.clone(),
        });
        if entry.color_hex.is_empty() && !lot.color_hex.is_empty() {
            entry.color_hex = lot.color_hex.clone();
        }
        entry.lot_count += 1;
        entry.total_ordered += lot.total_ordered;
        entry.total_received += lot.total_received;
        entry.total_remaining += lot.total_remaining;
        entry.total_amount += lot.total_amount;
        entry.paid_amount += lot.paid_amount;
        entry.remaining_amount += lot.remaining_amount;
        if lot.order_date > entry.last_order_date {
            entry.last_order_date = lot.order_date.clone();
        }
    }

    let mut out: Vec<CatalogSummaryDto> = grouped.into_values().collect();
    out.sort_by(|a, b| {
        a.model_code
            .cmp(&b.model_code)
            .then_with(|| a.color.cmp(&b.color))
    });
    Ok(out)
}

pub fn clear_all_data(conn: &mut Connection) -> AppResult<()> {
    let tx = conn.transaction()?;
    tx.execute_batch(
        "
        DELETE FROM import_anomalies;
        DELETE FROM receiving_entries;
        DELETE FROM order_sizes;
        DELETE FROM order_lots;
        DELETE FROM app_meta;
        ",
    )?;
    tx.commit()?;
    Ok(())
}
