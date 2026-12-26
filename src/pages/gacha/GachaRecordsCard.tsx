import React, { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  Badge,
  EmptyState,
  PillButton,
  RoleAvatar,
  Segmented,
  Widget,
} from "../../components/ui/ios";
import type { PoolAnalysis } from "../../types";
import {
  GACHA_PAGE_SIZE,
  outcomeMeta,
  pityInk,
  shortDay,
} from "./gachaHelpers";

interface GachaRecordsCardProps {
  currentPool: PoolAnalysis;
}

type RecordTab = "five" | "all";
type Rarity = "0" | "5" | "4" | "3";

const RARITY_COLOR: Record<number, { bg: string; ink: string }> = {
  5: { bg: "#FFF5DC", ink: "#B7791F" },
  4: { bg: "#F3EBFF", ink: "#8E44D9" },
  3: { bg: "#F2F2F7", ink: "#8E8E93" },
};

/** 出金记录：五星头像格子 / 全部记录表 */
export default function GachaRecordsCard({ currentPool }: GachaRecordsCardProps) {
  const [tab, setTab] = useState<RecordTab>("five");
  const [rarity, setRarity] = useState<Rarity>("0");
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [currentPool.pool_type, rarity, searchTerm]);

  const filteredRecords = useMemo(() => {
    const kw = searchTerm.trim().toLowerCase();
    const rv = Number(rarity);
    return currentPool.records.filter((r) => {
      if (rv !== 0 && r.quality_level !== rv) return false;
      if (kw && !r.name.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [currentPool, rarity, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / GACHA_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = useMemo(() => {
    const start = (safePage - 1) * GACHA_PAGE_SIZE;
    return filteredRecords.slice(start, start + GACHA_PAGE_SIZE);
  }, [filteredRecords, safePage]);

  return (
    <Widget className="flex h-full min-h-0 flex-col">
      {/* 标题行 */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <span className="text-[17px] font-bold text-black">出金记录</span>
          <span className="kh-num truncate text-[13px] text-[#8E8E93]">
            {currentPool.pool_name} · {currentPool.total_pulls} 抽 · 五星 {currentPool.five_star_count} · 四星{" "}
            {currentPool.four_star_count}
          </span>
        </div>
        <Segmented<RecordTab>
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { value: "five", label: `五星 ${currentPool.five_stars.length}` },
            { value: "all", label: "全部记录" },
          ]}
        />
      </div>

      {tab === "five" ? (
        currentPool.five_stars.length === 0 ? (
          <EmptyState
            className="flex-1"
            title="本池暂无五星"
            hint={`已垫 ${currentPool.current_pity} / ${currentPool.pity_cap} 抽`}
          />
        ) : (
          <div className="kh-card-scroll mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-3 2xl:grid-cols-4">
              {currentPool.five_stars.map((s, idx) => {
                const m = outcomeMeta(s.outcome, currentPool.has_5050);
                return (
                  <div
                    key={`${s.name}-${s.time}-${idx}`}
                    className="flex min-w-0 items-center gap-3 rounded-[18px] bg-[#F5F6F9] py-3 pl-3.5 pr-3"
                  >
                    <RoleAvatar id={s.resource_id} name={s.name} size={44} ring={m.ring} className="m-[5px]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[14px] font-bold text-black">{s.name}</span>
                        <Badge tone={m.tone} className="shrink-0">
                          {m.label}
                        </Badge>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between gap-2">
                        <span
                          className="kh-num text-[17px] font-extrabold leading-none"
                          style={{ color: pityInk(s.pity) }}
                        >
                          {s.pity}
                          <span className="ml-0.5 text-[11px] font-semibold text-[#8E8E93]">抽</span>
                        </span>
                        <span className="kh-num truncate text-[12px] text-[#8E8E93]">{shortDay(s.time)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : (
        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          {/* 筛选行 */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5">
            <Segmented<Rarity>
              size="sm"
              value={rarity}
              onChange={setRarity}
              options={[
                { value: "0", label: "全部" },
                { value: "5", label: "五星" },
                { value: "4", label: "四星" },
                { value: "3", label: "三星" },
              ]}
            />
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="搜索角色或武器"
                className="w-52 select-text rounded-full bg-[#F2F2F7] py-1.5 pl-8 pr-3 text-[13px] text-black outline-none placeholder:text-[#8E8E93] focus:bg-[#E9F2FF]"
              />
            </div>
          </div>

          {pagedRecords.length === 0 ? (
            <EmptyState className="flex-1" title="没有匹配的记录" />
          ) : (
            <div className="kh-card-scroll mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 z-[1] bg-white">
                  <tr className="text-[12px] text-[#8E8E93]">
                    <th className="py-2 pr-3 font-semibold">名称</th>
                    <th className="px-3 py-2 font-semibold">星级</th>
                    <th className="px-3 py-2 font-semibold">类型</th>
                    <th className="py-2 pl-3 text-right font-semibold">时间</th>
                  </tr>
                </thead>
                <tbody className="text-[13px]">
                  {pagedRecords.map((r, idx) => {
                    const rc = RARITY_COLOR[r.quality_level] ?? RARITY_COLOR[3];
                    return (
                      <tr key={`${r.time}_${r.resource_id}_${idx}`} className="border-t border-[#F0F0F3]">
                        <td className="py-2 pr-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <RoleAvatar id={r.resource_id} name={r.name} size={28} />
                            <span
                              className="truncate font-semibold"
                              style={{ color: r.quality_level >= 4 ? rc.ink : "#1C1C1E" }}
                            >
                              {r.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className="kh-num inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold"
                            style={{ background: rc.bg, color: rc.ink }}
                          >
                            {r.quality_level}★
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[#8E8E93]">{r.resource_type || "--"}</td>
                        <td className="kh-num py-2 pl-3 text-right text-[12px] text-[#8E8E93]">{r.time}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-3 flex shrink-0 items-center justify-between text-[12px] text-[#8E8E93]">
            <span className="kh-num">
              共 {filteredRecords.length.toLocaleString()} 条 · 第 {safePage}/{totalPages} 页
            </span>
            <div className="flex items-center gap-1.5">
              <PillButton
                size="sm"
                variant="tinted"
                disabled={safePage <= 1}
                onClick={() => setPage(Math.max(1, safePage - 1))}
              >
                上一页
              </PillButton>
              <PillButton
                size="sm"
                variant="tinted"
                disabled={safePage >= totalPages}
                onClick={() => setPage(Math.min(totalPages, safePage + 1))}
              >
                下一页
              </PillButton>
            </div>
          </div>
        </div>
      )}
    </Widget>
  );
}
