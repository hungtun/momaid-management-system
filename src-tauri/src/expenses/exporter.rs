use crate::db::AppResult;
use crate::expenses::models::ExpenseDto;
use rust_xlsxwriter::{Color, Format, FormatAlign, Workbook};
use std::collections::BTreeMap;
use std::fs::File;
use std::io::Write;
use std::path::Path;

fn format_date_vn(iso: &str) -> String {
    let parts: Vec<&str> = iso.split('-').collect();
    if parts.len() == 3 {
        format!("{}/{}/{}", parts[2], parts[1], parts[0])
    } else {
        iso.to_string()
    }
}

fn format_month_vn(ym: &str) -> String {
    let parts: Vec<&str> = ym.split('-').collect();
    if parts.len() == 2 {
        format!("T{}/{}", parts[1], parts[0])
    } else {
        ym.to_string()
    }
}

fn expense_type_label(t: &str) -> &'static str {
    match t {
        "setup" => "Mở chi nhánh",
        "monthly" => "Hàng tháng",
        _ => "Khác",
    }
}

fn method_label(m: &str) -> &'static str {
    match m {
        "bank" => "Chuyển khoản",
        "cash" => "Tiền mặt",
        "card" => "Thẻ",
        _ => "Chuyển khoản",
    }
}

fn reimbursement_label(s: &str) -> &'static str {
    match s {
        "fund" => "Quỹ shop",
        "pending" => "Chờ hoàn ứng",
        "reimbursed" => "Đã hoàn ứng",
        _ => "Quỹ shop",
    }
}

pub fn export_expenses_csv(path: &Path, expenses: &[ExpenseDto]) -> AppResult<()> {
    let mut buf: Vec<u8> = vec![0xEF, 0xBB, 0xBF];
    {
        let mut wtr = csv::Writer::from_writer(&mut buf);
        wtr.write_record([
            "Ngày chi",
            "Kỳ tháng",
            "Phân loại",
            "Chi nhánh",
            "Hạng mục",
            "Nội dung chi",
            "Người chi",
            "Trạng thái hoàn ứng",
            "Ngày hoàn ứng",
            "Hình thức",
            "Số tiền (₫)",
            "Nhà cung cấp / Thợ",
            "Diễn giải",
            "Tệp hóa đơn",
        ])?;

        for exp in expenses {
            wtr.write_record([
                format_date_vn(&exp.expense_date),
                if exp.expense_type == "monthly" {
                    format_month_vn(&exp.billing_month)
                } else {
                    "Một lần".to_string()
                },
                expense_type_label(&exp.expense_type).to_string(),
                exp.branch.clone(),
                exp.category.clone(),
                exp.title.clone(),
                exp.payer.clone(),
                reimbursement_label(&exp.reimbursement_status).to_string(),
                if exp.reimbursed_at.is_empty() {
                    String::new()
                } else {
                    format_date_vn(&exp.reimbursed_at)
                },
                method_label(&exp.payment_method).to_string(),
                exp.amount.to_string(),
                exp.vendor.clone(),
                exp.notes.clone(),
                exp.receipt_name.clone(),
            ])?;
        }
        wtr.flush()?;
    }

    let mut file = File::create(path)?;
    file.write_all(&buf)?;
    Ok(())
}

