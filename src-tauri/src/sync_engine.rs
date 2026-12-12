use chrono::Local;
use futures_util::StreamExt;
use md5::{Digest, Md5};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use crate::config::{resolve_all_paths, AppConfig};
use crate::manifest::{
    build_http_client, build_item_urls, decode_kr_app_conf, fetch_channel_manifest,
    inspect_local_cn, rank_cdns_by_speed, write_kuro_launcher_metadata, ChannelManifest,
    LocalCnInfo, ResourceItem, CN_INDEX_URLS, GLOBAL_OFFICIAL_INDEX_URLS, GP_INDEX_URLS,
};
use crate::tail_patch::{
    detect_real_disk_state, download_range_parallel, load_patch_manifest, md5_file_full,
    probe_pak_tail, probe_sparse_chunk_patch, save_patch_store, DiskStateReport, RawPatchRange,
    TailPatchEntry,
};
use crate::win_fs::{
    create_hardlink_replace, get_file_identity, get_volume_info, is_same_hardlink,
    scan_running_game_processes, VolumeInfo, RunningProcessInfo,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProgressEvent {
    pub task: String,      // "wegame_sync" | "gp_sync" | "switch_state" | "verify"
    pub stage: String,     // 阶段文案
    pub current_file: String,
    pub completed_files: usize,
    pub total_files: usize,
    pub done_bytes: u64,
    pub total_bytes: u64,
    pub downloaded_bytes: u64,
    pub speed_bps: u64,
    pub percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnvironmentSummary {
    pub cn_resolved: Option<String>,
    pub gp_launcher_resolved: Option<String>,
    pub gp_game_resolved: Option<String>,
    pub wegame_resolved: Option<String>,
    pub cn_info: Option<LocalCnInfo>,
    pub gp_detected_app_id: Option<String>,
    pub gp_detected_server_code: Option<String>,
    pub volume_info: Option<VolumeInfo>,
    pub all_same_volume: bool,
    pub volume_warning: Option<String>,
    pub wegame_downloading_exists: bool,
    pub disk_state: DiskStateReport,
    pub running_processes: Vec<RunningProcessInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WeGameSyncPlan {
    pub cn_version: String,
    pub active_tier: String,
    pub total_shared_files: usize,
    pub total_shared_bytes: u64,
    pub already_linked_files: usize,
    pub already_linked_bytes: u64,
    pub can_dedup_files: usize,
    pub can_dedup_bytes: u64,
    pub missing_link_files: usize,
    pub missing_link_bytes: u64,
    pub wegame_downloading_exists: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpSyncPlan {
    pub cn_version: String,
    pub gp_version: String,
    pub gp_app_id: String,
    pub active_tier: String,
    pub version_mismatch: bool,
    pub sync_mode: String,
    pub total_gp_files: usize,
    pub total_gp_bytes: u64,
    pub already_ready_files: usize,
    pub already_ready_bytes: u64,
    pub exact_hardlink_files: usize,
    pub exact_hardlink_bytes: u64,
    pub tail_patch_files: usize,
    pub tail_patch_bytes: u64,
    pub chunk_reuse_files: usize,
    pub chunk_reuse_local_bytes: u64,
    pub chunk_reuse_download_bytes: u64,
    pub full_download_files: usize,
    pub full_download_bytes: u64,
    pub estimated_download_bytes: u64,
    pub saved_download_bytes: u64,
    pub saved_disk_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncPlanReport {
    pub wegame: Option<WeGameSyncPlan>,
    pub gp: Option<GpSyncPlan>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncExecutionResult {
    pub success: bool,
    pub summary: String,
    pub linked_files: usize,
    pub patched_files: usize,
    pub downloaded_files: usize,
    pub downloaded_bytes: u64,
    pub saved_disk_bytes: u64,
    pub saved_download_bytes: u64,
    pub elapsed_secs: f64,
}

/// 判断某个相对路径是否属于可以安全硬链接给 WeGame 的纯资源/引擎文件。
/// 故意排除 `Client/Binaries/`、`Client/Config/`、`ThirdParty/`、`AntiCheatExpert/` 等所有可执行与 SDK 文件，
/// 让 WeGame 自己维护原装二进制、ACE、Rail SDK 与活动组件，同时仍能共享 >99.3% (~101 GB) 的大资源！
pub fn is_wegame_shareable_asset(rel_slash: &str) -> bool {
    let lower = rel_slash.to_lowercase();
    if lower.starts_with("client/content/") {
        return true;
    }
    if lower.starts_with("client/saved/resources/") {
        return true;
    }
    if lower.starts_with("engine/content/") {
        return true;
    }
    false
}

/// 综合扫描三渠道路径、磁盘卷、国服版本、Google Play KRApp.conf、实时磁盘切态与运行中进程
pub fn inspect_environment(cfg: &AppConfig) -> EnvironmentSummary {
    let resolved = resolve_all_paths(cfg);

    let cn_info = resolved
        .cn_game_dir
        .as_deref()
        .and_then(|p| inspect_local_cn(p).ok());

    let gp_decoded = resolved
        .gp_launcher_dir
        .as_deref()
        .and_then(decode_kr_app_conf);

    let cn_vol = resolved
        .cn_game_dir
        .as_deref()
        .and_then(|p| get_volume_info(p).ok());

    let mut all_same_volume = true;
    let mut warnings = Vec::new();

    if let Some(ref base_vol) = cn_vol {
        if !base_vol.fs_type.eq_ignore_ascii_case("NTFS") {
            warnings.push(format!(
                "当前分区 {} 为 {}，NTFS 硬链接需要 NTFS 分区",
                base_vol.volume_root, base_vol.fs_type
            ));
        }
        for (label, opt_p) in [
            ("Google Play 国际服", resolved.gp_game_dir.as_deref()),
            ("WeGame", resolved.wegame_game_dir.as_deref()),
        ] {
            if let Some(p) = opt_p {
                if let Ok(v) = get_volume_info(p) {
                    if !v.volume_root.eq_ignore_ascii_case(&base_vol.volume_root) {
                        all_same_volume = false;
                        warnings.push(format!(
                            "{label} 所在盘符（{}）与国服（{}）不同，无法创建硬链接共享空间",
                            v.volume_root, base_vol.volume_root
                        ));
                    }
                }
            }
        }
    } else if resolved.cn_game_dir.is_some() {
        all_same_volume = false;
        warnings.push("国服路径尚未有效或磁盘不可访问".to_string());
    }

    let wegame_downloading_exists = resolved
        .wegame_game_dir
        .as_deref()
        .and_then(|p| p.parent()) // rail_apps
        .and_then(|p| p.parent()) // WeGameApps
        .map(|apps| apps.join("downloading").join("2002137").is_dir())
        .unwrap_or(false);

    let disk_state = detect_real_disk_state(
        resolved.cn_game_dir.as_deref(),
        resolved.gp_game_dir.as_deref(),
    );

    let running_processes = scan_running_game_processes();

    EnvironmentSummary {
        cn_resolved: resolved
            .cn_game_dir
            .map(|p| p.to_string_lossy().to_string()),
        gp_launcher_resolved: resolved
            .gp_launcher_dir
            .map(|p| p.to_string_lossy().to_string()),
        gp_game_resolved: resolved
            .gp_game_dir
            .map(|p| p.to_string_lossy().to_string()),
        wegame_resolved: resolved
            .wegame_game_dir
            .map(|p| p.to_string_lossy().to_string()),
        cn_info,
        gp_detected_app_id: gp_decoded.as_ref().map(|d| d.app_id.clone()),
        gp_detected_server_code: gp_decoded.as_ref().map(|d| d.server_code.clone()),
        volume_info: cn_vol,
        all_same_volume,
        volume_warning: if warnings.is_empty() {
            None
        } else {
            Some(warnings.join("；"))
        },
        wegame_downloading_exists,
        disk_state,
        running_processes,
    }
}

/// 解析目标国际服渠道的 `index.json` URL（优先从本地 Google Play `KRApp.conf` 解码）
fn resolve_gp_index_spec(gp_launcher_dir: Option<&Path>) -> (String, String, Vec<String>) {
    if let Some(ld) = gp_launcher_dir {
        if let Some(decoded) = decode_kr_app_conf(ld) {
            return (decoded.app_id, decoded.server_code, decoded.config_urls);
        }
    }
    (
        "50009".to_string(),
        "google".to_string(),
        GP_INDEX_URLS
            .iter()
            .chain(GLOBAL_OFFICIAL_INDEX_URLS.iter())
            .map(|s| s.to_string())
            .collect(),
    )
}

/// 枚举国服基准目录内所有可共享的纯资源文件（优先按清单，兜底扫描磁盘）
fn collect_cn_shareable_files(
    cn_game_dir: &Path,
    cn_manifest: Option<&ChannelManifest>,
) -> Vec<(String, u64)> {
    let mut files = Vec::new();
    if let Some(m) = cn_manifest {
        for item in &m.items {
            if is_wegame_shareable_asset(&item.dest) {
                let p = cn_game_dir.join(item.dest.replace('/', "\\"));
                if let Ok(meta) = fs::metadata(&p) {
                    if meta.is_file() {
                        files.push((item.dest.clone(), meta.len()));
                    }
                }
            }
        }
        return files;
    }

    // 离线兜底：直接遍历 Client/Content、Client/Saved/Resources、Engine/Content
    fn walk(root: &Path, cur: &Path, out: &mut Vec<(String, u64)>) {
        if let Ok(rd) = fs::read_dir(cur) {
            for e in rd.flatten() {
                let p = e.path();
                if p.is_dir() {
                    walk(root, &p, out);
                } else if p.is_file() {
                    if let (Ok(rel), Ok(meta)) = (p.strip_prefix(root), p.metadata()) {
                        let rel_s = rel.to_string_lossy().replace('\\', "/");
                        if is_wegame_shareable_asset(&rel_s) {
                            out.push((rel_s, meta.len()));
                        }
                    }
                }
            }
        }
    }

    for sub in [
        "Client\\Content",
        "Client\\Saved\\Resources",
        "Engine\\Content",
    ] {
        let dir = cn_game_dir.join(sub);
        if dir.is_dir() {
            walk(cn_game_dir, &dir, &mut files);
        }
    }
    files
}

/// 判断两个等长文件是否满足尾部差分候选条件（`.pak` 文件，且若有 chunkInfos 则前 N-1 块 MD5 全一致）
fn is_tail_patch_candidate(cn_item: &ResourceItem, gp_item: &ResourceItem) -> bool {
    if cn_item.size != gp_item.size || cn_item.size < 4096 {
        return false;
    }
    if !gp_item.dest.to_lowercase().ends_with(".pak") {
        return false;
    }
    match (&cn_item.chunk_infos, &gp_item.chunk_infos) {
        (Some(cc), Some(gc)) if cc.len() == gc.len() && !gc.is_empty() => cc
            .iter()
            .zip(gc.iter())
            .take(gc.len().saturating_sub(1))
            .all(|(a, b)| a.start == b.start && a.end == b.end && a.md5 == b.md5),
        (None, None) => true,
        _ => false,
    }
}

/// 判断两个等长 `.pak` 文件是否属于“稀疏多块可硬链接补丁”候选（如 28.77 GB `pakchunk70-UHD` 仅 3/288 块不同）
/// 返回 Some((diff_chunk_count, estimated_download_bytes))
fn sparse_patch_candidate_info(cn_item: &ResourceItem, gp_item: &ResourceItem) -> Option<(usize, u64)> {
    if cn_item.size != gp_item.size || !gp_item.dest.to_lowercase().ends_with(".pak") {
        return None;
    }
    let (Some(cc), Some(gc)) = (&cn_item.chunk_infos, &gp_item.chunk_infos) else {
        return None;
    };
    if cc.len() != gc.len() || gc.len() < 3 {
        return None;
    }
    let mut diff_chunks = Vec::new();
    for (i, (a, b)) in cc.iter().zip(gc.iter()).enumerate() {
        if a.start != b.start || a.end != b.end || a.md5 != b.md5 {
            diff_chunks.push((i, b.end.saturating_sub(b.start) + 1));
        }
    }
    // 仅针对 2~6 个差异块且整体绝大多数分块一致的等长超大 pak
    if diff_chunks.len() < 2 || diff_chunks.len() > 6 {
        return None;
    }
    let last_idx = gc.len() - 1;
    let mut est_dl = 0u64;
    for (i, sz) in &diff_chunks {
        if *i == last_idx {
            est_dl += 256 * 1024; // 末块优先仅拉 256KB 尾部
        } else {
            est_dl += *sz;
        }
    }
    Some((diff_chunks.len(), est_dl))
}

/// 计算非等长文件中可从本地国服复用的 100 MiB 分块字节数
fn calc_chunk_reuse(cn_item: &ResourceItem, gp_item: &ResourceItem) -> (u64, u64) {
    let (Some(cc), Some(gc)) = (&cn_item.chunk_infos, &gp_item.chunk_infos) else {
        return (0, gp_item.size);
    };
    let cn_map: HashMap<(u64, u64), &str> = cc
        .iter()
        .map(|c| ((c.start, c.end), c.md5.as_str()))
        .collect();
    let mut local_bytes = 0u64;
    let mut dl_bytes = 0u64;
    for g in gc {
        let csize = g.end.saturating_sub(g.start) + 1;
        if cn_map
            .get(&(g.start, g.end))
            .is_some_and(|&m| m == g.md5.as_str())
        {
            local_bytes += csize;
        } else {
            dl_bytes += csize;
        }
    }
    (local_bytes, dl_bytes)
}

/// 分析以国服为基准的同步计划（WeGame 计划 + Google Play 国际服计划）
pub async fn analyze_sync_plan(cfg: &AppConfig) -> Result<SyncPlanReport, String> {
    let resolved = resolve_all_paths(cfg);
    let cn_dir = resolved
        .cn_game_dir
        .ok_or_else(|| "请先选择有效的国服游戏目录".to_string())?;
    let cn_local = inspect_local_cn(&cn_dir)?;
    let tier = cn_local.active_tier.clone();

    let client = build_http_client(&cfg.custom_proxy)?;
    let cn_urls: Vec<String> = CN_INDEX_URLS.iter().map(|s| s.to_string()).collect();
    let cn_manifest = fetch_channel_manifest(&client, "10003", "official", &cn_urls, &tier)
        .await
        .ok();

    // 1. 构建 WeGame 同步计划
    let wegame_plan = if let Some(ref wg_dir) = resolved.wegame_game_dir {
        let shareable = collect_cn_shareable_files(&cn_dir, cn_manifest.as_ref());
        let mut total_bytes = 0u64;
        let mut already_linked_files = 0usize;
        let mut already_linked_bytes = 0u64;
        let mut can_dedup_files = 0usize;
        let mut can_dedup_bytes = 0u64;
        let mut missing_link_files = 0usize;
        let mut missing_link_bytes = 0u64;

        for (rel, sz) in &shareable {
            total_bytes += *sz;
            let rel_win = rel.replace('/', "\\");
            let src = cn_dir.join(&rel_win);
            let dst = wg_dir.join(&rel_win);
            if dst.is_file() {
                if is_same_hardlink(&src, &dst) {
                    already_linked_files += 1;
                    already_linked_bytes += *sz;
                } else if fs::metadata(&dst).map(|m| m.len()).unwrap_or(0) == *sz {
                    can_dedup_files += 1;
                    can_dedup_bytes += *sz;
                } else {
                    missing_link_files += 1;
                    missing_link_bytes += *sz;
                }
            } else {
                missing_link_files += 1;
                missing_link_bytes += *sz;
            }
        }

        let wg_dl_exists = wg_dir
            .parent()
            .and_then(|p| p.parent())
            .map(|apps| apps.join("downloading").join("2002137").is_dir())
            .unwrap_or(false);

        Some(WeGameSyncPlan {
            cn_version: cn_manifest
                .as_ref()
                .map(|m| m.version.clone())
                .unwrap_or_else(|| cn_local.version.clone()),
            active_tier: tier.clone(),
            total_shared_files: shareable.len(),
            total_shared_bytes: total_bytes,
            already_linked_files,
            already_linked_bytes,
            can_dedup_files,
            can_dedup_bytes,
            missing_link_files,
            missing_link_bytes,
            wegame_downloading_exists: wg_dl_exists,
        })
    } else {
        None
    };

    // 2. 构建 Google Play 国际服同步计划
    let gp_plan = if let Some(ref gp_dir) = resolved.gp_game_dir {
        let cn_m = cn_manifest
            .as_ref()
            .ok_or_else(|| "拉取国服线上 3.8+ 清单失败，无法比对国际服差异（请检查网络连接）".to_string())?;
        let (gp_app_id, gp_code, gp_urls) =
            resolve_gp_index_spec(resolved.gp_launcher_dir.as_deref());
        let gp_m = fetch_channel_manifest(&client, &gp_app_id, &gp_code, &gp_urls, &tier).await?;

        let cn_map: HashMap<&str, &ResourceItem> =
            cn_m.items.iter().map(|i| (i.dest.as_str(), i)).collect();

        let shared_mode = cfg.sync_mode == "shared_tail_swap";

        // 读取本机已缓存的双向差分补丁清单，避免已同步完毕的硬链接 .pak 在二次扫描时重复计入探测流量
        let existing_patch_manifest = load_patch_manifest()
            .filter(|m| m.version == gp_m.version && m.tier.eq_ignore_ascii_case(&tier));
        let existing_patch_map: HashMap<&str, &TailPatchEntry> = existing_patch_manifest
            .as_ref()
            .map(|m| m.entries.iter().map(|e| (e.rel_path.as_str(), e)).collect())
            .unwrap_or_default();

        let mut total_gp_bytes = 0u64;
        let mut already_ready_files = 0usize;
        let mut already_ready_bytes = 0u64;
        let mut exact_hardlink_files = 0usize;
        let mut exact_hardlink_bytes = 0u64;
        let mut tail_patch_files = 0usize;
        let mut tail_patch_bytes = 0u64;
        let mut tail_probe_est_bytes = 0u64;
        let mut chunk_reuse_files = 0usize;
        let mut chunk_reuse_local_bytes = 0u64;
        let mut chunk_reuse_download_bytes = 0u64;
        let mut full_download_files = 0usize;
        let mut full_download_bytes = 0u64;

        for g in &gp_m.items {
            total_gp_bytes += g.size;
            let rel_win = g.dest.replace('/', "\\");
            let gp_file = gp_dir.join(&rel_win);
            let cn_file = cn_dir.join(&rel_win);
            let cn_exists_same_size = fs::metadata(&cn_file)
                .map(|m| m.is_file() && m.len() == g.size)
                .unwrap_or(false);

            if let Some(&c) = cn_map.get(g.dest.as_str()) {
                if c.md5 == g.md5 && cn_exists_same_size {
                    if is_same_hardlink(&cn_file, &gp_file) {
                        already_ready_files += 1;
                        already_ready_bytes += g.size;
                    } else {
                        exact_hardlink_files += 1;
                        exact_hardlink_bytes += g.size;
                    }
                    continue;
                }

                let gp_independent_ready = gp_file.is_file()
                    && fs::metadata(&gp_file).map(|m| m.len()).unwrap_or(0) == g.size
                    && !is_same_hardlink(&cn_file, &gp_file);

                let already_patched = shared_mode
                    && existing_patch_map.get(g.dest.as_str()).is_some_and(|e| {
                        e.file_size == g.size
                            && e.cn_md5.eq_ignore_ascii_case(&c.md5)
                            && e.gp_md5.eq_ignore_ascii_case(&g.md5)
                    })
                    && is_same_hardlink(&cn_file, &gp_file);

                if is_tail_patch_candidate(c, g) && cn_exists_same_size {
                    if already_patched {
                        tail_patch_files += 1;
                        tail_patch_bytes += g.size;
                        already_ready_files += 1;
                        already_ready_bytes += g.size;
                    } else if gp_independent_ready {
                        already_ready_files += 1;
                        already_ready_bytes += g.size;
                    } else {
                        tail_patch_files += 1;
                        tail_patch_bytes += g.size;
                        tail_probe_est_bytes += 64 * 1024;
                    }
                    continue;
                }

                if let Some((_cnt, est_dl)) = sparse_patch_candidate_info(c, g) {
                    if cn_exists_same_size {
                        if already_patched {
                            tail_patch_files += 1;
                            tail_patch_bytes += g.size;
                            already_ready_files += 1;
                            already_ready_bytes += g.size;
                        } else if gp_independent_ready {
                            already_ready_files += 1;
                            already_ready_bytes += g.size;
                        } else {
                            tail_patch_files += 1;
                            tail_patch_bytes += g.size;
                            tail_probe_est_bytes += est_dl;
                        }
                        continue;
                    }
                }

                // 若目标已有等长非共享文件，稍后在执行时按 MD5 跳过，计划先检查是否存在
                if gp_independent_ready {
                    already_ready_files += 1;
                    already_ready_bytes += g.size;
                    continue;
                }

                let (reuse_b, dl_b) = calc_chunk_reuse(c, g);
                if reuse_b > 0 && cn_file.is_file() {
                    chunk_reuse_files += 1;
                    chunk_reuse_local_bytes += reuse_b;
                    chunk_reuse_download_bytes += dl_b;
                    continue;
                }
            } else if gp_file.is_file()
                && fs::metadata(&gp_file).map(|m| m.len()).unwrap_or(0) == g.size
            {
                already_ready_files += 1;
                already_ready_bytes += g.size;
                continue;
            }

            full_download_files += 1;
            full_download_bytes += g.size;
        }

        let estimated_download_bytes =
            full_download_bytes + chunk_reuse_download_bytes + tail_probe_est_bytes;
        let saved_download_bytes = total_gp_bytes.saturating_sub(estimated_download_bytes);
        let saved_disk_bytes = if shared_mode {
            exact_hardlink_bytes + tail_patch_bytes
        } else {
            exact_hardlink_bytes
        };

        Some(GpSyncPlan {
            cn_version: cn_m.version.clone(),
            gp_version: gp_m.version.clone(),
            gp_app_id,
            active_tier: tier,
            version_mismatch: cn_m.version != gp_m.version,
            sync_mode: cfg.sync_mode.clone(),
            total_gp_files: gp_m.items.len(),
            total_gp_bytes,
            already_ready_files,
            already_ready_bytes,
            exact_hardlink_files,
            exact_hardlink_bytes,
            tail_patch_files,
            tail_patch_bytes,
            chunk_reuse_files,
            chunk_reuse_local_bytes,
            chunk_reuse_download_bytes,
            full_download_files,
            full_download_bytes,
            estimated_download_bytes,
            saved_download_bytes,
            saved_disk_bytes,
        })
    } else {
        None
    };

    Ok(SyncPlanReport {
        wegame: wegame_plan,
        gp: gp_plan,
    })
}

/// 执行「国服 → WeGame」纯资源硬链接同步 & 去重（0 网络流量，不触碰 WeGame SDK/ACE/rail_files）
pub async fn execute_wegame_sync<F>(
    cfg: &AppConfig,
    cancel: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<SyncExecutionResult, String>
where
    F: FnMut(ProgressEvent),
{
    let started = Instant::now();
    let resolved = resolve_all_paths(cfg);
    let cn_dir = resolved
        .cn_game_dir
        .ok_or_else(|| "国服路径无效".to_string())?;
    let wg_dir = resolved
        .wegame_game_dir
        .ok_or_else(|| "WeGame 路径无效".to_string())?;

    // 防呆：如果当前处于国际服态，先报错提示或要求先切回国服态
    let ds = detect_real_disk_state(Some(&cn_dir), resolved.gp_game_dir.as_deref());
    if ds.state == "global" {
        return Err("当前磁盘正处于【国际服态】，请先一键切回【国服 / WeGame 态】再同步 WeGame".to_string());
    }

    if !crate::win_fs::same_volume(&cn_dir, &wg_dir)? {
        return Err("国服与 WeGame 不在同一分区，无法创建 NTFS 硬链接".to_string());
    }

    let cn_local = inspect_local_cn(&cn_dir)?;
    let client = build_http_client(&cfg.custom_proxy)?;
    let cn_urls: Vec<String> = CN_INDEX_URLS.iter().map(|s| s.to_string()).collect();
    let cn_manifest =
        fetch_channel_manifest(&client, "10003", "official", &cn_urls, &cn_local.active_tier)
            .await
            .ok();

    let shareable = collect_cn_shareable_files(&cn_dir, cn_manifest.as_ref());
    let total_files = shareable.len();
    let total_bytes: u64 = shareable.iter().map(|(_, s)| *s).sum();

    fs::create_dir_all(&wg_dir).map_err(|e| format!("创建 WeGame 目标目录失败: {e}"))?;

    // 如果 WeGame 目录尚无主程序可执行文件，独立拷贝（非硬链接，不污染国服）3 个引导/主程序 exe 供 WeGame「手动添加本地游戏」识别
    for boot_rel in [
        "Wuthering Waves.exe",
        "ClearThirdParty.exe",
        "Client\\Binaries\\Win64\\Client-Win64-Shipping.exe",
    ] {
        let src_exe = cn_dir.join(boot_rel);
        let dst_exe = wg_dir.join(boot_rel);
        if src_exe.is_file() && !dst_exe.is_file() {
            if let Some(p) = dst_exe.parent() {
                let _ = fs::create_dir_all(p);
            }
            let _ = fs::copy(&src_exe, &dst_exe);
        }
    }

    let mut linked_files = 0usize;
    let mut done_bytes = 0u64;
    let mut saved_disk_bytes = 0u64;
    let mut last_emit = Instant::now();

    for (idx, (rel, sz)) in shareable.iter().enumerate() {
        if cancel.load(Ordering::Relaxed) {
            return Err("已取消 WeGame 同步任务".to_string());
        }
        let rel_win = rel.replace('/', "\\");
        let src = cn_dir.join(&rel_win);
        let dst = wg_dir.join(&rel_win);

        let created = create_hardlink_replace(&src, &dst)?;
        if created {
            linked_files += 1;
        }
        saved_disk_bytes += *sz;
        done_bytes += *sz;

        if last_emit.elapsed().as_millis() >= 120 || idx + 1 == total_files {
            last_emit = Instant::now();
            on_progress(ProgressEvent {
                task: "wegame_sync".to_string(),
                stage: "正在硬链接共享资源到 WeGame 目录".to_string(),
                current_file: rel.clone(),
                completed_files: idx + 1,
                total_files,
                done_bytes,
                total_bytes,
                downloaded_bytes: 0,
                speed_bps: 0,
                percent: if total_bytes > 0 {
                    (done_bytes as f64 / total_bytes as f64) * 100.0
                } else {
                    100.0
                },
            });
        }
    }

    let elapsed = started.elapsed().as_secs_f64();
    Ok(SyncExecutionResult {
        success: true,
        summary: format!(
            "WeGame 同步完成：共覆盖 {total_files} 个资源文件（本次新建/去重 {linked_files} 个硬链接），共享约 {:.2} GB（零重复占盘，未触碰 WeGame SDK / 活动组件）。请到 WeGame 中点击「校验/修复」或定位目录补齐少量平台文件即可畅玩。",
            saved_disk_bytes as f64 / 1073741824.0
        ),
        linked_files,
        patched_files: 0,
        downloaded_files: 0,
        downloaded_bytes: 0,
        saved_disk_bytes,
        saved_download_bytes: saved_disk_bytes,
        elapsed_secs: elapsed,
    })
}

async fn download_full_file(
    client: &reqwest::Client,
    urls: &[String],
    dst: &Path,
    expected_size: u64,
    expected_md5: &str,
    concurrency: usize,
    cancel: Arc<AtomicBool>,
    dl_counter: Arc<AtomicU64>,
) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }

    // 目标若已存在且完整匹配 MD5，跳过
    if dst.is_file() && fs::metadata(dst).map(|m| m.len()).unwrap_or(0) == expected_size {
        if md5_file_full(dst).map(|h| h == expected_md5).unwrap_or(false) {
            return Ok(());
        }
    }

    let part_path = dst.with_file_name(format!(
        "{}.wwpart",
        dst.file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "dl".to_string())
    ));

    // 大文件（>= 12 MiB）：采用多连接并发 4 MiB Range 流水线写入，提速 5x~15x 且支持断点续传
    if expected_size >= 12 * 1024 * 1024 && concurrency > 1 {
        let existing = fs::metadata(&part_path).map(|m| m.len()).unwrap_or(0);
        let mut cursor = if existing > 0 && existing < expected_size {
            existing
        } else {
            0
        };
        let mut file = if cursor > 0 {
            let mut f = fs::OpenOptions::new()
                .write(true)
                .open(&part_path)
                .map_err(|e| format!("打开续传临时文件失败: {e}"))?;
            f.seek(SeekFrom::Start(cursor))
                .map_err(|e| format!("定位续传失败: {e}"))?;
            f
        } else {
            File::create(&part_path).map_err(|e| format!("创建临时下载文件失败: {e}"))?
        };

        const WINDOW: u64 = 32 * 1024 * 1024;
        while cursor < expected_size {
            if cancel.load(Ordering::Relaxed) {
                return Err("用户已取消同步".to_string());
            }
            let win_end = (cursor + WINDOW - 1).min(expected_size - 1);
            let data = download_range_parallel(
                client,
                urls,
                cursor,
                win_end,
                concurrency,
                cancel.clone(),
                dl_counter.clone(),
            )
            .await?;
            file.write_all(&data)
                .map_err(|e| format!("写入大文件临时块失败: {e}"))?;
            cursor = win_end + 1;
        }
        file.flush().map_err(|e| format!("刷盘失败: {e}"))?;
        drop(file);

        let actual_md5 = md5_file_full(&part_path)?;
        if actual_md5 == expected_md5 {
            if dst.exists() {
                let _ = fs::remove_file(dst);
            }
            fs::rename(&part_path, dst).map_err(|e| format!("落盘文件失败: {e}"))?;
            return Ok(());
        }
        let _ = fs::remove_file(&part_path);
        return Err(format!(
            "大文件 MD5 校验不通过 ({}: 期望 {expected_md5}, 实际 {actual_md5})",
            dst.display()
        ));
    }

    let mut last_err = String::from("下载无可用 CDN");
    for (u_idx, url) in urls.iter().enumerate() {
        let retries = if u_idx == 0 { 2 } else { 1 };
        for _attempt in 0..retries {
            if cancel.load(Ordering::Relaxed) {
                return Err("用户已取消同步".to_string());
            }

            let existing_len = fs::metadata(&part_path).map(|m| m.len()).unwrap_or(0);
            let resume_from = if existing_len > 0 && existing_len < expected_size {
                existing_len
            } else {
                0
            };

            let mut req = client.get(url);
            if resume_from > 0 {
                req = req.header(reqwest::header::RANGE, format!("bytes={resume_from}-"));
            }

            match req.send().await {
                Ok(resp) if resp.status().is_success() => {
                    let is_partial = resp.status() == reqwest::StatusCode::PARTIAL_CONTENT;
                    let mut file = if resume_from > 0 && is_partial {
                        let mut f = fs::OpenOptions::new()
                            .write(true)
                            .open(&part_path)
                            .map_err(|e| format!("打开续传临时文件失败: {e}"))?;
                        f.seek(SeekFrom::Start(resume_from))
                            .map_err(|e| format!("定位续传失败: {e}"))?;
                        f
                    } else {
                        File::create(&part_path)
                            .map_err(|e| format!("创建临时下载文件失败: {e}"))?
                    };

                    let mut stream = resp.bytes_stream();
                    let mut stream_ok = true;
                    while let Some(chunk_res) = stream.next().await {
                        if cancel.load(Ordering::Relaxed) {
                            return Err("用户已取消同步".to_string());
                        }
                        match chunk_res {
                            Ok(bytes) => {
                                if let Err(e) = file.write_all(&bytes) {
                                    last_err = format!("写入磁盘失败: {e}");
                                    stream_ok = false;
                                    break;
                                }
                                dl_counter.fetch_add(bytes.len() as u64, Ordering::Relaxed);
                            }
                            Err(e) => {
                                last_err = format!("网络流中断: {e}");
                                stream_ok = false;
                                break;
                            }
                        }
                    }
                    let _ = file.flush();
                    drop(file);

                    if stream_ok {
                        let actual_size = fs::metadata(&part_path).map(|m| m.len()).unwrap_or(0);
                        if actual_size == expected_size {
                            let actual_md5 = md5_file_full(&part_path)?;
                            if actual_md5 == expected_md5 {
                                if dst.exists() {
                                    let _ = fs::remove_file(dst);
                                }
                                fs::rename(&part_path, dst)
                                    .map_err(|e| format!("落盘文件失败: {e}"))?;
                                return Ok(());
                            } else {
                                last_err = format!(
                                    "MD5 校验不通过 (期望 {expected_md5}, 实际 {actual_md5})"
                                );
                                let _ = fs::remove_file(&part_path);
                            }
                        } else {
                            last_err = format!(
                                "文件大小不符 (期望 {expected_size}, 实际 {actual_size})"
                            );
                        }
                    }
                }
                Ok(resp) => last_err = format!("HTTP {}", resp.status()),
                Err(e) => last_err = format!("连接失败: {e}"),
            }

            tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        }
    }
    Err(format!("下载失败 ({}): {last_err}", dst.display()))
}

/// 分块复用构造文件：从本地国服拷贝相同 100 MiB 分块，差异块用多连接并发 Range 高速下载并验证全文件 MD5
async fn build_chunk_reused_file(
    client: &reqwest::Client,
    cn_file: &Path,
    cn_item: &ResourceItem,
    gp_file: &Path,
    gp_item: &ResourceItem,
    gp_urls: &[String],
    concurrency: usize,
    cancel: Arc<AtomicBool>,
    dl_counter: Arc<AtomicU64>,
) -> Result<(), String> {
    if let Some(parent) = gp_file.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }

    if gp_file.is_file()
        && !is_same_hardlink(cn_file, gp_file)
        && fs::metadata(gp_file).map(|m| m.len()).unwrap_or(0) == gp_item.size
        && md5_file_full(gp_file).map(|h| h == gp_item.md5).unwrap_or(false)
    {
        return Ok(());
    }

    let (Some(cc), Some(gc)) = (&cn_item.chunk_infos, &gp_item.chunk_infos) else {
        return download_full_file(
            client,
            gp_urls,
            gp_file,
            gp_item.size,
            &gp_item.md5,
            concurrency,
            cancel,
            dl_counter,
        )
        .await;
    };

    let cn_map: HashMap<(u64, u64), &str> = cc
        .iter()
        .map(|c| ((c.start, c.end), c.md5.as_str()))
        .collect();

    let tmp_path = gp_file.with_file_name(format!(
        "{}.wwchunk.tmp",
        gp_file
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "chunk".to_string())
    ));

    let mut out = File::create(&tmp_path).map_err(|e| format!("创建分块合成文件失败: {e}"))?;
    let mut cn_f = File::open(cn_file).map_err(|e| format!("打开国服源文件失败: {e}"))?;
    let mut full_hasher = Md5::new();

    for g in gc {
        if cancel.load(Ordering::Relaxed) {
            drop(out);
            let _ = fs::remove_file(&tmp_path);
            return Err("用户已取消同步".to_string());
        }
        let len = (g.end - g.start + 1) as usize;
        let can_reuse = cn_map
            .get(&(g.start, g.end))
            .is_some_and(|&m| m == g.md5.as_str());

        let chunk_bytes = if can_reuse {
            let mut local_buf = vec![0u8; len];
            cn_f.seek(SeekFrom::Start(g.start))
                .map_err(|e| format!("定位国服分块失败: {e}"))?;
            let read_ok = cn_f.read_exact(&mut local_buf).is_ok();
            let mut ch = Md5::new();
            ch.update(&local_buf);
            let local_md5 = format!("{:x}", ch.finalize());
            if read_ok && local_md5 == g.md5 {
                local_buf
            } else {
                download_range_parallel(
                    client,
                    gp_urls,
                    g.start,
                    g.end,
                    concurrency,
                    cancel.clone(),
                    dl_counter.clone(),
                )
                .await?
            }
        } else {
            download_range_parallel(
                client,
                gp_urls,
                g.start,
                g.end,
                concurrency,
                cancel.clone(),
                dl_counter.clone(),
            )
            .await?
        };

        out.write_all(&chunk_bytes)
            .map_err(|e| format!("写入分块失败: {e}"))?;
        full_hasher.update(&chunk_bytes);
    }

    out.flush().map_err(|e| format!("刷盘失败: {e}"))?;
    drop(out);

    let got_md5 = format!("{:x}", full_hasher.finalize());
    if got_md5 != gp_item.md5 {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!(
            "分块合成后 MD5 不符 ({}: 期望 {}, 实际 {})",
            gp_item.dest, gp_item.md5, got_md5
        ));
    }

    if gp_file.exists() {
        let _ = fs::remove_file(gp_file);
    }
    fs::rename(&tmp_path, gp_file).map_err(|e| format!("落盘分块文件失败: {e}"))?;
    Ok(())
}

/// 执行「国服 → Google Play 国际服」增量同步：
/// 1. 自动保证先处于国服态（避免用脏尾部做差分）；
/// 2. 精确相同文件直接硬链接；
/// 3. 等长 `.pak` 并发 HTTP Range 探测尾部几 KB → 存入补丁库 + 硬链接共享（极致省盘模式）或本地拷贝贴尾（独立模式）；
/// 4. 非等长但含相同 100 MiB 分块的文件走分块复用；
/// 5. 剩余真实差异文件并发断点续传并 MD5 校验；
/// 6. 写入标准 3.8+ 库洛启动器元数据，让 Google Play 启动器直接识别。
pub async fn execute_gp_sync<F>(
    cfg: &AppConfig,
    cancel: Arc<AtomicBool>,
    on_progress: F,
) -> Result<SyncExecutionResult, String>
where
    F: Fn(ProgressEvent) + Send + Sync + 'static,
{
    let started = Instant::now();
    let on_progress = Arc::new(on_progress);
    let resolved = resolve_all_paths(cfg);
    let cn_dir = resolved
        .cn_game_dir
        .ok_or_else(|| "国服路径无效".to_string())?;
    let gp_dir = resolved
        .gp_game_dir
        .ok_or_else(|| "Google Play 国际服路径无效".to_string())?;

    let shared_mode = cfg.sync_mode == "shared_tail_swap";
    if shared_mode && !crate::win_fs::same_volume(&cn_dir, &gp_dir)? {
        return Err("极致省盘模式要求国服与 Google Play 位于同一 NTFS 分区".to_string());
    }

    // 防呆：若当前磁盘处于国际服态，先切回国服态以保证国服基准字节纯净
    let ds = detect_real_disk_state(Some(&cn_dir), Some(&gp_dir));
    if ds.state == "global" {
        crate::tail_patch::switch_disk_state(&cn_dir, &gp_dir, "cn", |_, _, _| {})?;
    }

    let cn_local = inspect_local_cn(&cn_dir)?;
    let tier = cn_local.active_tier.clone();

    let client = build_http_client(&cfg.custom_proxy)?;
    let cn_urls: Vec<String> = CN_INDEX_URLS.iter().map(|s| s.to_string()).collect();
    let cn_m = fetch_channel_manifest(&client, "10003", "official", &cn_urls, &tier).await?;

    let (gp_app_id, gp_code, gp_urls) =
        resolve_gp_index_spec(resolved.gp_launcher_dir.as_deref());
    let mut gp_m = fetch_channel_manifest(&client, &gp_app_id, &gp_code, &gp_urls, &tier).await?;

    if cn_m.version != gp_m.version {
        return Err(format!(
            "当前国服版本（{}）与 Google Play 国际服版本（{}）尚未对齐，请等待两边大版本同步后再执行跨服复用",
            cn_m.version, gp_m.version
        ));
    }

    // 关键提速：并发实测所有海外 CDN 节点真实吞吐，自动踢掉超时黑洞节点（如国内超时的 qcloud）！
    on_progress(ProgressEvent {
        task: "gp_sync".to_string(),
        stage: "正在并发测速海外 CDN 节点，自动筛选最快线路...".to_string(),
        current_file: String::new(),
        completed_files: 0,
        total_files: gp_m.items.len(),
        done_bytes: 0,
        total_bytes: 0,
        downloaded_bytes: 0,
        speed_bps: 0,
        percent: 1.0,
    });
    let cdn_report = rank_cdns_by_speed(&client, &mut gp_m).await;
    on_progress(ProgressEvent {
        task: "gp_sync".to_string(),
        stage: cdn_report.clone(),
        current_file: String::new(),
        completed_files: 0,
        total_files: gp_m.items.len(),
        done_bytes: 0,
        total_bytes: 0,
        downloaded_bytes: 0,
        speed_bps: 0,
        percent: 2.0,
    });

    fs::create_dir_all(&gp_dir).map_err(|e| format!("创建 Google Play 游戏目录失败: {e}"))?;

    let cn_map: HashMap<String, ResourceItem> = cn_m
        .items
        .iter()
        .map(|i| (i.dest.clone(), i.clone()))
        .collect();

    let total_files = gp_m.items.len();
    let total_bytes: u64 = gp_m.items.iter().map(|i| i.size).sum();

    let mut exact_items: Vec<ResourceItem> = Vec::new();
    let mut tail_items: Vec<(ResourceItem, ResourceItem)> = Vec::new();
    let mut sparse_items: Vec<(ResourceItem, ResourceItem)> = Vec::new();
    let mut chunk_items: Vec<(ResourceItem, ResourceItem)> = Vec::new();
    let mut full_items: Vec<ResourceItem> = Vec::new();

    for g in &gp_m.items {
        let rel_win = g.dest.replace('/', "\\");
        let cn_f = cn_dir.join(&rel_win);
        let cn_ok = fs::metadata(&cn_f)
            .map(|m| m.is_file() && m.len() == g.size)
            .unwrap_or(false);

        if let Some(c) = cn_map.get(&g.dest) {
            if c.md5 == g.md5 && cn_ok {
                exact_items.push(g.clone());
                continue;
            }
            if is_tail_patch_candidate(c, g) && cn_ok {
                tail_items.push((c.clone(), g.clone()));
                continue;
            }
            if sparse_patch_candidate_info(c, g).is_some() && cn_ok {
                sparse_items.push((c.clone(), g.clone()));
                continue;
            }
            let (reuse_b, _) = calc_chunk_reuse(c, g);
            if reuse_b > 0 && cn_f.is_file() {
                chunk_items.push((c.clone(), g.clone()));
                continue;
            }
        }
        full_items.push(g.clone());
    }

    let dl_counter = Arc::new(AtomicU64::new(0));
    let done_bytes_atomic = Arc::new(AtomicU64::new(0));
    let completed_files_atomic = Arc::new(AtomicUsize::new(0));
    let stage_shared = Arc::new(Mutex::new("准备同步任务...".to_string()));
    let file_shared = Arc::new(Mutex::new(String::new()));
    let ticker_stop = Arc::new(AtomicBool::new(false));

    // 启动 250ms 实时进度推送器，确保下载 6GB 大文件时速度和进度条也能流畅刷新
    let ticker_handle = {
        let stop = ticker_stop.clone();
        let dl_c = dl_counter.clone();
        let done_b = done_bytes_atomic.clone();
        let comp_f = completed_files_atomic.clone();
        let st_s = stage_shared.clone();
        let fl_s = file_shared.clone();
        let cb = on_progress.clone();
        tokio::spawn(async move {
            let mut prev_dl = 0u64;
            let mut prev_ts = Instant::now();
            let mut smooth_speed = 0.0f64;
            while !stop.load(Ordering::Relaxed) {
                tokio::time::sleep(std::time::Duration::from_millis(250)).await;
                let now_dl = dl_c.load(Ordering::Relaxed);
                let dt = prev_ts.elapsed().as_secs_f64().max(0.05);
                let inst_speed = (now_dl.saturating_sub(prev_dl)) as f64 / dt;
                smooth_speed = if smooth_speed == 0.0 {
                    inst_speed
                } else {
                    smooth_speed * 0.65 + inst_speed * 0.35
                };
                prev_dl = now_dl;
                prev_ts = Instant::now();

                let db = done_b.load(Ordering::Relaxed);
                let cf = comp_f.load(Ordering::Relaxed);
                let stage = st_s.lock().map(|g| g.clone()).unwrap_or_default();
                let current_file = fl_s.lock().map(|g| g.clone()).unwrap_or_default();

                cb(ProgressEvent {
                    task: "gp_sync".to_string(),
                    stage,
                    current_file,
                    completed_files: cf,
                    total_files,
                    done_bytes: db,
                    total_bytes,
                    downloaded_bytes: now_dl,
                    speed_bps: smooth_speed as u64,
                    percent: if total_bytes > 0 {
                        ((db as f64 / total_bytes as f64) * 100.0).min(99.9)
                    } else {
                        100.0
                    },
                });
            }
        })
    };

    let mut linked_files = 0usize;
    let mut patched_files = 0usize;
    let mut downloaded_files = 0usize;
    let mut saved_disk_bytes = 0u64;

    let set_status = |stage: &str, file: &str| {
        if let Ok(mut g) = stage_shared.lock() {
            *g = stage.to_string();
        }
        if let Ok(mut g) = file_shared.lock() {
            *g = file.to_string();
        }
    };

    // 用闭包包装主体，确保无论成功、失败还是取消都能干净停止 ticker
    let run_res: Result<(), String> = async {
        // 阶段 1：完全一致的文件直接硬链接
        for item in &exact_items {
            if cancel.load(Ordering::Relaxed) {
                return Err("用户已取消同步".to_string());
            }
            set_status("阶段 1/4：硬链接完全一致文件", &item.dest);
            let rel_win = item.dest.replace('/', "\\");
            let src = cn_dir.join(&rel_win);
            let dst = gp_dir.join(&rel_win);
            if shared_mode {
                create_hardlink_replace(&src, &dst)?;
                saved_disk_bytes += item.size;
            } else if !dst.is_file() || fs::metadata(&dst).map(|m| m.len()).unwrap_or(0) != item.size {
                if let Some(p) = dst.parent() {
                    fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
                fs::copy(&src, &dst).map_err(|e| format!("复制文件失败: {e}"))?;
            }
            linked_files += 1;
            completed_files_atomic.fetch_add(1, Ordering::Relaxed);
            done_bytes_atomic.fetch_add(item.size, Ordering::Relaxed);
        }

        // 阶段 2：等长 `.pak` 并发 HTTP Range 尾部探测 + 稀疏多块差分探测
        let mut patch_records: Vec<(String, u64, String, String, Vec<RawPatchRange>)> = Vec::new();
        let probe_concurrency = cfg.download_concurrency.clamp(2, 8);
        let mut idx = 0usize;

        while idx < tail_items.len() {
            if cancel.load(Ordering::Relaxed) {
                return Err("用户已取消同步".to_string());
            }
            let end = (idx + probe_concurrency).min(tail_items.len());
            let batch = &tail_items[idx..end];
            set_status(
                "阶段 2/4：尾部 Range 差分复用大型 pak（省 99.9% 流量）",
                &batch[0].1.dest,
            );

            let mut handles = Vec::with_capacity(batch.len());
            for (c_item, g_item) in batch {
                let cli = client.clone();
                let cn_f = cn_dir.join(g_item.dest.replace('/', "\\"));
                let c_cl = c_item.clone();
                let g_cl = g_item.clone();
                let urls = build_item_urls(&gp_m, g_item);
                handles.push(tokio::spawn(async move {
                    let res = probe_pak_tail(&cli, &cn_f, &c_cl, &g_cl, &urls).await;
                    (c_cl, g_cl, res)
                }));
            }

            for h in handles {
                let (c_item, g_item, res) = h.await.map_err(|e| format!("探测任务异常: {e}"))?;
                let rel_win = g_item.dest.replace('/', "\\");
                let cn_f = cn_dir.join(&rel_win);
                let gp_f = gp_dir.join(&rel_win);

                match res {
                    Ok(Some(hit)) => {
                        dl_counter.fetch_add(hit.downloaded_bytes, Ordering::Relaxed);
                        if shared_mode {
                            create_hardlink_replace(&cn_f, &gp_f)?;
                            saved_disk_bytes += g_item.size;
                            patch_records.push((
                                g_item.dest.clone(),
                                g_item.size,
                                c_item.md5.clone(),
                                g_item.md5.clone(),
                                hit.ranges,
                            ));
                        } else {
                            let need_build = !gp_f.is_file()
                                || is_same_hardlink(&cn_f, &gp_f)
                                || fs::metadata(&gp_f).map(|m| m.len()).unwrap_or(0) != g_item.size;
                            if need_build {
                                if let Some(p) = gp_f.parent() {
                                    fs::create_dir_all(p).map_err(|e| e.to_string())?;
                                }
                                let tmp = gp_f.with_file_name(format!(
                                    "{}.wwcopy.tmp",
                                    gp_f.file_name().unwrap().to_string_lossy()
                                ));
                                fs::copy(&cn_f, &tmp)
                                    .map_err(|e| format!("本地复制 pak 失败: {e}"))?;
                                {
                                    let mut f = fs::OpenOptions::new()
                                        .read(true)
                                        .write(true)
                                        .open(&tmp)
                                        .map_err(|e| format!("打开复刻 pak 失败: {e}"))?;
                                    for r in &hit.ranges {
                                        f.seek(SeekFrom::Start(r.offset))
                                            .map_err(|e| e.to_string())?;
                                        f.write_all(&r.gp_bytes).map_err(|e| e.to_string())?;
                                    }
                                    f.flush().map_err(|e| e.to_string())?;
                                }
                                if gp_f.exists() {
                                    let _ = fs::remove_file(&gp_f);
                                }
                                fs::rename(&tmp, &gp_f).map_err(|e| e.to_string())?;
                            }
                        }
                        patched_files += 1;
                        completed_files_atomic.fetch_add(1, Ordering::Relaxed);
                        done_bytes_atomic.fetch_add(g_item.size, Ordering::Relaxed);
                    }
                    _ => {
                        full_items.push(g_item);
                    }
                }
            }
            idx = end;
        }

        // 阶段 2B：等长超大 pak 稀疏多块差分（多连接并发下载差异分块，硬链接省下 ~42 GB！）
        let dl_conc = cfg.download_concurrency.clamp(4, 24);
        for (c_item, g_item) in &sparse_items {
            if cancel.load(Ordering::Relaxed) {
                return Err("用户已取消同步".to_string());
            }
            set_status(
                "阶段 2/4：超大 pak 稀疏分块多连接并发差分（硬链接省下数十 GB）",
                &g_item.dest,
            );
            let rel_win = g_item.dest.replace('/', "\\");
            let cn_f = cn_dir.join(&rel_win);
            let gp_f = gp_dir.join(&rel_win);
            let urls = build_item_urls(&gp_m, g_item);

            match probe_sparse_chunk_patch(
                &client,
                &cn_f,
                c_item,
                g_item,
                &urls,
                dl_conc,
                cancel.clone(),
                dl_counter.clone(),
            )
            .await?
            {
                Some(hit) => {
                    if shared_mode {
                        create_hardlink_replace(&cn_f, &gp_f)?;
                        saved_disk_bytes += g_item.size;
                        patch_records.push((
                            g_item.dest.clone(),
                            g_item.size,
                            c_item.md5.clone(),
                            g_item.md5.clone(),
                            hit.ranges,
                        ));
                    } else {
                        let need_build = !gp_f.is_file()
                            || is_same_hardlink(&cn_f, &gp_f)
                            || fs::metadata(&gp_f).map(|m| m.len()).unwrap_or(0) != g_item.size;
                        if need_build {
                            if let Some(p) = gp_f.parent() {
                                fs::create_dir_all(p).map_err(|e| e.to_string())?;
                            }
                            let tmp = gp_f.with_file_name(format!(
                                "{}.wwcopy.tmp",
                                gp_f.file_name().unwrap().to_string_lossy()
                            ));
                            fs::copy(&cn_f, &tmp)
                                .map_err(|e| format!("本地复制 pak 失败: {e}"))?;
                            {
                                let mut f = fs::OpenOptions::new()
                                    .read(true)
                                    .write(true)
                                    .open(&tmp)
                                    .map_err(|e| e.to_string())?;
                                for r in &hit.ranges {
                                    f.seek(SeekFrom::Start(r.offset))
                                        .map_err(|e| e.to_string())?;
                                    f.write_all(&r.gp_bytes).map_err(|e| e.to_string())?;
                                }
                                f.flush().map_err(|e| e.to_string())?;
                            }
                            if gp_f.exists() {
                                let _ = fs::remove_file(&gp_f);
                            }
                            fs::rename(&tmp, &gp_f).map_err(|e| e.to_string())?;
                        }
                    }
                    patched_files += 1;
                    completed_files_atomic.fetch_add(1, Ordering::Relaxed);
                    done_bytes_atomic.fetch_add(g_item.size, Ordering::Relaxed);
                }
                None => {
                    // 差异字节超过 128 MiB 预算，平滑回退到分块复用独立文件
                    chunk_items.push((c_item.clone(), g_item.clone()));
                }
            }
        }

        if shared_mode && !patch_records.is_empty() {
            save_patch_store(&gp_m.version, &tier, patch_records)?;
        }

        // 阶段 3：非等长文件的 100 MiB 分块复用（差异块采用多连接并发 Range 下载）
        for (c_item, g_item) in &chunk_items {
            if cancel.load(Ordering::Relaxed) {
                return Err("用户已取消同步".to_string());
            }
            set_status(
                "阶段 3/4：分块复用（本地拷贝相同 100MB 块 + 多连接并发下载差异块）",
                &g_item.dest,
            );
            let rel_win = g_item.dest.replace('/', "\\");
            let cn_f = cn_dir.join(&rel_win);
            let gp_f = gp_dir.join(&rel_win);
            let urls = build_item_urls(&gp_m, g_item);

            build_chunk_reused_file(
                &client,
                &cn_f,
                c_item,
                &gp_f,
                g_item,
                &urls,
                dl_conc,
                cancel.clone(),
                dl_counter.clone(),
            )
            .await?;

            downloaded_files += 1;
            completed_files_atomic.fetch_add(1, Ordering::Relaxed);
            done_bytes_atomic.fetch_add(g_item.size, Ordering::Relaxed);
        }

        // 阶段 4：剩余真实差异文件并发断点续传（小文件多文件并发，大文件单文件多连接分段）
        full_items.sort_by_key(|i| i.size);
        let dl_workers = cfg.download_concurrency.clamp(4, 16);
        let mut f_idx = 0usize;
        while f_idx < full_items.len() {
            if cancel.load(Ordering::Relaxed) {
                return Err("用户已取消同步".to_string());
            }
            let item0 = &full_items[f_idx];
            // 大文件独占全并发连接池分段下载；小文件按 batch 并发下载
            let batch_len = if item0.size >= 12 * 1024 * 1024 {
                1
            } else {
                dl_workers
            };
            let end = (f_idx + batch_len).min(full_items.len());
            let batch = &full_items[f_idx..end];
            set_status(
                "阶段 4/4：多连接高速下载国际服差异文件（SDK / 主程序 / 差异包）",
                &batch[0].dest,
            );

            let mut handles = Vec::with_capacity(batch.len());
            for item in batch {
                let cli = client.clone();
                let urls = build_item_urls(&gp_m, item);
                let dst = gp_dir.join(item.dest.replace('/', "\\"));
                let sz = item.size;
                let md5 = item.md5.clone();
                let dest_name = item.dest.clone();
                let c_flag = cancel.clone();
                let cnt = dl_counter.clone();
                let per_file_conc = if sz >= 12 * 1024 * 1024 { dl_conc } else { 1 };
                handles.push(tokio::spawn(async move {
                    let r =
                        download_full_file(&cli, &urls, &dst, sz, &md5, per_file_conc, c_flag, cnt)
                            .await;
                    (dest_name, sz, r)
                }));
            }

            for h in handles {
                let (dest_name, sz, res) = h.await.map_err(|e| format!("下载线程异常: {e}"))?;
                res?;
                downloaded_files += 1;
                completed_files_atomic.fetch_add(1, Ordering::Relaxed);
                done_bytes_atomic.fetch_add(sz, Ordering::Relaxed);
                set_status("阶段 4/4：下载国际服真实差异文件", &dest_name);
            }
            f_idx = end;
        }

        set_status("写入 3.8+ 库洛启动器识别元数据...", "LocalGameResources.json");
        write_kuro_launcher_metadata(&gp_dir, &gp_m)?;
        Ok(())
    }
    .await;

    ticker_stop.store(true, Ordering::Relaxed);
    let _ = ticker_handle.await;
    run_res?;

    let downloaded_bytes = dl_counter.load(Ordering::Relaxed);
    on_progress(ProgressEvent {
        task: "gp_sync".to_string(),
        stage: "Google Play 国际服同步完成".to_string(),
        current_file: String::new(),
        completed_files: total_files,
        total_files,
        done_bytes: total_bytes,
        total_bytes,
        downloaded_bytes,
        speed_bps: 0,
        percent: 100.0,
    });
    let saved_download_bytes = total_bytes.saturating_sub(downloaded_bytes);
    let elapsed = started.elapsed().as_secs_f64();

    let mode_hint = if shared_mode {
        "当前磁盘保持在【国服/WeGame 态】，要玩国际服时点「切到国际服态（1~2秒）」即可在 Google Play 启动器直接开玩！"
    } else {
        "免切独立模式已就绪，现在可直接打开 Google Play 启动器开玩！"
    };

    Ok(SyncExecutionResult {
        success: true,
        summary: format!(
            "Google Play 国际服（{} / {}）同步完成！实际仅下载 {:.2} GB（省流量 {:.2} GB，省硬盘 {:.2} GB），复用 {} 个尾部差分大 pak + {} 个直链文件。{}",
            gp_m.version,
            tier.to_uppercase(),
            downloaded_bytes as f64 / 1073741824.0,
            saved_download_bytes as f64 / 1073741824.0,
            saved_disk_bytes as f64 / 1073741824.0,
            patched_files,
            linked_files,
            mode_hint
        ),
        linked_files,
        patched_files,
        downloaded_files,
        downloaded_bytes,
        saved_disk_bytes,
        saved_download_bytes,
        elapsed_secs: elapsed,
    })
}

/// 统计某目录下硬链接去重现状（辅助展示真实硬盘节省）
#[allow(dead_code)]
pub fn count_hardlink_savings(base_dir: &Path, target_dir: &Path, rel_paths: &[String]) -> (usize, u64) {
    let mut count = 0usize;
    let mut bytes = 0u64;
    for rel in rel_paths {
        let w = rel.replace('/', "\\");
        let a = base_dir.join(&w);
        let b = target_dir.join(&w);
        if let (Some(ia), Some(ib)) = (get_file_identity(&a), get_file_identity(&b)) {
            if ia.volume_serial == ib.volume_serial && ia.file_index == ib.file_index {
                count += 1;
                bytes += ia.file_size;
            }
        }
    }
    (count, bytes)
}

pub fn now_str() -> String {
    Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}

// 保留 PathBuf import
#[allow(dead_code)]
fn _keep(_: PathBuf) {}
