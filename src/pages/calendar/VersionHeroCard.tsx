import React from "react";
import { Sparkles } from "lucide-react";
import type { VersionTimelineInfo } from "../../types";
import { fmtCountdown, shortDateOnly } from "../../utils/format";

interface VersionHeroCardProps {
  version: VersionTimelineInfo;
  nowUnix: number;
}

export default function VersionHeroCard({
  version,
  nowUnix,
}: VersionHeroCardProps) {
  const total = Math.max(1, version.end_unix - version.start_unix);
  const elapsed = Math.max(0, Math.min(total, nowUnix - version.start_unix));
  const remain = Math.max(0, version.end_unix - nowUnix);
  const pct = Math.min(100, Math.max(0, Math.round((elapsed / total) * 100)));
  const elapsedDays = Math.floor(elapsed / 86400);
  const nextOpenRemain = Math.max(0, version.next_open_unix - nowUnix);

  return (
    <section className="grid grid-cols-1 rounded-2xl border border-[#EAE6DF] bg-white lg:grid-cols-[minmax(0,1fr)_330px]">
      <div className="px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg bg-[var(--accent)] px-2.5 py-0.5 font-mono text-[12px] font-bold text-white">
              v{version.version_code}
            </span>
            <h2 className="text-[16px] font-bold text-[#1C1917]">
              {version.version_name ? `「${version.version_name}」` : "当前版本"}
            </h2>
            <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
              共 {version.total_days} 天
            </span>
          </div>

          <span className="font-mono text-[11.5px] text-[#A8A29E]">
            {shortDateOnly(version.start_time)} 04:00 ~{" "}
            {shortDateOnly(version.end_time)} 03:59
          </span>
        </div>

        <div className="mt-3 flex items-center gap-4">
          <div className="h-[7px] flex-1 overflow-hidden rounded-full bg-[var(--accent-track)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="shrink-0 text-[12px] text-[#57534E]">
            已过{" "}
            <strong className="font-mono text-[#1C1917]">{elapsedDays}</strong>{" "}
            天 · 剩余{" "}
            <strong className="font-mono text-[var(--accent)]">
              {fmtCountdown(remain)}
            </strong>
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-[#F5F3EF] px-6 py-4 lg:border-t-0 lg:border-l">
        <div>
          <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#78716C]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
            下一版本预计开启
          </div>
          <div className="mt-0.5 font-mono text-[18px] font-bold text-[#1C1917] tabular-nums">
            {shortDateOnly(version.next_open_time)}
          </div>
          <div className="text-[11px] text-[#A8A29E]">
            {version.next_maint_time.slice(11, 16)} 维护 · 约{" "}
            {version.next_open_time.slice(11, 16)} 开服
          </div>
        </div>
        <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-right">
          <div className="text-[10.5px] text-[#78716C]">距开服</div>
          <div className="font-mono text-[13px] font-bold text-[var(--accent)] tabular-nums">
            {fmtCountdown(nextOpenRemain)}
          </div>
        </div>
      </div>
    </section>
  );
}
