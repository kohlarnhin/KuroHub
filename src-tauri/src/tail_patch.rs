use chrono::Local;
use futures_util::StreamExt;
use md5::{Digest, Md5};
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use tokio::sync::Semaphore;

use crate::config::{tail_patch_dir, wal_path};
use crate::manifest::ResourceItem;
use crate::win_fs::is_same_hardlink;

const PAK_MAGIC: [u8; 4] = [0xE1, 0x12, 0x6F, 0x5A]; // 0x5A6F12E1 LE
const FOOTER_SIZE: u64 = 204;
const MIN_TAIL_WINDOW: u64 = 64 * 1024;
const MAX_TAIL_WINDOW: u64 = 32 * 1024 * 1024;
/// 单个大型等长 pak 稀疏区间补丁的最大总字节预算（128 MiB，可轻松覆盖 28.77 GB pakchunk70-UHD 的 3 个差异块）
pub const MAX_SPARSE_PATCH_BYTES: u64 = 128 * 1024 * 1024;
const MERGE_GAP_BYTES: usize = 8 * 1024;
const MAX_RANGES_PER_FILE: usize = 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PatchRangeEntry {
    pub offset: u64,
    pub len: u64,
    pub cn_blob_offset: u64,
    pub gp_blob_offset: u64,
    pub cn_md5: String,
    pub gp_md5: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TailPatchEntry {
    pub rel_path: String,
    pub file_size: u64,
    pub cn_md5: String,
    pub gp_md5: String,
    pub ranges: Vec<PatchRangeEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TailPatchManifest {
    pub schema: u32,
    pub version: String,
    pub tier: String,
    pub created_at: String,
    pub entries: Vec<TailPatchEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WalSwitchRecord {
    pub target_state: String, // "cn" | "global"
    pub started_at: String,
    pub total_files: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiskStateReport {
    /// "cn" | "global" | "mixed" | "outdated" | "uninitialized"
    pub state: String,
    pub wal_pending_target: Option<String>,
    pub checked_count: usize,
    pub cn_matches: usize,
    pub gp_matches: usize,
    pub unknown_matches: usize,
    pub broken_gp_links: usize,
    pub patch_version: Option<String>,
    pub patch_tier: Option<String>,
    pub total_patches: usize,
    pub shared_bytes: u64,
}

#[derive(Debug, Clone)]
pub struct RawPatchRange {
    pub offset: u64,
    pub cn_bytes: Vec<u8>,
    pub gp_bytes: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct ProbePatchHit {
    pub ranges: Vec<RawPatchRange>,
    pub downloaded_bytes: u64,
}

pub fn md5_hex(data: &[u8]) -> String {
    let mut h = Md5::new();
    h.update(data);
    format!("{:x}", h.finalize())
}

pub fn md5_file_range(path: &Path, start: u64, len: u64) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| format!("打开文件失败 ({}): {e}", path.display()))?;
    f.seek(SeekFrom::Start(start))
        .map_err(|e| format!("定位文件失败 ({}): {e}", path.display()))?;
    let mut h = Md5::new();
    let mut left = len;
    let mut buf = vec![0u8; 4 * 1024 * 1024];
    while left > 0 {
        let to_read = (left as usize).min(buf.len());
        let n = f
            .read(&mut buf[..to_read])
            .map_err(|e| format!("读取文件失败 ({}): {e}", path.display()))?;
        if n == 0 {
            return Err(format!("文件提前结束: {}", path.display()));
        }
        h.update(&buf[..n]);
        left -= n as u64;
    }
    Ok(format!("{:x}", h.finalize()))
}

pub fn md5_file_full(path: &Path) -> Result<String, String> {
    let meta = fs::metadata(path).map_err(|e| format!("读取文件属性失败: {e}"))?;
    md5_file_range(path, 0, meta.len())
}

fn md5_prefix_plus_tail(
    path: &Path,
    range_start: u64,
    prefix_end: u64,
    tail: &[u8],
) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| format!("打开文件失败: {e}"))?;
    f.seek(SeekFrom::Start(range_start))
        .map_err(|e| format!("定位失败: {e}"))?;
    let mut h = Md5::new();
    let mut left = prefix_end.saturating_sub(range_start);
    let mut buf = vec![0u8; 4 * 1024 * 1024];
    while left > 0 {
        let to_read = (left as usize).min(buf.len());
        let n = f
            .read(&mut buf[..to_read])
            .map_err(|e| format!("读取前缀失败: {e}"))?;
        if n == 0 {
            return Err("本地文件长度不足".to_string());
        }
        h.update(&buf[..n]);
        left -= n as u64;
    }
    h.update(tail);
    Ok(format!("{:x}", h.finalize()))
}

fn parse_pak_footer(footer: &[u8]) -> Option<(u64, u64)> {
    if footer.len() < 32 {
        return None;
    }
    for i in (0..=footer.len() - 32).rev() {
        if footer[i..i + 4] == PAK_MAGIC {
            let idx_off = i64::from_le_bytes(footer[i + 8..i + 16].try_into().ok()?);
            let idx_sz = i64::from_le_bytes(footer[i + 16..i + 24].try_into().ok()?);
            if idx_off >= 0 && idx_sz >= 0 {
                return Some((idx_off as u64, idx_sz as u64));
            }
        }
    }
    None
}

async fn fetch_range_with_fallback(
    client: &reqwest::Client,
    urls: &[String],
    start: u64,
    end: u64,
    cancel: Option<&AtomicBool>,
    dl_counter: Option<&AtomicU64>,
) -> Result<Vec<u8>, String> {
    let expected_len = (end - start + 1) as usize;
    let range_header = format!("bytes={start}-{end}");
    let mut last_err = String::from("Range 请求无可用节点");

    for (u_idx, url) in urls.iter().enumerate() {
        let retries = if u_idx == 0 { 2 } else { 1 };
        for _attempt in 0..retries {
            if cancel.is_some_and(|c| c.load(Ordering::Relaxed)) {
                return Err("用户已取消同步".to_string());
            }
            match client
                .get(url)
                .header(reqwest::header::RANGE, &range_header)
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => {
                    let mut buf = Vec::with_capacity(expected_len);
                    let mut stream = resp.bytes_stream();
                    let mut ok = true;
                    while let Some(chunk_res) = stream.next().await {
                        if cancel.is_some_and(|c| c.load(Ordering::Relaxed)) {
                            return Err("用户已取消同步".to_string());
                        }
                        match chunk_res {
                            Ok(bytes) => {
                                if let Some(cnt) = dl_counter {
                                    cnt.fetch_add(bytes.len() as u64, Ordering::Relaxed);
                                }
                                buf.extend_from_slice(&bytes);
                            }
                            Err(e) => {
                                last_err = format!("读取 Range 流失败: {e}");
                                ok = false;
                                break;
                            }
                        }
                    }
                    if ok && buf.len() == expected_len {
                        return Ok(buf);
                    }
                    if ok {
                        last_err = format!(
                            "Range 长度不符 (期望 {expected_len}, 实际 {})",
                            buf.len()
                        );
                    }
                }
                Ok(resp) => last_err = format!("Range HTTP {}", resp.status()),
                Err(e) => last_err = format!("Range 请求异常: {e}"),
            }
            tokio::time::sleep(std::time::Duration::from_millis(200)).await;
        }
    }
    Err(last_err)
}

