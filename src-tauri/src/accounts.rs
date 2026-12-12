use chrono::{DateTime, Local, TimeZone};
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use crate::config::{resolve_all_paths, AppConfig};
use crate::storage::{db_get_json, db_set_json};
use crate::gacha::{
    infer_region_and_label_from_uid, list_saved_accounts, read_log_text_auto_decrypt,
    rename_account as rename_gacha_account_file, scan_local_gacha_urls, server_label_from_id,
    GachaAccountSummary, ScannedGachaUrl,
};

/// 持久化保存在本地 `account_profiles.json` 中的账号档案
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SavedAccountProfile {
    pub account_key: String,
    pub uid: String,
    pub region: String, // "cn" | "global"
    pub server_id: String,
    pub server_label: String,
    #[serde(default)]
    pub role_name: String,
    #[serde(default)]
    pub role_level: Option<u32>,
    #[serde(default)]
    pub astrite_snapshot: Option<u64>,
    #[serde(default)]
    pub astrite_snapshot_time: String,
    #[serde(default)]
    pub alias: String,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub is_main: bool,
    #[serde(default)]
    pub sort_order: Option<i32>,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub channels_seen: Vec<String>,
    #[serde(default)]
    pub last_login_unix: u64,
    #[serde(default)]
    pub last_login_time: String,
    #[serde(default)]
    pub tower_season: Option<u32>,
    #[serde(default)]
    pub ship_tower_season: Option<u32>,
    #[serde(default)]
    pub title_count: usize,
    #[serde(default)]
    pub gacha_pool_opened: usize,
    #[serde(default)]
    pub gamepad_seconds: u64,
}

