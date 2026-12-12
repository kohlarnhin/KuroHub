use crate::commands::{push_log, RuntimeState};
use crate::config::load_config;
use crate::kurobbs::{
    delete_account, execute_checkin, fetch_role_detail_on_demand, fetch_wuwa_resource_period,
    load_kurobbs_state, login_with_sms, login_with_token, refresh_account_roles, reorder_accounts,
    send_sms_code, set_global_auto_signin, to_state_view, update_account_settings,
    KuroBbsAccountPatch, KuroBbsCheckinReport, KuroBbsResourceBriefing, KuroBbsRoleDetailReport,
    KuroBbsStateView, SmsSendResult,
};
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
pub async fn kurobbs_get_state() -> Result<KuroBbsStateView, String> {
    tokio::task::spawn_blocking(|| {
        let st = load_kurobbs_state();
        to_state_view(&st)
    })
    .await
    .map_err(|e| format!("读取库街区状态异常: {e}"))
}

#[tauri::command]
pub async fn kurobbs_send_sms(
    mobile: String,
    dev_code: Option<String>,
    distinct_id: Option<String>,
    gee_test_data: Option<String>,
) -> Result<SmsSendResult, String> {
    let cfg = load_config();
    send_sms_code(&cfg, &mobile, dev_code, distinct_id, gee_test_data).await
}

#[tauri::command]
pub async fn kurobbs_sms_login(
    mobile: String,
    sms_code: String,
    dev_code: Option<String>,
    distinct_id: Option<String>,
    remark: Option<String>,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<KuroBbsStateView, String> {
    let cfg = load_config();
    let view = login_with_sms(&cfg, &mobile, &sms_code, dev_code, distinct_id, remark).await?;
    push_log(
        &rt,
        Some(&app),
        "ok",
        format!("库街区手机验证码登录成功（当前共 {} 个库街区账号）", view.accounts.len()),
    );
    let _ = app.emit("kurobbs-updated", &view);
    Ok(view)
}

#[tauri::command]
pub async fn kurobbs_token_login(
    token: String,
    remark: Option<String>,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<KuroBbsStateView, String> {
    let cfg = load_config();
    let view = login_with_token(&cfg, &token, remark).await?;
    push_log(
        &rt,
        Some(&app),
        "ok",
        format!("库街区 Token 导入成功（当前共 {} 个库街区账号）", view.accounts.len()),
    );
    let _ = app.emit("kurobbs-updated", &view);
    Ok(view)
}

#[tauri::command]
pub async fn kurobbs_refresh_roles(
    account_id: String,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<KuroBbsStateView, String> {
    let cfg = load_config();
    let view = refresh_account_roles(&cfg, &account_id).await?;
    push_log(&rt, Some(&app), "info", "已刷新库街区账号绑定角色与今日签到状态");
    let _ = app.emit("kurobbs-updated", &view);
    Ok(view)
}

#[tauri::command]
pub async fn kurobbs_run_checkin(
    account_id: Option<String>,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<KuroBbsCheckinReport, String> {
    let cfg = load_config();
    let report = execute_checkin(&cfg, account_id.as_deref(), false).await?;
    let level = if report.failed_count > 0 && report.success_count == 0 {
        "warn"
    } else {
        "ok"
    };
    push_log(&rt, Some(&app), level, &report.summary);
    let _ = app.emit("kurobbs-updated", &report.state);
    Ok(report)
}

#[tauri::command]
pub fn kurobbs_update_account(
    account_id: String,
    patch: KuroBbsAccountPatch,
) -> Result<KuroBbsStateView, String> {
    update_account_settings(&account_id, patch)
}

#[tauri::command]
pub fn kurobbs_set_auto_signin(enabled: bool) -> Result<KuroBbsStateView, String> {
    set_global_auto_signin(enabled)
}

#[tauri::command]
pub fn kurobbs_delete_account(
    account_id: String,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<KuroBbsStateView, String> {
    let view = delete_account(&account_id)?;
    push_log(&rt, Some(&app), "info", "已移除一个库街区账号（不影响本地游戏账号）");
    Ok(view)
}

#[tauri::command]
pub fn kurobbs_reorder_accounts(ordered_ids: Vec<String>) -> Result<KuroBbsStateView, String> {
    reorder_accounts(&ordered_ids)
}

#[tauri::command]
pub async fn kurobbs_fetch_role_detail(
    account_id: String,
    game_id: u32,
    role_id: String,
) -> Result<KuroBbsRoleDetailReport, String> {
    let cfg = load_config();
    fetch_role_detail_on_demand(&cfg, &account_id, game_id, &role_id).await
}

#[tauri::command]
pub async fn kurobbs_fetch_wuwa_resource_period(
    account_id: String,
    role_id: String,
    scope: String,
    period_index: Option<i64>,
) -> Result<KuroBbsResourceBriefing, String> {
    let cfg = load_config();
    fetch_wuwa_resource_period(&cfg, &account_id, &role_id, &scope, period_index).await
}
