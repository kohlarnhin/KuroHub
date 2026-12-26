//! 角色 / 武器头像索引
//!
//! 抽卡记录里带官方 resourceId，这里从公开图鉴 encore.moe 拉取 resourceId → 头像地址的映射，
//! 加密缓存在本地数据库里（3 天刷新一次，失败时继续用旧缓存），前端按 id 或名字取图。

use crate::config::AppConfig;
use crate::storage::{db_get_json, db_set_json};
use reqwest::{Client, Proxy};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::time::Duration;

const CHARACTER_API: &str = "https://api.encore.moe/zh-Hans/character";
const WEAPON_API: &str = "https://api.encore.moe/zh-Hans/weapon";
const CACHE_KEY: &str = "role_avatars_v1";
const CACHE_TTL_SECS: i64 = 3 * 24 * 3600;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct RoleAvatarIndex {
    /// resourceId → 头像地址
    pub by_id: HashMap<String, String>,
    /// 名称 → 头像地址（漂泊者等同名多 id 时取第一个）
    pub by_name: HashMap<String, String>,
    /// 缓存写入时间（unix 秒）
    pub fetched_at: i64,
}

fn now_secs() -> i64 {
    chrono::Utc::now().timestamp()
}

fn build_client(custom_proxy: &str) -> Result<Client, String> {
    let mut b = Client::builder()
        .user_agent(format!("KuroHub/{}", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20));
    let p = custom_proxy.trim();
    if !p.is_empty() {
        b = b.proxy(Proxy::all(p).map_err(|e| format!("代理地址无效: {e}"))?);
    }
    b.build().map_err(|e| format!("创建网络客户端失败: {e}"))
}

fn collect(
    root: &Value,
    list_key: &str,
    icon_key: &str,
    idx: &mut RoleAvatarIndex,
) -> usize {
    let mut n = 0;
    if let Some(items) = root.get(list_key).and_then(|v| v.as_array()) {
        for it in items {
            let id = it.get("Id").and_then(|v| v.as_i64()).unwrap_or(0);
            let name = it.get("Name").and_then(|v| v.as_str()).unwrap_or("").trim();
            let icon = it.get(icon_key).and_then(|v| v.as_str()).unwrap_or("").trim();
            if id <= 0 || !icon.starts_with("https://") {
                continue;
            }
            idx.by_id.insert(id.to_string(), icon.to_string());
            if !name.is_empty() {
                idx.by_name.entry(name.to_string()).or_insert_with(|| icon.to_string());
            }
            n += 1;
        }
    }
    n
}

async fn fetch_index(cfg: &AppConfig) -> Result<RoleAvatarIndex, String> {
    let client = build_client(&cfg.custom_proxy)?;
    let mut idx = RoleAvatarIndex::default();
    let roles: Value = client
        .get(CHARACTER_API)
        .send()
        .await
        .map_err(|e| format!("拉取角色图鉴失败: {e}"))?
        .json()
        .await
        .map_err(|e| format!("解析角色图鉴失败: {e}"))?;
    let n_roles = collect(&roles, "roleList", "RoleHeadIcon", &mut idx);
    if n_roles == 0 {
        return Err("角色图鉴为空".to_string());
    }
    // 武器图标失败不影响角色头像
    if let Ok(resp) = client.get(WEAPON_API).send().await {
        if let Ok(w) = resp.json::<Value>().await {
            collect(&w, "weapons", "Icon", &mut idx);
        }
    }
    idx.fetched_at = now_secs();
    Ok(idx)
}

/// 读取头像索引：缓存未过期直接用；过期则刷新，刷新失败回落旧缓存
pub async fn get_role_avatars(cfg: &AppConfig, force: bool) -> Result<RoleAvatarIndex, String> {
    let cached = db_get_json::<RoleAvatarIndex>("core", CACHE_KEY);
    if !force {
        if let Some(c) = &cached {
            if now_secs() - c.fetched_at < CACHE_TTL_SECS && !c.by_id.is_empty() {
                return Ok(c.clone());
            }
        }
    }
    match fetch_index(cfg).await {
        Ok(idx) => {
            let _ = db_set_json("core", CACHE_KEY, &idx);
            Ok(idx)
        }
        Err(e) => match cached {
            Some(c) if !c.by_id.is_empty() => Ok(c),
            _ => Err(e),
        },
    }
}
