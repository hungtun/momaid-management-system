use crate::db::{now_iso, today_iso, AppError, AppResult};
use crate::expenses::models::{
    CreateExpenseInput, ExpenseBranchDto, ExpenseBudgetDto, ExpenseCategoryDto, ExpenseDto,
    ExpenseOptionsDto, ExpensePayerDto, GenerateRecurringResultDto, RecurringExpenseDto,
    UpdateExpenseInput, UpsertBranchInput, UpsertExpenseBudgetInput, UpsertExpenseCategoryInput,
    UpsertExpensePayerInput, UpsertRecurringExpenseInput,
};
use chrono::{Datelike, NaiveDate};
use rusqlite::{params, Connection};
use std::collections::{HashMap, HashSet};

pub const DEFAULT_CATEGORY_COLOR: &str = "#6b705c";

fn norm_key(raw: &str) -> String {
    raw.trim().to_lowercase()
}

fn validate_expense_type(raw: &str) -> AppResult<&'static str> {
    match raw.trim() {
        "setup" => Ok("setup"),
        "monthly" => Ok("monthly"),
        other => Err(AppError::Validation(format!(
            "Phân loại chi phí không hợp lệ: {}",
            other
        ))),
    }
}

fn validate_payment_method(raw: &str) -> AppResult<&'static str> {
    match raw.trim() {
        "bank" => Ok("bank"),
        "cash" => Ok("cash"),
        "card" => Ok("card"),
        other => Err(AppError::Validation(format!(
            "Hình thức thanh toán không hợp lệ: {}",
            other
        ))),
    }
}

fn validate_reimb_status(raw: &str) -> AppResult<&'static str> {
    match raw.trim() {
        "fund" => Ok("fund"),
        "pending" => Ok("pending"),
        "reimbursed" => Ok("reimbursed"),
        other => Err(AppError::Validation(format!(
            "Trạng thái hoàn ứng không hợp lệ: {}",
            other
        ))),
    }
}

fn validate_date_iso(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    NaiveDate::parse_from_str(trimmed, "%Y-%m-%d").map_err(|_| {
        AppError::Validation(format!(
            "Ngày chi không đúng định dạng YYYY-MM-DD: {}",
            trimmed
        ))
    })?;
    Ok(trimmed.to_string())
}

fn validate_month_ym(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    let probe = format!("{}-01", trimmed);
    if trimmed.len() != 7 || NaiveDate::parse_from_str(&probe, "%Y-%m-%d").is_err() {
        return Err(AppError::Validation(format!(
            "Kỳ tháng không đúng định dạng YYYY-MM: {}",
            trimmed
        )));
    }
    Ok(trimmed.to_string())
}

pub fn derive_billing_month(
    expense_date: &str,
    explicit: Option<&str>,
) -> AppResult<String> {
    if let Some(m) = explicit {
        let trimmed = m.trim();
        if !trimmed.is_empty() {
            return validate_month_ym(trimmed);
        }
    }
    if expense_date.len() >= 7 {
        validate_month_ym(&expense_date[..7])
    } else {
        Err(AppError::Validation("Không xác định được kỳ tháng".to_string()))
    }
}

pub fn clamp_date_for_month(billing_month: &str, day_of_month: i64) -> AppResult<String> {
    let ym = validate_month_ym(billing_month)?;
    let parts: Vec<&str> = ym.split('-').collect();
    let year: i32 = parts[0]
        .parse()
        .map_err(|_| AppError::Validation("Năm không hợp lệ".to_string()))?;
    let month: u32 = parts[1]
        .parse()
        .map_err(|_| AppError::Validation("Tháng không hợp lệ".to_string()))?;

    let (next_year, next_month) = if month == 12 {
        (year + 1, 1)
    } else {
        (year, month + 1)
    };
    let next_first = NaiveDate::from_ymd_opt(next_year, next_month, 1)
        .ok_or_else(|| AppError::Validation("Tháng không hợp lệ".to_string()))?;
    let last_day = next_first.pred_opt().unwrap_or(next_first).day();
    let clamped = (day_of_month.clamp(1, 31) as u32).min(last_day);

    let d = NaiveDate::from_ymd_opt(year, month, clamped)
        .ok_or_else(|| AppError::Validation("Ngày không hợp lệ".to_string()))?;
    Ok(d.format("%Y-%m-%d").to_string())
}

fn normalize_hex(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok("#5c6234".to_string());
    }
    let with_hash = if trimmed.starts_with('#') {
        trimmed.to_string()
    } else {
        format!("#{}", trimmed)
    };
    if with_hash.len() != 7 || !with_hash[1..].chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(AppError::Validation(format!("Mã màu hex không hợp lệ: {}", raw)));
    }
    Ok(with_hash.to_lowercase())
}

fn touch_or_insert_branch(conn: &Connection, branch: &str, now: &str) -> AppResult<()> {
    let trimmed = branch.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    let norm = norm_key(trimmed);
    let exists: Option<i64> = conn
        .query_row(
            "SELECT id FROM expense_branches WHERE norm_name = ?1",
            params![norm],
            |r| r.get(0),
        )
        .ok();
    if exists.is_none() {
        let max_order: i64 = conn.query_row(
            "SELECT COALESCE(MAX(sort_order), 0) FROM expense_branches",
            [],
            |r| r.get(0),
        )?;
        conn.execute(
            "INSERT INTO expense_branches (name, norm_name, sort_order, created_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![trimmed, norm, max_order + 1, now],
        )?;
    }
    Ok(())
}