/// 高速多连接并发 Range 下载（将大区间切分为 4 MiB 并发子片，实时流式回报 dl_counter，海外 CDN 提速 5x~15x）
pub async fn download_range_parallel(
    client: &reqwest::Client,
    urls: &[String],
    start: u64,
    end: u64,
    concurrency: usize,
    cancel: Arc<AtomicBool>,
    dl_counter: Arc<AtomicU64>,
) -> Result<Vec<u8>, String> {
    let total_len = (end - start + 1) as usize;
    const SLICE_SIZE: u64 = 4 * 1024 * 1024;
    let workers = concurrency.clamp(1, 24);

    if (total_len as u64) <= SLICE_SIZE || workers <= 1 {
        return fetch_range_with_fallback(
            client,
            urls,
            start,
            end,
            Some(cancel.as_ref()),
            Some(dl_counter.as_ref()),
        )
        .await;
    }

    let mut slices: Vec<(usize, u64, u64)> = Vec::new();
    let mut cur = start;
    let mut idx = 0usize;
    while cur <= end {
        let s_end = (cur + SLICE_SIZE - 1).min(end);
        slices.push((idx, cur, s_end));
        cur = s_end + 1;
        idx += 1;
    }

    let sem = Arc::new(Semaphore::new(workers));
    let urls_arc = Arc::new(urls.to_vec());
    let mut handles = Vec::with_capacity(slices.len());

    for (s_idx, s_start, s_end) in slices {
        let cli = client.clone();
        let u = urls_arc.clone();
        let c = cancel.clone();
        let cnt = dl_counter.clone();
        let permit_sem = sem.clone();
        handles.push(tokio::spawn(async move {
            let _permit = permit_sem
                .acquire_owned()
                .await
                .map_err(|_| "信号量关闭".to_string())?;
            if c.load(Ordering::Relaxed) {
                return Err("用户已取消同步".to_string());
            }
            let data = fetch_range_with_fallback(
                &cli,
                &u,
                s_start,
                s_end,
                Some(c.as_ref()),
                Some(cnt.as_ref()),
            )
            .await?;
            Ok::<(usize, Vec<u8>), String>((s_idx, data))
        }));
    }

    let mut parts: Vec<Option<Vec<u8>>> = vec![None; handles.len()];
    for h in handles {
        let (s_idx, data) = h.await.map_err(|e| format!("并发分片任务异常: {e}"))??;
        parts[s_idx] = Some(data);
    }

    let mut out = Vec::with_capacity(total_len);
    for p in parts {
        out.extend_from_slice(&p.ok_or_else(|| "并发分片缺失".to_string())?);
    }
    Ok(out)
}

