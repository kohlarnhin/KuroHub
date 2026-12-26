import React, { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { CalendarEvent } from "../../types";
import { Badge, IOS, Progress, RoleAvatar, Segmented, Widget, type Tone } from "../../components/ui/ios";
import { CardTitle, SquareIcon, remainParts, remainRatio, shortSpan, useRoleNameFinder } from "./calendarUi";

const EVENT_CAT_META: Record<string, { label: string; tone: Tone; color: string }> = {
  double_drop: { label: "双倍掉落", tone: "orange", color: IOS.orange },
  signin: { label: "签到赠礼", tone: "green", color: IOS.green },
  battlepass: { label: "先约电台", tone: "purple", color: "#AF52DE" },
  event: { label: "版本活动", tone: "blue", color: IOS.blue },
};

interface EventListCardProps {
  events: CalendarEvent[];
  nowUnix: number;
  onSelectEvent: (ev: CalendarEvent) => void;
}

/** 官方活动：彩色竖条 + 头像/图标 + 名称 + 日期 + 进度条 + 状态 */
export default function EventListCard({ events, nowUnix, onSelectEvent }: EventListCardProps) {
  const [filter, setFilter] = useState<"active" | "all">("active");
  const findRole = useRoleNameFinder();

  const filtered = useMemo(() => {
    if (filter === "all") return events;
    return events.filter((e) => e.end_unix === 0 || e.end_unix > nowUnix);
  }, [events, filter, nowUnix]);

  return (
    <Widget className="flex h-full min-h-0 flex-col p-5">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <CardTitle title="官方活动" count={`${events.length} 项`} />
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "active", label: "进行中" },
            { value: "all", label: `全部 ${events.length}` },
          ]}
        />
      </div>

      <div className="kh-card-scroll mt-3.5 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[#8E8E93]">
            {events.length === 0 ? "暂无官方活动" : "没有进行中的活动"}
          </div>
        ) : (
          filtered.map((ev) => {
            const cat = EVENT_CAT_META[ev.category] ?? EVENT_CAT_META.event;
            const r = remainParts(ev.end_unix, ev.start_unix, nowUnix);
            const ended = r.state === "ended";
            const upcoming = r.state === "upcoming";
            const urgent = r.state === "active" && ev.end_unix - nowUnix <= 3 * 86400;
            const clickable = Boolean(ev.wiki_entry_id || ev.link_url);
            const role = findRole(ev.title);
            const status = ended
              ? { text: "已结束", color: IOS.gray }
              : upcoming
                ? { text: `${r.value}天后开`, color: IOS.blue }
                : r.state === "forever"
                  ? { text: "长期", color: "#3A3A3C" }
                  : { text: `剩 ${r.value}${r.unit}`, color: urgent ? IOS.red : "#000" };

            const Comp: any = clickable ? "button" : "div";
            return (
              <Comp
                key={ev.id}
                type={clickable ? "button" : undefined}
                onClick={clickable ? () => onSelectEvent(ev) : undefined}
                className={`relative flex w-full items-center gap-3.5 overflow-hidden rounded-[18px] bg-[#F5F6F9] py-3 pl-4 pr-3 text-left ${
                  clickable ? "transition-colors hover:bg-[#EEF0F4]" : ""
                } ${ended ? "opacity-50" : ""}`}
              >
                <span
                  className="absolute bottom-3 left-0 top-3 w-[4px] rounded-r-full"
                  style={{ background: cat.color }}
                />
                {role ? (
                  <RoleAvatar name={role} size={44} />
                ) : (
                  <SquareIcon url={ev.image_url} name={ev.title} size={44} />
                )}

                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-bold text-black" title={ev.title}>
                    {ev.title}
                  </div>
                  <div className="mt-1 flex min-w-0 items-center gap-2">
                    <Badge tone={cat.tone} className="shrink-0">
                      {cat.label}
                    </Badge>
                    <span className="kh-num truncate text-[12px] text-[#8E8E93]">
                      {shortSpan(ev.start_time, ev.end_time, ev.start_unix, ev.end_unix)}
                    </span>
                  </div>
                </div>

                <div className="flex w-[92px] shrink-0 flex-col items-end gap-1.5">
                  <span className="kh-num text-[13px] font-bold" style={{ color: status.color }}>
                    {status.text}
                  </span>
                  <Progress
                    value={upcoming ? 0 : remainRatio(ev.start_unix, ev.end_unix, nowUnix)}
                    color={urgent ? IOS.red : cat.color}
                    height={5}
                    className="w-full"
                  />
                </div>
                {clickable ? (
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC]" />
                ) : (
                  <span className="w-4 shrink-0" />
                )}
              </Comp>
            );
          })
        )}
      </div>
    </Widget>
  );
}
