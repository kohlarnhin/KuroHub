import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertTriangle, ChevronDown, ChevronRight, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import type {
  CalendarResponse,
  ResourceBundleTotals,
  ResourceCategoryGroup,
  VersionResourcesResponse,
  VersionResourceSummary,
} from "../../types";
import { Badge, BigNumber, EmptyState, PageHeader, PillButton, Segmented, Toggle, Widget } from "../../components/ui/ios";

type SpendTier = "f2p" | "monthly" | "monthly_bp";
type ViewTab = "detail" | "history";

/* ------------------------------------------------------------------ */
/* 工具函数                                                            */
/* ------------------------------------------------------------------ */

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

function versionDisplayTitle(v: VersionResourceSummary, liveVerCode?: string, liveVerName?: string): string {
  if (liveVerCode && v.version_code === liveVerCode && liveVerName?.trim()) {
    return liveVerName.trim();
  }
  return v.title_zh || v.title_en || "";
}

function itemCharPulls(astrites: number, radiant: number): number {
  return Math.round((astrites / 160 + radiant) * 10) / 10;
}

export function getTierTotals(v: VersionResourceSummary, tier: SpendTier, includePermanent: boolean): ResourceBundleTotals {
  if (includePermanent) {
    if (tier === "monthly") return v.totals.monthly;
    if (tier === "monthly_bp") return v.totals.monthly_bp;
    return v.totals.f2p;
  }
  if (tier === "monthly") return v.totals.monthly_without_permanent;
  if (tier === "monthly_bp") return v.totals.monthly_bp_without_permanent;
  return v.totals.f2p_without_permanent;
}

/** 资源用纯灰文字表示：18,680 星声 · 22 浮金 · 7 铸潮 · 40 唤声 */
function resText(astrites: number, radiant: number, forging: number, lustrous: number): string {
  const parts: string[] = [];
  if (astrites > 0) parts.push(`${Math.round(astrites).toLocaleString()} 星声`);
  if (radiant > 0) parts.push(`${radiant} 浮金`);
  if (forging > 0) parts.push(`${forging} 铸潮`);
  if (lustrous > 0) parts.push(`${lustrous} 唤声`);
  return parts.join(" · ");
}

/** 同一蓝色系的四档深浅（构成分布 / 历代对比共用） */
const BLUES = ["#007AFF", "#4D9FFF", "#99C7FF", "#CCE3FF", "#E3EFFF"];
const TIER_BLUES: Record<SpendTier, string> = { f2p: BLUES[0], monthly: BLUES[1], monthly_bp: BLUES[2] };

const INK = "#1C1C1E";
const SUB = "#8E8E93";
const LINE = "#EDF2F9";

