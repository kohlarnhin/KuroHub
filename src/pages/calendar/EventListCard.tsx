import React, { useMemo, useState } from "react";
import { ChevronRight, Clock } from "lucide-react";
import type { CalendarEvent } from "../../types";
import { fmtCountdown, shortRange } from "../../utils/format";

const EVENT_CAT_META: Record<string, { label: string; cls: string }> = {
  double_drop: { label: "双倍掉落", cls: "bg-[#FFFBEB] text-[#B45309]" },
  signin: { label: "签到赠礼", cls: "bg-[#ECFDF5] text-[#15803D]" },
  battlepass: { label: "先约电台", cls: "bg-[#F5F3FF] text-[#7C3AED]" },
  event: { label: "版本活动", cls: "bg-[var(--accent-soft)] text-[var(--accent)]" },
};

interface EventListCardProps {
  events: CalendarEvent[];
  nowUnix: number;
  onSelectEvent: (ev: CalendarEvent) => void;
}

export default function EventListCard({
  events,
  nowUnix,
  onSelectEvent,
}: EventListCardProps) {
  const [filter, setFilter] = useState<"active" | "all">("active");
  const [brokenIcons, setBrokenIcons] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    if (filter === "all") return events;
    return events.filter((e) => e.end_unix > nowUnix);
  }, [events, filter, nowUnix]);

  return (
    <div className="rounded-2xl border border-[#EAE6DF] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-[15px] font-bold text-[#1C1917]">
            版本活动与双倍预告
          </h2>
          <span className="text-[11.5px] text-[#A8A29E]">点击看 Wiki 详情</span>
        </div>

        <div className="inline-flex items-center rounded-xl border border-[#EAE6DF] bg-white p-0.5 text-[12px]">
          <button
            onClick={() => setFilter("active")}
            className={`rounded-lg px-2.5 py-1 transition ${
              filter === "active"
                ? "border border-[var(--accent-border)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                : "font-medium text-[#57534E] hover:text-[var(--accent)]"
            }`}
          >
            进行中与预告
          </button>
          <button
            onClick={() => setFilter("all")}
            className={`rounded-lg px-2.5 py-1 transition ${
              filter === "all"
                ? "border border-[var(--accent-border)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                : "font-medium text-[#57534E] hover:text-[var(--accent)]"
            }`}
          >
            全部 ({events.length})
          </button>
        </div>
      </div>

      <div className="divide-y divide-[#F5F3EF]">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-[12.5px] text-[#A8A29E]">
            暂无符合条件的活动
          </div>
        ) : (
          filtered.map((ev) => {
            const cat = EVENT_CAT_META[ev.category] ?? EVENT_CAT_META.event;
            const upcoming = nowUnix < ev.start_unix;
            const ended = nowUnix >= ev.end_unix;
            const remain = Math.max(0, ev.end_unix - nowUnix);
            const untilStart = Math.max(0, ev.start_unix - nowUnix);
            const urgent = !upcoming && !ended && remain <= 3 * 86400;
            const clickable = Boolean(ev.wiki_entry_id || ev.link_url);
            const hasThumb = Boolean(ev.image_url) && !brokenIcons[ev.id];

            return (
              <div
                key={ev.id}
                onClick={() => clickable && onSelectEvent(ev)}
                className={`group flex items-center justify-between gap-3 py-3 transition ${
                  clickable
                    ? "-mx-2 cursor-pointer rounded-xl px-2 hover:bg-[var(--accent-soft)]"
                    : ""
                } ${ended ? "opacity-50" : ""}`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {hasThumb && (
                    <img
                      src={ev.image_url}
                      alt={ev.title}
                      onError={() =>
                        setBrokenIcons((prev) => ({ ...prev, [ev.id]: true }))
                      }
                      className="h-9 w-14 shrink-0 rounded-lg border border-[#EAE6DF] object-cover"
                    />
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {upcoming ? (
                        <span className="shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                          即将开启
                        </span>
                      ) : ended ? (
                        <span className="shrink-0 rounded border border-[#E6E2DC] bg-white px-1.5 py-0.5 text-[10px] text-[#A8A29E]">
                          已结束
                        </span>
                      ) : urgent ? (
                        <span className="shrink-0 rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#DC2626]">
                          即将结束
                        </span>
                      ) : (
                        <span className="shrink-0 rounded bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold text-[#15803D]">
                          进行中
                        </span>
                      )}

                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${cat.cls}`}
                      >
                        {cat.label}
                      </span>

                      <span className="truncate text-[13px] font-semibold text-[#1C1917] transition group-hover:text-[var(--accent)]">
                        {ev.title}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-[#A8A29E]">
                      <Clock className="h-2.5 w-2.5" />
                      {shortRange(ev.start_time, ev.end_time)}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    className={`font-mono text-[11.5px] font-semibold tabular-nums ${
                      upcoming
                        ? "text-[var(--accent)]"
                        : ended
                        ? "text-[#A8A29E]"
                        : urgent
                        ? "text-[#DC2626]"
                        : "text-[#1C1917]"
                    }`}
                  >
                    {upcoming
                      ? `${fmtCountdown(untilStart)}后`
                      : ended
                      ? "已结束"
                      : `剩 ${fmtCountdown(remain)}`}
                  </span>
                  {clickable && (
                    <ChevronRight className="h-3.5 w-3.5 text-[#CBD5E1] transition group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
