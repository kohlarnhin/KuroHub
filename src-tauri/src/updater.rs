use crate::config::{data_dir, AppConfig};
use crate::storage::{db_get_json, db_path, db_set_json};
use crate::update_channel::{
    compare_versions, release_is_required, select_update, AppVersion, ReleaseCandidate,
    REQUIRED_MARKER,
};
use futures_util::StreamExt;
use reqwest::{Client, Proxy};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::cmp::Ordering;
use std::fs;
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const GITHUB_REPO_URL: &str = "https://github.com/kohlarnhin/KuroHub";
const GITHUB_RELEASES_API: &str =
    "https://api.github.com/repos/kohlarnhin/KuroHub/releases?per_page=50";
const UPDATE_PREVIEW_KEY: &str = "update_preview";
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppMetaInfo {
    pub version: String,
    pub repo_url: String,
    pub data_dir: String,
    pub db_path: String,
    pub exe_path: String,
    pub is_portable: bool,
    /// 当前是否为预览版构建
    pub is_preview_build: bool,
    /// 预览更新开关
    pub update_preview: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_name: String,
    pub release_notes: String,
    pub published_at: String,
    pub html_url: String,
    pub asset_name: String,
    pub download_url: String,
    pub asset_size: u64,
    pub message: String,
    /// "stable" | "preview"
    pub channel: String,
    /// 目标版本是否为预览版
    pub is_preview: bool,
    /// 目标是必经版本（装完后才能继续更新到 newest_version）
    pub is_required_step: bool,
    /// 当前通道下可见的最高版本
    pub newest_version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateProgressEvent {
    pub phase: String, // "downloading" | "verifying" | "replacing" | "done" | "error"
    pub downloaded: u64,
    pub total: u64,
    pub percent: f64,
    pub message: String,
}

pub fn get_app_meta() -> AppMetaInfo {
    let exe_path = std::env::current_exe()
        .unwrap_or_else(|_| PathBuf::from("KuroHub.exe"))
        .to_string_lossy()
        .to_string();
    AppMetaInfo {
        version: CURRENT_VERSION.to_string(),
        repo_url: GITHUB_REPO_URL.to_string(),
        data_dir: data_dir().to_string_lossy().to_string(),
        db_path: db_path().to_string_lossy().to_string(),
        exe_path,
        is_portable: true,
        is_preview_build: is_preview_build(),
        update_preview: load_update_preview(),
    }
}

fn build_updater_client(custom_proxy: &str, for_download: bool) -> Result<Client, String> {
    let mut builder = Client::builder()
        .user_agent(format!("KuroHub/{CURRENT_VERSION}"))
        .connect_timeout(Duration::from_secs(15));

    if for_download {
        builder = builder.read_timeout(Duration::from_secs(60));
    } else {
        builder = builder.timeout(Duration::from_secs(25));
    }

    let trimmed = custom_proxy.trim();
    if !trimmed.is_empty() {
        let proxy = Proxy::all(trimmed).map_err(|e| format!("代理地址无效 ({trimmed}): {e}"))?;
        builder = builder.proxy(proxy);
    }

    builder
        .build()
        .map_err(|e| format!("创建网络客户端失败: {e}"))
}

#[allow(dead_code)]
pub fn compare_semver(a: &str, b: &str) -> Ordering {
    compare_versions(a, b)
}

pub fn apply_mirror_url(raw_url: &str, mirror_prefix: &str) -> String {
    let url = raw_url.trim();
    let mirror = mirror_prefix.trim();
    if mirror.is_empty() || url.is_empty() {
        return url.to_string();
    }
    if url.starts_with(mirror) {
        return url.to_string();
    }
    if mirror.ends_with('/') {
        format!("{mirror}{url}")
    } else {
        format!("{mirror}/{url}")
    }
}

fn is_allowed_download_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    lower.starts_with("https://github.com/kohlarnhin/kurohub/")
        || lower.starts_with("https://objects.githubusercontent.com/")
        || lower.starts_with("https://release-assets.githubusercontent.com/")
        || lower.starts_with("https://github-releases.githubusercontent.com/")
}

