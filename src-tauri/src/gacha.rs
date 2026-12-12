use chrono::Local;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use crate::config::{resolve_all_paths, AppConfig};
use crate::storage::{
    db_delete, db_get_json, db_list_gacha_keys, db_remove_gacha_key, db_save_gacha_key,
    db_set_json,
};
use crate::manifest::build_http_client;

pub const QUERY_POOL_TYPES: &[u32] = &[1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13];

const CN_GACHA_API: &str = "https://gmserver-api.aki-game2.com/gacha/record/query";
const GLOBAL_GACHA_API: &str = "https://gmserver-api.aki-game2.net/gacha/record/query";

/// 常驻 5★ 角色名称与官方 resourceId（用于角色活动池 50/50 歪率精确判定）
const STANDARD_5STAR_NAMES: &[&str] = &[
    "维里奈", "Verina", "ヴェリーナ", "벨리나",
    "安可", "Encore", "アンコ", "앙코",
    "卡卡罗", "Calcharo", "カカロ", "카카루",
    "鉴心", "Jianxin", "鑑心", "감심",
    "凌阳", "Lingyang", "凌陽", "능양",
];
const STANDARD_5STAR_IDS: &[i64] = &[1503, 1203, 1301, 1405, 1104];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GachaRecord {
    pub card_pool_type: u32,
    pub resource_id: i64,
    pub quality_level: u32,
    pub resource_type: String,
    pub name: String,
    pub count: u32,
    pub time: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GachaAccountData {
    pub account_key: String, // "{region}_{uid}"
    pub uid: String,
    pub region: String,       // "cn" | "global"
    pub server_id: String,
    pub server_label: String, // "国服" | "国际服 · 亚服" 等
    pub alias: String,        // 用户自定义备注，默认空
    pub source_channel: String,
    pub last_updated: String,
    /// key = card_pool_type，value 按时间从旧到新排列
    pub pools: BTreeMap<u32, Vec<GachaRecord>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecentFiveStarBadge {
    pub name: String,
    pub pity: usize,
    pub time: String,
    pub pool_type: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GachaAccountSummary {
    pub account_key: String,
    pub uid: String,
    pub region: String,
    pub server_label: String,
    pub alias: String,
    #[serde(default)]
    pub role_name: String,
    #[serde(default)]
    pub role_level: Option<u32>,
    pub source_channel: String,
    pub last_updated: String,
    pub total_pulls: usize,
    pub five_star_count: usize,
    pub avg_five_star_pity: f64,
    pub char_up_pity: usize,
    pub char_up_cap: usize,
    pub weapon_up_pity: usize,
    pub weapon_up_cap: usize,
    pub win_5050_rate: f64,
    pub total_5050_count: usize,
    pub recent_five_stars: Vec<RecentFiveStarBadge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScannedGachaUrl {
    pub channel_id: String,    // "cn" | "wegame" | "gp" | "manual"
    pub channel_label: String, // "国服官服" | "WeGame 国服" | "国际服 GP"
    pub uid: String,
    pub region: String, // "cn" | "global"
    pub server_id: String,
    pub server_label: String,
    pub card_pool_id: String,
    pub record_id: String,
    pub language_code: String,
    pub raw_url: String,
    pub source_file: String,
    pub file_mtime: String,
    pub file_mtime_unix: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FiveStarEntry {
    pub name: String,
    pub resource_id: i64,
    pub resource_type: String,
    pub pity: usize,
    pub time: String,
    /// "up_won" (小保底不歪) | "up_guaranteed" (大保底) | "off_banner" (歪常驻) | "normal" (非 50/50 池)
    pub outcome: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PoolAnalysis {
    pub pool_type: u32,
    pub pool_name: String,
    pub short_name: String,
    pub has_5050: bool,
    pub pity_cap: usize,
    pub total_pulls: usize,
    pub current_pity: usize,
    pub current_four_pity: usize,
    pub five_star_count: usize,
    pub four_star_count: usize,
    pub three_star_count: usize,
    pub five_star_rate: f64,
    pub four_star_rate: f64,
    pub avg_five_star_pity: f64,
    pub avg_up_five_star_pity: f64,
    pub up_five_star_count: usize,
    pub won_5050_count: usize,
    pub total_5050_count: usize,
    pub win_5050_rate: f64,
    /// 下一个 5★ 是否为大保底（仅 has_5050 池有效）
    pub next_is_guaranteed: bool,
    /// 按时间从新到旧排列的 5★ 出金清单
    pub five_stars: Vec<FiveStarEntry>,
    /// 按时间从新到旧排列的完整明细（前端筛选分页）
    pub records: Vec<GachaRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GachaAccountAnalysis {
    pub account_key: String,
    pub uid: String,
    pub region: String,
    pub server_label: String,
    pub alias: String,
    #[serde(default)]
    pub role_name: String,
    #[serde(default)]
    pub role_level: Option<u32>,
    pub source_channel: String,
    pub last_updated: String,
    pub total_pulls: usize,
    pub total_astrite: u64,
    pub total_five_stars: usize,
    pub total_four_stars: usize,
    pub overall_avg_pity: f64,
    pub overall_won_5050: usize,
    pub overall_total_5050: usize,
    pub overall_win_5050_rate: f64,
    pub overall_avg_up_pity: f64,
    pub overall_avg_four_pity: f64,
    pub luck_rank: String,
    pub luck_desc: String,
    pub pools: Vec<PoolAnalysis>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GachaFetchResult {
    pub account_key: String,
    pub uid: String,
    pub region: String,
    pub server_label: String,
    pub fetched_total: usize,
    pub newly_added: usize,
    pub total_saved: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GachaProgressEvent {
    pub stage: String,
    pub pool_name: String,
    pub current: usize,
    pub total: usize,
}

pub fn pool_meta(pool_type: u32) -> (&'static str, &'static str, bool, usize) {
    match pool_type {
        1 => ("角色活动唤取", "角色 UP", true, 80),
        2 => ("武器活动唤取", "武器 UP", false, 80),
        3 => ("角色常驻唤取", "常驻角色", false, 80),
        4 => ("武器常驻唤取", "常驻武器", false, 80),
        5 => ("新手唤取", "新手池", false, 50),
        6 => ("新手自选唤取", "新手自选", false, 80),
        8 => ("感恩定向唤取", "感恩回馈", false, 80),
        9 => ("新旅定向唤取", "新旅自选", false, 80),
        10 => ("联动角色唤取", "联动角色", true, 80),
        11 => ("联动武器唤取", "联动武器", false, 80),
        12 => ("忆旅角色唤取", "忆旅角色", true, 80),
        13 => ("忆旅武器唤取", "忆旅武器", false, 80),
        _ => ("特殊唤取", "特殊池", false, 80),
    }
}

pub fn server_label_from_id(region: &str, server_id: &str) -> String {
    if region == "cn" {
        return "国服".to_string();
    }
    let s = server_id.to_lowercase();
    if s.starts_with("86d52186") {
        "国际服 · 亚服".to_string()
    } else if s.starts_with("591d6af3") || s.starts_with("591d6427") {
        "国际服 · 美服".to_string()
    } else if s.starts_with("6eb2a235") {
        "国际服 · 欧服".to_string()
    } else if s.starts_with("10cd7254") {
        "国际服 · 东南亚".to_string()
    } else if s.starts_with("919752ae") {
        "国际服 · 港澳台".to_string()
    } else {
        "国际服".to_string()
    }
}

fn is_standard_5star(rec: &GachaRecord) -> bool {
    if STANDARD_5STAR_IDS.contains(&rec.resource_id) {
        return true;
    }
    STANDARD_5STAR_NAMES
        .iter()
        .any(|&n| rec.name.eq_ignore_ascii_case(n))
}

// ================= 1. 客户端加密日志解密与抽卡链接解析 =================

fn looks_like_plain_log_head(head: &[u8]) -> bool {
    let slice = if head.starts_with(&[0xEF, 0xBB, 0xBF]) {
        &head[3..]
    } else {
        head
    };
    slice.starts_with(b"[20") || slice.starts_with(b"Log file open")
}

/// 鸣潮 3.x Client.log 解密：跳过前 3 字节随机头，按字节奇偶异或 0xA5 / 0xEF
pub fn decrypt_client_log(data: &[u8]) -> Vec<u8> {
    if data.len() < 3 {
        return data.to_vec();
    }
    data[3..]
        .iter()
        .map(|&b| b ^ if (b & 1) == 1 { 0xA5 } else { 0xEF })
        .collect()
}

pub fn read_log_text_auto_decrypt(path: &Path) -> Result<String, String> {
    let raw = fs::read(path).map_err(|e| format!("读取日志失败 ({}): {e}", path.display()))?;
    let probe_len = raw.len().min(64);
    let plain = if looks_like_plain_log_head(&raw[..probe_len]) {
        raw
    } else {
        let dec_head = decrypt_client_log(&raw[..probe_len]);
        if looks_like_plain_log_head(&dec_head) {
            decrypt_client_log(&raw)
        } else {
            raw
        }
    };
    Ok(String::from_utf8_lossy(&plain).into_owned())
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn parse_gacha_url(
    raw_url: &str,
    channel_id: &str,
    channel_label: &str,
    source_file: &str,
    file_mtime: &str,
    file_mtime_unix: u64,
) -> Option<ScannedGachaUrl> {
    let unescaped = raw_url
        .trim()
        .trim_matches(|c| c == '"' || c == '\'' || c == '<' || c == '>')
        .replace("\\u0026", "&")
        .replace("\\u003d", "=")
        .replace("\\u003f", "?")
        .replace("\\/", "/");
    let cleaned = unescaped.as_str();
    if !cleaned.contains("aki/gacha/index.html") {
        return None;
    }

    // 参数通常位于 `#/record?svr_id=...` 或 `?svr_id=...`
    let query_part = cleaned
        .split_once('#')
        .and_then(|(_, frag)| frag.split_once('?').map(|(_, q)| q))
        .or_else(|| cleaned.split_once('?').map(|(_, q)| q))?;

    let mut params: HashMap<String, String> = HashMap::new();
    for pair in query_part.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            params.insert(k.to_string(), percent_decode(v));
        }
    }

    let uid = params.get("player_id")?.trim().to_string();
    let server_id = params.get("svr_id")?.trim().to_string();
    let record_id = params.get("record_id")?.trim().to_string();
    let card_pool_id = params
        .get("resources_id")
        .or_else(|| params.get("gacha_id"))
        .cloned()
        .unwrap_or_default()
        .trim()
        .to_string();

    if uid.is_empty() || server_id.is_empty() || record_id.is_empty() {
        return None;
    }

    let lower = cleaned.to_lowercase();
    let svr_area = params
        .get("svr_area")
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    let region = if svr_area == "global"
        || svr_area == "oversea"
        || lower.contains("oversea")
        || lower.contains(".aki-game.net")
        || lower.contains(".aki-game2.net")
    {
        "global".to_string()
    } else {
        "cn".to_string()
    };

    let language_code = params
        .get("lang")
        .cloned()
        .unwrap_or_else(|| "zh-Hans".to_string());
    let server_label = server_label_from_id(&region, &server_id);

    Some(ScannedGachaUrl {
        channel_id: channel_id.to_string(),
        channel_label: channel_label.to_string(),
        uid,
        region,
        server_id,
        server_label,
        card_pool_id,
        record_id,
        language_code,
        raw_url: cleaned.to_string(),
        source_file: source_file.to_string(),
        file_mtime: file_mtime.to_string(),
        file_mtime_unix,
    })
}

fn extract_gacha_urls_from_text(text: &str) -> Vec<String> {
    let mut urls = Vec::new();
    let marker = "aki/gacha/index.html";
    let mut search_from = 0usize;
    while let Some(rel_pos) = text[search_from..].find(marker) {
        let abs_pos = search_from + rel_pos;
        // 向前回溯寻找 https:// 或 http://
        let back_slice = &text[abs_pos.saturating_sub(128)..abs_pos];
        if let Some(http_rel) = back_slice.rfind("http") {
            let start = abs_pos.saturating_sub(128) + http_rel;
            let rest = &text[start..];
            let end = rest
                .find(|c: char| {
                    c.is_whitespace() || c == '"' || c == '\'' || c == '<' || c == '>' || c == ','
                })
                .unwrap_or(rest.len());
            let candidate = &rest[..end];
            if candidate.starts_with("http://") || candidate.starts_with("https://") {
                urls.push(candidate.to_string());
            }
        }
        search_from = abs_pos + marker.len();
    }
    urls
}

fn collect_channel_log_candidates(game_dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<(u64, PathBuf)> = Vec::new();

    // 1. Client/Saved/Logs/Client*.log（3.x 主要写入点，含加密日志）
    let log_dir = game_dir.join("Client").join("Saved").join("Logs");
    if let Ok(rd) = fs::read_dir(&log_dir) {
        let mut client_logs: Vec<(u64, PathBuf)> = Vec::new();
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
                    client_logs.push((mtime, p));
                }
            }
        }
        client_logs.sort_by(|a, b| b.0.cmp(&a.0));
        files.extend(client_logs.into_iter().take(8));
    }

    // 2. ThirdParty WebView debug.log（国服 KrPcSdk_Mainland & 国际服 KrPcSdk_Global）
    for sdk in ["KrPcSdk_Mainland", "KrPcSdk_Global"] {
        for sub in [
            "KRSDKRes\\KRSDKWebView\\debug.log",
            "KRSDKRes\\KRSDKWebView\\log\\debug.log",
            "KRSDKRes\\KRSDKWebViewOSR\\debug.log",
        ] {
            let p = game_dir
                .join("Client")
                .join("Binaries")
                .join("Win64")
                .join("ThirdParty")
                .join(sdk)
                .join(sub);
            if p.is_file() {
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
    files.into_iter().map(|(_, p)| p).collect()
}

/// 扫描全部已配置渠道（国服、WeGame、Google Play 国际服）的本地日志，提取最新抽卡链接（按账号去重）
pub fn scan_local_gacha_urls(cfg: &AppConfig) -> Vec<ScannedGachaUrl> {
    let resolved = resolve_all_paths(cfg);
    let targets: Vec<(&str, &str, Option<PathBuf>)> = vec![
        ("cn", "国服官服", resolved.cn_game_dir),
        ("wegame", "WeGame 国服", resolved.wegame_game_dir),
        ("gp", "国际服 GP", resolved.gp_game_dir),
    ];

    let mut best_by_account: HashMap<String, ScannedGachaUrl> = HashMap::new();

    for (cid, clabel, opt_dir) in targets {
        let Some(dir) = opt_dir else { continue };
        if !dir.is_dir() {
            continue;
        }
        for log_file in collect_channel_log_candidates(&dir) {
            let Ok(text) = read_log_text_auto_decrypt(&log_file) else {
                continue;
            };
            let urls = extract_gacha_urls_from_text(&text);
            if urls.is_empty() {
                continue;
            }
            let mtime_secs = log_file
                .metadata()
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let mtime_str = log_file
                .metadata()
                .and_then(|m| m.modified())
                .ok()
                .map(|t| {
                    let dt: chrono::DateTime<Local> = t.into();
                    dt.format("%Y-%m-%d %H:%M:%S").to_string()
                })
                .unwrap_or_default();

            let fname = log_file
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();

            // 同一文件内取最后出现的记录（最新 token）
            for u in urls.into_iter().rev() {
                if let Some(parsed) =
                    parse_gacha_url(&u, cid, clabel, &fname, &mtime_str, mtime_secs)
                {
                    let key = format!("{}_{}", parsed.region, parsed.uid);
                    let replace = match best_by_account.get(&key) {
                        None => true,
                        Some(old) => parsed.file_mtime_unix > old.file_mtime_unix,
                    };
                    if replace {
                        best_by_account.insert(key, parsed);
                    }
                }
            }
        }
    }

    let mut list: Vec<ScannedGachaUrl> = best_by_account.into_values().collect();
    list.sort_by(|a, b| b.file_mtime_unix.cmp(&a.file_mtime_unix));
    list
}

// ================= 2. 账号本地持久化与无损增量合并 =================

fn sanitize_gacha_key(account_key: &str) -> String {
    account_key
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect()
}

pub fn load_account(account_key: &str) -> Result<GachaAccountData, String> {
    let safe = sanitize_gacha_key(account_key);
    db_get_json::<GachaAccountData>("gacha_acc", &safe)
        .ok_or_else(|| format!("未找到账号抽卡存档 ({account_key})"))
}

pub fn save_account(data: &GachaAccountData) -> Result<(), String> {
    let safe = sanitize_gacha_key(&data.account_key);
    db_set_json("gacha_acc", &safe, data)?;
    db_save_gacha_key(&safe)?;
    Ok(())
}

pub fn summarize_account(acc: &GachaAccountData) -> GachaAccountSummary {
    let rep = analyze_account(acc);
    let char_pool = rep.pools.iter().find(|p| p.pool_type == 1);
    let weapon_pool = rep.pools.iter().find(|p| p.pool_type == 2);

    // 汇总全卡池 5★ 按时间从新到旧取最近 3 金（保留同秒内倒序）
    let mut all_fives: Vec<(String, usize, RecentFiveStarBadge)> = Vec::new();
    for p in &rep.pools {
        for (idx, fs_entry) in p.five_stars.iter().enumerate() {
            all_fives.push((
                fs_entry.time.clone(),
                idx,
                RecentFiveStarBadge {
                    name: fs_entry.name.clone(),
                    pity: fs_entry.pity,
                    time: fs_entry.time.clone(),
                    pool_type: p.pool_type,
                },
            ));
        }
    }
    all_fives.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    let recent_five_stars = all_fives.into_iter().take(3).map(|(_, _, b)| b).collect();

    GachaAccountSummary {
        account_key: acc.account_key.clone(),
        uid: acc.uid.clone(),
        region: acc.region.clone(),
        server_label: rep.server_label,
        alias: rep.alias,
        role_name: rep.role_name,
        role_level: rep.role_level,
        source_channel: acc.source_channel.clone(),
        last_updated: acc.last_updated.clone(),
        total_pulls: rep.total_pulls,
        five_star_count: rep.total_five_stars,
        avg_five_star_pity: rep.overall_avg_pity,
        char_up_pity: char_pool.map(|p| p.current_pity).unwrap_or(0),
        char_up_cap: char_pool.map(|p| p.pity_cap).unwrap_or(80),
        weapon_up_pity: weapon_pool.map(|p| p.current_pity).unwrap_or(0),
        weapon_up_cap: weapon_pool.map(|p| p.pity_cap).unwrap_or(80),
        win_5050_rate: rep.overall_win_5050_rate,
        total_5050_count: rep.overall_total_5050,
        recent_five_stars,
    }
}

pub fn list_saved_accounts() -> Vec<GachaAccountSummary> {
    let mut out = Vec::new();
    for key in db_list_gacha_keys() {
        if let Some(acc) = db_get_json::<GachaAccountData>("gacha_acc", &key) {
            out.push(summarize_account(&acc));
        }
    }
    let profiles = crate::accounts::load_profiles_map();
    out.sort_by(|a, b| {
        let pa = profiles.get(&a.account_key);
        let pb = profiles.get(&b.account_key);
        let sa = pa.and_then(|p| p.sort_order).unwrap_or(i32::MAX);
        let sb = pb.and_then(|p| p.sort_order).unwrap_or(i32::MAX);
        let ma = pa.map(|p| p.is_main).unwrap_or(false);
        let mb = pb.map(|p| p.is_main).unwrap_or(false);
        let pia = pa.map(|p| p.pinned).unwrap_or(false);
        let pib = pb.map(|p| p.pinned).unwrap_or(false);
        sa.cmp(&sb)
            .then_with(|| mb.cmp(&ma))
            .then_with(|| pib.cmp(&pia))
            .then_with(|| b.last_updated.cmp(&a.last_updated))
    });
    out
}

pub fn rename_account(account_key: &str, alias: &str) -> Result<(), String> {
    let mut acc = load_account(account_key)?;
    acc.alias = alias.trim().to_string();
    save_account(&acc)?;
    crate::accounts::sync_alias_to_profile(account_key, alias);
    Ok(())
}

pub fn delete_account(account_key: &str) -> Result<(), String> {
    let safe = sanitize_gacha_key(account_key);
    db_delete("gacha_acc", &safe)?;
    db_remove_gacha_key(&safe)?;
    Ok(())
}

fn record_sig(r: &GachaRecord) -> (&str, i64, u32, &str) {
    (&r.time, r.resource_id, r.quality_level, &r.name)
}

/// 无损增量合并：两条列表均为从旧到新顺序（支持同秒 10 连精确去重，永久保留超过 6 个月的旧历史）
pub fn merge_pool_records(existing: &[GachaRecord], incoming: &[GachaRecord]) -> (Vec<GachaRecord>, usize) {
    if incoming.is_empty() {
        return (existing.to_vec(), 0);
    }
    if existing.is_empty() {
        return (incoming.to_vec(), incoming.len());
    }

    let first_inc_time = &incoming[0].time;
    let last_ext_time = &existing[existing.len() - 1].time;

    // 情况 1：新数据完全晚于旧数据（无时间重叠，直接追加）
    if first_inc_time > last_ext_time {
        let mut merged = existing.to_vec();
        merged.extend_from_slice(incoming);
        return (merged, incoming.len());
    }

    // 情况 2：存在重叠窗口——找到 existing 中时间 >= first_inc_time 的最长重叠前缀
    // 优先做精确尾-头重叠匹配（保证十连同秒顺序 100% 精确）
    let max_overlap = existing.len().min(incoming.len());
    for k in (1..=max_overlap).rev() {
        let tail_matches = existing[existing.len() - k..]
            .iter()
            .zip(incoming[..k].iter())
            .all(|(a, b)| record_sig(a) == record_sig(b));
        if tail_matches {
            let new_items = &incoming[k..];
            let mut merged = existing.to_vec();
            merged.extend_from_slice(new_items);
            return (merged, new_items.len());
        }
    }

    // 情况 3：incoming 完整包含在 existing 内部（或旧记录比新记录更新）
    if incoming.len() <= existing.len() {
        for start in 0..=(existing.len() - incoming.len()) {
            let sub_matches = existing[start..start + incoming.len()]
                .iter()
                .zip(incoming.iter())
                .all(|(a, b)| record_sig(a) == record_sig(b));
            if sub_matches {
                return (existing.to_vec(), 0);
            }
        }
    }

    // 情况 4：按秒分桶合并（兜底：保留 existing 全部早于 first_inc_time 的记录，并对重叠秒按 incoming 覆盖，再保留 existing 更晚的记录）
    let last_inc_time = &incoming[incoming.len() - 1].time;
    let mut merged = Vec::new();
    for r in existing {
        if &r.time < first_inc_time {
            merged.push(r.clone());
        }
    }
    let before_count = existing.len();
    merged.extend_from_slice(incoming);
    for r in existing {
        if &r.time > last_inc_time {
            merged.push(r.clone());
        }
    }
    let added = merged.len().saturating_sub(before_count);
    (merged, added)
}

// ================= 3. 拉取库洛官方抽卡接口 =================

pub async fn fetch_and_save_gacha<F>(
    cfg: &AppConfig,
    source: &ScannedGachaUrl,
    mut on_progress: F,
) -> Result<GachaFetchResult, String>
where
    F: FnMut(GachaProgressEvent),
{
    let client = build_http_client(&cfg.custom_proxy)?;
    let api_url = if source.region == "global" {
        GLOBAL_GACHA_API
    } else {
        CN_GACHA_API
    };

    let account_key = format!("{}_{}", source.region, source.uid);
    let mut account = load_account(&account_key).unwrap_or_else(|_| GachaAccountData {
        account_key: account_key.clone(),
        uid: source.uid.clone(),
        region: source.region.clone(),
        server_id: source.server_id.clone(),
        server_label: source.server_label.clone(),
        alias: String::new(),
        source_channel: source.channel_id.clone(),
        last_updated: String::new(),
        pools: BTreeMap::new(),
    });

    let total_pools = QUERY_POOL_TYPES.len();
    let mut fetched_total = 0usize;
    let mut newly_added = 0usize;
    let mut any_success = false;
    let mut last_api_err = String::new();

    for (idx, &pool_type) in QUERY_POOL_TYPES.iter().enumerate() {
        let (pool_name, _, _, _) = pool_meta(pool_type);
        on_progress(GachaProgressEvent {
            stage: format!("正在拉取 {pool_name} ..."),
            pool_name: pool_name.to_string(),
            current: idx + 1,
            total: total_pools,
        });

        let payload = json!({
            "playerId": source.uid,
            "cardPoolId": source.card_pool_id,
            "cardPoolType": pool_type,
            "serverId": source.server_id,
            "languageCode": source.language_code,
            "recordId": source.record_id,
        });

        let resp = client
            .post(api_url)
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("请求库洛抽卡接口失败（{pool_name}）: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("库洛抽卡接口返回 HTTP {}", resp.status()));
        }

        let body: Value = resp
            .json()
            .await
            .map_err(|e| format!("解析抽卡接口响应失败: {e}"))?;

        let code = body.get("code").and_then(Value::as_i64).unwrap_or(-1);
        if code != 0 {
            let msg = body
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("未知错误");
            last_api_err = format!("接口返回错误 (code={code}): {msg}");
            // 如果首个主池就报错，说明链接 token 已过期或无效，立即中止给出清晰指引
            if pool_type == 1 {
                return Err(format!(
                    "抽卡链接已过期或无效（{msg}）。请先进入对应服务器的游戏，打开「唤取 → 唤取记录」翻看一页，再回来点击「扫描本地日志并同步」。"
                ));
            }
            continue;
        }

        any_success = true;
        let arr = body
            .get("data")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();

        if !arr.is_empty() {
            // API 返回顺序为从新到旧，反转为从旧到新后合并
            let mut chronological: Vec<GachaRecord> = arr
                .into_iter()
                .rev()
                .filter_map(|item| {
                    let name = item.get("name")?.as_str()?.to_string();
                    let time = item.get("time")?.as_str()?.to_string();
                    let quality_level = item.get("qualityLevel")?.as_u64()? as u32;
                    let resource_id = item
                        .get("resourceId")
                        .and_then(|v| {
                            v.as_i64()
                                .or_else(|| v.as_str().and_then(|s| s.parse::<i64>().ok()))
                        })
                        .unwrap_or(0);
                    let resource_type = item
                        .get("resourceType")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    let count = item.get("count").and_then(Value::as_u64).unwrap_or(1) as u32;
                    Some(GachaRecord {
                        card_pool_type: pool_type,
                        resource_id,
                        quality_level,
                        resource_type,
                        name,
                        count,
                        time,
                    })
                })
                .collect();

            // 确保非空再合并
            if !chronological.is_empty() {
                fetched_total += chronological.len();
                let existing = account.pools.get(&pool_type).cloned().unwrap_or_default();
                let (merged, added) = merge_pool_records(&existing, &chronological);
                newly_added += added;
                account.pools.insert(pool_type, merged);
                chronological.clear();
            }
        }

        tokio::time::sleep(std::time::Duration::from_millis(120)).await;
    }

    if !any_success {
        return Err(if last_api_err.is_empty() {
            "未能拉取到任何抽卡记录，请确认链接有效".to_string()
        } else {
            last_api_err
        });
    }

    account.server_id = source.server_id.clone();
    account.server_label = source.server_label.clone();
    account.source_channel = source.channel_id.clone();
    account.last_updated = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    save_account(&account)?;

    let total_saved: usize = account.pools.values().map(|v| v.len()).sum();
    Ok(GachaFetchResult {
        account_key: account.account_key,
        uid: account.uid,
        region: account.region,
        server_label: account.server_label,
        fetched_total,
        newly_added,
        total_saved,
        message: format!(
            "UID {}（{}）同步完成：本次拉取 {} 条，新增归档 {} 条，本地累计保存 {} 条。",
            source.uid, source.server_label, fetched_total, newly_added, total_saved
        ),
    })
}

// ================= 4. 抽卡统计与保底/歪率分析 =================

pub fn analyze_account(account: &GachaAccountData) -> GachaAccountAnalysis {
    let mut pools_out = Vec::new();
    let mut total_pulls = 0usize;
    let mut total_five_stars = 0usize;
    let mut total_four_stars = 0usize;
    let mut five_star_pity_sum = 0usize;
    let mut five_star_pity_cnt = 0usize;
    let mut all_five_pity_sum = 0usize;
    let mut all_five_pity_cnt = 0usize;
    let mut overall_won_5050 = 0usize;
    let mut overall_total_5050 = 0usize;
    let mut overall_up_pity_sum = 0usize;
    let mut overall_up_five_cnt = 0usize;

    // 始终展示核心 4 池（1,2,3,4）+ 任何已有记录的特殊池
    let mut pool_ids: Vec<u32> = vec![1, 2, 3, 4];
    for &k in account.pools.keys() {
        if !pool_ids.contains(&k) {
            pool_ids.push(k);
        }
    }

    for pool_type in pool_ids {
        let recs = account.pools.get(&pool_type).cloned().unwrap_or_default();
        let (pool_name, short_name, has_5050, pity_cap) = pool_meta(pool_type);
        let p_total = recs.len();
        total_pulls += p_total;

        let mut cur_pity = 0usize;
        let mut cur_four_pity = 0usize;
        let mut five_count = 0usize;
        let mut four_count = 0usize;
        let mut three_count = 0usize;
        let mut five_stars = Vec::new();

        let mut next_guaranteed = false;
        let mut up_five_count = 0usize;
        let mut won_5050 = 0usize;
        let mut total_5050 = 0usize;
        let mut pool_pity_sum = 0usize;
        let mut up_pity_acc = 0usize;
        let mut up_pity_sum = 0usize;

        for r in &recs {
            cur_pity += 1;
            cur_four_pity += 1;
            up_pity_acc += 1;

            if r.quality_level == 5 {
                five_count += 1;
                pool_pity_sum += cur_pity;
                all_five_pity_sum += cur_pity;
                all_five_pity_cnt += 1;
                if pity_cap == 80 {
                    five_star_pity_sum += cur_pity;
                    five_star_pity_cnt += 1;
                }

                let outcome = if has_5050 {
                    if is_standard_5star(r) {
                        total_5050 += 1;
                        next_guaranteed = true;
                        "off_banner"
                    } else if next_guaranteed {
                        up_five_count += 1;
                        up_pity_sum += up_pity_acc;
                        up_pity_acc = 0;
                        next_guaranteed = false;
                        "up_guaranteed"
                    } else {
                        total_5050 += 1;
                        won_5050 += 1;
                        up_five_count += 1;
                        up_pity_sum += up_pity_acc;
                        up_pity_acc = 0;
                        "up_won"
                    }
                } else {
                    up_five_count += 1;
                    up_pity_sum += up_pity_acc;
                    up_pity_acc = 0;
                    "normal"
                };

                five_stars.push(FiveStarEntry {
                    name: r.name.clone(),
                    resource_id: r.resource_id,
                    resource_type: r.resource_type.clone(),
                    pity: cur_pity,
                    time: r.time.clone(),
                    outcome: outcome.to_string(),
                });
                cur_pity = 0;
                cur_four_pity = 0;
            } else if r.quality_level == 4 {
                four_count += 1;
                cur_four_pity = 0;
            } else {
                three_count += 1;
            }
        }

        total_five_stars += five_count;
        total_four_stars += four_count;
        if has_5050 {
            overall_won_5050 += won_5050;
            overall_total_5050 += total_5050;
            overall_up_pity_sum += up_pity_sum;
            overall_up_five_cnt += up_five_count;
        }

        let five_rate = if p_total > 0 {
            (five_count as f64 / p_total as f64) * 100.0
        } else {
            0.0
        };
        let four_rate = if p_total > 0 {
            (four_count as f64 / p_total as f64) * 100.0
        } else {
            0.0
        };
        let avg_five_pity = if five_count > 0 {
            pool_pity_sum as f64 / five_count as f64
        } else {
            0.0
        };
        let avg_up_pity = if up_five_count > 0 {
            up_pity_sum as f64 / up_five_count as f64
        } else {
            0.0
        };
        let win_5050_rate = if total_5050 > 0 {
            (won_5050 as f64 / total_5050 as f64) * 100.0
        } else {
            0.0
        };

        five_stars.reverse();
        let mut records_desc = recs;
        records_desc.reverse();

        pools_out.push(PoolAnalysis {
            pool_type,
            pool_name: pool_name.to_string(),
            short_name: short_name.to_string(),
            has_5050,
            pity_cap,
            total_pulls: p_total,
            current_pity: cur_pity,
            current_four_pity: cur_four_pity,
            five_star_count: five_count,
            four_star_count: four_count,
            three_star_count: three_count,
            five_star_rate: five_rate,
            four_star_rate: four_rate,
            avg_five_star_pity: avg_five_pity,
            avg_up_five_star_pity: avg_up_pity,
            up_five_star_count: up_five_count,
            won_5050_count: won_5050,
            total_5050_count: total_5050,
            win_5050_rate,
            next_is_guaranteed: has_5050 && next_guaranteed,
            five_stars,
            records: records_desc,
        });
    }

    let overall_avg_pity = if five_star_pity_cnt > 0 {
        five_star_pity_sum as f64 / five_star_pity_cnt as f64
    } else if all_five_pity_cnt > 0 {
        all_five_pity_sum as f64 / all_five_pity_cnt as f64
    } else {
        0.0
    };
    let overall_win_5050_rate = if overall_total_5050 > 0 {
        (overall_won_5050 as f64 / overall_total_5050 as f64) * 100.0
    } else {
        0.0
    };
    let overall_avg_up_pity = if overall_up_five_cnt > 0 {
        overall_up_pity_sum as f64 / overall_up_five_cnt as f64
    } else {
        0.0
    };
    let overall_avg_four_pity = if total_four_stars > 0 {
        total_pulls as f64 / total_four_stars as f64
    } else {
        0.0
    };

    let (luck_rank, luck_desc) = if all_five_pity_cnt == 0 {
        ("暂无出金", "累计 5★ 出金后自动生成欧非评级")
    } else if overall_avg_pity <= 42.0 {
        ("欧皇降临", "平均出金远低于期望，手气逆天！")
    } else if overall_avg_pity <= 54.0 {
        ("优于期望", "整体出金效率优于鸣潮 54 抽理论期望")
    } else if overall_avg_pity <= 60.0 {
        ("稳健正常", "出金节奏贴合鸣潮 54 抽理论期望")
    } else if overall_avg_pity <= 68.0 {
        ("略微偏非", "软保底常客，下一金一定提前出！")
    } else {
        ("保底战士", "几乎每金吃满高水位，蓄力必出双黄！")
    };

    let profiles = crate::accounts::load_profiles_map();
    let prof = profiles.get(&account.account_key);
    let effective_alias = if !account.alias.is_empty() {
        account.alias.clone()
    } else {
        prof.map(|p| p.alias.clone()).unwrap_or_default()
    };
    let role_name = prof.map(|p| p.role_name.clone()).unwrap_or_default();
    let role_level = prof.and_then(|p| p.role_level);

    let resolved_label = if !account.server_id.is_empty() {
        server_label_from_id(&account.region, &account.server_id)
    } else {
        account.server_label.clone()
    };

    GachaAccountAnalysis {
        account_key: account.account_key.clone(),
        uid: account.uid.clone(),
        region: account.region.clone(),
        server_label: resolved_label,
        alias: effective_alias,
        role_name,
        role_level,
        source_channel: account.source_channel.clone(),
        last_updated: account.last_updated.clone(),
        total_pulls,
        total_astrite: (total_pulls as u64) * 160,
        total_five_stars,
        total_four_stars,
        overall_avg_pity,
        overall_won_5050,
        overall_total_5050,
        overall_win_5050_rate,
        overall_avg_up_pity,
        overall_avg_four_pity,
        luck_rank: luck_rank.to_string(),
        luck_desc: luck_desc.to_string(),
        pools: pools_out,
    }
}

pub fn infer_region_and_label_from_uid(uid: &str) -> (String, String) {
    let trimmed = uid.trim();
    if trimmed.starts_with('5') {
        ("global".to_string(), "国际服 · 美服".to_string())
    } else if trimmed.starts_with('6') {
        ("global".to_string(), "国际服 · 欧服".to_string())
    } else if trimmed.starts_with('7') {
        ("global".to_string(), "国际服 · 亚服".to_string())
    } else if trimmed.starts_with('8') {
        ("global".to_string(), "国际服 · 港澳台".to_string())
    } else if trimmed.starts_with('9') {
        ("global".to_string(), "国际服 · 东南亚".to_string())
    } else {
        ("cn".to_string(), "国服".to_string())
    }
}

fn build_uigf_account_entry(acc: &GachaAccountData) -> Value {
    let mut list = Vec::new();
    let mut seq: u64 = 1;
    for (&pool_type, recs) in &acc.pools {
        for r in recs {
            list.push(json!({
                "gacha_id": "",
                "gacha_type": pool_type.to_string(),
                "item_id": if r.resource_id > 0 { r.resource_id.to_string() } else { String::new() },
                "count": r.count.to_string(),
                "time": r.time,
                "name": r.name,
                "item_type": r.resource_type,
                "rank_type": r.quality_level.to_string(),
                "id": format!("{}{:06}", pool_type, seq),
            }));
            seq += 1;
        }
    }
    json!({
        "uid": acc.uid,
        "timezone": 8,
        "lang": "zh-Hans",
        "list": list,
    })
}

/// 导出单账号记录为原生 JSON（完整备份）
pub fn export_account_json(account_key: &str, dest_path: &Path) -> Result<usize, String> {
    let acc = load_account(account_key)?;
    let total: usize = acc.pools.values().map(|v| v.len()).sum();
    let json = serde_json::to_string_pretty(&acc).map_err(|e| e.to_string())?;
    fs::write(dest_path, json).map_err(|e| format!("导出文件失败: {e}"))?;
    Ok(total)
}

/// 导出单账号或全部账号为标准 UIGF v4.0 JSON（兼容主流抽卡分析工具与跨机迁移）
pub fn export_accounts_uigf(account_keys: &[String], dest_path: &Path) -> Result<(usize, usize), String> {
    let mut ww_arr = Vec::new();
    let mut meta_map = serde_json::Map::new();
    let mut total_pulls = 0usize;

    for key in account_keys {
        if let Ok(acc) = load_account(key) {
            total_pulls += acc.pools.values().map(|v| v.len()).sum::<usize>();
            ww_arr.push(build_uigf_account_entry(&acc));
            meta_map.insert(
                acc.uid.clone(),
                json!({
                    "account_key": acc.account_key,
                    "region": acc.region,
                    "server_id": acc.server_id,
                    "server_label": acc.server_label,
                    "alias": acc.alias,
                    "source_channel": acc.source_channel,
                }),
            );
        }
    }

    if ww_arr.is_empty() {
        return Err("没有可导出的账号抽卡存档".to_string());
    }

    let now_ts = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let payload = json!({
        "info": {
            "export_timestamp": now_ts,
            "export_app": "KuroHub",
            "export_app_version": "1.0.0",
            "version": "v4.0",
        },
        "ww": ww_arr,
        "_wuwa_channel_sync_meta": meta_map,
    });

    let text = serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())?;
    fs::write(dest_path, text).map_err(|e| format!("导出 UIGF 文件失败: {e}"))?;
    Ok((ww_arr.len(), total_pulls))
}

fn merge_and_save_incoming(incoming: GachaAccountData) -> Result<GachaAccountSummary, String> {
    let mut target = load_account(&incoming.account_key).unwrap_or_else(|_| GachaAccountData {
        account_key: incoming.account_key.clone(),
        uid: incoming.uid.clone(),
        region: incoming.region.clone(),
        server_id: incoming.server_id.clone(),
        server_label: incoming.server_label.clone(),
        alias: incoming.alias.clone(),
        source_channel: incoming.source_channel.clone(),
        last_updated: incoming.last_updated.clone(),
        pools: BTreeMap::new(),
    });

    for (pt, inc_recs) in &incoming.pools {
        let ext = target.pools.get(pt).cloned().unwrap_or_default();
        let (merged, _) = merge_pool_records(&ext, inc_recs);
        target.pools.insert(*pt, merged);
    }
    if target.alias.is_empty() && !incoming.alias.is_empty() {
        target.alias = incoming.alias.clone();
    }
    target.last_updated = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    save_account(&target)?;
    Ok(summarize_account(&target))
}

fn parse_uigf_record_list(list: &[Value]) -> BTreeMap<u32, Vec<GachaRecord>> {
    let mut pools: BTreeMap<u32, Vec<GachaRecord>> = BTreeMap::new();
    for item in list {
        let pool_type = item
            .get("gacha_type")
            .or_else(|| item.get("cardPoolType"))
            .or_else(|| item.get("card_pool_type"))
            .and_then(|v| {
                v.as_u64()
                    .or_else(|| v.as_str().and_then(|s| s.parse::<u64>().ok()))
            })
            .unwrap_or(0) as u32;
        if pool_type == 0 {
            continue;
        }
        let Some(name) = item.get("name").and_then(Value::as_str) else {
            continue;
        };
        let Some(time) = item.get("time").and_then(Value::as_str) else {
            continue;
        };
        let quality_level = item
            .get("rank_type")
            .or_else(|| item.get("qualityLevel"))
            .or_else(|| item.get("quality_level"))
            .and_then(|v| {
                v.as_u64()
                    .or_else(|| v.as_str().and_then(|s| s.parse::<u64>().ok()))
            })
            .unwrap_or(3) as u32;
        let resource_id = item
            .get("item_id")
            .or_else(|| item.get("resourceId"))
            .or_else(|| item.get("resource_id"))
            .and_then(|v| {
                v.as_i64()
                    .or_else(|| v.as_str().and_then(|s| s.parse::<i64>().ok()))
            })
            .unwrap_or(0);
        let resource_type = item
            .get("item_type")
            .or_else(|| item.get("resourceType"))
            .or_else(|| item.get("resource_type"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let count = item
            .get("count")
            .and_then(|v| {
                v.as_u64()
                    .or_else(|| v.as_str().and_then(|s| s.parse::<u64>().ok()))
            })
            .unwrap_or(1) as u32;

        pools.entry(pool_type).or_default().push(GachaRecord {
            card_pool_type: pool_type,
            resource_id,
            quality_level,
            resource_type,
            name: name.to_string(),
            count,
            time: time.to_string(),
        });
    }

    // 若列表是倒序（最新在前），自动统一为从旧到新
    for recs in pools.values_mut() {
        if recs.len() >= 2 && recs.first().unwrap().time > recs.last().unwrap().time {
            recs.reverse();
        }
    }
    pools
}

/// 通用导入：兼容本工具原生 JSON、标准 UIGF v4.0 JSON（单账号或多账号 `ww` 数组）以及社区 WWGF JSON
pub fn import_accounts_any_json(src_path: &Path) -> Result<Vec<GachaAccountSummary>, String> {
    let text = fs::read_to_string(src_path).map_err(|e| format!("读取导入文件失败: {e}"))?;

    // 1. 尝试原生单账号 GachaAccountData
    if let Ok(incoming) = serde_json::from_str::<GachaAccountData>(&text) {
        if !incoming.uid.is_empty() {
            return Ok(vec![merge_and_save_incoming(incoming)?]);
        }
    }

    let root: Value =
        serde_json::from_str(&text).map_err(|e| format!("JSON 解析失败: {e}"))?;
    let sync_meta = root.get("_wuwa_channel_sync_meta").and_then(Value::as_object);
    let mut imported = Vec::new();

    // 2. UIGF v4.0 (`ww` 或 `wuwa` 数组)
    if let Some(arr) = root
        .get("ww")
        .or_else(|| root.get("wuwa"))
        .and_then(Value::as_array)
    {
        for entry in arr {
            let Some(uid) = entry
                .get("uid")
                .and_then(|v| v.as_str().map(|s| s.to_string()).or_else(|| v.as_u64().map(|n| n.to_string())))
            else {
                continue;
            };
            let list = entry
                .get("list")
                .and_then(Value::as_array)
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            let pools = parse_uigf_record_list(list);
            let (inferred_region, inferred_label) = infer_region_and_label_from_uid(&uid);
            let m = sync_meta.and_then(|mp| mp.get(&uid));
            let region = m
                .and_then(|v| v.get("region"))
                .and_then(Value::as_str)
                .map(str::to_string)
                .unwrap_or(inferred_region);
            let server_label = m
                .and_then(|v| v.get("server_label"))
                .and_then(Value::as_str)
                .map(str::to_string)
                .unwrap_or(inferred_label);
            let server_id = m
                .and_then(|v| v.get("server_id"))
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let alias = m
                .and_then(|v| v.get("alias"))
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let source_channel = m
                .and_then(|v| v.get("source_channel"))
                .and_then(Value::as_str)
                .unwrap_or("import")
                .to_string();

            let acc = GachaAccountData {
                account_key: format!("{region}_{uid}"),
                uid,
                region,
                server_id,
                server_label,
                alias,
                source_channel,
                last_updated: Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
                pools,
            };
            imported.push(merge_and_save_incoming(acc)?);
        }
        if !imported.is_empty() {
            return Ok(imported);
        }
    }

    // 3. 单账号 WWGF / 旧版 UIGF (`info.uid` + `list`)
    if let (Some(uid), Some(list)) = (
        root.get("info")
            .and_then(|i| i.get("uid"))
            .and_then(|v| v.as_str().map(|s| s.to_string()).or_else(|| v.as_u64().map(|n| n.to_string()))),
        root.get("list").and_then(Value::as_array),
    ) {
        let pools = parse_uigf_record_list(list);
        let (region, server_label) = infer_region_and_label_from_uid(&uid);
        let acc = GachaAccountData {
            account_key: format!("{region}_{uid}"),
            uid,
            region,
            server_id: String::new(),
            server_label,
            alias: String::new(),
            source_channel: "import".to_string(),
            last_updated: Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
            pools,
        };
        imported.push(merge_and_save_incoming(acc)?);
        return Ok(imported);
    }

    Err("无法识别该 JSON 文件格式（支持 UIGF v4.0、WWGF 与本工具导出的抽卡备份）".to_string())
}