fn touch_or_insert_category(
    conn: &Connection,
    expense_type: &str,
    category: &str,
    now: &str,
) -> AppResult<()> {
    let trimmed = category.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    let norm = norm_key(trimmed);
    let existing: Option<i64> = conn
        .query_row(
            "SELECT id FROM expense_categories WHERE expense_type = ?1 AND norm_name = ?2",
            params![expense_type, norm],
            |r| r.get(0),
        )
        .ok();
    if let Some(id) = existing {
        conn.execute(
            "UPDATE expense_categories SET updated_at = ?1 WHERE id = ?2",
            params![now, id],
        )?;
    } else {
        let max_order: i64 = conn.query_row(
            "SELECT COALESCE(MAX(sort_order), 0) FROM expense_categories WHERE expense_type = ?1",
            params![expense_type],
            |r| r.get(0),
        )?;
        conn.execute(
            "INSERT INTO expense_categories
             (expense_type, name, norm_name, color_hex, sort_order, created_at, updated_at)
             VALUES (?1, ?2, ?3, '#5c6234', ?4, ?5, ?5)",
            params![expense_type, trimmed, norm, max_order + 1, now],
        )?;
    }
    Ok(())
}

fn touch_or_insert_payer(
    conn: &Connection,
    payer: &str,
    reimb_status: &str,
    now: &str,
) -> AppResult<()> {
    let trimmed = payer.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    let norm = norm_key(trimmed);
    let existing: Option<i64> = conn
        .query_row(
            "SELECT id FROM expense_payers WHERE norm_name = ?1",
            params![norm],
            |r| r.get(0),
        )
        .ok();
    if let Some(id) = existing {
        conn.execute(
            "UPDATE expense_payers SET updated_at = ?1 WHERE id = ?2",
            params![now, id],
        )?;
    } else {
        let is_fund = if reimb_status == "fund" && norm.contains("quỹ") {
            1
        } else {
            0
        };
        conn.execute(
            "INSERT INTO expense_payers (name, norm_name, is_fund, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?4)",
            params![trimmed, norm, is_fund, now],
        )?;
    }
    Ok(())
}

fn category_color_map(conn: &Connection) -> AppResult<HashMap<(String, String), String>> {
    let mut stmt = conn.prepare(
        "SELECT expense_type, norm_name, color_hex FROM expense_categories",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
        ))
    })?;
    let mut map = HashMap::new();
    for row in rows {
        let (etype, norm, hex) = row?;
        map.insert((etype, norm), hex);
    }
    Ok(map)
}