/// 是否为预览版构建（版本号带 -bN）
pub fn is_preview_build() -> bool {
    AppVersion::parse(CURRENT_VERSION)
        .map(|v| v.is_preview())
        .unwrap_or(false)
}

/// 预览更新开关（独立存储，不受偏好设置保存影响；默认关闭）
pub fn load_update_preview() -> bool {
    db_get_json::<bool>("core", UPDATE_PREVIEW_KEY).unwrap_or(false)
}

pub fn save_update_preview(enabled: bool) -> Result<(), String> {
    db_set_json("core", UPDATE_PREVIEW_KEY, &enabled)
}

fn json_str(v: &Value, key: &str) -> String {
    v.get(key)
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .trim()
        .to_string()
}

/// 从 Release 附件中挑选 KuroHub.exe
fn pick_exe_asset(release: &Value) -> Option<(String, String, u64)> {
    let assets = release.get("assets").and_then(|v| v.as_array())?;
    // 1) 优先精确匹配 KuroHub.exe 2) 其次含 kurohub 的 .exe 3) 兜底第一个 .exe
    let mut best: Option<(u8, String, String, u64)> = None;
    for asset in assets {
        let name = asset.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let url = asset
            .get("browser_download_url")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let size = asset.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
        let lower = name.to_ascii_lowercase();
        if !lower.ends_with(".exe") || url.is_empty() {
            continue;
        }
        let score = if lower == "kurohub.exe" {
            3
        } else if lower.contains("kurohub") {
            2
        } else {
            1
        };
        if best.as_ref().map(|b| score > b.0).unwrap_or(true) {
            best = Some((score, name.to_string(), url.to_string(), size));
        }
    }
    best.map(|(_, n, u, s)| (n, u, s))
}

/// 去掉说明里的内部标记，避免展示给用户
fn clean_release_notes(body: &str) -> String {
    body.lines()
        .filter(|l| !l.contains(REQUIRED_MARKER))
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string()
}

