import React from "react";
import {
  BigNumber,
  RoleAvatar,
  TINT,
  TintWidget,
  Widget,
  WidgetHeader,
  IOS,
} from "../../components/ui/ios";
import type { GachaAccountAnalysis } from "../../types";
import { pityInk, recentFiveStars, type HistogramData } from "./gachaHelpers";

interface GachaOverviewGridProps {
  analysis: GachaAccountAnalysis;
  histogramData: HistogramData;
}

function barColor(lo: number, hi: number, isPeak: boolean): string {
  if (isPeak) return IOS.blue;
  const mid = (lo + hi) / 2;
  if (mid <= 35) return "#9BE3AE";
  if (mid >= 65) return "#FFB3AD";
  return "#B9D6FF";
}

/** 右上三张小组件：累计唤取 / 五星 / 出金分布 */
export default function GachaOverviewGrid({ analysis, histogramData: h }: GachaOverviewGridProps) {
  const upFive = analysis.pools.reduce((acc, p) => acc + p.up_five_star_count, 0);
  const stdFive = Math.max(0, analysis.total_five_stars - upFive);
  const recent = recentFiveStars(analysis, 5);
  const gold = TINT.gold;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-[auto_minmax(0,1fr)] gap-4">
      {/* 累计唤取 */}
      <Widget className="flex min-w-0 flex-col justify-between !p-5">
        <WidgetHeader label="累计唤取" right={analysis.luck_rank || undefined} />
        <div className="mt-3">
          <BigNumber value={analysis.total_pulls.toLocaleString()} unit="抽" size={34} />
          <div className="kh-num mt-2 truncate text-[13px] text-[#8E8E93]">
            约 {analysis.total_astrite.toLocaleString()} 星声
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-[18px] bg-[#F3F7FD] px-3 py-2.5">
            <div className="text-[12px] text-[#8E8E93]">平均出金</div>
            <div className="kh-num mt-0.5 text-[18px] font-bold leading-tight">
              {analysis.overall_avg_pity > 0 ? analysis.overall_avg_pity.toFixed(1) : "--"}
            </div>
          </div>
          <div className="rounded-[18px] bg-[#F3F7FD] px-3 py-2.5">
            <div className="text-[12px] text-[#8E8E93]">四星</div>
            <div className="kh-num mt-0.5 text-[18px] font-bold leading-tight">
              {analysis.total_four_stars}
            </div>
          </div>
        </div>
      </Widget>

      {/* 五星（金色色卡） */}
      <TintWidget tone="gold" className="flex min-w-0 flex-col justify-between !p-5">
        <WidgetHeader
          tone="gold"
          label="五星"
          right={
            <span style={{ color: gold.label }} className="kh-num">
              不歪 {analysis.overall_total_5050 > 0 ? `${Math.round(analysis.overall_win_5050_rate)}%` : "--"}
            </span>
          }
        />
        <div className="mt-3">
          <BigNumber value={analysis.total_five_stars} unit="金" size={34} color={gold.ink} />
          <div className="kh-num mt-2 truncate text-[13px]" style={{ color: gold.label }}>
            UP {upFive} · 常驻 {stdFive}
          </div>
        </div>
        <div className="mt-3 flex h-[46px] items-center pl-1">
          {recent.length === 0 ? (
            <span className="text-[13px]" style={{ color: gold.label }}>
              暂无五星
            </span>
          ) : (
            recent.map((f, i) => (
              <div
                key={`${f.name}-${f.time}-${i}`}
                className="-ml-2 first:ml-0 rounded-full"
                style={{ zIndex: recent.length - i, boxShadow: `0 0 0 3px ${gold.bg}` }}
                title={`${f.name} · ${f.pity} 抽`}
              >
                <RoleAvatar
                  id={f.resource_id}
                  name={f.name}
                  size={40}
                  className="block"
                />
              </div>
            ))
          )}
        </div>
      </TintWidget>

      {/* 出金分布 */}
      <Widget className="col-span-2 flex min-h-[200px] min-w-0 flex-col !p-5">
        <WidgetHeader
          label="出金分布"
          right={h.totalCount > 0 ? (h.fromPool ? `本池 ${h.totalCount} 金` : `全部 ${h.totalCount} 金`) : undefined}
        />
        <div className="mt-3 flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-[56px] flex-1 items-end gap-[6px]">
            {h.buckets.map((b, idx) => {
              const isPeak = idx === h.peakIdx && b.count > 0;
              const pct = b.count > 0 ? Math.max(14, Math.round((b.count / h.maxCount) * 100)) : 0;
              return (
                <div
                  key={idx}
                  className="flex h-full flex-1 flex-col justify-end"
                  title={`${b.lo}–${b.hi} 抽：${b.count} 金`}
                >
                  {b.count > 0 ? (
                    <div
                      className="w-full rounded-[5px]"
                      style={{ height: `${pct}%`, background: barColor(b.lo, b.hi, isPeak) }}
                    />
                  ) : (
                    <div className="h-[4px] w-full rounded-full bg-[#E6EEF9]" />
                  )}
                </div>
              );
            })}
          </div>
          <div className="kh-num mt-1.5 flex justify-between text-[11px] text-[#AEAEB2]">
            <span>1</span>
            <span>{Math.round(h.cap / 2)}</span>
            <span>{h.cap}</span>
          </div>
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          {[
            { k: "最欧", v: h.minPity > 0 ? h.minPity : "--", c: h.minPity > 0 ? pityInk(h.minPity) : "#000" },
            { k: "最非", v: h.maxPity > 0 ? h.maxPity : "--", c: h.maxPity > 0 ? pityInk(h.maxPity) : "#000" },
            { k: "集中", v: h.peakRange ?? "--", c: IOS.blue },
          ].map((s) => (
            <div key={s.k} className="min-w-0 rounded-[14px] bg-[#F3F7FD] px-2.5 py-2">
              <div className="text-[11px] text-[#8E8E93]">{s.k}</div>
              <div className="kh-num truncate text-[15px] font-bold leading-tight" style={{ color: s.c }}>
                {s.v}
              </div>
            </div>
          ))}
        </div>
      </Widget>
    </div>
  );
}
