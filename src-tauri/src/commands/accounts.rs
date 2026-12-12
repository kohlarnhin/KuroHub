use crate::accounts::{
    list_cached_active_profiles, reorder_wuwa_accounts_order, scan_machine_accounts,
    update_account_profile_meta, MachineAccountsReport, SavedAccountProfile,
};
use crate::commands::{push_log, RuntimeState};
use crate::config::load_config;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn get_machine_accounts(
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<MachineAccountsReport, String> {
    let cfg = load_config();
    let report = tokio::task::spawn_blocking(move || scan_machine_accounts(&cfg))
        .await
        .map_err(|e| format!("后台扫描本机账号任务异常: {e}"))?;
    push_log(
        &rt,
        Some(&app),
        "info",
        format!(
            "本机只读扫描完成：发现 {} 个账号（活跃 {} 个，已归档抽卡 {} 个）",
            report.total_discovered, report.active_count, report.archived_gacha_count
        ),
    );
    Ok(report)
}

#[tauri::command]
pub fn get_cached_active_accounts() -> Vec<SavedAccountProfile> {
    list_cached_active_profiles()
}

#[tauri::command]
pub fn update_account_profile(
    account_key: String,
    alias: Option<String>,
    pinned: Option<bool>,
    hidden: Option<bool>,
    notes: Option<String>,
    is_main: Option<bool>,
) -> Result<SavedAccountProfile, String> {
    update_account_profile_meta(&account_key, alias, pinned, hidden, notes, is_main)
}

#[tauri::command]
pub fn reorder_wuwa_accounts(ordered_keys: Vec<String>) -> Result<(), String> {
    reorder_wuwa_accounts_order(&ordered_keys)
}
