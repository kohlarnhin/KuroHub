#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod accounts;
mod avatars;
mod calendar;
mod commands;
mod config;
mod gacha;
mod gp_ipv6;
mod kurobbs;
mod manifest;
mod pgr;
mod pgr_reminders;
mod resources;
mod storage;
mod sync_engine;
mod tail_patch;
mod update_channel;
mod updater;
mod win_fs;

#[cfg(test)]
mod tests;

use commands::{push_log, RuntimeState};
use config::load_config;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, WindowEvent};
use win_fs::{apply_white_titlebar, set_autostart_enabled, SingleInstanceGuard};

fn restore_main_window(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = w.emit("window-restored", ());
    }
}

fn main() {
    // 若为按需提权执行的 WFP 轻量辅助调用（如开关国际服 IPv6 拦截），直接执行并退出，不启动 GUI/托盘
    if let Some(code) = gp_ipv6::maybe_handle_cli_helper() {
        std::process::exit(code);
    }

    // 单实例守卫：若后台托盘已运行，直接唤醒已有窗口并退出当前重复进程
    let Some(single_guard) = SingleInstanceGuard::acquire_or_wake() else {
        return;
    };

    // 初始化用户目录与加密 SQLite（C:\Users\<用户名>\KuroHub\kurohub.db）
    storage::init_db();

    let is_autostart = std::env::args().any(|a| a == "--autostart");
    let boot_cfg = load_config();
    let _ = set_autostart_enabled(boot_cfg.auto_start_enabled);

    let rt = RuntimeState::new();
    push_log(
        &rt,
        None,
        "info",
        if is_autostart {
            "KuroHub 已随系统静默启动至托盘（零后台轮询）"
        } else {
            "KuroHub 已启动（库洛游戏多端同步 · 账号中心 · 抽卡与版本日历）"
        },
    );

    tauri::Builder::default()
        .manage(rt)
        .setup(move |app| {
            let app_handle_wake = app.handle().clone();
            single_guard.spawn_wake_listener(move || {
                restore_main_window(&app_handle_wake);
            });
            app.manage(single_guard);

            if let Some(win) = app.get_webview_window("main") {
                if let Ok(hwnd) = win.hwnd() {
                    apply_white_titlebar(hwnd.0 as isize);
                }
                if let Ok(Some(mon)) = win.current_monitor() {
                    let scale = mon.scale_factor().max(1.0);
                    let mon_w = mon.size().width as f64 / scale;
                    let mon_h = mon.size().height as f64 / scale;
                    // 按显示器分辨率锁定一个最舒适的固定逻辑尺寸，不允许用户拉伸破坏单屏排版
                    // 默认尽量大一些（抽卡左侧统计等无需滚动），小屏按比例缩小
                    let (target_w, target_h) = (1600.0_f64, 1000.0_f64);
                    let final_w = target_w.min(mon_w * 0.90).max(1180.0);
                    let final_h = target_h.min(mon_h * 0.90).max(740.0);
                    let _ = win.set_resizable(true);
                    let _ = win.set_size(tauri::LogicalSize::new(final_w, final_h));
                    let _ = win.set_resizable(false);
                    let _ = win.set_maximizable(false);
                    let _ = win.center();
                } else {
                    let _ = win.set_resizable(false);
                    let _ = win.set_maximizable(false);
                }
                if !is_autostart {
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            }

            // 系统托盘图标与右键菜单：关闭窗口时隐藏到后台，绝不后台轮询
            let show_i = MenuItem::with_id(app, "show", "显示 KuroHub", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "退出 KuroHub", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &quit_i])?;
            let mut tray_builder = TrayIconBuilder::with_id("kurohub-tray")
                .menu(&menu)
                .tooltip("KuroHub · 库洛游戏多端同步与账号中心")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => restore_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        restore_main_window(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _ = tray_builder.build(app)?;

            // 独立库街区每日自动签到任务（仅检查本地日期与库街区 API，零游戏扫描、零高频轮询）
            let app_handle_bbs = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(5)).await;
                loop {
                    if kurobbs::has_pending_auto_signin_today() {
                        let cfg = load_config();
                        if let Ok(report) = kurobbs::execute_checkin(&cfg, None, true).await {
                            if report.total_tasks > 0 {
                                let rt = app_handle_bbs.state::<RuntimeState>();
                                let level = if report.failed_count > 0 && report.success_count == 0
                                {
                                    "warn"
                                } else {
                                    "ok"
                                };
                                push_log(
                                    &rt,
                                    Some(&app_handle_bbs),
                                    level,
                                    format!("[每日自动签到] {}", report.summary),
                                );
                                let _ = app_handle_bbs.emit("kurobbs-updated", &report.state);
                            }
                        }
                    }
                    // 库街区登录失效：每天提醒一次（系统通知 + 应用内弹窗）
                    if let Ok(Some(names)) =
                        tokio::task::spawn_blocking(kurobbs::take_offline_notice_today).await
                    {
                        let title = "库街区登录已失效".to_string();
                        let body = format!(
                            "{} 需要重新登录，否则无法自动签到",
                            names.join("、")
                        );
                        let (t2, b2) = (title.clone(), body.clone());
                        let _ = tokio::task::spawn_blocking(move || {
                            pgr_reminders::send_windows_toast(&t2, &b2)
                        })
                        .await;
                        let _ = app_handle_bbs.emit(
                            "pgr-reminder-fired",
                            &pgr_reminders::PgrReminderFiredPayload {
                                kind: "kurobbs_offline".to_string(),
                                title,
                                body,
                                time: chrono::Local::now().format("%H:%M").to_string(),
                            },
                        );
                    }
                    tokio::time::sleep(std::time::Duration::from_secs(1800)).await;
                }
            });

            // 战双到期提醒调度器（仅纷争战区周日 15/16/17 点 & 历战映射结算前一日 20/21/22 点，每条规则默认关闭）
            // 每天启动及托盘跨天时根据日期判断是否创建当日提醒，到点发送 Windows 11 原生桌面通知与应用内弹窗
            let app_handle_rem = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(3)).await;
                let _ = tokio::task::spawn_blocking(pgr_reminders::ensure_windows_toast_aumid).await;

                let mut last_eval_date = String::new();
                loop {
                    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
                    if today != last_eval_date {
                        last_eval_date = today;
                        if let Ok(view) =
                            tokio::task::spawn_blocking(pgr_reminders::get_current_reminder_status)
                                .await
                        {
                            let pending: Vec<String> = view
                                .today_slots
                                .iter()
                                .filter(|s| s.status == "pending")
                                .map(|s| format!("{} {}", s.name, s.time_label))
                                .collect();
                            if !pending.is_empty() {
                                let rt = app_handle_rem.state::<RuntimeState>();
                                push_log(
                                    &rt,
                                    Some(&app_handle_rem),
                                    "info",
                                    format!(
                                        "[到期提醒] 今日已创建 {} 个提醒：{}",
                                        pending.len(),
                                        pending.join("、")
                                    ),
                                );
                            }
                            let _ = app_handle_rem.emit("pgr-reminders-updated", &view);
                        }
                    }

                    if let Ok(due_list) =
                        tokio::task::spawn_blocking(pgr_reminders::pop_due_reminders_now).await
                    {
                        if !due_list.is_empty() {
                            let now_s = chrono::Local::now().format("%m-%d %H:%M:%S").to_string();
                            for slot in due_list {
                                let t_title = slot.title.clone();
                                let t_body = slot.body.clone();
                                let _ = tokio::task::spawn_blocking(move || {
                                    let _ = pgr_reminders::send_windows_toast(&t_title, &t_body);
                                })
                                .await;
                                let payload = pgr_reminders::PgrReminderFiredPayload {
                                    kind: slot.kind.clone(),
                                    title: slot.title.clone(),
                                    body: slot.body.clone(),
                                    time: now_s.clone(),
                                };
                                let rt = app_handle_rem.state::<RuntimeState>();
                                push_log(
                                    &rt,
                                    Some(&app_handle_rem),
                                    "ok",
                                    format!("[到期提醒] {} · {}", slot.name, slot.body),
                                );
                                let _ = app_handle_rem.emit("pgr-reminder-fired", &payload);
                            }
                            if let Ok(view) = tokio::task::spawn_blocking(
                                pgr_reminders::get_current_reminder_status,
                            )
                            .await
                            {
                                let _ = app_handle_rem.emit("pgr-reminders-updated", &view);
                            }
                        }
                    }

                    tokio::time::sleep(std::time::Duration::from_secs(20)).await;
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::sync::get_config,
            commands::sync::get_app_state,
            commands::sync::get_logs,
            commands::sync::save_config_cmd,
            commands::sync::get_gp_ipv6_status,
            commands::sync::set_gp_ipv6_block,
            commands::sync::set_autostart_cmd,
            commands::sync::auto_detect_paths,
            commands::sync::pick_folder,
            commands::sync::pick_exe_file,
            commands::sync::get_environment,
            commands::sync::analyze_sync_plan_cmd,
            commands::sync::cancel_current_task,
            commands::sync::run_wegame_sync,
            commands::sync::run_gp_sync,
            commands::sync::switch_disk_state_cmd,
            commands::sync::launch_channel,
            commands::sync::open_channel_folder,
            commands::sync::inspect_temp_caches,
            commands::sync::clean_temp_cache,
            commands::gacha::scan_gacha_urls,
            commands::gacha::fetch_gacha_by_source,
            commands::gacha::fetch_gacha_by_url,
            commands::gacha::list_gacha_accounts,
            commands::gacha::get_gacha_analysis,
            commands::gacha::rename_gacha_account,
            commands::gacha::delete_gacha_account,
            commands::gacha::export_gacha_account,
            commands::gacha::export_gacha_uigf,
            commands::gacha::import_gacha_account,
            commands::accounts::get_machine_accounts,
            commands::accounts::get_cached_active_accounts,
            commands::accounts::update_account_profile,
            commands::accounts::reorder_wuwa_accounts,
            commands::calendar::get_version_calendar,
            commands::calendar::toggle_endgame_completion,
            commands::calendar::calibrate_endgame_anchor,
            commands::calendar::get_wiki_event_detail,
            commands::calendar::get_wuwa_version_resources,
            commands::calendar::open_external_url,
            commands::pgr::get_pgr_environment,
            commands::pgr::launch_pgr,
            commands::pgr::open_pgr_folder,
            commands::pgr::get_pgr_accounts,
            commands::pgr::get_cached_pgr_accounts,
            commands::pgr::update_pgr_account_profile,
            commands::pgr::reorder_pgr_accounts,
            commands::pgr::get_pgr_calendar,
            commands::pgr::toggle_pgr_endgame_completion,
            commands::pgr::get_pgr_reminder_status,
            commands::pgr::update_pgr_reminder_rules,
            commands::pgr::send_test_pgr_reminder,
            commands::kurobbs::kurobbs_get_state,
            commands::kurobbs::kurobbs_send_sms,
            commands::kurobbs::kurobbs_sms_login,
            commands::kurobbs::kurobbs_token_login,
            commands::kurobbs::kurobbs_refresh_roles,
            commands::kurobbs::kurobbs_run_checkin,
            commands::kurobbs::kurobbs_update_account,
            commands::kurobbs::kurobbs_set_auto_signin,
            commands::kurobbs::kurobbs_delete_account,
            commands::kurobbs::kurobbs_reorder_accounts,
            commands::kurobbs::kurobbs_fetch_role_detail,
            commands::kurobbs::kurobbs_fetch_wuwa_resource_period,
            commands::updater::get_app_meta,
            commands::updater::open_data_dir,
            commands::updater::check_github_update,
            commands::updater::download_and_apply_update,
            commands::updater::set_update_preview,
            commands::avatars::get_role_avatars,
        ])
        .run(tauri::generate_context!())
        .expect("error while running KuroHub");
}
