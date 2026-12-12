import React from "react";
import { Loader2, RefreshCw, Search, Shield } from "lucide-react";
import type { EnvironmentSummary, SyncPlanReport } from "../../types";
import type { SyncStatusBadge } from "../../hooks/useSyncWorkspace";
import { fmtBytes } from "../../utils/format";

interface SyncTopologyCardProps {
  env: EnvironmentSummary | null;
  plan: SyncPlanReport | null;
  wegameSyncStatus: SyncStatusBadge;
  gpSyncStatus: SyncStatusBadge;
  busyAction: string | null;
  isBusy: boolean;
  onAnalyze: () => void;
  onSyncAll: () => void;
  onWeGameSync: () => void;
  onGpSync: () => void;
}

export default function SyncTopologyCard({
  env,
  plan,
  wegameSyncStatus,
  gpSyncStatus,
  busyAction,
  isBusy,
  onAnalyze,
  onSyncAll,
  onWeGameSync,
  onGpSync,
}: SyncTopologyCardProps) {
  return (
    <section className="rounded-2xl border border-[#EAE6DF] bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-[15px] font-bold text-[#1C1917]">版本同步</h2>
          <span className="text-[12.5px] text-[#78716C]">
            大版本更新时只需先更新国服，其余渠道从这里一键跟上
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onAnalyze}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E2DC] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#292524] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-45"
          >
            {busyAction === "analyze" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
            ) : (
              <Search className="h-3.5 w-3.5 text-[#78716C]" />
            )}
            扫描差异
          </button>

          <button
            onClick={onSyncAll}
            disabled={
              isBusy || (!env?.wegame_resolved && !env?.gp_game_resolved)
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-[12.5px] font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-45"
          >
            {busyAction === "sync_all" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            全部同步
          </button>
        </div>
      </div>

      {/* 拓扑流图 */}
      <div className="mt-5 flex flex-col items-stretch gap-4 lg:flex-row lg:gap-0">
        {/* 左侧：国服基准节点 */}
        <div className="flex shrink-0 flex-col justify-center rounded-2xl border border-[#EAE6DF] bg-white px-5 py-4 lg:w-[216px]">
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1C1917]">
            <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
            <span>国服 · 基准</span>
          </div>
          <div className="mt-2 font-mono text-[28px] font-bold leading-none tracking-tight text-[#1C1917] tabular-nums">
            {env?.cn_info?.version || "--"}
          </div>
          <div className="mt-2 text-[11.5px] leading-relaxed text-[#A8A29E]">
            唯一基准源 · 同步到下方两渠道
          </div>
        </div>

        {/* 中间：平滑 Y 型分叉连线 */}
        <div className="hidden w-[52px] shrink-0 items-center justify-center lg:flex">
          <svg
            viewBox="0 0 52 140"
            className="h-full w-full overflow-visible"
            preserveAspectRatio="none"
            fill="none"
          >
            <path
              d="M 0 70 C 26 70, 26 33, 52 33"
              stroke="var(--accent-border)"
              strokeWidth="1.75"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d="M 0 70 C 26 70, 26 107, 52 107"
              stroke="var(--accent-border)"
              strokeWidth="1.75"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>

        {/* 右侧：两条同步目标行 */}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
          {/* WeGame 行 */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAE6DF] bg-white px-5 py-3.5">
            <div className="flex w-[156px] shrink-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FDE68A] bg-[#FFFBEB] text-[12.5px] font-bold text-[#B45309]">
                W
              </div>
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-bold text-[#1C1917]">
                  WeGame
                </div>
                <div className="truncate text-[11.5px] text-[#A8A29E]">
                  硬链接共享
                </div>
              </div>
            </div>

            <div className="grid min-w-[240px] flex-1 grid-cols-3 gap-3">
              <div>
                <div className="text-[11px] text-[#A8A29E]">下载流量</div>
                <div className="mt-0.5 font-mono text-[13px] font-bold text-[#1C1917]">
                  0 B
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#A8A29E]">额外空间</div>
                <div className="mt-0.5 font-mono text-[13px] font-bold text-[#16A34A]">
                  0 B
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#A8A29E]">状态</div>
                <div
                  className={`mt-0.5 text-[13px] font-semibold ${wegameSyncStatus.cls}`}
                >
                  {wegameSyncStatus.text}
                </div>
              </div>
            </div>

            <button
              onClick={onWeGameSync}
              disabled={isBusy || !env?.wegame_resolved}
              className="w-[116px] shrink-0 rounded-xl border border-[#E6E2DC] bg-white py-2 text-[12px] font-semibold text-[#292524] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-45"
            >
              {busyAction === "wegame_sync" ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)]" />
                  同步中
                </span>
              ) : (
                "同步到 WeGame"
              )}
            </button>
          </div>

          {/* 国际服 GP 行 */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAE6DF] bg-white px-5 py-3.5">
            <div className="flex w-[156px] shrink-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[12.5px] font-bold text-[var(--accent)]">
                G
              </div>
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-bold text-[#1C1917]">
                  国际服 GP
                </div>
                <div className="truncate text-[11.5px] text-[#A8A29E]">
                  尾部增量 · 分块复用
                </div>
              </div>
            </div>

            <div className="grid min-w-[240px] flex-1 grid-cols-3 gap-3">
              <div>
                <div className="text-[11px] text-[#A8A29E]">预计下载</div>
                <div
                  className={`mt-0.5 font-mono text-[13px] ${
                    plan?.gp
                      ? "font-bold text-[#1C1917]"
                      : "font-medium text-[#A8A29E]"
                  }`}
                >
                  {plan?.gp
                    ? fmtBytes(plan.gp.estimated_download_bytes)
                    : "扫描后可见"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#A8A29E]">节省空间</div>
                <div
                  className={`mt-0.5 font-mono text-[13px] ${
                    plan?.gp
                      ? "font-bold text-[#16A34A]"
                      : "font-medium text-[#A8A29E]"
                  }`}
                >
                  {plan?.gp
                    ? fmtBytes(plan.gp.saved_disk_bytes)
                    : "扫描后可见"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#A8A29E]">状态</div>
                <div
                  className={`mt-0.5 text-[13px] font-semibold ${gpSyncStatus.cls}`}
                >
                  {gpSyncStatus.text}
                </div>
              </div>
            </div>

            <button
              onClick={onGpSync}
              disabled={
                isBusy ||
                !env?.gp_game_resolved ||
                Boolean(plan?.gp?.version_mismatch)
              }
              className="w-[116px] shrink-0 rounded-xl border border-[#E6E2DC] bg-white py-2 text-[12px] font-semibold text-[#292524] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-45"
            >
              {busyAction === "gp_sync" ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)]" />
                  同步中
                </span>
              ) : (
                "同步到 GP"
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 底部安全声明 */}
      <div className="mt-5 flex items-center gap-2 border-t border-[#F5F3EF] pt-3.5 text-[12px] text-[#78716C]">
        <Shield className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
        <span>
          只链接纯资源（Client/Content、Saved/Resources、Engine），绝不修改游戏内存、WeGame 二进制、ACE 或活动组件
        </span>
      </div>
    </section>
  );
}