pub fn export_expenses_xlsx(
    path: &Path,
    expenses: &[ExpenseDto],
    scope_label: Option<&str>,
) -> AppResult<()> {
    let mut workbook = Workbook::new();

    let header_fmt = Format::new()
        .set_bold()
        .set_font_color(Color::RGB(0xFBF4EA))
        .set_background_color(Color::RGB(0x5C6234))
        .set_align(FormatAlign::Center)
        .set_align(FormatAlign::VerticalCenter);

    let title_fmt = Format::new()
        .set_bold()
        .set_font_size(12)
        .set_font_color(Color::RGB(0x222517));

    let vnd_fmt = Format::new().set_num_format("#,##0\" ₫\"");
    let vnd_bold_fmt = Format::new().set_bold().set_num_format("#,##0\" ₫\"");
    let num_fmt = Format::new().set_num_format("#,##0");
    let pct_fmt = Format::new().set_num_format("0.0%");
    let total_label_fmt = Format::new()
        .set_bold()
        .set_background_color(Color::RGB(0xF5EFE6));
    let pending_fmt = Format::new()
        .set_bold()
        .set_num_format("#,##0\" ₫\"")
        .set_font_color(Color::RGB(0x9B6012));
    let ok_fmt = Format::new()
        .set_num_format("#,##0\" ₫\"")
        .set_font_color(Color::RGB(0x2D6A3E));

    // Sheet 1: CHI TIẾT CHI PHÍ
    {
        let ws = workbook.add_worksheet();
        ws.set_name("CHI TIẾT CHI PHÍ")?;

        let subtitle = scope_label
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("Toàn bộ khoản chi Momaid");
        ws.write_string_with_format(0, 0, &format!("BÁO CÁO CHI PHÍ — {}", subtitle), &title_fmt)?;
        ws.set_freeze_panes(2, 0)?;

        let headers = [
            "Ngày chi",
            "Kỳ tháng",
            "Phân loại",
            "Chi nhánh",
            "Hạng mục",
            "Nội dung chi",
            "Người chi",
            "Hoàn ứng",
            "Ngày hoàn ứng",
            "Hình thức",
            "Số tiền (₫)",
            "Nhà cung cấp / Thợ",
            "Diễn giải",
            "Hóa đơn đính kèm",
        ];
        ws.set_row_height(1, 24)?;
        for (c, h) in headers.iter().enumerate() {
            ws.write_string_with_format(1, c as u16, *h, &header_fmt)?;
        }

        let mut row: u32 = 2;
        let mut grand_total: i64 = 0;
        for exp in expenses {
            grand_total += exp.amount;
            ws.write_string(row, 0, &format_date_vn(&exp.expense_date))?;
            ws.write_string(
                row,
                1,
                &if exp.expense_type == "monthly" {
                    format_month_vn(&exp.billing_month)
                } else {
                    "Một lần".to_string()
                },
            )?;
            ws.write_string(row, 2, expense_type_label(&exp.expense_type))?;
            ws.write_string(row, 3, &exp.branch)?;
            ws.write_string(row, 4, &exp.category)?;
            ws.write_string(row, 5, &exp.title)?;
            ws.write_string(row, 6, &exp.payer)?;
            ws.write_string(row, 7, reimbursement_label(&exp.reimbursement_status))?;
            ws.write_string(
                row,
                8,
                &if exp.reimbursed_at.is_empty() {
                    String::new()
                } else {
                    format_date_vn(&exp.reimbursed_at)
                },
            )?;
            ws.write_string(row, 9, method_label(&exp.payment_method))?;
            ws.write_number_with_format(row, 10, exp.amount as f64, &vnd_fmt)?;
            ws.write_string(row, 11, &exp.vendor)?;
            ws.write_string(row, 12, &exp.notes)?;
            ws.write_string(row, 13, &exp.receipt_name)?;
            row += 1;
        }

        ws.write_string_with_format(row, 0, "TỔNG CỘNG", &total_label_fmt)?;
        ws.write_number_with_format(row, 10, grand_total as f64, &vnd_bold_fmt)?;

        let widths = [12, 11, 15, 14, 22, 30, 16, 16, 14, 14, 18, 20, 34, 22];
        for (c, w) in widths.iter().enumerate() {
            ws.set_column_width(c as u16, *w as f64)?;
        }
    }

    // Sheet 2: THEO HẠNG MỤC
    {
        let ws = workbook.add_worksheet();
        ws.set_name("THEO HẠNG MỤC")?;
        ws.set_freeze_panes(1, 0)?;

        let headers = ["Phân loại", "Hạng mục", "Số khoản chi", "Tổng tiền (₫)", "Tỷ trọng"];
        ws.set_row_height(0, 24)?;
        for (c, h) in headers.iter().enumerate() {
            ws.write_string_with_format(0, c as u16, *h, &header_fmt)?;
        }

        let mut grouped: BTreeMap<(String, String), (i64, i64)> = BTreeMap::new();
        let mut grand_total: i64 = 0;
        for exp in expenses {
            grand_total += exp.amount;
            let entry = grouped
                .entry((exp.expense_type.clone(), exp.category.clone()))
                .or_insert((0, 0));
            entry.0 += 1;
            entry.1 += exp.amount;
        }

        let mut items: Vec<((String, String), (i64, i64))> = grouped.into_iter().collect();
        items.sort_by(|a, b| b.1 .1.cmp(&a.1 .1));

        let mut row: u32 = 1;
        for ((etype, cat), (count, total)) in items {
            ws.write_string(row, 0, expense_type_label(&etype))?;
            ws.write_string(row, 1, &cat)?;
            ws.write_number_with_format(row, 2, count as f64, &num_fmt)?;
            ws.write_number_with_format(row, 3, total as f64, &vnd_fmt)?;
            let share = if grand_total > 0 {
                total as f64 / grand_total as f64
            } else {
                0.0
            };
            ws.write_number_with_format(row, 4, share, &pct_fmt)?;
            row += 1;
        }

        ws.write_string_with_format(row, 0, "TỔNG CỘNG", &total_label_fmt)?;
        ws.write_number_with_format(row, 2, expenses.len() as f64, &num_fmt)?;
        ws.write_number_with_format(row, 3, grand_total as f64, &vnd_bold_fmt)?;
        ws.write_number_with_format(row, 4, if grand_total > 0 { 1.0 } else { 0.0 }, &pct_fmt)?;

        for (c, w) in [16, 26, 14, 18, 12].iter().enumerate() {
            ws.set_column_width(c as u16, *w as f64)?;
        }
    }

    // Sheet 3: NGƯỜI CHI & HOÀN ỨNG
    {
        let ws = workbook.add_worksheet();
        ws.set_name("NGƯỜI CHI & HOÀN ỨNG")?;
        ws.set_freeze_panes(1, 0)?;

        let headers = [
            "Người chi",
            "Số khoản chi",
            "Tổng đã chi (₫)",
            "Quỹ shop (₫)",
            "Chờ hoàn ứng (₫)",
            "Đã hoàn ứng (₫)",
        ];
        ws.set_row_height(0, 24)?;
        for (c, h) in headers.iter().enumerate() {
            ws.write_string_with_format(0, c as u16, *h, &header_fmt)?;
        }

        // (count, total, fund, pending, reimbursed)
        let mut by_payer: BTreeMap<String, (i64, i64, i64, i64, i64)> = BTreeMap::new();
        for exp in expenses {
            let e = by_payer.entry(exp.payer.clone()).or_insert((0, 0, 0, 0, 0));
            e.0 += 1;
            e.1 += exp.amount;
            match exp.reimbursement_status.as_str() {
                "pending" => e.3 += exp.amount,
                "reimbursed" => e.4 += exp.amount,
                _ => e.2 += exp.amount,
            }
        }

        let mut rows: Vec<(String, (i64, i64, i64, i64, i64))> = by_payer.into_iter().collect();
        rows.sort_by(|a, b| b.1 .3.cmp(&a.1 .3).then_with(|| b.1 .1.cmp(&a.1 .1)));

        let mut r: u32 = 1;
        let (mut sum_total, mut sum_fund, mut sum_pending, mut sum_reimb) = (0, 0, 0, 0);
        for (payer, (cnt, total, fund, pending, reimb)) in rows {
            sum_total += total;
            sum_fund += fund;
            sum_pending += pending;
            sum_reimb += reimb;
            ws.write_string(r, 0, &payer)?;
            ws.write_number_with_format(r, 1, cnt as f64, &num_fmt)?;
            ws.write_number_with_format(r, 2, total as f64, &vnd_bold_fmt)?;
            ws.write_number_with_format(r, 3, fund as f64, &vnd_fmt)?;
            ws.write_number_with_format(r, 4, pending as f64, &pending_fmt)?;
            ws.write_number_with_format(r, 5, reimb as f64, &ok_fmt)?;
            r += 1;
        }

        ws.write_string_with_format(r, 0, "TỔNG CỘNG", &total_label_fmt)?;
        ws.write_number_with_format(r, 1, expenses.len() as f64, &num_fmt)?;
        ws.write_number_with_format(r, 2, sum_total as f64, &vnd_bold_fmt)?;
        ws.write_number_with_format(r, 3, sum_fund as f64, &vnd_fmt)?;
        ws.write_number_with_format(r, 4, sum_pending as f64, &pending_fmt)?;
        ws.write_number_with_format(r, 5, sum_reimb as f64, &ok_fmt)?;

        for (c, w) in [22, 14, 18, 18, 18, 18].iter().enumerate() {
            ws.set_column_width(c as u16, *w as f64)?;
        }
    }

    workbook.save(path)?;
    Ok(())
}
