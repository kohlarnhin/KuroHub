import React, { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertTriangle, Clock, Loader2, RefreshCw, X } from "lucide-react";
import {
  Badge,
  IOS,
  PillButton,
  Progress,
  RoleAvatar,
  Segmented,
  TINT,
  Tile,
} from "../../components/ui/ios";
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
      className="rounded-[18px] p-3.5"
      style={{ background: accent ? TINT.blue.bg : IOS.fill }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="truncate text-[12px] font-semibold"
          style={{ color: accent ? TINT.blue.label : "#8E8E93" }}
        >
          {item.name}
        </span>
        {item.unit && <span className="shrink-0 text-[11px] text-[#8E8E93]">{item.unit}</span>}
      </div>

      <div
        className="kh-num mt-1.5 truncate text-[22px] font-bold leading-tight"
        style={{ color: accent ? TINT.blue.ink : "#000" }}
      >
        {item.value_text}
      </div>
      <div className="kh-num mt-0.5 flex h-4 items-center gap-1 truncate text-[11.5px] text-[#8E8E93]">
        {countdown && (
          <>
            <Clock className="h-3 w-3 shrink-0" />
            {countdown}
          </>
        )}
      </div>

      {item.total > 0 && (
        <Progress
          className="mt-2"
          value={pct / 100}
          height={5}
          track={accent ? "rgba(0,122,255,.15)" : "#E5E5EA"}
        />
      )}
    </div>
  );
}

