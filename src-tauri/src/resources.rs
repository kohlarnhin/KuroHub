use chrono::Local;
use futures_util::stream::{self, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::config::AppConfig;
use crate::manifest::build_http_client;
use crate::storage::{db_get_json, db_set_json};

const BOOKKEEPING_SHEET_ID: &str = "1msSsnWBcXKniykf4rWQCEdk2IQuB9JHy";
const BOOKKEEPING_PUBLIC_URL: &str =
    "https://docs.google.com/spreadsheets/d/1msSsnWBcXKniykf4rWQCEdk2IQuB9JHy/edit";
const BOOKKEEPING_HTMLVIEW_URL: &str =
    "https://docs.google.com/spreadsheets/d/1msSsnWBcXKniykf4rWQCEdk2IQuB9JHy/htmlview";

const REMOTE_JSON_MIRRORS: &[(&str, &str)] = &[
    (
        "jsdelivr",
        "https://cdn.jsdelivr.net/gh/kohlarnhin/KuroHub@main/data/wuwa-version-resources.json",
    ),
    (
        "fastly_jsdelivr",
        "https://fastly.jsdelivr.net/gh/kohlarnhin/KuroHub@main/data/wuwa-version-resources.json",
    ),
    (
        "github_raw",
        "https://raw.githubusercontent.com/kohlarnhin/KuroHub/main/data/wuwa-version-resources.json",
    ),
];

/// 编译期内嵌最新同步全历史快照（1.0 至当前最新），仅在首次离线且远端均不可达时兜底
const BUNDLED_SNAPSHOT_JSON: &str = include_str!("../../data/wuwa-version-resources.json");

const CACHE_TTL_SECS: i64 = 7200; // 2 小时本地缓存

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct ResourceBundleTotals {
    pub astrites: i64,
    pub radiant_tide: i64,
    pub forging_tide: i64,
    pub lustrous_tide: i64,
    pub limited_char_pulls: f64,
    pub limited_total_pulls: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct ResourceEntryItem {
    pub name: String,
    pub raw_name: String,
    pub astrites: i64,
    pub radiant_tide: i64,
    pub forging_tide: i64,
    pub lustrous_tide: i64,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct ResourceCategoryGroup {
    pub key: String,
    pub title: String,
    pub is_permanent: bool,
    pub astrites: i64,
    pub radiant_tide: i64,
    pub forging_tide: i64,
    pub lustrous_tide: i64,
    pub limited_char_pulls: f64,
    pub limited_total_pulls: f64,
    pub items: Vec<ResourceEntryItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct PaidAddonItem {
    pub name: String,
    pub astrites: i64,
    pub radiant_tide: i64,
    pub forging_tide: i64,
    pub lustrous_tide: i64,
    pub limited_char_pulls: f64,
    pub limited_total_pulls: f64,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct VersionPaidAddons {
    pub lunite_subscription: PaidAddonItem,
    pub pioneer_podcast: PaidAddonItem,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct VersionTotalsMatrix {
    pub f2p: ResourceBundleTotals,
    pub monthly: ResourceBundleTotals,
    pub monthly_bp: ResourceBundleTotals,
    pub f2p_without_permanent: ResourceBundleTotals,
    pub monthly_without_permanent: ResourceBundleTotals,
    pub monthly_bp_without_permanent: ResourceBundleTotals,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct ExcludedGlobalItem {
    pub name: String,
    pub astrites: i64,
    pub radiant_tide: i64,
    pub forging_tide: i64,
    pub lustrous_tide: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct VersionResourceSummary {
    pub version_code: String,
    pub tab_name: String,
    pub title_zh: String,
    pub title_en: String,
    pub release_date: String,
    pub total_days: u32,
    pub is_wip: bool,
    pub categories: Vec<ResourceCategoryGroup>,
    pub paid_addons: VersionPaidAddons,
    pub totals: VersionTotalsMatrix,
    pub excluded_global_only: Vec<ExcludedGlobalItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct VersionResourcesDataset {
    pub schema_version: u32,
    pub source_name: String,
    pub source_url: String,
    pub synced_at: String,
    pub latest_version: String,
    pub versions: Vec<VersionResourceSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VersionResourcesResponse {
    pub dataset: VersionResourcesDataset,
    pub fetched_at: String,
    pub fetched_unix: i64,
    pub from_cache: bool,
    /// "jsdelivr" | "fastly_jsdelivr" | "github_raw" | "google_sheets" | "cache" | "bundled"
    pub source_channel: String,
    pub fetch_warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
struct PersistedResourcesCache {
    fetched_at: String,
    fetched_unix: i64,
    source_channel: String,
    dataset: Option<VersionResourcesDataset>,
}

fn load_resources_cache() -> PersistedResourcesCache {
    db_get_json::<PersistedResourcesCache>("wuwa", "version_resources_cache").unwrap_or_default()
}

fn save_resources_cache(cache: &PersistedResourcesCache) -> Result<(), String> {
    db_set_json("wuwa", "version_resources_cache", cache)
}

fn round1(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

fn compute_bundle_totals(
    astrites: i64,
    radiant: i64,
    forging: i64,
    lustrous: i64,
) -> ResourceBundleTotals {
    let limited_char_pulls = round1(astrites as f64 / 160.0 + radiant as f64);
    let limited_total_pulls = round1(astrites as f64 / 160.0 + (radiant + forging) as f64);
    ResourceBundleTotals {
        astrites,
        radiant_tide: radiant,
        forging_tide: forging,
        lustrous_tide: lustrous,
        limited_char_pulls,
        limited_total_pulls,
    }
}

fn compare_ver_desc(a: &str, b: &str) -> std::cmp::Ordering {
    let pa: Vec<u32> = a
        .split('.')
        .map(|s| s.parse::<u32>().unwrap_or(0))
        .collect();
    let pb: Vec<u32> = b
        .split('.')
        .map(|s| s.parse::<u32>().unwrap_or(0))
        .collect();
    let max_len = pa.len().max(pb.len());
    for i in 0..max_len {
        let xa = *pa.get(i).unwrap_or(&0);
        let xb = *pb.get(i).unwrap_or(&0);
        if xa != xb {
            return xb.cmp(&xa);
        }
    }
    std::cmp::Ordering::Equal
}

fn normalize_ws(raw: &str) -> String {
    raw.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn is_global_only_item(raw: &str) -> bool {
    let lower = raw.trim().to_lowercase();
    lower.starts_with("discord ")
        || lower == "discord"
        || lower.contains("discord sign-in")
        || lower.contains("discord signin")
        || lower.starts_with("twitch drops")
}

fn version_title_zh(version_code: &str) -> &'static str {
    match version_code {
        "4.0" => "归于暮乡的旧痂",
        "3.8" => "旧梦凋零的百合",
        "2.0" => "致缄默以欢歌",
        "1.4" => "暗夜叩响白昼之门",
        "1.3" => "行至海岸尽头",
        "1.2" => "天上月华人如愿",
        "1.1" => "往岁乘霄醒惊蛰",
        "1.0" => "公测启程",
        _ => "",
    }
}

fn translate_item_name(raw: &str) -> String {
    let cleaned = normalize_ws(raw);
    if cleaned.is_empty() {
        return String::new();
    }
    let lower = cleaned.to_lowercase();

    let exact = match lower.as_str() {
        "daily activity" => Some("每日活跃度"),
        "weekly activity" | "fantasies of the thousand gateways" => {
            Some("千道门扉的异想（周常）")
        }
        "tower of adversity" => Some("逆境深塔"),
        "tower of adversity: stable zone" => Some("逆境深塔·稳定区（一次性）"),
        "tower of adversity: experimental zone" => Some("逆境深塔·实验区（一次性）"),
        "whimpering wastes: chasm & torrents" | "whimpering wastes" => Some("冥歌海墟"),
        "endstate matrix" => Some("终焉矩阵"),
        "doubled pawns matrix: pilot" => Some("终焉矩阵（先导期）"),
        "coral shop" => Some("余波珊瑚商店"),
        "f2p pioneer podcast" => Some("先约电台（免费版）"),
        "paid pioneer podcast" => Some("先约电台（付费版）"),
        "lunite subscription" => Some("月相观测卡（小月卡）"),
        "maintenance compensation" => Some("版本更新维护补偿"),
        "bug fixes" => Some("问题修复补偿"),
        "wuthering waves special survey" => Some("版本特别问卷"),
        "performance survey" => Some("性能体验问卷"),
        "gaming experience survey" => Some("游戏体验问卷"),
        "player survey" => Some("玩家调查问卷"),
        "exploration" => Some("大地图探索（宝箱 / 信标 / 潮汐遗产等）"),
        "exploration progress" => Some("区域探索度奖励"),
        "trophies" => Some("版本新增成就"),
        "resonator trials" => Some("共鸣者试用关卡"),
        "resonator skill trials" => Some("共鸣者技能教学"),
        "new skill trials" => Some("新机制 / 技能教学"),
        "tutorial/trial quests" => Some("引导与试炼任务"),
        "tutorials collection" => Some("图鉴教程收集"),
        "data bank" => Some("数据坞等级奖励"),
        "sonance caskets" => Some("声匣交付奖励"),
        "windchimer" => Some("风铃交付奖励"),
        "gifts of wilderness" => Some("旷野赠礼（七日签到）"),
        "behold, new federation's tomorrow!" => Some("去见证吧，新联邦的明日"),
        "new federation: an invitation" => Some("新联邦·启幕邀约"),
        "sync simulation" => Some("战域交锋"),
        "traces of the past" => Some("昔影寻踪"),
        "beyond the waves: sierra buffalo" => Some("踏潮探历·布法罗山脉"),
        "back to solaris - web event" => Some("索拉里斯回归邀约（网页活动）"),
        "dream in the shell: limited-time login event" => Some("壳中之梦（限时签到）"),
        "buffalo gold rush - area exploration event" => Some("布法罗淘金记（区域探索）"),
        "new fed, old scars - photo collection event" => Some("新邦旧痕（留影收集）"),
        "mechsuit prime" => Some("铠影跃升"),
        "strider mechsuit: modding lv 1-20" => Some("隧铠改装等级奖励（Lv.1-20）"),
        "curated collections counter" => Some("珍藏陈列柜"),
        "bounties and oddities" => Some("悬赏与奇闻委托"),
        "tactical hologram: shadow reel" => Some("全息战略：影卷"),
        "embers of the everbright: pre-registration" => Some("新版本网页预约奖励"),
        "[compensation] mechsuit energy consumption" => Some("异常问题补偿（隧铠能耗）"),
        "gifts of bygone dreams" => Some("旧梦赠礼（七日签到）"),
        "dreamfield odyssey" => Some("梦境漫游"),
        "lahai-roi blocks: turnabout" => Some("拉海洛方块·逆转"),
        "lollo campaign: groundworks" => Some("呜呜企划"),
        "whither the wind" => Some("风之所向"),
        "thank you gift (120m downloads)" => Some("下载量里程碑答谢礼"),
        _ => None,
    };
    if let Some(zh) = exact {
        return zh.to_string();
    }

    if lower.starts_with("fantasies of the thousand gateways") {
        if let Some(lp) = cleaned.find('(') {
            if let Some(rp) = cleaned[lp..].find(')') {
                let tag = cleaned[lp + 1..lp + rp].trim();
                return format!("千道门扉的异想（周常 {tag}）");
            }
        }
        return "千道门扉的异想（周常）".to_string();
    }

    if lower.starts_with("endstate matrix:") {
        let tail = cleaned["endstate matrix:".len()..].trim();
        return format!("终焉矩阵（{tail}）");
    }

    if lower.starts_with("redeem codes ") {
        let rest = cleaned[13..].trim();
        let ver_token = rest.split_whitespace().next().unwrap_or("");
        if lower.contains("livestream")
            && !ver_token.is_empty()
            && ver_token.chars().all(|c| c.is_ascii_digit() || c == '.')
        {
            return format!("{ver_token} 前瞻直播兑换码");
        }
        return format!("直播 / 官方兑换码（{rest}）");
    }

    if lower.starts_with("square up: game of fate") {
        if lower.contains("limited") {
            return "方块对决·命运博弈（限时奖励）".to_string();
        }
        if lower.contains("permanent") {
            return "方块对决·命运博弈（常驻奖励）".to_string();
        }
        return "方块对决·命运博弈".to_string();
    }

    if lower.starts_with("gifts of ") {
        return format!("版本七日签到（{cleaned}）");
    }

    if lower.starts_with("tactical hologram:") {
        let tail = cleaned["tactical hologram:".len()..].trim();
        return format!("全息战略：{tail}");
    }

    if lower.starts_with("beyond the waves:") {
        let tail = cleaned["beyond the waves:".len()..].trim();
        return format!("踏潮探历：{tail}");
    }

    if lower.starts_with("lollo campaign:") {
        let tail = cleaned["lollo campaign:".len()..].trim();
        return format!("呜呜企划：{tail}");
    }

    if lower.starts_with("depths of illusive realm") {
        return format!("深坠异想奇境（{cleaned}）");
    }

    if lower.starts_with("[compensation]") {
        let tail = cleaned["[compensation]".len()..].trim();
        return format!("问题补偿（{tail}）");
    }

    if lower.ends_with(" survey") {
        return format!("版本调查问卷（{cleaned}）");
    }

    cleaned
        .replace(" - [Limited Time Rewards]", "（限时奖励）")
        .replace(" [Limited Time Rewards]", "（限时奖励）")
        .replace(" - [Permanent Rewards]", "（常驻奖励）")
        .replace(" [Permanent Rewards]", "（常驻奖励）")
        .replace(" - Web Event", "（网页活动）")
        .replace(" - Area Exploration Event", "（区域探索活动）")
        .replace(" - Photo Collection Event", "（留影收集活动）")
        .replace(": Limited-Time Login Event", "（限时签到）")
}

fn translate_note(raw: &str) -> String {
    let s = normalize_ws(raw);
    if s.is_empty() {
        return String::new();
    }
    let lower = s.to_lowercase();
    if lower == "60 per day." || lower == "60 per day" || lower == "resets daily." {
        return "每日 60 星声".to_string();
    }
    if lower == "resets weekly." {
        return "每周刷新".to_string();
    }
    if lower == "resets every four weeks." {
        return "每 28 天刷新".to_string();
    }
    if lower == "resets every two weeks." {
        return "每 14 天刷新".to_string();
    }
    if lower.contains("160 per week") {
        return if lower.contains("last day") {
            "每周 160 星声（版本最后一天刷新末期）".to_string()
        } else {
            "每周 160 星声".to_string()
        };
    }
    if lower.contains("each reset grants 800") {
        return if lower.contains("last day") {
            "每期满星 800 星声（版本最后一天刷新末期）".to_string()
        } else {
            "每期满星 800 星声".to_string()
        };
    }
    if lower.contains("resets every version") {
        return "每版本重置一次".to_string();
    }
    if lower.contains("90/daily + 300") {
        return "每日 90 星声 + 购买返还 300 月相折算（合 100 星声/天）".to_string();
    }
    s
}

#[derive(Debug, Clone)]
struct SheetVersionTab {
    tab_name: String,
    version_code: String,
    is_wip: bool,
    gid: String,
}

fn parse_bookkeeping_tabs(html: &str) -> Vec<SheetVersionTab> {
    let mut tabs = Vec::new();
    let mut rest = html;
    while let Some(pos) = rest.find("items.push({name:") {
        let after = &rest[pos + "items.push({name:".len()..];
        let Some(q1) = after.find('"') else {
            break;
        };
        let after_q1 = &after[q1 + 1..];
        let Some(q2) = after_q1.find('"') else {
            break;
        };
        let raw_name = after_q1[..q2].replace("\\x26", "&").trim().to_string();

        let after_name = &after_q1[q2 + 1..];
        let Some(gid_pos) = after_name.find("gid:") else {
            rest = after_name;
            continue;
        };
        let after_gid = &after_name[gid_pos + 4..];
        let Some(gq1) = after_gid.find('"') else {
            break;
        };
        let after_gq1 = &after_gid[gq1 + 1..];
        let Some(gq2) = after_gq1.find('"') else {
            break;
        };
        let gid = after_gq1[..gq2].trim().to_string();
        rest = &after_gq1[gq2 + 1..];

        let parts: Vec<&str> = raw_name.split_whitespace().collect();
        if let Some(first) = parts.first() {
            let is_ver = first.contains('.')
                && first
                    .split('.')
                    .all(|seg| !seg.is_empty() && seg.bytes().all(|b| b.is_ascii_digit()));
            if is_ver {
                let is_wip = parts
                    .get(1)
                    .map(|p| p.eq_ignore_ascii_case("WIP"))
                    .unwrap_or(false);
                if parts.len() == 1 || (parts.len() == 2 && is_wip) {
                    tabs.push(SheetVersionTab {
                        tab_name: raw_name.clone(),
                        version_code: (*first).to_string(),
                        is_wip,
                        gid,
                    });
                }
            }
        }
    }
    tabs.sort_by(|a, b| compare_ver_desc(&a.version_code, &b.version_code));
    tabs
}

fn gviz_cell_str(row: &Value, idx: usize) -> String {
    let Some(v) = row.pointer(&format!("/c/{idx}/v")) else {
        return String::new();
    };
    match v {
        Value::String(s) => s.trim().to_string(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

fn gviz_cell_f64(row: &Value, idx: usize) -> f64 {
    let Some(v) = row.pointer(&format!("/c/{idx}/v")) else {
        return 0.0;
    };
    match v {
        Value::Number(n) => n.as_f64().unwrap_or(0.0),
        Value::String(s) => s.trim().replace(',', "").parse::<f64>().unwrap_or(0.0),
        _ => 0.0,
    }
}

fn gviz_cell_i64(row: &Value, idx: usize) -> i64 {
    gviz_cell_f64(row, idx).round() as i64
}

fn parse_header_release_date(raw: &str) -> String {
    // 兼容 "(22/12/2026)"、"(30/4/2026)" 与 "(22.05.2024)"
    let Some(lp) = raw.find('(') else {
        return String::new();
    };
    let rest = &raw[lp + 1..];
    let Some(rp) = rest.find(')') else {
        return String::new();
    };
    let inner = rest[..rp].trim();
    let sep = if inner.contains('/') { '/' } else { '.' };
    let parts: Vec<&str> = inner.split(sep).collect();
    if parts.len() == 3 {
        if let (Ok(d), Ok(m), Ok(y)) = (
            parts[0].parse::<u32>(),
            parts[1].parse::<u32>(),
            parts[2].parse::<u32>(),
        ) {
            return format!("{y:04}-{m:02}-{d:02}");
        }
    }
    String::new()
}

fn detect_sheet_meta(cols: &[Value], rows: &[Value]) -> (String, u32, Option<usize>) {
    let mut release_date = String::new();
    let mut total_days = 0u32;
    let mut notes_col: Option<usize> = None;

    for row in rows.iter().take(4) {
        let v0 = gviz_cell_str(row, 0);
        if release_date.is_empty() && v0.to_lowercase().starts_with("version ") {
            release_date = parse_header_release_date(&v0);
        }
        if let Some(cells) = row.get("c").and_then(Value::as_array) {
            for k in 0..cells.len() {
                let txt = gviz_cell_str(row, k);
                let lower = txt.to_lowercase();
                if lower == "notes" && notes_col.is_none() {
                    notes_col = Some(k);
                }
                if total_days == 0 && lower.contains("version length") {
                    let next_num = gviz_cell_i64(row, k + 1);
                    if next_num > 0 {
                        total_days = next_num as u32;
                    }
                }
            }
        }
    }

    if total_days == 0 {
        for (k, col) in cols.iter().enumerate() {
            let lbl = col
                .get("label")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_lowercase();
            if lbl.contains("version length") {
                if let Some(first) = rows.first() {
                    let n = gviz_cell_i64(first, k);
                    if n > 0 {
                        total_days = n as u32;
                        break;
                    }
                }
            }
        }
    }

    (
        release_date,
        if total_days > 0 { total_days } else { 42 },
        notes_col,
    )
}

fn normalize_legacy_recurring(
    items: &mut [ResourceEntryItem],
    recurring_header_astrites: f64,
    total_days: u32,
) {
    let header_total = recurring_header_astrites.round() as i64;
    if header_total <= 0 {
        return;
    }
    let raw_sum: i64 = items.iter().map(|i| i.astrites).sum();
    if (header_total - raw_sum).abs() <= 5 {
        return;
    }

    let days_i64 = total_days as i64;
    let days_f64 = total_days as f64;

    // 1. 每日活跃：单日 60 -> 60 * total_days
    for it in items.iter_mut() {
        if it.raw_name.eq_ignore_ascii_case("daily activity")
            && it.astrites > 0
            && it.astrites <= 120
        {
            let unit = it.astrites;
            it.astrites = unit * days_i64;
            it.note = format!("每日 {unit} 星声 × {total_days} 天");
        }
    }

    let mut diff = header_total - items.iter().map(|i| i.astrites).sum::<i64>();
    if diff.abs() <= 5 {
        return;
    }

    // 2. 周常千道门扉：单周 160 -> 160 * (days / 7)
    let weekly_idx = items.iter().position(|it| {
        let l = it.raw_name.to_lowercase();
        (l == "weekly activity" || l == "fantasies of the thousand gateways")
            && it.astrites > 0
            && it.astrites <= 200
    });
    if let Some(idx) = weekly_idx {
        let unit = items[idx].astrites;
        let expanded = ((unit as f64) * days_f64 / 7.0).round() as i64;
        let span_txt = if total_days % 7 == 0 {
            format!("{} 周", total_days / 7)
        } else {
            format!("按 {total_days} 天折算")
        };
        items[idx].astrites = expanded;
        items[idx].note = format!("每周 {unit} 星声（{span_txt}）");
    }

    diff = header_total - items.iter().map(|i| i.astrites).sum::<i64>();
    if diff.abs() <= 5 {
        return;
    }

    // 3. 高难周期（逆境深塔 / 冥歌海墟）按版本天数折算
    let tower_idx = items
        .iter()
        .position(|it| it.raw_name.eq_ignore_ascii_case("tower of adversity"));
    let whiwa_idx = items
        .iter()
        .position(|it| it.raw_name.to_lowercase().starts_with("whimpering wastes"));

    match (tower_idx, whiwa_idx) {
        (Some(ti), None) => {
            let unit = items[ti].astrites;
            items[ti].astrites += diff;
            items[ti].note = format!("单期 {unit} 星声（按 {total_days} 天折算）");
        }
        (Some(ti), Some(wi)) => {
            let t_unit = items[ti].astrites;
            let w_unit = items[wi].astrites;
            let t_is_unit = t_unit > 0 && t_unit <= 800;
            let w_is_unit = w_unit > 0 && w_unit <= 800;
            if t_is_unit && w_is_unit {
                items[ti].astrites = ((t_unit as f64) * days_f64 / 28.0).round() as i64;
                items[wi].astrites = ((w_unit as f64) * days_f64 / 28.0).round() as i64;
                items[ti].note = format!("每期满星 {t_unit} 星声（按 {total_days} 天折算）");
                items[wi].note = format!("每期满星 {w_unit} 星声（按 {total_days} 天折算）");
            } else if t_is_unit {
                items[ti].astrites += diff;
                items[ti].note = format!("每期满星 {t_unit} 星声（按 {total_days} 天折算）");
            } else if w_is_unit {
                items[wi].astrites += diff;
                items[wi].note = format!("每期满星 {w_unit} 星声（按 {total_days} 天折算）");
            }
        }
        _ => {}
    }

    let final_diff = header_total - items.iter().map(|i| i.astrites).sum::<i64>();
    if final_diff != 0 && final_diff.abs() <= 10 {
        let anchor_idx = tower_idx.or(whiwa_idx).or(weekly_idx).or(Some(0));
        if let Some(idx) = anchor_idx {
            if let Some(item) = items.get_mut(idx) {
                item.astrites += final_diff;
            }
        }
    }
}

fn parse_gviz_version_tab(
    tab: &SheetVersionTab,
    raw_gviz: &str,
) -> Result<VersionResourceSummary, String> {
    let s = raw_gviz
        .find('{')
        .ok_or_else(|| format!("社区表格 GViz 响应异常（{}）", tab.tab_name))?;
    let e = raw_gviz
        .rfind('}')
        .ok_or_else(|| format!("社区表格 GViz 响应不完整（{}）", tab.tab_name))?;
    if e <= s {
        return Err(format!("社区表格 JSON 边界无效（{}）", tab.tab_name));
    }
    let root: Value = serde_json::from_str(&raw_gviz[s..=e])
        .map_err(|err| format!("解析社区表格 JSON 失败（{}）: {err}", tab.tab_name))?;

    let cols = root
        .pointer("/table/cols")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let rows = root
        .pointer("/table/rows")
        .and_then(Value::as_array)
        .ok_or_else(|| format!("社区表格缺少 rows（{}）", tab.tab_name))?;

    let title_en = cols
        .first()
        .and_then(|c| c.get("label"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let title_zh = version_title_zh(&tab.version_code).to_string();
    let (release_date, total_days, notes_col) = detect_sheet_meta(&cols, rows);

    let mut recurring_items: Vec<ResourceEntryItem> = Vec::new();
    let mut events_items: Vec<ResourceEntryItem> = Vec::new();
    let mut permanent_items: Vec<ResourceEntryItem> = Vec::new();
    let mut mail_items: Vec<ResourceEntryItem> = Vec::new();
    let mut excluded_global_only: Vec<ExcludedGlobalItem> = Vec::new();

    let mut current_cat: Option<&str> = None;
    let mut reached_f2p_total = false;
    let mut recurring_header_astrites = 0.0f64;
    let mut sheet_total_f2p_astrites = 0i64;
    let mut sheet_total_paid_astrites = 0i64;

    let mut paid_podcast = (680i64, 5i64, 0i64, 2i64, "每版本重置一次".to_string());
    let mut lunite_sub = (
        total_days as i64 * 100,
        0i64,
        0i64,
        0i64,
        "每日 90 星声 + 购买返还 300 月相折算（合 100 星声/天）".to_string(),
    );

    for row in rows {
        let name_raw = normalize_ws(&gviz_cell_str(row, 0));
        if name_raw.is_empty() {
            continue;
        }
        let lower = name_raw.to_lowercase();
        if lower.starts_with("summary of pulls") {
            break;
        }
        if lower == "total paid" {
            sheet_total_paid_astrites = gviz_cell_i64(row, 1);
            break;
        }
        if lower == "total f2p" {
            sheet_total_f2p_astrites = gviz_cell_i64(row, 1);
            reached_f2p_total = true;
            current_cat = None;
            continue;
        }

        let astrites = gviz_cell_i64(row, 1);
        let radiant = gviz_cell_i64(row, 2);
        let forging = gviz_cell_i64(row, 3);
        let lustrous = gviz_cell_i64(row, 4);
        let note_raw = notes_col
            .map(|idx| gviz_cell_str(row, idx))
            .unwrap_or_default();

        if reached_f2p_total {
            if lower.contains("paid pioneer podcast") {
                let note = translate_note(&note_raw);
                paid_podcast = (
                    astrites,
                    radiant,
                    forging,
                    lustrous,
                    if note.is_empty() {
                        "每版本重置一次".to_string()
                    } else {
                        note
                    },
                );
            } else if lower.contains("lunite subscription") {
                let note = translate_note(&note_raw);
                lunite_sub = (astrites, radiant, forging, lustrous, note);
            }
            continue;
        }

        match lower.as_str() {
            "recurring sources" => {
                current_cat = Some("recurring");
                recurring_header_astrites = gviz_cell_f64(row, 1);
                continue;
            }
            "version events" => {
                current_cat = Some("events");
                continue;
            }
            "permanent content" => {
                current_cat = Some("permanent");
                continue;
            }
            "mailbox/miscellaneous" => {
                current_cat = Some("mail");
                continue;
            }
            _ => {}
        }

        let Some(cat) = current_cat else {
            continue;
        };

        if astrites == 0 && radiant == 0 && forging == 0 && lustrous == 0 {
            continue;
        }

        if is_global_only_item(&name_raw) {
            excluded_global_only.push(ExcludedGlobalItem {
                name: name_raw,
                astrites,
                radiant_tide: radiant,
                forging_tide: forging,
                lustrous_tide: lustrous,
            });
            continue;
        }

        let item = ResourceEntryItem {
            name: translate_item_name(&name_raw),
            raw_name: name_raw,
            astrites,
            radiant_tide: radiant,
            forging_tide: forging,
            lustrous_tide: lustrous,
            note: translate_note(&note_raw),
        };
        match cat {
            "recurring" => recurring_items.push(item),
            "events" => events_items.push(item),
            "permanent" => permanent_items.push(item),
            "mail" => mail_items.push(item),
            _ => {}
        }
    }

    // 修正旧模板（1.0~3.3）的常规周期单日/单期值
    normalize_legacy_recurring(&mut recurring_items, recurring_header_astrites, total_days);

    // 修正旧模板（1.0~3.3）的小月卡单日值
    if lunite_sub.0 > 0 && lunite_sub.0 <= 150 {
        let unit = lunite_sub.0;
        let derived = if sheet_total_paid_astrites > sheet_total_f2p_astrites + paid_podcast.0 {
            sheet_total_paid_astrites - sheet_total_f2p_astrites - paid_podcast.0
        } else {
            unit * total_days as i64
        };
        lunite_sub.0 = derived;
        lunite_sub.4 = format!("每日 {unit} 星声 × {total_days} 天（不含购买返还 300 月相）");
    } else if lunite_sub.4.is_empty() {
        lunite_sub.4 = "每日 90 星声 + 购买返还 300 月相折算（合 100 星声/天）".to_string();
    }

    let make_group =
        |key: &str, title: &str, is_permanent: bool, items: Vec<ResourceEntryItem>| {
            let a: i64 = items.iter().map(|i| i.astrites).sum();
            let r: i64 = items.iter().map(|i| i.radiant_tide).sum();
            let f: i64 = items.iter().map(|i| i.forging_tide).sum();
            let l: i64 = items.iter().map(|i| i.lustrous_tide).sum();
            let t = compute_bundle_totals(a, r, f, l);
            ResourceCategoryGroup {
                key: key.to_string(),
                title: title.to_string(),
                is_permanent,
                astrites: t.astrites,
                radiant_tide: t.radiant_tide,
                forging_tide: t.forging_tide,
                lustrous_tide: t.lustrous_tide,
                limited_char_pulls: t.limited_char_pulls,
                limited_total_pulls: t.limited_total_pulls,
                items,
            }
        };

    let categories = vec![
        make_group("recurring", "常规周期收入", false, recurring_items),
        make_group("events", "版本限时活动", false, events_items),
        make_group("permanent", "新增常驻与探索", true, permanent_items),
        make_group("mail", "邮件补偿与杂项", false, mail_items),
    ];

    let sum_groups = |only_non_perm: bool| -> (i64, i64, i64, i64) {
        categories
            .iter()
            .filter(|c| !only_non_perm || !c.is_permanent)
            .fold((0, 0, 0, 0), |acc, c| {
                (
                    acc.0 + c.astrites,
                    acc.1 + c.radiant_tide,
                    acc.2 + c.forging_tide,
                    acc.3 + c.lustrous_tide,
                )
            })
    };

    let f2p_all = sum_groups(false);
    let f2p_np = sum_groups(true);

    let lunite_totals =
        compute_bundle_totals(lunite_sub.0, lunite_sub.1, lunite_sub.2, lunite_sub.3);
    let bp_totals = compute_bundle_totals(
        paid_podcast.0,
        paid_podcast.1,
        paid_podcast.2,
        paid_podcast.3,
    );

    Ok(VersionResourceSummary {
        version_code: tab.version_code.clone(),
        tab_name: tab.tab_name.clone(),
        title_zh,
        title_en,
        release_date,
        total_days,
        is_wip: tab.is_wip,
        categories,
        paid_addons: VersionPaidAddons {
            lunite_subscription: PaidAddonItem {
                name: "月相观测卡（小月卡）".to_string(),
                astrites: lunite_totals.astrites,
                radiant_tide: lunite_totals.radiant_tide,
                forging_tide: lunite_totals.forging_tide,
                lustrous_tide: lunite_totals.lustrous_tide,
                limited_char_pulls: lunite_totals.limited_char_pulls,
                limited_total_pulls: lunite_totals.limited_total_pulls,
                note: lunite_sub.4,
            },
            pioneer_podcast: PaidAddonItem {
                name: "先约电台（大月卡）".to_string(),
                astrites: bp_totals.astrites,
                radiant_tide: bp_totals.radiant_tide,
                forging_tide: bp_totals.forging_tide,
                lustrous_tide: bp_totals.lustrous_tide,
                limited_char_pulls: bp_totals.limited_char_pulls,
                limited_total_pulls: bp_totals.limited_total_pulls,
                note: paid_podcast.4,
            },
        },
        totals: VersionTotalsMatrix {
            f2p: compute_bundle_totals(f2p_all.0, f2p_all.1, f2p_all.2, f2p_all.3),
            monthly: compute_bundle_totals(
                f2p_all.0 + lunite_sub.0,
                f2p_all.1 + lunite_sub.1,
                f2p_all.2 + lunite_sub.2,
                f2p_all.3 + lunite_sub.3,
            ),
            monthly_bp: compute_bundle_totals(
                f2p_all.0 + lunite_sub.0 + paid_podcast.0,
                f2p_all.1 + lunite_sub.1 + paid_podcast.1,
                f2p_all.2 + lunite_sub.2 + paid_podcast.2,
                f2p_all.3 + lunite_sub.3 + paid_podcast.3,
            ),
            f2p_without_permanent: compute_bundle_totals(f2p_np.0, f2p_np.1, f2p_np.2, f2p_np.3),
            monthly_without_permanent: compute_bundle_totals(
                f2p_np.0 + lunite_sub.0,
                f2p_np.1 + lunite_sub.1,
                f2p_np.2 + lunite_sub.2,
                f2p_np.3 + lunite_sub.3,
            ),
            monthly_bp_without_permanent: compute_bundle_totals(
                f2p_np.0 + lunite_sub.0 + paid_podcast.0,
                f2p_np.1 + lunite_sub.1 + paid_podcast.1,
                f2p_np.2 + lunite_sub.2 + paid_podcast.2,
                f2p_np.3 + lunite_sub.3 + paid_podcast.3,
            ),
        },
        excluded_global_only,
    })
}

async fn fetch_from_remote_mirrors(
    client: &reqwest::Client,
) -> Result<(String, VersionResourcesDataset), String> {
    let mut errs = Vec::new();
    for (channel, url) in REMOTE_JSON_MIRRORS {
        match client
            .get(*url)
            .header("User-Agent", "KuroHub/1.0")
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => {
                match resp.json::<VersionResourcesDataset>().await {
                    Ok(ds) if !ds.versions.is_empty() => {
                        return Ok(((*channel).to_string(), ds));
                    }
                    Ok(_) => errs.push(format!("{channel}: 返回版本列表为空")),
                    Err(e) => errs.push(format!("{channel}: 解析 JSON 失败 ({e})")),
                }
            }
            Ok(resp) => errs.push(format!("{channel}: HTTP {}", resp.status())),
            Err(e) => errs.push(format!("{channel}: {e}")),
        }
    }
    Err(errs.join("；"))
}

async fn fetch_directly_from_google_sheets(
    client: &reqwest::Client,
) -> Result<VersionResourcesDataset, String> {
    let html_resp = client
        .get(BOOKKEEPING_HTMLVIEW_URL)
        .header("User-Agent", "Mozilla/5.0")
        .send()
        .await
        .map_err(|e| format!("直连社区表格目录失败: {e}"))?;
    if !html_resp.status().is_success() {
        return Err(format!("社区表格目录返回 HTTP {}", html_resp.status()));
    }
    let html = html_resp
        .text()
        .await
        .map_err(|e| format!("读取社区表格目录失败: {e}"))?;
    let tabs = parse_bookkeeping_tabs(&html);
    if tabs.is_empty() {
        return Err("未能从社区表格目录识别到版本页签".to_string());
    }

    let results: Vec<Result<VersionResourceSummary, String>> = stream::iter(tabs)
        .map(|tab| async move {
            let url = format!(
                "https://docs.google.com/spreadsheets/d/{BOOKKEEPING_SHEET_ID}/gviz/tq?tqx=out:json&gid={}",
                tab.gid
            );
            let resp = client
                .get(&url)
                .header("User-Agent", "Mozilla/5.0")
                .send()
                .await
                .map_err(|e| format!("拉取 {} 失败: {e}", tab.tab_name))?;
            if !resp.status().is_success() {
                return Err(format!("{} 返回 HTTP {}", tab.tab_name, resp.status()));
            }
            let body = resp
                .text()
                .await
                .map_err(|e| format!("读取 {} 失败: {e}", tab.tab_name))?;
            parse_gviz_version_tab(&tab, &body)
        })
        .buffer_unordered(6)
        .collect()
        .await;

    let mut versions = Vec::new();
    for res in results {
        if let Ok(v) = res {
            versions.push(v);
        }
    }
    if versions.is_empty() {
        return Err("社区表格各版本页签均未能解析成功".to_string());
    }
    versions.sort_by(|a, b| compare_ver_desc(&a.version_code, &b.version_code));

    let latest_version = versions
        .first()
        .map(|v| v.version_code.clone())
        .unwrap_or_default();

    Ok(VersionResourcesDataset {
        schema_version: 1,
        source_name: "Wuthering Waves Bookkeeping".to_string(),
        source_url: BOOKKEEPING_PUBLIC_URL.to_string(),
        synced_at: Local::now().to_rfc3339(),
        latest_version,
        versions,
    })
}

fn load_bundled_dataset() -> Result<VersionResourcesDataset, String> {
    serde_json::from_str::<VersionResourcesDataset>(BUNDLED_SNAPSHOT_JSON)
        .map_err(|e| format!("读取内置版本资源快照失败: {e}"))
}

/// 获取鸣潮开服 1.0 至最新版本的全勤资源汇总：
/// 优先 2 小时本地加密缓存；联网依次尝试国内 CDN 镜像 -> GitHub Raw -> Google Sheets 直连；
/// 全失败时回退本地缓存或编译期内嵌快照。
pub async fn get_wuwa_version_resources_data(
    cfg: &AppConfig,
    force_refresh: bool,
) -> Result<VersionResourcesResponse, String> {
    let now = Local::now();
    let now_unix = now.timestamp();
    let now_str = now.format("%Y-%m-%d %H:%M:%S").to_string();
    let cache = load_resources_cache();

    if !force_refresh {
        if let Some(ds) = cache.dataset.clone() {
            if !ds.versions.is_empty()
                && now_unix - cache.fetched_unix < CACHE_TTL_SECS
                && cache.source_channel != "bundled"
            {
                return Ok(VersionResourcesResponse {
                    dataset: ds,
                    fetched_at: cache.fetched_at,
                    fetched_unix: cache.fetched_unix,
                    from_cache: true,
                    source_channel: "cache".to_string(),
                    fetch_warning: None,
                });
            }
        }
    }

    let client = build_http_client(&cfg.custom_proxy)?;

    let fetched = match fetch_from_remote_mirrors(&client).await {
        Ok((channel, ds)) => Ok((channel, ds)),
        Err(mirror_err) => match fetch_directly_from_google_sheets(&client).await {
            Ok(ds) => Ok(("google_sheets".to_string(), ds)),
            Err(sheet_err) => Err(format!("{mirror_err} | 社区直连：{sheet_err}")),
        },
    };

    match fetched {
        Ok((channel, ds)) => {
            let next_cache = PersistedResourcesCache {
                fetched_at: now_str.clone(),
                fetched_unix: now_unix,
                source_channel: channel.clone(),
                dataset: Some(ds.clone()),
            };
            let _ = save_resources_cache(&next_cache);
            Ok(VersionResourcesResponse {
                dataset: ds,
                fetched_at: now_str,
                fetched_unix: now_unix,
                from_cache: false,
                source_channel: channel,
                fetch_warning: None,
            })
        }
        Err(err) => {
            if let Some(ds) = cache.dataset {
                if !ds.versions.is_empty() {
                    return Ok(VersionResourcesResponse {
                        dataset: ds,
                        fetched_at: cache.fetched_at,
                        fetched_unix: cache.fetched_unix,
                        from_cache: true,
                        source_channel: "cache".to_string(),
                        fetch_warning: Some(format!("远端同步暂不可达，已展示本地缓存：{err}")),
                    });
                }
            }
            let bundled = load_bundled_dataset()?;
            Ok(VersionResourcesResponse {
                dataset: bundled,
                fetched_at: now_str,
                fetched_unix: now_unix,
                from_cache: true,
                source_channel: "bundled".to_string(),
                fetch_warning: Some("当前网络暂不可达，已展示内置社区同步快照。".to_string()),
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_bundled_snapshot_covers_full_history_from_1_0() {
        let ds = load_bundled_dataset().expect("bundled snapshot should parse");
        assert_eq!(ds.schema_version, 1);
        assert!(ds.versions.len() >= 20, "should include full history from 1.0");
        assert_eq!(ds.versions.last().unwrap().version_code, "1.0");
        for v in &ds.versions {
            assert_eq!(v.categories.len(), 4);
            assert!(v.totals.f2p.astrites > 0);
            assert!(
                v.totals.monthly.limited_char_pulls > v.totals.f2p.limited_char_pulls,
                "v{} monthly should exceed f2p",
                v.version_code
            );
            assert!(
                v.totals.monthly_bp.limited_char_pulls > v.totals.monthly.limited_char_pulls,
                "v{} monthly_bp should exceed monthly",
                v.version_code
            );
        }
    }

    #[test]
    fn test_parse_bookkeeping_tabs_sorts_semver_desc() {
        let html = r#"
            items.push({name: "F2P Summary", pageUrl: "x", gid: "1"});
            items.push({name: "3.8", pageUrl: "x", gid: "1473580868"});
            items.push({name: "4.0 WIP", pageUrl: "x", gid: "636563386"});
            items.push({name: "1.0", pageUrl: "x", gid: "633316948"});
        "#;
        let tabs = parse_bookkeeping_tabs(html);
        assert_eq!(tabs.len(), 3);
        assert_eq!(tabs[0].version_code, "4.0");
        assert!(tabs[0].is_wip);
        assert_eq!(tabs[1].version_code, "3.8");
        assert_eq!(tabs[2].version_code, "1.0");
    }

    #[test]
    fn test_parse_gviz_legacy_template_expands_daily_and_lunite() {
        let sample = r#"/*O_o*/
google.visualization.Query.setResponse({"table":{"cols":[{"label":"Legacy Patch"}],"rows":[
{"c":[null,null,null,null,null,null,null,null,null,{"v":"Version Length (Days)"},{"v":39}]},
{"c":[{"v":"Version 3.3 (30/4/2026)"},null,null,null,null,null,null,null,null,{"v":"Notes"}]},
{"c":[{"v":"Version Events"},{"v":400},{"v":5},{"v":0},{"v":5}]},
{"c":[{"v":"Gifts of Test"},null,{"v":5},null,{"v":5}]},
{"c":[{"v":"Event A"},{"v":400}]},
{"c":[{"v":"Mailbox/Miscellaneous"},{"v":450},{"v":0},{"v":0},{"v":0}]},
{"c":[{"v":"Maintenance Compensation"},{"v":300}]},
{"c":[{"v":"Discord Sign-in Event"},{"v":100}]},
{"c":[{"v":"Twitch Drops"},{"v":50}]},
{"c":[{"v":"Recurring Sources"},{"v":4340},{"v":7},{"v":7},{"v":12}]},
{"c":[{"v":"Daily Activity"},{"v":60},null,null,null,null,null,null,null,{"v":"Resets daily."}]},
{"c":[{"v":"Fantasies of the Thousand Gateways (x5)"},{"v":800}]},
{"c":[{"v":"Tower of Adversity"},{"v":800}]},
{"c":[{"v":"Endstate Matrix"},{"v":400}]},
{"c":[{"v":"Coral Shop"},null,{"v":7},{"v":7},{"v":7}]},
{"c":[{"v":"F2P Pioneer Podcast"},null,null,null,{"v":5}]},
{"c":[{"v":"Total F2P"},{"v":5190},{"v":12},{"v":7},{"v":17}]},
{"c":[{"v":"Paid Pioneer Podcast"},{"v":680},{"v":5},null,{"v":2}]},
{"c":[{"v":"Lunite Subscription"},{"v":90},null,null,null,null,null,null,null,{"v":"Resets daily."}]},
{"c":[{"v":"Total Paid"},{"v":9380},{"v":17},{"v":7},{"v":19}]}
]}});"#;
        let tab = SheetVersionTab {
            tab_name: "3.3".to_string(),
            version_code: "3.3".to_string(),
            is_wip: false,
            gid: "434698387".to_string(),
        };
        let parsed = parse_gviz_version_tab(&tab, sample).expect("legacy sample should parse");
        assert_eq!(parsed.release_date, "2026-04-30");
        assert_eq!(parsed.total_days, 39);
        assert_eq!(parsed.excluded_global_only.len(), 2);
        // Recurring: 60*39=2340 + 800 + 800 + 400 = 4340
        assert_eq!(parsed.categories[0].astrites, 4340);
        // F2P total: 4340 + 400 + 300 = 5040 (excluded 150 global-only)
        assert_eq!(parsed.totals.f2p.astrites, 5040);
        // Lunite: 9380 - 5190 - 680 = 3510 (= 90 * 39)
        assert_eq!(parsed.paid_addons.lunite_subscription.astrites, 3510);
        assert_eq!(parsed.totals.monthly.astrites, 5040 + 3510);
        assert_eq!(parsed.totals.monthly_bp.astrites, 5040 + 3510 + 680);
    }
}