/// 返回前端「账号管理」页的聚合只读账号视图
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MachineAccountInfo {
    pub account_key: String,
    pub uid: String,
    pub region: String,
    pub server_id: String,
    pub server_label: String,
    pub game_id: String, // 预留多游戏扩展："wuwa"（后续可加 "pgr"）
    pub role_name: String,
    pub role_level: Option<u32>,
    pub alias: String,
    pub notes: String,
    pub pinned: bool,
    pub is_main: bool,
    pub sort_order: Option<i32>,
    pub hidden: bool,
    pub channels: Vec<String>, // ["cn", "wegame", "gp"]
    pub recently_logged_in_channels: Vec<String>,
    pub last_login_unix: u64,
    pub last_login_time: String,
    pub is_active: bool,
    pub astrite_snapshot: Option<u64>,
    pub astrite_snapshot_time: String,
    pub tower_season: Option<u32>,
    pub ship_tower_season: Option<u32>,
    pub title_count: usize,
    pub gacha_pool_opened: usize,
    pub gamepad_seconds: u64,
    pub gacha_archived: bool,
    pub gacha_summary: Option<GachaAccountSummary>,
    pub scanned_gacha_url: Option<ScannedGachaUrl>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MachineAccountsReport {
    pub accounts: Vec<MachineAccountInfo>,
    pub total_discovered: usize,
    pub active_count: usize,
    pub archived_gacha_count: usize,
    pub cn_count: usize,
    pub global_count: usize,
    pub scanned_at: String,
}

pub fn load_profiles_map() -> BTreeMap<String, SavedAccountProfile> {
    db_get_json::<BTreeMap<String, SavedAccountProfile>>("wuwa", "account_profiles")
        .unwrap_or_default()
}

/// 轻量只读返回已缓存的活跃账号名片（不重新扫描日志与 SQLite，供版本日历打卡毫秒级秒开）
pub fn list_cached_active_profiles() -> Vec<SavedAccountProfile> {
    let now_unix = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let sixty_days: u64 = 60 * 86400;
    let saved_gacha_keys: BTreeSet<String> = list_saved_accounts()
        .into_iter()
        .map(|s| s.account_key)
        .collect();

    let mut list: Vec<SavedAccountProfile> = load_profiles_map()
        .into_values()
        .filter(|p| {
            if p.hidden {
                return false;
            }
            let recent_60d =
                p.last_login_unix > 0 && now_unix.saturating_sub(p.last_login_unix) <= sixty_days;
            p.pinned
                || saved_gacha_keys.contains(&p.account_key)
                || !p.role_name.is_empty()
                || recent_60d
        })
        .collect();

    list.sort_by(|a, b| {
        a.sort_order
            .unwrap_or(i32::MAX)
            .cmp(&b.sort_order.unwrap_or(i32::MAX))
            .then_with(|| b.is_main.cmp(&a.is_main))
            .then_with(|| b.pinned.cmp(&a.pinned))
            .then_with(|| b.last_login_unix.cmp(&a.last_login_unix))
            .then_with(|| a.uid.cmp(&b.uid))
    });
    if !list.is_empty() && !list.iter().any(|p| p.is_main) {
        list[0].is_main = true;
    }
    list
}

pub fn save_profiles_map(map: &BTreeMap<String, SavedAccountProfile>) -> Result<(), String> {
    db_set_json("wuwa", "account_profiles", map)
}

pub fn sync_alias_to_profile(account_key: &str, alias: &str) {
    let mut map = load_profiles_map();
    if let Some(prof) = map.get_mut(account_key) {
        prof.alias = alias.trim().to_string();
        let _ = save_profiles_map(&map);
    }
}

pub fn update_account_profile_meta(
    account_key: &str,
    alias: Option<String>,
    pinned: Option<bool>,
    hidden: Option<bool>,
    notes: Option<String>,
    is_main: Option<bool>,
) -> Result<SavedAccountProfile, String> {
    let mut map = load_profiles_map();

    if is_main == Some(true) {
        for prof in map.values_mut() {
            prof.is_main = false;
        }
    }

    let entry = map
        .entry(account_key.to_string())
        .or_insert_with(|| {
            let (region, uid) = account_key
                .split_once('_')
                .map(|(r, u)| (r.to_string(), u.to_string()))
                .unwrap_or_else(|| ("cn".to_string(), account_key.to_string()));
            let (_, server_label) = infer_region_and_label_from_uid(&uid);
            SavedAccountProfile {
                account_key: account_key.to_string(),
                uid,
                region,
                server_label,
                ..Default::default()
            }
        });

    if let Some(a) = alias {
        let trimmed = a.trim().to_string();
        entry.alias = trimmed.clone();
        // 如果已有抽卡存档，双向同步备注名
        let _ = rename_gacha_account_file(account_key, &trimmed);
    }
    if let Some(p) = pinned {
        entry.pinned = p;
        if p {
            entry.hidden = false;
        }
    }
    if let Some(m) = is_main {
        entry.is_main = m;
        if m {
            entry.hidden = false;
        }
    }
    if let Some(h) = hidden {
        entry.hidden = h;
        if h {
            entry.pinned = false;
            entry.is_main = false;
        }
    }
    if let Some(n) = notes {
        entry.notes = n.trim().to_string();
    }

    let cloned = entry.clone();
    save_profiles_map(&map)?;
    Ok(cloned)
}

pub fn reorder_wuwa_accounts_order(ordered_keys: &[String]) -> Result<(), String> {
    let mut map = load_profiles_map();
    for (idx, key) in ordered_keys.iter().enumerate() {
        if let Some(prof) = map.get_mut(key) {
            prof.sort_order = Some(idx as i32);
        }
    }
    save_profiles_map(&map)
}

fn format_unix_secs(secs: u64) -> String {
    if secs == 0 {
        return String::new();
    }
    match Local.timestamp_opt(secs as i64, 0).single() {
        Some(dt) => dt.format("%Y-%m-%d %H:%M:%S").to_string(),
        None => String::new(),
    }
}

fn parse_uid_suffix(key: &str) -> Option<(&str, &str)> {
    let (prefix, suffix) = key.rsplit_once('_')?;
    if (8..=10).contains(&suffix.len()) && suffix.bytes().all(|b| b.is_ascii_digit()) {
        Some((prefix, suffix))
    } else {
        None
    }
}

fn count_kuro_map_or_array(raw: &str) -> usize {
    let Ok(val) = serde_json::from_str::<Value>(raw) else {
        return 0;
    };
    if let Some(arr) = val.as_array() {
        return arr.len();
    }
    if let Some(content) = val.get("Content").and_then(Value::as_array) {
        return content.len();
    }
    0
}

fn parse_u32_loose(raw: &str) -> Option<u32> {
    let t = raw.trim().trim_matches('"');
    t.parse::<f64>().ok().map(|f| f.max(0.0).round() as u32)
}

fn parse_u64_loose(raw: &str) -> Option<u64> {
    let t = raw.trim().trim_matches('"');
    t.parse::<f64>().ok().map(|f| f.max(0.0).round() as u64)
}

#[derive(Default)]
struct DbUidRecord {
    last_login_unix: u64,
    tower_season: Option<u32>,
    ship_tower_season: Option<u32>,
    title_count: usize,
    gacha_pool_opened: usize,
    gamepad_seconds: u64,
    is_recent: bool,
}

/// 以完全只读方式读取 LocalStorage.db（复制到临时快照后再打开，游戏运行中也不会争抢文件锁）
fn read_local_storage_db(db_path: &Path) -> HashMap<String, DbUidRecord> {
    let mut out: HashMap<String, DbUidRecord> = HashMap::new();
    if !db_path.is_file() {
        return out;
    }

    let tmp_path = std::env::temp_dir().join(format!(
        "kurohub_ls_ro_{}_{}.db",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    ));
    if fs::copy(db_path, &tmp_path).is_err() {
        return out;
    }

    if let Ok(conn) = Connection::open_with_flags(
        &tmp_path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    ) {
        if let Ok(mut stmt) = conn.prepare("SELECT key, value FROM LocalStorage") {
            let mut recent_uid: Option<String> = None;
            if let Ok(rows) = stmt.query_map([], |row| {
                let k: String = row.get(0)?;
                let v: String = row.get(1)?;
                Ok((k, v))
            }) {
                for row in rows.flatten() {
                    let (key, val) = row;
                    if key == "RecentlyLoginUID" {
                        let u = val.trim().trim_matches('"').to_string();
                        if !u.is_empty() && u.bytes().all(|b| b.is_ascii_digit()) {
                            recent_uid = Some(u);
                        }
                        continue;
                    }
                    let Some((prefix, uid)) = parse_uid_suffix(&key) else {
                        continue;
                    };
                    let rec = out.entry(uid.to_string()).or_default();
                    match prefix {
                        "LoginTime" => {
                            if let Some(secs) = parse_u64_loose(&val) {
                                if secs > rec.last_login_unix {
                                    rec.last_login_unix = secs;
                                }
                            }
                        }
                        "LoopTowerSeason" | "AdventrueTower" => {
                            if let Some(s) = parse_u32_loose(&val) {
                                rec.tower_season =
                                    Some(rec.tower_season.map_or(s, |old| old.max(s)));
                            }
                        }
                        "ShipTowerSeason" | "AdventrueShipTowerSeason" => {
                            if let Some(s) = parse_u32_loose(&val) {
                                rec.ship_tower_season =
                                    Some(rec.ship_tower_season.map_or(s, |old| old.max(s)));
                            }
                        }
                        "PlayerTitleRecord" => {
                            let c = count_kuro_map_or_array(&val);
                            if c > rec.title_count {
                                rec.title_count = c;
                            }
                        }
                        "GachaPoolOpenRecord" => {
                            let c = count_kuro_map_or_array(&val);
                            if c > rec.gacha_pool_opened {
                                rec.gacha_pool_opened = c;
                            }
                        }
                        "CumulativeGamepadTime" => {
                            if let Some(s) = parse_u64_loose(&val) {
                                if s > rec.gamepad_seconds {
                                    rec.gamepad_seconds = s;
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
            if let Some(ru) = recent_uid {
                out.entry(ru).or_default().is_recent = true;
            }
        }
    }

    let _ = fs::remove_file(&tmp_path);
    out
}

#[derive(Debug, Clone)]
pub struct LogRoleInfo {
    pub uid: String,
    pub role_name: String,
    pub role_level: Option<u32>,
    pub server_id: String,
    pub astrite_snapshot: Option<u64>,
    pub mtime_unix: u64,
    pub mtime_str: String,
}

/// 从已解密的 Client*.log 中提取 `[setRoleInfo] {...}` 的公开名片字段（绝不读取任何 token/凭据）
pub fn parse_set_role_info_from_text(
    text: &str,
    mtime_unix: u64,
    mtime_str: &str,
) -> Vec<LogRoleInfo> {
    let mut found = Vec::new();
    let marker = "[setRoleInfo]";
    for line in text.lines() {
        let Some(pos) = line.find(marker) else {
            continue;
        };
        let rest = &line[pos + marker.len()..];
        let Some(start) = rest.find('{') else {
            continue;
        };
        let Some(end) = rest.rfind('}') else {
            continue;
        };
        if end <= start {
            continue;
        }
        let Ok(obj) = serde_json::from_str::<Value>(&rest[start..=end]) else {
            continue;
        };
        let uid = obj
            .get("roleId")
            .and_then(|v| {
                v.as_str()
                    .map(|s| s.trim().to_string())
                    .or_else(|| v.as_u64().map(|n| n.to_string()))
            })
            .unwrap_or_default();
        if uid.is_empty() || !uid.bytes().all(|b| b.is_ascii_digit()) {
            continue;
        }
        let role_name = obj
            .get("roleName")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let role_level = obj.get("roleLevel").and_then(|v| {
            v.as_u64()
                .map(|n| n as u32)
                .or_else(|| v.as_str().and_then(|s| s.trim().parse::<u32>().ok()))
        });
        let server_id = obj
            .get("serverId")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let astrite_snapshot = obj.get("setBalanceLevelOne").and_then(|v| {
            v.as_u64()
                .or_else(|| v.as_str().and_then(|s| s.trim().parse::<u64>().ok()))
        });

        found.push(LogRoleInfo {
            uid,
            role_name,
            role_level,
            server_id,
            astrite_snapshot,
            mtime_unix,
            mtime_str: mtime_str.to_string(),
        });
    }
    found
}

fn scan_channel_role_infos(game_dir: &Path) -> HashMap<String, LogRoleInfo> {
    let mut best: HashMap<String, LogRoleInfo> = HashMap::new();
    let log_dir = game_dir.join("Client").join("Saved").join("Logs");
    let Ok(rd) = fs::read_dir(&log_dir) else {
        return best;
    };
    let mut files: Vec<(u64, PathBuf)> = Vec::new();
    for e in rd.flatten() {
        let p = e.path();
        if p.is_file() {
            let name = e.file_name().to_string_lossy().to_lowercase();
            if name.starts_with("client") && name.ends_with(".log") {
                let mtime = p
                    .metadata()
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                files.push((mtime, p));
            }
        }
    }
    files.sort_by(|a, b| b.0.cmp(&a.0));

    // 取最近 12 份日志，按新到旧扫描
    for (mtime_secs, path) in files.into_iter().take(12) {
        let Ok(text) = read_log_text_auto_decrypt(&path) else {
            continue;
        };
        let mtime_str = path
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .map(|t| {
                let dt: DateTime<Local> = t.into();
                dt.format("%Y-%m-%d %H:%M:%S").to_string()
            })
            .unwrap_or_default();
        // 同一份日志中后出现的更新
        for info in parse_set_role_info_from_text(&text, mtime_secs, &mtime_str)
            .into_iter()
            .rev()
        {
            let replace = match best.get(&info.uid) {
                None => true,
                Some(old) => info.mtime_unix > old.mtime_unix,
            };
            if replace {
                best.insert(info.uid.clone(), info);
            }
        }
    }
    best
}

fn infer_region_for_channel(channel_id: &str, uid: &str, server_id: &str) -> (String, String) {
    if channel_id == "gp" {
        let label = if !server_id.is_empty() {
            server_label_from_id("global", server_id)
        } else {
            let (_, lbl) = infer_region_and_label_from_uid(uid);
            if lbl == "国服" {
                "国际服".to_string()
            } else {
                lbl
            }
        };
        return ("global".to_string(), label);
    }
    if channel_id == "cn" || channel_id == "wegame" {
        return ("cn".to_string(), "国服".to_string());
    }
    let (reg, lbl) = infer_region_and_label_from_uid(uid);
    let label = if reg == "global" && !server_id.is_empty() {
        server_label_from_id("global", server_id)
    } else {
        lbl
    };
    (reg, label)
}

/// 综合扫描本机全部已配置渠道（只读 LocalStorage.db + 解密 Client*.log + 抽卡归档），持久化更新账号名片并返回完整视图
pub fn scan_machine_accounts(cfg: &AppConfig) -> MachineAccountsReport {
    let resolved = resolve_all_paths(cfg);
    let mut profiles = load_profiles_map();
    let mut profiles_dirty = false;

    let saved_gacha = list_saved_accounts();
    let gacha_by_key: HashMap<String, GachaAccountSummary> = saved_gacha
        .into_iter()
        .map(|s| (s.account_key.clone(), s))
        .collect();

    let scanned_urls = scan_local_gacha_urls(cfg);
    let url_by_key: HashMap<String, ScannedGachaUrl> = scanned_urls
        .into_iter()
        .map(|u| (format!("{}_{}", u.region, u.uid), u))
        .collect();

    let mut recent_channels_by_key: HashMap<String, BTreeSet<String>> = HashMap::new();

    let channels: Vec<(&str, Option<PathBuf>)> = vec![
        ("cn", resolved.cn_game_dir),
        ("wegame", resolved.wegame_game_dir),
        ("gp", resolved.gp_game_dir),
    ];

    for (cid, opt_dir) in channels {
        let Some(dir) = opt_dir else { continue };
        if !dir.is_dir() {
            continue;
        }

        // 1. 只读 LocalStorage.db
        let db_path = dir
            .join("Client")
            .join("Saved")
            .join("LocalStorage")
            .join("LocalStorage.db");
        let db_uids = read_local_storage_db(&db_path);
        for (uid, rec) in db_uids {
            let (region, server_label) = infer_region_for_channel(cid, &uid, "");
            let key = format!("{region}_{uid}");
            let prof = profiles
                .entry(key.clone())
                .or_insert_with(|| {
                    profiles_dirty = true;
                    SavedAccountProfile {
                        account_key: key.clone(),
                        uid: uid.clone(),
                        region: region.clone(),
                        server_label: server_label.clone(),
                        ..Default::default()
                    }
                });

            if !prof.channels_seen.iter().any(|c| c == cid) {
                prof.channels_seen.push(cid.to_string());
                profiles_dirty = true;
            }
            if rec.is_recent {
                recent_channels_by_key
                    .entry(key.clone())
                    .or_default()
                    .insert(cid.to_string());
            }
            if rec.last_login_unix > prof.last_login_unix {
                prof.last_login_unix = rec.last_login_unix;
                prof.last_login_time = format_unix_secs(rec.last_login_unix);
                profiles_dirty = true;
            }
            if let Some(ts) = rec.tower_season {
                if prof.tower_season.map_or(true, |old| ts > old) {
                    prof.tower_season = Some(ts);
                    profiles_dirty = true;
                }
            }
            if let Some(ss) = rec.ship_tower_season {
                if prof.ship_tower_season.map_or(true, |old| ss > old) {
                    prof.ship_tower_season = Some(ss);
                    profiles_dirty = true;
                }
            }
            if rec.title_count > prof.title_count {
                prof.title_count = rec.title_count;
                profiles_dirty = true;
            }
            if rec.gacha_pool_opened > prof.gacha_pool_opened {
                prof.gacha_pool_opened = rec.gacha_pool_opened;
                profiles_dirty = true;
            }
            if rec.gamepad_seconds > prof.gamepad_seconds {
                prof.gamepad_seconds = rec.gamepad_seconds;
                profiles_dirty = true;
            }
        }

        // 2. 自动解密 Client*.log 提取 roleName / roleLevel / serverId / 星声快照
        let log_roles = scan_channel_role_infos(&dir);
        for (uid, info) in log_roles {
            let (region, server_label) =
                infer_region_for_channel(cid, &uid, &info.server_id);
            let key = format!("{region}_{uid}");
            let prof = profiles
                .entry(key.clone())
                .or_insert_with(|| {
                    profiles_dirty = true;
                    SavedAccountProfile {
                        account_key: key.clone(),
                        uid: uid.clone(),
                        region: region.clone(),
                        server_label: server_label.clone(),
                        ..Default::default()
                    }
                });

            if !prof.channels_seen.iter().any(|c| c == cid) {
                prof.channels_seen.push(cid.to_string());
                profiles_dirty = true;
            }
            if !info.server_id.is_empty() && prof.server_id != info.server_id {
                prof.server_id = info.server_id.clone();
                prof.server_label = server_label;
                profiles_dirty = true;
            }
            if !info.role_name.is_empty() && prof.role_name != info.role_name {
                prof.role_name = info.role_name;
                profiles_dirty = true;
            }
            if let Some(lv) = info.role_level {
                if prof.role_level.map_or(true, |old| lv >= old) {
                    if prof.role_level != Some(lv) {
                        prof.role_level = Some(lv);
                        profiles_dirty = true;
                    }
                }
            }
            if let Some(bal) = info.astrite_snapshot {
                if info.mtime_str >= prof.astrite_snapshot_time {
                    if prof.astrite_snapshot != Some(bal)
                        || prof.astrite_snapshot_time != info.mtime_str
                    {
                        prof.astrite_snapshot = Some(bal);
                        prof.astrite_snapshot_time = info.mtime_str.clone();
                        profiles_dirty = true;
                    }
                }
            }
            if info.mtime_unix > prof.last_login_unix {
                prof.last_login_unix = info.mtime_unix;
                prof.last_login_time = info.mtime_str;
                profiles_dirty = true;
            }
        }
    }

    // 3. 把仅有抽卡归档的账号（例如通过 UIGF 导入或手动粘贴链接导入的国际服号）也并入账号维度
    for (key, gs) in &gacha_by_key {
        let prof = profiles.entry(key.clone()).or_insert_with(|| {
            profiles_dirty = true;
            SavedAccountProfile {
                account_key: key.clone(),
                uid: gs.uid.clone(),
                region: gs.region.clone(),
                server_label: gs.server_label.clone(),
                alias: gs.alias.clone(),
                ..Default::default()
            }
        });
        if prof.alias.is_empty() && !gs.alias.is_empty() {
            prof.alias = gs.alias.clone();
            profiles_dirty = true;
        }
        if !gs.source_channel.is_empty()
            && matches!(gs.source_channel.as_str(), "cn" | "wegame" | "gp")
            && !prof.channels_seen.iter().any(|c| c == &gs.source_channel)
        {
            prof.channels_seen.push(gs.source_channel.clone());
            profiles_dirty = true;
        }
    }

    // 4. 若本地扫到新抽卡链接但不在 DB/归档中，也纳入发现
    for (key, u) in &url_by_key {
        profiles.entry(key.clone()).or_insert_with(|| {
            profiles_dirty = true;
            SavedAccountProfile {
                account_key: key.clone(),
                uid: u.uid.clone(),
                region: u.region.clone(),
                server_id: u.server_id.clone(),
                server_label: u.server_label.clone(),
                channels_seen: vec![u.channel_id.clone()],
                ..Default::default()
            }
        });
    }

    if profiles_dirty {
        let _ = save_profiles_map(&profiles);
    }

    let now_unix = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let sixty_days: u64 = 60 * 86400;

    let mut accounts: Vec<MachineAccountInfo> = profiles
        .into_values()
        .map(|p| {
            let gacha_summary = gacha_by_key.get(&p.account_key).cloned();
            let gacha_archived = gacha_summary.is_some();
            let scanned_gacha_url = url_by_key.get(&p.account_key).cloned();
            let recently_logged_in_channels: Vec<String> = recent_channels_by_key
                .get(&p.account_key)
                .map(|s| s.iter().cloned().collect())
                .unwrap_or_default();

            let recent_60d = p.last_login_unix > 0
                && now_unix.saturating_sub(p.last_login_unix) <= sixty_days;
            let is_active = !p.hidden
                && (p.pinned
                    || gacha_archived
                    || !p.role_name.is_empty()
                    || !recently_logged_in_channels.is_empty()
                    || recent_60d);

            let effective_alias = if !p.alias.is_empty() {
                p.alias
            } else {
                gacha_summary
                    .as_ref()
                    .map(|g| g.alias.clone())
                    .unwrap_or_default()
            };

            let resolved_label = if !p.server_id.is_empty() {
                server_label_from_id(&p.region, &p.server_id)
            } else {
                p.server_label
            };

            MachineAccountInfo {
                account_key: p.account_key,
                uid: p.uid,
                region: p.region,
                server_id: p.server_id,
                server_label: resolved_label,
                game_id: "wuwa".to_string(),
                role_name: p.role_name,
                role_level: p.role_level,
                alias: effective_alias,
                notes: p.notes,
                pinned: p.pinned,
                is_main: p.is_main,
                sort_order: p.sort_order,
                hidden: p.hidden,
                channels: p.channels_seen,
                recently_logged_in_channels,
                last_login_unix: p.last_login_unix,
                last_login_time: p.last_login_time,
                is_active,
                astrite_snapshot: p.astrite_snapshot,
                astrite_snapshot_time: p.astrite_snapshot_time,
                tower_season: p.tower_season,
                ship_tower_season: p.ship_tower_season,
                title_count: p.title_count,
                gacha_pool_opened: p.gacha_pool_opened,
                gamepad_seconds: p.gamepad_seconds,
                gacha_archived,
                gacha_summary,
                scanned_gacha_url,
            }
        })
        .collect();

    accounts.sort_by(|a, b| {
        a.hidden
            .cmp(&b.hidden)
            .then_with(|| {
                a.sort_order
                    .unwrap_or(i32::MAX)
                    .cmp(&b.sort_order.unwrap_or(i32::MAX))
            })
            .then_with(|| b.is_main.cmp(&a.is_main))
            .then_with(|| b.pinned.cmp(&a.pinned))
            .then_with(|| b.gacha_archived.cmp(&a.gacha_archived))
            .then_with(|| b.last_login_unix.cmp(&a.last_login_unix))
            .then_with(|| a.uid.cmp(&b.uid))
    });

    // 若尚未指定主账号（或仅有一个常用账号），默认将首位常用账号设为主账号
    let has_active_main = accounts.iter().any(|a| a.is_active && a.is_main);
    if !has_active_main {
        if let Some(first_active) = accounts.iter_mut().find(|a| a.is_active) {
            first_active.is_main = true;
        }
    }

    let total_discovered = accounts.len();
    let active_count = accounts.iter().filter(|a| a.is_active).count();
    let archived_gacha_count = accounts.iter().filter(|a| a.gacha_archived).count();
    let cn_count = accounts.iter().filter(|a| a.region == "cn").count();
    let global_count = accounts.iter().filter(|a| a.region == "global").count();

    MachineAccountsReport {
        accounts,
        total_discovered,
        active_count,
        archived_gacha_count,
        cn_count,
        global_count,
        scanned_at: Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
    }
}
