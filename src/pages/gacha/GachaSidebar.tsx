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
    <HeroWidget tone="blue" className="flex h-full min-h-0 flex-col">
      <WidgetHeader
        onHero
        label="当前水位"
        right={<span className="kh-num text-white/85">本池 {currentPool.total_pulls} 抽</span>}
      />

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 py-3">
        <div className="relative h-[240px] w-[240px] shrink-0">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 240 240">
            <Ring r={106} stroke={16} value={pity / cap} track="rgba(255,255,255,.18)" color="#FFFFFF" />
            <Ring
              r={80}
              stroke={12}
              value={hasRate ? rate / 100 : 0}
              track="rgba(255,255,255,.14)"
              color="#FFD60A"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[13px] font-semibold text-white/75">已垫</span>
            <span className="kh-num text-[64px] font-extrabold leading-none">{pity}</span>
            <span className="kh-num mt-1 text-[13px] font-semibold text-white/75">/ {cap} 抽</span>
          </div>
        </div>

        <div className="flex items-center justify-center gap-5 text-[12px] font-semibold text-white/85">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-white" />
          外圈 距保底
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#FFD60A]" />
          内圈 {usePoolRate ? "本池不歪" : "不歪率"}
          <span className="kh-num">{hasRate ? `${Math.round(rate)}%` : "--"}</span>
        </span>
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-2 gap-2.5">
        <div className="rounded-[18px] bg-white/[0.16] p-3.5">
          <div className="text-[12px] font-semibold text-white/75">距保底</div>
          <div className="kh-num mt-1 text-[26px] font-extrabold leading-none">
            {left}
            <span className="ml-1 text-[13px] font-semibold text-white/70">抽</span>
          </div>
          <div className="kh-num mt-1.5 truncate text-[12px] text-white/70">
            四星 {currentPool.current_four_pity}/10
          </div>
        </div>
        <div className="rounded-[18px] bg-white/[0.16] p-3.5">
          <div className="text-[12px] font-semibold text-white/75">下一金</div>
          <div className="mt-1 text-[22px] font-extrabold leading-[26px]">{nextLabel}</div>
          <div className="kh-num mt-1.5 truncate text-[12px] text-white/70">
            {hasRate && usePoolRate ? `${nextHint} · 中 ${rateWon}/${rateTotal}` : nextHint}
          </div>
        </div>
      </div>
    </HeroWidget>
  );
}