/// 在一对等长缓冲区中找出所有差异区间，自动合并间隔 < MERGE_GAP_BYTES 的邻近区间以减少随机 IO
fn extract_diff_ranges(
    base_offset: u64,
    cn_buf: &[u8],
    gp_buf: &[u8],
    out: &mut Vec<RawPatchRange>,
    total_changed: &mut u64,
) -> bool {
    let len = cn_buf.len().min(gp_buf.len());
    let mut i = 0usize;
    let mut cur_start: Option<usize> = None;
    let mut cur_end: usize = 0;

    while i < len {
        // 以 4KB 粗扫描跳过完全相同的整块，极速
        let block_end = (i + 4096).min(len);
        if cn_buf[i..block_end] == gp_buf[i..block_end] {
            if let Some(st) = cur_start {
                if i.saturating_sub(cur_end) >= MERGE_GAP_BYTES {
                    let r_len = (cur_end - st) as u64;
                    *total_changed += r_len;
                    if *total_changed > MAX_SPARSE_PATCH_BYTES || out.len() >= MAX_RANGES_PER_FILE {
                        return false;
                    }
                    out.push(RawPatchRange {
                        offset: base_offset + st as u64,
                        cn_bytes: cn_buf[st..cur_end].to_vec(),
                        gp_bytes: gp_buf[st..cur_end].to_vec(),
                    });
                    cur_start = None;
                }
            }
            i = block_end;
            continue;
        }

        // 块内精确定位首尾差异字节
        let first_d = cn_buf[i..block_end]
            .iter()
            .zip(gp_buf[i..block_end].iter())
            .position(|(a, b)| a != b)
            .unwrap();
        let last_d = cn_buf[i..block_end]
            .iter()
            .zip(gp_buf[i..block_end].iter())
            .rposition(|(a, b)| a != b)
            .unwrap();

        let d_start = i + first_d;
        let d_end = i + last_d + 1;

        match cur_start {
            Some(_st) if d_start.saturating_sub(cur_end) <= MERGE_GAP_BYTES => {
                cur_end = d_end;
            }
            Some(st) => {
                let r_len = (cur_end - st) as u64;
                *total_changed += r_len;
                if *total_changed > MAX_SPARSE_PATCH_BYTES || out.len() >= MAX_RANGES_PER_FILE {
                    return false;
                }
                out.push(RawPatchRange {
                    offset: base_offset + st as u64,
                    cn_bytes: cn_buf[st..cur_end].to_vec(),
                    gp_bytes: gp_buf[st..cur_end].to_vec(),
                });
                cur_start = Some(d_start);
                cur_end = d_end;
            }
            None => {
                cur_start = Some(d_start);
                cur_end = d_end;
            }
        }
        i = block_end;
    }

    if let Some(st) = cur_start {
        let r_len = (cur_end - st) as u64;
        *total_changed += r_len;
        if *total_changed > MAX_SPARSE_PATCH_BYTES || out.len() >= MAX_RANGES_PER_FILE {
            return false;
        }
        out.push(RawPatchRange {
            offset: base_offset + st as u64,
            cn_bytes: cn_buf[st..cur_end].to_vec(),
            gp_bytes: gp_buf[st..cur_end].to_vec(),
        });
    }

    true
}

