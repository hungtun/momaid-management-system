use crate::db::{AppError, AppResult};
use crate::expenses::models::ReceiptInfoDto;
use rusqlite::{params, Connection};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

pub const MAX_RECEIPT_BYTES: u64 = 20 * 1024 * 1024;
const MAX_INLINE_PREVIEW_BYTES: u64 = 8 * 1024 * 1024;

static RECEIPT_SEQ: AtomicU64 = AtomicU64::new(1);

const BASE64_TABLE: &[u8; 64] =
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Pure-Rust RFC 4648 Base64 encoder (keeps builds strictly offline with zero extra crates).
pub fn base64_encode(input: &[u8]) -> String {
    if input.is_empty() {
        return String::new();
    }
    let out_len = input.len().div_ceil(3) * 4;
    let mut out = String::with_capacity(out_len);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(BASE64_TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(BASE64_TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(BASE64_TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(BASE64_TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

pub fn validate_safe_filename(name: &str) -> AppResult<&str> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Tên tệp hóa đơn trống".to_string()));
    }
    if trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || trimmed.contains('\0')
    {
        return Err(AppError::Validation(
            "Tên tệp hóa đơn không hợp lệ".to_string(),
        ));
    }
    Ok(trimmed)
}

pub fn mime_for_ext(ext: &str) -> Option<(&'static str, bool)> {
    match ext.trim().to_ascii_lowercase().as_str() {
        "png" => Some(("image/png", true)),
        "jpg" | "jpeg" => Some(("image/jpeg", true)),
        "webp" => Some(("image/webp", true)),
        "gif" => Some(("image/gif", true)),
        "heic" | "heif" => Some(("image/heic", false)),
        "pdf" => Some(("application/pdf", false)),
        _ => None,
    }
}

pub fn resolve_receipt_path(receipts_dir: &Path, file_name: &str) -> AppResult<PathBuf> {
    let safe = validate_safe_filename(file_name)?;
    Ok(receipts_dir.join(safe))
}

pub fn copy_receipt_into_dir(source_path: &Path, receipts_dir: &Path) -> AppResult<ReceiptInfoDto> {
    if !source_path.is_file() {
        return Err(AppError::NotFound(format!(
            "Không tìm thấy tệp hóa đơn: {}",
            source_path.display()
        )));
    }

    let ext = source_path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let (mime_type, previewable) = mime_for_ext(&ext).ok_or_else(|| {
        AppError::Validation(
            "Chỉ hỗ trợ ảnh (PNG, JPG, WEBP, GIF, HEIC) hoặc tệp PDF".to_string(),
        )
    })?;

    let meta = fs::metadata(source_path)?;
    if meta.len() > MAX_RECEIPT_BYTES {
        return Err(AppError::Validation(
            "Tệp hóa đơn vượt quá giới hạn 20 MB".to_string(),
        ));
    }

    fs::create_dir_all(receipts_dir)?;
    let epoch_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let seq = RECEIPT_SEQ.fetch_add(1, Ordering::Relaxed);
    let dest_name = format!("rcpt_{}_{}.{}", epoch_ms, seq, ext);
    let dest_path = receipts_dir.join(&dest_name);
    fs::copy(source_path, &dest_path)?;

    let original_name = source_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&dest_name)
        .to_string();

    let preview_data_url = if previewable && meta.len() <= MAX_INLINE_PREVIEW_BYTES {
        let bytes = fs::read(&dest_path)?;
        Some(format!("data:{};base64,{}", mime_type, base64_encode(&bytes)))
    } else {
        None
    };

    Ok(ReceiptInfoDto {
        file_name: dest_name,
        original_name,
        full_path: dest_path.to_string_lossy().to_string(),
        exists: true,
        size_bytes: meta.len(),
        mime_type: mime_type.to_string(),
        preview_data_url,
    })
}

pub fn read_receipt_from_dir(
    file_name: &str,
    original_name: &str,
    receipts_dir: &Path,
) -> AppResult<ReceiptInfoDto> {
    let dest_path = resolve_receipt_path(receipts_dir, file_name)?;
    let ext = dest_path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("");
    let (mime_type, previewable) =
        mime_for_ext(ext).unwrap_or(("application/octet-stream", false));

    if !dest_path.is_file() {
        return Ok(ReceiptInfoDto {
            file_name: file_name.to_string(),
            original_name: original_name.to_string(),
            full_path: dest_path.to_string_lossy().to_string(),
            exists: false,
            size_bytes: 0,
            mime_type: mime_type.to_string(),
            preview_data_url: None,
        });
    }

    let meta = fs::metadata(&dest_path)?;
    let preview_data_url = if previewable && meta.len() <= MAX_INLINE_PREVIEW_BYTES {
        let bytes = fs::read(&dest_path)?;
        Some(format!("data:{};base64,{}", mime_type, base64_encode(&bytes)))
    } else {
        None
    };

    Ok(ReceiptInfoDto {
        file_name: file_name.to_string(),
        original_name: if original_name.trim().is_empty() {
            file_name.to_string()
        } else {
            original_name.to_string()
        },
        full_path: dest_path.to_string_lossy().to_string(),
        exists: true,
        size_bytes: meta.len(),
        mime_type: mime_type.to_string(),
        preview_data_url,
    })
}

pub fn remove_receipt_if_unused(
    conn: &Connection,
    receipts_dir: &Path,
    file_name: &str,
) -> AppResult<()> {
    let trimmed = file_name.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    let path = resolve_receipt_path(receipts_dir, trimmed)?;
    let count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM expenses WHERE receipt_file = ?1",
        params![trimmed],
        |r| r.get(0),
    )?;
    if count == 0 && path.is_file() {
        let _ = fs::remove_file(path);
    }
    Ok(())
}
