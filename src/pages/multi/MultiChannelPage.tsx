import React from "react";
import { Settings } from "lucide-react";
import { PageHeader, PillButton } from "../../components/ui/ios";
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
  return (
    <div
      className="kh-subpage-scope kh-card-scroll -mx-3 flex h-full w-[calc(100%+1.5rem)] max-w-[1504px] flex-col gap-4 overflow-y-auto px-3 pb-4 pt-1"
    >
      <PageHeader
        className="shrink-0 !pb-1"
        sub="以官方国服为基准源"
        title="多渠道同步"
        actions={
          <PillButton
            variant="tinted"
            onClick={() => onNavigate("paths")}
            icon={<Settings className="h-3.5 w-3.5" />}
          >
            目录与策略
          </PillButton>
        }
      />

      <div>
        <DiskStateBar
          config={config}
          diskStateMeta={diskStateMeta}
          hasTailPatches={hasTailPatches}
          isBusy={isBusy}
          onSwitchState={onSwitchState}
        />
      </div>

      <div>
        <ChannelLaunchGrid
          config={config}
          appState={appState}
          env={env}
          diskStateMeta={diskStateMeta}
          isBusy={isBusy}
          onLaunch={onLaunch}
        />
      </div>

      <div>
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