pub fn list_expenses(conn: &Connection) -> AppResult<Vec<ExpenseDto>> {
    let color_map = category_color_map(conn)?;
    let mut stmt = conn.prepare(
        "SELECT id, expense_type, branch, expense_date, billing_month, category,
                title, payer, payment_method, reimbursement_status, reimbursed_at,
                amount, vendor, notes, receipt_file, receipt_name,
                recurring_template_id, created_at, updated_at
         FROM expenses
         ORDER BY expense_date DESC, id DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        let expense_type: String = r.get(1)?;
        let category: String = r.get(5)?;
        let color = color_map
            .get(&(expense_type.clone(), norm_key(&category)))
            .cloned()
            .unwrap_or_else(|| DEFAULT_CATEGORY_COLOR.to_string());

        Ok(ExpenseDto {
            id: r.get(0)?,
            expense_type,
            branch: r.get(2)?,
            expense_date: r.get(3)?,
            billing_month: r.get(4)?,
            category,
            category_color: color,
            title: r.get(6)?,
            payer: r.get(7)?,
            payment_method: r.get(8)?,
            reimbursement_status: r.get(9)?,
            reimbursed_at: r.get(10)?,
            amount: r.get(11)?,
            vendor: r.get(12)?,
            notes: r.get(13)?,
            receipt_file: r.get(14)?,
            receipt_name: r.get(15)?,
            recurring_template_id: r.get(16)?,
            created_at: r.get(17)?,
            updated_at: r.get(18)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

pub fn get_expense_options(conn: &Connection) -> AppResult<ExpenseOptionsDto> {
    let color_map = category_color_map(conn)?;

    let branches = {
        let mut stmt = conn.prepare(
            "SELECT id, name, sort_order, setup_completed, created_at
             FROM expense_branches
             ORDER BY sort_order ASC, id ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(ExpenseBranchDto {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    sort_order: r.get(2)?,
                    setup_completed: r.get::<_, i64>(3)? != 0,
                    created_at: r.get(4)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        rows
    };

    let categories = {
        let mut stmt = conn.prepare(
            "SELECT id, expense_type, name, color_hex, sort_order, updated_at
             FROM expense_categories
             ORDER BY updated_at DESC, sort_order ASC, id ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(ExpenseCategoryDto {
                    id: r.get(0)?,
                    expense_type: r.get(1)?,
                    name: r.get(2)?,
                    color_hex: r.get(3)?,
                    sort_order: r.get(4)?,
                    updated_at: r.get(5)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        rows
    };

    let payers = {
        let mut stmt = conn.prepare(
            "SELECT id, name, is_fund, updated_at
             FROM expense_payers
             ORDER BY updated_at DESC, is_fund DESC, id ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(ExpensePayerDto {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    is_fund: r.get::<_, i64>(2)? != 0,
                    updated_at: r.get(3)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        rows
    };

    let budgets = {
        let mut stmt = conn.prepare(
            "SELECT id, expense_type, branch, period_key, category, budget_amount, updated_at
             FROM expense_budgets
             ORDER BY expense_type ASC, branch ASC, period_key DESC, category ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(ExpenseBudgetDto {
                    id: r.get(0)?,
                    expense_type: r.get(1)?,
                    branch: r.get(2)?,
                    period_key: r.get(3)?,
                    category: r.get(4)?,
                    budget_amount: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        rows
    };

    let recurring_templates = {
        let mut stmt = conn.prepare(
            "SELECT id, branch, category, title, payer, payment_method, reimbursement_status,
                    amount, day_of_month, vendor, notes, is_active, updated_at
             FROM recurring_expenses
             ORDER BY is_active DESC, day_of_month ASC, id ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                let category: String = r.get(2)?;
                let category_color = color_map
                    .get(&("monthly".to_string(), norm_key(&category)))
                    .cloned()
                    .unwrap_or_else(|| DEFAULT_CATEGORY_COLOR.to_string());
                Ok(RecurringExpenseDto {
                    id: r.get(0)?,
                    branch: r.get(1)?,
                    category,
                    category_color,
                    title: r.get(3)?,
                    payer: r.get(4)?,
                    payment_method: r.get(5)?,
                    reimbursement_status: r.get(6)?,
                    amount: r.get(7)?,
                    day_of_month: r.get(8)?,
                    vendor: r.get(9)?,
                    notes: r.get(10)?,
                    is_active: r.get::<_, i64>(11)? != 0,
                    updated_at: r.get(12)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        rows
    };

    let months = {
        let mut set: HashSet<String> = HashSet::new();
        let current_ym = today_iso()[..7].to_string();
        set.insert(current_ym);

        let mut stmt = conn.prepare(
            "SELECT DISTINCT billing_month FROM expenses WHERE TRIM(billing_month) != ''",
        )?;
        for row in stmt.query_map([], |r| r.get::<_, String>(0))? {
            set.insert(row?);
        }
        let mut stmt_b = conn.prepare(
            "SELECT DISTINCT period_key FROM expense_budgets
             WHERE expense_type = 'monthly' AND period_key != 'default'",
        )?;
        for row in stmt_b.query_map([], |r| r.get::<_, String>(0))? {
            set.insert(row?);
        }

        let mut v: Vec<String> = set.into_iter().collect();
        v.sort_by(|a, b| b.cmp(a));
        v
    };

    Ok(ExpenseOptionsDto {
        branches,
        categories,
        payers,
        budgets,
        recurring_templates,
        months,
    })
}

pub fn create_expense(conn: &mut Connection, input: CreateExpenseInput) -> AppResult<i64> {
    let etype = validate_expense_type(&input.expense_type)?;
    let method = validate_payment_method(&input.payment_method)?;
    let reimb = validate_reimb_status(&input.reimbursement_status)?;
    let date_iso = validate_date_iso(&input.expense_date)?;
    let billing_month = derive_billing_month(&date_iso, input.billing_month.as_deref())?;

    let branch = input.branch.trim();
    let category = input.category.trim();
    let title = input.title.trim();
    let payer = input.payer.trim();

    if branch.is_empty() {
        return Err(AppError::Validation("Chi nhánh không được trống".to_string()));
    }
    if category.is_empty() {
        return Err(AppError::Validation("Hạng mục không được trống".to_string()));
    }
    if title.is_empty() {
        return Err(AppError::Validation("Nội dung chi không được trống".to_string()));
    }
    if payer.is_empty() {
        return Err(AppError::Validation("Người chi không được trống".to_string()));
    }
    if input.amount < 0 {
        return Err(AppError::Validation("Số tiền không hợp lệ".to_string()));
    }

    let now = now_iso();
    let reimbursed_at = if reimb == "reimbursed" {
        today_iso()
    } else {
        String::new()
    };

    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO expenses
         (expense_type, branch, expense_date, billing_month, category, title, payer,
          payment_method, reimbursement_status, reimbursed_at, amount, vendor, notes,
          receipt_file, receipt_name, recurring_template_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?17)",
        params![
            etype,
            branch,
            date_iso,
            billing_month,
            category,
            title,
            payer,
            method,
            reimb,
            reimbursed_at,
            input.amount,
            input.vendor.trim(),
            input.notes.trim(),
            input.receipt_file.trim(),
            input.receipt_name.trim(),
            input.recurring_template_id,
            now
        ],
    )?;
    let id = tx.last_insert_rowid();

    touch_or_insert_branch(&tx, branch, &now)?;
    touch_or_insert_category(&tx, etype, category, &now)?;
    touch_or_insert_payer(&tx, payer, reimb, &now)?;

    tx.commit()?;
    Ok(id)
}

pub fn update_expense(
    conn: &mut Connection,
    input: UpdateExpenseInput,
) -> AppResult<Option<String>> {
    let etype = validate_expense_type(&input.expense_type)?;
    let method = validate_payment_method(&input.payment_method)?;
    let reimb = validate_reimb_status(&input.reimbursement_status)?;
    let date_iso = validate_date_iso(&input.expense_date)?;
    let billing_month = derive_billing_month(&date_iso, input.billing_month.as_deref())?;

    let branch = input.branch.trim();
    let category = input.category.trim();
    let title = input.title.trim();
    let payer = input.payer.trim();

    if branch.is_empty() || category.is_empty() || title.is_empty() || payer.is_empty() {
        return Err(AppError::Validation(
            "Vui lòng nhập đầy đủ Chi nhánh, Hạng mục, Nội dung chi và Người chi".to_string(),
        ));
    }
    if input.amount < 0 {
        return Err(AppError::Validation("Số tiền không hợp lệ".to_string()));
    }

    let (old_status, old_reimb_at, old_receipt_file): (String, String, String) = conn
        .query_row(
            "SELECT reimbursement_status, reimbursed_at, receipt_file FROM expenses WHERE id = ?1",
            params![input.id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(|_| AppError::NotFound(format!("Không tìm thấy khoản chi #{}", input.id)))?;

    let reimbursed_at = match reimb {
        "reimbursed" => {
            if old_status == "reimbursed" && !old_reimb_at.is_empty() {
                old_reimb_at
            } else {
                today_iso()
            }
        }
        _ => String::new(),
    };

    let next_receipt = input.receipt_file.trim();
    let obsolete_receipt =
        if !old_receipt_file.is_empty() && old_receipt_file != next_receipt {
            Some(old_receipt_file)
        } else {
            None
        };

    let now = now_iso();
    let tx = conn.transaction()?;
    tx.execute(
        "UPDATE expenses
         SET expense_type = ?1,
             branch = ?2,
             expense_date = ?3,
             billing_month = ?4,
             category = ?5,
             title = ?6,
             payer = ?7,
             payment_method = ?8,
             reimbursement_status = ?9,
             reimbursed_at = ?10,
             amount = ?11,
             vendor = ?12,
             notes = ?13,
             receipt_file = ?14,
             receipt_name = ?15,
             updated_at = ?16
         WHERE id = ?17",
        params![
            etype,
            branch,
            date_iso,
            billing_month,
            category,
            title,
            payer,
            method,
            reimb,
            reimbursed_at,
            input.amount,
            input.vendor.trim(),
            input.notes.trim(),
            next_receipt,
            input.receipt_name.trim(),
            now,
            input.id
        ],
    )?;

    touch_or_insert_branch(&tx, branch, &now)?;
    touch_or_insert_category(&tx, etype, category, &now)?;
    touch_or_insert_payer(&tx, payer, reimb, &now)?;

    tx.commit()?;
    Ok(obsolete_receipt)
}

pub fn delete_expense(conn: &Connection, id: i64) -> AppResult<Option<String>> {
    let old_receipt: Option<String> = conn
        .query_row(
            "SELECT receipt_file FROM expenses WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .ok();
    let affected = conn.execute("DELETE FROM expenses WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy khoản chi #{}", id)));
    }
    Ok(old_receipt.filter(|s| !s.trim().is_empty()))
}

pub fn duplicate_expense(conn: &mut Connection, id: i64) -> AppResult<i64> {
    let src: (String, String, String, String, String, String, String, i64, String, String) = conn
        .query_row(
            "SELECT expense_type, branch, category, title, payer, payment_method,
                    reimbursement_status, amount, vendor, notes
             FROM expenses WHERE id = ?1",
            params![id],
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
                ))
            },
        )
        .map_err(|_| AppError::NotFound(format!("Không tìm thấy khoản chi #{}", id)))?;

    let today = today_iso();
    let next_reimb = if src.6 == "reimbursed" {
        "pending".to_string()
    } else {
        src.6
    };

    create_expense(
        conn,
        CreateExpenseInput {
            expense_type: src.0,
            branch: src.1,
            expense_date: today.clone(),
            billing_month: Some(today[..7].to_string()),
            category: src.2,
            title: src.3,
            payer: src.4,
            payment_method: src.5,
            reimbursement_status: next_reimb,
            amount: src.7,
            vendor: src.8,
            notes: src.9,
            receipt_file: String::new(),
            receipt_name: String::new(),
            recurring_template_id: None,
        },
    )
}

pub fn set_expense_reimbursement(
    conn: &Connection,
    id: i64,
    status: &str,
) -> AppResult<()> {
    let reimb = validate_reimb_status(status)?;
    let reimbursed_at = if reimb == "reimbursed" {
        today_iso()
    } else {
        String::new()
    };
    let now = now_iso();
    let affected = conn.execute(
        "UPDATE expenses
         SET reimbursement_status = ?1, reimbursed_at = ?2, updated_at = ?3
         WHERE id = ?4",
        params![reimb, reimbursed_at, now, id],
    )?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy khoản chi #{}", id)));
    }
    Ok(())
}

pub fn reimburse_payer_batch(
    conn: &mut Connection,
    payer: &str,
    expense_type: Option<&str>,
    branch: Option<&str>,
    billing_month: Option<&str>,
) -> AppResult<usize> {
    let target_payer = norm_key(payer);
    if target_payer.is_empty() {
        return Err(AppError::Validation("Tên người chi trống".to_string()));
    }

    let filter_type = expense_type
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "all")
        .map(validate_expense_type)
        .transpose()?;
    let filter_branch = branch
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "all");
    let filter_month = billing_month
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "all")
        .map(validate_month_ym)
        .transpose()?;

    let mut stmt = conn.prepare(
        "SELECT id, payer, expense_type, branch, billing_month
         FROM expenses
         WHERE reimbursement_status = 'pending'",
    )?;
    let candidates: Vec<(i64, String, String, String, String)> = stmt
        .query_map([], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    drop(stmt);

    let ids: Vec<i64> = candidates
        .into_iter()
        .filter(|(_, p, et, br, bm)| {
            if norm_key(p) != target_payer {
                return false;
            }
            if let Some(t) = filter_type {
                if et != t {
                    return false;
                }
            }
            if let Some(b) = filter_branch {
                if norm_key(br) != norm_key(b) {
                    return false;
                }
            }
            if let Some(ref m) = filter_month {
                if bm != m {
                    return false;
                }
            }
            true
        })
        .map(|(id, ..)| id)
        .collect();

    if ids.is_empty() {
        return Ok(0);
    }

    let today = today_iso();
    let now = now_iso();
    let tx = conn.transaction()?;
    for id in &ids {
        tx.execute(
            "UPDATE expenses
             SET reimbursement_status = 'reimbursed', reimbursed_at = ?1, updated_at = ?2
             WHERE id = ?3",
            params![today, now, id],
        )?;
    }
    tx.commit()?;
    Ok(ids.len())
}

pub fn upsert_expense_branch(
    conn: &mut Connection,
    input: UpsertBranchInput,
) -> AppResult<ExpenseBranchDto> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("Tên chi nhánh không được trống".to_string()));
    }
    let norm = norm_key(name);
    let now = now_iso();

    let id = if let Some(edit_id) = input.id {
        let old_name: String = conn
            .query_row(
                "SELECT name FROM expense_branches WHERE id = ?1",
                params![edit_id],
                |r| r.get(0),
            )
            .map_err(|_| AppError::NotFound("Không tìm thấy chi nhánh".to_string()))?;

        let dup: Option<i64> = conn
            .query_row(
                "SELECT id FROM expense_branches WHERE norm_name = ?1 AND id != ?2",
                params![norm, edit_id],
                |r| r.get(0),
            )
            .ok();
        if dup.is_some() {
            return Err(AppError::Validation(format!(
                "Chi nhánh '{}' đã tồn tại",
                name
            )));
        }

        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE expense_branches SET name = ?1, norm_name = ?2 WHERE id = ?3",
            params![name, norm, edit_id],
        )?;
        if old_name != name {
            tx.execute(
                "UPDATE expenses SET branch = ?1, updated_at = ?2 WHERE branch = ?3",
                params![name, now, old_name],
            )?;
            tx.execute(
                "UPDATE recurring_expenses SET branch = ?1, updated_at = ?2 WHERE branch = ?3",
                params![name, now, old_name],
            )?;
            tx.execute(
                "UPDATE expense_budgets SET branch = ?1, updated_at = ?2 WHERE branch = ?3",
                params![name, now, old_name],
            )?;
        }
        tx.commit()?;
        edit_id
    } else {
        let existing: Option<i64> = conn
            .query_row(
                "SELECT id FROM expense_branches WHERE norm_name = ?1",
                params![norm],
                |r| r.get(0),
            )
            .ok();
        if existing.is_some() {
            return Err(AppError::Validation(format!(
                "Chi nhánh '{}' đã tồn tại",
                name
            )));
        }
        let max_order: i64 = conn.query_row(
            "SELECT COALESCE(MAX(sort_order), 0) FROM expense_branches",
            [],
            |r| r.get(0),
        )?;
        conn.execute(
            "INSERT INTO expense_branches (name, norm_name, sort_order, created_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![name, norm, max_order + 1, now],
        )?;
        conn.last_insert_rowid()
    };

    conn.query_row(
        "SELECT id, name, sort_order, setup_completed, created_at FROM expense_branches WHERE id = ?1",
        params![id],
        |r| {
            Ok(ExpenseBranchDto {
                id: r.get(0)?,
                name: r.get(1)?,
                sort_order: r.get(2)?,
                setup_completed: r.get::<_, i64>(3)? != 0,
                created_at: r.get(4)?,
            })
        },
    )
    .map_err(Into::into)
}

pub fn set_branch_setup_completed(
    conn: &Connection,
    id: i64,
    completed: bool,
) -> AppResult<ExpenseBranchDto> {
    let val: i64 = if completed { 1 } else { 0 };
    let affected = conn.execute(
        "UPDATE expense_branches SET setup_completed = ?1 WHERE id = ?2",
        params![val, id],
    )?;
    if affected == 0 {
        return Err(AppError::NotFound("Không tìm thấy chi nhánh".to_string()));
    }
    conn.query_row(
        "SELECT id, name, sort_order, setup_completed, created_at FROM expense_branches WHERE id = ?1",
        params![id],
        |r| {
            Ok(ExpenseBranchDto {
                id: r.get(0)?,
                name: r.get(1)?,
                sort_order: r.get(2)?,
                setup_completed: r.get::<_, i64>(3)? != 0,
                created_at: r.get(4)?,
            })
        },
    )
    .map_err(Into::into)
}

pub fn delete_expense_branch(conn: &Connection, id: i64) -> AppResult<()> {
    let total_branches: i64 =
        conn.query_row("SELECT COUNT(*) FROM expense_branches", [], |r| r.get(0))?;
    if total_branches <= 1 {
        return Err(AppError::Validation(
            "Cần giữ lại ít nhất 1 chi nhánh".to_string(),
        ));
    }

    let name: String = conn
        .query_row(
            "SELECT name FROM expense_branches WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .map_err(|_| AppError::NotFound("Không tìm thấy chi nhánh".to_string()))?;

    let used_count: i64 = conn.query_row(
        "SELECT (SELECT COUNT(*) FROM expenses WHERE branch = ?1)
              + (SELECT COUNT(*) FROM recurring_expenses WHERE branch = ?1)",
        params![name],
        |r| r.get(0),
    )?;
    if used_count > 0 {
        return Err(AppError::Validation(format!(
            "Không thể xóa chi nhánh '{}' vì đang có {} khoản chi hoặc mẫu cố định sử dụng",
            name, used_count
        )));
    }

    conn.execute("DELETE FROM expense_budgets WHERE branch = ?1", params![name])?;
    conn.execute("DELETE FROM expense_branches WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn upsert_expense_category(
    conn: &mut Connection,
    input: UpsertExpenseCategoryInput,
) -> AppResult<ExpenseCategoryDto> {
    let etype = validate_expense_type(&input.expense_type)?;
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("Tên hạng mục không được trống".to_string()));
    }
    let hex = normalize_hex(&input.color_hex)?;
    let norm = norm_key(name);
    let now = now_iso();

    let id = if let Some(edit_id) = input.id {
        let (old_type, old_name): (String, String) = conn
            .query_row(
                "SELECT expense_type, name FROM expense_categories WHERE id = ?1",
                params![edit_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| AppError::NotFound("Không tìm thấy hạng mục".to_string()))?;

        let dup: Option<i64> = conn
            .query_row(
                "SELECT id FROM expense_categories
                 WHERE expense_type = ?1 AND norm_name = ?2 AND id != ?3",
                params![etype, norm, edit_id],
                |r| r.get(0),
            )
            .ok();
        if dup.is_some() {
            return Err(AppError::Validation(format!(
                "Hạng mục '{}' đã tồn tại trong nhóm này",
                name
            )));
        }

        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE expense_categories
             SET expense_type = ?1, name = ?2, norm_name = ?3, color_hex = ?4, updated_at = ?5
             WHERE id = ?6",
            params![etype, name, norm, hex, now, edit_id],
        )?;
        if old_name != name && old_type == etype {
            tx.execute(
                "UPDATE expenses SET category = ?1, updated_at = ?2
                 WHERE expense_type = ?3 AND category = ?4",
                params![name, now, etype, old_name],
            )?;
            if etype == "monthly" {
                tx.execute(
                    "UPDATE recurring_expenses SET category = ?1, updated_at = ?2
                     WHERE category = ?3",
                    params![name, now, old_name],
                )?;
            }
            tx.execute(
                "UPDATE expense_budgets SET category = ?1, updated_at = ?2
                 WHERE expense_type = ?3 AND category = ?4",
                params![name, now, etype, old_name],
            )?;
        }
        tx.commit()?;
        edit_id
    } else {
        let existing: Option<i64> = conn
            .query_row(
                "SELECT id FROM expense_categories WHERE expense_type = ?1 AND norm_name = ?2",
                params![etype, norm],
                |r| r.get(0),
            )
            .ok();
        if let Some(eid) = existing {
            conn.execute(
                "UPDATE expense_categories
                 SET name = ?1, color_hex = ?2, updated_at = ?3
                 WHERE id = ?4",
                params![name, hex, now, eid],
            )?;
            eid
        } else {
            let max_order: i64 = conn.query_row(
                "SELECT COALESCE(MAX(sort_order), 0) FROM expense_categories WHERE expense_type = ?1",
                params![etype],
                |r| r.get(0),
            )?;
            conn.execute(
                "INSERT INTO expense_categories
                 (expense_type, name, norm_name, color_hex, sort_order, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
                params![etype, name, norm, hex, max_order + 1, now],
            )?;
            conn.last_insert_rowid()
        }
    };

    conn.query_row(
        "SELECT id, expense_type, name, color_hex, sort_order, updated_at
         FROM expense_categories WHERE id = ?1",
        params![id],
        |r| {
            Ok(ExpenseCategoryDto {
                id: r.get(0)?,
                expense_type: r.get(1)?,
                name: r.get(2)?,
                color_hex: r.get(3)?,
                sort_order: r.get(4)?,
                updated_at: r.get(5)?,
            })
        },
    )
    .map_err(Into::into)
}

pub fn delete_expense_category(conn: &Connection, id: i64) -> AppResult<()> {
    let affected = conn.execute("DELETE FROM expense_categories WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::NotFound("Không tìm thấy hạng mục".to_string()));
    }
    Ok(())
}

pub fn upsert_expense_payer(
    conn: &mut Connection,
    input: UpsertExpensePayerInput,
) -> AppResult<ExpensePayerDto> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("Tên người chi không được trống".to_string()));
    }
    let norm = norm_key(name);
    let is_fund_int: i64 = if input.is_fund { 1 } else { 0 };
    let now = now_iso();

    let id = if let Some(edit_id) = input.id {
        let old_name: String = conn
            .query_row(
                "SELECT name FROM expense_payers WHERE id = ?1",
                params![edit_id],
                |r| r.get(0),
            )
            .map_err(|_| AppError::NotFound("Không tìm thấy người chi".to_string()))?;

        let dup: Option<i64> = conn
            .query_row(
                "SELECT id FROM expense_payers WHERE norm_name = ?1 AND id != ?2",
                params![norm, edit_id],
                |r| r.get(0),
            )
            .ok();
        if dup.is_some() {
            return Err(AppError::Validation(format!(
                "Người chi '{}' đã tồn tại",
                name
            )));
        }

        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE expense_payers
             SET name = ?1, norm_name = ?2, is_fund = ?3, updated_at = ?4
             WHERE id = ?5",
            params![name, norm, is_fund_int, now, edit_id],
        )?;
        if old_name != name {
            tx.execute(
                "UPDATE expenses SET payer = ?1, updated_at = ?2 WHERE payer = ?3",
                params![name, now, old_name],
            )?;
            tx.execute(
                "UPDATE recurring_expenses SET payer = ?1, updated_at = ?2 WHERE payer = ?3",
                params![name, now, old_name],
            )?;
        }
        tx.commit()?;
        edit_id
    } else {
        let existing: Option<i64> = conn
            .query_row(
                "SELECT id FROM expense_payers WHERE norm_name = ?1",
                params![norm],
                |r| r.get(0),
            )
            .ok();
        if let Some(eid) = existing {
            conn.execute(
                "UPDATE expense_payers
                 SET name = ?1, is_fund = ?2, updated_at = ?3
                 WHERE id = ?4",
                params![name, is_fund_int, now, eid],
            )?;
            eid
        } else {
            conn.execute(
                "INSERT INTO expense_payers (name, norm_name, is_fund, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?4)",
                params![name, norm, is_fund_int, now],
            )?;
            conn.last_insert_rowid()
        }
    };

    conn.query_row(
        "SELECT id, name, is_fund, updated_at FROM expense_payers WHERE id = ?1",
        params![id],
        |r| {
            Ok(ExpensePayerDto {
                id: r.get(0)?,
                name: r.get(1)?,
                is_fund: r.get::<_, i64>(2)? != 0,
                updated_at: r.get(3)?,
            })
        },
    )
    .map_err(Into::into)
}

pub fn delete_expense_payer(conn: &Connection, id: i64) -> AppResult<()> {
    let affected = conn.execute("DELETE FROM expense_payers WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::NotFound("Không tìm thấy người chi".to_string()));
    }
    Ok(())
}

pub fn upsert_expense_budget(
    conn: &Connection,
    input: UpsertExpenseBudgetInput,
) -> AppResult<ExpenseBudgetDto> {
    let etype = validate_expense_type(&input.expense_type)?;
    let branch = input.branch.trim();
    if branch.is_empty() {
        return Err(AppError::Validation("Chi nhánh không được trống".to_string()));
    }
    let period_key = match (etype, input.period_key.trim()) {
        ("setup", _) => "all".to_string(),
        ("monthly", "") | ("monthly", "default") => "default".to_string(),
        ("monthly", other) => validate_month_ym(other)?,
        _ => "all".to_string(),
    };
    if input.budget_amount < 0 {
        return Err(AppError::Validation("Ngân sách không hợp lệ".to_string()));
    }
    let category = input.category.trim();
    let now = now_iso();

    conn.execute(
        "INSERT INTO expense_budgets (expense_type, branch, period_key, category, budget_amount, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(expense_type, branch, period_key, category)
         DO UPDATE SET budget_amount = excluded.budget_amount, updated_at = excluded.updated_at",
        params![etype, branch, period_key, category, input.budget_amount, now],
    )?;

    conn.query_row(
        "SELECT id, expense_type, branch, period_key, category, budget_amount, updated_at
         FROM expense_budgets
         WHERE expense_type = ?1 AND branch = ?2 AND period_key = ?3 AND category = ?4",
        params![etype, branch, period_key, category],
        |r| {
            Ok(ExpenseBudgetDto {
                id: r.get(0)?,
                expense_type: r.get(1)?,
                branch: r.get(2)?,
                period_key: r.get(3)?,
                category: r.get(4)?,
                budget_amount: r.get(5)?,
                updated_at: r.get(6)?,
            })
        },
    )
    .map_err(Into::into)
}

pub fn delete_expense_budget(conn: &Connection, id: i64) -> AppResult<()> {
    let affected = conn.execute("DELETE FROM expense_budgets WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::NotFound("Không tìm thấy ngân sách".to_string()));
    }
    Ok(())
}

pub fn upsert_recurring_expense(
    conn: &mut Connection,
    input: UpsertRecurringExpenseInput,
) -> AppResult<RecurringExpenseDto> {
    let branch = input.branch.trim();
    let category = input.category.trim();
    let title = input.title.trim();
    let payer = input.payer.trim();
    let method = validate_payment_method(&input.payment_method)?;
    let reimb = validate_reimb_status(&input.reimbursement_status)?;

    if branch.is_empty() || category.is_empty() || title.is_empty() || payer.is_empty() {
        return Err(AppError::Validation(
            "Vui lòng điền đủ Chi nhánh, Hạng mục, Nội dung và Người chi".to_string(),
        ));
    }
    if input.amount < 0 {
        return Err(AppError::Validation("Số tiền không hợp lệ".to_string()));
    }
    let day = input.day_of_month.clamp(1, 31);
    let active_int: i64 = if input.is_active { 1 } else { 0 };
    let now = now_iso();

    let tx = conn.transaction()?;
    let id = if let Some(edit_id) = input.id {
        let affected = tx.execute(
            "UPDATE recurring_expenses
             SET branch = ?1, category = ?2, title = ?3, payer = ?4,
                 payment_method = ?5, reimbursement_status = ?6, amount = ?7,
                 day_of_month = ?8, vendor = ?9, notes = ?10, is_active = ?11,
                 updated_at = ?12
             WHERE id = ?13",
            params![
                branch,
                category,
                title,
                payer,
                method,
                reimb,
                input.amount,
                day,
                input.vendor.trim(),
                input.notes.trim(),
                active_int,
                now,
                edit_id
            ],
        )?;
        if affected == 0 {
            return Err(AppError::NotFound("Không tìm thấy mẫu chi phí cố định".to_string()));
        }
        edit_id
    } else {
        tx.execute(
            "INSERT INTO recurring_expenses
             (branch, category, title, payer, payment_method, reimbursement_status,
              amount, day_of_month, vendor, notes, is_active, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)",
            params![
                branch,
                category,
                title,
                payer,
                method,
                reimb,
                input.amount,
                day,
                input.vendor.trim(),
                input.notes.trim(),
                active_int,
                now
            ],
        )?;
        tx.last_insert_rowid()
    };

    touch_or_insert_branch(&tx, branch, &now)?;
    touch_or_insert_category(&tx, "monthly", category, &now)?;
    touch_or_insert_payer(&tx, payer, reimb, &now)?;
    tx.commit()?;

    let color_map = category_color_map(conn)?;
    conn.query_row(
        "SELECT id, branch, category, title, payer, payment_method, reimbursement_status,
                amount, day_of_month, vendor, notes, is_active, updated_at
         FROM recurring_expenses WHERE id = ?1",
        params![id],
        |r| {
            let cat: String = r.get(2)?;
            let category_color = color_map
                .get(&("monthly".to_string(), norm_key(&cat)))
                .cloned()
                .unwrap_or_else(|| DEFAULT_CATEGORY_COLOR.to_string());
            Ok(RecurringExpenseDto {
                id: r.get(0)?,
                branch: r.get(1)?,
                category: cat,
                category_color,
                title: r.get(3)?,
                payer: r.get(4)?,
                payment_method: r.get(5)?,
                reimbursement_status: r.get(6)?,
                amount: r.get(7)?,
                day_of_month: r.get(8)?,
                vendor: r.get(9)?,
                notes: r.get(10)?,
                is_active: r.get::<_, i64>(11)? != 0,
                updated_at: r.get(12)?,
            })
        },
    )
    .map_err(Into::into)
}

pub fn delete_recurring_expense(conn: &Connection, id: i64) -> AppResult<()> {
    let affected = conn.execute("DELETE FROM recurring_expenses WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::NotFound("Không tìm thấy mẫu chi phí cố định".to_string()));
    }
    Ok(())
}

pub fn generate_recurring_expenses(
    conn: &mut Connection,
    billing_month: &str,
    branch_filter: Option<&str>,
) -> AppResult<GenerateRecurringResultDto> {
    let ym = validate_month_ym(billing_month)?;
    let filter_b = branch_filter
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "all");

    let templates: Vec<(i64, String, String, String, String, String, String, i64, i64, String, String)> = {
        let mut stmt = conn.prepare(
            "SELECT id, branch, category, title, payer, payment_method, reimbursement_status,
                    amount, day_of_month, vendor, notes
             FROM recurring_expenses
             WHERE is_active = 1
             ORDER BY day_of_month ASC, id ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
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
            })?
            .collect::<Result<Vec<_>, _>>()?;
        rows
    };

    let existing_ids: HashSet<i64> = {
        let mut stmt = conn.prepare(
            "SELECT DISTINCT recurring_template_id
             FROM expenses
             WHERE billing_month = ?1 AND recurring_template_id IS NOT NULL",
        )?;
        let rows = stmt
            .query_map(params![ym], |r| r.get::<_, i64>(0))?
            .collect::<Result<HashSet<_>, _>>()?;
        rows
    };

    let now = now_iso();
    let tx = conn.transaction()?;
    let mut created_ids = Vec::new();
    let mut skipped_count = 0usize;

    for tpl in templates {
        let (tpl_id, branch, category, title, payer, method, reimb, amount, day, vendor, notes) =
            tpl;
        if let Some(fb) = filter_b {
            if norm_key(&branch) != norm_key(fb) {
                continue;
            }
        }
        if existing_ids.contains(&tpl_id) {
            skipped_count += 1;
            continue;
        }

        let expense_date = clamp_date_for_month(&ym, day)?;
        let effective_reimb = if reimb == "reimbursed" {
            "pending"
        } else {
            reimb.as_str()
        };

        tx.execute(
            "INSERT INTO expenses
             (expense_type, branch, expense_date, billing_month, category, title, payer,
              payment_method, reimbursement_status, reimbursed_at, amount, vendor, notes,
              receipt_file, receipt_name, recurring_template_id, created_at, updated_at)
             VALUES ('monthly', ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, '', ?9, ?10, ?11, '', '', ?12, ?13, ?13)",
            params![
                branch,
                expense_date,
                ym,
                category,
                title,
                payer,
                method,
                effective_reimb,
                amount,
                vendor,
                notes,
                tpl_id,
                now
            ],
        )?;
        created_ids.push(tx.last_insert_rowid());
    }

    tx.commit()?;
    Ok(GenerateRecurringResultDto {
        created_count: created_ids.len(),
        skipped_count,
        created_ids,
    })
}
