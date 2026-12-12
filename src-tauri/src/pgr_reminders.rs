use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, TimeZone, Weekday};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::ffi::OsStr;
use std::fs;
use std::os::windows::ffi::OsStrExt;
use windows::core::{HSTRING, PCWSTR};
use windows::Data::Xml::Dom::XmlDocument;
use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE,
    REG_OPTION_NON_VOLATILE, REG_SZ,
};

use crate::config::data_dir;
use crate::pgr::resolve_current_clash_end;
use crate::storage::{db_get_json, db_set_json};

const KUROHUB_AUMID: &str = "com.local.kurohub";
const EMBEDDED_TOAST_ICON: &[u8] = include_bytes!("../icons/128x128.png");

/// 提醒持久化状态（仅对战双「纷争战区」与「历战映射」两条规则，每条规则默认均不开启）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrReminderState {
    /// 纷争战区提醒开关（默认 false）
    #[serde(default)]
    pub warzone_enabled: bool,
    /// 历战映射提醒开关（默认 false）
    #[serde(default)]
    pub clash_enabled: bool,
    /// 按日期保存已触发的槽位 ID（如 "2026-12-13" -> ["warzone_15", ...]），防止重启重复弹出
    #[serde(default)]
    pub fired_by_date: BTreeMap<String, Vec<String>>,
    /// 最近提醒历史（最多保留 40 条）
    #[serde(default)]
    pub recent_logs: Vec<PgrReminderLog>,
}

