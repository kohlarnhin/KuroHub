use crate::config::{data_dir, AppConfig};
use crate::storage::db_path;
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
const GITHUB_LATEST_RELEASE_API: &str =
    "https://api.github.com/repos/kohlarnhin/KuroHub/releases/latest";
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppMetaInfo {
    pub version: String,
    pub repo_url: String,
    pub data_dir: String,
    pub db_path: String,
    pub exe_path: String,
    pub is_portable: bool,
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

fn parse_semver_nums(v: &str) -> Vec<u64> {
    let clean = v
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(['-', '+'])
        .next()
        .unwrap_or("");
    let nums: Vec<u64> = clean
        .split('.')
        .filter(|s| !s.is_empty())
        .map(|s| s.parse::<u64>().unwrap_or(0))
        .collect();
    if nums.is_empty() {
        vec![0]
    } else {
        nums
    }
}

pub fn compare_semver(a: &str, b: &str) -> Ordering {
    let va = parse_semver_nums(a);
    let vb = parse_semver_nums(b);
    let max_len = va.len().max(vb.len());
    for i in 0..max_len {
        let xa = *va.get(i).unwrap_or(&0);
        let xb = *vb.get(i).unwrap_or(&0);
        match xa.cmp(&xb) {
            Ordering::Equal => continue,
            ord => return ord,
        }
    }
    Ordering::Equal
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

pub async fn check_github_update(cfg: &AppConfig) -> Result<UpdateCheckResult, String> {
    let client = build_updater_client(&cfg.custom_proxy, false)?;
    let resp = client
        .get(GITHUB_LATEST_RELEASE_API)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|e| format!("无法连接 GitHub 检查更新（如遇网络超时可在偏好设置中配置代理）: {e}"))?;

    let status = resp.status();
    if status.as_u16() == 404 {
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
            message: "GitHub 仓库暂未发布正式 Release，当前已是本地版本".to_string(),
        });
    }
    if status.as_u16() == 403 || status.as_u16() == 429 {
        return Err("GitHub API 访问受限或触发频率限制，请稍后重试或配置代理".to_string());
    }
    if !status.is_success() {
        return Err(format!("GitHub API 返回异常状态码: {status}"));
    }

    let root: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析 GitHub Release 响应失败: {e}"))?;

    let tag = root
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let latest_version = tag.trim_start_matches(['v', 'V']).to_string();
    let release_name = root
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(&tag)
        .trim()
        .to_string();
    let release_notes = root
        .get("body")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let published_at = root
        .get("published_at")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let html_url = root
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or(GITHUB_REPO_URL)
        .to_string();

    let mut chosen_name = String::new();
    let mut chosen_url = String::new();
    let mut chosen_size: u64 = 0;

    if let Some(assets) = root.get("assets").and_then(|v| v.as_array()) {
        // 1) 优先精确匹配 KuroHub.exe
        // 2) 其次匹配含 kurohub 的 .exe
        // 3) 最后兜底第一个 .exe
        let mut best_score = 0u8;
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
            if score > best_score {
                best_score = score;
                chosen_name = name.to_string();
                chosen_url = url.to_string();
                chosen_size = size;
            }
        }
    }

    let is_newer = !latest_version.is_empty()
        && compare_semver(&latest_version, CURRENT_VERSION).is_gt();
    let has_update = is_newer && !chosen_url.is_empty();

    let message = if has_update {
        format!(
            "发现新版本 v{}（当前 v{}），可一键下载并原地替换更新",
            latest_version, CURRENT_VERSION
        )
    } else if is_newer && chosen_url.is_empty() {
        format!(
            "发现新版本 v{}，但该 Release 尚未上传 KuroHub.exe 附件，请前往 GitHub 页面查看",
            latest_version
        )
    } else {
        format!("当前已是最新版本 v{}", CURRENT_VERSION)
    };

    Ok(UpdateCheckResult {
        current_version: CURRENT_VERSION.to_string(),
        latest_version: if latest_version.is_empty() {
            CURRENT_VERSION.to_string()
        } else {
            latest_version
        },
        has_update,
        release_name,
        release_notes,
        published_at,
        html_url,
        asset_name: chosen_name,
        download_url: chosen_url,
        asset_size: chosen_size,
        message,
    })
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