/// 方式 A：快速尾部 Range 探测（针对仅末尾 Pak Index 不同的等长 `.pak`，每文件仅拉 ~64 KB！）
pub async fn probe_pak_tail(
    client: &reqwest::Client,
    cn_file: &Path,
    cn_item: &ResourceItem,
    gp_item: &ResourceItem,
    gp_urls: &[String],
) -> Result<Option<ProbePatchHit>, String> {
    let size = gp_item.size;
    if size < FOOTER_SIZE || cn_item.size != size {
        return Ok(None);
    }
    let meta = fs::metadata(cn_file).map_err(|e| format!("读取本地国服文件失败: {e}"))?;
    if meta.len() != size {
        return Ok(None);
    }

    let last_chunk_verify: Option<(u64, String, String)> =
        match (&cn_item.chunk_infos, &gp_item.chunk_infos) {
            (Some(cc), Some(gc)) if cc.len() == gc.len() && !gc.is_empty() => {
                let prefix_all_same = cc
                    .iter()
                    .zip(gc.iter())
                    .take(gc.len() - 1)
                    .all(|(a, b)| a.start == b.start && a.end == b.end && a.md5 == b.md5);
                if prefix_all_same {
                    let cl = cc.last().unwrap();
                    let gl = gc.last().unwrap();
                    if cl.start == gl.start && cl.end == gl.end {
                        Some((gl.start, cl.md5.clone(), gl.md5.clone()))
                    } else {
                        None
                    }
                } else {
                    None
                }
            }
            _ => None,
        };

    if let Some((lc_start, ref cn_lc_md5, _)) = last_chunk_verify {
        let local_lc_md5 = md5_file_range(cn_file, lc_start, size - lc_start)?;
        if local_lc_md5 != *cn_lc_md5 {
            return Ok(None);
        }
    }

    let mut downloaded_bytes: u64 = 0;
    let footer =
        fetch_range_with_fallback(client, gp_urls, size - FOOTER_SIZE, size - 1, None, None)
            .await?;
    downloaded_bytes += footer.len() as u64;

    let initial_window = if let Some((idx_off, _idx_sz)) = parse_pak_footer(&footer) {
        if idx_off < size {
            (size - idx_off + MIN_TAIL_WINDOW)
                .max(MIN_TAIL_WINDOW)
                .min(MAX_TAIL_WINDOW)
                .min(size)
        } else {
            MIN_TAIL_WINDOW.min(size)
        }
    } else {
        MIN_TAIL_WINDOW.min(size)
    };

    let mut start = size.saturating_sub(initial_window);
    let mut tail = fetch_range_with_fallback(client, gp_urls, start, size - 1, None, None).await?;
    downloaded_bytes += tail.len() as u64;

    loop {
        let matched = if let Some((lc_start, _, ref gp_lc_md5)) = last_chunk_verify {
            if start >= lc_start {
                md5_prefix_plus_tail(cn_file, lc_start, start, &tail)? == *gp_lc_md5
            } else {
                md5_prefix_plus_tail(cn_file, 0, start, &tail)? == gp_item.md5
            }
        } else {
            md5_prefix_plus_tail(cn_file, 0, start, &tail)? == gp_item.md5
        };

        if matched {
            let mut local_tail = vec![0u8; tail.len()];
            {
                let mut f = File::open(cn_file).map_err(|e| format!("打开本地文件失败: {e}"))?;
                f.seek(SeekFrom::Start(start))
                    .map_err(|e| format!("定位本地尾部失败: {e}"))?;
                f.read_exact(&mut local_tail)
                    .map_err(|e| format!("读取本地尾部失败: {e}"))?;
            }

            let mut ranges = Vec::new();
            let mut changed = 0u64;
            if extract_diff_ranges(start, &local_tail, &tail, &mut ranges, &mut changed)
                && !ranges.is_empty()
            {
                return Ok(Some(ProbePatchHit {
                    ranges,
                    downloaded_bytes,
                }));
            }
            return Ok(None);
        }

        let current_len = size - start;
        if start == 0 || current_len >= MAX_TAIL_WINDOW {
            return Ok(None);
        }
        let next_window = (current_len * 2).min(MAX_TAIL_WINDOW).min(size);
        let new_start = size.saturating_sub(next_window);
        if new_start >= start {
            return Ok(None);
        }
        let extra =
            fetch_range_with_fallback(client, gp_urls, new_start, start - 1, None, None).await?;
        downloaded_bytes += extra.len() as u64;
        let mut combined = extra;
        combined.extend_from_slice(&tail);
        tail = combined;
        start = new_start;
    }
}

