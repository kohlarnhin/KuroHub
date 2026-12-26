import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronRight } from "lucide-react";
import type { VersionResourcesResponse, VersionTimelineInfo } from "../../types";
import { BigNumber, HeroWidget, Progress } from "../../components/ui/ios";
import { fmtCountdown, shortDateOnly } from "../../utils/format";
import { shortSpan, unixMonthDay } from "./calendarUi";

interface VersionHeroCardProps {
  version: VersionTimelineInfo;
  nowUnix: number;
  /** 点击资源区打开版本资源明细 */
  onOpenResources: () => void;
}

interface TierPulls {
  f2p: number;
  monthly: number;
  monthlyBp: number;
  astrites: number;
}

/** 当前版本主卡：版本倒计时 + 本版本三档可得限定角色抽（点击看明细） */
export default function VersionHeroCard({ version, nowUnix, onOpenResources }: VersionHeroCardProps) {
  const [res, setRes] = useState<TierPulls | null>(null);
  const [resState, setResState] = useState<"loading" | "ok" | "none">("loading");

  useEffect(() => {
    let alive = true;
    invoke<VersionResourcesResponse>("get_wuwa_version_resources", { forceRefresh: false })
      .then((data) => {
        if (!alive) return;
        const list = data.dataset.versions || [];
        const v = list.find((x) => x.version_code === (version.version_code || "").trim()) ?? list[0];
        if (!v) {
          setResState("none");
          return;
        }
        setRes({
          f2p: v.totals.f2p.limited_char_pulls,
          monthly: v.totals.monthly.limited_char_pulls,
          monthlyBp: v.totals.monthly_bp.limited_char_pulls,
          astrites: v.totals.f2p.astrites,
        });
        setResState("ok");
      })
      .catch(() => alive && setResState("none"));
    return () => {
      alive = false;
    };
  }, [version.version_code]);

  const total = Math.max(1, version.end_unix - version.start_unix);
  const elapsed = Math.max(0, Math.min(total, nowUnix - version.start_unix));
  const remain = Math.max(0, version.end_unix - nowUnix);
  const remainDays = Math.floor(remain / 86400);
  const remainHours = Math.floor((remain % 86400) / 3600);
  const elapsedDays = Math.floor(elapsed / 86400);
  const totalDays = version.total_days || Math.round(total / 86400);
  const nextOpenRemain = Math.max(0, version.next_open_unix - nowUnix);
  const nextOpenDay =
    shortDateOnly(version.next_open_time || "").replace(/^\d{4}-/, "") ||
    unixMonthDay(version.next_open_unix);

  const tiers: { k: string; label: string; v?: number; color: string }[] = [
    { k: "f2p", label: "零氪", v: res?.f2p, color: "#007AFF" },
    { k: "monthly", label: "小月卡", v: res?.monthly, color: "#1F9D45" },
    { k: "bp", label: "大小月卡", v: res?.monthlyBp, color: "#D97706" },
  ];

  return (
    <HeroWidget tone="purple" className="flex h-full min-w-0 flex-col !p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="kh-num truncate text-[13px] font-semibold text-[#5856D6]">
          当前版本 · {shortSpan(version.start_time, version.end_time, version.start_unix, version.end_unix)}
        </span>
        <span className="kh-num rounded-full bg-white/80 px-2.5 py-0.5 text-[12px] font-bold text-[#5856D6]">
          v{version.version_code}
        </span>
      </div>
      <div className="mt-1 truncate text-[19px] font-bold leading-tight text-[#0F1F38]" title={version.version_name}>
        {version.version_name || "当前版本"}
      </div>

      <div className="mt-2 flex items-end gap-2">
        <BigNumber value={remainDays} unit="天" size={40} color="#0F1F38" />
        <span className="kh-num mb-1 truncate text-[12.5px] font-semibold text-[#5B6B80]">
          {remainHours} 时后结束 · 已过 {elapsedDays}/{totalDays} 天
        </span>
      </div>
      <Progress value={elapsed / total} color="#5856D6" track="rgba(88,86,214,.14)" height={6} className="mt-2.5" />
      <div
        className="kh-num mt-1.5 truncate text-[12px] text-[#5B6B80]"
        title={`${version.next_maint_time ? `${version.next_maint_time.slice(11, 16)} 维护 · ` : ""}距开服 ${fmtCountdown(nextOpenRemain)}`}
      >
        下版本 {nextOpenDay || "待定"}
      </div>

      {/* 本版本资源 */}
      <button
        type="button"
        onClick={onOpenResources}
        className="mt-auto block w-full rounded-[18px] bg-white/80 p-3 text-left transition-colors hover:bg-white"
        title="查看本版本资源明细、切换历代版本"
      >
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold text-[#5856D6]">本版本可得 · 限定角色抽</span>
          <span className="inline-flex items-center text-[12px] font-semibold text-[#5856D6]">
            明细
            <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {tiers.map((t) => (
            <div key={t.k} className="min-w-0">
              <div className="truncate text-[11.5px] font-semibold text-[#5B6B80]">{t.label}</div>
              <div className="kh-num mt-0.5 truncate text-[20px] font-extrabold leading-none" style={{ color: t.color }}>
                {resState === "ok" && t.v !== undefined ? t.v.toFixed(1) : resState === "loading" ? "…" : "--"}
              </div>
            </div>
          ))}
        </div>
      </button>
    </HeroWidget>
  );
}
