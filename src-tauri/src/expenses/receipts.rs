use crate::db::{AppError, AppResult};
use crate::expenses::models::{LocalUploadFileDto, ReceiptInfoDto};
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

/// Pure-Rust RFC 4648 Base64 decoder (ignores ASCII whitespace).
pub fn base64_decode(input: &str) -> AppResult<Vec<u8>> {
    let cleaned: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if cleaned.is_empty() {
        return Ok(Vec::new());
    }
    if cleaned.len() % 4 != 0 {
        return Err(AppError::Validation("Dữ liệu base64 không hợp lệ".to_string()));
    }
    fn decode_val(b: u8) -> Option<u8> {
        match b {
            b'A'..=b'Z' => Some(b - b'A'),
            b'a'..=b'z' => Some(b - b'a' + 26),
            b'0'..=b'9' => Some(b - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let mut out = Vec::with_capacity((cleaned.len() / 4) * 3);
    for chunk in cleaned.chunks(4) {
        let a = decode_val(chunk[0])
            .ok_or_else(|| AppError::Validation("Ký tự base64 không hợp lệ".to_string()))?;
        let b = decode_val(chunk[1])
            .ok_or_else(|| AppError::Validation("Ký tự base64 không hợp lệ".to_string()))?;
        out.push((a << 2) | (b >> 4));
        if chunk[2] != b'=' {
            let c = decode_val(chunk[2])
                .ok_or_else(|| AppError::Validation("Ký tự base64 không hợp lệ".to_string()))?;
            out.push((b << 4) | (c >> 2));
            if chunk[3] != b'=' {
                let d = decode_val(chunk[3]).ok_or_else(|| {
                    AppError::Validation("Ký tự base64 không hợp lệ".to_string())
                })?;
                out.push((c << 6) | d);
            }
        }
    }
    Ok(out)
}

pub fn read_file_for_upload(source_path: &Path) -> AppResult<LocalUploadFileDto> {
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
    let (mime_type, _) = mime_for_ext(&ext).ok_or_else(|| {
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
    let bytes = fs::read(source_path)?;
    let original_name = source_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("hoa_don")
        .to_string();

    Ok(LocalUploadFileDto {
        original_name,
        ext,
        mime_type: mime_type.to_string(),
        size_bytes: meta.len(),
        base64: base64_encode(&bytes),
    })
}

pub fn write_cached_receipt(
    cache_dir: &Path,
    file_name: &str,
    base64_data: &str,
) -> AppResult<PathBuf> {
    let dest = resolve_receipt_path(cache_dir, file_name)?;
    fs::create_dir_all(cache_dir)?;
    let bytes = base64_decode(base64_data)?;
    if bytes.len() as u64 > MAX_RECEIPT_BYTES {
        return Err(AppError::Validation("Tệp tải về vượt quá 20 MB".to_string()));
    }
    fs::write(&dest, bytes)?;
    Ok(dest)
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