function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
      <span className="text-[15px] font-bold text-black">{children}</span>
      {right}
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

  const level = report?.base_stats?.level ?? role.role_level;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[84vh] w-full max-w-[820px] flex-col rounded-[28px] bg-white p-6 shadow-[0_24px_64px_rgba(0,0,0,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题 */}
        <div className="flex shrink-0 items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <RoleAvatar id={role.role_id} name={role.role_name || "?"} size={52} />
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="truncate text-[17px] font-bold text-black">
                  {role.role_name || `UID ${role.role_id}`}
                </h2>
                {level !== null && level !== undefined && (
                  <span className="kh-num shrink-0 text-[12.5px] font-semibold text-[#8E8E93]">Lv.{level}</span>
                )}
                <Badge tone={role.game_id === 2 ? "purple" : "blue"} className="shrink-0">
                  {role.game_name}
                </Badge>
              </div>
              <div className="kh-num mt-0.5 truncate text-[12.5px] text-[#8E8E93]">
                {accountLabel} · {role.server_name || "官服"} · UID {role.role_id}
                {report ? ` · 更新于 ${report.fetched_at}` : ""}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <PillButton
              variant="tinted"
              onClick={onRefresh}
              disabled={loading}
              icon={<RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />}
            >
              刷新
            </PillButton>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F2F7] text-[#8E8E93] transition-colors hover:bg-[#E8E8ED] hover:text-black"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 内容 */}
        <div className="kh-card-scroll mt-5 min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
          {loading && !report ? (
            <div className="flex flex-col items-center justify-center py-20 text-[#8E8E93]">
              <Loader2 className="h-7 w-7 animate-spin text-[#007AFF]" />
              <div className="mt-3 text-[13px]">正在拉取角色数据…</div>
            </div>
          ) : error && !report ? (
            <div className="flex flex-col items-center justify-center rounded-[22px] bg-[#FFF0EE] px-6 py-12 text-center">
              <AlertTriangle className="h-7 w-7 text-[#FF3B30]" />
              <div className="mt-2.5 text-[14px] font-semibold text-[#7A1C14]">{error}</div>
              <PillButton className="mt-4" onClick={onRefresh}>
                重试
              </PillButton>
            </div>
          ) : report ? (
            <>
              {error && (
                <div className="rounded-[14px] bg-[#FFF0EE] px-4 py-2.5 text-[13px] text-[#D7372B]">{error}</div>
              )}

              {/* 1. 实时状态 */}
              {report.daily_metrics.length > 0 && (
                <section>
                  <SectionTitle>实时状态</SectionTitle>
                  <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                    {report.daily_metrics.map((m, idx) => (
                      <MetricTile key={m.key} item={m} serverTime={report.server_time} accent={idx === 0} />
                    ))}
                  </div>
                </section>
              )}

              {/* 2. 周期挑战 */}
              {report.challenge_metrics.length > 0 && (
                <section>
                  <SectionTitle>周期挑战</SectionTitle>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {report.challenge_metrics.map((m) => (
                      <MetricTile key={m.key} item={m} serverTime={report.server_time} />
                    ))}
                  </div>
                </section>
              )}

              {/* 3. 资源获取统计 */}
              {briefing && (
                <section>
                  <SectionTitle
                    right={
                      <div className="flex flex-wrap items-center gap-2">
                        {periodBusy && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#007AFF]" />}
                        <Segmented
                          size="sm"
                          value={(["version", "month", "week"].includes(briefing.scope) ? briefing.scope : "version") as
                            | "version"
                            | "month"
                            | "week"}
                          onChange={(v) => {
                            if (!periodBusy) handleSwitchResourcePeriod(v, null);
                          }}
                          options={[
                            { value: "version", label: "按版本", disabled: periodBusy },
                            { value: "month", label: "按月", disabled: periodBusy },
                            { value: "week", label: "按周", disabled: periodBusy },
                          ]}
                        />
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
                            className="rounded-full bg-[#F2F2F7] px-3 py-1.5 text-[12px] font-semibold text-black outline-none focus:ring-2 focus:ring-[#007AFF]/30"
                          >
                            {currentPeriodOptions.map((opt) => (
                              <option key={opt.index} value={opt.index}>
                                {opt.title}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    }
                  >
                    资源获取 · {briefing.period_title}
                  </SectionTitle>

                  {periodErr && (
                    <div className="mb-2.5 rounded-[14px] bg-[#FFF0EE] px-4 py-2 text-[12.5px] text-[#D7372B]">
                      {periodErr}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-[18px] p-4" style={{ background: TINT.blue.bg }}>
                      <div className="text-[12px] font-semibold" style={{ color: TINT.blue.label }}>
                        星声
                      </div>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="kh-num text-[28px] font-extrabold leading-none" style={{ color: TINT.blue.ink }}>
                          {briefing.total_star.toLocaleString()}
                        </span>
                        <span className="kh-num text-[12.5px] font-semibold" style={{ color: TINT.blue.label }}>
                          ≈ {(briefing.total_star / 160).toFixed(1)} 抽
                        </span>
                      </div>
                    </div>
                    <div className="rounded-[18px] p-4" style={{ background: TINT.gold.bg }}>
                      <div className="text-[12px] font-semibold" style={{ color: TINT.gold.label }}>
                        贝币
                      </div>
                      <div className="kh-num mt-1 text-[28px] font-extrabold leading-none" style={{ color: TINT.gold.ink }}>
                        {briefing.total_coin.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {briefing.star_list.length > 0 && (
                    <Tile className="mt-2.5 p-4">
                      <div className="text-[12px] font-semibold text-[#8E8E93]">星声来源</div>
                      <div className="mt-2.5 grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
                        {briefing.star_list.map((src) => {
                          const share =
                            briefing.total_star > 0 ? Math.round((src.num / briefing.total_star) * 100) : 0;
                          const w = Math.max(src.num > 0 ? 6 : 0, Math.round((src.num / starMax) * 100));
                          return (
                            <div key={src.source_type}>
                              <div className="flex items-center justify-between gap-2 text-[12.5px]">
                                <span className="truncate text-[#3A3A3C]">{src.source_type}</span>
                                <span className="kh-num shrink-0 font-semibold text-black">
                                  {src.num.toLocaleString()}
                                  <span className="ml-1 text-[11px] font-normal text-[#8E8E93]">{share}%</span>
                                </span>
                              </div>
                              <Progress className="mt-1" value={w / 100} height={5} />
                            </div>
                          );
                        })}
                      </div>
                    </Tile>
                  )}

                  {briefing.copy_writing && (
                    <div className="mt-2.5 text-[12.5px] text-[#8E8E93]">“{briefing.copy_writing}”</div>
                  )}
                </section>
              )}

              {/* 4. 基础档案 */}
              {report.base_stats && (
                <section>
                  <SectionTitle>基础档案</SectionTitle>
                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                    {[
                      {
                        label: "联觉等级",
                        val: report.base_stats.level != null ? `Lv.${report.base_stats.level}` : "--",
                      },
                      {
                        label: "索拉等级",
                        val: report.base_stats.world_level != null ? `Lv.${report.base_stats.world_level}` : "--",
                      },
                      {
                        label: "活跃天数",
                        val: report.base_stats.active_days != null ? `${report.base_stats.active_days} 天` : "--",
                      },
                      {
                        label: "共鸣者",
                        val: report.base_stats.role_num != null ? `${report.base_stats.role_num} 位` : "--",
                      },
                      {
                        label: "成就",
                        val:
                          report.base_stats.achievement_count != null ? `${report.base_stats.achievement_count}` : "--",
                      },
                      {
                        label: "奇藏箱",
                        val: report.base_stats.total_chests != null ? `${report.base_stats.total_chests}` : "--",
                      },
                    ].map((it) => (
                      <Tile key={it.label} className="px-3 py-2.5">
                        <div className="truncate text-[12px] text-[#8E8E93]">{it.label}</div>
                        <div className="kh-num mt-0.5 truncate text-[17px] font-bold text-black">{it.val}</div>
                      </Tile>
                    ))}
                  </div>
                </section>
              )}

              {report.warnings.length > 0 && (
                <div className="rounded-[14px] bg-[#FFF3E3] px-4 py-2.5 text-[12.5px] text-[#7A4300]">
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
