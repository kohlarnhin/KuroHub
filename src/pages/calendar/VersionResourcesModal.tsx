import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertTriangle, ChevronDown, ChevronRight, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import type {
  ResourceBundleTotals,
  ResourceCategoryGroup,
  VersionResourcesResponse,
  VersionResourceSummary,
} from "../../types";
import { Badge, IOS, PillButton, Segmented, TINT, Toggle } from "../../components/ui/ios";
import { CloseButton, IosSheet } from "./calendarUi";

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

function versionDisplayTitle(v: VersionResourceSummary, liveVerCode?: string, liveVerName?: string): string {
  if (liveVerCode && v.version_code === liveVerCode && liveVerName?.trim()) {
    return liveVerName.trim();
  }
  return v.title_zh || v.title_en || "";
}

function itemCharPulls(astrites: number, radiant: number): number {
  return Math.round((astrites / 160 + radiant) * 10) / 10;
}

/** 四种资源的颜色（星声 / 浮金 / 铸潮 / 唤声） */
const RES = {
  astrites: { name: "星声", bg: TINT.blue.bg, color: TINT.blue.label },
  radiant: { name: "浮金", bg: TINT.gold.bg, color: TINT.gold.label },
  forging: { name: "铸潮", bg: TINT.purple.bg, color: TINT.purple.label },
  lustrous: { name: "唤声", bg: TINT.green.bg, color: TINT.green.label },
};

