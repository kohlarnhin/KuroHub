use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, NaiveDateTime, TimeZone};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};

use crate::config::AppConfig;
use crate::manifest::build_http_client;
use crate::storage::{db_get_json, db_set_json};

const CN_GAMENOTICE_URL: &str =
    "https://aki-gm-resources-back.aki-game.com/gamenotice/G152/76402e5b20be2c39f095a152090afddc/zh-Hans.json";
const KURO_WIKI_HOME_URL: &str = "https://api.kurobbs.com/wiki/core/homepage/getPage";

/// 精确锁定的 28 天周期默认锚点（2026-12-12 实测校准）：
/// - 逆境深塔：2026-12-07 04:00 -> 2027-01-04 04:00（每 28 天周一 04:00 刷新）
/// - 冥歌海墟：2026-11-23 04:00 -> 2026-12-21 04:00（每 28 天周一 04:00 刷新，与深塔错开 14 天）
pub const DEFAULT_TOWER_ANCHOR: &str = "2026-12-07";
pub const DEFAULT_WHIWA_ANCHOR: &str = "2026-11-23";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VersionTimelineInfo {
    pub version_code: String, // e.g. "3.8"
    pub version_name: String, // e.g. "旧梦凋零的百合"
    pub start_time: String,   // "YYYY-MM-DD HH:MM:SS"
    pub end_time: String,     // "YYYY-MM-DD HH:MM:SS"
    pub start_unix: i64,
    pub end_unix: i64,
    pub total_days: u32,
    pub next_maint_time: String,
    pub next_open_time: String,
    pub next_open_unix: i64,
    pub calendar_image_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalendarBanner {
    pub id: String,
    pub title: String,
    /// "char_up" | "weapon_up" | "reverb_char" | "reverb_weapon"
    pub category: String,
    pub five_stars: Vec<String>,
    pub four_stars: Vec<String>,
    pub start_time: String,
    pub end_time: String,
    pub start_unix: i64,
    pub end_unix: i64,
    pub icon_urls: Vec<String>,
    /// 该 UP 角色对应的官方宽屏海报立绘（首页循环切换当期 UP 时同步切换背景主视觉）
    #[serde(default)]
    pub poster_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalendarEvent {
    pub id: String,
    pub title: String,
    /// "double_drop" | "signin" | "battlepass" | "event"
    pub category: String,
    pub start_time: String,
    pub end_time: String,
    pub start_unix: i64,
    pub end_unix: i64,
    pub image_url: String,
    pub link_url: String,
    #[serde(default)]
    pub wiki_entry_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WikiDetailSection {
    pub title: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WikiEventDetail {
    pub entry_id: String,
    pub title: String,
    pub cover_url: String,
    pub sections: Vec<WikiDetailSection>,
    pub wiki_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MatrixOfficialInfo {
    pub cycle_label: String, // e.g. "第二周期「险境强袭」"
    pub start_time: String,
    pub end_time: String,
    pub start_unix: i64,
    pub end_unix: i64,
    pub from_notice: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfficialCalendarSnapshot {
    pub fetched_at: String,
    pub fetched_unix: i64,
    pub version: VersionTimelineInfo,
    pub matrix: MatrixOfficialInfo,
    pub banners: Vec<CalendarBanner>,
    pub events: Vec<CalendarEvent>,
    /// 当期主推 UP 角色官方宽屏海报立绘（自动按当前卡池版本从库洛 Wiki 实时拉取）
    #[serde(default)]
    pub featured_poster_url: String,
    /// 当期主推 UP 角色官方竖版立绘 / 卡面图
    #[serde(default)]
    pub featured_portrait_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EndgameCycleItem {
    pub id: String,        // "tower" | "whiwa" | "matrix"
    pub name: String,      // "逆境深塔" | "冥歌海墟" | "终焉矩阵"
    pub subtitle: String,  // "28 天周期 · 周一 04:00" 或官方周期名
    pub cycle_key: String, // e.g. "tower_2026-12-07"
    pub start_time: String,
    pub end_time: String,
    pub start_unix: i64,
    pub end_unix: i64,
    pub calibratable: bool,
    pub source_note: String,
    pub completed_accounts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResetCountdownItem {
    pub id: String,
    pub name: String,
    pub desc: String,
    pub next_reset_time: String,
    pub next_reset_unix: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalendarResponse {
    pub snapshot: OfficialCalendarSnapshot,
    pub endgame_cycles: Vec<EndgameCycleItem>,
    pub resets: Vec<ResetCountdownItem>,
    pub from_cache: bool,
    pub fetch_warning: Option<String>,
    pub tower_anchor_date: String,
    pub whiwa_anchor_date: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedCalendarState {
    #[serde(default = "default_tower_anchor")]
    pub tower_anchor_date: String,
    #[serde(default = "default_whiwa_anchor")]
    pub whiwa_anchor_date: String,
    #[serde(default)]
    pub completed: BTreeMap<String, Vec<String>>,
    #[serde(default)]
    pub cached_snapshot: Option<OfficialCalendarSnapshot>,
}

fn default_tower_anchor() -> String {
    DEFAULT_TOWER_ANCHOR.to_string()
}

fn default_whiwa_anchor() -> String {
    DEFAULT_WHIWA_ANCHOR.to_string()
}

impl Default for PersistedCalendarState {
    fn default() -> Self {
        Self {
            tower_anchor_date: default_tower_anchor(),
            whiwa_anchor_date: default_whiwa_anchor(),
            completed: BTreeMap::new(),
            cached_snapshot: None,
        }
    }
}

pub fn load_calendar_state() -> PersistedCalendarState {
    if let Some(mut st) = db_get_json::<PersistedCalendarState>("wuwa", "calendar_state") {
        if st.tower_anchor_date.trim().is_empty() {
            st.tower_anchor_date = default_tower_anchor();
        }
        if st.whiwa_anchor_date.trim().is_empty() {
            st.whiwa_anchor_date = default_whiwa_anchor();
        }
        return st;
    }
    PersistedCalendarState::default()
}

pub fn save_calendar_state(st: &PersistedCalendarState) -> Result<(), String> {
    db_set_json("wuwa", "calendar_state", st)
}

// ================= 时间解析与周期推算工具 =================

fn parse_local_datetime(s: &str) -> Option<DateTime<Local>> {
    let trimmed = s.trim();
    for fmt in ["%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y/%m/%d %H:%M:%S", "%Y/%m/%d %H:%M"] {
        if let Ok(ndt) = NaiveDateTime::parse_from_str(trimmed, fmt) {
            if let Some(dt) = Local.from_local_datetime(&ndt).single() {
                return Some(dt);
            }
        }
    }
    None
}

/// 解析中文日期格式，例如 `2026年12月22日03:59` 或 `2026年12月3日10:00`
pub fn parse_cn_datetime(s: &str) -> Option<DateTime<Local>> {
    let (y_part, rest) = s.split_once('年')?;
    let (m_part, rest) = rest.split_once('月')?;
    let (d_part, rest) = rest.split_once('日')?;
    let year: i32 = y_part
        .chars()
        .rev()
        .take_while(|c| c.is_ascii_digit())
        .collect::<String>()
        .chars()
        .rev()
        .collect::<String>()
        .parse()
        .ok()?;
    let month: u32 = m_part.trim().parse().ok()?;
    let day: u32 = d_part.trim().parse().ok()?;

    // 提取紧跟的 HH:MM
    let time_digits: String = rest
        .trim()
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == ':')
        .collect();
    let (hh, mm) = if let Some((h, m)) = time_digits.split_once(':') {
        (h.parse::<u32>().ok()?, m.parse::<u32>().ok()?)
    } else {
        (4, 0)
    };
    let date = NaiveDate::from_ymd_opt(year, month, day)?;
    let ndt = date.and_hms_opt(hh, mm, 0)?;
    Local.from_local_datetime(&ndt).single()
}

fn fmt_dt(dt: DateTime<Local>) -> String {
    dt.format("%Y-%m-%d %H:%M:%S").to_string()
}

fn dt_from_ms(ms: i64) -> Option<DateTime<Local>> {
    Local.timestamp_millis_opt(ms).single()
}

fn strip_html(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    for ch in html.chars() {
        match ch {
            '<' => {
                in_tag = true;
                out.push('\n');
            }
            '>' => {
                in_tag = false;
            }
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.replace("&nbsp;", " ")
        .replace("&ldquo;", "“")
        .replace("&rdquo;", "”")
        .replace("&middot;", "·")
        .replace("&amp;", "&")
}

fn normalize_title_key(s: &str) -> String {
    s.chars()
        .filter(|c| {
            !c.is_whitespace()
                && !matches!(
                    *c,
                    '[' | ']' | '「' | '」' | '【' | '】' | '·' | '・' | '：' | ':' | '《' | '》'
                )
        })
        .collect::<String>()
        .to_lowercase()
}

fn extract_quoted_names(slice: &str) -> Vec<String> {
    let mut names = Vec::new();
    let mut cur = slice;
    while let Some(pos) = cur.find('「') {
        let after = &cur[pos + '「'.len_utf8()..];
        if let Some(end) = after.find('」') {
            let name = after[..end].trim();
            if !name.is_empty() && !names.iter().any(|x| x == name) {
                names.push(name.to_string());
            }
            cur = &after[end + '」'.len_utf8()..];
        } else {
            break;
        }
    }
    names
}

/// 从公告正文中解析 `5星角色/武器` 与 `4星角色/武器` UP 名单
fn parse_featured_from_notice(plain: &str) -> (Vec<String>, Vec<String>) {
    let compact: String = plain
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join(" ");

    let mut five_stars = Vec::new();
    let mut four_stars = Vec::new();

    if let Some(p5) = compact.find("5星") {
        let after5 = &compact[p5..];
        if let Some(p4) = after5.find("4星") {
            five_stars = extract_quoted_names(&after5[..p4]);
            let after4 = &after5[p4..];
            let end4 = after4
                .find("唤取概率")
                .or_else(|| after4.find('！'))
                .unwrap_or(after4.len().min(180));
            four_stars = extract_quoted_names(&after4[..end4]);
        } else {
            let end5 = after5
                .find("唤取概率")
                .or_else(|| after5.find('！'))
                .unwrap_or(after5.len().min(180));
            five_stars = extract_quoted_names(&after5[..end5]);
        }
    }
    (five_stars, four_stars)
}

/// 从公告正文解析 `✦活动时间✦` 后的精确起止时间
fn parse_activity_time_from_notice(
    plain: &str,
    version_start: DateTime<Local>,
    fallback_start: DateTime<Local>,
    fallback_end: DateTime<Local>,
) -> (DateTime<Local>, DateTime<Local>) {
    let lines: Vec<&str> = plain
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();
    for (idx, line) in lines.iter().enumerate() {
        let candidate = if line.contains('~') && line.contains('年') && line.contains('日') {
            Some(*line)
        } else if line.contains("活动时间") {
            lines.get(idx + 1).copied().filter(|n| n.contains('~'))
        } else {
            None
        };
        if let Some(range_line) = candidate {
            if let Some((left, right)) = range_line.split_once('~') {
                let start = if left.contains("更新后") {
                    version_start
                } else {
                    parse_cn_datetime(left).unwrap_or(fallback_start)
                };
                let end = parse_cn_datetime(right).unwrap_or(fallback_end);
                return (start, end);
            }
        }
    }
    (fallback_start, fallback_end)
}

/// 从版本更新说明正文解析【终焉矩阵】的周期名称与精确结束时间
pub fn parse_matrix_from_version_notice(
    plain: &str,
    version_start: DateTime<Local>,
    version_end: DateTime<Local>,
) -> MatrixOfficialInfo {
    for line in plain.lines() {
        let s = line.trim();
        if s.contains("终焉矩阵") && (s.contains("结束时间") || s.contains("关闭时间")) {
            let cycle_label = if let Some(after) = s.split("终焉矩阵").nth(1) {
                let cleaned = after
                    .trim_start_matches(|c| c == '】' || c == ']' || c == ' ' || c == '：' || c == ':');
                let end_idx = cleaned
                    .find("结束时间")
                    .or_else(|| cleaned.find("关闭时间"))
                    .unwrap_or(cleaned.len());
                let lbl = cleaned[..end_idx].trim();
                if lbl.is_empty() {
                    "当前版本周期".to_string()
                } else {
                    lbl.to_string()
                }
            } else {
                "当前版本周期".to_string()
            };

            if let Some(end_dt) = parse_cn_datetime(s) {
                return MatrixOfficialInfo {
                    cycle_label,
                    start_time: fmt_dt(version_start),
                    end_time: fmt_dt(end_dt),
                    start_unix: version_start.timestamp(),
                    end_unix: end_dt.timestamp(),
                    from_notice: true,
                };
            }
        }
    }

    MatrixOfficialInfo {
        cycle_label: "随当前版本同步刷新".to_string(),
        start_time: fmt_dt(version_start),
        end_time: fmt_dt(version_end),
        start_unix: version_start.timestamp(),
        end_unix: version_end.timestamp(),
        from_notice: false,
    }
}

fn classify_event_category(title: &str) -> String {
    if title.contains("声弦") || title.contains("回音") || title.contains("双倍") || title.contains("盈域") {
        "double_drop".to_string()
    } else if title.contains("赠礼") || title.contains("签到") || title.contains("风之所向") {
        "signin".to_string()
    } else if title.contains("先约电台") {
        "battlepass".to_string()
    } else {
        "event".to_string()
    }
}

/// 基于固定 28 天周期锚点（周一 04:00），计算覆盖 `now` 的当前周期 `(start, end, cycle_key)`
pub fn compute_28d_cycle(
    id: &str,
    anchor_date_str: &str,
    now: DateTime<Local>,
) -> (DateTime<Local>, DateTime<Local>, String) {
    let anchor_date = NaiveDate::parse_from_str(anchor_date_str.trim(), "%Y-%m-%d")
        .unwrap_or_else(|_| NaiveDate::from_ymd_opt(2026, 12, 7).unwrap());
    let anchor_ndt = anchor_date.and_hms_opt(4, 0, 0).unwrap();
    let anchor = Local
        .from_local_datetime(&anchor_ndt)
        .single()
        .unwrap_or(now);

    let period_secs: i64 = 28 * 86400;
    let diff = now.timestamp() - anchor.timestamp();
    let cycles = diff.div_euclid(period_secs);
    let start = anchor + Duration::seconds(cycles * period_secs);
    let end = start + Duration::seconds(period_secs);
    let cycle_key = format!("{id}_{}", start.format("%Y-%m-%d"));
    (start, end, cycle_key)
}

/// 计算每周一 04:00 刷新的周常周期（千道门扉的异想），返回 `(start, end, cycle_key)`
pub fn compute_weekly_cycle(
    id: &str,
    now: DateTime<Local>,
) -> (DateTime<Local>, DateTime<Local>, String) {
    let days_from_mon = now.weekday().num_days_from_monday() as i64;
    let this_mon_4 = (now.date_naive() - Duration::days(days_from_mon))
        .and_hms_opt(4, 0, 0)
        .and_then(|ndt| Local.from_local_datetime(&ndt).single())
        .unwrap_or(now);
    let start = if now < this_mon_4 {
        this_mon_4 - Duration::days(7)
    } else {
        this_mon_4
    };
    let end = start + Duration::days(7);
    let cycle_key = format!("{id}_{}", start.format("%Y-%m-%d"));
    (start, end, cycle_key)
}

fn compute_resets(now: DateTime<Local>) -> Vec<ResetCountdownItem> {
    // 1. 每日 04:00 刷新
    let today_4 = now
        .date_naive()
        .and_hms_opt(4, 0, 0)
        .and_then(|ndt| Local.from_local_datetime(&ndt).single())
        .unwrap_or(now);
    let next_daily = if now < today_4 {
        today_4
    } else {
        today_4 + Duration::days(1)
    };

    // 2. 每周一 04:00 刷新（战歌重奏周本 / 千道门扉 / 先约电台周任务）
    let days_from_mon = now.weekday().num_days_from_monday() as i64;
    let this_mon_4 = (now.date_naive() - Duration::days(days_from_mon))
        .and_hms_opt(4, 0, 0)
        .and_then(|ndt| Local.from_local_datetime(&ndt).single())
        .unwrap_or(now);
    let next_weekly = if now < this_mon_4 {
        this_mon_4
    } else {
        this_mon_4 + Duration::days(7)
    };

    vec![
        ResetCountdownItem {
            id: "daily".to_string(),
            name: "每日刷新".to_string(),
            desc: "每日活跃度 · 每日 04:00".to_string(),
            next_reset_time: fmt_dt(next_daily),
            next_reset_unix: next_daily.timestamp(),
        },
        ResetCountdownItem {
            id: "weekly".to_string(),
            name: "每周刷新".to_string(),
            desc: "战歌重奏 / 千道门扉 / 电台周任 · 周一 04:00".to_string(),
            next_reset_time: fmt_dt(next_weekly),
            next_reset_unix: next_weekly.timestamp(),
        },
    ]
}

// ================= 官方接口实时拉取与解析 =================

pub async fn fetch_official_calendar_snapshot(
    cfg: &AppConfig,
) -> Result<OfficialCalendarSnapshot, String> {
    let client = build_http_client(&cfg.custom_proxy)?;

    // 并行拉取：1) 官方游戏内公告 & 日历 JSON  2) 官方鸣潮 Wiki 公开首页 JSON
    let notice_fut = async {
        let mut last_err = String::new();
        for _ in 0..2 {
            match client
                .get(CN_GAMENOTICE_URL)
                .header("User-Agent", "Mozilla/5.0")
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => {
                    return resp
                        .json::<Value>()
                        .await
                        .map_err(|e| format!("解析官方游戏公告 JSON 失败: {e}"));
                }
                Ok(resp) => last_err = format!("官方游戏公告返回 HTTP {}", resp.status()),
                Err(e) => last_err = format!("请求官方游戏公告失败: {e}"),
            }
        }
        Err(last_err)
    };

    let wiki_fut = async {
        let mut last_err = String::new();
        for _ in 0..2 {
            match client
                .post(KURO_WIKI_HOME_URL)
                .header("User-Agent", "Mozilla/5.0")
                .header("wiki_type", "9")
                .header("source", "h5")
                .header("Origin", "https://wiki.kurobbs.com")
                .header("Referer", "https://wiki.kurobbs.com/")
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => {
                    return resp
                        .json::<Value>()
                        .await
                        .map_err(|e| format!("解析官方 Wiki JSON 失败: {e}"));
                }
                Ok(resp) => last_err = format!("官方 Wiki 返回 HTTP {}", resp.status()),
                Err(e) => last_err = format!("请求官方 Wiki 失败: {e}"),
            }
        }
        Err(last_err)
    };

    let (notice_res, wiki_res) = tokio::join!(notice_fut, wiki_fut);
    if notice_res.is_err() && wiki_res.is_err() {
        return Err(format!(
            "官方公告与 Wiki 均暂不可达：{} / {}",
            notice_res.unwrap_err(),
            wiki_res.unwrap_err()
        ));
    }

    let now = Local::now();

    // 1. 解析官方 Wiki 中的卡池图标与版本活动清单
    let mut wiki_banner_icons: HashMap<String, Vec<String>> = HashMap::new();
    let mut wiki_fallback_banners: Vec<CalendarBanner> = Vec::new();
    let mut events_map: BTreeMap<String, CalendarEvent> = BTreeMap::new();

    if let Ok(wiki_json) = &wiki_res {
        if let Some(side_modules) = wiki_json
            .pointer("/data/contentJson/sideModules")
            .and_then(Value::as_array)
        {
            for sm in side_modules {
                let sm_title = sm.get("title").and_then(Value::as_str).unwrap_or("");
                if sm_title == "角色活动唤取" || sm_title == "武器活动唤取" {
                    let cat = if sm_title == "角色活动唤取" {
                        "char_up"
                    } else {
                        "weapon_up"
                    };
                    if let Some(tabs) = sm
                        .pointer("/content/tabs")
                        .and_then(Value::as_array)
                    {
                        for (idx, tab) in tabs.iter().enumerate() {
                            let tname = tab
                                .get("name")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .trim()
                                .to_string();
                            let imgs: Vec<String> = tab
                                .get("imgs")
                                .and_then(Value::as_array)
                                .map(|arr| {
                                    arr.iter()
                                        .filter_map(|x| x.get("img").and_then(Value::as_str))
                                        .map(str::to_string)
                                        .collect()
                                })
                                .unwrap_or_default();
                            if !tname.is_empty() && !imgs.is_empty() {
                                wiki_banner_icons.insert(normalize_title_key(&tname), imgs.clone());
                            }
                            if let Some(dr) = tab
                                .pointer("/countDown/dateRange")
                                .and_then(Value::as_array)
                            {
                                if dr.len() >= 2 {
                                    if let (Some(s), Some(e)) = (
                                        dr[0].as_str().and_then(parse_local_datetime),
                                        dr[1].as_str().and_then(parse_local_datetime),
                                    ) {
                                        wiki_fallback_banners.push(CalendarBanner {
                                            id: format!("wiki_{cat}_{idx}"),
                                            title: tname,
                                            category: cat.to_string(),
                                            five_stars: Vec::new(),
                                            four_stars: Vec::new(),
                                            start_time: fmt_dt(s),
                                            end_time: fmt_dt(e),
                                            start_unix: s.timestamp(),
                                            end_unix: e.timestamp(),
                                            icon_urls: imgs,
                                            poster_url: String::new(),
                                        });
                                    }
                                }
                            }
                        }
                    }
                } else if sm_title == "版本活动" {
                    if let Some(items) = sm.get("content").and_then(Value::as_array) {
                        for (idx, it) in items.iter().enumerate() {
                            let title = it
                                .get("title")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .trim()
                                .to_string();
                            if title.is_empty() {
                                continue;
                            }
                            if let Some(dr) = it
                                .pointer("/countDown/dateRange")
                                .and_then(Value::as_array)
                            {
                                if dr.len() >= 2 {
                                    if let (Some(s), Some(e)) = (
                                        dr[0].as_str().and_then(parse_local_datetime),
                                        dr[1].as_str().and_then(parse_local_datetime),
                                    ) {
                                        let key = normalize_title_key(&title);
                                        let img = it
                                            .get("contentUrl")
                                            .and_then(Value::as_str)
                                            .unwrap_or("")
                                            .to_string();
                                        let link = it
                                            .pointer("/linkConfig/linkUrl")
                                            .and_then(Value::as_str)
                                            .unwrap_or("")
                                            .to_string();
                                        let entry_id = it
                                            .pointer("/linkConfig/entryId")
                                            .and_then(|v| {
                                                v.as_str()
                                                    .map(str::to_string)
                                                    .or_else(|| v.as_u64().map(|n| n.to_string()))
                                            })
                                            .unwrap_or_default();
                                        events_map.insert(
                                            key,
                                            CalendarEvent {
                                                id: format!("wiki_ev_{idx}"),
                                                category: classify_event_category(&title),
                                                title,
                                                start_time: fmt_dt(s),
                                                end_time: fmt_dt(e),
                                                start_unix: s.timestamp(),
                                                end_unix: e.timestamp(),
                                                image_url: img,
                                                link_url: link,
                                                wiki_entry_id: entry_id,
                                            },
                                        );
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. 解析官方游戏内公告（版本时间、下版本开启、终焉矩阵、完整 UP 卡池名单）
    let mut version_code = "当前版本".to_string();
    let mut version_name = String::new();
    let mut version_start = now - Duration::days(20);
    let mut version_end = now + Duration::days(20);
    let mut calendar_image_url = String::new();
    let mut matrix_info = MatrixOfficialInfo {
        cycle_label: "随当前版本同步刷新".to_string(),
        start_time: fmt_dt(version_start),
        end_time: fmt_dt(version_end),
        start_unix: version_start.timestamp(),
        end_unix: version_end.timestamp(),
        from_notice: false,
    };
    let mut banners: Vec<CalendarBanner> = Vec::new();

    if let Ok(notice_json) = &notice_res {
        // 2a. 从 calendar[0].timeline 拿到最精准的版本起止日期与官方原版日历图
        if let Some(cal0) = notice_json
            .get("calendar")
            .and_then(Value::as_array)
            .and_then(|arr| arr.first())
        {
            if let Some(bg) = cal0.get("backgroundUrl").and_then(Value::as_str) {
                calendar_image_url = bg.to_string();
            }
            if let Some(tl) = cal0.get("timeline") {
                if let Some(sd) = tl
                    .get("startDate")
                    .and_then(Value::as_str)
                    .and_then(parse_local_datetime)
                {
                    version_start = sd;
                }
                if let Some(ed) = tl
                    .get("endDate")
                    .and_then(Value::as_str)
                    .and_then(parse_local_datetime)
                {
                    version_end = ed;
                }
            }
        }

        // 2b. 从 game 公告提取版本名、版本号、终焉矩阵精确结束时间 & 先约电台
        if let Some(game_arr) = notice_json.get("game").and_then(Value::as_array) {
            for item in game_arr {
                let tab_title = item
                    .get("tabTitle")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .replace('\n', " ")
                    .trim()
                    .to_string();
                let raw_html = item
                    .get("textContent")
                    .or_else(|| item.get("content"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let plain = strip_html(raw_html);

                if tab_title.contains("版本内容说明") {
                    // 提取版本号（如 "3.8"）和版本名（如 "旧梦凋零的百合"）
                    if let Some(vp) = tab_title.find("版本") {
                        let before = &tab_title[..vp];
                        let ver: String = before
                            .chars()
                            .rev()
                            .take_while(|c| c.is_ascii_digit() || *c == '.')
                            .collect::<String>()
                            .chars()
                            .rev()
                            .collect();
                        if !ver.is_empty() {
                            version_code = ver;
                        }
                    }
                    let quoted = extract_quoted_names(&tab_title);
                    if let Some(first_q) = quoted.first() {
                        version_name = first_q.clone();
                    }

                    matrix_info =
                        parse_matrix_from_version_notice(&plain, version_start, version_end);
                } else if tab_title.contains("先约电台") {
                    let s = item
                        .get("startTimeMs")
                        .and_then(Value::as_i64)
                        .and_then(dt_from_ms)
                        .unwrap_or(version_start);
                    let e = item
                        .get("endTimeMs")
                        .and_then(Value::as_i64)
                        .and_then(dt_from_ms)
                        .unwrap_or(version_end);
                    let title = "先约电台（大月卡）".to_string();
                    events_map
                        .entry(normalize_title_key(&title))
                        .or_insert(CalendarEvent {
                            id: format!(
                                "notice_{}",
                                item.get("id").and_then(Value::as_str).unwrap_or("bp")
                            ),
                            title,
                            category: "battlepass".to_string(),
                            start_time: fmt_dt(s),
                            end_time: fmt_dt(e),
                            start_unix: s.timestamp(),
                            end_unix: e.timestamp(),
                            image_url: String::new(),
                            link_url: String::new(),
                            wiki_entry_id: String::new(),
                        });
                }
            }
        }

        // 2c. 从 recommend 公告提取当期全部 UP 卡池（含 5★/4★ 名单）并匹配官方 Wiki 头像
        if let Some(rec_arr) = notice_json.get("recommend").and_then(Value::as_array) {
            for item in rec_arr {
                let raw_title = item
                    .get("tabTitle")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim();
                if !raw_title.contains("唤取") {
                    continue;
                }
                let category = if raw_title.contains("忆旅") && raw_title.contains("武器") {
                    "reverb_weapon"
                } else if raw_title.contains("忆旅") {
                    "reverb_char"
                } else if raw_title.contains("武器") {
                    "weapon_up"
                } else {
                    "char_up"
                };

                // 取第一行作为简洁池名，去掉方括号/书名号
                let first_line = raw_title.lines().next().unwrap_or(raw_title).trim();
                let clean_title = first_line
                    .replace("武器活动唤取", "")
                    .replace("角色活动唤取", "")
                    .trim()
                    .trim_matches(|c| c == '[' || c == ']' || c == '「' || c == '」')
                    .to_string();

                let raw_html = item
                    .get("content")
                    .or_else(|| item.get("textContent"))
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let plain = strip_html(raw_html);
                let (five_stars, four_stars) = parse_featured_from_notice(&plain);

                let fb_s = item
                    .get("startTimeMs")
                    .and_then(Value::as_i64)
                    .and_then(dt_from_ms)
                    .unwrap_or(version_start);
                let fb_e = item
                    .get("endTimeMs")
                    .and_then(Value::as_i64)
                    .and_then(dt_from_ms)
                    .unwrap_or(version_end);
                let (st, et) =
                    parse_activity_time_from_notice(&plain, version_start, fb_s, fb_e);

                let icon_urls = wiki_banner_icons
                    .get(&normalize_title_key(&clean_title))
                    .cloned()
                    .unwrap_or_default();

                banners.push(CalendarBanner {
                    id: item
                        .get("id")
                        .and_then(Value::as_str)
                        .unwrap_or(&clean_title)
                        .to_string(),
                    title: clean_title,
                    category: category.to_string(),
                    five_stars,
                    four_stars,
                    start_time: fmt_dt(st),
                    end_time: fmt_dt(et),
                    start_unix: st.timestamp(),
                    end_unix: et.timestamp(),
                    icon_urls,
                    poster_url: String::new(),
                });
            }
        }
    }

    if banners.is_empty() && !wiki_fallback_banners.is_empty() {
        banners = wiki_fallback_banners;
    }

    let mut events: Vec<CalendarEvent> = events_map.into_values().collect();
    events.sort_by(|a, b| a.end_unix.cmp(&b.end_unix).then_with(|| a.start_unix.cmp(&b.start_unix)));

    // 3. 按当期活跃 UP 角色卡池自动补齐每个角色卡池的官方宽屏「海报立绘」与主推立绘
    let (featured_poster_url, featured_portrait_url) =
        enrich_banners_and_featured_art(&client, &mut banners, now.timestamp()).await;

    let total_days = ((version_end.timestamp() - version_start.timestamp() + 3600) / 86400).max(1) as u32;
    let next_maint = version_end + Duration::seconds(1);
    let next_open = next_maint + Duration::hours(7); // 常规 04:00 维护 -> 11:00 开服

    Ok(OfficialCalendarSnapshot {
        fetched_at: fmt_dt(now),
        fetched_unix: now.timestamp(),
        version: VersionTimelineInfo {
            version_code,
            version_name,
            start_time: fmt_dt(version_start),
            end_time: fmt_dt(version_end),
            start_unix: version_start.timestamp(),
            end_unix: version_end.timestamp(),
            total_days,
            next_maint_time: fmt_dt(next_maint),
            next_open_time: fmt_dt(next_open),
            next_open_unix: next_open.timestamp(),
            calendar_image_url,
        },
        matrix: matrix_info,
        banners,
        events,
        featured_poster_url,
        featured_portrait_url,
    })
}

fn norm_char_name(raw: &str) -> String {
    raw.chars()
        .filter(|c| !c.is_whitespace() && *c != '·' && *c != '・' && *c != '•' && *c != '-' && *c != '—')
        .collect::<String>()
        .to_lowercase()
}

/// 根据当前活跃 UP 角色卡池，自动从库洛鸣潮官方 Wiki 角色图鉴补齐每个当期角色池的官方宽屏海报立绘
async fn enrich_banners_and_featured_art(
    client: &reqwest::Client,
    banners: &mut [CalendarBanner],
    now_unix: i64,
) -> (String, String) {
    let page_resp = match client
        .post("https://api.kurobbs.com/wiki/core/catalogue/item/getPage")
        .header("User-Agent", "Mozilla/5.0")
        .header("wiki_type", "9")
        .header("source", "h5")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body("catalogueId=1105&limit=200&page=1")
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r.json::<Value>().await.ok(),
        _ => None,
    };

    let records = page_resp
        .as_ref()
        .and_then(|j| j.pointer("/data/results/records"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();

    let mut primary_poster = String::new();
    let mut primary_portrait = String::new();
    let mut fetched_posters: HashMap<String, (String, String)> = HashMap::new();

    for b in banners.iter_mut() {
        let is_char_pool = b.category == "char_up" || b.category == "reverb_char";
        let is_active = b.end_unix == 0 || b.end_unix > now_unix;
        if !is_char_pool || !is_active {
            continue;
        }
        let Some(char_name) = b.five_stars.first().map(|s| s.trim()).filter(|s| !s.is_empty()) else {
            continue;
        };
        let target_norm = norm_char_name(char_name);
        if let Some((p, port)) = fetched_posters.get(&target_norm) {
            b.poster_url = p.clone();
            if primary_poster.is_empty() && !p.is_empty() {
                primary_poster = p.clone();
                primary_portrait = port.clone();
            }
            continue;
        }

        let entry_id = records.iter().find_map(|rec| {
            let n = rec.get("name").and_then(Value::as_str).unwrap_or("");
            let nn = norm_char_name(n);
            if nn == target_norm || nn.contains(&target_norm) || target_norm.contains(&nn) {
                rec.get("entryId")
                    .and_then(Value::as_i64)
                    .map(|v| v.to_string())
                    .or_else(|| rec.get("entryId").and_then(Value::as_str).map(str::to_string))
            } else {
                None
            }
        });

        let Some(eid) = entry_id else {
            continue;
        };

        let det_resp = match client
            .post("https://api.kurobbs.com/wiki/core/catalogue/item/getEntryDetail")
            .header("User-Agent", "Mozilla/5.0")
            .header("wiki_type", "9")
            .header("source", "h5")
            .header("Content-Type", "application/x-www-form-urlencoded")
            .body(format!("id={eid}"))
            .send()
            .await
        {
            Ok(r) if r.status().is_success() => r.json::<Value>().await.ok(),
            _ => None,
        };

        let mut poster_url = String::new();
        let mut portrait_url = b.icon_urls.first().cloned().unwrap_or_default();

        if let Some(figures) = det_resp
            .as_ref()
            .and_then(|j| j.pointer("/data/content/modules/0/components/0/role/figures"))
            .and_then(Value::as_array)
        {
            for fig in figures {
                let fname = fig.get("name").and_then(Value::as_str).unwrap_or("");
                let url = fig.get("url").and_then(Value::as_str).unwrap_or("").trim();
                if url.is_empty() {
                    continue;
                }
                if fname.contains("海报") {
                    poster_url = url.to_string();
                } else if (fname.contains("基础") || fname == "立绘") && portrait_url.is_empty() {
                    portrait_url = url.to_string();
                }
            }
            if poster_url.is_empty() {
                if let Some(last) = figures.last().and_then(|f| f.get("url")).and_then(Value::as_str) {
                    poster_url = last.to_string();
                }
            }
        }

        b.poster_url = poster_url.clone();
        fetched_posters.insert(target_norm, (poster_url.clone(), portrait_url.clone()));
        if primary_poster.is_empty() && !poster_url.is_empty() {
            primary_poster = poster_url;
            primary_portrait = portrait_url;
        }
    }

    if primary_portrait.is_empty() {
        primary_portrait = banners
            .iter()
            .find_map(|b| b.icon_urls.first().cloned())
            .unwrap_or_default();
    }

    (primary_poster, primary_portrait)
}

fn prune_expired_snapshot_items(snap: &mut OfficialCalendarSnapshot, now_unix: i64) {
    // 清理上版本已过期的卡池（仅当仍有活跃/未结束卡池时过滤，避免断网离线兜底全空）
    let active_banners: Vec<CalendarBanner> = snap
        .banners
        .iter()
        .filter(|b| b.end_unix == 0 || b.end_unix > now_unix)
        .cloned()
        .collect();
    if !active_banners.is_empty() {
        snap.banners = active_banners;
    }

    // 自动清理已结束的旧版本活动，保留进行中与常驻活动
    snap.events
        .retain(|ev| ev.end_unix == 0 || ev.end_unix > now_unix);
}

fn prune_stale_completed_cycles(state: &mut PersistedCalendarState, active_keys: &[&str]) -> bool {
    let before = state.completed.len();
    state
        .completed
        .retain(|k, _| active_keys.iter().any(|ak| ak == k));
    state.completed.len() != before
}

fn is_snapshot_stale_for_version_rollover(snap: &OfficialCalendarSnapshot, now_unix: i64) -> bool {
    // 1. 当前缓存版本已到达结束时间（例如 3.8 结束、4.0 开启）-> 立刻失效缓存重拉
    if snap.version.end_unix > 0 && now_unix >= snap.version.end_unix {
        return true;
    }
    // 2. 缓存中包含已到期的卡池或活动 -> 立刻刷新清理上期残留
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

fn assemble_calendar_response(
    state: &mut PersistedCalendarState,
    mut snapshot: OfficialCalendarSnapshot,
    from_cache: bool,
    fetch_warning: Option<String>,
) -> CalendarResponse {
    let now = Local::now();
    let now_unix = now.timestamp();

    prune_expired_snapshot_items(&mut snapshot, now_unix);

    let (tower_s, tower_e, tower_key) =
        compute_28d_cycle("tower", &state.tower_anchor_date, now);
    let (whiwa_s, whiwa_e, whiwa_key) =
        compute_28d_cycle("whiwa", &state.whiwa_anchor_date, now);
    let (gw_s, gw_e, gw_key) = compute_weekly_cycle("gateways", now);

    let matrix_end_date = snapshot
        .matrix
        .end_time
        .get(0..10)
        .unwrap_or("current");
    let matrix_key = format!("matrix_{matrix_end_date}");

    // 自动清理已过期的历史周期打卡记录，只保留当前周期（换期/换版本零垃圾残留）
    if prune_stale_completed_cycles(
        state,
        &[
            tower_key.as_str(),
            whiwa_key.as_str(),
            matrix_key.as_str(),
            gw_key.as_str(),
        ],
    ) {
        let _ = save_calendar_state(state);
    }

    let endgame_cycles = vec![
        EndgameCycleItem {
            id: "tower".to_string(),
            name: "逆境深塔".to_string(),
            subtitle: "28 天周期 · 周一 04:00 刷新".to_string(),
            cycle_key: tower_key.clone(),
            start_time: fmt_dt(tower_s),
            end_time: fmt_dt(tower_e),
            start_unix: tower_s.timestamp(),
            end_unix: tower_e.timestamp(),
            calibratable: true,
            source_note: format!("基于 28 天固定周期推算（锚点 {}）", state.tower_anchor_date),
            completed_accounts: state.completed.get(&tower_key).cloned().unwrap_or_default(),
        },
        EndgameCycleItem {
            id: "whiwa".to_string(),
            name: "冥歌海墟".to_string(),
            subtitle: "28 天周期 · 与深塔交错 14 天".to_string(),
            cycle_key: whiwa_key.clone(),
            start_time: fmt_dt(whiwa_s),
            end_time: fmt_dt(whiwa_e),
            start_unix: whiwa_s.timestamp(),
            end_unix: whiwa_e.timestamp(),
            calibratable: true,
            source_note: format!("基于 28 天固定周期推算（锚点 {}）", state.whiwa_anchor_date),
            completed_accounts: state.completed.get(&whiwa_key).cloned().unwrap_or_default(),
        },
        EndgameCycleItem {
            id: "matrix".to_string(),
            name: "终焉矩阵".to_string(),
            subtitle: snapshot.matrix.cycle_label.clone(),
            cycle_key: matrix_key.clone(),
            start_time: snapshot.matrix.start_time.clone(),
            end_time: snapshot.matrix.end_time.clone(),
            start_unix: snapshot.matrix.start_unix,
            end_unix: snapshot.matrix.end_unix,
            calibratable: false,
            source_note: if snapshot.matrix.from_notice {
                "自动解析自官方版本公告原文".to_string()
            } else {
                "随当前大版本结束同步换期".to_string()
            },
            completed_accounts: state.completed.get(&matrix_key).cloned().unwrap_or_default(),
        },
        EndgameCycleItem {
            id: "gateways".to_string(),
            name: "千道门扉的异想".to_string(),
            subtitle: "每周挑战 · 周一 04:00 刷新".to_string(),
            cycle_key: gw_key.clone(),
            start_time: fmt_dt(gw_s),
            end_time: fmt_dt(gw_e),
            start_unix: gw_s.timestamp(),
            end_unix: gw_e.timestamp(),
            calibratable: false,
            source_note: "每周一 04:00 固定刷新（周常肉鸽挑战）".to_string(),
            completed_accounts: state.completed.get(&gw_key).cloned().unwrap_or_default(),
        },
    ];

    CalendarResponse {
        snapshot,
        endgame_cycles,
        resets: compute_resets(now),
        from_cache,
        fetch_warning,
        tower_anchor_date: state.tower_anchor_date.clone(),
        whiwa_anchor_date: state.whiwa_anchor_date.clone(),
    }
}

/// 获取版本日历（1 小时内直接使用本地缓存秒开；超过 1 小时或点击强制刷新时拉取官方接口，断网自动回退缓存）
pub async fn get_calendar_data(
    cfg: &AppConfig,
    force_refresh: bool,
) -> Result<CalendarResponse, String> {
    let mut state = load_calendar_state();
    let now_unix = Local::now().timestamp();

    if !force_refresh {
        if let Some(cached) = state.cached_snapshot.clone() {
            if now_unix - cached.fetched_unix < 3600
                && !cached.banners.is_empty()
                && !cached.featured_poster_url.is_empty()
                && !is_snapshot_stale_for_version_rollover(&cached, now_unix)
            {
                return Ok(assemble_calendar_response(
                    &mut state,
                    cached,
                    true,
                    None,
                ));
            }
        }
    }

    match fetch_official_calendar_snapshot(cfg).await {
        Ok(mut snap) => {
            prune_expired_snapshot_items(&mut snap, now_unix);
            state.cached_snapshot = Some(snap.clone());
            let resp = assemble_calendar_response(&mut state, snap, false, None);
            let _ = save_calendar_state(&state);
            Ok(resp)
        }
        Err(err) => {
            if let Some(cached) = state.cached_snapshot.clone() {
                Ok(assemble_calendar_response(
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

pub fn toggle_cycle_account_done(
    cycle_key: &str,
    account_key: &str,
) -> Result<Vec<String>, String> {
    let mut st = load_calendar_state();
    let entry = st.completed.entry(cycle_key.to_string()).or_default();
    if let Some(pos) = entry.iter().position(|k| k == account_key) {
        entry.remove(pos);
    } else {
        entry.push(account_key.to_string());
    }
    let updated = entry.clone();
    save_calendar_state(&st)?;
    Ok(updated)
}

/// 手动校准深塔或海墟的下次刷新日期（YYYY-MM-DD，将自动反推当期起点作为 28 天锚点）
pub fn calibrate_cycle_anchor(mode: &str, next_reset_date: &str) -> Result<String, String> {
    let next_d = NaiveDate::parse_from_str(next_reset_date.trim(), "%Y-%m-%d")
        .map_err(|_| "日期格式应为 YYYY-MM-DD（例如 2027-01-04）".to_string())?;
    let anchor_str = (next_d - Duration::days(28))
        .format("%Y-%m-%d")
        .to_string();

    let mut st = load_calendar_state();
    match mode {
        "tower" => st.tower_anchor_date = anchor_str.clone(),
        "whiwa" => st.whiwa_anchor_date = anchor_str.clone(),
        _ => return Err("仅支持校准 tower（逆境深塔）或 whiwa（冥歌海墟）".to_string()),
    }
    save_calendar_state(&st)?;
    Ok(anchor_str)
}

/// 按需拉取官方库洛 Wiki 单个活动词条详情（支持鸣潮 wiki_type=9 与战双 wiki_type=2）
pub async fn fetch_wiki_event_detail(
    cfg: &AppConfig,
    entry_id: &str,
    wiki_type_opt: Option<&str>,
) -> Result<WikiEventDetail, String> {
    let eid = entry_id.trim();
    if eid.is_empty() || !eid.bytes().all(|b| b.is_ascii_digit()) {
        return Err("无效的 Wiki 词条 ID".to_string());
    }
    let wiki_type = match wiki_type_opt.map(str::trim) {
        Some("2") => "2",
        _ => "9",
    };
    let client = build_http_client(&cfg.custom_proxy)?;
    let resp = client
        .post("https://api.kurobbs.com/wiki/core/catalogue/item/getEntryDetail")
        .header("User-Agent", "Mozilla/5.0")
        .header("wiki_type", wiki_type)
        .header("source", "h5")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(format!("id={eid}"))
        .send()
        .await
        .map_err(|e| format!("拉取 Wiki 活动详情失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Wiki 接口返回 HTTP {}", resp.status()));
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析 Wiki 详情失败: {e}"))?;
    let data = body
        .get("data")
        .ok_or_else(|| "Wiki 详情数据为空".to_string())?;
    let title = data
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("活动说明")
        .trim()
        .to_string();

    let mut cover_url = data
        .pointer("/content/mediaList/0/url")
        .or_else(|| data.pointer("/content/mediaList/0/imgUrl"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();

    let mut sections = Vec::new();
    if let Some(mods) = data.pointer("/content/modules").and_then(Value::as_array) {
        for m in mods {
            let m_title = m
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim()
                .to_string();
            let mut parts = Vec::new();
            if let Some(comps) = m.get("components").and_then(Value::as_array) {
                for comp in comps {
                    if let Some(raw_c) = comp.get("content").and_then(Value::as_str) {
                        // 若 mediaList 无封面，从词条正文 HTML 中自动提取第一张高清活动配图
                        if cover_url.is_empty() {
                            if let Some(img_u) = extract_first_hd_img_from_html(raw_c) {
                                cover_url = img_u;
                            }
                        }
                        let cleaned = strip_html(raw_c)
                            .replace("&lt;", "<")
                            .replace("&gt;", ">");
                        let lines: Vec<String> = cleaned
                            .lines()
                            .map(str::trim)
                            .filter(|l| !l.is_empty())
                            .map(str::to_string)
                            .collect();
                        if !lines.is_empty() {
                            parts.push(lines.join("\n"));
                        }
                    }
                }
            }
            if !parts.is_empty() {
                sections.push(WikiDetailSection {
                    title: if m_title.is_empty() {
                        "详情".to_string()
                    } else {
                        m_title
                    },
                    text: parts.join("\n\n"),
                });
            }
        }
    }

    let slug = if wiki_type == "2" { "pns" } else { "mc" };
    Ok(WikiEventDetail {
        entry_id: eid.to_string(),
        title,
        cover_url,
        sections,
        wiki_url: format!("https://wiki.kurobbs.com/{slug}/item/{eid}"),
    })
}

fn extract_first_hd_img_from_html(html: &str) -> Option<String> {
    let mut rest = html;
    while let Some(pos) = rest.find("src=\"") {
        let after = &rest[pos + 5..];
        let Some(end) = after.find('"') else {
            break;
        };
        let url = after[..end].trim();
        let lower = url.to_lowercase();
        let is_img = lower.starts_with("http")
            && (lower.contains(".png")
                || lower.contains(".jpg")
                || lower.contains(".jpeg")
                || lower.contains(".webp"));
        let is_junk = lower.contains("wikimcbg") || lower.contains("/newhead/");
        if is_img && !is_junk {
            return Some(url.to_string());
        }
        rest = &after[end + 1..];
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compute_weekly_cycle_monday_4am_boundary() {
        // 周日 00:22 -> 本期应为上周一 04:00 至下周一 04:00
        let sun = Local
            .from_local_datetime(
                &NaiveDate::from_ymd_opt(2026, 12, 13)
                    .unwrap()
                    .and_hms_opt(0, 22, 0)
                    .unwrap(),
            )
            .single()
            .unwrap();
        let (s, e, k) = compute_weekly_cycle("gateways", sun);
        assert_eq!(k, "gateways_2026-12-07");
        assert_eq!(s.format("%Y-%m-%d %H:%M").to_string(), "2026-12-07 04:00");
        assert_eq!(e.format("%Y-%m-%d %H:%M").to_string(), "2026-12-14 04:00");

        // 周一 03:59 -> 尚未刷新，仍属上周周期
        let mon_before = Local
            .from_local_datetime(
                &NaiveDate::from_ymd_opt(2026, 12, 14)
                    .unwrap()
                    .and_hms_opt(3, 59, 0)
                    .unwrap(),
            )
            .single()
            .unwrap();
        let (_, _, k_before) = compute_weekly_cycle("gateways", mon_before);
        assert_eq!(k_before, "gateways_2026-12-07");

        // 周一 04:01 -> 已进入新一周
        let mon_after = Local
            .from_local_datetime(
                &NaiveDate::from_ymd_opt(2026, 12, 14)
                    .unwrap()
                    .and_hms_opt(4, 1, 0)
                    .unwrap(),
            )
            .single()
            .unwrap();
        let (s2, e2, k_after) = compute_weekly_cycle("gateways", mon_after);
        assert_eq!(k_after, "gateways_2026-12-14");
        assert_eq!(s2.format("%Y-%m-%d %H:%M").to_string(), "2026-12-14 04:00");
        assert_eq!(e2.format("%Y-%m-%d %H:%M").to_string(), "2026-12-21 04:00");
    }

    #[test]
    fn test_version_rollover_auto_cleanup() {
        let now_unix = 1800000000i64;
        let mut snap = OfficialCalendarSnapshot {
            fetched_at: "2026-12-22 11:00:00".to_string(),
            fetched_unix: now_unix - 100,
            version: VersionTimelineInfo {
                version_code: "3.8".to_string(),
                version_name: "旧版本".to_string(),
                start_time: String::new(),
                end_time: String::new(),
                start_unix: now_unix - 3_000_000,
                end_unix: now_unix - 10, // 已结束，应触发失效
                total_days: 42,
                next_maint_time: String::new(),
                next_open_time: String::new(),
                next_open_unix: 0,
                calendar_image_url: String::new(),
            },
            matrix: MatrixOfficialInfo {
                cycle_label: String::new(),
                start_time: String::new(),
                end_time: String::new(),
                start_unix: 0,
                end_unix: 0,
                from_notice: false,
            },
            banners: vec![
                CalendarBanner {
                    id: "old".to_string(),
                    title: "旧版本卡池".to_string(),
                    category: "char_up".to_string(),
                    five_stars: vec![],
                    four_stars: vec![],
                    start_time: String::new(),
                    end_time: String::new(),
                    start_unix: now_unix - 1000,
                    end_unix: now_unix - 10,
                    icon_urls: vec![],
                    poster_url: String::new(),
                },
                CalendarBanner {
                    id: "new".to_string(),
                    title: "4.0新卡池".to_string(),
                    category: "char_up".to_string(),
                    five_stars: vec![],
                    four_stars: vec![],
                    start_time: String::new(),
                    end_time: String::new(),
                    start_unix: now_unix - 10,
                    end_unix: now_unix + 1_000_000,
                    icon_urls: vec![],
                    poster_url: String::new(),
                },
            ],
            events: vec![
                CalendarEvent {
                    id: "old_ev".to_string(),
                    title: "已结束旧活动".to_string(),
                    category: "event".to_string(),
                    start_time: String::new(),
                    end_time: String::new(),
                    start_unix: now_unix - 1000,
                    end_unix: now_unix - 5,
                    image_url: String::new(),
                    link_url: String::new(),
                    wiki_entry_id: String::new(),
                },
                CalendarEvent {
                    id: "new_ev".to_string(),
                    title: "4.0新活动".to_string(),
                    category: "event".to_string(),
                    start_time: String::new(),
                    end_time: String::new(),
                    start_unix: now_unix - 5,
                    end_unix: now_unix + 800_000,
                    image_url: String::new(),
                    link_url: String::new(),
                    wiki_entry_id: String::new(),
                },
            ],
            featured_poster_url: String::new(),
            featured_portrait_url: String::new(),
        };

        assert!(is_snapshot_stale_for_version_rollover(&snap, now_unix));
        prune_expired_snapshot_items(&mut snap, now_unix);
        assert_eq!(snap.banners.len(), 1);
        assert_eq!(snap.banners[0].id, "new");
        assert_eq!(snap.events.len(), 1);
        assert_eq!(snap.events[0].id, "new_ev");

        let mut st = PersistedCalendarState::default();
        st.completed.insert("tower_2026-11-09".to_string(), vec!["cn_1".to_string()]);
        st.completed.insert("matrix_2026-12-22".to_string(), vec!["cn_1".to_string()]);
        st.completed.insert("tower_2026-12-07".to_string(), vec!["cn_1".to_string()]);
        let pruned = prune_stale_completed_cycles(
            &mut st,
            &["tower_2026-12-07", "whiwa_2026-11-23", "matrix_2027-02-02", "gateways_2026-12-21"],
        );
        assert!(pruned);
        assert_eq!(st.completed.len(), 1);
        assert!(st.completed.contains_key("tower_2026-12-07"));
    }
}
