import React, { useMemo, useState } from "react";
import type { CalendarBanner } from "../../types";
import { fmtCountdown, shortRange } from "../../utils/format";

const BANNER_CAT_META: Record<string, { label: string; cls: string }> = {
  char_up: {
    label: "角色 UP",
    cls: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
  },
  weapon_up: {
    label: "武器 UP",
    cls: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]",
  },
  reverb_char: {
    label: "忆旅角色",
    cls: "bg-[#F5F3FF] text-[#7C3AED] border-[#DDD6FE]",
  },
  reverb_weapon: {
    label: "忆旅武器",
    cls: "bg-[#F5F3FF] text-[#7C3AED] border-[#DDD6FE]",
  },
};

interface BannerListCardProps {
  banners: CalendarBanner[];
  nowUnix: number;
}

export default function BannerListCard({
  banners,
  nowUnix,
}: BannerListCardProps) {
  const [filter, setFilter] = useState<"all" | "char" | "weapon" | "reverb">(
    "all"
  );
  const [brokenIcons, setBrokenIcons] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    return banners.filter((b) => {
      if (filter === "all") return true;
      if (filter === "char") return b.category === "char_up";
      if (filter === "weapon") return b.category === "weapon_up";
      return b.category === "reverb_char" || b.category === "reverb_weapon";
    });
  }, [banners, filter]);

  return (
    <div className="rounded-2xl border border-[#EAE6DF] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
        <div className="flex items-baseline gap-2">
          <h2 className="text-[15px] font-bold text-[#1C1917]">当期活动唤取</h2>
          <span className="font-mono text-[12px] text-[#A8A29E]">
            {banners.length} 个卡池
          </span>
        </div>

        <div className="inline-flex items-center rounded-xl border border-[#EAE6DF] bg-white p-0.5 text-[12px]">
          {(
            [
              { id: "all", label: "全部" },
              { id: "char", label: "角色" },
              { id: "weapon", label: "武器" },
              { id: "reverb", label: "忆旅" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              onClick={() => setFilter(opt.id)}
              className={`rounded-lg px-2.5 py-1 transition ${
                filter === opt.id
                  ? "border border-[var(--accent-border)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                  : "font-medium text-[#57534E] hover:text-[var(--accent)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {filtered.map((b) => {
          const cat = BANNER_CAT_META[b.category] ?? {
            label: "唤取",
            cls: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]",
          };
          const remain = Math.max(0, b.end_unix - nowUnix);
          const total = Math.max(1, b.end_unix - b.start_unix);
          const pct = Math.min(
            100,
            Math.max(0, Math.round(((nowUnix - b.start_unix) / total) * 100))
          );
          const urgent = remain > 0 && remain <= 3 * 86400;
          const iconUrl = b.icon_urls[0];
          const showImg = iconUrl && !brokenIcons[b.id];

          return (
            <div
              key={b.id}
              className="flex flex-col justify-between rounded-xl border border-[#EFECE7] bg-white p-3.5 transition hover:border-[var(--accent-border)]"
            >
              <div>
                <div className="flex items-center gap-2.5">
                  {showImg ? (
                    <img
                      src={iconUrl}
                      alt={b.title}
                      onError={() =>
                        setBrokenIcons((prev) => ({ ...prev, [b.id]: true }))
                      }
                      className="h-10 w-10 shrink-0 rounded-xl border border-[#EAE6DF] object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#FDE68A] bg-[#FFFBEB] text-[14px] font-bold text-[#B45309]">
                      {Array.from(b.five_stars[0] || b.title)[0] || "★"}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-[13.5px] font-bold text-[#1C1917]">
                        {b.title}
                      </span>
                      <span
                        className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${cat.cls}`}
                      >
                        {cat.label}
                      </span>
                    </div>
                    <div
                      className={`mt-0.5 font-mono text-[11px] font-semibold ${
                        remain <= 0
                          ? "text-[#A8A29E]"
                          : urgent
                          ? "text-[#DC2626]"
                          : "text-[var(--accent)]"
                      }`}
                    >
                      {remain <= 0 ? "已结束" : `剩 ${fmtCountdown(remain)}`}
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 space-y-1">
                  {b.five_stars.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-mono text-[10px] font-bold text-[#D97706]">
                        5★
                      </span>
                      {b.five_stars.map((n) => (
                        <span
                          key={n}
                          className="rounded-md bg-[#FFFBEB] px-1.5 py-0.5 text-[11px] font-semibold text-[#92400E]"
                        >
                          {n}
                        </span>
                      ))}
                    </div>
                  )}
                  {b.four_stars.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-mono text-[10px] font-semibold text-[#7C3AED]">
                        4★
                      </span>
                      {b.four_stars.map((n) => (
                        <span
                          key={n}
                          className="rounded-md border border-[#EDE9FE] bg-white px-1.5 py-0.5 text-[10.5px] text-[#6D28D9]"
                        >
                          {n}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-2.5 border-t border-[#F5F3EF] pt-2">
                <div className="flex items-center justify-between font-mono text-[10.5px] text-[#A8A29E]">
                  <span>{shortRange(b.start_time, b.end_time)}</span>
                  <span>{pct}%</span>
                </div>
                <div className="mt-1 h-[4px] w-full overflow-hidden rounded-full bg-[var(--accent-track)]">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: urgent ? "#C43E4B" : "var(--accent)",
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
