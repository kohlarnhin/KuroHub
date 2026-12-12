use crate::commands::{push_log, RuntimeState};
use crate::config::{load_config, resolve_pgr_game_dir};
use crate::pgr::{
    get_pgr_calendar_data, inspect_pgr_environment, list_cached_pgr_accounts,
    reorder_pgr_accounts_order, scan_pgr_accounts, toggle_pgr_cycle_account_done,
    update_pgr_account_meta, PgrCalendarResponse, PgrEnvironment, SavedPgrAccount,
};
use crate::pgr_reminders::{
    get_current_reminder_status, set_reminder_rules, trigger_test_reminder,
    PgrReminderFiredPayload, PgrReminderStatusView,
};
use crate::win_fs::{launch_external, open_folder_in_explorer};
use std::path::Path;
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
pub fn get_pgr_environment() -> PgrEnvironment {
    let cfg = load_config();
    inspect_pgr_environment(&cfg)
}

#[tauri::command]
pub async fn launch_pgr(rt: State<'_, RuntimeState>, app: AppHandle) -> Result<String, String> {
    let cfg = load_config();
    let exe_path = if !cfg.pgr_launcher_exe.trim().is_empty() {
        cfg.pgr_launcher_exe.trim().to_string()
    } else if !cfg.cn_launcher_exe.trim().is_empty() {
        cfg.cn_launcher_exe.trim().to_string()
    } else {
        return Err("尚未配置战双帕弥什官方启动器路径，请先在「设置」中指定".to_string());
    };

    let work_dir = Path::new(&exe_path).parent().map(Path::to_path_buf);
    launch_external(&exe_path, work_dir.as_deref())?;

    let msg = if cfg.auto_exit_on_launch {
        "已安全唤起【战双帕弥什官方启动器】，本工具将在 1 秒后自动退出".to_string()
    } else {
        "已安全唤起【战双帕弥什官方启动器】".to_string()
    };
    push_log(&rt, Some(&app), "ok", &msg);

    if cfg.auto_exit_on_launch {
        let app_exit = app.clone();
        tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(900)).await;
            app_exit.exit(0);
        });
    }

    Ok(msg)
}

#[tauri::command]
pub fn open_pgr_folder() -> Result<(), String> {
    let cfg = load_config();
    let target = resolve_pgr_game_dir(&cfg.pgr_path)
        .ok_or_else(|| "尚未配置战双帕弥什目录".to_string())?;
    open_folder_in_explorer(&target)
}

#[tauri::command]
pub async fn get_pgr_accounts(
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<Vec<SavedPgrAccount>, String> {
    let list = tokio::task::spawn_blocking(scan_pgr_accounts)
        .await
        .map_err(|e| format!("扫描战双本机日志异常: {e}"))?;
    push_log(
        &rt,
        Some(&app),
        "info",
        format!("战双帕弥什只读日志扫描完成：识别 {} 位指挥官", list.len()),
    );
    Ok(list)
}

#[tauri::command]
pub fn get_cached_pgr_accounts() -> Vec<SavedPgrAccount> {
    list_cached_pgr_accounts()
}

#[tauri::command]
pub fn update_pgr_account_profile(
    uid: String,
    alias: Option<String>,
    notes: Option<String>,
    pinned: Option<bool>,
    is_main: Option<bool>,
) -> Result<SavedPgrAccount, String> {
    update_pgr_account_meta(&uid, alias, notes, pinned, is_main)
}

#[tauri::command]
pub fn reorder_pgr_accounts(ordered_uids: Vec<String>) -> Result<(), String> {
    reorder_pgr_accounts_order(&ordered_uids)
}

#[tauri::command]
pub async fn get_pgr_calendar(
    force_refresh: bool,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<PgrCalendarResponse, String> {
    let cfg = load_config();
    let res = get_pgr_calendar_data(&cfg, force_refresh).await?;
    if !res.from_cache {
        push_log(
            &rt,
            Some(&app),
            "ok",
            format!(
                "已同步战双官方 Wiki 日历：{}（{} 个研发池，{} 个活动）",
                res.snapshot.version_title,
                res.snapshot.banners.len(),
                res.snapshot.events.len()
            ),
        );
    }
    Ok(res)
}

#[tauri::command]
pub fn toggle_pgr_endgame_completion(
    cycle_key: String,
    account_key: String,
) -> Result<Vec<String>, String> {
    toggle_pgr_cycle_account_done(&cycle_key, &account_key)
}

#[tauri::command]
pub async fn get_pgr_reminder_status() -> Result<PgrReminderStatusView, String> {
    tokio::task::spawn_blocking(get_current_reminder_status)
        .await
        .map_err(|e| format!("读取提醒状态失败: {e}"))
}

#[tauri::command]
pub async fn update_pgr_reminder_rules(
    warzone_enabled: Option<bool>,
    clash_enabled: Option<bool>,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<PgrReminderStatusView, String> {
    let view = tokio::task::spawn_blocking(move || {
        set_reminder_rules(warzone_enabled, clash_enabled)
    })
    .await
    .map_err(|e| format!("更新提醒规则失败: {e}"))??;

    let pending: Vec<String> = view
        .today_slots
        .iter()
        .filter(|s| s.status == "pending")
        .map(|s| format!("{} {}", s.name, s.time_label))
        .collect();
    let msg = if pending.is_empty() {
        format!(
            "已更新到期提醒规则（纷争战区：{}，历战映射：{}）",
            if view.warzone_enabled { "开" } else { "关" },
            if view.clash_enabled { "开" } else { "关" }
        )
    } else {
        format!("已更新到期提醒规则，今日待触发：{}", pending.join("、"))
    };
    push_log(&rt, Some(&app), "info", msg);
    let _ = app.emit("pgr-reminders-updated", &view);
    Ok(view)
}

#[tauri::command]
pub async fn send_test_pgr_reminder(
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<PgrReminderStatusView, String> {
    let payload: PgrReminderFiredPayload =
        tokio::task::spawn_blocking(trigger_test_reminder)
            .await
            .map_err(|e| format!("发送测试提醒异常: {e}"))??;
    let view = tokio::task::spawn_blocking(get_current_reminder_status)
        .await
        .map_err(|e| format!("读取提醒状态失败: {e}"))?;
    push_log(&rt, Some(&app), "ok", format!("[到期提醒测试] {}", payload.title));
    let _ = app.emit("pgr-reminder-fired", &payload);
    let _ = app.emit("pgr-reminders-updated", &view);
    Ok(view)
}
