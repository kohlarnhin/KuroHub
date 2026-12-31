use crate::commands::{push_log, LogEntry, RuntimeState};
use crate::config::{
    self, auto_detect_defaults, load_config, load_state, resolve_all_paths, save_config,
    save_state, AppConfig, AppState,
};
use crate::gp_ipv6::{self, GpIpv6Status, GpIpv6ToggleResult};
use crate::sync_engine::{
    analyze_sync_plan, execute_gp_sync, execute_wegame_sync, inspect_environment, now_str,
    EnvironmentSummary, ProgressEvent, SyncExecutionResult, SyncPlanReport,
};
use crate::tail_patch::{detect_real_disk_state, switch_disk_state};
use crate::win_fs::{
    launch_external, open_folder_in_explorer, scan_running_game_processes, set_autostart_enabled,
};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, State};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SwitchResult {
    pub target_state: String,
    pub patched_files: usize,
    pub skipped_files: usize,
    pub elapsed_ms: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TempCacheItem {
    pub id: String,
    pub label: String,
    pub path: String,
    pub exists: bool,
    pub size_bytes: u64,
    pub hint: String,
}

fn dir_size(path: &Path) -> u64 {
    let mut sum = 0u64;
    if let Ok(rd) = fs::read_dir(path) {
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                sum += dir_size(&p);
            } else if let Ok(m) = p.metadata() {
                sum += m.len();
            }
        }
    }
    sum
}

#[tauri::command]
pub fn get_config() -> AppConfig {
    load_config()
}

#[tauri::command]
pub fn get_app_state() -> AppState {
    load_state()
}

#[tauri::command]
pub fn get_logs(rt: State<'_, RuntimeState>) -> Vec<LogEntry> {
    rt.logs.lock().map(|g| g.clone()).unwrap_or_default()
}

