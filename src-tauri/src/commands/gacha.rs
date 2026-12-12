use crate::commands::{push_log, RuntimeState};
use crate::config::load_config;
use crate::gacha::{
    analyze_account, delete_account, export_account_json, export_accounts_uigf,
    fetch_and_save_gacha, import_accounts_any_json, list_saved_accounts, load_account,
    parse_gacha_url, rename_account, scan_local_gacha_urls, GachaAccountAnalysis,
    GachaAccountSummary, GachaFetchResult, GachaProgressEvent, ScannedGachaUrl,
};
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
pub async fn scan_gacha_urls(
    silent: Option<bool>,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<Vec<ScannedGachaUrl>, String> {
    let cfg = load_config();
    let found = tokio::task::spawn_blocking(move || scan_local_gacha_urls(&cfg))
        .await
        .map_err(|e| format!("后台扫描抽卡日志异常: {e}"))?;
    if !silent.unwrap_or(false) {
        push_log(
            &rt,
            Some(&app),
            if found.is_empty() { "warn" } else { "ok" },
            if found.is_empty() {
                "未在本地日志中发现抽卡记录链接（请先在游戏内打开「唤取 → 唤取记录」翻看一页）"
                    .to_string()
            } else {
                format!("扫描到本地抽卡链接 {} 个账号", found.len())
            },
        );
    }
    Ok(found)
}

#[tauri::command]
pub async fn fetch_gacha_by_source(
    source: ScannedGachaUrl,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<GachaFetchResult, String> {
    let cfg = load_config();
    push_log(
        &rt,
        Some(&app),
        "info",
        format!(
            "开始拉取 UID {}（{}）的全卡池抽卡记录...",
            source.uid, source.server_label
        ),
    );
    let app_cb = app.clone();
    let res = fetch_and_save_gacha(&cfg, &source, move |ev: GachaProgressEvent| {
        let _ = app_cb.emit("gacha-progress", &ev);
    })
    .await;

    match &res {
        Ok(r) => push_log(&rt, Some(&app), "ok", &r.message),
        Err(e) => push_log(&rt, Some(&app), "error", format!("拉取抽卡记录失败: {e}")),
    }
    res
}

#[tauri::command]
pub async fn fetch_gacha_by_url(
    raw_url: String,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<GachaFetchResult, String> {
    let parsed = parse_gacha_url(&raw_url, "manual", "手动链接", "手动粘贴", "", 0)
        .ok_or_else(|| {
            "无法解析该抽卡链接，请确认链接包含 aki/gacha/index.html 以及 player_id / svr_id / record_id 参数".to_string()
        })?;
    let cfg = load_config();
    push_log(
        &rt,
        Some(&app),
        "info",
        format!(
            "开始通过手动链接拉取 UID {}（{}）抽卡记录...",
            parsed.uid, parsed.server_label
        ),
    );
    let app_cb = app.clone();
    let res = fetch_and_save_gacha(&cfg, &parsed, move |ev: GachaProgressEvent| {
        let _ = app_cb.emit("gacha-progress", &ev);
    })
    .await;

    match &res {
        Ok(r) => push_log(&rt, Some(&app), "ok", &r.message),
        Err(e) => push_log(&rt, Some(&app), "error", format!("手动链接拉取失败: {e}")),
    }
    res
}

#[tauri::command]
pub async fn list_gacha_accounts() -> Result<Vec<GachaAccountSummary>, String> {
    tokio::task::spawn_blocking(list_saved_accounts)
        .await
        .map_err(|e| format!("读取抽卡账号列表异常: {e}"))
}

#[tauri::command]
pub async fn get_gacha_analysis(account_key: String) -> Result<GachaAccountAnalysis, String> {
    tokio::task::spawn_blocking(move || {
        let acc = load_account(&account_key)?;
        Ok(analyze_account(&acc))
    })
    .await
    .map_err(|e| format!("分析抽卡记录异常: {e}"))?
}

#[tauri::command]
pub fn rename_gacha_account(
    account_key: String,
    alias: String,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<(), String> {
    rename_account(&account_key, &alias)?;
    push_log(
        &rt,
        Some(&app),
        "ok",
        format!("已更新账号 {account_key} 备注为「{alias}」"),
    );
    Ok(())
}

#[tauri::command]
pub fn delete_gacha_account(
    account_key: String,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<(), String> {
    delete_account(&account_key)?;
    push_log(
        &rt,
        Some(&app),
        "warn",
        format!("已删除账号抽卡存档: {account_key}"),
    );
    Ok(())
}

#[tauri::command]
pub fn export_gacha_account(
    account_key: String,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<Option<String>, String> {
    let default_name = format!("wuwa_gacha_{account_key}.json");
    let Some(path) = rfd::FileDialog::new()
        .set_title("导出抽卡记录备份 (JSON)")
        .set_file_name(&default_name)
        .add_filter("JSON 文件 (*.json)", &["json"])
        .save_file()
    else {
        return Ok(None);
    };
    let count = export_account_json(&account_key, &path)?;
    let p_str = path.to_string_lossy().to_string();
    push_log(
        &rt,
        Some(&app),
        "ok",
        format!("已导出 {count} 条抽卡记录至 {p_str}"),
    );
    Ok(Some(p_str))
}

#[tauri::command]
pub fn export_gacha_uigf(
    account_key: Option<String>,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<Option<String>, String> {
    let keys: Vec<String> = match &account_key {
        Some(k) if !k.trim().is_empty() => vec![k.clone()],
        _ => list_saved_accounts()
            .into_iter()
            .map(|a| a.account_key)
            .collect(),
    };
    if keys.is_empty() {
        return Err("当前暂无可导出的账号抽卡存档".to_string());
    }
    let default_name = match &account_key {
        Some(k) if !k.trim().is_empty() => format!("wuwa_uigf_{k}.json"),
        _ => format!(
            "wuwa_uigf_all_{}.json",
            chrono::Local::now().format("%Y%m%d")
        ),
    };
    let Some(path) = rfd::FileDialog::new()
        .set_title("导出 UIGF v4.0 抽卡记录 (JSON)")
        .set_file_name(&default_name)
        .add_filter("UIGF JSON (*.json)", &["json"])
        .save_file()
    else {
        return Ok(None);
    };
    let (acc_cnt, pull_cnt) = export_accounts_uigf(&keys, &path)?;
    let p_str = path.to_string_lossy().to_string();
    push_log(
        &rt,
        Some(&app),
        "ok",
        format!("已导出 {acc_cnt} 个账号共 {pull_cnt} 条 UIGF 记录至 {p_str}"),
    );
    Ok(Some(p_str))
}

#[tauri::command]
pub fn import_gacha_account(
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<Vec<GachaAccountSummary>, String> {
    let Some(path) = rfd::FileDialog::new()
        .set_title("导入抽卡记录（支持 UIGF v4 / WWGF / 原生备份 JSON）")
        .add_filter("JSON 文件 (*.json)", &["json"])
        .pick_file()
    else {
        return Ok(Vec::new());
    };
    let summaries = import_accounts_any_json(&path)?;
    let total_pulls: usize = summaries.iter().map(|s| s.total_pulls).sum();
    push_log(
        &rt,
        Some(&app),
        "ok",
        format!(
            "已导入合并 {} 个账号（累计 {} 条记录）",
            summaries.len(),
            total_pulls
        ),
    );
    Ok(summaries)
}