pub async fn check_github_update(cfg: &AppConfig) -> Result<UpdateCheckResult, String> {
    let preview_enabled = load_update_preview();
    let channel = if preview_enabled { "preview" } else { "stable" };
    let client = build_updater_client(&cfg.custom_proxy, false)?;
    let resp = client
        .get(GITHUB_RELEASES_API)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|e| format!("无法连接 GitHub 检查更新（如遇网络超时可在偏好设置中配置代理）: {e}"))?;

    let status = resp.status();
    if status.as_u16() == 403 || status.as_u16() == 429 {
        return Err("GitHub API 访问受限或触发频率限制，请稍后重试或配置代理".to_string());
    }
    if !status.is_success() && status.as_u16() != 404 {
        return Err(format!("GitHub API 返回异常状态码: {status}"));
    }

    let releases: Vec<Value> = if status.as_u16() == 404 {
        Vec::new()
    } else {
        resp.json::<Vec<Value>>()
            .await
            .map_err(|e| format!("解析 GitHub Release 列表失败: {e}"))?
    };

    let mut candidates: Vec<ReleaseCandidate> = Vec::new();
    for (index, r) in releases.iter().enumerate() {
        if r.get("draft").and_then(|v| v.as_bool()).unwrap_or(false) {
            continue;
        }
        let Some(version) = AppVersion::parse(&json_str(r, "tag_name")) else {
            continue;
        };
        let prerelease = r.get("prerelease").and_then(|v| v.as_bool()).unwrap_or(false);
        candidates.push(ReleaseCandidate {
            version,
            is_preview: prerelease || version.is_preview(),
            required: release_is_required(&json_str(r, "body")),
            has_asset: pick_exe_asset(r).is_some(),
            index,
        });
    }

    let sel = select_update(CURRENT_VERSION, preview_enabled, &candidates);
    let newest_version = sel
        .newest
        .as_ref()
        .map(|n| n.version.to_string())
        .unwrap_or_default();

    let Some(target) = sel.target.clone() else {
        return Ok(UpdateCheckResult {
            current_version: CURRENT_VERSION.to_string(),
            latest_version: CURRENT_VERSION.to_string(),
            has_update: false,
            release_name: String::new(),
            release_notes: String::new(),
            published_at: String::new(),
            html_url: format!("{GITHUB_REPO_URL}/releases"),
            asset_name: String::new(),
            download_url: String::new(),
            asset_size: 0,
            message: format!(
                "已是最新{}版本 v{}",
                if preview_enabled { "（含预览版）" } else { "正式" },
                CURRENT_VERSION
            ),
            channel: channel.to_string(),
            is_preview: false,
            is_required_step: false,
            newest_version,
        });
    };

    let r = &releases[target.index];
    let (asset_name, download_url, asset_size) = pick_exe_asset(r).unwrap_or_default();
    let tag = json_str(r, "tag_name");
    let release_name = {
        let n = json_str(r, "name");
        if n.is_empty() { tag.clone() } else { n }
    };
    let html_url = {
        let u = json_str(r, "html_url");
        if u.is_empty() { format!("{GITHUB_REPO_URL}/releases") } else { u }
    };
    let target_version = target.version.to_string();
    let kind = if target.is_preview { "预览版" } else { "正式版" };

    let message = if sel.blocked_by_required {
        format!(
            "需先更新到必经版本 v{target_version}，之后可继续更新到 v{newest_version}"
        )
    } else {
        format!("发现新{kind} v{target_version}（当前 v{CURRENT_VERSION}）")
    };

    Ok(UpdateCheckResult {
        current_version: CURRENT_VERSION.to_string(),
        latest_version: target_version,
        has_update: true,
        release_name,
        release_notes: clean_release_notes(&json_str(r, "body")),
        published_at: json_str(r, "published_at"),
        html_url,
        asset_name,
        download_url,
        asset_size,
        message,
        channel: channel.to_string(),
        is_preview: target.is_preview,
        is_required_step: sel.blocked_by_required,
        newest_version,
    })
}

/// 从官方下载地址中解析目标版本（.../releases/download/v1.0.3/KuroHub.exe）
fn version_from_download_url(url: &str) -> Option<AppVersion> {
    let lower = url.to_ascii_lowercase();
    let idx = lower.find("/releases/download/")?;
    let rest = &url[idx + "/releases/download/".len()..];
    let tag = rest.split('/').next()?;
    AppVersion::parse(tag)
}

