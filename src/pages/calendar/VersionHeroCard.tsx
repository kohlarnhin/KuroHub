import React from "react";
import type { VersionTimelineInfo } from "../../types";
import { BigNumber, HeroWidget, Progress } from "../../components/ui/ios";
import { fmtCountdown, shortDateOnly } from "../../utils/format";
import { shortSpan, unixMonthDay } from "./calendarUi";

interface VersionHeroCardProps {
  version: VersionTimelineInfo;
  nowUnix: number;
}

/** 紫色主卡：当前版本 + 大号剩余天数 + 进度条 */
export default function VersionHeroCard({ version, nowUnix }: VersionHeroCardProps) {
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
  const nextOpenClock = (version.next_open_time || "").slice(11, 16);

  return (
    <HeroWidget tone="purple" className="flex h-full min-w-0 flex-col p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="kh-num truncate text-[13px] font-semibold text-white/85">
          当前版本 · {shortSpan(version.start_time, version.end_time, version.start_unix, version.end_unix)}
        </span>
        <span className="kh-num rounded-full bg-white/20 px-2.5 py-0.5 text-[12px] font-bold">
          v{version.version_code}
        </span>
      </div>
      <div className="mt-1 truncate text-[19px] font-bold leading-tight" title={version.version_name}>
        {version.version_name || "当前版本"}
      </div>

      <div className="mt-3 flex items-end gap-2">
        <BigNumber value={remainDays} unit="天" size={46} />
        <span className="kh-num mb-1 text-[13px] font-semibold text-white/75">{remainHours} 时后结束</span>
      </div>

      <Progress value={elapsed / total} color="#5856D6" track="rgba(88,86,214,.14)" height={6} className="mt-3" />

      <div className="mt-auto grid grid-cols-2 gap-2 pt-3">
        <div className="rounded-[14px] bg-white/15 px-3 py-2">
          <div className="text-[11px] text-white/75">已过</div>
          <div className="kh-num mt-0.5 text-[15px] font-bold">
            {elapsedDays}
            <span className="text-[12px] font-medium text-white/70"> / {totalDays} 天</span>
          </div>
        </div>
        <div className="rounded-[14px] bg-white/15 px-3 py-2" title={`${version.next_maint_time ? `${version.next_maint_time.slice(11, 16)} 维护 · ` : ""}距开服 ${fmtCountdown(nextOpenRemain)}`}>
          <div className="text-[11px] text-white/75">下版本</div>
          <div className="kh-num mt-0.5 truncate text-[15px] font-bold">
            {nextOpenDay || "待定"}
            {nextOpenClock && <span className="text-[12px] font-medium text-white/70"> {nextOpenClock}</span>}
          </div>
        </div>
      </div>
    </HeroWidget>
  );
}
