import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  X,
  XCircle,
} from "lucide-react";
import type {
  BannerNotice,
  ProgressEvent,
  RunningProcessInfo,
} from "../../types";
import { fmtBytes, fmtSpeed } from "../../utils/format";

export function SyncProgressBanner({
  progress,
  onCancel,
}: {
  progress: ProgressEvent;
  onCancel: () => void;
}) {
  return (
    <div className="kh-glass-card mx-auto mb-3 w-full max-w-[1320px] rounded-2xl px-5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#0F1F38]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1F74DC]" />
          <span>{progress.stage}</span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11.5px] text-[#566C8A]">
          {progress.downloaded_bytes > 0 && (
            <span>
              已下载 {fmtBytes(progress.downloaded_bytes)} ·{" "}
              <span className="font-semibold text-[#1F74DC]">
                {fmtSpeed(progress.speed_bps)}
              </span>
            </span>
          )}
          <span>
            {progress.completed_files}/{progress.total_files} 文件
          </span>
          <span className="font-bold text-[#1F74DC] tabular-nums">
            {progress.percent.toFixed(1)}%
          </span>
          {progress.task !== "switch_state" && (
            <button
              onClick={onCancel}
              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-600 transition hover:bg-rose-100"
            >
              取消
            </button>
          )}
        </div>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E4EFFA]">
        <div
          className="kh-glow-bar h-full rounded-full transition-all duration-200"
          style={{
            width: `${Math.min(100, Math.max(2, progress.percent))}%`,
          }}
        />
      </div>
      {progress.current_file && (
        <p className="mt-1 truncate font-mono text-[10.5px] text-[#8297B2]">
          当前：{progress.current_file}
        </p>
      )}
    </div>
  );
}

interface StatusBannersProps {
  volumeWarning: string | null | undefined;
  blockingProcs: RunningProcessInfo[];
  advisoryProcs: RunningProcessInfo[];
  isGlobalDiskState: boolean;
  multiChannelEnabled: boolean;
  banner: BannerNotice | null;
  isBusy: boolean;
  refreshing: boolean;
  onManualRefresh: () => void;
  onDismissBanner: () => void;
}

export default function StatusBanners({
  volumeWarning,
  blockingProcs,
  advisoryProcs,
  isGlobalDiskState,
  multiChannelEnabled,
  banner,
  isBusy,
  refreshing,
  onManualRefresh,
  onDismissBanner,
}: StatusBannersProps) {
  const [bannerHovered, setBannerHovered] = useState(false);
  const dismissRef = useRef(onDismissBanner);
  dismissRef.current = onDismissBanner;

  useEffect(() => {
    if (!banner || isBusy || bannerHovered) return;
    const timer = window.setTimeout(() => {
      dismissRef.current();
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [banner, isBusy, bannerHovered]);

  const hasAny =
    (multiChannelEnabled &&
      (Boolean(volumeWarning) ||
        blockingProcs.length > 0 ||
        (advisoryProcs.length > 0 && isGlobalDiskState))) ||
    Boolean(banner);

  if (!hasAny) return null;

  return (
    <div className="space-y-2">
      {multiChannelEnabled && volumeWarning && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200/90 bg-rose-50/90 px-3.5 py-2 text-[12px] leading-snug text-rose-700 backdrop-blur-md">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
          <span className="min-w-0 flex-1">{volumeWarning}</span>
        </div>
      )}

      {multiChannelEnabled && blockingProcs.length > 0 && (
        <div className="flex items-start justify-between gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/90 px-3.5 py-2 text-[12px] leading-snug text-amber-800 backdrop-blur-md">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span className="min-w-0 flex-1">
              冲突进程运行中（切态/同步前请先关闭）：
              <span className="ml-1 font-mono">
                {blockingProcs.map((p) => `${p.name}(${p.pid})`).join("、")}
              </span>
            </span>
          </div>
          <button
            onClick={onManualRefresh}
            disabled={isBusy || refreshing}
            className="shrink-0 rounded-lg border border-amber-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-amber-800 transition hover:bg-amber-100 disabled:opacity-40"
          >
            重检
          </button>
        </div>
      )}

      {multiChannelEnabled && advisoryProcs.length > 0 && isGlobalDiskState && (
        <div className="kh-light-pill flex items-start gap-2 rounded-xl px-3.5 py-2 text-[12px] leading-snug text-[#355175]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1F74DC]" />
          <span className="min-w-0 flex-1">
            当前处于【国际服 GP 态】且 WeGame 在后台运行，切勿此时在 WeGame 点击鸣潮「修复/更新」。
          </span>
        </div>
      )}

      {banner && (
        <div
          onMouseEnter={() => setBannerHovered(true)}
          onMouseLeave={() => setBannerHovered(false)}
          className={`flex items-start justify-between gap-2.5 rounded-xl border px-3.5 py-2 text-[12px] leading-snug backdrop-blur-md ${
            banner.type === "ok"
              ? "border-emerald-200/90 bg-emerald-50/90 text-emerald-800"
              : banner.type === "error"
                ? "border-rose-200/90 bg-rose-50/90 text-rose-700"
                : "border-[#C5DFF9] bg-white/90 text-[#2E486B]"
          }`}
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            {banner.type === "ok" ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
            ) : banner.type === "error" ? (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
            ) : (
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1F74DC]" />
            )}
            <span className="min-w-0 flex-1">{banner.text}</span>
          </div>
          <button
            onClick={onDismissBanner}
            className="shrink-0 rounded-md p-0.5 opacity-60 transition hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
