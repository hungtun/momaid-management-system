use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const MANIFEST_URL: &str = "https://momaid.vercel.app/latest.json";
const GITHUB_LATEST_API: &str =
    "https://api.github.com/repos/hungtun/momaid-management-system/releases/latest";
const FALLBACK_RELEASE_PAGE: &str =
    "https://github.com/hungtun/momaid-management-system/releases/latest";
const RELEASE_DOWNLOAD_PREFIX: &str =
    "https://github.com/hungtun/momaid-management-system/releases/download/";
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(15 * 60);
const PROGRESS_INTERVAL: Duration = Duration::from_millis(180);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfoDto {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub download_url: String,
    pub release_page_url: String,
    pub asset_name: Option<String>,
    pub asset_size_bytes: Option<u64>,
    pub release_notes: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResultDto {
    pub status: String,
    pub info: Option<UpdateInfoDto>,
    pub current_version: String,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressEvent {
    downloaded: u64,
    total: Option<u64>,
    stage: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "snake_case")]
#[allow(dead_code)]
pub enum InstallOutcome {
    Restarting,
    InstallerLaunched,
    OpenedManually,
}

pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let core = trimmed.split(['-', '+']).next()?.trim();
    let mut parts = core.split('.');
    let major: u64 = parts.next()?.parse().ok()?;
    let minor: u64 = parts.next()?.parse().ok()?;
    let patch: u64 = parts.next()?.parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

pub fn is_newer_semver(latest: &str, current: &str) -> bool {
    match (parse_semver(latest), parse_semver(current)) {
        (Some(l), Some(c)) => l > c,
        _ => false,
    }
}

fn allowed_extensions() -> &'static [&'static str] {
    if cfg!(target_os = "windows") {
        &["exe", "msi"]
    } else {
        &["zip", "dmg"]
    }
}

pub fn validate_asset_url(url: &str) -> Result<String, String> {
    let rest = url
        .strip_prefix(RELEASE_DOWNLOAD_PREFIX)
        .ok_or_else(|| "Đường dẫn cập nhật không thuộc kho phát hành Momaid.".to_string())?;
    let mut parts = rest.split('/');
    let tag = parts.next().unwrap_or_default();
    let name = parts.next().unwrap_or_default();
    if parts.next().is_some() || tag.is_empty() || name.is_empty() {
        return Err("Định dạng đường dẫn tải bản cập nhật không hợp lệ.".to_string());
    }
    let safe = |s: &str| {
        s.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
            && !s.contains("..")
    };
    if !safe(tag) || !safe(name) || !name.starts_with("Momaid_") {
        return Err("Tên tệp cập nhật không hợp lệ.".to_string());
    }
    let ext = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !allowed_extensions().contains(&ext.as_str()) {
        return Err(format!("Không hỗ trợ định dạng cài đặt .{ext}"));
    }
    Ok(name.to_string())
}

fn curl_program() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Some(root) = std::env::var_os("SystemRoot") {
            let p = PathBuf::from(root).join("System32").join("curl.exe");
            if p.is_file() {
                return p;
            }
        }
        PathBuf::from("curl.exe")
    }
    #[cfg(not(target_os = "windows"))]
    {
        PathBuf::from("/usr/bin/curl")
    }
}

fn hide_console(cmd: &mut Command) -> &mut Command {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

fn fetch_json_via_curl(url: &str, accept_github: bool) -> Result<Value, String> {
    let mut cmd = Command::new(curl_program());
    cmd.args(["-fsSL", "--connect-timeout", "6", "--max-time", "12"]);
    if accept_github {
        cmd.args([
            "-H",
            "Accept: application/vnd.github+json",
            "-H",
            "User-Agent: Momaid-Updater",
        ]);
    }
    cmd.arg(url).stdin(Stdio::null());
    let output = hide_console(&mut cmd)
        .output()
        .map_err(|e| format!("Không chạy được curl: {e}"))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "Không kết nối được máy chủ kiểm tra phiên bản.".to_string()
        } else {
            err
        });
    }
    serde_json::from_slice(&output.stdout).map_err(|e| format!("Dữ liệu JSON không hợp lệ: {e}"))
}

