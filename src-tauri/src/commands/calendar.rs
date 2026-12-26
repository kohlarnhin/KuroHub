use crate::calendar::{
    calibrate_cycle_anchor, fetch_wiki_event_detail, get_calendar_data, toggle_cycle_account_done,
    CalendarResponse, WikiEventDetail,
};
use crate::commands::{push_log, RuntimeState};
use crate::config::load_config;
use crate::resources::{get_wuwa_version_resources_data, VersionResourcesResponse};
use crate::win_fs::launch_external;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn get_version_calendar(
    force_refresh: bool,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<CalendarResponse, String> {
    let cfg = load_config();
    let res = get_calendar_data(&cfg, force_refresh).await?;
    if !res.from_cache {
        push_log(
            &rt,
            Some(&app),
            "ok",
            format!(
                "已同步官方版本日历：v{} {}（{} 个卡池，{} 个活动）",
                res.snapshot.version.version_code,
                res.snapshot.version.version_name,
                res.snapshot.banners.len(),
                res.snapshot.events.len()
            ),
        );
    }
    Ok(res)
}

#[tauri::command]
pub fn toggle_endgame_completion(
    cycle_key: String,
    account_key: String,
) -> Result<Vec<String>, String> {
    toggle_cycle_account_done(&cycle_key, &account_key)
}

#[tauri::command]
pub fn calibrate_endgame_anchor(
    mode: String,
    next_reset_date: String,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<String, String> {
    let anchor = calibrate_cycle_anchor(&mode, &next_reset_date)?;
    push_log(
        &rt,
        Some(&app),
        "ok",
        format!("已校准 {mode} 刷新周期（下次刷新 {next_reset_date}，锚点 {anchor}）"),
    );
    Ok(anchor)
}

#[tauri::command]
pub async fn get_wiki_event_detail(
    entry_id: String,
    wiki_type: Option<String>,
) -> Result<WikiEventDetail, String> {
    let cfg = load_config();
    fetch_wiki_event_detail(&cfg, &entry_id, wiki_type.as_deref()).await
}

#[tauri::command]
pub async fn get_wuwa_version_resources(
    force_refresh: bool,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<VersionResourcesResponse, String> {
    let cfg = load_config();
    let res = get_wuwa_version_resources_data(&cfg, force_refresh).await?;
    if !res.from_cache {
        push_log(
            &rt,
            Some(&app),
            "ok",
            format!(
                "已同步鸣潮版本资源汇总（最新 v{}，共 {} 个历史版本，渠道：{}）",
                res.dataset.latest_version,
                res.dataset.versions.len(),
                res.source_channel
            ),
        );
    }
    Ok(res)
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("仅支持打开 http/https 外部网页链接".to_string());
    }
    launch_external(trimmed, None)
}
