import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Coins,
  ExternalLink,
  History,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import type {
  ResourceBundleTotals,
  ResourceCategoryGroup,
  VersionResourcesResponse,
  VersionResourceSummary,
} from "../../types";

type SpendTier = "f2p" | "monthly" | "monthly_bp";
type ViewTab = "detail" | "history";

interface VersionResourcesModalProps {
  open: boolean;
  currentVersionCode?: string;
  currentVersionName?: string;
  onClose: () => void;
}

function fmtPulls(n: number): string {
  return Number.isFinite(n) ? n.toFixed(1) : "0.0";
}

function fmtDiffPulls(a: number, b: number): string {
  const diff = Math.round((a - b) * 10) / 10;
  return diff >= 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1);
}

function channelLabel(ch: string): string {
  switch (ch) {
    case "jsdelivr":
    case "fastly_jsdelivr":
      return "国内加速镜像";
    case "github_raw":
      return "GitHub 云端";
    case "google_sheets":
      return "社区原表直连";
    case "cache":
      return "本地缓存";
    case "bundled":
      return "内置同步快照";
    default:
      return "社区同步";
  }
}

function versionDisplayTitle(
  v: VersionResourceSummary,
  liveVerCode?: string,
  liveVerName?: string
): string {
  if (liveVerCode && v.version_code === liveVerCode && liveVerName?.trim()) {
    return liveVerName.trim();
  }
  return v.title_zh || v.title_en || "";
}

function itemCharPulls(astrites: number, radiant: number): number {
  return Math.round((astrites / 160 + radiant) * 10) / 10;
}

function RewardBadges({
  astrites,
  radiant,
  forging,
  lustrous,
}: {
  astrites: number;
  radiant: number;
  forging: number;
  lustrous: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5 font-mono text-[11px]">
      {astrites > 0 && (
        <span className="rounded-md bg-[#EAF4FF] px-2 py-0.5 font-semibold text-[#1A65C6] tabular-nums">
          {astrites.toLocaleString()} 星声
        </span>
      )}
      {radiant > 0 && (
        <span className="rounded-md bg-[#FFF4DC] px-2 py-0.5 font-semibold text-[#B56E0C] tabular-nums">
          {radiant} 浮金
        </span>
      )}
      {forging > 0 && (
        <span className="rounded-md bg-[#EFEAFF] px-2 py-0.5 font-semibold text-[#6442C2] tabular-nums">
          {forging} 铸潮
        </span>
      )}
      {lustrous > 0 && (
        <span className="rounded-md bg-[#E9F7F2] px-2 py-0.5 font-semibold text-[#17825A] tabular-nums">
          {lustrous} 唤声
        </span>
      )}
    </div>
  );
}

function getTierTotals(
  v: VersionResourceSummary,
  tier: SpendTier,
  includePermanent: boolean
): ResourceBundleTotals {
  if (includePermanent) {
    if (tier === "monthly") return v.totals.monthly;
    if (tier === "monthly_bp") return v.totals.monthly_bp;
    return v.totals.f2p;
  }
  if (tier === "monthly") return v.totals.monthly_without_permanent;
  if (tier === "monthly_bp") return v.totals.monthly_bp_without_permanent;
  return v.totals.f2p_without_permanent;
}

const CAT_COLORS: Record<string, { bar: string; dot: string; badge: string }> = {
  recurring: {
    bar: "bg-[#1F74DC]",
    dot: "bg-[#1F74DC]",
    badge: "bg-[#EAF4FF] text-[#1A65C6]",
  },
  events: {
    bar: "bg-[#38A8F0]",
    dot: "bg-[#38A8F0]",
    badge: "bg-[#E6F6FF] text-[#1474C4]",
  },
  permanent: {
    bar: "bg-[#22A87D]",
    dot: "bg-[#22A87D]",
    badge: "bg-[#E7F8F1] text-[#16855E]",
  },
  mail: {
    bar: "bg-[#7C6CE6]",
    dot: "bg-[#7C6CE6]",
    badge: "bg-[#F0EEFF] text-[#5B48C4]",
  },
};

