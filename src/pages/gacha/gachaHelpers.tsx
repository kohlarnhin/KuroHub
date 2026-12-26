import React from "react";
import { Badge, IOS, type Tone } from "../../components/ui/ios";
import type { FiveStarEntry, GachaAccountAnalysis, PoolAnalysis } from "../../types";

export const GACHA_PAGE_SIZE = 30;

/** 高水位判定（50 抽池 >40，80 抽池 >65） */
export function isHighPity(pity: number, cap = 80): boolean {
  return pity > (cap === 50 ? 40 : 65);
}

export function pityBarHex(pity: number, cap = 80): string {
  return isHighPity(pity, cap) ? IOS.red : IOS.blue;
}

/** 出金抽数颜色：≤35 绿、≥65 红，其余黑 */
export function pityInk(pity: number): string {
  if (pity <= 35) return "#1F9D45";
  if (pity >= 65) return IOS.red;
  return "#000000";
}

export function shortFullMinute(ts: string): string {
  if (!ts) return "--";
  return ts.length >= 16 ? ts.slice(0, 16) : ts;
}

/** 2026-10-20 12:00:00 → 2026.10.20 */
export function shortDay(ts: string): string {
  if (!ts) return "--";
  const m = ts.match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : ts.slice(0, 10);
}

export function accountDisplayName(
  alias: string,
  roleName: string | undefined,
  region: string,
  serverLabel: string
): string {
  if (alias && alias.trim()) return alias.trim();
  if (roleName && roleName.trim()) return roleName.trim();
  return region === "global" ? serverLabel || "国际服账号" : "国服账号";
}

export function avatarChar(
  alias: string,
  roleName: string | undefined,
  region: string
): string {
  const t = (alias || "").trim() || (roleName ? roleName.trim() : "");
  if (t.length > 0) return Array.from(t)[0].toUpperCase();
  return region === "global" ? "G" : "国";
}

/* ------------------------------------------------------------------ */
/* 出金结果                                                            */
/* ------------------------------------------------------------------ */

export interface OutcomeMeta {
  label: string;
  ring: string;
  tone: Tone;
}

/** 不歪 #FF9500 / 大保底 #5856D6 / 歪 #FF3B30 / 无 50:50 的池为「出金」 */
export function outcomeMeta(outcome: string, has5050: boolean): OutcomeMeta {
  if (has5050 && outcome === "up_won") return { label: "不歪", ring: IOS.orange, tone: "orange" };
  if (has5050 && outcome === "up_guaranteed") return { label: "大保底", ring: IOS.purple, tone: "purple" };
  if (has5050 && outcome === "off_banner") return { label: "歪了", ring: IOS.red, tone: "red" };
  return { label: "出金", ring: "#C9902E", tone: "gold" };
}

export function OutcomeTag({ outcome, has5050 }: { outcome: string; has5050: boolean }) {
  const m = outcomeMeta(outcome, has5050);
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

/* ------------------------------------------------------------------ */
/* 出金分布                                                            */
/* ------------------------------------------------------------------ */

export interface HistogramData {
  buckets: { lo: number; hi: number; count: number }[];
  maxCount: number;
  peakIdx: number;
  totalCount: number;
  peakRange: string | null;
  cap: number;
  minPity: number;
  maxPity: number;
  /** 数据来自当前卡池（false = 当前池无五星，改用全部卡池） */
  fromPool: boolean;
}

export function buildPityHistogram(
  analysis: GachaAccountAnalysis | null,
  currentPool: PoolAnalysis | null,
  binCount = 10
): HistogramData {
  const cap = currentPool?.pity_cap ?? 80;
  const fromPool = !!currentPool && currentPool.five_stars.length > 0;
  const source: FiveStarEntry[] = fromPool
    ? currentPool!.five_stars
    : analysis?.pools.flatMap((p) => p.five_stars) ?? [];
  const binSize = cap / binCount;
  const buckets = Array.from({ length: binCount }, (_, idx) => ({
    lo: Math.floor(idx * binSize) + 1,
    hi: Math.floor((idx + 1) * binSize),
    count: 0,
  }));
  let minPity = Infinity;
  let maxPity = 0;
  for (const f of source) {
    const p = Math.max(1, Math.min(cap, f.pity));
    minPity = Math.min(minPity, p);
    maxPity = Math.max(maxPity, p);
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor((p - 1) / binSize)));
    buckets[idx].count += 1;
  }
  let peakIdx = -1;
  let peakCount = 0;
  buckets.forEach((b, i) => {
    if (b.count > peakCount) {
      peakCount = b.count;
      peakIdx = i;
    }
  });
  return {
    buckets,
    maxCount: Math.max(1, peakCount),
    peakIdx,
    totalCount: source.length,
    peakRange: peakIdx >= 0 ? `${buckets[peakIdx].lo}–${buckets[peakIdx].hi}` : null,
    cap,
    minPity: Number.isFinite(minPity) ? minPity : 0,
    maxPity,
    fromPool,
  };
}

/** 全部卡池五星按时间倒序 */
export function recentFiveStars(analysis: GachaAccountAnalysis | null, limit = 5) {
  if (!analysis) return [] as (FiveStarEntry & { has5050: boolean })[];
  return analysis.pools
    .flatMap((p) => p.five_stars.map((f) => ({ ...f, has5050: p.has_5050 })))
    .sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0))
    .slice(0, limit);
}

/* ------------------------------------------------------------------ */
/* iOS 风弹窗                                                          */
/* ------------------------------------------------------------------ */

export function GachaModal({
  open,
  title,
  onClose,
  children,
  footer,
  width = 460,
}: {
  open: boolean;
  title: React.ReactNode;
  onClose: () => void;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full rounded-[28px] bg-white p-6 shadow-[0_20px_60px_rgba(0,0,0,0.18)]"
        style={{ maxWidth: width }}
      >
        <div className="text-[17px] font-bold text-black">{title}</div>
        {children && <div className="mt-3 text-[13px] leading-relaxed text-[#3A3A3C]">{children}</div>}
        {footer && <div className="mt-6 flex items-center justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}
