use chrono::Local;
use md5::{Digest, Md5};
use reqwest::header::{HeaderMap, HeaderValue, CONTENT_TYPE, USER_AGENT};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::config::AppConfig;
use crate::manifest::build_http_client;
use crate::storage::{db_get_json, db_set_json};
use crate::win_fs::{dpapi_decrypt_string, dpapi_encrypt_string};

pub const KURO_GEETEST_CAPTCHA_ID: &str = "3f7e2d848ce0cb7e7d019d621e556ce2";

const URL_GET_SMS_CODE: &str = "https://api.kurobbs.com/user/getSmsCode";
const URL_SDK_LOGIN: &str = "https://api.kurobbs.com/user/sdkLogin";
const URL_MINE_V2: &str = "https://api.kurobbs.com/user/mineV2";
const URL_ROLE_LIST: &str = "https://api.kurobbs.com/gamer/role/list";
const URL_ROLE_LIST_FALLBACK: &str = "https://api.kurobbs.com/user/role/findRoleList";
const URL_INIT_SIGNIN_V2: &str = "https://api.kurobbs.com/encourage/signIn/initSignInV2";
const URL_SIGNIN_V2: &str = "https://api.kurobbs.com/encourage/signIn/v2";
const URL_BBS_SIGNIN: &str = "https://api.kurobbs.com/user/signIn";
const URL_WIDGET_WUWA_REFRESH: &str = "https://api.kurobbs.com/gamer/widget/game3/refresh";
const URL_WIDGET_WUWA_GET: &str = "https://api.kurobbs.com/gamer/widget/game3/getData";
const URL_WIDGET_PGR_REFRESH: &str = "https://api.kurobbs.com/gamer/widget/game2/refresh";
const URL_WIDGET_PGR_GET: &str = "https://api.kurobbs.com/gamer/widget/game2/getData";
const URL_WUWA_BASE_DATA: &str = "https://api.kurobbs.com/aki/roleBox/akiBox/baseData";
const URL_WUWA_RESOURCE_PERIODS: &str = "https://api.kurobbs.com/aki/resource/period/list";
const URL_WUWA_RESOURCE_VERSION: &str = "https://api.kurobbs.com/aki/resource/version";
const URL_WUWA_RESOURCE_MONTH: &str = "https://api.kurobbs.com/aki/resource/month";
const URL_WUWA_RESOURCE_WEEK: &str = "https://api.kurobbs.com/aki/resource/week";