export default function VersionResourcesModal({
  open,
  currentVersionCode,
  currentVersionName,
  onClose,
}: VersionResourcesModalProps) {
  const [resp, setResp] = useState<VersionResourcesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedVerCode, setSelectedVerCode] = useState<string>("");
  const [tier, setTier] = useState<SpendTier>("f2p");
  const [includePermanent, setIncludePermanent] = useState<boolean>(true);
  const [viewTab, setViewTab] = useState<ViewTab>("detail");
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});

  const fetchData = useCallback(async (forceRefresh: boolean) => {
    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await invoke<VersionResourcesResponse>(
        "get_wuwa_version_resources",
        { forceRefresh }
      );
      setResp(data);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (!resp && !loading) {
      fetchData(false);
    }
  }, [open, resp, loading, fetchData]);

  // 初次加载后默认选中当前官方版本（匹配不到则自动选最新版本）
  useEffect(() => {
    const list = resp?.dataset.versions;
    if (!list || list.length === 0) return;
    if (selectedVerCode && list.some((v) => v.version_code === selectedVerCode)) {
      return;
    }
    const matched =
      currentVersionCode &&
      list.find((v) => v.version_code === currentVersionCode.trim());
    setSelectedVerCode(matched ? matched.version_code : list[0].version_code);
  }, [resp, currentVersionCode, selectedVerCode]);

  const versions = resp?.dataset.versions ?? [];

  const activeVersion = useMemo(() => {
    if (versions.length === 0) return null;
    return (
      versions.find((v) => v.version_code === selectedVerCode) ?? versions[0]
    );
  }, [versions, selectedVerCode]);

  const historyStats = useMemo(() => {
    if (versions.length === 0) {
      return { maxPulls: 1, avgF2p: 0, avgMonthly: 0, avgMonthlyBp: 0 };
    }
    let maxP = 1;
    let sumF2p = 0;
    let sumMonthly = 0;
    let sumBp = 0;
    for (const v of versions) {
      const f = getTierTotals(v, "f2p", includePermanent).limited_char_pulls;
      const m = getTierTotals(v, "monthly", includePermanent).limited_char_pulls;
      const b = getTierTotals(v, "monthly_bp", includePermanent).limited_char_pulls;
      if (b > maxP) maxP = b;
      sumF2p += f;
      sumMonthly += m;
      sumBp += b;
    }
    return {
      maxPulls: maxP,
      avgF2p: sumF2p / versions.length,
      avgMonthly: sumMonthly / versions.length,
      avgMonthlyBp: sumBp / versions.length,
    };
  }, [versions, includePermanent]);

  const toggleCatCollapse = (key: string) => {
    setCollapsedCats((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (!open) return null;

  const f2pT = activeVersion
    ? getTierTotals(activeVersion, "f2p", includePermanent)
    : null;
  const monthlyT = activeVersion
    ? getTierTotals(activeVersion, "monthly", includePermanent)
    : null;
  const monthlyBpT = activeVersion
    ? getTierTotals(activeVersion, "monthly_bp", includePermanent)
    : null;
  const activeTotals = activeVersion
    ? getTierTotals(activeVersion, tier, includePermanent)
    : null;

  const activeTitle = activeVersion
    ? versionDisplayTitle(activeVersion, currentVersionCode, currentVersionName)
    : "";

  const paidExtraPulls = activeVersion
    ? (tier === "monthly"
        ? activeVersion.paid_addons.lunite_subscription.limited_char_pulls
        : tier === "monthly_bp"
          ? activeVersion.paid_addons.lunite_subscription.limited_char_pulls +
            activeVersion.paid_addons.pioneer_podcast.limited_char_pulls
          : 0)
    : 0;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#09152E]/50 p-4 backdrop-blur-[4px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[86vh] w-full max-w-[960px] flex-col overflow-hidden rounded-[24px] border border-white/85 bg-[#F8FBFF]/96 shadow-[0_24px_70px_rgba(6,18,44,0.42)] backdrop-blur-2xl"
      >
        {/* 顶部栏 */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#E3EEF9] bg-white/85 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF4FF] px-2.5 py-0.5 text-[11px] font-bold text-[#1B68C9]">
                <Coins className="h-3 w-3" />
                鸣潮整版本抽数汇总
              </span>
              {activeVersion && (
                <span className="rounded-full border border-[#D4E6FA] bg-[#F4F9FF] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#3C5370]">
                  整期 {activeVersion.total_days} 天 · 默认全勤
                </span>
              )}
              {activeVersion?.is_wip && (
                <span className="rounded-full bg-[#FFF3DC] px-2.5 py-0.5 text-[11px] font-semibold text-[#A86910]">
                  社区持续更新中 WIP
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
              <h2 className="truncate text-[20px] font-bold text-[#0E2240]">
                {activeVersion
                  ? `v${activeVersion.version_code}${activeTitle ? ` · ${activeTitle}` : ""}`
                  : "版本资源汇总"}
              </h2>

              {versions.length > 1 && viewTab === "detail" && (
                <select
                  value={activeVersion?.version_code ?? ""}
                  onChange={(e) => setSelectedVerCode(e.target.value)}
                  className="max-w-[290px] truncate rounded-xl border border-[#CBE0F7] bg-white px-2.5 py-1 font-mono text-[12px] font-semibold text-[#1B57A8] outline-none transition focus:border-[#1F74DC]"
                  title="切换查看开服 1.0 至最新版本的历史数据"
                >
                  {versions.map((v) => {
                    const t = versionDisplayTitle(
                      v,
                      currentVersionCode,
                      currentVersionName
                    );
                    const isLive =
                      Boolean(currentVersionCode) &&
                      v.version_code === currentVersionCode;
                    return (
                      <option key={v.version_code} value={v.version_code}>
                        v{v.version_code}
                        {isLive ? " [当前]" : ""}
                        {v.is_wip ? " (WIP)" : ""}
                        {t ? ` · ${t}` : ""}（{v.total_days}天）
                      </option>
                    );
                  })}
                </select>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* 视图切换：单版本明细 vs 1.0~最新历史总览 */}
            <div className="inline-flex items-center rounded-xl border border-[#CCE2FA] bg-[#F2F8FF] p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() => setViewTab("detail")}
                className={`inline-flex items-center gap-1 rounded-[10px] px-3 py-1 transition ${
                  viewTab === "detail"
                    ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                    : "font-medium text-[#526A88] hover:text-[#0F1F38]"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                版本明细
              </button>
              <button
                type="button"
                onClick={() => setViewTab("history")}
                className={`inline-flex items-center gap-1 rounded-[10px] px-3 py-1 transition ${
                  viewTab === "history"
                    ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                    : "font-medium text-[#526A88] hover:text-[#0F1F38]"
                }`}
              >
                <History className="h-3.5 w-3.5" />
                历代对比 ({versions.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => fetchData(true)}
              disabled={loading || refreshing}
              className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-semibold text-[#1B68C9] transition hover:border-[#8DC0F5] hover:bg-white disabled:opacity-50"
              title="强制从云端重新同步最新社区统计"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              刷新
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

        {/* 主体滚动区 */}
        <div className="kh-card-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {resp?.fetch_warning && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-[12px] text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>{resp.fetch_warning}</span>
            </div>
          )}

          {loading && !resp ? (
            <div className="flex flex-col items-center justify-center py-24 text-[#5B7290]">
              <Loader2 className="h-7 w-7 animate-spin text-[#1F74DC]" />
              <div className="mt-3 text-[13px] font-medium">
                正在同步鸣潮全版本资源统计（v1.0 ~ 最新）...
              </div>
            </div>
          ) : error && !resp ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50/85 px-6 py-14 text-center text-rose-700">
              <AlertTriangle className="h-7 w-7 text-rose-500" />
              <div className="mt-2.5 text-[13.5px] font-semibold">{error}</div>
              <button
                type="button"
                onClick={() => fetchData(true)}
                className="kh-azure-btn mt-4 rounded-xl px-4 py-1.5 text-[12px] font-semibold"
              >
                重试同步
              </button>
            </div>
          ) : viewTab === "detail" &&
            activeVersion &&
            f2pT &&
            monthlyT &&
            monthlyBpT &&
            activeTotals ? (
            <>
              {/* 顶部开关说明条 */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5B7290]">
                <span>
                  统计口径为整个版本完整周期全勤可获取总量（包含未开启与已结束活动），点击下方档位卡可联动明细。
                </span>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#D4E6FA] bg-white px-3 py-1 text-[11.5px] font-semibold text-[#2E486B] select-none">
                  <input
                    type="checkbox"
                    checked={includePermanent}
                    onChange={(e) => setIncludePermanent(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#1F74DC]"
                  />
                  含新增常驻 / 新图探索
                </label>
              </div>

              {/* 三档并排对比卡：0 氪 vs 小月卡 vs 小月卡 + 大月卡（一眼看清差距） */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {(
                  [
                    {
                      id: "f2p" as const,
                      title: "0 氪（零氪全勤）",
                      badge: "零氪基准",
                      badgeCls: "bg-[#EDF4FC] text-[#4C6584]",
                      totals: f2pT,
                      subline: `含武器球限定总计 ${fmtPulls(f2pT.limited_total_pulls)} 抽`,
                    },
                    {
                      id: "monthly" as const,
                      title: "小月卡（月相观测）",
                      badge: `比 0 氪 ${fmtDiffPulls(monthlyT.limited_char_pulls, f2pT.limited_char_pulls)} 抽`,
                      badgeCls: "bg-[#E5F7F0] text-[#148259]",
                      totals: monthlyT,
                      subline: `小月卡增量 +${activeVersion.paid_addons.lunite_subscription.astrites.toLocaleString()} 星声`,
                    },
                    {
                      id: "monthly_bp" as const,
                      title: "小月卡 + 大月卡",
                      badge: `比 0 氪 ${fmtDiffPulls(monthlyBpT.limited_char_pulls, f2pT.limited_char_pulls)} 抽`,
                      badgeCls: "bg-[#FFF3DC] text-[#A86910]",
                      totals: monthlyBpT,
                      subline: `比小月卡再 ${fmtDiffPulls(monthlyBpT.limited_char_pulls, monthlyT.limited_char_pulls)} 抽（+${activeVersion.paid_addons.pioneer_podcast.astrites}星声/+${activeVersion.paid_addons.pioneer_podcast.radiant_tide}金/+${activeVersion.paid_addons.pioneer_podcast.lustrous_tide}蓝）`,
                    },
                  ] as const
                ).map((card) => {
                  const selected = tier === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setTier(card.id)}
                      className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                        selected
                          ? "border-[#2B82E6] bg-gradient-to-br from-white via-[#F5FAFF] to-[#E6F3FF] shadow-[0_8px_24px_rgba(31,116,220,0.14)] ring-1 ring-[#2B82E6]/35"
                          : "border-[#DCEBFA] bg-white/90 hover:border-[#9EC9F5] hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-bold text-[#0E2240]">
                          {card.title}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold ${card.badgeCls}`}
                        >
                          {card.badge}
                        </span>
                      </div>

                      <div className="mt-3 flex items-baseline gap-2">
                        <span
                          className={`font-mono text-[30px] font-extrabold leading-none tabular-nums ${
                            selected ? "text-[#1662C4]" : "text-[#0F2445]"
                          }`}
                        >
                          {fmtPulls(card.totals.limited_char_pulls)}
                        </span>
                        <span className="text-[12.5px] font-semibold text-[#5B7290]">
                          限定角色抽
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#4C6484]">
                        <span className="rounded bg-[#F0F6FD] px-1.5 py-0.5 tabular-nums">
                          {card.totals.astrites.toLocaleString()} 星声
                        </span>
                        <span className="rounded bg-[#FFF7E6] px-1.5 py-0.5 text-[#A5660D] tabular-nums">
                          {card.totals.radiant_tide} 浮金
                        </span>
                        <span className="rounded bg-[#F3EFFF] px-1.5 py-0.5 text-[#6142BD] tabular-nums">
                          {card.totals.forging_tide} 铸潮
                        </span>
                        <span className="rounded bg-[#ECF8F3] px-1.5 py-0.5 text-[#17805A] tabular-nums">
                          {card.totals.lustrous_tide} 唤声
                        </span>
                      </div>

                      <div className="mt-2.5 truncate border-t border-[#E6F0FA] pt-2 text-[11px] text-[#6E84A2]">
                        {card.subline}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 资源构成占比条 */}
              <div className="rounded-2xl border border-[#DCEBFA] bg-white/90 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-[#0E2240]">
                    <BarChart3 className="h-4 w-4 text-[#1F74DC]" />
                    <span>
                      当前档位构成分布（总计{" "}
                      <span className="font-mono text-[#1A65C6]">
                        {fmtPulls(activeTotals.limited_char_pulls)}
                      </span>{" "}
                      限定角色抽 ·{" "}
                      <span className="font-mono text-[#6442C2]">
                        {activeTotals.forging_tide}
                      </span>{" "}
                      武器抽 ·{" "}
                      <span className="font-mono text-[#17825A]">
                        {activeTotals.lustrous_tide}
                      </span>{" "}
                      常驻抽）
                    </span>
                  </div>
                </div>

                {/* 堆叠进度条 */}
                {(() => {
                  const segments: {
                    key: string;
                    label: string;
                    pulls: number;
                    barCls: string;
                    dotCls: string;
                  }[] = [];
                  for (const cat of activeVersion.categories) {
                    if (cat.is_permanent && !includePermanent) continue;
                    if (cat.limited_char_pulls <= 0) continue;
                    const theme = CAT_COLORS[cat.key] || CAT_COLORS.recurring;
                    segments.push({
                      key: cat.key,
                      label: cat.title,
                      pulls: cat.limited_char_pulls,
                      barCls: theme.bar,
                      dotCls: theme.dot,
                    });
                  }
                  if (paidExtraPulls > 0) {
                    segments.push({
                      key: "paid",
                      label: tier === "monthly" ? "小月卡" : "大小月卡",
                      pulls: Math.round(paidExtraPulls * 10) / 10,
                      barCls: "bg-[#F0A030]",
                      dotCls: "bg-[#F0A030]",
                    });
                  }
                  const denom = Math.max(
                    1,
                    segments.reduce((s, x) => s + x.pulls, 0)
                  );
                  return (
                    <>
                      <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#EAF2FA]">
                        {segments.map((seg) => (
                          <div
                            key={seg.key}
                            style={{ width: `${(seg.pulls / denom) * 100}%` }}
                            className={`h-full transition-all duration-300 ${seg.barCls}`}
                            title={`${seg.label}：${fmtPulls(seg.pulls)} 抽`}
                          />
                        ))}
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-[#4E6684]">
                        {segments.map((seg) => (
                          <span
                            key={seg.key}
                            className="inline-flex items-center gap-1.5"
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${seg.dotCls}`}
                            />
                            <span>{seg.label}</span>
                            <span className="font-mono font-bold text-[#0F1F38] tabular-nums">
                              {fmtPulls(seg.pulls)} 抽
                            </span>
                            <span className="font-mono text-[10.5px] text-[#7D94B2]">
                              ({Math.round((seg.pulls / denom) * 100)}%)
                            </span>
                          </span>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* 付费月卡/电台明细（仅选中月卡/大小月卡时高亮展示） */}
              {tier !== "f2p" && (
                <div className="rounded-2xl border border-[#F5DCB1] bg-[#FFFDF7] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#8E570A]">
                      <Sparkles className="h-4 w-4 text-[#D48A1E]" />
                      <span>
                        {tier === "monthly"
                          ? "小月卡增量明细"
                          : "小月卡 + 大月卡增量明细"}
                      </span>
                    </div>
                    <span className="font-mono text-[12px] font-bold text-[#A5660D]">
                      +{fmtPulls(paidExtraPulls)} 限定角色抽
                    </span>
                  </div>

                  <div className="mt-2.5 divide-y divide-[#F6E9D0]">
                    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div>
                        <div className="text-[12.5px] font-semibold text-[#0F1F38]">
                          {activeVersion.paid_addons.lunite_subscription.name}
                        </div>
                        {activeVersion.paid_addons.lunite_subscription.note && (
                          <div className="text-[11px] text-[#7D8FA8]">
                            {activeVersion.paid_addons.lunite_subscription.note}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <RewardBadges
                          astrites={
                            activeVersion.paid_addons.lunite_subscription
                              .astrites
                          }
                          radiant={
                            activeVersion.paid_addons.lunite_subscription
                              .radiant_tide
                          }
                          forging={
                            activeVersion.paid_addons.lunite_subscription
                              .forging_tide
                          }
                          lustrous={
                            activeVersion.paid_addons.lunite_subscription
                              .lustrous_tide
                          }
                        />
                        <span className="w-16 text-right font-mono text-[12px] font-bold text-[#A5660D] tabular-nums">
                          +
                          {fmtPulls(
                            activeVersion.paid_addons.lunite_subscription
                              .limited_char_pulls
                          )}{" "}
                          抽
                        </span>
                      </div>
                    </div>

                    {tier === "monthly_bp" && (
                      <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div>
                          <div className="text-[12.5px] font-semibold text-[#0F1F38]">
                            {activeVersion.paid_addons.pioneer_podcast.name}
                          </div>
                          {activeVersion.paid_addons.pioneer_podcast.note && (
                            <div className="text-[11px] text-[#7D8FA8]">
                              {activeVersion.paid_addons.pioneer_podcast.note}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <RewardBadges
                            astrites={
                              activeVersion.paid_addons.pioneer_podcast.astrites
                            }
                            radiant={
                              activeVersion.paid_addons.pioneer_podcast
                                .radiant_tide
                            }
                            forging={
                              activeVersion.paid_addons.pioneer_podcast
                                .forging_tide
                            }
                            lustrous={
                              activeVersion.paid_addons.pioneer_podcast
                                .lustrous_tide
                            }
                          />
                          <span className="w-16 text-right font-mono text-[12px] font-bold text-[#A5660D] tabular-nums">
                            +
                            {fmtPulls(
                              activeVersion.paid_addons.pioneer_podcast
                                .limited_char_pulls
                            )}{" "}
                            抽
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 4 大分类完整明细 */}
              <div className="space-y-3">
                {activeVersion.categories.map((cat: ResourceCategoryGroup) => {
                  const collapsed = Boolean(collapsedCats[cat.key]);
                  const excludedByToggle =
                    cat.is_permanent && !includePermanent;
                  const theme = CAT_COLORS[cat.key] || CAT_COLORS.recurring;

                  return (
                    <div
                      key={cat.key}
                      className={`rounded-2xl border bg-white/95 transition ${
                        excludedByToggle
                          ? "border-[#E3ECF5] opacity-55"
                          : "border-[#DCEBFA]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleCatCollapse(cat.key)}
                        className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-[#F5FAFF]"
                      >
                        <div className="flex items-center gap-2">
                          {collapsed ? (
                            <ChevronRight className="h-4 w-4 text-[#6B819E]" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-[#6B819E]" />
                          )}
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${theme.dot}`}
                          />
                          <span className="text-[13.5px] font-bold text-[#0E2240]">
                            {cat.title}
                          </span>
                          <span className="font-mono text-[11px] text-[#7D94B2]">
                            {cat.items.length} 项
                          </span>
                          {excludedByToggle && (
                            <span className="rounded-full bg-[#EEF3F9] px-2 py-0.5 text-[10.5px] font-semibold text-[#6E84A2]">
                              未计入上方总计
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <RewardBadges
                            astrites={cat.astrites}
                            radiant={cat.radiant_tide}
                            forging={cat.forging_tide}
                            lustrous={cat.lustrous_tide}
                          />
                          <span
                            className={`w-16 rounded-lg px-2 py-0.5 text-right font-mono text-[12px] font-bold tabular-nums ${theme.badge}`}
                          >
                            {fmtPulls(cat.limited_char_pulls)} 抽
                          </span>
                        </div>
                      </button>

                      {!collapsed && (
                        <div className="divide-y divide-[#EDF4FC] border-t border-[#EBF3FB] px-4">
                          {cat.items.length === 0 ? (
                            <div className="py-4 text-center text-[12px] text-[#8396B0]">
                              本版本该分类暂无额外资源条目
                            </div>
                          ) : (
                            cat.items.map((it, idx) => {
                              const pulls = itemCharPulls(
                                it.astrites,
                                it.radiant_tide
                              );
                              return (
                                <div
                                  key={`${cat.key}-${idx}-${it.raw_name}`}
                                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                                >
                                  <div className="min-w-0 flex-1 pr-2">
                                    <div className="truncate text-[12.5px] font-semibold text-[#152B4A]">
                                      {it.name}
                                    </div>
                                    {it.note && (
                                      <div className="mt-0.5 text-[11px] text-[#7D94B2]">
                                        {it.note}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex shrink-0 items-center gap-3">
                                    <RewardBadges
                                      astrites={it.astrites}
                                      radiant={it.radiant_tide}
                                      forging={it.forging_tide}
                                      lustrous={it.lustrous_tide}
                                    />
                                    <span className="w-16 text-right font-mono text-[11.5px] font-semibold text-[#4E6684] tabular-nums">
                                      {pulls > 0
                                        ? `${fmtPulls(pulls)} 抽`
                                        : "—"}
                                    </span>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : viewTab === "history" && versions.length > 0 ? (
            /* ==================== 历代版本对比视图（1.0 ~ 最新） ==================== */
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCEBFA] bg-white/95 px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px]">
                  <span className="font-bold text-[#0E2240]">
                    已收录 v{versions[versions.length - 1].version_code} ~ v
                    {versions[0].version_code}（共 {versions.length} 个版本）
                  </span>
                  <span className="text-[#5B7290]">
                    历代均值：0 氪{" "}
                    <strong className="font-mono text-[#1A65C6]">
                      {fmtPulls(historyStats.avgF2p)}
                    </strong>{" "}
                    · 小月卡{" "}
                    <strong className="font-mono text-[#148259]">
                      {fmtPulls(historyStats.avgMonthly)}
                    </strong>{" "}
                    · 大小月卡{" "}
                    <strong className="font-mono text-[#A86910]">
                      {fmtPulls(historyStats.avgMonthlyBp)}
                    </strong>{" "}
                    抽
                  </span>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#D4E6FA] bg-[#F7FBFF] px-3 py-1 text-[11.5px] font-semibold text-[#2E486B] select-none">
                  <input
                    type="checkbox"
                    checked={includePermanent}
                    onChange={(e) => setIncludePermanent(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#1F74DC]"
                  />
                  含新增常驻 / 新图探索
                </label>
              </div>

              <div className="overflow-hidden rounded-2xl border border-[#DCEBFA] bg-white/95">
                {/* 表头 */}
                <div className="grid grid-cols-[155px_1fr_82px_82px_88px_72px] items-center gap-2 border-b border-[#E5EFF9] bg-[#F4F9FF] px-4 py-2.5 text-[11px] font-bold text-[#5B7290]">
                  <span>版本（点击看明细）</span>
                  <span className="flex items-center gap-3">
                    <span>三档限定角色抽对比</span>
                    <span className="inline-flex items-center gap-1 font-normal text-[#7D94B2]">
                      <span className="h-2 w-2 rounded-full bg-[#1F74DC]" />
                      0氪
                      <span className="ml-1.5 h-2 w-2 rounded-full bg-[#2AB08A]" />
                      小月卡
                      <span className="ml-1.5 h-2 w-2 rounded-full bg-[#F0A030]" />
                      +大月卡
                    </span>
                  </span>
                  <span className="text-right">0 氪</span>
                  <span className="text-right">小月卡</span>
                  <span className="text-right">大小月卡</span>
                  <span className="text-right">武 / 蓝</span>
                </div>

                <div className="divide-y divide-[#EDF4FC]">
                  {versions.map((v) => {
                    const f = getTierTotals(v, "f2p", includePermanent);
                    const m = getTierTotals(v, "monthly", includePermanent);
                    const b = getTierTotals(v, "monthly_bp", includePermanent);
                    const isLive =
                      Boolean(currentVersionCode) &&
                      v.version_code === currentVersionCode;
                    const isSelected =
                      activeVersion?.version_code === v.version_code;
                    const title = versionDisplayTitle(
                      v,
                      currentVersionCode,
                      currentVersionName
                    );

                    const fW = (f.limited_char_pulls / historyStats.maxPulls) * 100;
                    const mDeltaW =
                      (Math.max(0, m.limited_char_pulls - f.limited_char_pulls) /
                        historyStats.maxPulls) *
                      100;
                    const bDeltaW =
                      (Math.max(0, b.limited_char_pulls - m.limited_char_pulls) /
                        historyStats.maxPulls) *
                      100;

                    return (
                      <button
                        key={v.version_code}
                        type="button"
                        onClick={() => {
                          setSelectedVerCode(v.version_code);
                          setViewTab("detail");
                        }}
                        className={`grid w-full grid-cols-[155px_1fr_82px_82px_88px_72px] items-center gap-2 px-4 py-2.5 text-left transition hover:bg-[#F3F9FF] ${
                          isSelected ? "bg-[#EEF6FF]/75" : ""
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[13px] font-bold text-[#0E2240]">
                              v{v.version_code}
                            </span>
                            {isLive && (
                              <span className="rounded bg-[#1F74DC] px-1.5 py-0.2 text-[9.5px] font-bold text-white">
                                当前
                              </span>
                            )}
                            {v.is_wip && (
                              <span className="rounded bg-[#FFF3DC] px-1 py-0.2 text-[9.5px] font-bold text-[#A86910]">
                                WIP
                              </span>
                            )}
                            <span className="font-mono text-[10.5px] text-[#8396B0]">
                              {v.total_days}天
                            </span>
                          </div>
                          {title && (
                            <div className="truncate text-[10.5px] text-[#7D94B2]">
                              {title}
                            </div>
                          )}
                        </div>

                        {/* 三段叠层条 */}
                        <div className="pr-2">
                          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#EAF2FA]">
                            <div
                              style={{ width: `${fW}%` }}
                              className="h-full bg-[#1F74DC]"
                              title={`0氪：${fmtPulls(f.limited_char_pulls)} 抽`}
                            />
                            <div
                              style={{ width: `${mDeltaW}%` }}
                              className="h-full bg-[#2AB08A]"
                              title={`小月卡增量：${fmtDiffPulls(m.limited_char_pulls, f.limited_char_pulls)} 抽`}
                            />
                            <div
                              style={{ width: `${bDeltaW}%` }}
                              className="h-full bg-[#F0A030]"
                              title={`大月卡增量：${fmtDiffPulls(b.limited_char_pulls, m.limited_char_pulls)} 抽`}
                            />
                          </div>
                        </div>

                        <div className="text-right font-mono text-[12.5px] font-bold text-[#1A65C6] tabular-nums">
                          {fmtPulls(f.limited_char_pulls)}
                        </div>
                        <div className="text-right font-mono text-[12.5px] font-bold text-[#148259] tabular-nums">
                          {fmtPulls(m.limited_char_pulls)}
                        </div>
                        <div className="text-right font-mono text-[12.5px] font-bold text-[#A86910] tabular-nums">
                          {fmtPulls(b.limited_char_pulls)}
                        </div>
                        <div className="text-right font-mono text-[11px] text-[#6B819E] tabular-nums">
                          {f.forging_tide} / {f.lustrous_tide}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* 底部栏 */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-[#E3EEF9] bg-white/85 px-6 py-3">
          <div className="min-w-0 text-[11px] text-[#6B819E]">
            <span>
              数据来源：Wuthering Waves Bookkeeping（已自动剔除国际服专属 Discord/Twitch 奖励）
            </span>
            {resp && (
              <span className="ml-2 font-mono text-[#869BB7]">
                · {channelLabel(resp.source_channel)} · {resp.fetched_at}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {resp?.dataset.source_url && (
              <button
                type="button"
                onClick={() =>
                  invoke("open_external_url", {
                    url: resp.dataset.source_url,
                  }).catch(() => {})
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFE2F7] bg-white px-3 py-1.5 text-[11.5px] font-medium text-[#2E4360] transition hover:border-[#2271D6] hover:text-[#2271D6]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                查看社区原表
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="kh-azure-btn rounded-xl px-4 py-1.5 text-[12px] font-semibold"
            >
              关闭
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
