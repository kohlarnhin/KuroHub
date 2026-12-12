import React from "react";
import type { PoolAnalysis } from "../../types";
import { pityBarHex, type HistogramData } from "./gachaHelpers";

interface GachaSidebarProps {
  currentPool: PoolAnalysis;
  weaponPool: PoolAnalysis | null;
  histogramData: HistogramData;
}

export default function GachaSidebar({
  currentPool,
  weaponPool,
  histogramData,
}: GachaSidebarProps) {
  return (
    <div className="space-y-5">
      {/* 当前保底卡 */}
      <div className="rounded-2xl border border-[#EAE6DF] bg-white p-5">
        <h3 className="text-[14.5px] font-bold text-[#1C1917]">当前保底</h3>

        <div className="mt-3 flex items-baseline gap-1 font-mono">
          <span className="text-[28px] font-bold leading-none text-[#1C1917] tabular-nums">
            {currentPool.current_pity}
          </span>
          <span className="text-[13px] text-[#A8A29E]">
            / {currentPool.pity_cap} 抽
          </span>
        </div>

        <div className="mt-3 h-[5px] w-full overflow-hidden rounded-full bg-[var(--accent-track)]">
          {currentPool.current_pity > 0 && (
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.max(
                  3,
                  Math.min(
                    100,
                    (currentPool.current_pity /
                      Math.max(1, currentPool.pity_cap)) *
                      100
                  )
                )}%`,
                backgroundColor: pityBarHex(
                  currentPool.current_pity,
                  currentPool.pity_cap
                ),
              }}
            />
          )}
        </div>

        <div className="mt-2.5 text-[12px] text-[#78716C]">
          {currentPool.has_5050
            ? currentPool.next_is_guaranteed
              ? "下次是大保底（必出当期 UP）"
              : "下次是小保底 50/50"
            : currentPool.pool_type === 2 ||
              currentPool.pool_type === 11 ||
              currentPool.pool_type === 13
            ? "武器池 100% 不歪"
            : `距硬保底还差 ${Math.max(
                0,
                currentPool.pity_cap - currentPool.current_pity
              )} 抽`}
        </div>

        <div className="my-4 border-t border-[#F5F3EF]" />

        <div className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-[#78716C]">武器池</span>
              <span className="font-mono font-semibold text-[#1C1917] tabular-nums">
                {weaponPool?.current_pity ?? 0} / {weaponPool?.pity_cap ?? 80}
              </span>
            </div>
            <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-[var(--accent-track)]">
              {(weaponPool?.current_pity ?? 0) > 0 && (
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{
                    width: `${Math.min(
                      100,
                      ((weaponPool?.current_pity ?? 0) /
                        Math.max(1, weaponPool?.pity_cap ?? 80)) *
                        100
                    )}%`,
                  }}
                />
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-[#78716C]">四星保底</span>
              <span className="font-mono font-semibold text-[#1C1917] tabular-nums">
                {currentPool.current_four_pity} / 10
              </span>
            </div>
            <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-[var(--accent-track)]">
              {currentPool.current_four_pity > 0 && (
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{
                    width: `${Math.min(
                      100,
                      (currentPool.current_four_pity / 10) * 100
                    )}%`,
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 出金分布卡 */}
      <div className="rounded-2xl border border-[#EAE6DF] bg-white p-5">
        <h3 className="text-[14.5px] font-bold text-[#1C1917]">出金分布</h3>
        <div className="mt-1 text-[11.5px] text-[#A8A29E]">
          {histogramData.totalCount > 0 && histogramData.peakRange
            ? `${histogramData.totalCount} 个五星分别在第几抽出，最常见是 ${histogramData.peakRange} 抽`
            : "累计五星出金后自动生成分布直方图"}
        </div>

        <div className="mt-5 flex h-[108px] items-end gap-1.5">
          {histogramData.buckets.map((b, idx) => {
            const heightPct =
              b.count > 0
                ? Math.max(
                    16,
                    Math.round((b.count / histogramData.maxCount) * 100)
                  )
                : 0;
            const isPeak = idx === histogramData.peakIdx && b.count > 0;
            return (
              <div
                key={idx}
                className="flex h-full flex-1 flex-col justify-end"
                title={`${b.lo}–${b.hi} 抽：${b.count} 金`}
              >
                {b.count > 0 ? (
                  <div
                    className="w-full rounded-t-[4px] transition-all"
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: isPeak ? "var(--accent)" : "var(--accent-bar-muted)",
                    }}
                  />
                ) : (
                  <div className="h-[3px] w-full rounded-full bg-[var(--accent-track)]" />
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-2 flex items-center justify-between font-mono text-[10.5px] text-[#A8A29E]">
          <span>1</span>
          <span>{Math.round(histogramData.cap * 0.5)}</span>
          <span>{Math.round(histogramData.cap * 0.8)}</span>
          <span>{histogramData.cap}</span>
        </div>
      </div>
    </div>
  );
}
