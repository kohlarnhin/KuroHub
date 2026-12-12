import React from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeftRight, FolderOpen, Play } from "lucide-react";
import type { AppConfig, AppState, EnvironmentSummary } from "../../types";
import type { DiskStateMeta } from "../../hooks/useSyncWorkspace";
import { fmtBytes } from "../../utils/format";

interface ChannelLaunchGridProps {
  config: AppConfig | null;
  appState: AppState | null;
  env: EnvironmentSummary | null;
  diskStateMeta: DiskStateMeta;
  isBusy: boolean;
  onLaunch: (channel: "cn" | "wegame" | "gp") => void;
}

export default function ChannelLaunchGrid({
  config,
  appState,
  env,
  diskStateMeta,
  isBusy,
  onLaunch,
}: ChannelLaunchGridProps) {
  return (
    <section>
      <div className="mb-3 flex items-baseline gap-2.5">
        <h2 className="text-[14px] font-bold text-[#0F1F38]">启动渠道</h2>
        <span className="text-[12px] text-[#6B819E]">
          委托各自官方启动器，完整保留所有官方活动与奖励
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* 官方国服 */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#EAE6DF] bg-white p-5 transition hover:border-[var(--accent-border)]">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#CBE5D6] bg-[#F3FAF6] text-[14px] font-bold text-[#246A49]">
                  国
                </div>
                <div>
                  <div className="text-[14.5px] font-bold text-[#1C1917]">
                    官方国服
                  </div>
                  <div className="text-[11.5px] text-[#A8A29E]">
                    库洛官方启动器
                  </div>
                </div>
              </div>
              <span className="rounded-full border border-[#CBE5D6] bg-[#F3FAF6] px-2.5 py-0.5 text-[11px] font-medium text-[#246A49]">
                基准源
              </span>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-[#EFECE7] bg-white px-3 py-2">
              <span
                className="truncate font-mono text-[11.5px] text-[#57534E]"
                title={env?.cn_resolved || ""}
              >
                {env?.cn_resolved || "未配置国服路径"}
              </span>
              <button
                onClick={() => invoke("open_channel_folder", { channel: "cn" })}
                className="shrink-0 text-[#A8A29E] transition hover:text-[var(--accent)]"
                title="在资源管理器中打开"
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-[#A8A29E]">当前版本</div>
                <div className="mt-0.5 font-mono text-[14px] font-bold text-[#1C1917]">
                  {env?.cn_info?.version || "--"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#A8A29E]">资源画质</div>
                <div className="mt-0.5 font-mono text-[14px] font-bold text-[#1C1917]">
                  {env?.cn_info?.active_tier?.toUpperCase() || "--"}
                </div>
              </div>
            </div>
          </div>

          <button
            onClick={() => onLaunch("cn")}
            disabled={isBusy}
            className="mt-5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E6E2DC] bg-white py-2.5 text-[13px] font-semibold text-[#292524] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-45"
          >
            <Play className="h-3.5 w-3.5 text-[var(--accent)]" />
            启动国服
          </button>
        </div>

        {/* WeGame 国服 */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#EAE6DF] bg-white p-5 transition hover:border-[var(--accent-border)]">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5CFA8] bg-[#FBF6EC] text-[14px] font-bold text-[#966824]">
                  W
                </div>
                <div>
                  <div className="text-[14.5px] font-bold text-[#1C1917]">
                    WeGame 国服
                  </div>
                  <div className="text-[11.5px] text-[#A8A29E]">
                    原装活动通道
                  </div>
                </div>
              </div>
              <span className="rounded-full border border-[#E5CFA8] bg-[#FBF6EC] px-2.5 py-0.5 text-[11px] font-medium text-[#966824]">
                硬链接
              </span>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-[#EFECE7] bg-white px-3 py-2">
              <span
                className="truncate font-mono text-[11.5px] text-[#57534E]"
                title={env?.wegame_resolved || ""}
              >
                {env?.wegame_resolved || "未配置 WeGame 路径"}
              </span>
              <button
                onClick={() =>
                  invoke("open_channel_folder", { channel: "wegame" })
                }
                className="shrink-0 text-[#A8A29E] transition hover:text-[var(--accent)]"
                title="在资源管理器中打开"
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-[#A8A29E]">额外占盘</div>
                <div className="mt-0.5 font-mono text-[14px] font-bold text-[#246A49]">
                  0 B
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#A8A29E]">上次同步</div>
                <div className="mt-0.5 font-mono text-[14px] font-bold text-[#1C1917]">
                  {appState?.last_wegame_sync
                    ? appState.last_wegame_sync.slice(5, 16)
                    : "未同步"}
                </div>
              </div>
            </div>
          </div>

          <button
            onClick={() => onLaunch("wegame")}
            disabled={isBusy}
            className="mt-5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E6E2DC] bg-white py-2.5 text-[13px] font-semibold text-[#292524] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-45"
          >
            <Play className="h-3.5 w-3.5 text-[var(--accent)]" />
            启动 WeGame
          </button>
        </div>

        {/* 国际服 GP */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#EAE6DF] bg-white p-5 transition hover:border-[var(--accent-border)]">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E6E2DC] bg-white text-[14px] font-bold text-[#57534E]">
                  G
                </div>
                <div>
                  <div className="text-[14.5px] font-bold text-[#1C1917]">
                    国际服
                  </div>
                  <div className="text-[11.5px] text-[#A8A29E]">
                    Google Play · appId {env?.gp_detected_app_id || "50009"}
                  </div>
                </div>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  diskStateMeta.key === "global"
                    ? "border-[#CBE5D6] bg-[#F3FAF6] text-[#246A49]"
                    : "border-[#E5CFA8] bg-[#FBF6EC] text-[#966824]"
                }`}
              >
                {diskStateMeta.key === "global"
                  ? "已就绪"
                  : config?.sync_mode === "independent_copy"
                  ? "独立版"
                  : "需切态"}
              </span>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-[#EFECE7] bg-white px-3 py-2">
              <span
                className="truncate font-mono text-[11.5px] text-[#57534E]"
                title={env?.gp_game_resolved || ""}
              >
                {env?.gp_game_resolved || "未配置 Google Play 路径"}
              </span>
              <button
                onClick={() => invoke("open_channel_folder", { channel: "gp" })}
                className="shrink-0 text-[#A8A29E] transition hover:text-[var(--accent)]"
                title="在资源管理器中打开"
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-[#A8A29E]">共享 pak</div>
                <div className="mt-0.5 font-mono text-[14px] font-bold text-[#1C1917]">
                  {env?.disk_state.total_patches ?? 0} 个
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#A8A29E]">共享体积</div>
                <div className="mt-0.5 font-mono text-[14px] font-bold text-[var(--accent)]">
                  {fmtBytes(env?.disk_state.shared_bytes ?? 0)}
                </div>
              </div>
            </div>
          </div>

          <button
            onClick={() => onLaunch("gp")}
            disabled={isBusy}
            className="mt-5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E6E2DC] bg-white py-2.5 text-[13px] font-semibold text-[#292524] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-45"
          >
            {diskStateMeta.key === "global" ||
            config?.sync_mode === "independent_copy" ? (
              <>
                <Play className="h-3.5 w-3.5 text-[var(--accent)]" />
                启动国际服
              </>
            ) : (
              <>
                <ArrowLeftRight className="h-3.5 w-3.5 text-[var(--accent)]" />
                切态并启动
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