function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[13px] font-semibold" style={{ color: SUB }}>
        {children}
      </span>
      {right && <span className="kh-num min-w-0 truncate text-[12px]" style={{ color: SUB }}>{right}</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 页面                                                                */
/* ------------------------------------------------------------------ */

export default function VersionResourcesPage() {
  const [resp, setResp] = useState<VersionResourcesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveCode, setLiveCode] = useState<string>("");
  const [liveName, setLiveName] = useState<string>("");

  const [selectedVerCode, setSelectedVerCode] = useState<string>("");
  const [tier, setTier] = useState<SpendTier>("f2p");
  const [includePermanent, setIncludePermanent] = useState<boolean>(true);
  const [viewTab, setViewTab] = useState<ViewTab>("detail");
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});

  const fetchData = useCallback(async (forceRefresh: boolean) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await invoke<VersionResourcesResponse>("get_wuwa_version_resources", { forceRefresh });
      setResp(data);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData(false);
    // 当前官方版本（用于默认选中与「当前」标记）
    let alive = true;
    invoke<CalendarResponse>("get_version_calendar", { forceRefresh: false })
      .then((cal) => {
        if (!alive) return;
        setLiveCode((cal?.snapshot?.version?.version_code || "").trim());
        setLiveName((cal?.snapshot?.version?.version_name || "").trim());
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [fetchData]);

  const versions = resp?.dataset.versions ?? [];

  // 默认选中当前官方版本（匹配不到则选最新版本）；当前版本信息晚到时也会纠正一次
  const [autoPicked, setAutoPicked] = useState<string>("");
  useEffect(() => {
    if (versions.length === 0) return;
    const matched = liveCode ? versions.find((v) => v.version_code === liveCode) : undefined;
    const target = matched ? matched.version_code : versions[0].version_code;
    const userPicked = selectedVerCode && selectedVerCode !== autoPicked;
    if (userPicked && versions.some((v) => v.version_code === selectedVerCode)) return;
    if (target !== selectedVerCode) setSelectedVerCode(target);
    setAutoPicked(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versions, liveCode]);

  const activeVersion = useMemo(() => {
    if (versions.length === 0) return null;
    return versions.find((v) => v.version_code === selectedVerCode) ?? versions[0];
  }, [versions, selectedVerCode]);

  const historyStats = useMemo(() => {
    if (versions.length === 0) return { maxPulls: 1, avgF2p: 0, avgMonthly: 0, avgMonthlyBp: 0 };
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

  const toggleCatCollapse = (key: string) => setCollapsedCats((prev) => ({ ...prev, [key]: !prev[key] }));

  const f2pT = activeVersion ? getTierTotals(activeVersion, "f2p", includePermanent) : null;
  const monthlyT = activeVersion ? getTierTotals(activeVersion, "monthly", includePermanent) : null;
  const monthlyBpT = activeVersion ? getTierTotals(activeVersion, "monthly_bp", includePermanent) : null;
  const activeTotals = activeVersion ? getTierTotals(activeVersion, tier, includePermanent) : null;
  const activeTitle = activeVersion ? versionDisplayTitle(activeVersion, liveCode, liveName) : "";
  const activeIsLive = Boolean(liveCode) && activeVersion?.version_code === liveCode;

  const paidExtraPulls = activeVersion
    ? tier === "monthly"
      ? activeVersion.paid_addons.lunite_subscription.limited_char_pulls
      : tier === "monthly_bp"
        ? activeVersion.paid_addons.lunite_subscription.limited_char_pulls +
          activeVersion.paid_addons.pioneer_podcast.limited_char_pulls
        : 0
    : 0;

  const paidRows = activeVersion
    ? [
        activeVersion.paid_addons.lunite_subscription,
        ...(tier === "monthly_bp" ? [activeVersion.paid_addons.pioneer_podcast] : []),
      ]
    : [];

  /* 构成分布分段（蓝色系深浅） */
  const segments = useMemo(() => {
    if (!activeVersion) return [] as { key: string; label: string; pulls: number; color: string }[];
    const segs: { key: string; label: string; pulls: number; color: string }[] = [];
    let i = 0;
    for (const cat of activeVersion.categories) {
      if (cat.is_permanent && !includePermanent) continue;
      if (cat.limited_char_pulls <= 0) continue;
      segs.push({ key: cat.key, label: cat.title, pulls: cat.limited_char_pulls, color: BLUES[Math.min(i, BLUES.length - 1)] });
      i++;
    }
    if (paidExtraPulls > 0) {
      segs.push({
        key: "paid",
        label: tier === "monthly" ? "小月卡" : "大小月卡",
        pulls: Math.round(paidExtraPulls * 10) / 10,
        color: BLUES[Math.min(i, BLUES.length - 1)],
      });
    }
    return segs;
  }, [activeVersion, includePermanent, paidExtraPulls, tier]);
  const segColor = (key: string) => segments.find((s) => s.key === key)?.color;
  const segDenom = Math.max(1, segments.reduce((s, x) => s + x.pulls, 0));

  /* ---------------- 左栏：版本列表 ---------------- */
  const versionList = (
    <Widget className="flex min-h-0 flex-col overflow-hidden !p-0">
      <div className="shrink-0 px-5 pb-2 pt-5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-semibold" style={{ color: SUB }}>
            历代版本
          </span>
          <span className="kh-num text-[12px]" style={{ color: SUB }}>
            零氪 · 限定角色抽
          </span>
        </div>
      </div>
      <div className="kh-card-scroll min-h-0 flex-1 overflow-y-auto px-2.5 pb-2.5">
        {versions.map((v) => {
          const isLive = Boolean(liveCode) && v.version_code === liveCode;
          const sel = activeVersion?.version_code === v.version_code;
          const t = versionDisplayTitle(v, liveCode, liveName);
          const pulls = getTierTotals(v, "f2p", includePermanent).limited_char_pulls;
          return (
            <button
              key={v.version_code}
              type="button"
              onClick={() => setSelectedVerCode(v.version_code)}
              className={`block w-full rounded-[14px] px-3 py-2.5 text-left transition-colors duration-150 ${
                sel ? "bg-[#EEF4FC]" : "hover:bg-[#F3F7FD]"
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className="kh-num text-[15px] font-bold" style={{ color: sel ? "#007AFF" : INK }}>
                  v{v.version_code}
                </span>
                {isLive && <Badge tone="blue">当前</Badge>}
                {v.is_wip && <Badge tone="gray">更新中</Badge>}
                <span className="ml-auto flex items-baseline gap-1">
                  <span className="kh-num text-[15px] font-bold" style={{ color: sel ? "#007AFF" : INK }}>
                    {fmtPulls(pulls)}
                  </span>
                  <span className="text-[11px]" style={{ color: SUB }}>
                    抽
                  </span>
                </span>
              </div>
              <div className="kh-num mt-0.5 truncate text-[12px]" style={{ color: sel ? "#3D7FD9" : SUB }}>
                {t ? `${t} · ` : ""}
                {v.total_days} 天
              </div>
            </button>
          );
        })}
      </div>
      <div className="shrink-0 border-t px-5 py-3 text-[11.5px] leading-relaxed" style={{ borderColor: LINE, color: SUB }}>
        <div className="truncate">数据来源：Wuthering Waves Bookkeeping</div>
        <div className="kh-num truncate">
          已剔除国际服专属奖励
          {resp && ` · ${channelLabel(resp.source_channel)} · ${resp.fetched_at}`}
        </div>
      </div>
    </Widget>
  );

  /* ---------------- 右栏：版本明细 ---------------- */
  const tierCards =
    activeVersion && f2pT && monthlyT && monthlyBpT
      ? ([
          {
            id: "f2p" as const,
            title: "零氪全勤",
            badge: "基准",
            totals: f2pT,
            subline: `含武器共 ${fmtPulls(f2pT.limited_total_pulls)} 抽`,
          },
          {
            id: "monthly" as const,
            title: "小月卡",
            badge: `${fmtDiffPulls(monthlyT.limited_char_pulls, f2pT.limited_char_pulls)} 抽`,
            totals: monthlyT,
            subline: `月卡 +${activeVersion.paid_addons.lunite_subscription.astrites.toLocaleString()} 星声`,
          },
          {
            id: "monthly_bp" as const,
            title: "小月卡 + 大月卡",
            badge: `${fmtDiffPulls(monthlyBpT.limited_char_pulls, f2pT.limited_char_pulls)} 抽`,
            totals: monthlyBpT,
            subline: `比小月卡 ${fmtDiffPulls(monthlyBpT.limited_char_pulls, monthlyT.limited_char_pulls)} 抽`,
          },
        ] as const)
      : [];

  const detailBody =
    activeVersion && activeTotals ? (
      <div className="space-y-6">
        {/* 三档 */}
        <div className="grid grid-cols-3 gap-3">
          {tierCards.map((card) => {
            const selected = tier === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setTier(card.id)}
                className="flex min-w-0 flex-col rounded-[18px] bg-white px-4 py-3.5 text-left transition-shadow duration-150"
                style={{ boxShadow: selected ? "inset 0 0 0 1.5px #007AFF" : "inset 0 0 0 1px #E3EBF6" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold" style={{ color: selected ? "#007AFF" : SUB }}>
                    {card.title}
                  </span>
                  <span className="kh-num shrink-0 text-[12px] font-semibold" style={{ color: SUB }}>
                    {card.badge}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <BigNumber value={fmtPulls(card.totals.limited_char_pulls)} size={34} color={INK} />
                  <span className="text-[12px] font-medium" style={{ color: SUB }}>
                    限定角色抽
                  </span>
                </div>
                <div className="kh-num mt-2.5 truncate text-[12px]" style={{ color: SUB }}>
                  {resText(card.totals.astrites, card.totals.radiant_tide, card.totals.forging_tide, card.totals.lustrous_tide)}
                </div>
                <div className="kh-num mt-0.5 truncate text-[12px]" style={{ color: SUB }}>
                  {card.subline}
                </div>
              </button>
            );
          })}
        </div>

        {/* 构成分布 */}
        <div>
          <SectionTitle
            right={
              <>
                <b style={{ color: INK }}>{fmtPulls(activeTotals.limited_char_pulls)}</b> 限定角色抽 ·{" "}
                <b style={{ color: INK }}>{activeTotals.forging_tide}</b> 武器抽 ·{" "}
                <b style={{ color: INK }}>{activeTotals.lustrous_tide}</b> 常驻抽
              </>
            }
          >
            构成分布
          </SectionTitle>
          <div className="mt-3 flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-[#EEF4FC]">
            {segments.map((seg) => (
              <div
                key={seg.key}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ width: `${(seg.pulls / segDenom) * 100}%`, background: seg.color }}
                title={`${seg.label}：${fmtPulls(seg.pulls)} 抽`}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px]" style={{ color: "#3A3A3C" }}>
            {segments.map((seg) => (
              <span key={seg.key} className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: seg.color }} />
                <span>{seg.label}</span>
                <span className="kh-num font-semibold" style={{ color: INK }}>
                  {fmtPulls(seg.pulls)} 抽
                </span>
                <span className="kh-num text-[11px]" style={{ color: SUB }}>
                  {Math.round((seg.pulls / segDenom) * 100)}%
                </span>
              </span>
            ))}
          </div>
        </div>

        {/* 付费增量 */}
        {tier !== "f2p" && (
          <div>
            <SectionTitle right={<span style={{ color: INK }} className="font-semibold">+{fmtPulls(paidExtraPulls)} 限定角色抽</span>}>
              {tier === "monthly" ? "小月卡增量" : "小月卡 + 大月卡增量"}
            </SectionTitle>
            <div className="mt-1.5">
              {paidRows.map((p) => (
                <div key={p.name} className="flex items-center justify-between gap-4 border-b py-2.5 last:border-0" style={{ borderColor: LINE }}>
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-semibold" style={{ color: INK }}>
                      {p.name}
                    </div>
                    {p.note && <div className="truncate text-[12px]" style={{ color: SUB }}>{p.note}</div>}
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    <span className="kh-num text-[12px]" style={{ color: SUB }}>
                      {resText(p.astrites, p.radiant_tide, p.forging_tide, p.lustrous_tide)}
                    </span>
                    <span className="kh-num w-[68px] text-right text-[13px] font-semibold" style={{ color: INK }}>
                      +{fmtPulls(p.limited_char_pulls)} 抽
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 分类明细 */}
        <div>
          <SectionTitle right="点分类可收起">分类明细</SectionTitle>
          <div className="mt-1.5">
            {activeVersion.categories.map((cat: ResourceCategoryGroup) => {
              const collapsed = Boolean(collapsedCats[cat.key]);
              const excluded = cat.is_permanent && !includePermanent;
              const dot = segColor(cat.key) || "#CCE3FF";
              return (
                <div key={cat.key} className="border-b last:border-0" style={{ borderColor: LINE }}>
                  <button
                    type="button"
                    onClick={() => toggleCatCollapse(cat.key)}
                    className="flex w-full items-center justify-between gap-4 py-3 text-left"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {collapsed ? (
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#C7C7CC]" />
                      )}
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: excluded ? "#D8E3F2" : dot }} />
                      <span className={`truncate text-[15px] font-semibold ${excluded ? "opacity-50" : ""}`} style={{ color: INK }}>
                        {cat.title}
                      </span>
                      <span className="kh-num shrink-0 text-[12px]" style={{ color: SUB }}>
                        {cat.items.length} 项
                      </span>
                      {excluded && <Badge tone="gray">未计入</Badge>}
                    </div>
                    <div className={`flex shrink-0 items-center gap-4 ${excluded ? "opacity-50" : ""}`}>
                      <span className="kh-num text-[12px]" style={{ color: SUB }}>
                        {resText(cat.astrites, cat.radiant_tide, cat.forging_tide, cat.lustrous_tide)}
                      </span>
                      <span className="kh-num w-[68px] text-right text-[14px] font-bold" style={{ color: INK }}>
                        {fmtPulls(cat.limited_char_pulls)} 抽
                      </span>
                    </div>
                  </button>

                  {!collapsed && (
                    <div className={`pb-2 pl-6 ${excluded ? "opacity-50" : ""}`}>
                      {cat.items.length === 0 ? (
                        <div className="border-t py-3 text-[12.5px]" style={{ borderColor: LINE, color: SUB }}>
                          本版本该分类暂无条目
                        </div>
                      ) : (
                        cat.items.map((it, idx) => {
                          const pulls = itemCharPulls(it.astrites, it.radiant_tide);
                          return (
                            <div
                              key={`${cat.key}-${idx}-${it.raw_name}`}
                              className="flex items-center justify-between gap-4 border-t py-2"
                              style={{ borderColor: LINE }}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[13px] font-medium" style={{ color: INK }}>
                                  {it.name}
                                </div>
                                {it.note && (
                                  <div className="truncate text-[11.5px]" style={{ color: SUB }} title={it.note}>
                                    {it.note}
                                  </div>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-4">
                                <span className="kh-num text-[12px]" style={{ color: SUB }}>
                                  {resText(it.astrites, it.radiant_tide, it.forging_tide, it.lustrous_tide)}
                                </span>
                                <span className="kh-num w-[68px] text-right text-[12.5px] font-semibold" style={{ color: "#3A3A3C" }}>
                                  {pulls > 0 ? `${fmtPulls(pulls)} 抽` : "—"}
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
        </div>
      </div>
    ) : null;

  /* ---------------- 右栏：历代对比 ---------------- */
  const HIST_COLS = "grid-cols-[minmax(150px,200px)_minmax(0,1fr)_72px_72px_80px_64px]";
  const historyBody =
    versions.length > 0 ? (
      <div className="space-y-6">
        <div className="grid grid-cols-4 gap-3">
          <div className="rounded-[16px] bg-[#F3F7FD] px-4 py-3.5">
            <div className="text-[12px] font-semibold" style={{ color: SUB }}>
              已收录
            </div>
            <BigNumber value={versions.length} unit="个版本" size={24} color={INK} className="mt-1.5" />
            <div className="kh-num mt-1.5 text-[12px]" style={{ color: SUB }}>
              v{versions[versions.length - 1].version_code} ~ v{versions[0].version_code}
            </div>
          </div>
          {(
            [
              { k: "f2p" as const, label: "零氪均值", v: historyStats.avgF2p },
              { k: "monthly" as const, label: "小月卡均值", v: historyStats.avgMonthly },
              { k: "monthly_bp" as const, label: "大小月卡均值", v: historyStats.avgMonthlyBp },
            ] as const
          ).map((x) => (
            <div key={x.k} className="rounded-[16px] bg-[#F3F7FD] px-4 py-3.5">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: SUB }}>
                <span className="h-2 w-2 rounded-full" style={{ background: TIER_BLUES[x.k] }} />
                {x.label}
              </div>
              <BigNumber value={fmtPulls(x.v)} unit="抽" size={24} color={INK} className="mt-1.5" />
              <div className="mt-1.5 text-[12px]" style={{ color: SUB }}>
                限定角色抽 / 版本
              </div>
            </div>
          ))}
        </div>

        <div>
          <div className={`grid ${HIST_COLS} items-center gap-3 pb-2 text-[12px] font-semibold`} style={{ color: SUB }}>
            <span>版本</span>
            <span className="flex items-center gap-3 font-normal">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ background: TIER_BLUES.f2p }} />
                零氪
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ background: TIER_BLUES.monthly }} />
                小月卡
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ background: TIER_BLUES.monthly_bp }} />
                +大月卡
              </span>
            </span>
            <span className="text-right">零氪</span>
            <span className="text-right">小月卡</span>
            <span className="text-right">大小月卡</span>
            <span className="text-right">武 / 常</span>
          </div>
          {versions.map((v) => {
            const f = getTierTotals(v, "f2p", includePermanent);
            const m = getTierTotals(v, "monthly", includePermanent);
            const b = getTierTotals(v, "monthly_bp", includePermanent);
            const isLive = Boolean(liveCode) && v.version_code === liveCode;
            const isSelected = activeVersion?.version_code === v.version_code;
            const title = versionDisplayTitle(v, liveCode, liveName);
            const fW = (f.limited_char_pulls / historyStats.maxPulls) * 100;
            const mW = (Math.max(0, m.limited_char_pulls - f.limited_char_pulls) / historyStats.maxPulls) * 100;
            const bW = (Math.max(0, b.limited_char_pulls - m.limited_char_pulls) / historyStats.maxPulls) * 100;
            return (
              <button
                key={v.version_code}
                type="button"
                onClick={() => {
                  setSelectedVerCode(v.version_code);
                  setViewTab("detail");
                }}
                className={`grid w-full ${HIST_COLS} items-center gap-3 rounded-[12px] border-t px-0 py-2.5 text-left transition-colors duration-150 ${
                  isSelected ? "bg-[#EEF4FC]" : "hover:bg-[#F3F7FD]"
                }`}
                style={{ borderColor: LINE }}
              >
                <div className="min-w-0 pl-2">
                  <div className="flex items-center gap-1.5">
                    <span className="kh-num text-[14px] font-bold" style={{ color: isSelected ? "#007AFF" : INK }}>
                      v{v.version_code}
                    </span>
                    {isLive && <Badge tone="blue">当前</Badge>}
                    {v.is_wip && <Badge tone="gray">更新中</Badge>}
                  </div>
                  <div className="kh-num truncate text-[11.5px]" style={{ color: SUB }}>
                    {title ? `${title} · ` : ""}
                    {v.total_days} 天
                  </div>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#EEF4FC]">
                  <div className="h-full" style={{ width: `${fW}%`, background: TIER_BLUES.f2p }} title={`零氪：${fmtPulls(f.limited_char_pulls)} 抽`} />
                  <div className="h-full" style={{ width: `${mW}%`, background: TIER_BLUES.monthly }} title={`小月卡增量：${fmtDiffPulls(m.limited_char_pulls, f.limited_char_pulls)} 抽`} />
                  <div className="h-full" style={{ width: `${bW}%`, background: TIER_BLUES.monthly_bp }} title={`大月卡增量：${fmtDiffPulls(b.limited_char_pulls, m.limited_char_pulls)} 抽`} />
                </div>
                <div className="kh-num text-right text-[13px] font-bold" style={{ color: INK }}>
                  {fmtPulls(f.limited_char_pulls)}
                </div>
                <div className="kh-num text-right text-[13px] font-semibold" style={{ color: "#3A3A3C" }}>
                  {fmtPulls(m.limited_char_pulls)}
                </div>
                <div className="kh-num text-right text-[13px] font-semibold" style={{ color: "#3A3A3C" }}>
                  {fmtPulls(b.limited_char_pulls)}
                </div>
                <div className="kh-num pr-2 text-right text-[12px]" style={{ color: SUB }}>
                  {f.forging_tide} / {f.lustrous_tide}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    ) : null;

  const rightPanel = (
    <Widget className="flex min-h-0 min-w-0 flex-col overflow-hidden !p-0">
      <div className="flex shrink-0 items-center justify-between gap-4 border-b px-6 py-4" style={{ borderColor: LINE }}>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-[20px] font-bold leading-tight" style={{ color: INK }}>
              {activeVersion ? `v${activeVersion.version_code}${activeTitle ? ` · ${activeTitle}` : ""}` : "版本资源"}
            </h2>
            {activeIsLive && <Badge tone="blue">当前</Badge>}
            {activeVersion?.is_wip && <Badge tone="gray">更新中</Badge>}
          </div>
          <div className="kh-num mt-0.5 truncate text-[12px]" style={{ color: SUB }}>
            {activeVersion ? `整期 ${activeVersion.total_days} 天 · 默认全勤，含未开启与已结束活动` : "—"}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <label className="inline-flex cursor-pointer select-none items-center gap-2 text-[13px] font-semibold" style={{ color: "#3A3A3C" }}>
            含新增常驻
            <Toggle checked={includePermanent} onChange={setIncludePermanent} label="含新增常驻 / 新图探索" />
          </label>
          <Segmented
            value={viewTab}
            onChange={setViewTab}
            options={[
              { value: "detail", label: "版本明细" },
              { value: "history", label: "历代对比" },
            ]}
          />
        </div>
      </div>
      <div className="kh-card-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {viewTab === "detail" ? detailBody : historyBody}
      </div>
    </Widget>
  );

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1480px] flex-col gap-3.5">
      <PageHeader
        className="shrink-0 !pb-1"
        sub={
          resp
            ? `已收录 ${versions.length} 个版本 · 零氪 / 小月卡 / 大小月卡三档全勤可得`
            : "正在同步…"
        }
        title="版本资源"
        actions={
          <>
            {resp?.dataset.source_url && (
              <PillButton
                variant="tinted"
                icon={<ExternalLink className="h-3.5 w-3.5" />}
                onClick={() => invoke("open_external_url", { url: resp.dataset.source_url }).catch(() => {})}
              >
                查看原表
              </PillButton>
            )}
            <PillButton
              onClick={() => fetchData(true)}
              disabled={loading || refreshing}
              title="从云端重新同步社区统计"
              icon={
                loading || refreshing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )
              }
            >
              立即同步
            </PillButton>
          </>
        }
      />

      {resp?.fetch_warning && (
        <Widget className="flex shrink-0 items-center gap-2 !px-5 !py-3 text-[12.5px]" >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FF9500]" />
          <span style={{ color: "#3A3A3C" }}>{resp.fetch_warning}</span>
        </Widget>
      )}

      {loading && !resp ? (
        <Widget className="flex flex-1 flex-col items-center justify-center" >
          <Loader2 className="h-6 w-6 animate-spin text-[#007AFF]" />
          <div className="mt-2.5 text-[13px]" style={{ color: SUB }}>
            正在同步全版本资源统计…
          </div>
        </Widget>
      ) : error && !resp ? (
        <Widget className="flex flex-1 items-center justify-center">
          <EmptyState
            title="版本资源同步失败"
            hint={error}
            action={<PillButton onClick={() => fetchData(true)}>重新同步</PillButton>}
          />
        </Widget>
      ) : versions.length === 0 ? (
        <Widget className="flex flex-1 items-center justify-center">
          <EmptyState title="暂无版本资源数据" hint="稍后再试，或点右上角立即同步" />
        </Widget>
      ) : (
        <section className="grid min-h-0 flex-1 grid-cols-[300px_minmax(0,1fr)] gap-3.5">
          {versionList}
          {rightPanel}
        </section>
      )}
    </div>
  );
}