static NONCE_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsRole {
    /// 3 = 鸣潮, 2 = 战双帕弥什
    pub game_id: u32,
    pub game_name: String,
    pub role_id: String,
    pub role_name: String,
    pub server_id: String,
    pub server_name: String,
    #[serde(default)]
    pub role_level: Option<u32>,
    #[serde(default = "default_true")]
    pub enabled_signin: bool,
    #[serde(default)]
    pub last_signin_date: String,
    #[serde(default)]
    pub last_signin_status: String,
    #[serde(default)]
    pub last_signin_msg: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsAccount {
    pub id: String,
    pub user_id: String,
    #[serde(default)]
    pub user_name: String,
    #[serde(default)]
    pub mobile_masked: String,
    #[serde(default)]
    pub head_url: String,
    pub dev_code: String,
    pub distinct_id: String,
    /// 使用 Windows DPAPI 加密后保存，绝不回传前端
    pub token_enc: String,
    #[serde(default)]
    pub remark: String,
    #[serde(default = "default_true")]
    pub auto_signin: bool,
    #[serde(default = "default_true")]
    pub signin_bbs: bool,
    #[serde(default)]
    pub signin_wuwa: bool,
    #[serde(default)]
    pub signin_pgr: bool,
    #[serde(default)]
    pub last_bbs_signin_date: String,
    #[serde(default)]
    pub last_bbs_signin_msg: String,
    #[serde(default)]
    pub roles: Vec<KuroBbsRole>,
    #[serde(default)]
    pub last_synced_at: String,
    #[serde(default)]
    pub token_invalid: bool,
    #[serde(default)]
    pub sort_order: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsSignLog {
    pub time: String,
    pub account_label: String,
    pub target: String,
    /// "ok" | "already" | "error"
    pub status: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsState {
    #[serde(default = "default_true")]
    pub auto_signin_enabled: bool,
    #[serde(default)]
    pub last_auto_run_date: String,
    #[serde(default)]
    pub accounts: Vec<KuroBbsAccount>,
    #[serde(default)]
    pub recent_logs: Vec<KuroBbsSignLog>,
}

impl Default for KuroBbsState {
    fn default() -> Self {
        Self {
            auto_signin_enabled: true,
            last_auto_run_date: String::new(),
            accounts: Vec::new(),
            recent_logs: Vec::new(),
        }
    }
}

/// 脱敏后传给前端展示的视图（不含任何 token 字段）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsAccountView {
    pub id: String,
    pub user_id: String,
    pub user_name: String,
    pub mobile_masked: String,
    pub head_url: String,
    pub remark: String,
    pub auto_signin: bool,
    pub signin_bbs: bool,
    pub signin_wuwa: bool,
    pub signin_pgr: bool,
    pub last_bbs_signin_date: String,
    pub last_bbs_signin_msg: String,
    pub roles: Vec<KuroBbsRole>,
    pub last_synced_at: String,
    pub token_invalid: bool,
    pub sort_order: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsStateView {
    pub auto_signin_enabled: bool,
    pub last_auto_run_date: String,
    pub today: String,
    pub accounts: Vec<KuroBbsAccountView>,
    pub recent_logs: Vec<KuroBbsSignLog>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SmsSendResult {
    /// "sent" | "need_geetest"
    pub status: String,
    pub captcha_id: String,
    pub dev_code: String,
    pub distinct_id: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsCheckinItem {
    pub account_id: String,
    pub account_label: String,
    pub target: String,
    pub status: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsCheckinReport {
    pub total_tasks: usize,
    pub success_count: usize,
    pub already_count: usize,
    pub failed_count: usize,
    pub summary: String,
    pub items: Vec<KuroBbsCheckinItem>,
    pub state: KuroBbsStateView,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsAccountPatch {
    pub remark: Option<String>,
    pub auto_signin: Option<bool>,
    pub signin_bbs: Option<bool>,
    pub signin_wuwa: Option<bool>,
    pub signin_pgr: Option<bool>,
    pub toggle_role_game_id: Option<u32>,
    pub toggle_role_id: Option<String>,
    pub toggle_role_enabled: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsMetricItem {
    pub key: String,
    pub name: String,
    pub cur: i64,
    pub total: i64,
    pub value_text: String,
    pub unit: String,
    pub refresh_unix: i64,
    pub status: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsRoleBaseStats {
    pub level: Option<u32>,
    pub world_level: Option<u32>,
    pub active_days: Option<u32>,
    pub role_num: Option<u32>,
    pub achievement_count: Option<u32>,
    pub achievement_star: Option<u32>,
    pub big_beacon: Option<u32>,
    pub small_beacon: Option<u32>,
    pub total_chests: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsResourcePeriodOption {
    pub title: String,
    pub index: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsResourceSource {
    pub source_type: String,
    pub num: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsResourceBriefing {
    /// "version" | "month" | "week"
    pub scope: String,
    pub period_index: i64,
    pub period_title: String,
    pub total_star: i64,
    pub total_coin: i64,
    pub star_list: Vec<KuroBbsResourceSource>,
    pub coin_list: Vec<KuroBbsResourceSource>,
    pub copy_writing: String,
    pub versions: Vec<KuroBbsResourcePeriodOption>,
    pub months: Vec<KuroBbsResourcePeriodOption>,
    pub weeks: Vec<KuroBbsResourcePeriodOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KuroBbsRoleDetailReport {
    pub account_id: String,
    pub game_id: u32,
    pub game_name: String,
    pub role_id: String,
    pub role_name: String,
    pub server_name: String,
    pub server_time: i64,
    pub fetched_at: String,
    pub daily_metrics: Vec<KuroBbsMetricItem>,
    pub challenge_metrics: Vec<KuroBbsMetricItem>,
    pub base_stats: Option<KuroBbsRoleBaseStats>,
    pub resource_briefing: Option<KuroBbsResourceBriefing>,
    pub warnings: Vec<String>,
}

fn default_true() -> bool {
    true
}

pub fn today_str() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

fn now_time_str() -> String {
    Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}

fn short_time_str() -> String {
    Local::now().format("%m-%d %H:%M:%S").to_string()
}

pub fn load_kurobbs_state() -> KuroBbsState {
    if let Some(mut st) = db_get_json::<KuroBbsState>("kurobbs", "state") {
        sort_accounts(&mut st.accounts);
        return st;
    }
    KuroBbsState::default()
}

pub fn save_kurobbs_state(state: &KuroBbsState) -> Result<(), String> {
    db_set_json("kurobbs", "state", state)
}

fn sort_accounts(accounts: &mut [KuroBbsAccount]) {
    accounts.sort_by(|a, b| {
        a.sort_order
            .unwrap_or(i32::MAX)
            .cmp(&b.sort_order.unwrap_or(i32::MAX))
            .then_with(|| a.user_id.cmp(&b.user_id))
    });
}

fn to_account_view(acc: &KuroBbsAccount) -> KuroBbsAccountView {
    KuroBbsAccountView {
        id: acc.id.clone(),
        user_id: acc.user_id.clone(),
        user_name: acc.user_name.clone(),
        mobile_masked: acc.mobile_masked.clone(),
        head_url: acc.head_url.clone(),
        remark: acc.remark.clone(),
        auto_signin: acc.auto_signin,
        signin_bbs: acc.signin_bbs,
        signin_wuwa: acc.signin_wuwa,
        signin_pgr: acc.signin_pgr,
        last_bbs_signin_date: acc.last_bbs_signin_date.clone(),
        last_bbs_signin_msg: acc.last_bbs_signin_msg.clone(),
        roles: acc.roles.clone(),
        last_synced_at: acc.last_synced_at.clone(),
        token_invalid: acc.token_invalid,
        sort_order: acc.sort_order,
    }
}

pub fn to_state_view(state: &KuroBbsState) -> KuroBbsStateView {
    let mut accounts: Vec<KuroBbsAccount> = state.accounts.clone();
    sort_accounts(&mut accounts);
    KuroBbsStateView {
        auto_signin_enabled: state.auto_signin_enabled,
        last_auto_run_date: state.last_auto_run_date.clone(),
        today: today_str(),
        accounts: accounts.iter().map(to_account_view).collect(),
        recent_logs: state.recent_logs.clone(),
    }
}

pub fn generate_device_identity() -> (String, String) {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = NONCE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let seed1 = format!("kurohub-dev-{nanos}-{pid}-{seq}");
    let seed2 = format!("kurohub-uid-{nanos}-{pid}-{seq}-alt");
    let h1 = format!("{:x}", Md5::digest(seed1.as_bytes()));
    let h2 = format!("{:x}", Md5::digest(seed2.as_bytes()));
    let distinct_id = format!(
        "{}-{}-4{}-a{}-{}",
        &h2[0..8],
        &h2[8..12],
        &h2[13..16],
        &h2[17..20],
        &h2[20..32]
    );
    (h1, distinct_id)
}

fn mask_mobile(mobile: &str) -> String {
    let digits: String = mobile.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() >= 11 {
        format!("{}****{}", &digits[..3], &digits[digits.len() - 4..])
    } else if digits.len() >= 4 {
        format!("****{}", &digits[digits.len() - 4..])
    } else {
        digits
    }
}

fn account_display_label(acc: &KuroBbsAccount) -> String {
    if !acc.remark.trim().is_empty() {
        acc.remark.trim().to_string()
    } else if !acc.user_name.trim().is_empty() {
        acc.user_name.trim().to_string()
    } else if !acc.mobile_masked.is_empty() {
        acc.mobile_masked.clone()
    } else {
        format!("UID {}", acc.user_id)
    }
}

fn build_kuro_headers(dev_code: &str, distinct_id: &str, token: Option<&str>) -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert("source", HeaderValue::from_static("android"));
    headers.insert("osVersion", HeaderValue::from_static("Android"));
    headers.insert("countryCode", HeaderValue::from_static("CN"));
    headers.insert("lang", HeaderValue::from_static("zh-Hans"));
    headers.insert("model", HeaderValue::from_static("2211133C"));
    headers.insert("version", HeaderValue::from_static("2.2.0"));
    headers.insert("versionCode", HeaderValue::from_static("2200"));
    headers.insert(USER_AGENT, HeaderValue::from_static("okhttp/3.11.0"));
    headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("application/x-www-form-urlencoded; charset=utf-8"),
    );
    if let Ok(v) = HeaderValue::from_str(dev_code) {
        headers.insert("devCode", v);
    }
    if let Ok(v) = HeaderValue::from_str(distinct_id) {
        headers.insert("distinct_id", v);
    }
    if let Some(t) = token {
        if !t.is_empty() {
            if let Ok(v) = HeaderValue::from_str(t) {
                headers.insert("token", v);
            }
        }
    }
    headers
}

fn val_as_string(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

fn val_as_u32(v: Option<&Value>) -> Option<u32> {
    match v {
        Some(Value::Number(n)) => n.as_u64().map(|x| x as u32),
        Some(Value::String(s)) => s.trim().parse::<u32>().ok(),
        _ => None,
    }
}

fn val_as_bool(v: Option<&Value>) -> bool {
    match v {
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_i64().unwrap_or(0) != 0,
        Some(Value::String(s)) => matches!(s.trim().to_lowercase().as_str(), "true" | "1" | "yes"),
        _ => false,
    }
}

async fn post_kuro_form(
    client: &reqwest::Client,
    url: &str,
    headers: HeaderMap,
    form: &[(&str, &str)],
) -> Result<Value, String> {
    let resp = client
        .post(url)
        .headers(headers)
        .form(form)
        .send()
        .await
        .map_err(|e| format!("请求库街区接口失败: {e}"))?;

    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| format!("读取库街区响应失败: {e}"))?;
    if !status.is_success() {
        return Err(format!("库街区接口返回 HTTP {status}"));
    }
    serde_json::from_str::<Value>(&text)
        .map_err(|e| format!("解析库街区 JSON 失败: {e}"))
}

/// 1. 发送库街区登录短信验证码（若服务器要求极验人机验证，返回 need_geetest 交由用户在前台完成）
pub async fn send_sms_code(
    cfg: &AppConfig,
    mobile: &str,
    dev_code: Option<String>,
    distinct_id: Option<String>,
    gee_test_data: Option<String>,
) -> Result<SmsSendResult, String> {
    let clean_mobile: String = mobile.chars().filter(|c| c.is_ascii_digit()).collect();
    if clean_mobile.len() != 11 {
        return Err("请输入正确的 11 位中国大陆手机号".to_string());
    }

    let (gen_dev, gen_did) = generate_device_identity();
    let dev = dev_code
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(gen_dev);
    let did = distinct_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(gen_did);
    let gt = gee_test_data.unwrap_or_default();

    let client = build_http_client(&cfg.custom_proxy)?;
    let headers = build_kuro_headers(&dev, &did, None);
    let body = post_kuro_form(
        &client,
        URL_GET_SMS_CODE,
        headers,
        &[("mobile", clean_mobile.as_str()), ("geeTestData", gt.as_str())],
    )
    .await?;

    let code = body.get("code").and_then(Value::as_i64).unwrap_or(-1);
    let msg = body
        .get("msg")
        .and_then(Value::as_str)
        .unwrap_or("发送验证码失败")
        .to_string();

    if code == 200 {
        let need_gt = val_as_bool(body.get("data").and_then(|d| d.get("geeTest")));
        if need_gt {
            return Ok(SmsSendResult {
                status: "need_geetest".to_string(),
                captcha_id: KURO_GEETEST_CAPTCHA_ID.to_string(),
                dev_code: dev,
                distinct_id: did,
                message: "触发官方人机滑块验证，请完成验证后自动发送短信".to_string(),
            });
        }
        return Ok(SmsSendResult {
            status: "sent".to_string(),
            captcha_id: String::new(),
            dev_code: dev,
            distinct_id: did,
            message: format!("验证码已发送至 {}，请注意查收", mask_mobile(&clean_mobile)),
        });
    }

    Err(format!("发送验证码失败 (code={code}): {msg}"))
}

async fn fetch_mine_profile(
    client: &reqwest::Client,
    dev_code: &str,
    distinct_id: &str,
    token: &str,
    user_id_hint: &str,
) -> (String, String, String) {
    let headers = build_kuro_headers(dev_code, distinct_id, Some(token));
    let form = if user_id_hint.is_empty() {
        vec![]
    } else {
        vec![("otherUserId", user_id_hint)]
    };
    let Ok(body) = post_kuro_form(client, URL_MINE_V2, headers, &form).await else {
        return (user_id_hint.to_string(), String::new(), String::new());
    };
    if body.get("code").and_then(Value::as_i64).unwrap_or(-1) != 200 {
        return (user_id_hint.to_string(), String::new(), String::new());
    }
    let mine = body
        .get("data")
        .and_then(|d| d.get("mine"))
        .or_else(|| body.get("data"));
    let uid = val_as_string(mine.and_then(|m| m.get("userId")));
    let name = val_as_string(mine.and_then(|m| m.get("userName")));
    let head = val_as_string(mine.and_then(|m| m.get("headUrl")));
    (
        if uid.is_empty() {
            user_id_hint.to_string()
        } else {
            uid
        },
        name,
        head,
    )
}

async fn fetch_roles_for_game(
    client: &reqwest::Client,
    dev_code: &str,
    distinct_id: &str,
    token: &str,
    game_id: u32,
) -> Result<Vec<KuroBbsRole>, String> {
    let game_id_str = game_id.to_string();
    let game_name = if game_id == 3 {
        "鸣潮".to_string()
    } else {
        "战双帕弥什".to_string()
    };

    let mut body = post_kuro_form(
        client,
        URL_ROLE_LIST,
        build_kuro_headers(dev_code, distinct_id, Some(token)),
        &[("gameId", game_id_str.as_str())],
    )
    .await?;

    let mut code = body.get("code").and_then(Value::as_i64).unwrap_or(-1);
    if code == 220 {
        return Err("TOKEN_EXPIRED".to_string());
    }
    if code != 200 {
        if let Ok(fb) = post_kuro_form(
            client,
            URL_ROLE_LIST_FALLBACK,
            build_kuro_headers(dev_code, distinct_id, Some(token)),
            &[("gameId", game_id_str.as_str())],
        )
        .await
        {
            body = fb;
            code = body.get("code").and_then(Value::as_i64).unwrap_or(-1);
            if code == 220 {
                return Err("TOKEN_EXPIRED".to_string());
            }
        }
    }

    if code != 200 {
        return Ok(Vec::new());
    }

    let arr = body
        .get("data")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();

    let mut roles = Vec::new();
    for item in arr {
        let role_id = val_as_string(item.get("roleId"));
        if role_id.is_empty() {
            continue;
        }
        let role_name = val_as_string(item.get("roleName"));
        let server_id = val_as_string(item.get("serverId"));
        let server_name = val_as_string(item.get("serverName"));
        let role_level = val_as_u32(item.get("roleLevel"))
            .or_else(|| val_as_u32(item.get("gameLevel")));

        roles.push(KuroBbsRole {
            game_id,
            game_name: game_name.clone(),
            role_id,
            role_name,
            server_id,
            server_name,
            role_level,
            enabled_signin: true,
            last_signin_date: String::new(),
            last_signin_status: String::new(),
            last_signin_msg: String::new(),
        });
    }
    Ok(roles)
}

async fn probe_role_today_signin(
    client: &reqwest::Client,
    dev_code: &str,
    distinct_id: &str,
    token: &str,
    user_id: &str,
    role: &mut KuroBbsRole,
) {
    let gid = role.game_id.to_string();
    let Ok(body) = post_kuro_form(
        client,
        URL_INIT_SIGNIN_V2,
        build_kuro_headers(dev_code, distinct_id, Some(token)),
        &[
            ("gameId", gid.as_str()),
            ("serverId", role.server_id.as_str()),
            ("roleId", role.role_id.as_str()),
            ("userId", user_id),
        ],
    )
    .await
    else {
        return;
    };
    if body.get("code").and_then(Value::as_i64).unwrap_or(-1) != 200 {
        return;
    }
    let data = body.get("data");
    let signed = val_as_bool(data.and_then(|d| d.get("isSigIn")))
        || val_as_bool(data.and_then(|d| d.get("isSignIn")));
    if signed {
        role.last_signin_date = today_str();
        role.last_signin_status = "already".to_string();
        role.last_signin_msg = "今日已签到".to_string();
    }
}

async fn fetch_all_roles_and_probe(
    client: &reqwest::Client,
    dev_code: &str,
    distinct_id: &str,
    token: &str,
    user_id: &str,
) -> Result<Vec<KuroBbsRole>, String> {
    let mut roles = Vec::new();
    for gid in [3u32, 2u32] {
        let list = fetch_roles_for_game(client, dev_code, distinct_id, token, gid).await?;
        roles.extend(list);
    }
    for role in &mut roles {
        probe_role_today_signin(client, dev_code, distinct_id, token, user_id, role).await;
    }
    Ok(roles)
}

fn merge_roles_preserving_prefs(
    existing: &[KuroBbsRole],
    fresh: Vec<KuroBbsRole>,
) -> Vec<KuroBbsRole> {
    fresh
        .into_iter()
        .map(|mut nr| {
            if let Some(old) = existing
                .iter()
                .find(|r| r.game_id == nr.game_id && r.role_id == nr.role_id)
            {
                nr.enabled_signin = old.enabled_signin;
                if nr.last_signin_date.is_empty() {
                    nr.last_signin_date = old.last_signin_date.clone();
                    nr.last_signin_status = old.last_signin_status.clone();
                    nr.last_signin_msg = old.last_signin_msg.clone();
                }
            }
            nr
        })
        .collect()
}

fn upsert_account_into_state(
    user_id: String,
    user_name: String,
    mobile_masked: String,
    head_url: String,
    dev_code: String,
    distinct_id: String,
    token: String,
    remark: String,
    fresh_roles: Vec<KuroBbsRole>,
) -> Result<KuroBbsStateView, String> {
    let mut state = load_kurobbs_state();
    let acc_id = format!("kuro_{user_id}");
    let token_enc = dpapi_encrypt_string(&token);
    let now = now_time_str();
    let has_wuwa = fresh_roles.iter().any(|r| r.game_id == 3);
    let has_pgr = fresh_roles.iter().any(|r| r.game_id == 2);

    if let Some(existing) = state.accounts.iter_mut().find(|a| a.id == acc_id) {
        if !user_name.is_empty() {
            existing.user_name = user_name;
        }
        if !mobile_masked.is_empty() {
            existing.mobile_masked = mobile_masked;
        }
        if !head_url.is_empty() {
            existing.head_url = head_url;
        }
        if !remark.trim().is_empty() {
            existing.remark = remark.trim().to_string();
        }
        existing.dev_code = dev_code;
        existing.distinct_id = distinct_id;
        existing.token_enc = token_enc;
        existing.token_invalid = false;
        existing.roles = merge_roles_preserving_prefs(&existing.roles, fresh_roles);
        existing.last_synced_at = now;
    } else {
        let next_order = state.accounts.len() as i32;
        state.accounts.push(KuroBbsAccount {
            id: acc_id,
            user_id,
            user_name,
            mobile_masked,
            head_url,
            dev_code,
            distinct_id,
            token_enc,
            remark: remark.trim().to_string(),
            auto_signin: true,
            signin_bbs: true,
            // 智能按该手机号实际绑定角色自动启用对应游戏签到
            signin_wuwa: has_wuwa,
            signin_pgr: has_pgr,
            last_bbs_signin_date: String::new(),
            last_bbs_signin_msg: String::new(),
            roles: fresh_roles,
            last_synced_at: now,
            token_invalid: false,
            sort_order: Some(next_order),
        });
    }

    sort_accounts(&mut state.accounts);
    save_kurobbs_state(&state)?;
    Ok(to_state_view(&state))
}

/// 2. 手机验证码登录库街区（自动拉取鸣潮 + 战双角色并按角色智能设置签到开关）
pub async fn login_with_sms(
    cfg: &AppConfig,
    mobile: &str,
    sms_code: &str,
    dev_code: Option<String>,
    distinct_id: Option<String>,
    remark: Option<String>,
) -> Result<KuroBbsStateView, String> {
    let clean_mobile: String = mobile.chars().filter(|c| c.is_ascii_digit()).collect();
    let clean_code: String = sms_code.chars().filter(|c| !c.is_whitespace()).collect();
    if clean_mobile.len() != 11 {
        return Err("请输入正确的 11 位手机号".to_string());
    }
    if clean_code.len() < 4 {
        return Err("请输入收到的短信验证码".to_string());
    }

    let (gen_dev, gen_did) = generate_device_identity();
    let dev = dev_code
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(gen_dev);
    let did = distinct_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(gen_did);

    let client = build_http_client(&cfg.custom_proxy)?;
    let headers = build_kuro_headers(&dev, &did, None);
    let body = post_kuro_form(
        &client,
        URL_SDK_LOGIN,
        headers,
        &[
            ("mobile", clean_mobile.as_str()),
            ("code", clean_code.as_str()),
            ("devCode", dev.as_str()),
        ],
    )
    .await?;

    let code = body.get("code").and_then(Value::as_i64).unwrap_or(-1);
    let msg = body
        .get("msg")
        .and_then(Value::as_str)
        .unwrap_or("登录失败")
        .to_string();
    if code != 200 {
        return Err(format!("库街区登录失败 (code={code}): {msg}"));
    }

    let data = body
        .get("data")
        .ok_or_else(|| "库街区登录返回数据为空".to_string())?;
    let token = val_as_string(data.get("token"));
    if token.is_empty() {
        return Err("登录成功但未返回有效 token".to_string());
    }

    let mut user_id = val_as_string(data.get("userId"));
    let mut user_name = val_as_string(data.get("userName"));
    let mut head_url = val_as_string(data.get("headUrl"));

    if user_id.is_empty() || user_name.is_empty() {
        let (uid2, name2, head2) =
            fetch_mine_profile(&client, &dev, &did, &token, &user_id).await;
        if user_id.is_empty() {
            user_id = uid2;
        }
        if user_name.is_empty() {
            user_name = name2;
        }
        if head_url.is_empty() {
            head_url = head2;
        }
    }

    if user_id.is_empty() {
        return Err("未能识别库街区 userId，请重试登录".to_string());
    }

    let roles = fetch_all_roles_and_probe(&client, &dev, &did, &token, &user_id)
        .await
        .unwrap_or_default();

    upsert_account_into_state(
        user_id,
        user_name,
        mask_mobile(&clean_mobile),
        head_url,
        dev,
        did,
        token,
        remark.unwrap_or_default(),
        roles,
    )
}

/// 备选：直接通过已有库街区 Token 添加/更新账号
pub async fn login_with_token(
    cfg: &AppConfig,
    raw_token: &str,
    remark: Option<String>,
) -> Result<KuroBbsStateView, String> {
    let token = raw_token.trim().to_string();
    if token.len() < 16 {
        return Err("请输入有效的库街区 Token".to_string());
    }

    let (dev, did) = generate_device_identity();
    let client = build_http_client(&cfg.custom_proxy)?;
    let (user_id, user_name, head_url) =
        fetch_mine_profile(&client, &dev, &did, &token, "").await;

    if user_id.is_empty() {
        return Err("Token 无效或已过期，请检查或改用手机验证码登录".to_string());
    }

    let roles = match fetch_all_roles_and_probe(&client, &dev, &did, &token, &user_id).await {
        Ok(list) => list,
        Err(e) if e == "TOKEN_EXPIRED" => {
            return Err("Token 已过期，请使用手机验证码重新登录".to_string());
        }
        Err(_) => Vec::new(),
    };

    upsert_account_into_state(
        user_id,
        user_name,
        String::new(),
        head_url,
        dev,
        did,
        token,
        remark.unwrap_or_default(),
        roles,
    )
}

/// 刷新单个库街区账号下的鸣潮 / 战双绑定角色与今日签到状态
pub async fn refresh_account_roles(
    cfg: &AppConfig,
    account_id: &str,
) -> Result<KuroBbsStateView, String> {
    let mut state = load_kurobbs_state();
    let acc = state
        .accounts
        .iter()
        .find(|a| a.id == account_id)
        .cloned()
        .ok_or_else(|| "未找到该库街区账号".to_string())?;

    let token = dpapi_decrypt_string(&acc.token_enc)
        .ok_or_else(|| "本地凭据解密失败，请重新验证码登录".to_string())?;
    let client = build_http_client(&cfg.custom_proxy)?;

    let (uid2, name2, head2) =
        fetch_mine_profile(&client, &acc.dev_code, &acc.distinct_id, &token, &acc.user_id).await;

    let fresh_roles = match fetch_all_roles_and_probe(
        &client,
        &acc.dev_code,
        &acc.distinct_id,
        &token,
        &acc.user_id,
    )
    .await
    {
        Ok(list) => list,
        Err(e) if e == "TOKEN_EXPIRED" => {
            if let Some(target) = state.accounts.iter_mut().find(|a| a.id == account_id) {
                target.token_invalid = true;
            }
            let _ = save_kurobbs_state(&state);
            return Err("该账号登录态已过期，请点击重新登录".to_string());
        }
        Err(e) => return Err(e),
    };

    if let Some(target) = state.accounts.iter_mut().find(|a| a.id == account_id) {
        if !uid2.is_empty() {
            target.user_id = uid2;
        }
        if !name2.is_empty() {
            target.user_name = name2;
        }
        if !head2.is_empty() {
            target.head_url = head2;
        }
        let had_wuwa = target.roles.iter().any(|r| r.game_id == 3);
        let had_pgr = target.roles.iter().any(|r| r.game_id == 2);
        target.roles = merge_roles_preserving_prefs(&target.roles, fresh_roles);
        // 若此前未绑角色、刷新后新发现角色，自动打开对应开关
        if !had_wuwa && target.roles.iter().any(|r| r.game_id == 3) {
            target.signin_wuwa = true;
        }
        if !had_pgr && target.roles.iter().any(|r| r.game_id == 2) {
            target.signin_pgr = true;
        }
        target.token_invalid = false;
        target.last_synced_at = now_time_str();
    }

    save_kurobbs_state(&state)?;
    Ok(to_state_view(&state))
}

/// 执行签到：可指定单个账号，或全部启用账号（auto_only=true 供每日自动签到调用，已签过的直接跳过）
pub async fn execute_checkin(
    cfg: &AppConfig,
    target_account_id: Option<&str>,
    auto_only: bool,
) -> Result<KuroBbsCheckinReport, String> {
    let mut state = load_kurobbs_state();
    sort_accounts(&mut state.accounts);

    let today = today_str();
    let req_month = Local::now().format("%m").to_string();
    let client = build_http_client(&cfg.custom_proxy)?;

    let mut items: Vec<KuroBbsCheckinItem> = Vec::new();
    let mut success_count = 0usize;
    let mut already_count = 0usize;
    let mut failed_count = 0usize;

    for acc in &mut state.accounts {
        if let Some(tid) = target_account_id {
            if acc.id != tid {
                continue;
            }
        } else if auto_only && !acc.auto_signin {
            continue;
        }

        let acc_label = account_display_label(acc);

        if acc.token_invalid {
            if target_account_id.is_some() {
                failed_count += 1;
                items.push(KuroBbsCheckinItem {
                    account_id: acc.id.clone(),
                    account_label: acc_label,
                    target: "登录态".to_string(),
                    status: "error".to_string(),
                    message: "登录已过期，请重新验证码登录".to_string(),
                });
            }
            continue;
        }

        let Some(token) = dpapi_decrypt_string(&acc.token_enc) else {
            acc.token_invalid = true;
            failed_count += 1;
            items.push(KuroBbsCheckinItem {
                account_id: acc.id.clone(),
                account_label: acc_label,
                target: "本地凭据".to_string(),
                status: "error".to_string(),
                message: "凭据读取失败，请重新登录".to_string(),
            });
            continue;
        };

        // 1. 鸣潮 / 战双角色游戏签到（严格按每账号对应的鸣潮/战双开关及单角色开关执行）
        let user_id = acc.user_id.clone();
        let dev_code = acc.dev_code.clone();
        let distinct_id = acc.distinct_id.clone();
        let signin_wuwa = acc.signin_wuwa;
        let signin_pgr = acc.signin_pgr;
        let mut token_died = false;

        for role in &mut acc.roles {
            let game_enabled = match role.game_id {
                3 => signin_wuwa,
                2 => signin_pgr,
                _ => false,
            };
            if !game_enabled || !role.enabled_signin {
                continue;
            }
            if auto_only
                && role.last_signin_date == today
                && matches!(role.last_signin_status.as_str(), "ok" | "already")
            {
                continue;
            }

            let target_name = format!(
                "{} · {}",
                role.game_name,
                if role.role_name.is_empty() {
                    role.role_id.clone()
                } else {
                    role.role_name.clone()
                }
            );
            let gid = role.game_id.to_string();

            let res = post_kuro_form(
                &client,
                URL_SIGNIN_V2,
                build_kuro_headers(&dev_code, &distinct_id, Some(&token)),
                &[
                    ("gameId", gid.as_str()),
                    ("serverId", role.server_id.as_str()),
                    ("roleId", role.role_id.as_str()),
                    ("userId", user_id.as_str()),
                    ("reqMonth", req_month.as_str()),
                ],
            )
            .await;

            match res {
                Ok(body) => {
                    let code = body.get("code").and_then(Value::as_i64).unwrap_or(-1);
                    let msg = body
                        .get("msg")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    if code == 200 {
                        role.last_signin_date = today.clone();
                        role.last_signin_status = "ok".to_string();
                        role.last_signin_msg = "签到成功".to_string();
                        success_count += 1;
                        items.push(KuroBbsCheckinItem {
                            account_id: acc.id.clone(),
                            account_label: acc_label.clone(),
                            target: target_name,
                            status: "ok".to_string(),
                            message: "签到成功".to_string(),
                        });
                    } else if code == 1511 || msg.contains("已签到") || msg.contains("重复") {
                        role.last_signin_date = today.clone();
                        role.last_signin_status = "already".to_string();
                        role.last_signin_msg = "今日已签到".to_string();
                        already_count += 1;
                        items.push(KuroBbsCheckinItem {
                            account_id: acc.id.clone(),
                            account_label: acc_label.clone(),
                            target: target_name,
                            status: "already".to_string(),
                            message: "今日已签到".to_string(),
                        });
                    } else if code == 220 {
                        token_died = true;
                        role.last_signin_status = "error".to_string();
                        role.last_signin_msg = "登录已过期".to_string();
                        failed_count += 1;
                        items.push(KuroBbsCheckinItem {
                            account_id: acc.id.clone(),
                            account_label: acc_label.clone(),
                            target: target_name,
                            status: "error".to_string(),
                            message: "登录已过期，请重新验证码登录".to_string(),
                        });
                        break;
                    } else {
                        let emsg = if msg.is_empty() {
                            format!("签到失败 (code={code})")
                        } else {
                            format!("{msg} (code={code})")
                        };
                        role.last_signin_status = "error".to_string();
                        role.last_signin_msg = emsg.clone();
                        failed_count += 1;
                        items.push(KuroBbsCheckinItem {
                            account_id: acc.id.clone(),
                            account_label: acc_label.clone(),
                            target: target_name,
                            status: "error".to_string(),
                            message: emsg,
                        });
                    }
                }
                Err(err) => {
                    role.last_signin_status = "error".to_string();
                    role.last_signin_msg = err.clone();
                    failed_count += 1;
                    items.push(KuroBbsCheckinItem {
                        account_id: acc.id.clone(),
                        account_label: acc_label.clone(),
                        target: target_name,
                        status: "error".to_string(),
                        message: err,
                    });
                }
            }

            tokio::time::sleep(std::time::Duration::from_millis(240)).await;
        }

        if token_died {
            acc.token_invalid = true;
            continue;
        }

        // 2. 库街区社区每日签到（独立开关）
        if acc.signin_bbs && !(auto_only && acc.last_bbs_signin_date == today) {
            let res = post_kuro_form(
                &client,
                URL_BBS_SIGNIN,
                build_kuro_headers(&dev_code, &distinct_id, Some(&token)),
                &[("gameId", "2")],
            )
            .await;

            match res {
                Ok(body) => {
                    let code = body.get("code").and_then(Value::as_i64).unwrap_or(-1);
                    let msg = body
                        .get("msg")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    if code == 200 {
                        acc.last_bbs_signin_date = today.clone();
                        acc.last_bbs_signin_msg = "社区签到成功".to_string();
                        success_count += 1;
                        items.push(KuroBbsCheckinItem {
                            account_id: acc.id.clone(),
                            account_label: acc_label.clone(),
                            target: "库街区社区".to_string(),
                            status: "ok".to_string(),
                            message: "社区签到成功".to_string(),
                        });
                    } else if code == 1511
                        || msg.contains("已签到")
                        || msg.contains("重复")
                        || msg.contains("已完成")
                    {
                        acc.last_bbs_signin_date = today.clone();
                        acc.last_bbs_signin_msg = "今日已签到".to_string();
                        already_count += 1;
                        items.push(KuroBbsCheckinItem {
                            account_id: acc.id.clone(),
                            account_label: acc_label.clone(),
                            target: "库街区社区".to_string(),
                            status: "already".to_string(),
                            message: "今日已签到".to_string(),
                        });
                    } else if code == 220 {
                        acc.token_invalid = true;
                        acc.last_bbs_signin_msg = "登录已过期".to_string();
                        failed_count += 1;
                        items.push(KuroBbsCheckinItem {
                            account_id: acc.id.clone(),
                            account_label: acc_label.clone(),
                            target: "库街区社区".to_string(),
                            status: "error".to_string(),
                            message: "登录已过期，请重新验证码登录".to_string(),
                        });
                    } else {
                        let emsg = if msg.is_empty() {
                            format!("社区签到失败 (code={code})")
                        } else {
                            format!("{msg} (code={code})")
                        };
                        acc.last_bbs_signin_msg = emsg.clone();
                        failed_count += 1;
                        items.push(KuroBbsCheckinItem {
                            account_id: acc.id.clone(),
                            account_label: acc_label.clone(),
                            target: "库街区社区".to_string(),
                            status: "error".to_string(),
                            message: emsg,
                        });
                    }
                }
                Err(err) => {
                    acc.last_bbs_signin_msg = err.clone();
                    failed_count += 1;
                    items.push(KuroBbsCheckinItem {
                        account_id: acc.id.clone(),
                        account_label: acc_label.clone(),
                        target: "库街区社区".to_string(),
                        status: "error".to_string(),
                        message: err,
                    });
                }
            }

            tokio::time::sleep(std::time::Duration::from_millis(200)).await;
        }
    }

    if auto_only {
        state.last_auto_run_date = today;
    }

    let log_time = short_time_str();
    for item in &items {
        state.recent_logs.insert(
            0,
            KuroBbsSignLog {
                time: log_time.clone(),
                account_label: item.account_label.clone(),
                target: item.target.clone(),
                status: item.status.clone(),
                message: item.message.clone(),
            },
        );
    }
    if state.recent_logs.len() > 60 {
        state.recent_logs.truncate(60);
    }

    save_kurobbs_state(&state)?;

    let total_tasks = items.len();
    let summary = if total_tasks == 0 {
        "没有需要签到的项目（请确认对应账号的游戏签到开关已开启，或今日已全部完成）".to_string()
    } else {
        format!(
            "库街区签到完成：新签成功 {success_count} 项，今日已签 {already_count} 项，失败 {failed_count} 项。"
        )
    };

    Ok(KuroBbsCheckinReport {
        total_tasks,
        success_count,
        already_count,
        failed_count,
        summary,
        items,
        state: to_state_view(&state),
    })
}

/// 检查今天是否有未完成的自动签到任务（仅做轻量本地内存判断，无网络请求）
pub fn has_pending_auto_signin_today() -> bool {
    let state = load_kurobbs_state();
    if !state.auto_signin_enabled || state.accounts.is_empty() {
        return false;
    }
    let today = today_str();
    for acc in &state.accounts {
        if !acc.auto_signin || acc.token_invalid {
            continue;
        }
        if acc.signin_bbs && acc.last_bbs_signin_date != today {
            return true;
        }
        for role in &acc.roles {
            let game_on = (role.game_id == 3 && acc.signin_wuwa)
                || (role.game_id == 2 && acc.signin_pgr);
            if game_on
                && role.enabled_signin
                && (role.last_signin_date != today
                    || !matches!(role.last_signin_status.as_str(), "ok" | "already"))
            {
                return true;
            }
        }
    }
    false
}

pub fn update_account_settings(
    account_id: &str,
    patch: KuroBbsAccountPatch,
) -> Result<KuroBbsStateView, String> {
    let mut state = load_kurobbs_state();
    let acc = state
        .accounts
        .iter_mut()
        .find(|a| a.id == account_id)
        .ok_or_else(|| "未找到该库街区账号".to_string())?;

    if let Some(r) = patch.remark {
        acc.remark = r.trim().to_string();
    }
    if let Some(v) = patch.auto_signin {
        acc.auto_signin = v;
    }
    if let Some(v) = patch.signin_bbs {
        acc.signin_bbs = v;
    }
    if let Some(v) = patch.signin_wuwa {
        acc.signin_wuwa = v;
    }
    if let Some(v) = patch.signin_pgr {
        acc.signin_pgr = v;
    }
    if let (Some(gid), Some(rid), Some(en)) = (
        patch.toggle_role_game_id,
        patch.toggle_role_id,
        patch.toggle_role_enabled,
    ) {
        if let Some(role) = acc
            .roles
            .iter_mut()
            .find(|r| r.game_id == gid && r.role_id == rid)
        {
            role.enabled_signin = en;
        }
    }

    save_kurobbs_state(&state)?;
    Ok(to_state_view(&state))
}

pub fn set_global_auto_signin(enabled: bool) -> Result<KuroBbsStateView, String> {
    let mut state = load_kurobbs_state();
    state.auto_signin_enabled = enabled;
    save_kurobbs_state(&state)?;
    Ok(to_state_view(&state))
}

pub fn delete_account(account_id: &str) -> Result<KuroBbsStateView, String> {
    let mut state = load_kurobbs_state();
    state.accounts.retain(|a| a.id != account_id);
    save_kurobbs_state(&state)?;
    Ok(to_state_view(&state))
}

pub fn reorder_accounts(ordered_ids: &[String]) -> Result<KuroBbsStateView, String> {
    let mut state = load_kurobbs_state();
    for (idx, id) in ordered_ids.iter().enumerate() {
        if let Some(acc) = state.accounts.iter_mut().find(|a| &a.id == id) {
            acc.sort_order = Some(idx as i32);
        }
    }
    sort_accounts(&mut state.accounts);
    save_kurobbs_state(&state)?;
    Ok(to_state_view(&state))
}

// ================= 按需获取单角色实时数据 / 周期挑战 / 版本资源简报 =================

fn build_widget_headers(dev_code: &str, distinct_id: &str, token: &str) -> HeaderMap {
    let mut headers = build_kuro_headers(dev_code, distinct_id, Some(token));
    headers.insert(
        USER_AGENT,
        HeaderValue::from_static(
            "Mozilla/5.0 (Linux; Android 14; 23127PN0CC) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/127.0.6533.2 Mobile Safari/537.36 Kuro/2.2.0 KuroGameBox/2.2.0",
        ),
    );
    headers.insert(
        "origin",
        HeaderValue::from_static("https://web-static.kurobbs.com"),
    );
    headers
}

fn val_as_i64(v: Option<&Value>) -> i64 {
    match v {
        Some(Value::Number(n)) => n
            .as_i64()
            .or_else(|| n.as_f64().map(|f| f.round() as i64))
            .unwrap_or(0),
        Some(Value::String(s)) => s.trim().parse::<i64>().unwrap_or(0),
        _ => 0,
    }
}

fn parse_widget_metric(
    key: &str,
    default_name: &str,
    obj: Option<&Value>,
) -> Option<KuroBbsMetricItem> {
    let o = obj?;
    if !o.is_object() {
        return None;
    }
    let name_raw = val_as_string(o.get("name"));
    let key_raw = val_as_string(o.get("key"));
    let name = if !name_raw.is_empty() {
        name_raw
    } else if !key_raw.is_empty() {
        key_raw.clone()
    } else {
        default_name.to_string()
    };
    let cur = val_as_i64(o.get("cur"));
    let total = val_as_i64(o.get("total"));
    let val_raw = val_as_string(o.get("value"));
    let value_text = if !val_raw.is_empty() {
        val_raw
    } else if total > 0 {
        format!("{cur}/{total}")
    } else {
        cur.to_string()
    };
    let refresh_unix = val_as_i64(o.get("refreshTimeStamp"));
    let status = val_as_i64(o.get("status"));

    Some(KuroBbsMetricItem {
        key: key.to_string(),
        name,
        cur,
        total,
        value_text,
        unit: if key_raw == default_name {
            String::new()
        } else {
            key_raw
        },
        refresh_unix,
        status,
    })
}

async fn get_kuro_json(
    client: &reqwest::Client,
    url: &str,
    headers: HeaderMap,
) -> Result<Value, String> {
    let resp = client
        .get(url)
        .headers(headers)
        .send()
        .await
        .map_err(|e| format!("请求库街区接口失败: {e}"))?;
    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| format!("读取库街区响应失败: {e}"))?;
    if !status.is_success() {
        return Err(format!("库街区接口返回 HTTP {status}"));
    }
    serde_json::from_str::<Value>(&text)
        .map_err(|e| format!("解析库街区 JSON 失败: {e}"))
}

fn parse_period_options(arr: Option<&Value>) -> Vec<KuroBbsResourcePeriodOption> {
    arr.and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .filter_map(|item| {
                    let title = val_as_string(item.get("title"));
                    let index = val_as_i64(item.get("index"));
                    if title.is_empty() || index == 0 {
                        None
                    } else {
                        Some(KuroBbsResourcePeriodOption { title, index })
                    }
                })
                .collect()
        })
        .unwrap_or_default()
}

fn parse_resource_sources(arr: Option<&Value>) -> Vec<KuroBbsResourceSource> {
    arr.and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .filter_map(|item| {
                    let source_type = val_as_string(item.get("type"));
                    let num = val_as_i64(item.get("num"));
                    if source_type.is_empty() {
                        None
                    } else {
                        Some(KuroBbsResourceSource { source_type, num })
                    }
                })
                .collect()
        })
        .unwrap_or_default()
}

fn mark_account_token_invalid(account_id: &str) {
    let mut st = load_kurobbs_state();
    if let Some(a) = st.accounts.iter_mut().find(|x| x.id == account_id) {
        a.token_invalid = true;
        let _ = save_kurobbs_state(&st);
    }
}

async fn fetch_wuwa_resource_briefing_inner(
    client: &reqwest::Client,
    dev_code: &str,
    distinct_id: &str,
    token: &str,
    role_id: &str,
    server_id: &str,
    scope: &str,
    requested_period: Option<i64>,
) -> Result<KuroBbsResourceBriefing, String> {
    let p_body = get_kuro_json(
        client,
        URL_WUWA_RESOURCE_PERIODS,
        build_kuro_headers(dev_code, distinct_id, Some(token)),
    )
    .await?;

    let p_code = p_body.get("code").and_then(Value::as_i64).unwrap_or(-1);
    if p_code == 220 {
        return Err("TOKEN_EXPIRED".to_string());
    }
    if p_code != 200 {
        let msg = val_as_string(p_body.get("msg"));
        return Err(if msg.is_empty() {
            format!("获取资源简报周期索引失败 (code={p_code})")
        } else {
            msg
        });
    }

    let p_data = p_body.get("data");
    let mut versions = parse_period_options(p_data.and_then(|d| d.get("versions")));
    let mut months = parse_period_options(p_data.and_then(|d| d.get("months")));
    let mut weeks = parse_period_options(p_data.and_then(|d| d.get("weeks")));

    // 统一按索引降序（最新版本 / 最新月 / 最新周在首位）
    versions.sort_by(|a, b| b.index.cmp(&a.index));
    months.sort_by(|a, b| b.index.cmp(&a.index));
    weeks.sort_by(|a, b| b.index.cmp(&a.index));

    let (url, options, normalized_scope) = match scope {
        "month" => (URL_WUWA_RESOURCE_MONTH, &months, "month"),
        "week" => (URL_WUWA_RESOURCE_WEEK, &weeks, "week"),
        _ => (URL_WUWA_RESOURCE_VERSION, &versions, "version"),
    };

    let chosen = requested_period
        .and_then(|idx| options.iter().find(|o| o.index == idx))
        .or_else(|| options.first())
        .ok_or_else(|| "官方暂未返回该维度的资源简报周期".to_string())?;

    let period_str = chosen.index.to_string();
    let r_body = post_kuro_form(
        client,
        url,
        build_kuro_headers(dev_code, distinct_id, Some(token)),
        &[
            ("period", period_str.as_str()),
            ("roleId", role_id),
            ("serverId", server_id),
        ],
    )
    .await?;

    let r_code = r_body.get("code").and_then(Value::as_i64).unwrap_or(-1);
    if r_code == 220 {
        return Err("TOKEN_EXPIRED".to_string());
    }
    if r_code != 200 {
        let msg = val_as_string(r_body.get("msg"));
        return Err(if msg.is_empty() {
            format!("获取资源简报失败 (code={r_code})")
        } else {
            msg
        });
    }

    let d = r_body.get("data");
    Ok(KuroBbsResourceBriefing {
        scope: normalized_scope.to_string(),
        period_index: chosen.index,
        period_title: chosen.title.clone(),
        total_star: val_as_i64(d.and_then(|x| x.get("totalStar"))),
        total_coin: val_as_i64(d.and_then(|x| x.get("totalCoin"))),
        star_list: parse_resource_sources(d.and_then(|x| x.get("starList"))),
        coin_list: parse_resource_sources(d.and_then(|x| x.get("coinList"))),
        copy_writing: val_as_string(d.and_then(|x| x.get("copyWriting"))),
        versions,
        months,
        weeks,
    })
}

/// 按需切换鸣潮资源简报周期（版本 / 月 / 周），仅用户点击时请求
pub async fn fetch_wuwa_resource_period(
    cfg: &AppConfig,
    account_id: &str,
    role_id: &str,
    scope: &str,
    period_index: Option<i64>,
) -> Result<KuroBbsResourceBriefing, String> {
    let state = load_kurobbs_state();
    let acc = state
        .accounts
        .iter()
        .find(|a| a.id == account_id)
        .cloned()
        .ok_or_else(|| "未找到该库街区账号".to_string())?;
    let role = acc
        .roles
        .iter()
        .find(|r| r.game_id == 3 && r.role_id == role_id)
        .cloned()
        .ok_or_else(|| "未找到该鸣潮角色".to_string())?;
    let token = dpapi_decrypt_string(&acc.token_enc)
        .ok_or_else(|| "本地凭据解密失败，请重新登录".to_string())?;
    let client = build_http_client(&cfg.custom_proxy)?;

    match fetch_wuwa_resource_briefing_inner(
        &client,
        &acc.dev_code,
        &acc.distinct_id,
        &token,
        &role.role_id,
        &role.server_id,
        scope,
        period_index,
    )
    .await
    {
        Ok(b) => Ok(b),
        Err(e) if e == "TOKEN_EXPIRED" => {
            mark_account_token_invalid(account_id);
            Err("该库街区账号登录态已过期，请重新验证码登录".to_string())
        }
        Err(e) => Err(e),
    }
}

/// 按需获取单角色的实时状态、周期挑战进度与本版本资源简报（绝不自动触发，仅用户主动点击查看时请求）
pub async fn fetch_role_detail_on_demand(
    cfg: &AppConfig,
    account_id: &str,
    game_id: u32,
    role_id: &str,
) -> Result<KuroBbsRoleDetailReport, String> {
    let state = load_kurobbs_state();
    let acc = state
        .accounts
        .iter()
        .find(|a| a.id == account_id)
        .cloned()
        .ok_or_else(|| "未找到该库街区账号".to_string())?;
    let role = acc
        .roles
        .iter()
        .find(|r| r.game_id == game_id && r.role_id == role_id)
        .cloned()
        .ok_or_else(|| "未找到该绑定角色".to_string())?;

    let token = dpapi_decrypt_string(&acc.token_enc)
        .ok_or_else(|| "本地凭据解密失败，请重新验证码登录".to_string())?;
    let client = build_http_client(&cfg.custom_proxy)?;

    let mut daily_metrics: Vec<KuroBbsMetricItem> = Vec::new();
    let mut challenge_metrics: Vec<KuroBbsMetricItem> = Vec::new();
    let mut base_stats: Option<KuroBbsRoleBaseStats> = None;
    let mut resource_briefing: Option<KuroBbsResourceBriefing> = None;
    let mut warnings: Vec<String> = Vec::new();
    let mut server_time: i64 = Local::now().timestamp();

    if game_id == 3 {
        // 1) 鸣潮小组件实时数据（波片 / 单质 / 活跃 / 电台 / 深塔 / 海墟 / 周本 / 千道门扉）
        let form = [
            ("gameId", "3"),
            ("roleId", role.role_id.as_str()),
            ("serverId", role.server_id.as_str()),
            ("type", "2"),
            ("sizeType", "1"),
        ];
        let mut w_res = post_kuro_form(
            &client,
            URL_WIDGET_WUWA_REFRESH,
            build_widget_headers(&acc.dev_code, &acc.distinct_id, &token),
            &form,
        )
        .await;
        if let Ok(ref v) = w_res {
            let c = v.get("code").and_then(Value::as_i64).unwrap_or(-1);
            if c != 200 && c != 220 {
                if let Ok(fb) = post_kuro_form(
                    &client,
                    URL_WIDGET_WUWA_GET,
                    build_widget_headers(&acc.dev_code, &acc.distinct_id, &token),
                    &form,
                )
                .await
                {
                    w_res = Ok(fb);
                }
            }
        }

        match w_res {
            Ok(body) => {
                let code = body.get("code").and_then(Value::as_i64).unwrap_or(-1);
                if code == 220 {
                    mark_account_token_invalid(account_id);
                    return Err("该库街区账号登录态已过期，请重新验证码登录".to_string());
                }
                if code == 200 {
                    if let Some(d) = body.get("data") {
                        let st = val_as_i64(d.get("serverTime"));
                        if st > 0 {
                            server_time = st;
                        }
                        if let Some(m) = parse_widget_metric("energy", "结晶波片", d.get("energyData")) {
                            daily_metrics.push(m);
                        }
                        if let Some(m) =
                            parse_widget_metric("store_energy", "结晶单质", d.get("storeEnergyData"))
                        {
                            daily_metrics.push(m);
                        }
                        if let Some(m) =
                            parse_widget_metric("liveness", "活跃度", d.get("livenessData"))
                        {
                            daily_metrics.push(m);
                        }
                        if let Some(bp_arr) = d.get("battlePassData").and_then(Value::as_array) {
                            let lv = bp_arr.first().map(|x| val_as_i64(x.get("cur"))).unwrap_or(0);
                            let exp_cur = bp_arr.get(1).map(|x| val_as_i64(x.get("cur"))).unwrap_or(0);
                            let exp_tot =
                                bp_arr.get(1).map(|x| val_as_i64(x.get("total"))).unwrap_or(12000);
                            daily_metrics.push(KuroBbsMetricItem {
                                key: "battlepass".to_string(),
                                name: "先约电台".to_string(),
                                cur: exp_cur,
                                total: exp_tot,
                                value_text: if exp_tot > 0 {
                                    format!("{exp_cur}/{exp_tot}")
                                } else {
                                    format!("Lv.{lv}")
                                },
                                unit: if lv > 0 { format!("Lv.{lv}") } else { String::new() },
                                refresh_unix: 0,
                                status: 0,
                            });
                        }
                        if let Some(m) =
                            parse_widget_metric("tower", "逆境深塔·深境区", d.get("towerData"))
                        {
                            challenge_metrics.push(m);
                        }
                        if let Some(m) = parse_widget_metric(
                            "slash",
                            "冥歌海墟·禁忌海域",
                            d.get("slashTowerData"),
                        ) {
                            challenge_metrics.push(m);
                        }
                        if let Some(m) =
                            parse_widget_metric("weekly", "战歌重奏", d.get("weeklyData"))
                        {
                            challenge_metrics.push(m);
                        }
                        if let Some(m) = parse_widget_metric(
                            "rouge",
                            "千道门扉的异想",
                            d.get("weeklyRougeData"),
                        ) {
                            challenge_metrics.push(m);
                        }
                    }
                } else {
                    let msg = val_as_string(body.get("msg"));
                    warnings.push(format!("实时小组件数据获取失败：{msg}"));
                }
            }
            Err(e) => warnings.push(format!("实时小组件请求异常：{e}")),
        }

        // 2) 鸣潮基础数据（活跃天数 / 共鸣者数 / 成就 / 宝箱 / 索拉等级）
        if let Ok(b_body) = post_kuro_form(
            &client,
            URL_WUWA_BASE_DATA,
            build_kuro_headers(&acc.dev_code, &acc.distinct_id, Some(&token)),
            &[
                ("gameId", "3"),
                ("roleId", role.role_id.as_str()),
                ("serverId", role.server_id.as_str()),
            ],
        )
        .await
        {
            if b_body.get("code").and_then(Value::as_i64).unwrap_or(-1) == 200 {
                // 官方 baseData 的 data 可能是 JSON 字符串或对象
                let parsed_opt = match b_body.get("data") {
                    Some(Value::String(s)) => serde_json::from_str::<Value>(s).ok(),
                    Some(v @ Value::Object(_)) => Some(v.clone()),
                    _ => None,
                };
                if let Some(bd) = parsed_opt {
                    let chests: u32 = bd
                        .get("boxList")
                        .and_then(Value::as_array)
                        .map(|arr| {
                            arr.iter()
                                .map(|b| val_as_u32(b.get("num")).unwrap_or(0))
                                .sum()
                        })
                        .unwrap_or(0);
                    base_stats = Some(KuroBbsRoleBaseStats {
                        level: val_as_u32(bd.get("level")),
                        world_level: val_as_u32(bd.get("worldLevel")),
                        active_days: val_as_u32(bd.get("activeDays")),
                        role_num: val_as_u32(bd.get("roleNum")),
                        achievement_count: val_as_u32(bd.get("achievementCount")),
                        achievement_star: val_as_u32(bd.get("achievementStar")),
                        big_beacon: val_as_u32(bd.get("bigCount")),
                        small_beacon: val_as_u32(bd.get("smallCount")),
                        total_chests: if chests > 0 { Some(chests) } else { None },
                    });
                }
            }
        }

        // 3) 鸣潮本版本资源简报（星声 / 贝币与来源分布）
        match fetch_wuwa_resource_briefing_inner(
            &client,
            &acc.dev_code,
            &acc.distinct_id,
            &token,
            &role.role_id,
            &role.server_id,
            "version",
            None,
        )
        .await
        {
            Ok(b) => resource_briefing = Some(b),
            Err(e) if e == "TOKEN_EXPIRED" => {
                mark_account_token_invalid(account_id);
                return Err("该库街区账号登录态已过期，请重新验证码登录".to_string());
            }
            Err(e) => warnings.push(format!("版本资源简报暂不可用：{e}")),
        }
    } else {
        // 战双帕弥什小组件实时数据（血清 / 活跃度 / 宿舍委托 / 囚笼 / 历战映射 / 纷争战区 / 诺曼矿区）
        let form = [
            ("gameId", "2"),
            ("roleId", role.role_id.as_str()),
            ("serverId", role.server_id.as_str()),
            ("type", "2"),
        ];
        let mut w_res = post_kuro_form(
            &client,
            URL_WIDGET_PGR_REFRESH,
            build_widget_headers(&acc.dev_code, &acc.distinct_id, &token),
            &form,
        )
        .await;
        if let Ok(ref v) = w_res {
            let c = v.get("code").and_then(Value::as_i64).unwrap_or(-1);
            if c != 200 && c != 220 {
                if let Ok(fb) = post_kuro_form(
                    &client,
                    URL_WIDGET_PGR_GET,
                    build_widget_headers(&acc.dev_code, &acc.distinct_id, &token),
                    &form,
                )
                .await
                {
                    w_res = Ok(fb);
                }
            }
        }

        match w_res {
            Ok(body) => {
                let code = body.get("code").and_then(Value::as_i64).unwrap_or(-1);
                if code == 220 {
                    mark_account_token_invalid(account_id);
                    return Err("该库街区账号登录态已过期，请重新验证码登录".to_string());
                }
                if code == 200 {
                    if let Some(d) = body.get("data") {
                        let st = val_as_i64(d.get("serverTime"));
                        if st > 0 {
                            server_time = st;
                        }
                        if let Some(m) = parse_widget_metric("action", "血清", d.get("actionData")) {
                            daily_metrics.push(m);
                        }
                        if let Some(m) =
                            parse_widget_metric("active", "每日活跃", d.get("activeData"))
                        {
                            daily_metrics.push(m);
                        }
                        if let Some(m) =
                            parse_widget_metric("dorm", "宿舍委托", d.get("dormData"))
                        {
                            daily_metrics.push(m);
                        }
                        if let Some(arr) = d.get("bossData").and_then(Value::as_array) {
                            for (idx, item) in arr.iter().enumerate() {
                                if let Some(m) = parse_widget_metric(
                                    &format!("pgr_boss_{idx}"),
                                    "周期挑战",
                                    Some(item),
                                ) {
                                    challenge_metrics.push(m);
                                }
                            }
                        }
                    }
                } else {
                    let msg = val_as_string(body.get("msg"));
                    return Err(if msg.is_empty() {
                        format!("获取战双角色数据失败 (code={code})")
                    } else {
                        msg
                    });
                }
            }
            Err(e) => return Err(format!("获取战双角色数据失败：{e}")),
        }
    }

    Ok(KuroBbsRoleDetailReport {
        account_id: acc.id,
        game_id: role.game_id,
        game_name: role.game_name,
        role_id: role.role_id,
        role_name: role.role_name,
        server_name: role.server_name,
        server_time,
        fetched_at: now_time_str(),
        daily_metrics,
        challenge_metrics,
        base_stats,
        resource_briefing,
        warnings,
    })
}


/// 库街区离线（登录失效）提醒：每天最多提醒一次，返回需要重新登录的账号名
pub fn take_offline_notice_today() -> Option<Vec<String>> {
    let st = load_kurobbs_state();
    let names: Vec<String> = st
        .accounts
        .iter()
        .filter(|a| a.token_invalid)
        .map(|a| {
            if !a.user_name.trim().is_empty() {
                a.user_name.trim().to_string()
            } else if !a.mobile_masked.trim().is_empty() {
                a.mobile_masked.trim().to_string()
            } else {
                a.user_id.clone()
            }
        })
        .collect();
    if names.is_empty() {
        return None;
    }
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
    let last = db_get_json::<String>("kurobbs", "offline_notice_date").unwrap_or_default();
    if last == today {
        return None;
    }
    let _ = db_set_json("kurobbs", "offline_notice_date", &today);
    Some(names)
}