/// 方式 B：稀疏多块差分探测（针对如 28.77 GB `pakchunk70-UHD` 这类仅有少数几个 100MB 块不同的等长超大 pak！）
/// 使用多连接并发 Range 下载差异分块，实时流式刷新速度，并在内存中与本地国服比对提取紧凑差异区间。
pub async fn probe_sparse_chunk_patch(
    client: &reqwest::Client,
    cn_file: &Path,
    cn_item: &ResourceItem,
    gp_item: &ResourceItem,
    gp_urls: &[String],
    concurrency: usize,
    cancel: Arc<AtomicBool>,
    dl_counter: Arc<AtomicU64>,
) -> Result<Option<ProbePatchHit>, String> {
    let size = gp_item.size;
    if cn_item.size != size {
        return Ok(None);
    }
    let (Some(cc), Some(gc)) = (&cn_item.chunk_infos, &gp_item.chunk_infos) else {
        return Ok(None);
    };
    if cc.len() != gc.len() || gc.is_empty() {
        return Ok(None);
    }

    let diff_indices: Vec<usize> = cc
        .iter()
        .zip(gc.iter())
        .enumerate()
        .filter_map(|(idx, (a, b))| {
            if a.start == b.start && a.end == b.end {
                if a.md5 != b.md5 {
                    Some(idx)
                } else {
                    None
                }
            } else {
                Some(idx)
            }
        })
        .collect();

    if diff_indices.is_empty() {
        return Ok(None);
    }

    let mut ranges: Vec<RawPatchRange> = Vec::new();
    let mut total_changed = 0u64;
    let mut downloaded_bytes = 0u64;
    let last_idx = gc.len() - 1;

    for &ci in &diff_indices {
        if cancel.load(Ordering::Relaxed) {
            return Err("用户已取消同步".to_string());
        }
        let g_chunk = &gc[ci];
        let c_chunk = &cc[ci];
        let clen = (g_chunk.end - g_chunk.start + 1) as usize;

        let mut cn_buf = vec![0u8; clen];
        {
            let mut f = File::open(cn_file).map_err(|e| format!("打开国服文件失败: {e}"))?;
            f.seek(SeekFrom::Start(g_chunk.start))
                .map_err(|e| format!("定位分块失败: {e}"))?;
            f.read_exact(&mut cn_buf)
                .map_err(|e| format!("读取国服分块失败: {e}"))?;
        }
        if md5_hex(&cn_buf) != c_chunk.md5 {
            return Ok(None);
        }

        // 若是最后一个分块，先尝试只拉尾部 256KB 的快捷探测
        if ci == last_idx && clen > 256 * 1024 {
            let tail_start = g_chunk.end + 1 - 256 * 1024;
            if let Ok(tail_bytes) = fetch_range_with_fallback(
                client,
                gp_urls,
                tail_start,
                g_chunk.end,
                Some(cancel.as_ref()),
                Some(dl_counter.as_ref()),
            )
            .await
            {
                downloaded_bytes += tail_bytes.len() as u64;
                let prefix_len = clen - tail_bytes.len();
                let mut h = Md5::new();
                h.update(&cn_buf[..prefix_len]);
                h.update(&tail_bytes);
                if format!("{:x}", h.finalize()) == g_chunk.md5 {
                    if !extract_diff_ranges(
                        tail_start,
                        &cn_buf[prefix_len..],
                        &tail_bytes,
                        &mut ranges,
                        &mut total_changed,
                    ) {
                        return Ok(None);
                    }
                    continue;
                }
            }
        }

        // 多连接并发流式下载该 100 MiB 差异分块（彻底消除卡死与速度显示 --！）
        let gp_buf = download_range_parallel(
            client,
            gp_urls,
            g_chunk.start,
            g_chunk.end,
            concurrency,
            cancel.clone(),
            dl_counter.clone(),
        )
        .await?;
        downloaded_bytes += gp_buf.len() as u64;

        if md5_hex(&gp_buf) != g_chunk.md5 {
            return Err(format!("分块 {} 校验失败（{}）", ci, gp_item.dest));
        }

        if !extract_diff_ranges(
            g_chunk.start,
            &cn_buf,
            &gp_buf,
            &mut ranges,
            &mut total_changed,
        ) {
            return Ok(None);
        }
    }

    if ranges.is_empty() {
        return Ok(None);
    }

    Ok(Some(ProbePatchHit {
        ranges,
        downloaded_bytes,
    }))
}

