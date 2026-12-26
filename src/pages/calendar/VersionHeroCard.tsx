import React from "react";
import type { VersionTimelineInfo } from "../../types";
import { BigNumber, HeroWidget, Progress } from "../../components/ui/ios";
import { fmtCountdown, shortDateOnly } from "../../utils/format";
import { shortSpan, unixMonthDay } from "./calendarUi";

interface VersionHeroCardProps {
  version: VersionTimelineInfo;
  nowUnix: number;
}

/** 当前版本主卡：版本倒计时 + 进度 + 下版本 */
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

  return (
    <HeroWidget tone="purple" className="flex h-full min-w-0 flex-col !p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="kh-num truncate text-[13px] font-semibold text-[#8E8E93]">
          当前版本 · {shortSpan(version.start_time, version.end_time, version.start_unix, version.end_unix)}
        </span>
        <span className="kh-num rounded-full bg-white/80 px-2.5 py-0.5 text-[12px] font-bold text-[#8E8E93]">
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
      <Progress value={elapsed / total} color="#007AFF" track="rgba(0,122,255,.12)" height={6} className="mt-2.5" />
      <div
        className="kh-num mt-auto truncate pt-3 text-[12.5px] text-[#8E8E93]"
        title={`${version.next_maint_time ? `${version.next_maint_time.slice(11, 16)} 维护 · ` : ""}距开服 ${fmtCountdown(nextOpenRemain)}`}
      >
        下版本 {nextOpenDay || "待定"}
      </div>

    </HeroWidget>
  );
}
