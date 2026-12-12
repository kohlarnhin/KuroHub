import React from "react";
import type { GachaAccountAnalysis, PoolAnalysis } from "../../types";

export const GACHA_PAGE_SIZE = 30;

export function isHighPity(pity: number, cap = 80): boolean {
  return pity > (cap === 50 ? 40 : 65);
}

export function pityBarHex(pity: number, cap = 80): string {
  return isHighPity(pity, cap) ? "#C43E4B" : "#B07D32";
}

export function shortFullMinute(ts: string): string {
  if (!ts) return "--";
  return ts.length >= 16 ? ts.slice(0, 16) : ts;
}

export function accountDisplayName(
  alias: string,
  roleName: string | undefined,
  region: string,
  serverLabel: string
): string {
  if (alias.trim()) return alias.trim();
  if (roleName && roleName.trim()) return roleName.trim();
  return region === "global" ? serverLabel || "国际服账号" : "国服账号";
}

export function avatarChar(
  alias: string,
  roleName: string | undefined,
  region: string
): string {
  const t = alias.trim() || (roleName ? roleName.trim() : "");
  if (t.length > 0) return Array.from(t)[0].toUpperCase();
  return region === "global" ? "G" : "国";
}

export interface HistogramData {
  buckets: { lo: number; hi: number; count: number }[];
  maxCount: number;
  peakIdx: number;
  totalCount: number;
  peakRange: string | null;
  cap: number;
}

export function buildPityHistogram(
  analysis: GachaAccountAnalysis | null,
  currentPool: PoolAnalysis | null
): HistogramData {
  const cap = currentPool?.pity_cap ?? 80;
  const binSize = cap / 10;
  const buckets = Array.from({ length: 10 }, (_, idx) => {
    const lo = Math.floor(idx * binSize) + 1;
    const hi = Math.floor((idx + 1) * binSize);
    return { lo, hi, count: 0 };
  });
  const sourceFives =
    analysis?.pools.flatMap((p) => (p.pity_cap === cap ? p.five_stars : [])) ??
    [];
  for (const f of sourceFives) {
    const idx = Math.min(9, Math.max(0, Math.floor((f.pity - 1) / binSize)));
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
    totalCount: sourceFives.length,
    peakRange:
      peakIdx >= 0 ? `${buckets[peakIdx].lo}–${buckets[peakIdx].hi}` : null,
    cap,
  };
}

export function OutcomeTag({
  outcome,
  has5050,
}: {
  outcome: string;
  has5050: boolean;
}) {
  if (!has5050 || outcome === "normal") {
    return (
      <span className="inline-flex items-center rounded-md border border-[#EAE6DF] bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-[#57534E]">
        出金
      </span>
    );
  }
  if (outcome === "up_won") {
    return (
      <span className="inline-flex items-center rounded-md border border-[#EAE6DF] bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-[#57534E]">
        UP
      </span>
    );
  }
  if (outcome === "up_guaranteed") {
    return (
      <span className="inline-flex items-center rounded-md border border-[#E5CFA8] bg-[#FBF6EC] px-1.5 py-0.5 text-[10.5px] font-medium text-[#966824]">
        大保底
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-[#F1C7CC] bg-[#FDF4F5] px-1.5 py-0.5 text-[10.5px] font-medium text-[#C43E4B]">
      歪了
    </span>
  );
}
