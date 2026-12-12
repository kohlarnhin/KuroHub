import React, { useRef } from "react";
import { Settings } from "lucide-react";
import { useGsapStagger } from "../../hooks/useGsapReveal";
import type {
  DiskStateMeta,
  SyncStatusBadge,
} from "../../hooks/useSyncWorkspace";
import type {
  AppConfig,
  AppState,
  EnvironmentSummary,
  NavKey,
  SyncPlanReport,
} from "../../types";
import ChannelLaunchGrid from "../dashboard/ChannelLaunchGrid";
import DiskStateBar from "../dashboard/DiskStateBar";
import SyncTopologyCard from "../dashboard/SyncTopologyCard";

interface MultiChannelPageProps {
  config: AppConfig | null;
  appState: AppState | null;
  env: EnvironmentSummary | null;
  plan: SyncPlanReport | null;
  diskStateMeta: DiskStateMeta;
  hasTailPatches: boolean;
  wegameSyncStatus: SyncStatusBadge;
  gpSyncStatus: SyncStatusBadge;
  busyAction: string | null;
  isBusy: boolean;
  onNavigate: (key: NavKey) => void;
  onSwitchState: (target: "cn" | "global") => void;
  onLaunch: (channel: "cn" | "wegame" | "gp") => void;
  onAnalyze: () => void;
  onSyncAll: () => void;
  onWeGameSync: () => void;
  onGpSync: () => void;
}

/**
 * 独立「多渠道同步」菜单（仅在开启多渠道开关时出现）：
 * 集中收纳磁盘态切换、三渠道详情启动卡与国服基准版本同步拓扑
 */
export default function MultiChannelPage({
  config,
  appState,
  env,
  plan,
  diskStateMeta,
  hasTailPatches,
  wegameSyncStatus,
  gpSyncStatus,
  busyAction,
  isBusy,
  onNavigate,
  onSwitchState,
  onLaunch,
  onAnalyze,
  onSyncAll,
  onWeGameSync,
  onGpSync,
}: MultiChannelPageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapStagger(rootRef, []);

  return (
    <div
      ref={rootRef}
      className="kh-subpage-scope kh-card-scroll -mx-3 flex h-full w-[calc(100%+1.5rem)] max-w-[1344px] flex-col gap-4 overflow-y-auto px-3 pb-4 pt-1"
    >
      {/* 顶部浅色冰雾页头 */}
      <section className="gsap-reveal flex flex-wrap items-end justify-between gap-3 pt-1">
        <div>
          <div className="font-mono text-[10px] font-semibold tracking-[0.24em] text-[#6A88AC]">
            MULTI-CHANNEL · VERSION SYNC
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <h1 className="text-[30px] font-bold leading-none tracking-tight text-[#0E2240]">
              多渠道同步
            </h1>
            <span className="font-light tracking-[0.24em] text-[#6E88A8]">
              CHANNELS
            </span>
          </div>
          <p className="mt-1.5 text-[12px] text-[#5B7290]">
            以官方国服为唯一基准源 · WeGame 零空间硬链接共享 · Google Play 国际服原地尾部切态
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("paths")}
          className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-semibold text-[#2E486B] transition hover:border-[#9EC9F5] hover:bg-white hover:text-[#1F74DC]"
        >
          <Settings className="h-3.5 w-3.5" />
          目录与策略设置
        </button>
      </section>

      <div className="gsap-reveal">
        <DiskStateBar
          config={config}
          diskStateMeta={diskStateMeta}
          hasTailPatches={hasTailPatches}
          isBusy={isBusy}
          onSwitchState={onSwitchState}
        />
      </div>

      <div className="gsap-reveal">
        <ChannelLaunchGrid
          config={config}
          appState={appState}
          env={env}
          diskStateMeta={diskStateMeta}
          isBusy={isBusy}
          onLaunch={onLaunch}
        />
      </div>

      <div className="gsap-reveal">
        <SyncTopologyCard
          env={env}
          plan={plan}
          wegameSyncStatus={wegameSyncStatus}
          gpSyncStatus={gpSyncStatus}
          busyAction={busyAction}
          isBusy={isBusy}
          onAnalyze={onAnalyze}
          onSyncAll={onSyncAll}
          onWeGameSync={onWeGameSync}
          onGpSync={onGpSync}
        />
      </div>
    </div>
  );
}
