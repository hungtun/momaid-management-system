use crate::db::AppResult;
use crate::factory_orders::models::{CatalogSummaryDto, OrderLotDto, ReceivingEntryDto};
use rust_xlsxwriter::{Color, Format, FormatAlign, Workbook};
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

fn payment_label(p: &str) -> &'static str {
    match p {
        "paid" => "Đã thanh toán",
        "partial" => "Thanh toán 1 phần",
        "deposited" => "Đã cọc",
        _ => "Chưa thanh toán",
    }
}

fn status_label(lot: &OrderLotDto) -> &'static str {
    if lot.is_done {
        "Đã chốt (DONE)"
    } else if lot.total_remaining == 0 && !lot.has_size_imbalance {
        "Đủ hàng"
    } else if lot.total_remaining > 0 {
        "Còn thiếu"
    } else {
        "Dư / Lệch size"
    }
}

pub fn export_orders_csv(path: &Path, lots: &[OrderLotDto]) -> AppResult<()> {
    let mut buf: Vec<u8> = vec![0xEF, 0xBB, 0xBF]; // UTF-8 BOM for Excel macOS/Windows
    {
        let mut wtr = csv::Writer::from_writer(&mut buf);
        wtr.write_record([
            "Ngày đặt",
            "Ngày hẹn trả",
            "Mã đặt",
            "Mẫu",
            "Màu",
            "Size",
            "Số lượng đặt",
            "Số lượng đã nhập",
            "Còn thiếu",
            "Trạng thái",
            "Thanh toán",
            "Đơn giá",
            "Tiền hàng",
            "VAT",
            "Tổng tiền (VAT)",
            "Đã thanh toán",
            "Còn nợ",
            "Ghi chú",
        ])?;

        for lot in lots {
            let date_vn = format_date_vn(&lot.order_date);
            let due_vn = if lot.due_date.is_empty() {
                String::new()
            } else {
                format_date_vn(&lot.due_date)
            };
            let st = status_label(lot);
            let pay = payment_label(&lot.payment_status);
            let unit_price_s = lot.unit_price.to_string();
            let subtotal_amount_s = lot.subtotal_amount.to_string();
            let vat_amount_s = lot.vat_amount.to_string();
            let total_amount_s = lot.total_amount.to_string();
            let paid_amount_s = lot.paid_amount.to_string();
            let remaining_amount_s = lot.remaining_amount.to_string();
            for (idx, sz) in lot.sizes.iter().enumerate() {
                wtr.write_record([
                    if idx == 0 { date_vn.as_str() } else { "" },
                    if idx == 0 { due_vn.as_str() } else { "" },
                    lot.order_code.as_str(),
                    lot.model_code.as_str(),
                    lot.color.as_str(),
                    sz.size.as_str(),
                    &sz.qty_ordered.to_string(),
                    &sz.qty_received.to_string(),
                    &sz.qty_remaining.to_string(),
                    if idx == 0 { st } else { "" },
                    if idx == 0 { pay } else { "" },
                    if idx == 0 { unit_price_s.as_str() } else { "" },
                    if idx == 0 { subtotal_amount_s.as_str() } else { "" },
                    if idx == 0 { vat_amount_s.as_str() } else { "" },
                    if idx == 0 { total_amount_s.as_str() } else { "" },
                    if idx == 0 { paid_amount_s.as_str() } else { "" },
                    if idx == 0 { remaining_amount_s.as_str() } else { "" },
                    if idx == 0 { lot.notes.as_str() } else { "" },
                ])?;
            }
        }
        wtr.flush()?;
    }

    let mut file = File::create(path)?;
    file.write_all(&buf)?;
    Ok(())
}

pub fn export_receiving_csv(path: &Path, entries: &[ReceivingEntryDto]) -> AppResult<()> {
    let mut buf: Vec<u8> = vec![0xEF, 0xBB, 0xBF];
    {
        let mut wtr = csv::Writer::from_writer(&mut buf);
        wtr.write_record(["Mẫu", "Màu", "Size", "Mã đặt", "Số lượng", "Ngày nhập", "Ghi chú"])?;

        for e in entries {
            wtr.write_record([
                e.model_code.as_str(),
                e.color.as_str(),
                e.size.as_str(),
                e.order_code.as_str(),
                &e.qty_received.to_string(),
                &format_date_vn(&e.received_date),
                e.notes.as_str(),
            ])?;
        }
        wtr.flush()?;
    }

    let mut file = File::create(path)?;
    file.write_all(&buf)?;
    Ok(())
}