pub fn load_patch_manifest() -> Option<TailPatchManifest> {
    let p = tail_patch_dir().join("manifest.json");
    let text = fs::read_to_string(&p).ok()?;
    let m: TailPatchManifest = serde_json::from_str(&text).ok()?;
    if m.schema != 2 {
        return None;
    }
    Some(m)
}

pub fn save_patch_store(
    version: &str,
    tier: &str,
    records: Vec<(String, u64, String, String, Vec<RawPatchRange>)>,
) -> Result<TailPatchManifest, String> {
    let dir = tail_patch_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("创建补丁目录失败: {e}"))?;

    let blob_tmp = dir.join("patches.bin.tmp");
    let blob_final = dir.join("patches.bin");
    let mut blob = File::create(&blob_tmp).map_err(|e| format!("创建补丁包失败: {e}"))?;

    let mut entries = Vec::with_capacity(records.len());
    let mut cursor: u64 = 0;

    for (rel_path, file_size, cn_md5, gp_md5, raw_ranges) in records {
        let mut range_entries = Vec::with_capacity(raw_ranges.len());
        for rr in raw_ranges {
            let patch_len = rr.cn_bytes.len() as u64;
            let cn_blob_offset = cursor;
            blob.write_all(&rr.cn_bytes)
                .map_err(|e| format!("写入国服补丁段失败: {e}"))?;
            cursor += patch_len;

            let gp_blob_offset = cursor;
            blob.write_all(&rr.gp_bytes)
                .map_err(|e| format!("写入国际服补丁段失败: {e}"))?;
            cursor += patch_len;

            range_entries.push(PatchRangeEntry {
                offset: rr.offset,
                len: patch_len,
                cn_blob_offset,
                gp_blob_offset,
                cn_md5: md5_hex(&rr.cn_bytes),
                gp_md5: md5_hex(&rr.gp_bytes),
            });
        }

        entries.push(TailPatchEntry {
            rel_path,
            file_size,
            cn_md5,
            gp_md5,
            ranges: range_entries,
        });
    }
    blob.flush().map_err(|e| format!("刷盘补丁包失败: {e}"))?;
    drop(blob);

    if blob_final.exists() {
        let _ = fs::remove_file(&blob_final);
    }
    fs::rename(&blob_tmp, &blob_final).map_err(|e| format!("保存补丁包失败: {e}"))?;

    let manifest = TailPatchManifest {
        schema: 2,
        version: version.to_string(),
        tier: tier.to_string(),
        created_at: Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
        entries,
    };

    let manifest_tmp = dir.join("manifest.json.tmp");
    let manifest_final = dir.join("manifest.json");
    let json = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    fs::write(&manifest_tmp, json).map_err(|e| format!("写入补丁清单失败: {e}"))?;
    if manifest_final.exists() {
        let _ = fs::remove_file(&manifest_final);
    }
    fs::rename(&manifest_tmp, &manifest_final).map_err(|e| format!("保存补丁清单失败: {e}"))?;

    Ok(manifest)
}

