import React, { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Coins,
  Compass,
  Loader2,
  RefreshCw,
  Sparkles,
  Swords,
  X,
} from "lucide-react";
import type {
  KuroBbsMetricItem,
  KuroBbsResourceBriefing,
  KuroBbsRole,
  KuroBbsRoleDetailReport,
} from "../../types";

interface KuroBbsRoleDetailModalProps {
  open: boolean;
  accountId: string | null;
  accountLabel: string;
  role: KuroBbsRole | null;
  report: KuroBbsRoleDetailReport | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onUpdateBriefing: (briefing: KuroBbsResourceBriefing) => void;
  onClose: () => void;
}

function fmtCountdown(refreshUnix: number, baseUnix: number): string | null {
  if (!refreshUnix || refreshUnix <= 0) return null;
  const now = baseUnix > 0 ? baseUnix : Math.floor(Date.now() / 1000);
  const diff = refreshUnix - now;
  if (diff <= 0) return null;
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return `剩 ${days}天 ${hours}时`;
  if (hours > 0) return `${hours}小时${mins}分`;
  return `${Math.max(1, mins)}分钟`;
}

function pctOf(cur: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((cur / total) * 100)));
}

function MetricTile({
  item,
  serverTime,
  accent,
}: {
  item: KuroBbsMetricItem;
  serverTime: number;
  accent?: boolean;
}) {
  const pct = pctOf(item.cur, item.total);
  const countdown = fmtCountdown(item.refresh_unix, serverTime);

  return (
    <div
      className={`rounded-2xl border p-3.5 ${
        accent
          ? "border-[#C6E1FA] bg-gradient-to-br from-white to-[#EEF7FF]"
          : "border-[#E2EEF9] bg-[#F8FBFF]/90"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12px] font-semibold text-[#3C5370]">
          {item.name}
        </span>
        {item.unit && (
          <span className="shrink-0 rounded-md bg-[#EAF4FF] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#1E68C8]">
            {item.unit}
          </span>
        )}
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="font-mono text-[20px] font-bold leading-none text-[#0E2240] tabular-nums">
          {item.value_text}
        </span>
        {countdown && (
          <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-[#5B7290]">
            <Clock className="h-3 w-3 text-[#1F74DC]" />
            {countdown}
          </span>
        )}
      </div>

      {item.total > 0 && (
        <div className="mt-2.5 h-[5px] w-full overflow-hidden rounded-full bg-[#E3EFFB]">
          <div
            className="kh-glow-bar h-full rounded-full transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  );
}

export default function KuroBbsRoleDetailModal({
  open,
  accountId,
  accountLabel,
  role,
  report,
  loading,
  error,
  onRefresh,
  onUpdateBriefing,
  onClose,
}: KuroBbsRoleDetailModalProps) {
  const [periodBusy, setPeriodBusy] = useState(false);
  const [periodErr, setPeriodErr] = useState<string | null>(null);

  const briefing = report?.resource_briefing ?? null;

  const currentPeriodOptions = useMemo(() => {
    if (!briefing) return [];
    if (briefing.scope === "month") return briefing.months;
    if (briefing.scope === "week") return briefing.weeks;
    return briefing.versions;
  }, [briefing]);

  const starMax = useMemo(() => {
    const list = briefing?.star_list ?? [];
    return Math.max(1, ...list.map((s) => s.num));
  }, [briefing]);

  if (!open || !role) return null;

  const handleSwitchResourcePeriod = async (
    scope: "version" | "month" | "week",
    periodIndex: number | null
  ) => {
    if (!accountId || !role) return;
    setPeriodBusy(true);
    setPeriodErr(null);
    try {
      const next = await invoke<KuroBbsResourceBriefing>(
        "kurobbs_fetch_wuwa_resource_period",
        {
          accountId,
          roleId: role.role_id,
          scope,
          periodIndex,
        }
      );
      onUpdateBriefing(next);
    } catch (err) {
      setPeriodErr(String(err));
    } finally {
      setPeriodBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D2144]/35 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="kh-glass-card flex max-h-[84vh] w-full max-w-[820px] flex-col rounded-[24px] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部标题 */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E5EFF9] pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#EAF4FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B68C9]">
                {role.game_name}
              </span>
              <span className="font-mono text-[11px] text-[#7D94B2]">
                {accountLabel} · {role.server_name || "官服"} · UID {role.role_id}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
              <h2 className="truncate text-[22px] font-bold text-[#0E2240]">
                {role.role_name || `UID ${role.role_id}`}
              </h2>
              {(report?.base_stats?.level ?? role.role_level) !== null && (
                <span className="rounded-md bg-[#EAF4FF] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[#1E68C8]">
                  Lv.{report?.base_stats?.level ?? role.role_level}
                </span>
              )}
              {report && (
                <span className="font-mono text-[11px] text-[#8297B2]">
                  更新于 {report.fetched_at}
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[12px] font-semibold text-[#1B68C9] transition hover:border-[#8DC0F5] hover:bg-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              手动刷新
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-[#6B819E] transition hover:bg-[#EAF4FF] hover:text-[#0F1F38]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 内容滚动区（仅悬停显示细滚动条） */}
        <div className="kh-card-scroll mt-4 min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
          {loading && !report ? (
            <div className="flex flex-col items-center justify-center py-20 text-[#5B7290]">
              <Loader2 className="h-7 w-7 animate-spin text-[#1F74DC]" />
              <div className="mt-3 text-[13px] font-medium">
                正在按需请求库街区拉取该角色的实时状态、周期挑战与版本资源...
              </div>
            </div>
          ) : error && !report ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50/80 px-6 py-12 text-center text-rose-700">
              <AlertTriangle className="h-7 w-7 text-rose-500" />
              <div className="mt-2.5 text-[13.5px] font-semibold">{error}</div>
              <button
                type="button"
                onClick={onRefresh}
                className="kh-azure-btn mt-4 rounded-xl px-4 py-1.5 text-[12px] font-semibold"
              >
                重试
              </button>
            </div>
          ) : report ? (
            <>
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-[12px] text-rose-700">
                  {error}
                </div>
              )}

              {/* 1. 实时状态（结晶波片 / 血清 / 活跃度 / 先约电台 / 宿舍委托） */}
              {report.daily_metrics.length > 0 && (
                <section>
                  <div className="mb-2.5 flex items-center gap-1.5 text-[13px] font-bold text-[#0E2240]">
                    <Sparkles className="h-4 w-4 text-[#1F74DC]" />
                    <span>实时状态与日常</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    {report.daily_metrics.map((m, idx) => (
                      <MetricTile
                        key={m.key}
                        item={m}
                        serverTime={report.server_time}
                        accent={idx === 0}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* 2. 周期挑战（深塔 / 海墟 / 周本 / 囚笼 / 历战映射 / 纷争战区 / 诺曼） */}
              {report.challenge_metrics.length > 0 && (
                <section>
                  <div className="mb-2.5 flex items-center gap-1.5 text-[13px] font-bold text-[#0E2240]">
                    <Swords className="h-4 w-4 text-[#1F74DC]" />
                    <span>周期挑战进度</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {report.challenge_metrics.map((m) => (
                      <MetricTile
                        key={m.key}
                        item={m}
                        serverTime={report.server_time}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* 3. 鸣潮版本/月/周资源获取简报 */}
              {briefing && (
                <section className="rounded-2xl border border-[#D8E9FA] bg-[#F7FBFF]/90 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#0E2240]">
                      <BarChart3 className="h-4 w-4 text-[#1F74DC]" />
                      <span>资源获取统计 · {briefing.period_title}</span>
                      {periodBusy && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1F74DC]" />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center rounded-full border border-[#CCE2FA] bg-white p-0.5 text-[11.5px]">
                        {(
                          [
                            { id: "version", label: "按版本" },
                            { id: "month", label: "按月" },
                            { id: "week", label: "按周" },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            disabled={periodBusy}
                            onClick={() =>
                              handleSwitchResourcePeriod(tab.id, null)
                            }
                            className={`rounded-full px-2.5 py-0.5 transition ${
                              briefing.scope === tab.id
                                ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white"
                                : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      {currentPeriodOptions.length > 1 && (
                        <select
                          value={briefing.period_index}
                          disabled={periodBusy}
                          onChange={(e) =>
                            handleSwitchResourcePeriod(
                              briefing.scope as "version" | "month" | "week",
                              Number(e.target.value)
                            )
                          }
                          className="rounded-lg border border-[#CBE0F7] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#0F1F38] outline-none focus:border-[#1F74DC]"
                        >
                          {currentPeriodOptions.map((opt) => (
                            <option key={opt.index} value={opt.index}>
                              {opt.title}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  {periodErr && (
                    <div className="mt-2 rounded-lg bg-rose-50 px-3 py-1.5 text-[11.5px] text-rose-600">
                      {periodErr}
                    </div>
                  )}

                  {/* 星声 + 贝币核心汇总 */}
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[#CBE0F7] bg-white p-3.5">
                      <div className="text-[11px] font-medium text-[#6B819E]">
                        累计获取星声
                      </div>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="font-mono text-[24px] font-bold leading-none text-[#1A65C6] tabular-nums">
                          {briefing.total_star.toLocaleString()}
                        </span>
                        <span className="font-mono text-[11.5px] font-semibold text-[#5B7290]">
                          ≈ {(briefing.total_star / 160).toFixed(1)} 抽
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E2EEF9] bg-white p-3.5">
                      <div className="flex items-center gap-1 text-[11px] font-medium text-[#6B819E]">
                        <Coins className="h-3.5 w-3.5 text-[#D49A2A]" />
                        累计获取贝币
                      </div>
                      <div className="mt-1 font-mono text-[24px] font-bold leading-none text-[#0E2240] tabular-nums">
                        {briefing.total_coin.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* 星声来源条形明细 */}
                  {briefing.star_list.length > 0 && (
                    <div className="mt-3.5 space-y-2">
                      <div className="text-[11.5px] font-semibold text-[#4E6684]">
                        星声获取来源分布
                      </div>
                      <div className="grid grid-cols-1 gap-x-5 gap-y-2 sm:grid-cols-2">
                        {briefing.star_list.map((src) => {
                          const share =
                            briefing.total_star > 0
                              ? Math.round((src.num / briefing.total_star) * 100)
                              : 0;
                          const w = Math.max(
                            src.num > 0 ? 6 : 0,
                            Math.round((src.num / starMax) * 100)
                          );
                          return (
                            <div key={src.source_type}>
                              <div className="flex items-center justify-between text-[11.5px]">
                                <span className="text-[#3C5370]">
                                  {src.source_type}
                                </span>
                                <span className="font-mono font-semibold text-[#0F1F38] tabular-nums">
                                  {src.num.toLocaleString()}{" "}
                                  <span className="text-[10.5px] font-normal text-[#7D94B2]">
                                    ({share}%)
                                  </span>
                                </span>
                              </div>
                              <div className="mt-1 h-[5px] w-full overflow-hidden rounded-full bg-[#E3EFFB]">
                                <div
                                  className="kh-glow-bar h-full rounded-full"
                                  style={{ width: `${w}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {briefing.copy_writing && (
                    <div className="mt-3 text-[11.5px] italic text-[#6B819E]">
                      “{briefing.copy_writing}”
                    </div>
                  )}
                </section>
              )}

              {/* 4. 鸣潮账号基础档案 */}
              {report.base_stats && (
                <section>
                  <div className="mb-2.5 flex items-center gap-1.5 text-[13px] font-bold text-[#0E2240]">
                    <Compass className="h-4 w-4 text-[#1F74DC]" />
                    <span>角色基础档案</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                    {[
                      {
                        label: "联觉等级",
                        val:
                          report.base_stats.level != null
                            ? `Lv.${report.base_stats.level}`
                            : "--",
                      },
                      {
                        label: "索拉等级",
                        val:
                          report.base_stats.world_level != null
                            ? `Lv.${report.base_stats.world_level}`
                            : "--",
                      },
                      {
                        label: "活跃天数",
                        val:
                          report.base_stats.active_days != null
                            ? `${report.base_stats.active_days} 天`
                            : "--",
                      },
                      {
                        label: "共鸣者",
                        val:
                          report.base_stats.role_num != null
                            ? `${report.base_stats.role_num} 位`
                            : "--",
                      },
                      {
                        label: "达成成就",
                        val:
                          report.base_stats.achievement_count != null
                            ? `${report.base_stats.achievement_count}`
                            : "--",
                      },
                      {
                        label: "奇藏箱",
                        val:
                          report.base_stats.total_chests != null
                            ? `${report.base_stats.total_chests}`
                            : "--",
                      },
                    ].map((it) => (
                      <div
                        key={it.label}
                        className="rounded-xl border border-[#E2EEF9] bg-[#F8FBFF]/90 px-3 py-2 text-center"
                      >
                        <div className="text-[10.5px] text-[#7D94B2]">
                          {it.label}
                        </div>
                        <div className="mt-0.5 font-mono text-[14px] font-bold text-[#0F1F38] tabular-nums">
                          {it.val}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {report.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/85 px-3.5 py-2 text-[11.5px] text-amber-800">
                  {report.warnings.join("；")}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