impl Default for PgrReminderState {
    fn default() -> Self {
        Self {
            warzone_enabled: false,
            clash_enabled: false,
            fired_by_date: BTreeMap::new(),
            recent_logs: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrReminderLog {
    pub time: String,
    /// "warzone" | "clash" | "test"
    pub kind: String,
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrReminderSlot {
    pub slot_id: String,
    /// "warzone" | "clash"
    pub kind: String,
    pub name: String,
    pub date: String,
    pub hour: u32,
    pub time_label: String,
    pub fire_unix: i64,
    /// "pending" | "fired" | "passed" | "disabled"
    pub status: String,
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrReminderStatusView {
    pub warzone_enabled: bool,
    pub clash_enabled: bool,
    pub today: String,
    pub today_weekday_label: String,
    pub warzone_is_today: bool,
    pub next_warzone_date: String,
    pub clash_is_today: bool,
    pub clash_end_time: String,
    pub next_clash_remind_date: String,
    pub today_slots: Vec<PgrReminderSlot>,
    pub recent_logs: Vec<PgrReminderLog>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PgrReminderFiredPayload {
    pub kind: String,
    pub title: String,
    pub body: String,
    pub time: String,
}

pub fn load_reminder_state() -> PgrReminderState {
    db_get_json::<PgrReminderState>("pgr", "reminders").unwrap_or_default()
}

pub fn save_reminder_state(state: &PgrReminderState) -> Result<(), String> {
    let mut cleaned = state.clone();
    let cutoff = (Local::now().date_naive() - Duration::days(7))
        .format("%Y-%m-%d")
        .to_string();
    cleaned.fired_by_date.retain(|d, _| d.as_str() >= cutoff.as_str());
    db_set_json("pgr", "reminders", &cleaned)
}

fn to_wide_null(s: &OsStr) -> Vec<u16> {
    s.encode_wide().chain(std::iter::once(0)).collect()
}

fn escape_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

/// 在当前用户注册表（HKCU）注册 KuroHub 原生 Windows 11 桌面通知身份（无需管理员权限）
pub fn ensure_windows_toast_aumid() {
    let dir = data_dir();
    let _ = fs::create_dir_all(&dir);
    let icon_path = dir.join("kurohub_toast_icon.png");
    if !icon_path.is_file() {
        let _ = fs::write(&icon_path, EMBEDDED_TOAST_ICON);
    }

    let subkey = format!("Software\\Classes\\AppUserModelId\\{KUROHUB_AUMID}");
    let subkey_w = to_wide_null(OsStr::new(&subkey));

    unsafe {
        let mut hkey = HKEY::default();
        if RegCreateKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey_w.as_ptr()),
            Some(0),
            PCWSTR::null(),
            REG_OPTION_NON_VOLATILE,
            KEY_SET_VALUE,
            None,
            &mut hkey,
            None,
        )
        .is_ok()
        {
            let set_sz = |name: &str, val: &str| {
                let name_w = to_wide_null(OsStr::new(name));
                let val_w = to_wide_null(OsStr::new(val));
                let bytes = std::slice::from_raw_parts(
                    val_w.as_ptr() as *const u8,
                    val_w.len() * std::mem::size_of::<u16>(),
                );
                let _ = RegSetValueExW(hkey, PCWSTR(name_w.as_ptr()), Some(0), REG_SZ, Some(bytes));
            };
            set_sz("DisplayName", "KuroHub");
            set_sz("IconBackgroundColor", "FFF3F8FE");
            if icon_path.is_file() {
                set_sz("IconUri", &icon_path.to_string_lossy());
            }
            let _ = RegCloseKey(hkey);
        }
    }
}

/// 发送 Windows 11 原生系统右下角 Toast 通知
pub fn send_windows_toast(title: &str, body: &str) -> Result<(), String> {
    ensure_windows_toast_aumid();
    let xml = format!(
        r#"<toast duration="long"><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text></binding></visual><audio src="ms-winsoundevent:Notification.Reminder"/></toast>"#,
        escape_xml(title),
        escape_xml(body),
    );
    let doc = XmlDocument::new().map_err(|e| format!("初始化通知 XML 失败: {e}"))?;
    doc.LoadXml(&HSTRING::from(xml))
        .map_err(|e| format!("解析通知 XML 失败: {e}"))?;
    let toast = ToastNotification::CreateToastNotification(&doc)
        .map_err(|e| format!("创建桌面通知失败: {e}"))?;
    let notifier =
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(KUROHUB_AUMID))
            .map_err(|e| format!("获取系统通知服务失败: {e}"))?;
    notifier
        .Show(&toast)
        .map_err(|e| format!("弹出系统桌面通知失败: {e}"))?;
    Ok(())
}

fn weekday_cn(wd: Weekday) -> &'static str {
    match wd {
        Weekday::Mon => "周一",
        Weekday::Tue => "周二",
        Weekday::Wed => "周三",
        Weekday::Thu => "周四",
        Weekday::Fri => "周五",
        Weekday::Sat => "周六",
        Weekday::Sun => "周日",
    }
}

fn next_sunday_from(today: NaiveDate, now: DateTime<Local>) -> NaiveDate {
    if today.weekday() == Weekday::Sun {
        let sun_17 = Local
            .from_local_datetime(&today.and_hms_opt(17, 10, 0).unwrap())
            .single()
            .unwrap();
        if now <= sun_17 {
            return today;
        }
        return today + Duration::days(7);
    }
    let days_until_sun = (6 - today.weekday().num_days_from_monday() as i64).max(1);
    today + Duration::days(days_until_sun)
}

/// 根据「当前时间 + 历战映射结束时间 + 规则开关状态」推算今日提醒槽位（严格仅限纷争战区与历战映射）
pub fn build_reminder_status_at(
    state: &PgrReminderState,
    now: DateTime<Local>,
    clash_end: DateTime<Local>,
) -> PgrReminderStatusView {
    let today = now.date_naive();
    let today_str = today.format("%Y-%m-%d").to_string();
    let fired_today: &[String] = state
        .fired_by_date
        .get(&today_str)
        .map(Vec::as_slice)
        .unwrap_or(&[]);

    // 规则 1：纷争战区 —— 周日 18:00 进入结算，周日 15:00 / 16:00 / 17:00 整点提醒
    let warzone_is_today = today.weekday() == Weekday::Sun;
    let next_wz_date = next_sunday_from(today, now);

    // 规则 2：历战映射 —— 08:00 结束，提前一天（明天 08:00 结束）在今天 20:00 / 21:00 / 22:00 整点提醒
    let clash_end_date = clash_end.date_naive();
    let clash_remind_date = clash_end_date - Duration::days(1);
    let clash_is_today = clash_remind_date == today && clash_end > now;
    let next_clash_remind_date = if clash_remind_date >= today {
        clash_remind_date
    } else {
        clash_remind_date + Duration::days(14)
    };

    let mut today_slots: Vec<PgrReminderSlot> = Vec::new();

    if warzone_is_today {
        let defs = [
            (
                15u32,
                "战双帕弥什 · 纷争战区到期提醒",
                "纷争战区将于今日 18:00 进入结算（还剩 3 小时），记得及时完成挑战！",
            ),
            (
                16u32,
                "战双帕弥什 · 纷争战区到期提醒",
                "纷争战区将于今日 18:00 进入结算（还剩 2 小时），记得及时完成挑战！",
            ),
            (
                17u32,
                "战双帕弥什 · 纷争战区最后提醒",
                "纷争战区将于今日 18:00 进入结算（最后 1 小时），抓紧收尾！",
            ),
        ];
        for (hour, title, body) in defs {
            let slot_id = format!("warzone_{hour}");
            let fire_dt = Local
                .from_local_datetime(&today.and_hms_opt(hour, 0, 0).unwrap())
                .single()
                .unwrap();
            let status = if !state.warzone_enabled {
                "disabled"
            } else if fired_today.iter().any(|s| s == &slot_id) {
                "fired"
            } else if now > fire_dt + Duration::minutes(10) {
                "passed"
            } else {
                "pending"
            };
            today_slots.push(PgrReminderSlot {
                slot_id,
                kind: "warzone".to_string(),
                name: "纷争战区".to_string(),
                date: today_str.clone(),
                hour,
                time_label: format!("{hour:02}:00"),
                fire_unix: fire_dt.timestamp(),
                status: status.to_string(),
                title: title.to_string(),
                body: body.to_string(),
            });
        }
    }

    if clash_is_today {
        let defs = [
            (
                20u32,
                "战双帕弥什 · 历战映射明日到期",
                "历战映射将于明日 08:00 结束，今晚记得完成本期挑战（20:00 提醒）！",
            ),
            (
                21u32,
                "战双帕弥什 · 历战映射明日到期",
                "历战映射将于明日 08:00 结束，别忘了确认本期进度（21:00 提醒）！",
            ),
            (
                22u32,
                "战双帕弥什 · 历战映射睡前提醒",
                "历战映射将于明日 08:00 结束，睡前最后确认一次进度哦（22:00 提醒）！",
            ),
        ];
        for (hour, title, body) in defs {
            let slot_id = format!("clash_{hour}");
            let fire_dt = Local
                .from_local_datetime(&today.and_hms_opt(hour, 0, 0).unwrap())
                .single()
                .unwrap();
            let status = if !state.clash_enabled {
                "disabled"
            } else if fired_today.iter().any(|s| s == &slot_id) {
                "fired"
            } else if now > fire_dt + Duration::minutes(10) {
                "passed"
            } else {
                "pending"
            };
            today_slots.push(PgrReminderSlot {
                slot_id,
                kind: "clash".to_string(),
                name: "历战映射".to_string(),
                date: today_str.clone(),
                hour,
                time_label: format!("{hour:02}:00"),
                fire_unix: fire_dt.timestamp(),
                status: status.to_string(),
                title: title.to_string(),
                body: body.to_string(),
            });
        }
    }

    today_slots.sort_by_key(|s| s.fire_unix);

    PgrReminderStatusView {
        warzone_enabled: state.warzone_enabled,
        clash_enabled: state.clash_enabled,
        today: today_str,
        today_weekday_label: weekday_cn(today.weekday()).to_string(),
        warzone_is_today,
        next_warzone_date: format!(
            "{}（{}）",
            next_wz_date.format("%m-%d"),
            weekday_cn(next_wz_date.weekday())
        ),
        clash_is_today,
        clash_end_time: clash_end.format("%Y-%m-%d %H:%M").to_string(),
        next_clash_remind_date: format!(
            "{}（{}）",
            next_clash_remind_date.format("%m-%d"),
            weekday_cn(next_clash_remind_date.weekday())
        ),
        today_slots,
        recent_logs: state.recent_logs.clone(),
    }
}

pub fn get_current_reminder_status() -> PgrReminderStatusView {
    let state = load_reminder_state();
    let now = Local::now();
    let clash_end = resolve_current_clash_end(now);
    build_reminder_status_at(&state, now, clash_end)
}

pub fn set_reminder_rules(
    warzone_enabled: Option<bool>,
    clash_enabled: Option<bool>,
) -> Result<PgrReminderStatusView, String> {
    let mut state = load_reminder_state();
    if let Some(v) = warzone_enabled {
        state.warzone_enabled = v;
    }
    if let Some(v) = clash_enabled {
        state.clash_enabled = v;
    }
    save_reminder_state(&state)?;
    let now = Local::now();
    let clash_end = resolve_current_clash_end(now);
    Ok(build_reminder_status_at(&state, now, clash_end))
}

/// 检查当前时刻是否有已到点的提醒槽位；若到点则标记已触发并返回待推送列表
pub fn pop_due_reminders_now() -> Vec<PgrReminderSlot> {
    let mut state = load_reminder_state();
    if !state.warzone_enabled && !state.clash_enabled {
        return Vec::new();
    }
    let now = Local::now();
    let clash_end = resolve_current_clash_end(now);
    let view = build_reminder_status_at(&state, now, clash_end);

    let mut due = Vec::new();
    let now_unix = now.timestamp();
    let today_str = view.today.clone();

    for slot in view.today_slots {
        if slot.status == "pending"
            && now_unix >= slot.fire_unix
            && now_unix <= slot.fire_unix + 600
        {
            due.push(slot);
        }
    }

    if !due.is_empty() {
        let entry = state.fired_by_date.entry(today_str.clone()).or_default();
        let log_time = now.format("%m-%d %H:%M:%S").to_string();
        for s in &due {
            if !entry.iter().any(|x| x == &s.slot_id) {
                entry.push(s.slot_id.clone());
            }
            state.recent_logs.insert(
                0,
                PgrReminderLog {
                    time: log_time.clone(),
                    kind: s.kind.clone(),
                    title: s.title.clone(),
                    body: s.body.clone(),
                },
            );
        }
        let cutoff = (now.date_naive() - Duration::days(14))
            .format("%Y-%m-%d")
            .to_string();
        state.fired_by_date.retain(|d, _| d >= &cutoff);
        if state.recent_logs.len() > 40 {
            state.recent_logs.truncate(40);
        }
        let _ = save_reminder_state(&state);
    }

    due
}

/// 发送一条测试提醒（用于验证 Windows 11 系统右下角弹窗与应用内提示）
pub fn trigger_test_reminder() -> Result<PgrReminderFiredPayload, String> {
    let title = "KuroHub · 到期提醒测试".to_string();
    let body = "桌面提醒通道正常！开启对应规则后，将在纷争战区（周日 15/16/17 点）或历战映射（结算前一日 20/21/22 点）准时提醒。".to_string();
    send_windows_toast(&title, &body)?;
    let now = Local::now().format("%m-%d %H:%M:%S").to_string();

    let mut state = load_reminder_state();
    state.recent_logs.insert(
        0,
        PgrReminderLog {
            time: now.clone(),
            kind: "test".to_string(),
            title: title.clone(),
            body: body.clone(),
        },
    );
    if state.recent_logs.len() > 40 {
        state.recent_logs.truncate(40);
    }
    let _ = save_reminder_state(&state);

    Ok(PgrReminderFiredPayload {
        kind: "test".to_string(),
        title,
        body,
        time: now,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDateTime;

    fn local_dt(s: &str) -> DateTime<Local> {
        let ndt = NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S").unwrap();
        Local.from_local_datetime(&ndt).single().unwrap()
    }

    #[test]
    fn test_default_rules_are_both_disabled() {
        let st = PgrReminderState::default();
        assert!(!st.warzone_enabled);
        assert!(!st.clash_enabled);
        let sun = local_dt("2026-12-13 10:00:00");
        let clash_end = local_dt("2026-12-17 08:00:00");
        let view = build_reminder_status_at(&st, sun, clash_end);
        assert!(view.warzone_is_today);
        assert_eq!(view.today_slots.len(), 3);
        assert!(view.today_slots.iter().all(|s| s.status == "disabled"));
    }

    #[test]
    fn test_sunday_warzone_independent_rule_15_16_17() {
        let st = PgrReminderState {
            warzone_enabled: true,
            clash_enabled: false,
            ..Default::default()
        };
        let sun_morning = local_dt("2026-12-13 10:00:00"); // 周日 10:00
        let clash_end = local_dt("2026-12-17 08:00:00");
        let view = build_reminder_status_at(&st, sun_morning, clash_end);
        assert!(view.warzone_is_today);
        assert!(!view.clash_is_today);
        let hours: Vec<u32> = view.today_slots.iter().map(|s| s.hour).collect();
        assert_eq!(hours, vec![15, 16, 17]);
        assert!(view.today_slots.iter().all(|s| s.status == "pending"));

        // 周日 15:30 启动：15:00 为 passed，仅 16:00 / 17:00 为 pending
        let sun_afternoon = local_dt("2026-12-13 15:30:00");
        let view2 = build_reminder_status_at(&st, sun_afternoon, clash_end);
        assert_eq!(view2.today_slots[0].status, "passed");
        assert_eq!(view2.today_slots[1].status, "pending");
        assert_eq!(view2.today_slots[2].status, "pending");
    }

    #[test]
    fn test_clash_day_before_independent_rule_20_21_22() {
        let st = PgrReminderState {
            warzone_enabled: false,
            clash_enabled: true,
            ..Default::default()
        };
        let wed = local_dt("2026-12-16 09:00:00"); // 周三，次日周四 08:00 历战映射结束
        let clash_end = local_dt("2026-12-17 08:00:00");
        let view = build_reminder_status_at(&st, wed, clash_end);
        assert!(!view.warzone_is_today);
        assert!(view.clash_is_today);
        let hours: Vec<u32> = view.today_slots.iter().map(|s| s.hour).collect();
        assert_eq!(hours, vec![20, 21, 22]);
        assert!(view.today_slots.iter().all(|s| s.status == "pending"));
    }

    #[test]
    fn test_non_reminder_day_creates_zero_slots() {
        let st = PgrReminderState {
            warzone_enabled: true,
            clash_enabled: true,
            ..Default::default()
        };
        let sat = local_dt("2026-12-12 10:00:00"); // 周六，非周日且历战映射还有 5 天
        let clash_end = local_dt("2026-12-17 08:00:00");
        let view = build_reminder_status_at(&st, sat, clash_end);
        assert!(!view.warzone_is_today);
        assert!(!view.clash_is_today);
        assert!(view.today_slots.is_empty());
    }
}