/// 毫秒级探测真实磁盘状态（抽检共享 pak 的末段补丁字节与补丁库比对）
pub fn detect_real_disk_state(
    cn_game_dir: Option<&Path>,
    gp_game_dir: Option<&Path>,
) -> DiskStateReport {
    let wal_pending_target = fs::read_to_string(wal_path())
        .ok()
        .and_then(|s| serde_json::from_str::<WalSwitchRecord>(&s).ok())
        .map(|w| w.target_state);

    let Some(manifest) = load_patch_manifest() else {
        return DiskStateReport {
            state: "uninitialized".to_string(),
            wal_pending_target,
            checked_count: 0,
            cn_matches: 0,
            gp_matches: 0,
            unknown_matches: 0,
            broken_gp_links: 0,
            patch_version: None,
            patch_tier: None,
            total_patches: 0,
            shared_bytes: 0,
        };
    };

    let shared_bytes: u64 = manifest.entries.iter().map(|e| e.file_size).sum();
    let total_patches = manifest.entries.len();

    let Some(cn_dir) = cn_game_dir else {
        return DiskStateReport {
            state: "uninitialized".to_string(),
            wal_pending_target,
            checked_count: 0,
            cn_matches: 0,
            gp_matches: 0,
            unknown_matches: 0,
            broken_gp_links: 0,
            patch_version: Some(manifest.version),
            patch_tier: Some(manifest.tier),
            total_patches,
            shared_bytes,
        };
    };

    let mut checked = 0usize;
    let mut cn_matches = 0usize;
    let mut gp_matches = 0usize;
    let mut unknown_matches = 0usize;
    let mut broken_gp_links = 0usize;

    let sample_step = (manifest.entries.len() / 12).max(1);
    for entry in manifest.entries.iter().step_by(sample_step).take(12) {
        let Some(sample_r) = entry.ranges.last() else {
            continue;
        };
        let rel = entry.rel_path.replace('/', "\\");
        let cn_p = cn_dir.join(&rel);
        checked += 1;

        if let Some(gp_dir) = gp_game_dir {
            let gp_p = gp_dir.join(&rel);
            if !is_same_hardlink(&cn_p, &gp_p) {
                broken_gp_links += 1;
            }
        }

        match md5_file_range(&cn_p, sample_r.offset, sample_r.len) {
            Ok(h) if h == sample_r.cn_md5 => cn_matches += 1,
            Ok(h) if h == sample_r.gp_md5 => gp_matches += 1,
            _ => unknown_matches += 1,
        }
    }

    let state = if checked == 0 {
        "uninitialized"
    } else if unknown_matches > 0 {
        "outdated"
    } else if cn_matches == checked {
        "cn"
    } else if gp_matches == checked {
        "global"
    } else {
        "mixed"
    }
    .to_string();

    DiskStateReport {
        state,
        wal_pending_target,
        checked_count: checked,
        cn_matches,
        gp_matches,
        unknown_matches,
        broken_gp_links,
        patch_version: Some(manifest.version),
        patch_tier: Some(manifest.tier),
        total_patches,
        shared_bytes,
    }
}

