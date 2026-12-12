use crate::config::{resolve_pgr_game_dir, AppConfig};
use crate::storage::{db_get_json, db_set_json};
use chrono::{DateTime, Datelike, Duration, Local, NaiveDateTime, TimeZone, Timelike};
use reqwest::{Client, Proxy};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

const PGR_WIKI_HOMEPAGE_URL: &str = "https://api.kurobbs.com/wiki/core/homepage/getPage";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrEnvironment {
    pub game_dir_resolved: Option<String>,
    pub launcher_exe: String,
    pub version: Option<String>,
    pub app_id: Option<String>,
    pub executable_exists: bool,
    pub launcher_exists: bool,
    pub is_running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct SavedPgrAccount {
    pub uid: String,
    pub role_name: String,
    pub server_name: String,
    pub role_level: Option<u32>,
    pub alias: String,
    pub notes: String,
    pub pinned: bool,
    pub is_main: bool,
    pub sort_order: Option<i32>,
    pub last_login_unix: i64,
    pub last_login_time: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrBossIcon {
    pub img_url: String,
    pub entry_id: String,
    pub tier: String, // "终极区" | "高级区"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrBannerItem {
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub category: String, // "theme" | "arrival_70"
    pub start_time: String,
    pub end_time: String,
    pub start_unix: i64,
    pub end_unix: i64,
    pub images: Vec<String>,
    pub entry_ids: Vec<String>,
    pub link_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrEventItem {
    pub id: String,
    pub title: String,
    pub start_time: String,
    pub end_time: String,
    pub start_unix: i64,
    pub end_unix: i64,
    pub image_url: String,
    pub link_url: String,
    pub wiki_entry_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrEndgameCycle {
    pub id: String, // "ppc" | "warzone" | "clash" | "norman"
    pub name: String,
    pub subtitle: String,
    pub cycle_key: String,
    pub start_time: String,
    pub end_time: String,
    pub start_unix: i64,
    pub end_unix: i64,
    pub buff_title: String,
    pub buff_desc: String,
    pub cover_url: String,
    pub boss_icons: Vec<PgrBossIcon>,
    pub completed_accounts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrResetItem {
    pub id: String,
    pub name: String,
    pub desc: String,
    pub next_reset_time: String,
    pub next_reset_unix: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct PgrWikiSnapshot {
    pub fetched_at: String,
    pub fetched_unix: i64,
    pub version_title: String,
    pub version_cover: String,
    pub version_start: String,
    pub version_end: String,
    pub version_start_unix: i64,
    pub version_end_unix: i64,
    pub banners: Vec<PgrBannerItem>,
    pub events: Vec<PgrEventItem>,
    pub ppc_anchor_start: String,
    pub ppc_anchor_end: String,
    pub ppc_bosses: Vec<PgrBossIcon>,
    pub clash_anchor_start: String,
    pub clash_anchor_end: String,
    pub clash_buff_title: String,
    pub clash_buff_desc: String,
    pub clash_cover: String,
    pub norman_anchor_start: String,
    pub norman_anchor_end: String,
    pub norman_cover: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrCalendarResponse {
    pub snapshot: PgrWikiSnapshot,
    pub endgame_cycles: Vec<PgrEndgameCycle>,
    pub resets: Vec<PgrResetItem>,
    pub from_cache: bool,
    pub fetch_warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
struct PgrCalendarState {
    completed: BTreeMap<String, Vec<String>>,
    cached_snapshot: Option<PgrWikiSnapshot>,
}

fn load_saved_pgr_accounts() -> BTreeMap<String, SavedPgrAccount> {
    db_get_json::<BTreeMap<String, SavedPgrAccount>>("pgr", "accounts").unwrap_or_default()
}

fn save_pgr_accounts(map: &BTreeMap<String, SavedPgrAccount>) -> Result<(), String> {
    db_set_json("pgr", "accounts", map)
}

fn load_pgr_calendar_state() -> PgrCalendarState {
    db_get_json::<PgrCalendarState>("pgr", "calendar_state").unwrap_or_default()
}

fn save_pgr_calendar_state(st: &PgrCalendarState) -> Result<(), String> {
    db_set_json("pgr", "calendar_state", st)
}

/// 检查战双国服目录状态、版本号及进程
pub fn inspect_pgr_environment(cfg: &AppConfig) -> PgrEnvironment {
    let resolved = resolve_pgr_game_dir(&cfg.pgr_path);
    let mut version: Option<String> = None;
    let mut app_id: Option<String> = None;
    let mut executable_exists = false;

    if let Some(ref dir) = resolved {
        executable_exists = dir.join("PGR.exe").is_file();

        // 优先从 version.json 解析 package_version（如 {package_version:4.9.1}）
        if let Ok(text) = fs::read_to_string(dir.join("version.json")) {
            if let Some(pos) = text.find("package_version") {
                let tail = &text[pos + "package_version".len()..];
                if let Some(colon) = tail.find(':') {
                    let after = tail[colon + 1..].trim_start_matches(|c: char| {
                        c.is_whitespace() || c == '"' || c == '\''
                    });
                    let ver: String = after
                        .chars()
                        .take_while(|c| c.is_ascii_digit() || *c == '.')
                        .collect();
                    if ver.contains('.') {
                        version = Some(ver);
                    }
                }
            }
        }
        // 补充读取 launcherDownloadConfig.json
        if let Ok(text) = fs::read_to_string(dir.join("launcherDownloadConfig.json")) {
            if let Ok(v) = serde_json::from_str::<Value>(&text) {
                if version.is_none() {
                    version = v
                        .get("version")
                        .and_then(Value::as_str)
                        .map(str::to_string);
                }
                app_id = v.get("appId").and_then(Value::as_str).map(str::to_string);
            }
        }
    }

    let launcher_exe = if !cfg.pgr_launcher_exe.trim().is_empty() {
        cfg.pgr_launcher_exe.trim().to_string()
    } else {
        cfg.cn_launcher_exe.trim().to_string()
    };
    let launcher_exists = !launcher_exe.is_empty() && Path::new(&launcher_exe).is_file();

    let is_running = is_pgr_process_running();

    PgrEnvironment {
        game_dir_resolved: resolved.map(|p| p.to_string_lossy().to_string()),
        launcher_exe,
        version,
        app_id,
        executable_exists,
        launcher_exists,
        is_running,
    }
}

fn is_pgr_process_running() -> bool {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let Ok(out) = Command::new("tasklist")
        .args(["/FI", "IMAGENAME eq PGR.exe", "/NH"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    else {
        return false;
    };
    let s = String::from_utf8_lossy(&out.stdout).to_lowercase();
    s.contains("pgr.exe")
}

/// 纯本机只读扫描战双帕弥什日志中的 [setRoleInfo] 指挥官信息
pub fn scan_pgr_accounts() -> Vec<SavedPgrAccount> {
    let mut saved = load_saved_pgr_accounts();
    let mut changed = false;

    if let Ok(profile_dir) = std::env::var("USERPROFILE") {
        let log_dir = PathBuf::from(profile_dir)
            .join("AppData")
            .join("LocalLow")
            .join("kurogame")
            .join("战双帕弥什")
            .join("log");

        if let Ok(rd) = fs::read_dir(&log_dir) {
            let mut log_files: Vec<(i64, PathBuf)> = rd
                .flatten()
                .filter_map(|e| {
                    let p = e.path();
                    if p.extension().and_then(|s| s.to_str()) != Some("log") {
                        return None;
                    }
                    let mtime = e
                        .metadata()
                        .ok()
                        .and_then(|m| m.modified().ok())
                        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                        .map(|d| d.as_secs() as i64)
                        .unwrap_or(0);
                    Some((mtime, p))
                })
                .collect();
            log_files.sort_by(|a, b| b.0.cmp(&a.0));

            for (mtime, path) in log_files.into_iter().take(20) {
                let Ok(text) = fs::read_to_string(&path) else {
                    continue;
                };
                let mut cursor = 0usize;
                while let Some(rel) = text[cursor..].find("[setRoleInfo]") {
                    let tag_pos = cursor + rel;
                    let after_tag = tag_pos + "[setRoleInfo]".len();
                    let Some(brace_rel) = text[after_tag..].find('{') else {
                        break;
                    };
                    let start_brace = after_tag + brace_rel;
                    let max_end = (start_brace + 1200).min(text.len());
                    let Some(end_rel) = text[start_brace..max_end].find('}') else {
                        cursor = start_brace + 1;
                        continue;
                    };
                    let end_brace = start_brace + end_rel + 1;
                    cursor = end_brace;

                    let json_str = &text[start_brace..end_brace];
                    let Ok(val) = serde_json::from_str::<Value>(json_str) else {
                        continue;
                    };
                    let uid = val
                        .get("roleId")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    if uid.is_empty() {
                        continue;
                    }
                    let role_name = val
                        .get("roleName")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let server_name = val
                        .get("serverName")
                        .and_then(Value::as_str)
                        .unwrap_or("官服")
                        .trim()
                        .to_string();
                    let role_level = val.get("roleLevel").and_then(|v| {
                        v.as_u64()
                            .map(|n| n as u32)
                            .or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()))
                    });

                    // 尽量从同条日志前缀提取准确登录时间（YYYY-MM-DD HH:MM:SS），否则回退文件 mtime
                    let prefix_start = tag_pos.saturating_sub(140);
                    let prefix_slice = &text[prefix_start..tag_pos];
                    let (login_unix, login_time) = extract_last_iso_timestamp(prefix_slice)
                        .unwrap_or_else(|| {
                            let dt = Local
                                .timestamp_opt(mtime, 0)
                                .single()
                                .unwrap_or_else(Local::now);
                            (mtime, dt.format("%Y-%m-%d %H:%M:%S").to_string())
                        });

                    let entry = saved.entry(uid.clone()).or_insert_with(|| SavedPgrAccount {
                        uid: uid.clone(),
                        ..Default::default()
                    });
                    if login_unix >= entry.last_login_unix {
                        if !role_name.is_empty() {
                            entry.role_name = role_name;
                        }
                        if !server_name.is_empty() {
                            entry.server_name = server_name;
                        }
                        if role_level.is_some() {
                            entry.role_level = role_level;
                        }
                        entry.last_login_unix = login_unix;
                        entry.last_login_time = login_time;
                        changed = true;
                    }
                }
            }
        }
    }

    if changed {
        let _ = save_pgr_accounts(&saved);
    }

    let mut list: Vec<SavedPgrAccount> = saved.into_values().collect();
    list.sort_by(|a, b| {
        a.sort_order
            .unwrap_or(i32::MAX)
            .cmp(&b.sort_order.unwrap_or(i32::MAX))
            .then_with(|| b.is_main.cmp(&a.is_main))
            .then_with(|| b.pinned.cmp(&a.pinned))
            .then_with(|| b.last_login_unix.cmp(&a.last_login_unix))
    });
    if !list.is_empty() && !list.iter().any(|a| a.is_main) {
        list[0].is_main = true;
    }
    list
}

pub fn list_cached_pgr_accounts() -> Vec<SavedPgrAccount> {
    let mut list: Vec<SavedPgrAccount> = load_saved_pgr_accounts().into_values().collect();
    list.sort_by(|a, b| {
        a.sort_order
            .unwrap_or(i32::MAX)
            .cmp(&b.sort_order.unwrap_or(i32::MAX))
            .then_with(|| b.is_main.cmp(&a.is_main))
            .then_with(|| b.pinned.cmp(&a.pinned))
            .then_with(|| b.last_login_unix.cmp(&a.last_login_unix))
    });
    if !list.is_empty() && !list.iter().any(|a| a.is_main) {
        list[0].is_main = true;
    }
    list
}

pub fn update_pgr_account_meta(
    uid: &str,
    alias: Option<String>,
    notes: Option<String>,
    pinned: Option<bool>,
    is_main: Option<bool>,
) -> Result<SavedPgrAccount, String> {
    let mut map = load_saved_pgr_accounts();
    if is_main == Some(true) {
        for acc in map.values_mut() {
            acc.is_main = false;
        }
    }
    let entry = map
        .entry(uid.to_string())
        .or_insert_with(|| SavedPgrAccount {
            uid: uid.to_string(),
            ..Default::default()
        });
    if let Some(a) = alias {
        entry.alias = a.trim().to_string();
    }
    if let Some(n) = notes {
        entry.notes = n.trim().to_string();
    }
    if let Some(p) = pinned {
        entry.pinned = p;
    }
    if let Some(m) = is_main {
        entry.is_main = m;
    }
    let cloned = entry.clone();
    save_pgr_accounts(&map)?;
    Ok(cloned)
}

pub fn reorder_pgr_accounts_order(ordered_uids: &[String]) -> Result<(), String> {
    let mut map = load_saved_pgr_accounts();
    for (idx, uid) in ordered_uids.iter().enumerate() {
        if let Some(acc) = map.get_mut(uid) {
            acc.sort_order = Some(idx as i32);
        }
    }
    save_pgr_accounts(&map)
}

fn extract_last_iso_timestamp(slice: &str) -> Option<(i64, String)> {
    let bytes = slice.as_bytes();
    if bytes.len() < 19 {
        return None;
    }
    let mut best: Option<(i64, String)> = None;
    for i in 0..=(bytes.len() - 19) {
        if bytes[i + 4] == b'-'
            && bytes[i + 7] == b'-'
            && bytes[i + 10] == b' '
            && bytes[i + 13] == b':'
            && bytes[i + 16] == b':'
        {
            if let Ok(cand) = std::str::from_utf8(&bytes[i..i + 19]) {
                if let Ok(ndt) = NaiveDateTime::parse_from_str(cand, "%Y-%m-%d %H:%M:%S") {
                    if let Some(dt) = Local.from_local_datetime(&ndt).single() {
                        best = Some((dt.timestamp(), cand.to_string()));
                    }
                }
            }
        }
    }
    best
}

fn build_http_client(custom_proxy: &str) -> Result<Client, String> {
    let mut builder = Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .connect_timeout(std::time::Duration::from_secs(10));
    let trimmed = custom_proxy.trim();
    if !trimmed.is_empty() {
        let proxy = Proxy::all(trimmed).map_err(|e| format!("代理格式错误: {e}"))?;
        builder = builder.proxy(proxy);
    }
    builder.build().map_err(|e| format!("初始化 HTTP 客户端失败: {e}"))
}

fn parse_wiki_dt(raw: &str) -> Option<DateTime<Local>> {
    let s = raw.trim();
    if s.is_empty() {
        return None;
    }
    for fmt in ["%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S", "%Y/%m/%d %H:%M"] {
        if let Ok(ndt) = NaiveDateTime::parse_from_str(s, fmt) {
            if let Some(dt) = Local.from_local_datetime(&ndt).single() {
                return Some(dt);
            }
        }
    }
    None
}

fn fmt_dt(dt: DateTime<Local>) -> String {
    dt.format("%Y-%m-%d %H:%M").to_string()
}

/// 根据官方锚点起止时间（周期长度 = anchor_end - anchor_start）推算当前所在周期
fn advance_repeat_cycle(
    id: &str,
    anchor_start_str: &str,
    anchor_end_str: &str,
    fallback_days: i64,
    now: DateTime<Local>,
) -> (DateTime<Local>, DateTime<Local>, String) {
    let base_s = parse_wiki_dt(anchor_start_str).unwrap_or_else(|| {
        let ndt = NaiveDateTime::parse_from_str("2024-05-13 05:00", "%Y-%m-%d %H:%M").unwrap();
        Local.from_local_datetime(&ndt).single().unwrap()
    });
    let base_e = parse_wiki_dt(anchor_end_str)
        .filter(|e| *e > base_s)
        .unwrap_or_else(|| base_s + Duration::days(fallback_days));
    let span_secs = (base_e.timestamp() - base_s.timestamp()).max(86400);
    let diff = now.timestamp() - base_s.timestamp();
    let cycles = if diff >= 0 {
        diff / span_secs
    } else {
        (diff - span_secs + 1) / span_secs
    };
    let cur_s = base_s + Duration::seconds(cycles * span_secs);
    let cur_e = cur_s + Duration::seconds(span_secs);
    let key = format!("pgr_{}_{}", id, cur_s.format("%Y-%m-%d"));
    (cur_s, cur_e, key)
}

/// 计算战双「纷争战区」当前周周期（周一 05:00 ~ 周日 18:00 进入结算）
fn compute_warzone_cycle(now: DateTime<Local>) -> (DateTime<Local>, DateTime<Local>, String, String) {
    let days_from_mon = now.weekday().num_days_from_monday() as i64;
    let mut mon = now.date_naive() - Duration::days(days_from_mon);
    if days_from_mon == 0 && now.hour() < 5 {
        mon -= Duration::days(7);
    }
    let mon_05 = Local
        .from_local_datetime(&mon.and_hms_opt(5, 0, 0).unwrap())
        .single()
        .unwrap();
    let sun_18 = Local
        .from_local_datetime(&(mon + Duration::days(6)).and_hms_opt(18, 0, 0).unwrap())
        .single()
        .unwrap();
    let next_mon_05 = mon_05 + Duration::days(7);

    if now < sun_18 {
        (
            mon_05,
            sun_18,
            format!("pgr_warzone_{}", mon.format("%Y-%m-%d")),
            "每周一 05:00 ~ 周日 18:00 结算".to_string(),
        )
    } else {
        (
            sun_18,
            next_mon_05,
            format!("pgr_warzone_{}_settle", mon.format("%Y-%m-%d")),
            "周日 18:00 已结算 · 下周一 05:00 开启新期".to_string(),
        )
    }
}

/// 获取当前「历战映射」周期的结束时间（优先使用已缓存的官方 Wiki 锚点，缺省回退官方 14 天 08:00 锚点）
pub fn resolve_current_clash_end(now: DateTime<Local>) -> DateTime<Local> {
    let state = load_pgr_calendar_state();
    let (anchor_s, anchor_e) = state
        .cached_snapshot
        .as_ref()
        .filter(|s| !s.clash_anchor_start.is_empty() && !s.clash_anchor_end.is_empty())
        .map(|s| (s.clash_anchor_start.as_str(), s.clash_anchor_end.as_str()))
        .unwrap_or(("2024-04-25 08:00", "2024-05-09 08:00"));
    let (_, cur_e, _) = advance_repeat_cycle("clash", anchor_s, anchor_e, 14, now);
    cur_e
}

fn compute_pgr_resets(now: DateTime<Local>) -> Vec<PgrResetItem> {
    let today_05 = Local
        .from_local_datetime(&now.date_naive().and_hms_opt(5, 0, 0).unwrap())
        .single()
        .unwrap();
    let next_daily = if now < today_05 {
        today_05
    } else {
        today_05 + Duration::days(1)
    };

    let days_from_mon = now.weekday().num_days_from_monday() as i64;
    let mut next_mon_date = now.date_naive() + Duration::days((7 - days_from_mon) % 7);
    if days_from_mon == 0 && now.hour() >= 5 {
        next_mon_date += Duration::days(7);
    }
    let next_weekly = Local
        .from_local_datetime(&next_mon_date.and_hms_opt(5, 0, 0).unwrap())
        .single()
        .unwrap();

    vec![
        PgrResetItem {
            id: "pgr_daily".to_string(),
            name: "每日日常刷新".to_string(),
            desc: "每天 05:00 · 每日任务、血清补给与宿舍委托".to_string(),
            next_reset_time: fmt_dt(next_daily),
            next_reset_unix: next_daily.timestamp(),
        },
        PgrResetItem {
            id: "pgr_weekly".to_string(),
            name: "每周周常刷新".to_string(),
            desc: "每周一 05:00 · 幻痛囚笼、纷争战区与周常任务".to_string(),
            next_reset_time: fmt_dt(next_weekly),
            next_reset_unix: next_weekly.timestamp(),
        },
    ]
}

fn extract_tab_date_range(tab: &Value) -> Option<(String, String)> {
    let arr = tab.pointer("/countDown/dateRange").and_then(Value::as_array)?;
    let s = arr.first().and_then(Value::as_str).unwrap_or("").trim();
    let e = arr.get(1).and_then(Value::as_str).unwrap_or("").trim();
    if !s.is_empty() && !e.is_empty() {
        return Some((s.to_string(), e.to_string()));
    }
    let r_arr = tab
        .pointer("/countDown/repeat/dataRanges/0/dataRange")
        .and_then(Value::as_array)?;
    let rs = r_arr.first().and_then(Value::as_str).unwrap_or("").trim();
    let re = r_arr.get(1).and_then(Value::as_str).unwrap_or("").trim();
    if !rs.is_empty() && !re.is_empty() {
        return Some((rs.to_string(), re.to_string()));
    }
    None
}

pub async fn fetch_pgr_wiki_snapshot(cfg: &AppConfig) -> Result<PgrWikiSnapshot, String> {
    let client = build_http_client(&cfg.custom_proxy)?;
    let resp = client
        .post(PGR_WIKI_HOMEPAGE_URL)
        .header("User-Agent", "Mozilla/5.0")
        .header("wiki_type", "2")
        .header("source", "h5")
        .send()
        .await
        .map_err(|e| format!("拉取战双官方 Wiki 失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("战双 Wiki 接口返回 HTTP {}", resp.status()));
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析战双 Wiki JSON 失败: {e}"))?;
    let mods = body
        .pointer("/data/contentJson/sideModules")
        .and_then(Value::as_array)
        .ok_or_else(|| "战双 Wiki 返回结构缺少 sideModules".to_string())?;

    let now = Local::now();
    let mut snap = PgrWikiSnapshot {
        fetched_at: now.format("%Y-%m-%d %H:%M:%S").to_string(),
        fetched_unix: now.timestamp(),
        ppc_anchor_start: "2024-05-13 05:00".to_string(),
        ppc_anchor_end: "2024-05-20 05:00".to_string(),
        clash_anchor_start: "2024-04-25 08:00".to_string(),
        clash_anchor_end: "2024-05-09 08:00".to_string(),
        norman_anchor_start: "2024-04-18 10:30".to_string(),
        norman_anchor_end: "2024-05-02 10:30".to_string(),
        ..Default::default()
    };

    for m in mods {
        let title = m.get("title").and_then(Value::as_str).unwrap_or("").trim();
        let mtype = m.get("type").and_then(Value::as_str).unwrap_or("");
        let content = m.get("content");

        if mtype == "events-side" && (title.contains("主题活动研发") || title.contains("降临池")) {
            if let Some(tabs) = content.and_then(|c| c.get("tabs")).and_then(Value::as_array) {
                if let Some(tab) = tabs.first() {
                    let (s_str, e_str) = extract_tab_date_range(tab).unwrap_or_default();
                    let s_dt = parse_wiki_dt(&s_str);
                    let e_dt = parse_wiki_dt(&e_str);
                    let mut images = Vec::new();
                    let mut entry_ids = Vec::new();
                    let mut link_url = String::new();
                    if let Some(imgs) = tab.get("imgs").and_then(Value::as_array) {
                        for im in imgs {
                            let url = im.get("img").and_then(Value::as_str).unwrap_or("").trim();
                            if !url.is_empty() {
                                images.push(url.to_string());
                            }
                            let eid = im
                                .pointer("/linkConfig/entryId")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .trim();
                            if !eid.is_empty() {
                                entry_ids.push(eid.to_string());
                            }
                            if link_url.is_empty() {
                                if let Some(lu) =
                                    im.pointer("/linkConfig/linkUrl").and_then(Value::as_str)
                                {
                                    if !lu.trim().is_empty() {
                                        link_url = lu.trim().to_string();
                                    }
                                }
                            }
                        }
                    }
                    let is_theme = title.contains("主题");
                    snap.banners.push(PgrBannerItem {
                        id: if is_theme {
                            "pgr_theme_pool".to_string()
                        } else {
                            "pgr_arrival_70".to_string()
                        },
                        title: title.to_string(),
                        subtitle: if is_theme {
                            "100% 当期 S 级泛用机体 UP".to_string()
                        } else {
                            "70% 轮换降临 UP · 三选一自选".to_string()
                        },
                        category: if is_theme {
                            "theme".to_string()
                        } else {
                            "arrival_70".to_string()
                        },
                        start_time: s_str,
                        end_time: e_str,
                        start_unix: s_dt.map(|d| d.timestamp()).unwrap_or(0),
                        end_unix: e_dt.map(|d| d.timestamp()).unwrap_or(0),
                        images,
                        entry_ids,
                        link_url,
                    });
                }
            }
        } else if mtype == "hot-content-side" && title.contains("热门活动") {
            if let Some(arr) = content.and_then(Value::as_array) {
                for (idx, item) in arr.iter().enumerate() {
                    let ev_title = item
                        .get("title")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    if ev_title.is_empty() {
                        continue;
                    }
                    let img = item
                        .get("contentUrl")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let link_url = item
                        .pointer("/linkConfig/linkUrl")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let entry_id = item
                        .pointer("/linkConfig/entryId")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let (s_str, e_str) = extract_tab_date_range(item).unwrap_or_default();
                    let s_unix = parse_wiki_dt(&s_str).map(|d| d.timestamp()).unwrap_or(0);
                    let e_unix = parse_wiki_dt(&e_str).map(|d| d.timestamp()).unwrap_or(0);

                    if snap.version_title.is_empty()
                        && (ev_title.contains("主线版本") || ev_title.contains("版本"))
                        && e_unix > 0
                    {
                        snap.version_title = ev_title.clone();
                        snap.version_cover = img.clone();
                        snap.version_start = s_str.clone();
                        snap.version_end = e_str.clone();
                        snap.version_start_unix = s_unix;
                        snap.version_end_unix = e_unix;
                    }

                    snap.events.push(PgrEventItem {
                        id: format!("pgr_ev_{idx}"),
                        title: ev_title,
                        start_time: s_str,
                        end_time: e_str,
                        start_unix: s_unix,
                        end_unix: e_unix,
                        image_url: img,
                        link_url,
                        wiki_entry_id: entry_id,
                    });
                }
            }
        } else if mtype == "events-side" && title.contains("幻痛囚笼") {
            if let Some(tabs) = content.and_then(|c| c.get("tabs")).and_then(Value::as_array) {
                for tab in tabs {
                    let tier_name = tab
                        .get("name")
                        .and_then(Value::as_str)
                        .unwrap_or("高级区")
                        .trim()
                        .to_string();
                    if let Some((s, e)) = extract_tab_date_range(tab) {
                        snap.ppc_anchor_start = s;
                        snap.ppc_anchor_end = e;
                    }
                    if let Some(imgs) = tab.get("imgs").and_then(Value::as_array) {
                        for im in imgs {
                            let url = im.get("img").and_then(Value::as_str).unwrap_or("").trim();
                            if !url.is_empty() {
                                snap.ppc_bosses.push(PgrBossIcon {
                                    img_url: url.to_string(),
                                    entry_id: im
                                        .pointer("/linkConfig/entryId")
                                        .and_then(Value::as_str)
                                        .unwrap_or("")
                                        .trim()
                                        .to_string(),
                                    tier: tier_name.clone(),
                                });
                            }
                        }
                    }
                }
            }
        } else if mtype == "events-side" && title.contains("历战映射") {
            if let Some(tabs) = content.and_then(|c| c.get("tabs")).and_then(Value::as_array) {
                if let Some(tab) = tabs.first() {
                    if let Some((s, e)) = extract_tab_date_range(tab) {
                        snap.clash_anchor_start = s;
                        snap.clash_anchor_end = e;
                    }
                    if let Some(img) = tab.pointer("/imgs/0/img").and_then(Value::as_str) {
                        snap.clash_cover = img.trim().to_string();
                    }
                    if let Some(it) = tab.pointer("/innerTabs/0") {
                        let b_name = it.get("name").and_then(Value::as_str).unwrap_or("").trim();
                        let b_desc = it
                            .get("description")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .trim();
                        if !b_name.is_empty() && b_name != "页签标题" {
                            snap.clash_buff_title = b_name.to_string();
                        }
                        if !b_desc.is_empty() {
                            snap.clash_buff_desc = b_desc.to_string();
                        }
                    }
                }
            }
        } else if mtype == "events-side" && title.contains("诺曼复兴战") {
            if let Some(tabs) = content.and_then(|c| c.get("tabs")).and_then(Value::as_array) {
                if let Some(tab) = tabs.first() {
                    if let Some((s, e)) = extract_tab_date_range(tab) {
                        snap.norman_anchor_start = s;
                        snap.norman_anchor_end = e;
                    }
                    if let Some(img) = tab.pointer("/imgs/0/img").and_then(Value::as_str) {
                        snap.norman_cover = img.trim().to_string();
                    }
                }
            }
        }
    }

    Ok(snap)
}

fn prune_pgr_expired_items(snap: &mut PgrWikiSnapshot, now_unix: i64) {
    let active_banners: Vec<PgrBannerItem> = snap
        .banners
        .iter()
        .filter(|b| b.end_unix == 0 || b.end_unix > now_unix)
        .cloned()
        .collect();
    if !active_banners.is_empty() {
        snap.banners = active_banners;
    }
    snap.events
        .retain(|ev| ev.end_unix == 0 || ev.end_unix > now_unix);
}

fn is_pgr_snapshot_stale(snap: &PgrWikiSnapshot, now_unix: i64) -> bool {
    if snap.version_end_unix > 0 && now_unix >= snap.version_end_unix {
        return true;
    }
    let has_expired_banner = snap
        .banners
        .iter()
        .any(|b| b.end_unix > 0 && now_unix >= b.end_unix);
    let has_expired_event = snap
        .events
        .iter()
        .any(|e| e.end_unix > 0 && now_unix >= e.end_unix);
    has_expired_banner || has_expired_event
}

fn assemble_pgr_calendar_response(
    state: &mut PgrCalendarState,
    mut snap: PgrWikiSnapshot,
    from_cache: bool,
    fetch_warning: Option<String>,
) -> PgrCalendarResponse {
    let now = Local::now();
    let now_unix = now.timestamp();
    prune_pgr_expired_items(&mut snap, now_unix);

    let (ppc_s, ppc_e, ppc_key) =
        advance_repeat_cycle("ppc", &snap.ppc_anchor_start, &snap.ppc_anchor_end, 7, now);
    let (wz_s, wz_e, wz_key, wz_sub) = compute_warzone_cycle(now);
    let (clash_s, clash_e, clash_key) = advance_repeat_cycle(
        "clash",
        &snap.clash_anchor_start,
        &snap.clash_anchor_end,
        14,
        now,
    );
    let (norman_s, norman_e, norman_key) = advance_repeat_cycle(
        "norman",
        &snap.norman_anchor_start,
        &snap.norman_anchor_end,
        14,
        now,
    );

    // 自动清理已过期的历史周期打卡记录，只保留当前周期
    let active_keys = [
        ppc_key.as_str(),
        wz_key.as_str(),
        clash_key.as_str(),
        norman_key.as_str(),
    ];
    let before = state.completed.len();
    state
        .completed
        .retain(|k, _| active_keys.iter().any(|ak| ak == k));
    if state.completed.len() != before {
        let _ = save_pgr_calendar_state(state);
    }

    let endgame_cycles = vec![
        PgrEndgameCycle {
            id: "ppc".to_string(),
            name: "幻痛囚笼".to_string(),
            subtitle: "每周一 05:00 刷新 · 3 位讨伐 BOSS".to_string(),
            cycle_key: ppc_key.clone(),
            start_time: fmt_dt(ppc_s),
            end_time: fmt_dt(ppc_e),
            start_unix: ppc_s.timestamp(),
            end_unix: ppc_e.timestamp(),
            buff_title: String::new(),
            buff_desc: String::new(),
            cover_url: String::new(),
            boss_icons: snap.ppc_bosses.clone(),
            completed_accounts: state.completed.get(&ppc_key).cloned().unwrap_or_default(),
        },
        PgrEndgameCycle {
            id: "warzone".to_string(),
            name: "纷争战区".to_string(),
            subtitle: wz_sub,
            cycle_key: wz_key.clone(),
            start_time: fmt_dt(wz_s),
            end_time: fmt_dt(wz_e),
            start_unix: wz_s.timestamp(),
            end_unix: wz_e.timestamp(),
            buff_title: String::new(),
            buff_desc: String::new(),
            cover_url: String::new(),
            boss_icons: Vec::new(),
            completed_accounts: state.completed.get(&wz_key).cloned().unwrap_or_default(),
        },
        PgrEndgameCycle {
            id: "clash".to_string(),
            name: "历战映射".to_string(),
            subtitle: "每 14 天周四 08:00 刷新".to_string(),
            cycle_key: clash_key.clone(),
            start_time: fmt_dt(clash_s),
            end_time: fmt_dt(clash_e),
            start_unix: clash_s.timestamp(),
            end_unix: clash_e.timestamp(),
            buff_title: snap.clash_buff_title.clone(),
            buff_desc: snap.clash_buff_desc.clone(),
            cover_url: snap.clash_cover.clone(),
            boss_icons: Vec::new(),
            completed_accounts: state.completed.get(&clash_key).cloned().unwrap_or_default(),
        },
        PgrEndgameCycle {
            id: "norman".to_string(),
            name: "诺曼复兴战".to_string(),
            subtitle: "每 14 天周四 10:30 刷新".to_string(),
            cycle_key: norman_key.clone(),
            start_time: fmt_dt(norman_s),
            end_time: fmt_dt(norman_e),
            start_unix: norman_s.timestamp(),
            end_unix: norman_e.timestamp(),
            buff_title: String::new(),
            buff_desc: String::new(),
            cover_url: snap.norman_cover.clone(),
            boss_icons: Vec::new(),
            completed_accounts: state.completed.get(&norman_key).cloned().unwrap_or_default(),
        },
    ];

    PgrCalendarResponse {
        snapshot: snap,
        endgame_cycles,
        resets: compute_pgr_resets(now),
        from_cache,
        fetch_warning,
    }
}

/// 获取战双官方日历与周期挑战（1 小时本地缓存，支持强制刷新）
pub async fn get_pgr_calendar_data(
    cfg: &AppConfig,
    force_refresh: bool,
) -> Result<PgrCalendarResponse, String> {
    let mut state = load_pgr_calendar_state();
    let now_unix = Local::now().timestamp();

    if !force_refresh {
        if let Some(cached) = state.cached_snapshot.clone() {
            if now_unix - cached.fetched_unix < 3600
                && !cached.events.is_empty()
                && !is_pgr_snapshot_stale(&cached, now_unix)
            {
                return Ok(assemble_pgr_calendar_response(
                    &mut state,
                    cached,
                    true,
                    None,
                ));
            }
        }
    }

    match fetch_pgr_wiki_snapshot(cfg).await {
        Ok(mut snap) => {
            prune_pgr_expired_items(&mut snap, now_unix);
            state.cached_snapshot = Some(snap.clone());
            let resp = assemble_pgr_calendar_response(&mut state, snap, false, None);
            let _ = save_pgr_calendar_state(&state);
            Ok(resp)
        }
        Err(err) => {
            if let Some(cached) = state.cached_snapshot.clone() {
                Ok(assemble_pgr_calendar_response(
                    &mut state,
                    cached,
                    true,
                    Some(format!("实时拉取失败，已展示上次本地缓存：{err}")),
                ))
            } else {
                Err(err)
            }
        }
    }
}

pub fn toggle_pgr_cycle_account_done(
    cycle_key: &str,
    account_key: &str,
) -> Result<Vec<String>, String> {
    let mut st = load_pgr_calendar_state();
    let entry = st.completed.entry(cycle_key.to_string()).or_default();
    if let Some(pos) = entry.iter().position(|k| k == account_key) {
        entry.remove(pos);
    } else {
        entry.push(account_key.to_string());
    }
    let updated = entry.clone();
    save_pgr_calendar_state(&st)?;
    Ok(updated)
}
