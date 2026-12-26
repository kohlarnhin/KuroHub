import React, { useMemo, useState } from "react";
import type { CalendarBanner } from "../../types";
import { Badge, BigNumber, IOS, RoleAvatar, Segmented, Widget, type Tone } from "../../components/ui/ios";
import { AvatarStack, CardTitle, SquareIcon, remainParts, shortSpan } from "./calendarUi";

const BANNER_CAT_META: Record<string, { label: string; tone: Tone; ring: string }> = {
  char_up: { label: "角色UP", tone: "gold", ring: "#F2C14E" },
  weapon_up: { label: "武器UP", tone: "blue", ring: "#5AC8FA" },
  reverb_char: { label: "复刻角色", tone: "purple", ring: "#AF52DE" },
  reverb_weapon: { label: "复刻武器", tone: "purple", ring: "#AF52DE" },
};

interface BannerListCardProps {
  banners: CalendarBanner[];
  nowUnix: number;
}

/** 当期卡池：每行灰格 = 五星头像 + 名称 + 类型徽章 + 四星叠放 + 剩余天数 */
export default function BannerListCard({ banners, nowUnix }: BannerListCardProps) {
  const [filter, setFilter] = useState<"all" | "char" | "weapon" | "reverb">("all");

  const filtered = useMemo(() => {
    return banners.filter((b) => {
      if (filter === "all") return true;
      if (filter === "char") return b.category === "char_up";
      if (filter === "weapon") return b.category === "weapon_up";
      return b.category === "reverb_char" || b.category === "reverb_weapon";
    });
  }, [banners, filter]);

  return (
    <Widget className="flex h-full min-h-0 flex-col p-5">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <CardTitle title="当期卡池" count={`${banners.length} 个`} />
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "全部" },
            { value: "char", label: "角色" },
            { value: "weapon", label: "武器" },
            { value: "reverb", label: "复刻" },
          ]}
        />
      </div>

      <div className="kh-card-scroll mt-3.5 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[#8E8E93]">
            {banners.length === 0 ? "暂无当期卡池" : "没有这类卡池"}
          </div>
        ) : (
          filtered.map((b) => {
            const cat = BANNER_CAT_META[b.category] ?? { label: "唤取", tone: "gray" as Tone, ring: "#C7C7CC" };
            const r = remainParts(b.end_unix, b.start_unix, nowUnix);
            const urgent = r.state === "active" && b.end_unix - nowUnix <= 3 * 86400;
            const ended = r.state === "ended";
            const lead = b.five_stars[0];
            const mainName = b.five_stars.length > 0 ? b.five_stars.join(" / ") : b.title;
            const numColor = ended ? IOS.gray : urgent ? IOS.red : r.state === "upcoming" ? IOS.blue : "#000";

            return (
              <div
                key={b.id}
                className={`flex items-center gap-3.5 rounded-[18px] bg-[#F3F7FD] px-3.5 py-3 ${ended ? "opacity-50" : ""}`}
              >
                <div className="p-[5px]">
                  {lead ? (
                    <RoleAvatar name={lead} size={46} ring={cat.ring} />
                  ) : (
                    <SquareIcon url={b.icon_urls?.[0]} name={b.title} size={46} />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-[15px] font-bold text-black" title={mainName}>
                      {mainName}
                    </span>
                    <Badge tone={cat.tone} className="shrink-0">
                      {cat.label}
                    </Badge>
                  </div>
                  <div className="kh-num mt-0.5 truncate text-[12px] text-[#8E8E93]">
                    {b.five_stars.length > 0 ? `${b.title} · ` : ""}
                    {shortSpan(b.start_time, b.end_time, b.start_unix, b.end_unix)}
                  </div>
                </div>

                {b.four_stars.length > 0 && <AvatarStack names={b.four_stars} size={26} max={3} />}

                <div className="w-[64px] shrink-0 text-right">
                  {r.unit ? (
                    <BigNumber value={r.value} unit={r.unit} size={22} color={numColor} />
                  ) : (
                    <span className="text-[13px] font-bold" style={{ color: numColor }}>
                      {r.value}
                    </span>
                  )}
                  <div className="mt-0.5 text-[11px] text-[#8E8E93]">
                    {r.state === "upcoming" ? "开启" : urgent ? "即将结束" : r.state === "active" ? "剩余" : ""}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Widget>
  );
}