fn pick_best_asset(assets: &[Value]) -> Option<(String, String, Option<u64>)> {
    let parsed: Vec<(String, String, Option<u64>)> = assets
        .iter()
        .filter_map(|a| {
            let name = a.get("name")?.as_str()?.to_string();
            let url = a.get("browser_download_url")?.as_str()?.to_string();
            let size = a.get("size").and_then(|v| v.as_u64());
            Some((name, url, size))
        })
        .collect();

    if cfg!(target_os = "windows") {
        parsed
            .iter()
            .find(|(n, _, _)| n.ends_with("-setup.exe"))
            .or_else(|| parsed.iter().find(|(n, _, _)| n.ends_with(".msi")))
            .cloned()
    } else {
        parsed
            .iter()
            .find(|(n, _, _)| n.ends_with("_aarch64.zip"))
            .or_else(|| parsed.iter().find(|(n, _, _)| n.ends_with("_aarch64.dmg")))
            .or_else(|| parsed.iter().find(|(n, _, _)| n.ends_with(".zip") || n.ends_with(".dmg")))
            .cloned()
    }
}

fn build_update_info(current_version: &str, payload: &Value) -> Result<UpdateInfoDto, String> {
    let raw_tag = payload
        .get("tag_name")
        .or_else(|| payload.get("version"))
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Thiếu thông tin phiên bản mới.".to_string())?;
    let latest_version = raw_tag.trim().trim_start_matches(['v', 'V']).to_string();
    let has_update = is_newer_semver(&latest_version, current_version);

    let release_page_url = payload
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or(FALLBACK_RELEASE_PAGE)
        .to_string();

    let release_notes = payload
        .get("notes")
        .or_else(|| payload.get("body"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let assets = payload
        .get("assets")
        .and_then(|v| v.as_array())
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    let (asset_name, download_url, asset_size_bytes) =
        if let Some((name, url, sz)) = pick_best_asset(assets) {
            (Some(name), url, sz)
        } else {
            (None, release_page_url.clone(), None)
        };

    Ok(UpdateInfoDto {
        current_version: current_version.to_string(),
        latest_version,
        has_update,
        download_url,
        release_page_url,
        asset_name,
        asset_size_bytes,
        release_notes,
    })
}

fn check_updates_blocking(current_version: String) -> UpdateCheckResultDto {
    let primary = fetch_json_via_curl(MANIFEST_URL, false);
    let payload = match primary {
        Ok(v) => Ok(v),
        Err(err1) => fetch_json_via_curl(GITHUB_LATEST_API, true).map_err(|err2| {
            format!("Không kiểm tra được phiên bản mới (có thể đang offline): {err1} / {err2}")
        }),
    };

    match payload {
        Ok(json) => match build_update_info(&current_version, &json) {
            Ok(info) => UpdateCheckResultDto {
                status: if info.has_update {
                    "update_available".to_string()
                } else {
                    "up_to_date".to_string()
                },
                info: Some(info),
                current_version,
                error_message: None,
            },
            Err(err) => UpdateCheckResultDto {
                status: "error".to_string(),
                info: None,
                current_version,
                error_message: Some(err),
            },
        },
        Err(err) => UpdateCheckResultDto {
            status: "error".to_string(),
            info: None,
            current_version,
            error_message: Some(err),
        },
    }
}

fn download(app: &AppHandle, url: &str, dest: &Path, total: Option<u64>) -> Result<(), String> {
    let mut cmd = Command::new(curl_program());
    cmd.args(["-fsSL", "--retry", "2", "--connect-timeout", "20", "-o"])
        .arg(dest)
        .arg(url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let mut child = hide_console(&mut cmd)
        .spawn()
        .map_err(|e| format!("Không thể khởi chạy tải xuống: {e}"))?;

    let started = Instant::now();
    loop {
        let downloaded = fs::metadata(dest).map(|m| m.len()).unwrap_or(0);
        let _ = app.emit(
            "update-progress",
            UpdateProgressEvent {
                downloaded,
                total,
                stage: "downloading".to_string(),
            },
        );

        match child.try_wait() {
            Ok(Some(status)) => {
                if status.success() {
                    let size = fs::metadata(dest).map(|m| m.len()).unwrap_or(0);
                    let _ = app.emit(
                        "update-progress",
                        UpdateProgressEvent {
                            downloaded: size,
                            total: total.or(Some(size)),
                            stage: "downloading".to_string(),
                        },
                    );
                    if size == 0 {
                        return Err("Tệp tải về bị rỗng.".to_string());
                    }
                    return Ok(());
                }
                let mut err = String::new();
                if let Some(mut stderr) = child.stderr.take() {
                    let _ = stderr.read_to_string(&mut err);
                }
                return Err(format!("Tải bản cập nhật thất bại: {}", err.trim()));
            }
            Ok(None) => {}
            Err(e) => return Err(format!("Tải bản cập nhật thất bại: {e}")),
        }

        if started.elapsed() > DOWNLOAD_TIMEOUT {
            let _ = child.kill();
            return Err("Quá thời gian tải bản cập nhật.".to_string());
        }
        std::thread::sleep(PROGRESS_INTERVAL);
    }
}

fn exit_soon(app: &AppHandle) {
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(700));
        handle.exit(0);
    });
}

