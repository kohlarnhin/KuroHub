import React from "react";
import { HeroWidget, WidgetHeader } from "../../components/ui/ios";
import type { GachaAccountAnalysis, PoolAnalysis } from "../../types";

interface GachaSidebarProps {
  /** 当前选中的卡池 */
  currentPool: PoolAnalysis;
  /** 账号整体分析（无 50:50 的池用账号整体不歪率） */
  analysis: GachaAccountAnalysis;
}

function Ring({
  r,
  stroke,
  value,
  track,
  color,
}: {
  r: number;
  stroke: number;
  value: number;
  track: string;
  color: string;
}) {
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <>
      <circle cx="120" cy="120" r={r} fill="none" stroke={track} strokeWidth={stroke} />
      {v > 0 && (
        <circle
          cx="120"
          cy="120"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
        />
      )}
    </>
  );
}

/** 左侧蓝色主卡：当前水位（外圈距保底、内圈不歪率） */
export default function GachaSidebar({ currentPool, analysis }: GachaSidebarProps) {
  const cap = Math.max(1, currentPool.pity_cap);
  const pity = currentPool.current_pity;
  const left = Math.max(0, cap - pity);

  const usePoolRate = currentPool.has_5050 && currentPool.total_5050_count > 0;
  const rateTotal = usePoolRate ? currentPool.total_5050_count : analysis.overall_total_5050;
  const rateWon = usePoolRate ? currentPool.won_5050_count : analysis.overall_won_5050;
  const rate = usePoolRate ? currentPool.win_5050_rate : analysis.overall_win_5050_rate;
  const hasRate = rateTotal > 0;

  // 武器 UP 池（2 / 11 / 13）无 50:50，必出当期 UP
  const isWeaponUp = [2, 11, 13].includes(currentPool.pool_type);
  const nextLabel = currentPool.has_5050
    ? currentPool.next_is_guaranteed
      ? "大保底"
      : "小保底"
    : isWeaponUp
      ? "必出 UP"
      : "常驻五星";
  const nextHint = currentPool.has_5050
    ? currentPool.next_is_guaranteed
      ? "必出当期 UP"
      : "50% 出 UP"
    : isWeaponUp
      ? "武器池不歪"
      : `${cap} 抽内必出`;

  return (
    <HeroWidget tone="blue" className="flex shrink-0 items-center gap-5 !p-5">
      {/* 双环：外圈距保底、内圈不歪率 */}
      <div className="relative h-[176px] w-[176px] shrink-0">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 240 240">
          <Ring r={106} stroke={18} value={pity / cap} track="rgba(0,122,255,.10)" color="#007AFF" />
          <Ring
            r={78}
            stroke={14}
            value={hasRate ? rate / 100 : 0}
            track="rgba(245,184,0,.16)"
            color="#F5B800"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[12px] font-semibold text-[#5B6B80]">已垫</span>
          <span className="kh-num text-[48px] font-extrabold leading-none text-[#007AFF]">{pity}</span>
          <span className="kh-num mt-0.5 text-[12px] font-semibold text-[#5B6B80]">/ {cap} 抽</span>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <WidgetHeader
          onHero
          label="当前水位"
          right={<span className="kh-num text-[#5B6B80]">本池 {currentPool.total_pulls} 抽</span>}
        />
        <div className="grid grid-cols-2 gap-2.5">
          <div className="min-w-0 rounded-[18px] bg-white/[0.72] p-3">
            <div className="text-[12px] font-semibold text-[#5B6B80]">距保底</div>
            <div className="kh-num mt-1 text-[24px] font-extrabold leading-none text-[#0F1F38]">
              {left}
              <span className="ml-1 text-[12px] font-semibold text-[#5B6B80]">抽</span>
            </div>
            <div className="kh-num mt-1.5 truncate text-[12px] text-[#5B6B80]">
              四星 {currentPool.current_four_pity}/10
            </div>
          </div>
          <div className="min-w-0 rounded-[18px] bg-white/[0.72] p-3">
            <div className="text-[12px] font-semibold text-[#5B6B80]">下一金</div>
            <div className="mt-1 truncate text-[20px] font-extrabold leading-[24px] text-[#0F1F38]">{nextLabel}</div>
            <div className="kh-num mt-1.5 truncate text-[12px] text-[#5B6B80]">
              {hasRate && usePoolRate ? `${nextHint} · 中 ${rateWon}/${rateTotal}` : nextHint}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] font-semibold text-[#5B6B80]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#007AFF]" />
            外圈 距保底
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#F5B800]" />
            内圈 {usePoolRate ? "本池不歪" : "不歪率"}
            <span className="kh-num">{hasRate ? `${Math.round(rate)}%` : "--"}</span>
          </span>
        </div>
      </div>
    </HeroWidget>
  );
}