fn emit_progress(app: &AppHandle, phase: &str, downloaded: u64, total: u64, msg: impl Into<String>) {
    let percent = if total > 0 {
        ((downloaded as f64 / total as f64) * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };
    let _ = app.emit(
        "update-progress",
        &UpdateProgressEvent {
            phase: phase.to_string(),
            downloaded,
            total,
            percent,
            message: msg.into(),
        },
    );
}

pub async fn download_and_apply_update(
    cfg: &AppConfig,
    app: &AppHandle,
    download_url: &str,
    mirror_prefix: &str,
) -> Result<String, String> {
    let raw_url = download_url.trim();
    if !is_allowed_download_url(raw_url) {
        return Err("下载地址非本仓库官方 GitHub Release 资源，已拒绝更新".to_string());
    }

    // 只允许向上更新：拒绝任何不高于当前版本的安装包
    match version_from_download_url(raw_url) {
        Some(target) => {
            let cur = AppVersion::parse(CURRENT_VERSION);
            if cur.map(|c| target <= c).unwrap_or(false) {
                return Err(format!(
                    "KuroHub 不支持降级或重装同版本（当前 v{CURRENT_VERSION}，目标 v{target}）"
                ));
            }
        }
        None => return Err("无法识别安装包版本，已拒绝更新".to_string()),
    }

    let final_url = apply_mirror_url(raw_url, mirror_prefix);
    let cur_exe =
        std::env::current_exe().map_err(|e| format!("无法获取当前程序路径: {e}"))?;
    let exe_dir = cur_exe
        .parent()
        .ok_or_else(|| "无法解析当前程序所在目录".to_string())?;
    let cur_name = cur_exe
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("KuroHub.exe");
    let staged_exe = exe_dir.join(format!("{cur_name}.new"));

    // 先验证当前 exe 所在目录可写（避免下载完才发现放在只读目录）
    {
        let mut test_file = fs::File::create(&staged_exe).map_err(|e| {
            format!(
                "当前程序目录不可写（{}），请将 KuroHub.exe 移动到普通文件夹后重试: {e}",
                exe_dir.display()
            )
        })?;
        test_file
            .flush()
            .map_err(|e| format!("初始化更新暂存文件失败: {e}"))?;
    }

    emit_progress(app, "downloading", 0, 0, "正在连接 GitHub 下载新版本...");

    let client = build_updater_client(&cfg.custom_proxy, true)?;
    let resp = match client.get(&final_url).send().await {
        Ok(r) => r,
        Err(e) => {
            let _ = fs::remove_file(&staged_exe);
            let msg = format!("下载新版本失败（可配置代理或加速前缀后重试）: {e}");
            emit_progress(app, "error", 0, 0, &msg);
            return Err(msg);
        }
    };

    if !resp.status().is_success() {
        let code = resp.status();
        let _ = fs::remove_file(&staged_exe);
        let msg = format!("下载服务器返回异常状态码: {code}");
        emit_progress(app, "error", 0, 0, &msg);
        return Err(msg);
    }

    let total_bytes = resp.content_length().unwrap_or(0);
    let mut out_file = fs::File::create(&staged_exe)
        .map_err(|e| format!("创建更新暂存文件失败: {e}"))?;
    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut first_two = [0u8; 2];
    let mut header_filled = 0usize;
    let mut last_emit = Instant::now();

    while let Some(chunk_res) = stream.next().await {
        let chunk = match chunk_res {
            Ok(c) => c,
            Err(e) => {
                drop(out_file);
                let _ = fs::remove_file(&staged_exe);
                let msg = format!("下载过程网络中断: {e}");
                emit_progress(app, "error", downloaded, total_bytes, &msg);
                return Err(msg);
            }
        };

        if header_filled < 2 {
            let take = (2 - header_filled).min(chunk.len());
            first_two[header_filled..header_filled + take].copy_from_slice(&chunk[..take]);
            header_filled += take;
        }

        if let Err(e) = out_file.write_all(&chunk) {
            drop(out_file);
            let _ = fs::remove_file(&staged_exe);
            let msg = format!("写入暂存更新文件失败: {e}");
            emit_progress(app, "error", downloaded, total_bytes, &msg);
            return Err(msg);
        }

        downloaded += chunk.len() as u64;
        if last_emit.elapsed() >= Duration::from_millis(120) {
            emit_progress(
                app,
                "downloading",
                downloaded,
                total_bytes,
                format!(
                    "正在下载新版本 ({:.2} MB{})",
                    downloaded as f64 / 1_048_576.0,
                    if total_bytes > 0 {
                        format!(" / {:.2} MB", total_bytes as f64 / 1_048_576.0)
                    } else {
                        String::new()
                    }
                ),
            );
            last_emit = Instant::now();
        }
    }

    let _ = out_file.flush();
    drop(out_file);

    emit_progress(app, "verifying", downloaded, total_bytes.max(downloaded), "正在校验可执行文件完整性...");

    // 基础完整性保护：防止镜像站返回 HTML 错误页覆盖用户的 KuroHub.exe
    if downloaded < 1_048_576 || first_two != *b"MZ" {
        let _ = fs::remove_file(&staged_exe);
        let msg = "下载到的文件不是有效的 Windows 可执行程序（可能被网络劫持或镜像返回了错误页），已取消替换";
        emit_progress(app, "error", downloaded, total_bytes, msg);
        return Err(msg.to_string());
    }

    // 通过进程环境变量传入 Unicode 路径，杜绝中文路径编码或特殊字符注入风险
    let pid = std::process::id();
    let script_path = std::env::temp_dir().join(format!("kurohub_apply_update_{pid}.cmd"));
    let script = r#"@echo off
chcp 65001 >nul
for /L %%i in (1,1,45) do (
    tasklist /FI "PID eq %KH_OLD_PID%" 2>nul | find "%KH_OLD_PID%" >nul
    if errorlevel 1 goto DO_SWAP
    ping 127.0.0.1 -n 2 >nul
)
:DO_SWAP
for /L %%j in (1,1,20) do (
    move /Y "%KH_NEW_EXE%" "%KH_CUR_EXE%" >nul 2>&1
    if not errorlevel 1 goto LAUNCH
    copy /Y "%KH_NEW_EXE%" "%KH_CUR_EXE%" >nul 2>&1
    if not errorlevel 1 (
        del /F /Q "%KH_NEW_EXE%" >nul 2>&1
        goto LAUNCH
    )
    ping 127.0.0.1 -n 2 >nul
)
:LAUNCH
start "" "%KH_CUR_EXE%"
del /F /Q "%~f0" >nul 2>&1
"#;

    fs::write(&script_path, script.as_bytes())
        .map_err(|e| format!("创建原地更新脚本失败: {e}"))?;

    emit_progress(
        app,
        "replacing",
        downloaded,
        total_bytes.max(downloaded),
        "下载校验完成，正在原地替换并自动重启 KuroHub...",
    );

    Command::new("cmd.exe")
        .args(["/C", &script_path.to_string_lossy()])
        .env("KH_CUR_EXE", cur_exe.as_os_str())
        .env("KH_NEW_EXE", staged_exe.as_os_str())
        .env("KH_OLD_PID", pid.to_string())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("启动原地更新脚本失败: {e}"))?;

    let app_to_exit = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(320)).await;
        app_to_exit.exit(0);
    });

    Ok("更新已就绪，KuroHub 将立即重启完成原地替换".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compare_semver() {
        assert_eq!(compare_semver("1.0.0", "v1.0.0"), Ordering::Equal);
        assert_eq!(compare_semver("v1.0.10", "1.0.2"), Ordering::Greater);
        assert_eq!(compare_semver("1.1.0", "1.0.99"), Ordering::Greater);
        assert_eq!(compare_semver("1.0.0", "1.0.1"), Ordering::Less);
        assert_eq!(compare_semver("2.0", "1.9.9"), Ordering::Greater);
        assert_eq!(compare_semver("1.0.3-b1", "1.0.3"), Ordering::Greater);
    }

    #[test]
    fn test_version_from_download_url() {
        let url = "https://github.com/kohlarnhin/KuroHub/releases/download/v1.0.3-b2/KuroHub.exe";
        assert_eq!(version_from_download_url(url).unwrap().to_string(), "1.0.3-b2");
        assert!(version_from_download_url("https://example.com/KuroHub.exe").is_none());
    }

    #[test]
    fn test_apply_mirror_url() {
        let raw = "https://github.com/kohlarnhin/KuroHub/releases/download/v1.1.0/KuroHub.exe";
        assert_eq!(apply_mirror_url(raw, ""), raw);
        assert_eq!(
            apply_mirror_url(raw, "https://gh-proxy.com"),
            format!("https://gh-proxy.com/{raw}")
        );
        assert_eq!(
            apply_mirror_url(raw, "https://gh-proxy.com/"),
            format!("https://gh-proxy.com/{raw}")
        );
        assert!(is_allowed_download_url(raw));
        assert!(!is_allowed_download_url("https://evil.example.com/KuroHub.exe"));
    }
}
