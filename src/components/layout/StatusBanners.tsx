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
import { PillButton, Progress } from "../ui/ios";

export function SyncProgressBanner({
  progress,
  onCancel,
}: {
  progress: ProgressEvent;
  onCancel: () => void;
}) {
  return (
    <div className="kh-widget mx-auto mb-3 w-full max-w-[1480px] rounded-[26px] bg-white px-5 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-[14px] font-semibold text-black">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#007AFF]" />
          <span className="truncate">{progress.stage}</span>
        </div>
        <div className="kh-num flex items-center gap-3 text-[12.5px] text-[#8E8E93]">
          {progress.downloaded_bytes > 0 && (
            <span>
              已下载 {fmtBytes(progress.downloaded_bytes)} ·{" "}
              <span className="font-semibold text-[#007AFF]">
                {fmtSpeed(progress.speed_bps)}
              </span>
            </span>
          )}
          <span>
            {progress.completed_files}/{progress.total_files} 文件
          </span>
          <span className="text-[15px] font-bold text-[#007AFF]">
            {progress.percent.toFixed(1)}%
          </span>
          {progress.task !== "switch_state" && (
            <PillButton variant="danger" size="sm" onClick={onCancel}>
              取消
            </PillButton>
          )}
        </div>
      </div>
      <Progress
        className="mt-2.5"
        value={Math.min(100, Math.max(2, progress.percent)) / 100}
      />
      {progress.current_file && (
        <p className="mt-1.5 truncate font-mono text-[11.5px] text-[#8E8E93]">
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

const TONES = {
  red: { bg: "#FFF0EE", ink: "#7A1C14", icon: "#D7372B" },
  orange: { bg: "#FFF3E3", ink: "#7A4300", icon: "#D97706" },
  blue: { bg: "#E9F2FF", ink: "#0A3D91", icon: "#007AFF" },
  green: { bg: "#E8F8EC", ink: "#0F5A28", icon: "#1F9D45" },
};

function Strip({
  tone,
  icon: Icon,
  children,
  trailing,
  onMouseEnter,
  onMouseLeave,
}: {
  tone: keyof typeof TONES;
  icon: typeof Info;
  children: React.ReactNode;
  trailing?: React.ReactNode;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  const t = TONES[tone];
  return (
    <div
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className="flex items-center justify-between gap-3 rounded-[16px] px-4 py-2.5 text-[13px] leading-snug"
      style={{ background: t.bg, color: t.ink }}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <Icon className="mt-[2px] h-4 w-4 shrink-0" style={{ color: t.icon }} />
        <span className="min-w-0 flex-1">{children}</span>
      </div>
      {trailing}
    </div>
  );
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
        <Strip tone="red" icon={AlertTriangle}>
          {volumeWarning}
        </Strip>
      )}

      {multiChannelEnabled && blockingProcs.length > 0 && (
        <Strip
          tone="orange"
          icon={AlertTriangle}
          trailing={
            <PillButton
              size="sm"
              variant="white"
              className="!bg-white !text-[#D97706] hover:!bg-white/80"
              onClick={onManualRefresh}
              disabled={isBusy || refreshing}
            >
              重检
            </PillButton>
          }
        >
          冲突进程运行中，切态或同步前请先关闭：
          <span className="ml-1 font-mono">
            {blockingProcs.map((p) => `${p.name}(${p.pid})`).join("、")}
          </span>
        </Strip>
      )}

      {multiChannelEnabled && advisoryProcs.length > 0 && isGlobalDiskState && (
        <Strip tone="blue" icon={Info}>
          当前为【国际服 GP 态】且 WeGame 在后台运行，切勿在 WeGame 点鸣潮「修复/更新」。
        </Strip>
      )}

      {banner && (
        <Strip
          tone={banner.type === "ok" ? "green" : banner.type === "error" ? "red" : "blue"}
          icon={banner.type === "ok" ? CheckCircle2 : banner.type === "error" ? XCircle : Info}
          onMouseEnter={() => setBannerHovered(true)}
          onMouseLeave={() => setBannerHovered(false)}
          trailing={
            <button
              type="button"
              onClick={onDismissBanner}
              aria-label="关闭提示"
              className="shrink-0 rounded-full p-0.5 opacity-60 transition-opacity hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          }
        >
          {banner.text}
        </Strip>
      )}
    </div>
  );
}
