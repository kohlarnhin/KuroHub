import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  AppConfig,
  AppState,
  BannerNotice,
  EnvironmentSummary,
  GpIpv6Status,
  GpIpv6ToggleResult,
  LogEntry,
  ProgressEvent,
  SwitchResult,
  SyncExecutionResult,
  SyncPlanReport,
  TempCacheItem,
} from "../types";
import { fmtBytes } from "../utils/format";

export interface DiskStateMeta {
  key: "cn" | "global" | "outdated" | "mixed";
  label: string;
  dot: string;
}

export interface VolumeMetrics {
  shortRoot: string;
  driveLabel: string;
  freeGb: string;
  freeGbFull: string;
  usedPct: number;
}

export interface SyncStatusBadge {
  text: string;
  cls: string;
}

export function useSyncWorkspace() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [draft, setDraft] = useState<AppConfig | null>(null);
  const [appState, setAppState] = useState<AppState | null>(null);
  const [env, setEnv] = useState<EnvironmentSummary | null>(null);
  const [plan, setPlan] = useState<SyncPlanReport | null>(null);
  const [caches, setCaches] = useState<TempCacheItem[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [gpIpv6Status, setGpIpv6Status] = useState<GpIpv6Status | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [progress, setProgress] = useState<ProgressEvent | null>(null);
  const [banner, setBanner] = useState<BannerNotice | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [cfg, st, e, lg, tc, ipv6] = await Promise.all([
        invoke<AppConfig>("get_config"),
        invoke<AppState>("get_app_state"),
        invoke<EnvironmentSummary>("get_environment"),
        invoke<LogEntry[]>("get_logs"),
        invoke<TempCacheItem[]>("inspect_temp_caches"),
        invoke<GpIpv6Status>("get_gp_ipv6_status", {
          gpPathOverride: null,
        }).catch(() => null),
      ]);
      setConfig(cfg);
      setDraft(cfg);
      setAppState(st);
      setEnv(e);
      setLogs(lg);
      setCaches(tc);
      if (ipv6) setGpIpv6Status(ipv6);
    } catch (err) {
      setBanner({ type: "error", text: `读取环境状态失败: ${String(err)}` });
    }
  }, []);

  const handleManualRefresh = useCallback(async () => {
    setRefreshing(true);
    setBanner(null);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  }, [refreshAll]);

  useEffect(() => {
    refreshAll();
    // 启动时静默预热一次本机只读账号档案，确保抽卡记录与周期挑战能立刻显示真实角色名
    invoke("get_machine_accounts").catch(() => {});
    const unlistenProgress = listen<ProgressEvent>("sync-progress", (ev) => {
      setProgress(ev.payload);
    });
    const unlistenLog = listen<LogEntry>("app-log", (ev) => {
      setLogs((prev) => [...prev.slice(-299), ev.payload]);
    });
    // 从托盘恢复主窗口时按需刷新一次工作台状态（无后台定时轮询）
    const unlistenRestore = listen("window-restored", () => {
      setBanner(null);
      refreshAll();
    });
    return () => {
      unlistenProgress.then((fn) => fn());
      unlistenLog.then((fn) => fn());
      unlistenRestore.then((fn) => fn());
    };
  }, [refreshAll]);

  // 草稿中的国际服路径变化时，实时重算目标 Client-Win64-Shipping.exe 与内核 WFP 匹配状态
  const draftGpPath = draft?.gp_path ?? "";
  useEffect(() => {
    if (!draft) return;
    let active = true;
    invoke<GpIpv6Status>("get_gp_ipv6_status", {
      gpPathOverride: draftGpPath || null,
    })
      .then((st) => {
        if (active) setGpIpv6Status(st);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [draftGpPath, Boolean(draft)]);

  const diskStateMeta = useMemo<DiskStateMeta>(() => {
    const s = env?.disk_state.state ?? "uninitialized";
    if (s === "global") {
      return { key: "global", label: "国际服 GP 就绪", dot: "bg-[#637B96]" };
    }
    if (s === "outdated") {
      return {
        key: "outdated",
        label: "检测到国服已更新 · 请同步",
        dot: "bg-[#EF4444]",
      };
    }
    if (s === "mixed") {
      return {
        key: "mixed",
        label: "切态中断 · 请切回修复",
        dot: "bg-[#F59E0B]",
      };
    }
    return { key: "cn", label: "国服 / WeGame 就绪", dot: "bg-[#16A34A]" };
  }, [env]);

  const volumeMetrics = useMemo<VolumeMetrics>(() => {
    const v = env?.volume_info;
    if (!v || v.total_bytes <= 0) {
      return {
        shortRoot: "磁盘",
        driveLabel: "未检测磁盘",
        freeGb: "0.0",
        freeGbFull: "0.00",
        usedPct: 0,
      };
    }
    const used = Math.max(0, v.total_bytes - v.free_bytes);
    const usedPct = Math.min(100, Math.round((used / v.total_bytes) * 100));
    const freeGbVal = v.free_bytes / 1073741824;
    return {
      shortRoot: v.volume_root,
      driveLabel: `${v.volume_root} · ${v.fs_type}`,
      freeGb: freeGbVal.toFixed(0),
      freeGbFull: freeGbVal.toFixed(2),
      usedPct,
    };
  }, [env]);

  const blockingProcs = useMemo(
    () => env?.running_processes.filter((p) => p.severity === "blocking") ?? [],
    [env]
  );
  const advisoryProcs = useMemo(
    () => env?.running_processes.filter((p) => p.severity === "advisory") ?? [],
    [env]
  );

  const hasTailPatches = (env?.disk_state.total_patches ?? 0) > 0;
  const isBusy = busyAction !== null;

  const unsavedChangesCount = useMemo(() => {
    if (!config || !draft) return 0;
    let count = 0;
    if (draft.cn_path !== config.cn_path) count++;
    if (draft.wegame_path !== config.wegame_path) count++;
    if (draft.gp_path !== config.gp_path) count++;
    if (draft.cn_launcher_exe !== config.cn_launcher_exe) count++;
    if (draft.wegame_launcher_exe !== config.wegame_launcher_exe) count++;
    if (draft.gp_launcher_exe !== config.gp_launcher_exe) count++;
    if (draft.multi_channel_enabled !== config.multi_channel_enabled) count++;
    if (draft.pgr_path !== config.pgr_path) count++;
    if (draft.pgr_launcher_exe !== config.pgr_launcher_exe) count++;
    if (draft.sync_mode !== config.sync_mode) count++;
    if ((draft.custom_proxy || "") !== (config.custom_proxy || "")) count++;
    if (draft.download_concurrency !== config.download_concurrency) count++;
    if (draft.auto_exit_on_launch !== config.auto_exit_on_launch) count++;
    if (draft.auto_start_enabled !== config.auto_start_enabled) count++;
    return count;
  }, [config, draft]);

  const hasErrorLog = useMemo(
    () => logs.some((l) => l.level === "error"),
    [logs]
  );

  const wegameSyncStatus = useMemo<SyncStatusBadge>(() => {
    if (!env?.wegame_resolved) {
      return { text: "未配置", cls: "text-[#9CA3AF]" };
    }
    if (plan?.wegame) {
      const pending =
        plan.wegame.missing_link_files + plan.wegame.can_dedup_files;
      if (pending === 0) return { text: "已同步", cls: "text-[#16A34A]" };
      return { text: `待同步 (${pending})`, cls: "text-[#D97706]" };
    }
    if (appState?.last_wegame_sync) {
      return { text: "已同步", cls: "text-[#16A34A]" };
    }
    return { text: "待扫描", cls: "text-[#D97706]" };
  }, [env, plan, appState]);

  const gpSyncStatus = useMemo<SyncStatusBadge>(() => {
    if (!env?.gp_game_resolved) {
      return { text: "未配置", cls: "text-[#9CA3AF]" };
    }
    if (plan?.gp) {
      if (plan.gp.version_mismatch) {
        return { text: "版本未对齐", cls: "text-[#DC2626]" };
      }
      if (plan.gp.estimated_download_bytes < 5 * 1048576) {
        return { text: "已同步", cls: "text-[#16A34A]" };
      }
      return { text: "可增量同步", cls: "text-[var(--accent)]" };
    }
    if (hasTailPatches && appState?.last_gp_sync) {
      return { text: "已同步", cls: "text-[#16A34A]" };
    }
    return { text: "待扫描", cls: "text-[#D97706]" };
  }, [env, plan, appState, hasTailPatches]);

  const handleToggleAutoExit = async () => {
    if (!config || isBusy) return;
    const next: AppConfig = {
      ...config,
      auto_exit_on_launch: !config.auto_exit_on_launch,
    };
    setConfig(next);
    setDraft(next);
    try {
      await invoke("save_config_cmd", { cfg: next });
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
    }
  };

  const handleToggleAutoStart = async () => {
    if (!config || isBusy) return;
    const target = !config.auto_start_enabled;
    try {
      const updated = await invoke<AppConfig>("set_autostart_cmd", {
        enabled: target,
      });
      setConfig(updated);
      setDraft(updated);
      setBanner({
        type: "ok",
        text: target
          ? "已开启开机自启（Windows 启动后将静默驻留系统托盘）。"
          : "已关闭开机自启。",
      });
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
    }
  };

  const handleToggleGpIpv6 = async (enabled: boolean) => {
    if (isBusy) return;
    setBusyAction("gp_ipv6");
    setBanner(null);
    try {
      const res = await invoke<GpIpv6ToggleResult>("set_gp_ipv6_block", {
        enabled,
        gpPathOverride: draft?.gp_path || null,
      });
      setGpIpv6Status(res.status);
      setConfig((prev) =>
        prev
          ? {
              ...prev,
              gp_block_ipv6: res.config.gp_block_ipv6,
              gp_block_ipv6_exe: res.config.gp_block_ipv6_exe,
              gp_path: prev.gp_path || res.config.gp_path,
            }
          : res.config
      );
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              gp_block_ipv6: res.config.gp_block_ipv6,
              gp_block_ipv6_exe: res.config.gp_block_ipv6_exe,
              gp_path: prev.gp_path || res.config.gp_path,
            }
          : res.config
      );
      setBanner({ type: "ok", text: res.message });
    } catch (err) {
      const msg = String(err);
      setBanner({
        type: msg.includes("已取消") ? "info" : "error",
        text: msg,
      });
      const latest = await invoke<GpIpv6Status>("get_gp_ipv6_status", {
        gpPathOverride: draft?.gp_path || null,
      }).catch(() => null);
      if (latest) setGpIpv6Status(latest);
    } finally {
      setBusyAction(null);
    }
  };

  const handleAnalyze = async () => {
    setBusyAction("analyze");
    setBanner({
      type: "info",
      text: "正在拉取国服与 Google Play 官方清单并扫描本地硬链接，请稍候...",
    });
    try {
      const rep = await invoke<SyncPlanReport>("analyze_sync_plan_cmd");
      setPlan(rep);
      setBanner({
        type: "ok",
        text: "差异扫描完成，各渠道预计下载量与省盘空间已更新。",
      });
      await refreshAll();
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
      await refreshAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleWeGameSync = async () => {
    setBusyAction("wegame_sync");
    setProgress(null);
    setBanner(null);
    try {
      const res = await invoke<SyncExecutionResult>("run_wegame_sync");
      setBanner({ type: "ok", text: res.summary });
      await refreshAll();
      const rep = await invoke<SyncPlanReport>("analyze_sync_plan_cmd").catch(
        () => null
      );
      if (rep) setPlan(rep);
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
      await refreshAll();
    } finally {
      setBusyAction(null);
      setProgress(null);
    }
  };

  const handleGpSync = async () => {
    setBusyAction("gp_sync");
    setProgress(null);
    setBanner(null);
    try {
      const res = await invoke<SyncExecutionResult>("run_gp_sync");
      setBanner({ type: "ok", text: res.summary });
      await refreshAll();
      const rep = await invoke<SyncPlanReport>("analyze_sync_plan_cmd").catch(
        () => null
      );
      if (rep) setPlan(rep);
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
      await refreshAll();
    } finally {
      setBusyAction(null);
      setProgress(null);
    }
  };

  const handleSyncAll = async () => {
    setBusyAction("sync_all");
    setProgress(null);
    setBanner(null);
    try {
      const messages: string[] = [];
      if (env?.wegame_resolved) {
        const wgRes = await invoke<SyncExecutionResult>("run_wegame_sync");
        messages.push(`WeGame：已硬链接 ${wgRes.linked_files} 个变化文件`);
      }
      if (env?.gp_game_resolved) {
        const gpRes = await invoke<SyncExecutionResult>("run_gp_sync");
        messages.push(gpRes.summary);
      }
      setBanner({
        type: "ok",
        text:
          messages.length > 0
            ? messages.join("；")
            : "请先在「渠道设置」中配置 WeGame 或 Google Play 目录。",
      });
      await refreshAll();
      const rep = await invoke<SyncPlanReport>("analyze_sync_plan_cmd").catch(
        () => null
      );
      if (rep) setPlan(rep);
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
      await refreshAll();
    } finally {
      setBusyAction(null);
      setProgress(null);
    }
  };

  const handleSwitchState = async (target: "cn" | "global") => {
    if (isBusy || !hasTailPatches) return;
    if (env?.disk_state.state === target) {
      await handleManualRefresh();
      return;
    }
    setBusyAction("switch");
    setProgress(null);
    setBanner(null);
    try {
      const res = await invoke<SwitchResult>("switch_disk_state_cmd", {
        target,
      });
      setBanner({ type: "ok", text: res.message });
      await refreshAll();
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
      await refreshAll();
    } finally {
      setBusyAction(null);
      setProgress(null);
    }
  };

  const handleLaunch = async (channel: "cn" | "wegame" | "gp") => {
    setBusyAction(`launch_${channel}`);
    setBanner(null);
    try {
      const msg = await invoke<string>("launch_channel", { channel });
      setBanner({ type: "ok", text: msg });
      await refreshAll();
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
      await refreshAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancel = async () => {
    try {
      await invoke("cancel_current_task");
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
    }
  };

  const handleSaveConfig = async () => {
    if (!draft) return;
    setBusyAction("save_cfg");
    try {
      const autostartChanged =
        config && draft.auto_start_enabled !== config.auto_start_enabled;
      const e = await invoke<EnvironmentSummary>("save_config_cmd", {
        cfg: draft,
      });
      if (autostartChanged) {
        await invoke<AppConfig>("set_autostart_cmd", {
          enabled: draft.auto_start_enabled,
        });
      }
      setConfig(draft);
      setEnv(e);
      setPlan(null);
      setBanner({ type: "ok", text: "渠道设置与同步策略已保存。" });
      const [tc, ipv6] = await Promise.all([
        invoke<TempCacheItem[]>("inspect_temp_caches"),
        invoke<GpIpv6Status>("get_gp_ipv6_status", {
          gpPathOverride: draft.gp_path || null,
        }).catch(() => null),
      ]);
      setCaches(tc);
      if (ipv6) setGpIpv6Status(ipv6);
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDiscardDraft = () => {
    if (!config) return;
    setDraft(config);
    setBanner(null);
  };

  const handleAutoDetect = async () => {
    setBusyAction("detect");
    try {
      const cfg = await invoke<AppConfig>("auto_detect_paths");
      setConfig(cfg);
      setDraft(cfg);
      await refreshAll();
      setBanner({ type: "ok", text: "已自动探测本机三渠道目录与官方启动器。" });
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const pickFolderField = async (
    field: "cn_path" | "gp_path" | "wegame_path" | "pgr_path",
    title: string
  ) => {
    if (!draft) return;
    const picked = await invoke<string | null>("pick_folder", {
      initial: draft[field] || null,
      title,
    });
    if (picked) {
      setDraft({ ...draft, [field]: picked });
    }
  };

  const pickExeField = async (
    field:
      | "cn_launcher_exe"
      | "gp_launcher_exe"
      | "wegame_launcher_exe"
      | "pgr_launcher_exe",
    title: string
  ) => {
    if (!draft) return;
    const picked = await invoke<string | null>("pick_exe_file", {
      initial: draft[field] || null,
      title,
    });
    if (picked) {
      setDraft({ ...draft, [field]: picked });
    }
  };

  const handleCleanCache = async (id: string) => {
    setBusyAction(`clean_${id}`);
    try {
      const freed = await invoke<number>("clean_temp_cache", { targetId: id });
      setBanner({
        type: "ok",
        text: `清理完成，共释放 ${fmtBytes(freed)} 空间。`,
      });
      await refreshAll();
    } catch (err) {
      setBanner({ type: "error", text: String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  return {
    config,
    draft,
    setDraft,
    appState,
    env,
    plan,
    caches,
    logs,
    gpIpv6Status,
    busyAction,
    isBusy,
    refreshing,
    progress,
    banner,
    setBanner,
    diskStateMeta,
    volumeMetrics,
    blockingProcs,
    advisoryProcs,
    hasTailPatches,
    unsavedChangesCount,
    hasErrorLog,
    wegameSyncStatus,
    gpSyncStatus,
    refreshAll,
    handleManualRefresh,
    handleToggleAutoExit,
    handleToggleAutoStart,
    handleToggleGpIpv6,
    handleAnalyze,
    handleWeGameSync,
    handleGpSync,
    handleSyncAll,
    handleSwitchState,
    handleLaunch,
    handleCancel,
    handleSaveConfig,
    handleDiscardDraft,
    handleAutoDetect,
    pickFolderField,
    pickExeField,
    handleCleanCache,
  };
}