/// 1~2 秒 WAL 保护原地多区间补丁切态（target = "cn" | "global"）
pub fn switch_disk_state<F>(
    cn_game_dir: &Path,
    gp_game_dir: &Path,
    target: &str,
    mut on_progress: F,
) -> Result<(usize, usize), String>
where
    F: FnMut(usize, usize, &str),
{
    if target != "cn" && target != "global" {
        return Err(format!("不支持的目标状态: {target}"));
    }

    let manifest = load_patch_manifest()
        .ok_or_else(|| "尚未建立补丁库，请先执行一次「同步 Google Play 国际服」".to_string())?;
    let blob_path = tail_patch_dir().join("patches.bin");
    let mut blob = File::open(&blob_path)
        .map_err(|e| format!("打开补丁包失败 ({}): {e}", blob_path.display()))?;

    let to_global = target == "global";
    let total = manifest.entries.len();

    // 第 1 阶段：全量只读预校验，防止国服已外部更新导致损坏
    for entry in &manifest.entries {
        let rel = entry.rel_path.replace('/', "\\");
        let cn_p = cn_game_dir.join(&rel);
        let meta = fs::metadata(&cn_p).map_err(|_| {
            format!(
                "找不到共享文件 {}，请先切回国服或重新以国服为基准同步",
                entry.rel_path
            )
        })?;
        if meta.len() != entry.file_size {
            return Err(format!(
                "检测到 {} 大小已变化（国服可能已更新到新版本），已安全中止切态！请先点「以国服为基准重新同步」",
                entry.rel_path
            ));
        }
        for r in &entry.ranges {
            let cur_md5 = md5_file_range(&cn_p, r.offset, r.len)?;
            if cur_md5 != r.cn_md5 && cur_md5 != r.gp_md5 {
                return Err(format!(
                    "检测到 {} 区间字节与补丁库不符（国服可能已热更），已安全中止切态！请重新同步",
                    entry.rel_path
                ));
            }
        }
    }

    // 第 2 阶段：写入 WAL 事务日志（断电保护）
    let wal = WalSwitchRecord {
        target_state: target.to_string(),
        started_at: Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
        total_files: total,
    };
    fs::write(
        wal_path(),
        serde_json::to_string_pretty(&wal).unwrap_or_default(),
    )
    .map_err(|e| format!("写入 WAL 日志失败: {e}"))?;

    // 第 3 阶段：原地覆写差异区间
    let mut patched_count = 0usize;
    let mut skipped_count = 0usize;

    for (idx, entry) in manifest.entries.iter().enumerate() {
        let rel = entry.rel_path.replace('/', "\\");
        let cn_p = cn_game_dir.join(&rel);
        let gp_p = gp_game_dir.join(&rel);

        on_progress(idx + 1, total, &entry.rel_path);

        if !is_same_hardlink(&cn_p, &gp_p) {
            let _ = crate::win_fs::create_hardlink_replace(&cn_p, &gp_p);
        }

        let mut file_handle: Option<File> = None;
        let mut modified_this_file = false;

        for r in &entry.ranges {
            let want_md5 = if to_global { &r.gp_md5 } else { &r.cn_md5 };
            let cur_md5 = md5_file_range(&cn_p, r.offset, r.len)?;
            if cur_md5 == *want_md5 {
                continue;
            }

            let blob_off = if to_global {
                r.gp_blob_offset
            } else {
                r.cn_blob_offset
            };
            let mut target_bytes = vec![0u8; r.len as usize];
            blob.seek(SeekFrom::Start(blob_off))
                .map_err(|e| format!("读取补丁包定位失败: {e}"))?;
            blob.read_exact(&mut target_bytes)
                .map_err(|e| format!("读取补丁字节失败: {e}"))?;

            if md5_hex(&target_bytes) != *want_md5 {
                return Err(format!("补丁包自身校验损坏: {}", entry.rel_path));
            }

            if file_handle.is_none() {
                file_handle = Some(
                    OpenOptions::new()
                        .read(true)
                        .write(true)
                        .open(&cn_p)
                        .map_err(|e| {
                            format!(
                                "无法写入 {}（请确认鸣潮、WeGame、库洛启动器均未占用该文件）: {e}",
                                entry.rel_path
                            )
                        })?,
                );
            }
            let f = file_handle.as_mut().unwrap();
            f.seek(SeekFrom::Start(r.offset))
                .map_err(|e| format!("定位补丁区间失败: {e}"))?;
            f.write_all(&target_bytes)
                .map_err(|e| format!("覆写补丁区间失败: {e}"))?;
            modified_this_file = true;
        }

        if let Some(mut f) = file_handle {
            f.flush().map_err(|e| format!("刷盘失败: {e}"))?;
        }
        if modified_this_file {
            patched_count += 1;
        } else {
            skipped_count += 1;
        }
    }

    // 第 4 阶段：清除 WAL 标记
    let _ = fs::remove_file(wal_path());

    Ok((patched_count, skipped_count))
}