#[tauri::command]
pub fn save_config_cmd(
    mut cfg: AppConfig,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<EnvironmentSummary, String> {
    // gp_block_ipv6 由专门的内核 WFP 命令即时管理，普通保存设置时保留已应用的内核记录
    let current = load_config();
    cfg.gp_block_ipv6 = current.gp_block_ipv6;
    cfg.gp_block_ipv6_exe = current.gp_block_ipv6_exe;
    save_config(&cfg)?;
    let _ = set_autostart_enabled(cfg.auto_start_enabled);
    push_log(&rt, Some(&app), "ok", "已保存三渠道路径与同步配置");
    Ok(inspect_environment(&cfg))
}

#[tauri::command]
pub async fn get_gp_ipv6_status(
    gp_path_override: Option<String>,
) -> Result<GpIpv6Status, String> {
    let cfg = load_config();
    tokio::task::spawn_blocking(move || gp_ipv6::get_status(&cfg, gp_path_override.as_deref()))
        .await
        .map_err(|e| format!("查询国际服 IPv6 状态失败: {e}"))
}

#[tauri::command]
pub async fn set_gp_ipv6_block(
    enabled: bool,
    gp_path_override: Option<String>,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<GpIpv6ToggleResult, String> {
    let mut cfg = load_config();
    let res = tokio::task::spawn_blocking(move || {
        let (status, message) = gp_ipv6::set_enabled(&mut cfg, enabled, gp_path_override.as_deref())?;
        save_config(&cfg)?;
        Ok::<GpIpv6ToggleResult, String>(GpIpv6ToggleResult {
            status,
            config: cfg,
            message,
        })
    })
    .await
    .map_err(|e| format!("应用国际服 IPv6 设置异常: {e}"))?;

    match &res {
        Ok(r) => push_log(&rt, Some(&app), "ok", &r.message),
        Err(e) => push_log(&rt, Some(&app), "warn", format!("国际服 IPv6 设置未生效: {e}")),
    }
    res
}

#[tauri::command]
pub fn set_autostart_cmd(
    enabled: bool,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<AppConfig, String> {
    set_autostart_enabled(enabled)?;
    let mut cfg = load_config();
    cfg.auto_start_enabled = enabled;
    save_config(&cfg)?;
    push_log(
        &rt,
        Some(&app),
        "ok",
        if enabled {
            "已开启 Windows 开机自启（开机静默启动至托盘）"
        } else {
            "已关闭 Windows 开机自启"
        },
    );
    Ok(cfg)
}

#[tauri::command]
pub fn auto_detect_paths(rt: State<'_, RuntimeState>, app: AppHandle) -> Result<AppConfig, String> {
    let mut cfg = load_config();
    cfg.cn_path.clear();
    cfg.gp_path.clear();
    cfg.wegame_path.clear();
    cfg.cn_launcher_exe.clear();
    cfg.gp_launcher_exe.clear();
    cfg.wegame_launcher_exe.clear();
    cfg.pgr_path.clear();
    cfg.pgr_launcher_exe.clear();
    auto_detect_defaults(&mut cfg);
    save_config(&cfg)?;
    push_log(&rt, Some(&app), "info", "已自动重新探测本机三渠道目录与启动器");
    Ok(cfg)
}

#[tauri::command]
pub fn pick_folder(initial: Option<String>, title: String) -> Option<String> {
    let mut dlg = rfd::FileDialog::new().set_title(&title);
    if let Some(init) = initial {
        let p = PathBuf::from(&init);
        if p.is_dir() {
            dlg = dlg.set_directory(p);
        } else if let Some(par) = p.parent().filter(|x| x.is_dir()) {
            dlg = dlg.set_directory(par);
        }
    }
    dlg.pick_folder().map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
pub fn pick_exe_file(initial: Option<String>, title: String) -> Option<String> {
    let mut dlg = rfd::FileDialog::new()
        .set_title(&title)
        .add_filter("可执行程序 (*.exe)", &["exe"]);
    if let Some(init) = initial {
        let p = PathBuf::from(&init);
        if let Some(par) = p.parent().filter(|x| x.is_dir()) {
            dlg = dlg.set_directory(par);
        }
    }
    dlg.pick_file().map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn get_environment() -> Result<EnvironmentSummary, String> {
    let cfg = load_config();
    tokio::task::spawn_blocking(move || inspect_environment(&cfg))
        .await
        .map_err(|e| format!("后台读取环境状态异常: {e}"))
}

#[tauri::command]
pub async fn analyze_sync_plan_cmd(
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<SyncPlanReport, String> {
    let cfg = load_config();
    push_log(
        &rt,
        Some(&app),
        "info",
        "正在拉取国服 & Google Play 官方 3.8+ 清单并计算差异...",
    );
    let res = analyze_sync_plan(&cfg).await;
    match &res {
        Ok(plan) => {
            if let Some(ref wg) = plan.wegame {
                push_log(
                    &rt,
                    Some(&app),
                    "ok",
                    format!(
                        "WeGame 分析完成：可共享 {} 个资源（{:.2} GB），待建/去重 {} 个",
                        wg.total_shared_files,
                        wg.total_shared_bytes as f64 / 1073741824.0,
                        wg.missing_link_files + wg.can_dedup_files
                    ),
                );
            }
            if let Some(ref gp) = plan.gp {
                push_log(
                    &rt,
                    Some(&app),
                    "ok",
                    format!(
                        "Google Play ({}) 分析完成：总计 {:.2} GB，尾部差分复用 {} 个 pak（{:.2} GB），预计仅下载 {:.2} GB，省空间 {:.2} GB",
                        gp.gp_app_id,
                        gp.total_gp_bytes as f64 / 1073741824.0,
                        gp.tail_patch_files,
                        gp.tail_patch_bytes as f64 / 1073741824.0,
                        gp.estimated_download_bytes as f64 / 1073741824.0,
                        gp.saved_disk_bytes as f64 / 1073741824.0
                    ),
                );
            }
        }
        Err(e) => push_log(&rt, Some(&app), "error", format!("差异分析失败: {e}")),
    }
    res
}

#[tauri::command]
pub fn cancel_current_task(rt: State<'_, RuntimeState>, app: AppHandle) -> Result<(), String> {
    rt.cancel.store(true, Ordering::Relaxed);
    push_log(&rt, Some(&app), "warn", "正在请求取消当前任务，请稍候...");
    Ok(())
}

#[tauri::command]
pub async fn run_wegame_sync(
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<SyncExecutionResult, String> {
    if rt
        .busy
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("当前有其他同步或切态任务正在进行中".to_string());
    }
    rt.cancel.store(false, Ordering::Relaxed);
    let cancel = rt.cancel.clone();
    let cfg = load_config();

    let procs = scan_running_game_processes();
    if let Some(p) = procs.iter().find(|p| p.severity == "blocking") {
        rt.busy.store(false, Ordering::SeqCst);
        return Err(format!("检测到 {} 正在运行，请先关闭后再同步", p.name));
    }

    push_log(&rt, Some(&app), "info", "开始以国服为基准同步共享资源到 WeGame...");
    let app_cb = app.clone();
    let res = execute_wegame_sync(&cfg, cancel, move |ev: ProgressEvent| {
        let _ = app_cb.emit("sync-progress", &ev);
    })
    .await;

    rt.busy.store(false, Ordering::SeqCst);

    match &res {
        Ok(r) => {
            let mut st = load_state();
            st.last_wegame_sync = Some(now_str());
            st.wegame_linked_files = r.linked_files;
            st.wegame_linked_bytes = r.saved_disk_bytes;
            let _ = save_state(&st);
            push_log(&rt, Some(&app), "ok", &r.summary);
        }
        Err(e) => push_log(&rt, Some(&app), "error", format!("WeGame 同步中断: {e}")),
    }
    res
}

#[tauri::command]
pub async fn run_gp_sync(
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<SyncExecutionResult, String> {
    if rt
        .busy
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("当前有其他同步或切态任务正在进行中".to_string());
    }
    rt.cancel.store(false, Ordering::Relaxed);
    let cancel = rt.cancel.clone();
    let cfg = load_config();

    let procs = scan_running_game_processes();
    if let Some(p) = procs.iter().find(|p| p.severity == "blocking") {
        rt.busy.store(false, Ordering::SeqCst);
        return Err(format!("检测到 {} 正在运行，请先关闭后再同步", p.name));
    }

    push_log(
        &rt,
        Some(&app),
        "info",
        format!(
            "开始以国服为基准同步 Google Play 国际服（模式：{}）...",
            if cfg.sync_mode == "shared_tail_swap" {
                "极致省盘 · 硬链接+尾部切态"
            } else {
                "免切独立 · 仅省流量"
            }
        ),
    );

    let app_cb = app.clone();
    let res = execute_gp_sync(&cfg, cancel, move |ev: ProgressEvent| {
        let _ = app_cb.emit("sync-progress", &ev);
    })
    .await;

    rt.busy.store(false, Ordering::SeqCst);

    match &res {
        Ok(r) => {
            let resolved = resolve_all_paths(&cfg);
            let ds = detect_real_disk_state(
                resolved.cn_game_dir.as_deref(),
                resolved.gp_game_dir.as_deref(),
            );
            let mut st = load_state();
            st.active_disk_state = if ds.state == "global" {
                "global".to_string()
            } else {
                "cn".to_string()
            };
            st.cn_version = ds.patch_version.clone();
            st.gp_version = ds.patch_version;
            st.active_tier = ds.patch_tier;
            st.tail_patch_count = ds.total_patches;
            st.shared_pak_bytes = ds.shared_bytes;
            st.last_gp_sync = Some(now_str());
            let _ = save_state(&st);
            push_log(&rt, Some(&app), "ok", &r.summary);
        }
        Err(e) => push_log(&rt, Some(&app), "error", format!("Google Play 同步中断: {e}")),
    }
    res
}

#[tauri::command]
pub async fn switch_disk_state_cmd(
    target: String,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<SwitchResult, String> {
    if rt
        .busy
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("当前有其他任务正在运行".to_string());
    }

    let procs = scan_running_game_processes();
    if let Some(p) = procs.iter().find(|p| p.severity == "blocking") {
        rt.busy.store(false, Ordering::SeqCst);
        return Err(format!(
            "检测到 {} 正在运行，为防止文件占用损坏请先关闭后再切换磁盘状态",
            p.name
        ));
    }

    let cfg = load_config();
    let resolved = resolve_all_paths(&cfg);
    let cn_dir = match resolved.cn_game_dir {
        Some(d) => d,
        None => {
            rt.busy.store(false, Ordering::SeqCst);
            return Err("国服路径未配置".to_string());
        }
    };
    let gp_dir = match resolved.gp_game_dir {
        Some(d) => d,
        None => {
            rt.busy.store(false, Ordering::SeqCst);
            return Err("Google Play 国际服路径未配置".to_string());
        }
    };

    let target_label = if target == "global" {
        "国际服 (Google Play)"
    } else {
        "国服 / WeGame"
    };
    push_log(
        &rt,
        Some(&app),
        "info",
        format!("正在切换共享磁盘状态至【{target_label}】..."),
    );

    let started = std::time::Instant::now();
    let target_clone = target.clone();
    let app_cb = app.clone();
    let res = tokio::task::spawn_blocking(move || {
        switch_disk_state(&cn_dir, &gp_dir, &target_clone, |cur, total, file| {
            let _ = app_cb.emit(
                "sync-progress",
                &ProgressEvent {
                    task: "switch_state".to_string(),
                    stage: format!("正在原地改写共享 pak 尾部 ({cur}/{total})"),
                    current_file: file.to_string(),
                    completed_files: cur,
                    total_files: total,
                    done_bytes: cur as u64,
                    total_bytes: total as u64,
                    downloaded_bytes: 0,
                    speed_bps: 0,
                    percent: if total > 0 {
                        (cur as f64 / total as f64) * 100.0
                    } else {
                        100.0
                    },
                },
            );
        })
    })
    .await
    .map_err(|e| format!("切态线程异常: {e}"))?;

    rt.busy.store(false, Ordering::SeqCst);

    match res {
        Ok((patched, skipped)) => {
            let ms = started.elapsed().as_millis() as u64;
            let mut st = load_state();
            st.active_disk_state = target.clone();
            let _ = save_state(&st);
            let msg = format!(
                "切换至【{target_label}】成功！改写 {patched} 个尾部（跳过已就绪 {skipped} 个），耗时 {:.2} 秒。",
                ms as f64 / 1000.0
            );
            push_log(&rt, Some(&app), "ok", &msg);
            Ok(SwitchResult {
                target_state: target,
                patched_files: patched,
                skipped_files: skipped,
                elapsed_ms: ms,
                message: msg,
            })
        }
        Err(e) => {
            push_log(&rt, Some(&app), "error", format!("切换失败: {e}"));
            Err(e)
        }
    }
}

#[tauri::command]
pub async fn launch_channel(
    channel: String,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<String, String> {
    let cfg = load_config();
    let resolved = resolve_all_paths(&cfg);

    if cfg.sync_mode == "shared_tail_swap" {
        let want_state = if channel == "gp" { "global" } else { "cn" };
        let ds = detect_real_disk_state(
            resolved.cn_game_dir.as_deref(),
            resolved.gp_game_dir.as_deref(),
        );
        if ds.total_patches > 0 && ds.state != want_state && ds.state != "uninitialized" {
            let procs = scan_running_game_processes();
            if let Some(p) = procs.iter().find(|p| p.severity == "blocking") {
                return Err(format!(
                    "需要自动切态，但检测到 {} 正在运行，请先关闭后再启动目标渠道",
                    p.name
                ));
            }
            let cn_dir = resolved
                .cn_game_dir
                .clone()
                .ok_or_else(|| "国服路径未配置".to_string())?;
            let gp_dir = resolved
                .gp_game_dir
                .clone()
                .ok_or_else(|| "Google Play 路径未配置".to_string())?;
            push_log(
                &rt,
                Some(&app),
                "info",
                format!(
                    "启动前自动切态至【{}】...",
                    if want_state == "global" {
                        "国际服"
                    } else {
                        "国服 / WeGame"
                    }
                ),
            );
            let want_owned = want_state.to_string();
            tokio::task::spawn_blocking(move || {
                switch_disk_state(&cn_dir, &gp_dir, &want_owned, |_, _, _| {})
            })
            .await
            .map_err(|e| format!("切态异常: {e}"))??;

            let mut st = load_state();
            st.active_disk_state = want_state.to_string();
            let _ = save_state(&st);
        }
    }

    let (label, exe_path) = match channel.as_str() {
        "cn" => ("国服官方启动器", cfg.cn_launcher_exe.clone()),
        "wegame" => ("WeGame 客户端", cfg.wegame_launcher_exe.clone()),
        "gp" => ("Google Play 国际服启动器", cfg.gp_launcher_exe.clone()),
        _ => return Err(format!("未知渠道: {channel}")),
    };

    let work_dir = Path::new(&exe_path).parent().map(Path::to_path_buf);
    launch_external(&exe_path, work_dir.as_deref())?;

    let msg = if cfg.auto_exit_on_launch {
        format!("已安全唤起【{label}】，本工具将在 1 秒后自动退出（进游后台零残留）")
    } else {
        format!("已安全唤起【{label}】")
    };
    push_log(&rt, Some(&app), "ok", &msg);

    if cfg.auto_exit_on_launch {
        let app_exit = app.clone();
        tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(900)).await;
            app_exit.exit(0);
        });
    }

    Ok(msg)
}

#[tauri::command]
pub fn open_channel_folder(channel: String) -> Result<(), String> {
    let cfg = load_config();
    let resolved = resolve_all_paths(&cfg);
    let target = match channel.as_str() {
        "cn" => resolved.cn_game_dir,
        "gp" => resolved.gp_game_dir,
        "wegame" => resolved.wegame_game_dir,
        "data" => Some(config::data_dir()),
        _ => None,
    }
    .ok_or_else(|| "对应目录尚未配置".to_string())?;
    open_folder_in_explorer(&target)
}

fn collect_temp_caches(cfg: &AppConfig) -> Vec<TempCacheItem> {
    let resolved = resolve_all_paths(cfg);
    let mut items = Vec::new();

    if let Some(wg) = resolved.wegame_game_dir {
        if let Some(apps) = wg.parent().and_then(|p| p.parent()) {
            let dl_dir = apps.join("downloading").join("2002137");
            let exists = dl_dir.is_dir();
            let size = if exists { dir_size(&dl_dir) } else { 0 };
            items.push(TempCacheItem {
                id: "wegame_downloading".to_string(),
                label: "WeGame 未完成下载临时缓存".to_string(),
                path: dl_dir.to_string_lossy().to_string(),
                exists,
                size_bytes: size,
                hint: "如果之前在 WeGame 点过下载但未下完，请先在 WeGame 取消下载任务，再清理此目录释放空间".to_string(),
            });
        }
    }

    if let Some(gp) = resolved.gp_game_dir {
        let ld_dir = gp.join("launcherDownload");
        let exists = ld_dir.is_dir();
        let size = if exists { dir_size(&ld_dir) } else { 0 };
        items.push(TempCacheItem {
            id: "gp_launcher_download".to_string(),
            label: "Google Play 启动器下载缓存 (launcherDownload)".to_string(),
            path: ld_dir.to_string_lossy().to_string(),
            exists,
            size_bytes: size,
            hint: "Google Play 国际服同步完成后可安全清理，绝不触碰已就绪的游戏本体".to_string(),
        });
    }

    items
}

#[tauri::command]
pub async fn inspect_temp_caches() -> Result<Vec<TempCacheItem>, String> {
    let cfg = load_config();
    tokio::task::spawn_blocking(move || collect_temp_caches(&cfg))
        .await
        .map_err(|e| format!("后台扫描临时缓存异常: {e}"))
}

#[tauri::command]
pub async fn clean_temp_cache(
    target_id: String,
    rt: State<'_, RuntimeState>,
    app: AppHandle,
) -> Result<u64, String> {
    let cfg = load_config();
    let (label, freed) = tokio::task::spawn_blocking(move || -> Result<(String, u64), String> {
        let procs = scan_running_game_processes();
        if let Some(p) = procs.iter().find(|p| p.severity == "blocking") {
            return Err(format!("检测到 {} 正在运行，请先关闭后再清理缓存", p.name));
        }

        let items = collect_temp_caches(&cfg);
        let item = items
            .into_iter()
            .find(|i| i.id == target_id)
            .ok_or_else(|| "未找到对应的临时缓存项".to_string())?;

        if !item.exists {
            return Ok((item.label, 0));
        }

        let p = PathBuf::from(&item.path);
        let freed = item.size_bytes;
        fs::remove_dir_all(&p)
            .map_err(|e| format!("清理 {} 失败（请确认 WeGame / 启动器未占用）: {e}", item.path))?;
        Ok((item.label, freed))
    })
    .await
    .map_err(|e| format!("后台清理缓存异常: {e}"))??;

    if freed > 0 {
        push_log(
            &rt,
            Some(&app),
            "ok",
            format!(
                "已安全清理 {}，释放 {:.2} GB",
                label,
                freed as f64 / 1073741824.0
            ),
        );
    }
    Ok(freed)
}