#[cfg(target_os = "macos")]
fn run_ok(cmd: &mut Command, what: &str) -> Result<(), String> {
    let out = cmd
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("{what}: {e}"))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(format!(
            "{what}: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ))
    }
}

#[cfg(target_os = "macos")]
fn current_app_bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    exe.ancestors()
        .find(|p| p.extension().and_then(|e| e.to_str()) == Some("app"))
        .map(Path::to_path_buf)
}

#[cfg(target_os = "macos")]
fn dir_is_writable(dir: &Path) -> bool {
    let probe = dir.join(".momaid-update-probe");
    match fs::File::create(&probe) {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

#[cfg(target_os = "macos")]
fn find_app_in(dir: &Path) -> Option<PathBuf> {
    fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .find(|p| p.extension().and_then(|e| e.to_str()) == Some("app") && p.is_dir())
}

#[cfg(target_os = "macos")]
fn install_platform(
    app: &AppHandle,
    artifact: &Path,
    work: &Path,
) -> Result<InstallOutcome, String> {
    let _ = app.emit(
        "update-progress",
        UpdateProgressEvent {
            downloaded: 0,
            total: None,
            stage: "installing".to_string(),
        },
    );

    let open_manually = || -> Result<InstallOutcome, String> {
        run_ok(
            Command::new("/usr/bin/open").arg(artifact),
            "Mở bộ cài cập nhật",
        )?;
        Ok(InstallOutcome::OpenedManually)
    };

    let Some(bundle) = current_app_bundle() else {
        return open_manually();
    };
    let Some(parent) = bundle.parent().map(Path::to_path_buf) else {
        return open_manually();
    };
    if bundle.to_string_lossy().contains("/AppTranslocation/") || !dir_is_writable(&parent) {
        return open_manually();
    }

    let staged_root = work.join("staged");
    let _ = fs::remove_dir_all(&staged_root);
    fs::create_dir_all(&staged_root).map_err(|e| format!("Chuẩn bị thư mục cập nhật: {e}"))?;

    let is_dmg = artifact.extension().and_then(|e| e.to_str()) == Some("dmg");
    if is_dmg {
        let mount = work.join("mnt");
        let _ = fs::create_dir_all(&mount);
        run_ok(
            Command::new("/usr/bin/hdiutil")
                .args(["attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint"])
                .arg(&mount)
                .arg(artifact),
            "Mở file ảnh đĩa cập nhật",
        )?;
        let copied = match find_app_in(&mount) {
            Some(src) => run_ok(
                Command::new("/usr/bin/ditto")
                    .arg(&src)
                    .arg(staged_root.join(src.file_name().unwrap_or_default())),
                "Giải nén bản mới",
            ),
            None => Err("Không tìm thấy Momaid.app trong file ảnh đĩa.".to_string()),
        };
        let _ = Command::new("/usr/bin/hdiutil")
            .args(["detach", "-force"])
            .arg(&mount)
            .output();
        copied?;
    } else {
        run_ok(
            Command::new("/usr/bin/ditto")
                .args(["-x", "-k"])
                .arg(artifact)
                .arg(&staged_root),
            "Giải nén gói cập nhật",
        )?;
    }

    let staged_app =
        find_app_in(&staged_root).ok_or_else(|| "Không tìm thấy .app trong gói cập nhật.".to_string())?;
    let _ = Command::new("/usr/bin/xattr")
        .args(["-dr", "com.apple.quarantine"])
        .arg(&staged_app)
        .output();

    let backup = parent.join(".Momaid.app.previous");
    let _ = fs::remove_dir_all(&backup);
    fs::rename(&bundle, &backup).map_err(|e| format!("Thay thế ứng dụng cũ: {e}"))?;
    if let Err(e) = run_ok(
        Command::new("/usr/bin/ditto").arg(&staged_app).arg(&bundle),
        "Cài đặt phiên bản mới",
    ) {
        let _ = fs::remove_dir_all(&bundle);
        let _ = fs::rename(&backup, &bundle);
        return Err(e);
    }

    let pid = std::process::id().to_string();
    Command::new("/bin/sh")
        .arg("-c")
        .arg(
            "while /bin/kill -0 \"$1\" 2>/dev/null; do /bin/sleep 0.2; done; \
             /usr/bin/open \"$2\"; /bin/rm -rf \"$3\" \"$4\"",
        )
        .arg("sh")
        .arg(&pid)
        .arg(&bundle)
        .arg(&backup)
        .arg(work)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Khởi động lại sau cập nhật: {e}"))?;

    exit_soon(app);
    Ok(InstallOutcome::Restarting)
}

#[cfg(target_os = "windows")]
fn install_platform(
    app: &AppHandle,
    artifact: &Path,
    _work: &Path,
) -> Result<InstallOutcome, String> {
    let is_msi = artifact
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("msi"))
        .unwrap_or(false);
    let spawned = if is_msi {
        Command::new("msiexec").arg("/i").arg(artifact).spawn()
    } else {
        Command::new(artifact).spawn()
    };
    spawned.map_err(|e| format!("Không mở được trình cài đặt: {e}"))?;
    exit_soon(app);
    Ok(InstallOutcome::InstallerLaunched)
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn install_platform(
    _app: &AppHandle,
    _artifact: &Path,
    _work: &Path,
) -> Result<InstallOutcome, String> {
    Err("Nền tảng này chưa hỗ trợ cập nhật tự động trong ứng dụng.".to_string())
}

fn install_blocking(
    app: AppHandle,
    url: String,
    total_bytes: Option<u64>,
) -> Result<InstallOutcome, String> {
    let file_name = validate_asset_url(&url)?;
    let work = std::env::temp_dir().join("momaid-update");
    let _ = fs::remove_dir_all(&work);
    fs::create_dir_all(&work).map_err(|e| format!("Tạo thư mục tạm thất bại: {e}"))?;
    let artifact = work.join(&file_name);
    download(&app, &url, &artifact, total_bytes.filter(|t| *t > 0))?;
    install_platform(&app, &artifact, &work)
}

#[tauri::command]
pub fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) -> UpdateCheckResultDto {
    let current = app.package_info().version.to_string();
    tauri::async_runtime::spawn_blocking(move || check_updates_blocking(current.clone()))
        .await
        .unwrap_or_else(|e| UpdateCheckResultDto {
            status: "error".to_string(),
            info: None,
            current_version: app.package_info().version.to_string(),
            error_message: Some(format!("Lỗi tác vụ kiểm tra cập nhật: {e}")),
        })
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    url: String,
    total_bytes: Option<u64>,
) -> Result<InstallOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || install_blocking(app, url, total_bytes))
        .await
        .map_err(|e| format!("Tác vụ cập nhật thất bại: {e}"))?
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Chỉ cho phép mở liên kết HTTPS.".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("/usr/bin/open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{is_newer_semver, validate_asset_url};

    #[test]
    fn test_semver_comparison() {
        assert!(is_newer_semver("0.1.1", "0.1.0"));
        assert!(is_newer_semver("v0.2.0", "0.1.9"));
        assert!(is_newer_semver("1.0.0", "0.9.9"));
        assert!(!is_newer_semver("0.1.0", "0.1.0"));
        assert!(!is_newer_semver("0.1.0", "0.1.1"));
        assert!(!is_newer_semver("invalid", "0.1.0"));
    }

    #[test]
    fn test_validate_asset_url_allowlist() {
        let ext = if cfg!(target_os = "windows") {
            "exe"
        } else {
            "zip"
        };
        let good = format!(
            "https://github.com/hungtun/momaid-management-system/releases/download/v0.1.1/Momaid_0.1.1_aarch64.{ext}"
        );
        assert_eq!(
            validate_asset_url(&good).unwrap(),
            format!("Momaid_0.1.1_aarch64.{ext}")
        );

        for bad in [
            "https://evil.example/Momaid_0.1.1_aarch64.zip".to_string(),
            "https://github.com/other/momaid-management-system/releases/download/v0.1.1/Momaid_0.1.1.zip".to_string(),
            format!("https://github.com/hungtun/momaid-management-system/releases/download/v0.1.1/../x/Momaid_0.1.1.{ext}"),
            format!("https://github.com/hungtun/momaid-management-system/releases/download/v0.1.1/Other_0.1.1.{ext}"),
            "https://github.com/hungtun/momaid-management-system/releases/download/v0.1.1/Momaid_0.1.1.sh".to_string(),
        ] {
            assert!(validate_asset_url(&bad).is_err(), "expected error for {bad}");
        }
    }
}