function RewardBadges({
  astrites,
  radiant,
  forging,
  lustrous,
  onHero,
  align = "end",
}: {
  astrites: number;
  radiant: number;
  forging: number;
  lustrous: number;
  onHero?: boolean;
  align?: "start" | "end";
}) {
  const list: { k: keyof typeof RES; v: number }[] = [
    { k: "astrites", v: astrites },
    { k: "radiant", v: radiant },
    { k: "forging", v: forging },
    { k: "lustrous", v: lustrous },
  ];
  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-[11px] ${align === "end" ? "justify-end" : "justify-start"}`}>
      {list
        .filter((x) => x.v > 0)
        .map((x) => (
          <span
            key={x.k}
            className="kh-num whitespace-nowrap rounded-full px-2 py-0.5 font-semibold"
            style={
              onHero
                ? { background: "rgba(255,255,255,.8)", color: "#007AFF" }
                : { background: RES[x.k].bg, color: RES[x.k].color }
            }
          >
            {x.v.toLocaleString()} {RES[x.k].name}
          </span>
        ))}
    </div>
  );
}

function getTierTotals(v: VersionResourceSummary, tier: SpendTier, includePermanent: boolean): ResourceBundleTotals {
  if (includePermanent) {
    if (tier === "monthly") return v.totals.monthly;
    if (tier === "monthly_bp") return v.totals.monthly_bp;
    return v.totals.f2p;
  }
  if (tier === "monthly") return v.totals.monthly_without_permanent;
  if (tier === "monthly_bp") return v.totals.monthly_bp_without_permanent;
  return v.totals.f2p_without_permanent;
}

const CAT_COLORS: Record<string, string> = {
  recurring: IOS.blue,
  events: "#5AC8FA",
  permanent: IOS.green,
  mail: IOS.purple,
};
const PAID_COLOR = IOS.orange;
const TIER_COLORS = { f2p: IOS.blue, monthly: IOS.green, monthly_bp: IOS.orange };

/** 白色分组卡（弹窗内） */
function Group({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={`rounded-[22px] bg-white p-4 ${className || ""}`}>{children}</div>;
}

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
    if (!open) return;
    if (!resp && !loading) {
      fetchData(false);
    }
  }, [open, resp, loading, fetchData]);

  // 初次加载后默认选中当前官方版本（匹配不到则选最新版本）
  useEffect(() => {
    const list = resp?.dataset.versions;
    if (!list || list.length === 0) return;
    if (selectedVerCode && list.some((v) => v.version_code === selectedVerCode)) {
      return;
    }
    const matched = currentVersionCode && list.find((v) => v.version_code === currentVersionCode.trim());
    setSelectedVerCode(matched ? matched.version_code : list[0].version_code);
  }, [resp, currentVersionCode, selectedVerCode]);

  const versions = resp?.dataset.versions ?? [];

  const activeVersion = useMemo(() => {
    if (versions.length === 0) return null;
    return versions.find((v) => v.version_code === selectedVerCode) ?? versions[0];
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

  const f2pT = activeVersion ? getTierTotals(activeVersion, "f2p", includePermanent) : null;
  const monthlyT = activeVersion ? getTierTotals(activeVersion, "monthly", includePermanent) : null;
  const monthlyBpT = activeVersion ? getTierTotals(activeVersion, "monthly_bp", includePermanent) : null;
  const activeTotals = activeVersion ? getTierTotals(activeVersion, tier, includePermanent) : null;

  const activeTitle = activeVersion ? versionDisplayTitle(activeVersion, currentVersionCode, currentVersionName) : "";

  const paidExtraPulls = activeVersion
    ? tier === "monthly"
      ? activeVersion.paid_addons.lunite_subscription.limited_char_pulls
      : tier === "monthly_bp"
        ? activeVersion.paid_addons.lunite_subscription.limited_char_pulls +
          activeVersion.paid_addons.pioneer_podcast.limited_char_pulls
        : 0
    : 0;

  const permanentToggle = (
    <label className="inline-flex cursor-pointer select-none items-center gap-2 text-[13px] font-semibold text-[#3A3A3C]">
      含新增常驻
      <Toggle checked={includePermanent} onChange={setIncludePermanent} label="含新增常驻 / 新图探索" />
    </label>
  );

  const paidRows = activeVersion
    ? [
        activeVersion.paid_addons.lunite_subscription,
        ...(tier === "monthly_bp" ? [activeVersion.paid_addons.pioneer_podcast] : []),
      ]
    : [];

  return (
    <IosSheet onClose={onClose} className="h-[86vh] w-full max-w-[960px] !bg-[#F5F8FD]">
      {/* 顶部 */}
      <div className="shrink-0 bg-white px-6 pb-4 pt-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-[#8E8E93]">
              <span>版本资源汇总</span>
              {activeVersion && (
                <span className="kh-num">· 整期 {activeVersion.total_days} 天 · 默认全勤</span>
              )}
              {activeVersion?.is_wip && <Badge tone="orange">持续更新中</Badge>}
            </div>
            <h2 className="mt-1 truncate text-[22px] font-bold text-black">
              {activeVersion ? `v${activeVersion.version_code}${activeTitle ? ` · ${activeTitle}` : ""}` : "版本资源汇总"}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Segmented
              value={viewTab}
              onChange={setViewTab}
              options={[
                { value: "detail", label: "版本明细" },
                { value: "history", label: `历代对比 ${versions.length}` },
              ]}
            />
            <PillButton
              variant="tinted"
              onClick={() => fetchData(true)}
              disabled={loading || refreshing}
              title="从云端重新同步社区统计"
              icon={<RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />}
            >
              刷新
            </PillButton>
            <CloseButton onClick={onClose} />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="truncate text-[12px] text-[#8E8E93]">
              {viewTab === "detail" ? "整版本全勤可得总量（含未开启与已结束活动）" : "点击某个版本查看明细"}
            </span>
          </div>
          {permanentToggle}
        </div>

        {versions.length > 1 && viewTab === "detail" && (
          <div className="kh-card-scroll -mx-6 mt-3 flex gap-2 overflow-x-auto px-6 pb-1">
            {versions.map((v) => {
              const isLive = Boolean(currentVersionCode) && v.version_code === currentVersionCode;
              const sel = activeVersion?.version_code === v.version_code;
              const t = versionDisplayTitle(v, currentVersionCode, currentVersionName);
              return (
                <button
                  key={v.version_code}
                  type="button"
                  onClick={() => setSelectedVerCode(v.version_code)}
                  title={`${t}（${v.total_days} 天）`}
                  className={`kh-num inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                    sel ? "bg-[#007AFF] text-white" : "bg-[#EEF4FC] text-[#3A4A60] hover:bg-[#E2ECFA]"
                  }`}
                >
                  v{v.version_code}
                  {isLive && (
                    <span className={`rounded-full px-1.5 text-[10.5px] font-bold ${sel ? "bg-white/25" : "bg-[#007AFF] text-white"}`}>
                      当前
                    </span>
                  )}
                  {v.is_wip && !isLive && <span className={`text-[11px] ${sel ? "text-white/80" : "text-[#D97706]"}`}>更新中</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 主体 */}
      <div className="kh-card-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        {resp?.fetch_warning && (
          <div className="flex items-center gap-2 rounded-[18px] bg-[#FFF3E3] px-4 py-2.5 text-[12.5px] text-[#7A4300]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
            <span>{resp.fetch_warning}</span>
          </div>
        )}

        {loading && !resp ? (
          <div className="flex flex-col items-center justify-center py-24 text-[#8E8E93]">
            <Loader2 className="h-7 w-7 animate-spin text-[#007AFF]" />
            <div className="mt-3 text-[13px] font-medium">正在同步全版本资源统计…</div>
          </div>
        ) : error && !resp ? (
          <Group className="flex flex-col items-center px-6 py-14 text-center">
            <AlertTriangle className="h-7 w-7 text-[#FF3B30]" />
            <div className="mt-2.5 text-[14px] font-semibold text-[#D7372B]">{error}</div>
            <PillButton className="mt-4" onClick={() => fetchData(true)}>
              重试
            </PillButton>
          </Group>
        ) : viewTab === "detail" && activeVersion && f2pT && monthlyT && monthlyBpT && activeTotals ? (
          <>
            {/* 三档对比：点选联动下方明细 */}
            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  {
                    id: "f2p" as const,
                    title: "零氪全勤",
                    badge: "基准",
                    totals: f2pT,
                    subline: `含武器总计 ${fmtPulls(f2pT.limited_total_pulls)} 抽`,
                  },
                  {
                    id: "monthly" as const,
                    title: "小月卡",
                    badge: `${fmtDiffPulls(monthlyT.limited_char_pulls, f2pT.limited_char_pulls)} 抽`,
                    totals: monthlyT,
                    subline: `月卡增量 +${activeVersion.paid_addons.lunite_subscription.astrites.toLocaleString()} 星声`,
                  },
                  {
                    id: "monthly_bp" as const,
                    title: "小月卡 + 大月卡",
                    badge: `${fmtDiffPulls(monthlyBpT.limited_char_pulls, f2pT.limited_char_pulls)} 抽`,
                    totals: monthlyBpT,
                    subline: `比小月卡 ${fmtDiffPulls(monthlyBpT.limited_char_pulls, monthlyT.limited_char_pulls)} 抽（+${activeVersion.paid_addons.pioneer_podcast.astrites}星声/+${activeVersion.paid_addons.pioneer_podcast.radiant_tide}金/+${activeVersion.paid_addons.pioneer_podcast.lustrous_tide}蓝）`,
                  },
                ] as const
              ).map((card) => {
                const selected = tier === card.id;
                const tc = TIER_COLORS[card.id];
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setTier(card.id)}
                    className="flex min-w-0 flex-col rounded-[22px] bg-white p-4 text-left text-black transition-shadow"
                    style={{ boxShadow: selected ? `inset 0 0 0 2px ${tc}` : "inset 0 0 0 1px #E6EEF9" }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold" style={{ color: selected ? tc : "#8E8E93" }}>
                        {card.title}
                      </span>
                      <span
                        className="kh-num shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold"
                        style={{ background: "#EEF4FC", color: selected ? tc : "#3A4A60" }}
                      >
                        {card.badge}
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-1.5">
                      <span className="kh-num text-[34px] font-extrabold leading-none" style={{ color: selected ? tc : "#0F1F38" }}>
                        {fmtPulls(card.totals.limited_char_pulls)}
                      </span>
                      <span className={`text-[12px] font-semibold text-[#8E8E93]`}>
                        限定角色抽
                      </span>
                    </div>
                    <div className="mt-3">
                      <RewardBadges
                        align="start"
                        astrites={card.totals.astrites}
                        radiant={card.totals.radiant_tide}
                        forging={card.totals.forging_tide}
                        lustrous={card.totals.lustrous_tide}
                      />
                    </div>
                    <div
                      className={`kh-num mt-2.5 truncate text-[11.5px] text-[#8E8E93]`}
                      title={card.subline}
                    >
                      {card.subline}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 构成分布 */}
            <Group>
              {(() => {
                const segments: { key: string; label: string; pulls: number; color: string }[] = [];
                for (const cat of activeVersion.categories) {
                  if (cat.is_permanent && !includePermanent) continue;
                  if (cat.limited_char_pulls <= 0) continue;
                  segments.push({
                    key: cat.key,
                    label: cat.title,
                    pulls: cat.limited_char_pulls,
                    color: CAT_COLORS[cat.key] || IOS.blue,
                  });
                }
                if (paidExtraPulls > 0) {
                  segments.push({
                    key: "paid",
                    label: tier === "monthly" ? "小月卡" : "大小月卡",
                    pulls: Math.round(paidExtraPulls * 10) / 10,
                    color: PAID_COLOR,
                  });
                }
                const denom = Math.max(1, segments.reduce((s, x) => s + x.pulls, 0));
                return (
                  <>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[#8E8E93]">构成分布</span>
                      <span className="kh-num text-[12.5px] text-[#3A3A3C]">
                        <b className="text-black">{fmtPulls(activeTotals.limited_char_pulls)}</b> 限定角色抽 ·{" "}
                        <b className="text-black">{activeTotals.forging_tide}</b> 武器抽 ·{" "}
                        <b className="text-black">{activeTotals.lustrous_tide}</b> 常驻抽
                      </span>
                    </div>
                    <div className="mt-3 flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-[#E3ECF8]">
                      {segments.map((seg) => (
                        <div
                          key={seg.key}
                          style={{ width: `${(seg.pulls / denom) * 100}%`, background: seg.color }}
                          className="h-full"
                          title={`${seg.label}：${fmtPulls(seg.pulls)} 抽`}
                        />
                      ))}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-[#3A3A3C]">
                      {segments.map((seg) => (
                        <span key={seg.key} className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full" style={{ background: seg.color }} />
                          <span>{seg.label}</span>
                          <span className="kh-num font-bold text-black">{fmtPulls(seg.pulls)} 抽</span>
                          <span className="kh-num text-[11px] text-[#8E8E93]">
                            {Math.round((seg.pulls / denom) * 100)}%
                          </span>
                        </span>
                      ))}
                    </div>
                  </>
                );
              })()}
            </Group>

            {/* 付费增量（选中月卡档时显示） */}
            {tier !== "f2p" && (
              <div className="rounded-[22px] p-4" style={{ background: TINT.gold.bg }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold" style={{ color: TINT.gold.label }}>
                    {tier === "monthly" ? "小月卡增量" : "小月卡 + 大月卡增量"}
                  </span>
                  <span className="kh-num text-[13px] font-bold" style={{ color: TINT.gold.ink }}>
                    +{fmtPulls(paidExtraPulls)} 限定角色抽
                  </span>
                </div>
                <div className="mt-2 space-y-1.5">
                  {paidRows.map((p) => (
                    <div
                      key={p.name}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-white/70 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-black">{p.name}</div>
                        {p.note && <div className="text-[11.5px] text-[#8E8E93]">{p.note}</div>}
                      </div>
                      <div className="flex items-center gap-3">
                        <RewardBadges
                          astrites={p.astrites}
                          radiant={p.radiant_tide}
                          forging={p.forging_tide}
                          lustrous={p.lustrous_tide}
                        />
                        <span className="kh-num w-16 text-right text-[13px] font-bold" style={{ color: TINT.gold.ink }}>
                          +{fmtPulls(p.limited_char_pulls)} 抽
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 分类明细 */}
            {activeVersion.categories.map((cat: ResourceCategoryGroup) => {
              const collapsed = Boolean(collapsedCats[cat.key]);
              const excludedByToggle = cat.is_permanent && !includePermanent;
              const color = CAT_COLORS[cat.key] || IOS.blue;

              return (
                <div key={cat.key} className={`overflow-hidden rounded-[22px] bg-white ${excludedByToggle ? "opacity-55" : ""}`}>
                  <button
                    type="button"
                    onClick={() => toggleCatCollapse(cat.key)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3.5 text-left transition-colors hover:bg-[#F6F9FE]"
                  >
                    <div className="flex items-center gap-2">
                      {collapsed ? (
                        <ChevronRight className="h-4 w-4 text-[#C7C7CC]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#C7C7CC]" />
                      )}
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
                      <span className="text-[15px] font-bold text-black">{cat.title}</span>
                      <span className="kh-num text-[12px] text-[#8E8E93]">{cat.items.length} 项</span>
                      {excludedByToggle && <Badge tone="gray">未计入总计</Badge>}
                    </div>
                    <div className="flex items-center gap-3">
                      <RewardBadges
                        astrites={cat.astrites}
                        radiant={cat.radiant_tide}
                        forging={cat.forging_tide}
                        lustrous={cat.lustrous_tide}
                      />
                      <span className="kh-num w-[72px] text-right text-[14px] font-bold" style={{ color }}>
                        {fmtPulls(cat.limited_char_pulls)} 抽
                      </span>
                    </div>
                  </button>

                  {!collapsed && (
                    <div className="px-4 pb-2">
                      {cat.items.length === 0 ? (
                        <div className="border-t border-[#EDF2F9] py-4 text-center text-[12.5px] text-[#8E8E93]">
                          本版本该分类暂无条目
                        </div>
                      ) : (
                        cat.items.map((it, idx) => {
                          const pulls = itemCharPulls(it.astrites, it.radiant_tide);
                          return (
                            <div
                              key={`${cat.key}-${idx}-${it.raw_name}`}
                              className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF2F9] py-2.5"
                            >
                              <div className="min-w-0 flex-1 pr-2">
                                <div className="truncate text-[13.5px] font-semibold text-black">{it.name}</div>
                                {it.note && <div className="mt-0.5 text-[11.5px] text-[#8E8E93]">{it.note}</div>}
                              </div>
                              <div className="flex shrink-0 items-center gap-3">
                                <RewardBadges
                                  astrites={it.astrites}
                                  radiant={it.radiant_tide}
                                  forging={it.forging_tide}
                                  lustrous={it.lustrous_tide}
                                />
                                <span className="kh-num w-[72px] text-right text-[12.5px] font-semibold text-[#3A3A3C]">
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
          </>
        ) : viewTab === "history" && versions.length > 0 ? (
          <>
            {/* 历代均值 */}
            <div className="grid grid-cols-4 gap-3">
              <Group>
                <div className="text-[13px] font-semibold text-[#8E8E93]">已收录</div>
                <div className="kh-num mt-1.5 text-[24px] font-extrabold leading-none text-black">
                  {versions.length}
                  <span className="ml-1 text-[12px] font-medium text-[#8E8E93]">个版本</span>
                </div>
                <div className="kh-num mt-1.5 text-[12px] text-[#8E8E93]">
                  v{versions[versions.length - 1].version_code} ~ v{versions[0].version_code}
                </div>
              </Group>
              {(
                [
                  { k: "f2p" as const, label: "零氪均值", v: historyStats.avgF2p },
                  { k: "monthly" as const, label: "小月卡均值", v: historyStats.avgMonthly },
                  { k: "monthly_bp" as const, label: "大小月卡均值", v: historyStats.avgMonthlyBp },
                ] as const
              ).map((x) => (
                <Group key={x.k}>
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#8E8E93]">
                    <span className="h-2 w-2 rounded-full" style={{ background: TIER_COLORS[x.k] }} />
                    {x.label}
                  </div>
                  <div className="kh-num mt-1.5 text-[24px] font-extrabold leading-none" style={{ color: TIER_COLORS[x.k] }}>
                    {fmtPulls(x.v)}
                    <span className="ml-1 text-[12px] font-medium text-[#8E8E93]">抽</span>
                  </div>
                  <div className="mt-1.5 text-[12px] text-[#8E8E93]">限定角色抽 / 版本</div>
                </Group>
              ))}
            </div>

            {/* 历代表格 */}
            <div className="overflow-hidden rounded-[22px] bg-white">
              <div className="grid grid-cols-[170px_1fr_76px_76px_84px_72px] items-center gap-2 px-4 py-3 text-[12px] font-semibold text-[#8E8E93]">
                <span>版本</span>
                <span className="flex items-center gap-3">
                  <span>三档对比</span>
                  <span className="inline-flex items-center gap-1 font-normal">
                    <span className="h-2 w-2 rounded-full" style={{ background: TIER_COLORS.f2p }} />
                    零氪
                    <span className="ml-1.5 h-2 w-2 rounded-full" style={{ background: TIER_COLORS.monthly }} />
                    小月卡
                    <span className="ml-1.5 h-2 w-2 rounded-full" style={{ background: TIER_COLORS.monthly_bp }} />
                    +大月卡
                  </span>
                </span>
                <span className="text-right">零氪</span>
                <span className="text-right">小月卡</span>
                <span className="text-right">大小月卡</span>
                <span className="text-right">武 / 蓝</span>
              </div>

              {versions.map((v) => {
                const f = getTierTotals(v, "f2p", includePermanent);
                const m = getTierTotals(v, "monthly", includePermanent);
                const b = getTierTotals(v, "monthly_bp", includePermanent);
                const isLive = Boolean(currentVersionCode) && v.version_code === currentVersionCode;
                const isSelected = activeVersion?.version_code === v.version_code;
                const title = versionDisplayTitle(v, currentVersionCode, currentVersionName);

                const fW = (f.limited_char_pulls / historyStats.maxPulls) * 100;
                const mDeltaW = (Math.max(0, m.limited_char_pulls - f.limited_char_pulls) / historyStats.maxPulls) * 100;
                const bDeltaW = (Math.max(0, b.limited_char_pulls - m.limited_char_pulls) / historyStats.maxPulls) * 100;

                return (
                  <button
                    key={v.version_code}
                    type="button"
                    onClick={() => {
                      setSelectedVerCode(v.version_code);
                      setViewTab("detail");
                    }}
                    className={`grid w-full grid-cols-[170px_1fr_76px_76px_84px_72px] items-center gap-2 border-t border-[#EDF2F9] px-4 py-2.5 text-left transition-colors hover:bg-[#F6F9FE] ${
                      isSelected ? "bg-[#F2F7FF]" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="kh-num text-[14px] font-bold text-black">v{v.version_code}</span>
                        {isLive && (
                          <Badge tone="blue" solid>
                            当前
                          </Badge>
                        )}
                        {v.is_wip && <Badge tone="orange">更新中</Badge>}
                        <span className="kh-num text-[11px] text-[#8E8E93]">{v.total_days}天</span>
                      </div>
                      {title && <div className="truncate text-[11.5px] text-[#8E8E93]">{title}</div>}
                    </div>

                    <div className="pr-2">
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#E3ECF8]">
                        <div
                          style={{ width: `${fW}%`, background: TIER_COLORS.f2p }}
                          className="h-full"
                          title={`零氪：${fmtPulls(f.limited_char_pulls)} 抽`}
                        />
                        <div
                          style={{ width: `${mDeltaW}%`, background: TIER_COLORS.monthly }}
                          className="h-full"
                          title={`小月卡增量：${fmtDiffPulls(m.limited_char_pulls, f.limited_char_pulls)} 抽`}
                        />
                        <div
                          style={{ width: `${bDeltaW}%`, background: TIER_COLORS.monthly_bp }}
                          className="h-full"
                          title={`大月卡增量：${fmtDiffPulls(b.limited_char_pulls, m.limited_char_pulls)} 抽`}
                        />
                      </div>
                    </div>

                    <div className="kh-num text-right text-[13px] font-bold" style={{ color: TIER_COLORS.f2p }}>
                      {fmtPulls(f.limited_char_pulls)}
                    </div>
                    <div className="kh-num text-right text-[13px] font-bold" style={{ color: "#1F9D45" }}>
                      {fmtPulls(m.limited_char_pulls)}
                    </div>
                    <div className="kh-num text-right text-[13px] font-bold" style={{ color: "#D97706" }}>
                      {fmtPulls(b.limited_char_pulls)}
                    </div>
                    <div className="kh-num text-right text-[12px] text-[#8E8E93]">
                      {f.forging_tide} / {f.lustrous_tide}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
      </div>

      {/* 底部 */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 bg-white px-6 py-3.5">
        <div className="min-w-0 truncate text-[12px] text-[#8E8E93]">
          数据来源：Wuthering Waves Bookkeeping（已剔除国际服专属奖励）
          {resp && (
            <span className="kh-num ml-1.5">
              · {channelLabel(resp.source_channel)} · {resp.fetched_at}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {resp?.dataset.source_url && (
            <PillButton
              variant="tinted"
              icon={<ExternalLink className="h-3.5 w-3.5" />}
              onClick={() => invoke("open_external_url", { url: resp.dataset.source_url }).catch(() => {})}
            >
              查看原表
            </PillButton>
          )}
          <PillButton onClick={onClose}>关闭</PillButton>
        </div>
      </div>
    </IosSheet>
  );
}
