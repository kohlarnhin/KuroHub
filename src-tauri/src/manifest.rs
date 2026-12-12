use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::Path;

use crate::config::find_kr_app_conf;

// 官方 3.8+ 渠道入口兜底配置（优先从用户本地 KRApp.conf 自动解析最新 token）
pub const CN_INDEX_URLS: &[&str] = &[
    "https://prod-cn-alicdn-gamestarter.kurogame.com/launcher/game/10003_oLNgHF1CESo51DGHN2odtp40e3oI1HfZ/G152/official/index.json",
    "https://prod-volcdn-gamestarter.kurogame.xyz/launcher/game/10003_oLNgHF1CESo51DGHN2odtp40e3oI1HfZ/G152/official/index.json",
];

pub const GP_INDEX_URLS: &[&str] = &[
    "https://prod-alicdn-gamestarter.kurogame.com/launcher/game/50009_0G08O1Few1ao4H6YL5Jc91svT0EsK1f8/G153/google/index.json",
    "https://prod-volcdn-gamestarter.kurogame.net/launcher/game/50009_0G08O1Few1ao4H6YL5Jc91svT0EsK1f8/G153/google/index.json",
];

pub const GLOBAL_OFFICIAL_INDEX_URLS: &[&str] = &[
    "https://prod-alicdn-gamestarter.kurogame.com/launcher/game/50004_P7xcUZnEr1AXIGON25E6KjpOgTlVrg6e/G153/official/index.json",
    "https://prod-volcdn-gamestarter.kurogame.net/launcher/game/50004_P7xcUZnEr1AXIGON25E6KjpOgTlVrg6e/G153/official/index.json",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedKrApp {
    pub app_id: String,
    pub game_id: String,
    pub server_code: String,
    pub config_urls: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalCnInfo {
    pub app_id: String,
    pub version: String,
    pub active_tier: String, // "uhd" | "hd" | "sd"
    pub resource_packs: Vec<String>,
    pub has_client_dir: bool,
    pub local_manifest_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChunkInfo {
    pub start: u64,
    pub end: u64,
    pub md5: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResourceItem {
    pub dest: String,
    pub md5: String,
    pub size: u64,
    #[serde(rename = "chunkInfos", default)]
    pub chunk_infos: Option<Vec<ChunkInfo>>,
    /// 解析后附带的相对下载源（含 pack baseUrl 前缀）
    #[serde(skip)]
    pub base_url: String,
    #[serde(skip)]
    pub pack_name: String,
}

#[derive(Debug, Clone)]
pub struct ChannelManifest {
    pub app_id: String,
    #[allow(dead_code)]
    pub server_code: String,
    pub version: String,
    pub tier: String,
    pub cdn_urls: Vec<String>,
    pub items: Vec<ResourceItem>,
    pub raw_pack_resources: HashMap<String, Vec<Value>>,
}

/// 解码库洛启动器 `Assets\KRApp.conf`（Base64 + 逐字节 XOR 0x63）
pub fn decode_kr_app_conf(launcher_dir: &Path) -> Option<DecodedKrApp> {
    let conf_path = find_kr_app_conf(launcher_dir)?;
    let raw = fs::read_to_string(&conf_path).ok()?;
    let trimmed = raw.trim();
    let pad = (4 - (trimmed.len() % 4)) % 4;
    let mut padded = trimmed.to_string();
    for _ in 0..pad {
        padded.push('=');
    }

    let mut bytes = STANDARD.decode(padded.as_bytes()).ok()?;
    for b in &mut bytes {
        *b ^= 0x63;
    }

    let text = String::from_utf8(bytes).ok()?;
    let root: Value = serde_json::from_str(&text).ok()?;
    let games = root.get("games")?.as_array()?;

    // 优先寻找鸣潮条目 (G153 / G152 / Aki)
    let game = games
        .iter()
        .find(|g| {
            let gid = g.get("gameId").and_then(Value::as_str).unwrap_or("");
            gid == "G153" || gid == "G152"
        })
        .or_else(|| games.first())?;

    let app_id = game
        .get("resId")
        .or_else(|| root.get("appId"))
        .and_then(Value::as_str)
        .unwrap_or("50009")
        .to_string();
    let game_id = game
        .get("gameId")
        .and_then(Value::as_str)
        .unwrap_or("G153")
        .to_string();
    let server_code = game
        .get("serverCode")
        .and_then(Value::as_str)
        .unwrap_or("google")
        .to_string();

    let mut urls = Vec::new();
    if let Some(u) = game.get("configUrl").and_then(Value::as_str) {
        if !u.is_empty() {
            urls.push(u.to_string());
        }
    }
    if let Some(u) = game.get("backUpConfigUrl").and_then(Value::as_str) {
        if !u.is_empty() && !urls.contains(&u.to_string()) {
            urls.push(u.to_string());
        }
    }

    if urls.is_empty() {
        return None;
    }

    Some(DecodedKrApp {
        app_id,
        game_id,
        server_code,
        config_urls: urls,
    })
}

/// 读取国服游戏目录的本地安装信息（版本、已装画质档位）
pub fn inspect_local_cn(cn_game_dir: &Path) -> Result<LocalCnInfo, String> {
    if !cn_game_dir.is_dir() {
        return Err(format!("国服目录不存在: {}", cn_game_dir.display()));
    }

    let has_client_dir = cn_game_dir.join("Client").is_dir();
    let mut app_id = "10003".to_string();
    let mut version = String::new();
    let mut active_tier = String::new();
    let mut resource_packs: Vec<String> = Vec::new();

    // 1) 读 launcherDownloadConfig.json
    let cfg_file = cn_game_dir.join("launcherDownloadConfig.json");
    if let Ok(text) = fs::read_to_string(&cfg_file) {
        if let Ok(v) = serde_json::from_str::<Value>(&text) {
            if let Some(a) = v.get("appId").and_then(Value::as_str) {
                app_id = a.to_string();
            }
            if let Some(ver) = v.get("version").and_then(Value::as_str) {
                version = ver.to_string();
            }
            if let Some(bundles) = v.get("bundles").and_then(Value::as_object) {
                for tier_key in ["UHD", "HD", "SD"] {
                    if let Some(b) = bundles.get(tier_key) {
                        if let Some(bver) = b.get("version").and_then(Value::as_str) {
                            if !bver.is_empty() {
                                version = bver.to_string();
                            }
                        }
                        active_tier = tier_key.to_lowercase();
                        if let Some(arr) = b.get("resourcePacks").and_then(Value::as_array) {
                            resource_packs = arr
                                .iter()
                                .filter_map(Value::as_str)
                                .map(str::to_lowercase)
                                .collect();
                        }
                        break;
                    }
                }
            }
        }
    }

    // 2) 读 launcherDownloadConfig/*.json 兜底判断档位与版本
    let marker_dir = cn_game_dir.join("launcherDownloadConfig");
    if marker_dir.is_dir() {
        for tier in ["uhd", "hd", "sd"] {
            let mf = marker_dir.join(format!("{tier}.json"));
            if let Ok(text) = fs::read_to_string(&mf) {
                if let Ok(v) = serde_json::from_str::<Value>(&text) {
                    if active_tier.is_empty() {
                        active_tier = tier.to_string();
                    }
                    if let Some(ver) = v.get("version").and_then(Value::as_str) {
                        if !ver.is_empty() {
                            version = ver.to_string();
                        }
                    }
                    break;
                }
            }
        }
    }

    // 3) 若仍未识别画质档位，按目录检测 Client\Content\{UHD,HD,SD}
    if active_tier.is_empty() {
        for tier in ["uhd", "hd", "sd"] {
            let dir = cn_game_dir
                .join("Client")
                .join("Content")
                .join(tier.to_uppercase());
            if dir.is_dir() {
                active_tier = tier.to_string();
                break;
            }
        }
    }
    if active_tier.is_empty() {
        active_tier = "hd".to_string();
    }
    if resource_packs.is_empty() {
        resource_packs = vec!["common".to_string(), active_tier.clone()];
    }

    // 4) 统计本地 LocalGameResources.json 条目数（可选）
    let mut local_manifest_count = 0usize;
    let lgr = cn_game_dir.join("LocalGameResources.json");
    if let Ok(text) = fs::read_to_string(&lgr) {
        if let Ok(v) = serde_json::from_str::<Value>(&text) {
            if let Some(arr) = v.get("resource").and_then(Value::as_array) {
                local_manifest_count = arr.len();
            }
        }
    }

    Ok(LocalCnInfo {
        app_id,
        version,
        active_tier,
        resource_packs,
        has_client_dir,
        local_manifest_count,
    })
}

pub fn build_http_client(custom_proxy: &str) -> Result<reqwest::Client, String> {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(8))
        .read_timeout(std::time::Duration::from_secs(18))
        .pool_max_idle_per_host(32)
        .user_agent("WuwaChannelSync/1.1");

    let proxy_str = custom_proxy.trim();
    if !proxy_str.is_empty() {
        let proxy = reqwest::Proxy::all(proxy_str)
            .map_err(|e| format!("代理地址格式无效 ({proxy_str}): {e}"))?;
        builder = builder.proxy(proxy);
    }

    builder
        .build()
        .map_err(|e| format!("初始化 HTTP 客户端失败: {e}"))
}

/// 并发实测该渠道所有 CDN 节点的真实吞吐（各拉取 2 MiB 样本，6 秒超时），
/// 自动剔除超时/黑洞节点（如国内直连超时的 qcloud），并按实测速度降序重排 `manifest.cdn_urls`！
pub async fn rank_cdns_by_speed(
    client: &reqwest::Client,
    manifest: &mut ChannelManifest,
) -> String {
    if manifest.cdn_urls.len() <= 1 {
        return manifest
            .cdn_urls
            .first()
            .cloned()
            .unwrap_or_else(|| "无可用 CDN".to_string());
    }

    // 选一个 >= 2 MiB 的大文件做吞吐测速
    let Some(sample) = manifest
        .items
        .iter()
        .find(|i| i.size >= 4 * 1024 * 1024)
        .or_else(|| manifest.items.first())
    else {
        return manifest.cdn_urls.join(", ");
    };

    let sample_end = (sample.size - 1).min(2 * 1024 * 1024 - 1);
    let dest_rel = sample.dest.trim_start_matches('/');
    let base = sample.base_url.clone();

    let mut handles = Vec::new();
    for cdn in manifest.cdn_urls.clone() {
        let cli = client.clone();
        let url = if base.is_empty() {
            format!("{cdn}/{dest_rel}")
        } else {
            format!("{cdn}/{base}/{dest_rel}")
        };
        handles.push(tokio::spawn(async move {
            let t0 = std::time::Instant::now();
            let req = cli
                .get(&url)
                .header(reqwest::header::RANGE, format!("bytes=0-{sample_end}"))
                .timeout(std::time::Duration::from_secs(7));
            match req.send().await {
                Ok(resp) if resp.status().is_success() => match resp.bytes().await {
                    Ok(b) if !b.is_empty() => {
                        let secs = t0.elapsed().as_secs_f64().max(0.01);
                        let bps = (b.len() as f64 / secs) as u64;
                        (cdn, Some(bps))
                    }
                    _ => (cdn, None),
                },
                _ => (cdn, None),
            }
        }));
    }

    let mut ok_nodes: Vec<(String, u64)> = Vec::new();
    let mut bad_nodes: Vec<String> = Vec::new();
    for h in handles {
        if let Ok((cdn, Some(bps))) = h.await {
            ok_nodes.push((cdn, bps));
        }
    }
    for orig in &manifest.cdn_urls {
        if !ok_nodes.iter().any(|(u, _)| u == orig) {
            bad_nodes.push(orig.clone());
        }
    }

    if ok_nodes.is_empty() {
        return "CDN 测速全部超时，保留默认顺序".to_string();
    }

    ok_nodes.sort_by(|a, b| b.1.cmp(&a.1));
    let summary_parts: Vec<String> = ok_nodes
        .iter()
        .map(|(u, bps)| {
            let host = u
                .trim_start_matches("https://")
                .trim_start_matches("http://");
            format!("{host} ({:.1} MB/s)", *bps as f64 / 1048576.0)
        })
        .collect();

    // 最快节点排在前面；超时节点放在最后作为极端兜底（不再阻塞正常请求！）
    let mut ranked: Vec<String> = ok_nodes.into_iter().map(|(u, _)| u).collect();
    ranked.extend(bad_nodes.iter().cloned());
    manifest.cdn_urls = ranked;

    if bad_nodes.is_empty() {
        format!("CDN 实测选路：{}", summary_parts.join(" > "))
    } else {
        let skipped: Vec<String> = bad_nodes
            .iter()
            .map(|u| {
                u.trim_start_matches("https://")
                    .trim_start_matches("http://")
                    .to_string()
            })
            .collect();
        format!(
            "CDN 实测选路：{}（已降级超时节点：{}）",
            summary_parts.join(" > "),
            skipped.join(", ")
        )
    }
}

async fn fetch_json_with_fallback(
    client: &reqwest::Client,
    urls: &[String],
) -> Result<Value, String> {
    let mut last_err = String::from("无可用地址");
    for url in urls {
        for attempt in 0..3 {
            match client.get(url).send().await {
                Ok(resp) if resp.status().is_success() => match resp.json::<Value>().await {
                    Ok(v) => return Ok(v),
                    Err(e) => last_err = format!("{url} 解析 JSON 失败 (第{}次): {e}", attempt + 1),
                },
                Ok(resp) => {
                    last_err = format!("{url} HTTP {} (第{}次)", resp.status(), attempt + 1);
                }
                Err(e) => {
                    last_err = format!("{url} 请求失败 (第{}次): {e}", attempt + 1);
                }
            }
            tokio::time::sleep(std::time::Duration::from_millis(350)).await;
        }
    }
    Err(last_err)
}

/// 从官方 3.8+ `index.json` 拉取指定档位（`common` + `tier`）的完整资源清单
pub async fn fetch_channel_manifest(
    client: &reqwest::Client,
    app_id: &str,
    server_code: &str,
    index_urls: &[String],
    tier: &str,
) -> Result<ChannelManifest, String> {
    let idx = fetch_json_with_fallback(client, index_urls)
        .await
        .map_err(|e| format!("获取 {server_code} 渠道 index.json 失败: {e}"))?;

    // 提取健康 CDN 列表（K1 == 1 && K2 == 1，按权重 P 降序）
    let mut cdns: Vec<(i64, String)> = idx
        .get("cdnList")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|node| {
                    let k1 = node.get("K1").and_then(Value::as_i64).unwrap_or(0);
                    let k2 = node.get("K2").and_then(Value::as_i64).unwrap_or(0);
                    let p = node.get("P").and_then(Value::as_i64).unwrap_or(0);
                    let url = node.get("url").and_then(Value::as_str)?;
                    if k1 == 1 && k2 == 1 && !url.is_empty() {
                        Some((p, url.trim_end_matches('/').to_string()))
                    } else {
                        None
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    cdns.sort_by(|a, b| b.0.cmp(&a.0));
    let cdn_urls: Vec<String> = cdns.into_iter().map(|(_, u)| u).collect();
    if cdn_urls.is_empty() {
        return Err(format!("{server_code} 渠道未返回可用 CDN 节点"));
    }

    let packs = idx
        .get("resourcePacks")
        .and_then(Value::as_object)
        .ok_or_else(|| format!("{server_code} 渠道 index.json 缺少 resourcePacks（非 3.8+ 结构）"))?;

    let version = packs
        .get("common")
        .and_then(|c| c.get("version"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();

    let tier_lower = tier.to_lowercase();
    let pack_names = if packs.contains_key(&tier_lower) {
        vec!["common".to_string(), tier_lower.clone()]
    } else {
        vec!["common".to_string()]
    };

    let mut all_items: Vec<ResourceItem> = Vec::new();
    let mut seen_dest: HashMap<String, usize> = HashMap::new();
    let mut raw_pack_resources: HashMap<String, Vec<Value>> = HashMap::new();

    for pack_name in &pack_names {
        let pack_obj = packs
            .get(pack_name)
            .ok_or_else(|| format!("{server_code} 缺少资源分包: {pack_name}"))?;
        let index_file = pack_obj
            .get("indexFile")
            .and_then(Value::as_str)
            .ok_or_else(|| format!("{server_code}/{pack_name} 缺少 indexFile"))?
            .trim_start_matches('/');
        let base_url = pack_obj
            .get("baseUrl")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim_matches('/')
            .to_string();

        let pack_urls: Vec<String> = cdn_urls
            .iter()
            .map(|c| format!("{c}/{index_file}"))
            .collect();

        let res_json = fetch_json_with_fallback(client, &pack_urls)
            .await
            .map_err(|e| format!("下载 {server_code}/{pack_name} 清单失败: {e}"))?;

        let raw_arr = res_json
            .get("resource")
            .and_then(Value::as_array)
            .ok_or_else(|| format!("{server_code}/{pack_name} 清单格式异常"))?;

        raw_pack_resources.insert(pack_name.clone(), raw_arr.clone());

        for entry in raw_arr {
            if let Ok(mut item) = serde_json::from_value::<ResourceItem>(entry.clone()) {
                item.dest = item.dest.trim_start_matches('/').replace('\\', "/");
                item.md5 = item.md5.to_lowercase();
                if let Some(chunks) = &mut item.chunk_infos {
                    for c in chunks {
                        c.md5 = c.md5.to_lowercase();
                    }
                }
                item.base_url = base_url.clone();
                item.pack_name = pack_name.clone();
                if let Some(&old_idx) = seen_dest.get(&item.dest) {
                    all_items[old_idx] = item;
                } else {
                    seen_dest.insert(item.dest.clone(), all_items.len());
                    all_items.push(item);
                }
            }
        }
    }

    Ok(ChannelManifest {
        app_id: app_id.to_string(),
        server_code: server_code.to_string(),
        version,
        tier: tier_lower,
        cdn_urls,
        items: all_items,
        raw_pack_resources,
    })
}

/// 拼装单个资源文件在所有可用 CDN 上的下载 URL 列表
pub fn build_item_urls(manifest: &ChannelManifest, item: &ResourceItem) -> Vec<String> {
    let dest_rel = item.dest.trim_start_matches('/');
    manifest
        .cdn_urls
        .iter()
        .map(|cdn| {
            if item.base_url.is_empty() {
                format!("{cdn}/{dest_rel}")
            } else {
                format!("{cdn}/{}/{dest_rel}", item.base_url)
            }
        })
        .collect()
}

/// 写入标准库洛 3.8+ 启动器识别元数据，确保 Google Play 启动器打开后直接识别为已安装
pub fn write_kuro_launcher_metadata(
    game_dir: &Path,
    manifest: &ChannelManifest,
) -> Result<(), String> {
    let bundle_key = manifest.tier.to_uppercase();
    let packs = vec!["common".to_string(), manifest.tier.clone()];

    // 1. launcherDownloadConfig.json
    let top_cfg = json!({
        "appId": manifest.app_id,
        "version": manifest.version,
        "state": "",
        "bundles": {
            bundle_key: {
                "version": manifest.version,
                "state": "",
                "resourcePacks": packs
            }
        }
    });
    fs::write(
        game_dir.join("launcherDownloadConfig.json"),
        serde_json::to_string(&top_cfg).map_err(|e| e.to_string())?,
    )
    .map_err(|e| format!("写入 launcherDownloadConfig.json 失败: {e}"))?;

    // 2. launcherDownloadConfig/{common,uhd|hd|sd}.json
    let marker_dir = game_dir.join("launcherDownloadConfig");
    fs::create_dir_all(&marker_dir)
        .map_err(|e| format!("创建 launcherDownloadConfig 目录失败: {e}"))?;

    for pack in ["common", manifest.tier.as_str()] {
        let marker = json!({
            "packName": pack,
            "version": manifest.version
        });
        fs::write(
            marker_dir.join(format!("{pack}.json")),
            serde_json::to_string(&marker).map_err(|e| e.to_string())?,
        )
        .map_err(|e| format!("写入 {pack}.json 失败: {e}"))?;
    }

    // 3. LocalGameResources.json（合并 common + tier 清单）
    let mut combined: Vec<Value> = Vec::new();
    for pack in ["common", manifest.tier.as_str()] {
        if let Some(arr) = manifest.raw_pack_resources.get(pack) {
            combined.extend(arr.iter().cloned());
        }
    }
    let lgr = json!({ "resource": combined });
    let tmp = game_dir.join("LocalGameResources.json.tmp");
    fs::write(&tmp, serde_json::to_string(&lgr).map_err(|e| e.to_string())?)
        .map_err(|e| format!("写入 LocalGameResources.json 失败: {e}"))?;
    fs::rename(&tmp, game_dir.join("LocalGameResources.json"))
        .map_err(|e| format!("替换 LocalGameResources.json 失败: {e}"))?;

    // 4. 清理未完成的 launcherDownload\launcherDownloadConfig.json 状态标记，避免启动器以为还在下载中
    let ld_cfg = game_dir
        .join("launcherDownload")
        .join("launcherDownloadConfig.json");
    if ld_cfg.is_file() {
        let _ = fs::remove_file(&ld_cfg);
    }

    Ok(())
}