pub fn export_workbook_xlsx(
    path: &Path,
    lots: &[OrderLotDto],
    entries: &[ReceivingEntryDto],
    catalog: &[CatalogSummaryDto],
) -> AppResult<()> {
    let mut workbook = Workbook::new();

    let header_fmt = Format::new()
        .set_bold()
        .set_font_color(Color::RGB(0xFBF4EA))
        .set_background_color(Color::RGB(0x5C6234))
        .set_align(FormatAlign::Center)
        .set_align(FormatAlign::VerticalCenter);

    let num_fmt = Format::new().set_num_format("#,##0");
    let short_fmt = Format::new()
        .set_num_format("#,##0")
        .set_bold()
        .set_font_color(Color::RGB(0xC62828));
    let over_fmt = Format::new()
        .set_num_format("#,##0")
        .set_bold()
        .set_font_color(Color::RGB(0xB45309));
    let ok_fmt = Format::new()
        .set_num_format("#,##0")
        .set_font_color(Color::RGB(0x1B5E20));
    let vnd_fmt = Format::new().set_num_format("#,##0\" ₫\"");
    let debt_fmt = Format::new()
        .set_num_format("#,##0\" ₫\"")
        .set_bold()
        .set_font_color(Color::RGB(0xC62828));
    let paid_ok_fmt = Format::new()
        .set_num_format("#,##0\" ₫\"")
        .set_font_color(Color::RGB(0x1B5E20));

    // Sheet 1: ĐẶT HÀNG
    {
        let ws = workbook.add_worksheet();
        ws.set_name("ĐẶT HÀNG")?;
        ws.set_freeze_panes(1, 0)?;

        let headers = [
            "Ngày đặt",
            "Ngày hẹn trả",
            "Mã đặt",
            "Mẫu",
            "Màu",
            "Size",
            "SL Đặt",
            "SL Đã nhập",
            "Còn thiếu",
            "Trạng thái",
            "Thanh toán",
            "Đơn giá",
            "Tiền hàng (chưa VAT)",
            "VAT (8%)",
            "Tổng tiền (gồm VAT)",
            "Đã thanh toán",
            "Còn nợ",
            "Ghi chú",
        ];
        ws.set_row_height(0, 24)?;
        for (c, h) in headers.iter().enumerate() {
            ws.write_string_with_format(0, c as u16, *h, &header_fmt)?;
        }

        let mut row: u32 = 1;
        for lot in lots {
            let date_vn = format_date_vn(&lot.order_date);
            let due_vn = if lot.due_date.is_empty() {
                String::new()
            } else {
                format_date_vn(&lot.due_date)
            };
            let st = status_label(lot);
            let pay = payment_label(&lot.payment_status);
            for (idx, sz) in lot.sizes.iter().enumerate() {
                ws.write_string(row, 0, if idx == 0 { &date_vn } else { "" })?;
                ws.write_string(row, 1, if idx == 0 { &due_vn } else { "" })?;
                ws.write_string(row, 2, &lot.order_code)?;
                ws.write_string(row, 3, &lot.model_code)?;
                ws.write_string(row, 4, &lot.color)?;
                ws.write_string(row, 5, &sz.size)?;
                ws.write_number_with_format(row, 6, sz.qty_ordered as f64, &num_fmt)?;
                ws.write_number_with_format(row, 7, sz.qty_received as f64, &num_fmt)?;
                let rem_fmt = if sz.qty_remaining > 0 {
                    &short_fmt
                } else if sz.qty_remaining < 0 {
                    &over_fmt
                } else {
                    &ok_fmt
                };
                ws.write_number_with_format(row, 8, sz.qty_remaining as f64, rem_fmt)?;
                ws.write_string(row, 9, if idx == 0 { st } else { "" })?;
                ws.write_string(row, 10, if idx == 0 { pay } else { "" })?;
                if idx == 0 {
                    ws.write_number_with_format(row, 11, lot.unit_price as f64, &vnd_fmt)?;
                    ws.write_number_with_format(row, 12, lot.subtotal_amount as f64, &vnd_fmt)?;
                    ws.write_number_with_format(row, 13, lot.vat_amount as f64, &vnd_fmt)?;
                    ws.write_number_with_format(row, 14, lot.total_amount as f64, &vnd_fmt)?;
                    ws.write_number_with_format(row, 15, lot.paid_amount as f64, &vnd_fmt)?;
                    let rem_money_fmt = if lot.remaining_amount > 0 {
                        &debt_fmt
                    } else {
                        &paid_ok_fmt
                    };
                    ws.write_number_with_format(row, 16, lot.remaining_amount as f64, rem_money_fmt)?;
                } else {
                    ws.write_string(row, 11, "")?;
                    ws.write_string(row, 12, "")?;
                    ws.write_string(row, 13, "")?;
                    ws.write_string(row, 14, "")?;
                    ws.write_string(row, 15, "")?;
                    ws.write_string(row, 16, "")?;
                }
                ws.write_string(row, 17, if idx == 0 { &lot.notes } else { "" })?;
                row += 1;
            }
        }
        if row > 1 {
            ws.autofilter(0, 0, row - 1, 17)?;
        }
        ws.autofit();
    }

    // Sheet 2: NHẬP HÀNG
    {
        let ws = workbook.add_worksheet();
        ws.set_name("NHẬP HÀNG")?;
        ws.set_freeze_panes(1, 0)?;

        let headers = ["Mẫu", "Màu", "Size", "Mã đặt", "Số lượng", "Ngày nhập", "Ghi chú"];
        ws.set_row_height(0, 24)?;
        for (c, h) in headers.iter().enumerate() {
            ws.write_string_with_format(0, c as u16, *h, &header_fmt)?;
        }

        for (i, e) in entries.iter().enumerate() {
            let row = (i + 1) as u32;
            ws.write_string(row, 0, &e.model_code)?;
            ws.write_string(row, 1, &e.color)?;
            ws.write_string(row, 2, &e.size)?;
            ws.write_string(row, 3, &e.order_code)?;
            ws.write_number_with_format(row, 4, e.qty_received as f64, &num_fmt)?;
            ws.write_string(row, 5, &format_date_vn(&e.received_date))?;
            ws.write_string(row, 6, &e.notes)?;
        }
        if !entries.is_empty() {
            ws.autofilter(0, 0, entries.len() as u32, 6)?;
        }
        ws.autofit();
    }

    // Sheet 3: TỔNG HỢP THEO MẪU
    {
        let ws = workbook.add_worksheet();
        ws.set_name("TỔNG HỢP THEO MẪU")?;
        ws.set_freeze_panes(1, 0)?;

        let headers = [
            "Mẫu",
            "Màu",
            "Số lô",
            "Tổng đặt",
            "Tổng đã nhập",
            "Còn thiếu",
            "Tổng tiền",
            "Đã thanh toán",
            "Còn nợ",
            "Đặt gần nhất",
        ];
        ws.set_row_height(0, 24)?;
        for (c, h) in headers.iter().enumerate() {
            ws.write_string_with_format(0, c as u16, *h, &header_fmt)?;
        }

        for (i, item) in catalog.iter().enumerate() {
            let row = (i + 1) as u32;
            ws.write_string(row, 0, &item.model_code)?;
            ws.write_string(row, 1, &item.color)?;
            ws.write_number_with_format(row, 2, item.lot_count as f64, &num_fmt)?;
            ws.write_number_with_format(row, 3, item.total_ordered as f64, &num_fmt)?;
            ws.write_number_with_format(row, 4, item.total_received as f64, &num_fmt)?;
            let rem_fmt = if item.total_remaining > 0 {
                &short_fmt
            } else {
                &ok_fmt
            };
            ws.write_number_with_format(row, 5, item.total_remaining as f64, rem_fmt)?;
            ws.write_number_with_format(row, 6, item.total_amount as f64, &vnd_fmt)?;
            ws.write_number_with_format(row, 7, item.paid_amount as f64, &vnd_fmt)?;
            let rem_money_fmt = if item.remaining_amount > 0 {
                &debt_fmt
            } else {
                &paid_ok_fmt
            };
            ws.write_number_with_format(row, 8, item.remaining_amount as f64, rem_money_fmt)?;
            ws.write_string(row, 9, &format_date_vn(&item.last_order_date))?;
        }
        ws.autofit();
    }

    workbook.save(path)?;
    Ok(())
}
