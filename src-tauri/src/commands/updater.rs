use crate::commands::{push_log, RuntimeState};
use crate::config::{data_dir, load_config};
use crate::updater::{
    check_github_update as run_check_update,
    download_and_apply_update as run_download_update,
    get_app_meta as read_app_meta,
    save_update_preview,
    AppMetaInfo, UpdateCheckResult,
};
use std::fs;
use std::process::Command;
use tauri::{AppHandle, State};

#[tauri::command]
pub fn get_app_meta() -> AppMetaInfo {
    read_app_meta()
}

#[tauri::command]
pub fn open_data_dir() -> Result<(), String> {
    let dir = data_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("创建数据目录失败: {e}"))?;
    Command::new("explorer.exe")
        .arg(&dir)
        .spawn()
        .map_err(|e| format!("打开数据目录失败: {e}"))?;
    Ok(())
}

#[tauri::command]
pub async fn check_github_update(
    rt: State<'_, RuntimeState>,
    app: AppHandle,
    silent: Option<bool>,
) -> Result<UpdateCheckResult, String> {
    let is_silent = silent.unwrap_or(false);
    let cfg = load_config();
    if !is_silent {
        push_log(&rt, Some(&app), "info", "正在连接 GitHub 检查 KuroHub 新版本...");
    }
    let res = run_check_update(&cfg).await;
    match &res {
        Ok(r) => {
            if !is_silent || r.has_update {
                push_log(
                    &rt,
                    Some(&app),
                    if r.has_update { "ok" } else { "info" },
                    format!("[版本检查] {}", r.message),
                );
            }
        }
        Err(e) => {
            if !is_silent {
                push_log(&rt, Some(&app), "warn", format!("[版本检查] {e}"));
            }
        }
    }
    res
}

#[tauri::command]
pub async fn download_and_apply_update(
    rt: State<'_, RuntimeState>,
    app: AppHandle,
    download_url: String,
    mirror_prefix: Option<String>,
) -> Result<String, String> {
    let cfg = load_config();
    let mirror = mirror_prefix.unwrap_or_default();
    push_log(&rt, Some(&app), "info", "开始下载 KuroHub 新版本并准备原地更新...");
    let res = run_download_update(&cfg, &app, &download_url, &mirror).await;
    match &res {
        Ok(msg) => push_log(&rt, Some(&app), "ok", msg),
        Err(e) => push_log(&rt, Some(&app), "error", format!("[原地更新] {e}")),
    }
    res
}

/// 预览更新开关：开启后可更新到预览版（也仍可更新到更高的正式版）
#[tauri::command]
pub fn set_update_preview(
    rt: State<'_, RuntimeState>,
    app: AppHandle,
    enabled: bool,
) -> Result<bool, String> {
    save_update_preview(enabled)?;
    push_log(
        &rt,
        Some(&app),
        "info",
        if enabled {
            "[版本检查] 已开启预览版更新"
        } else {
            "[版本检查] 已关闭预览版更新，此后只更新正式版"
        },
    );
    Ok(enabled)
}
