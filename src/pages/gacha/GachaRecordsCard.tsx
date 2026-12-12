import React, { useMemo, useState } from "react";
import { Search, Star } from "lucide-react";
import type { PoolAnalysis } from "../../types";
import { shortDateOnly } from "../../utils/format";
import {
  GACHA_PAGE_SIZE,
  isHighPity,
  OutcomeTag,
  pityBarHex,
} from "./gachaHelpers";

interface GachaRecordsCardProps {
  pools: PoolAnalysis[];
  currentPool: PoolAnalysis;
  onSelectPool: (poolType: number) => void;
}

export default function GachaRecordsCard({
  pools,
  currentPool,
  onSelectPool,
}: GachaRecordsCardProps) {
  const [poolSubTab, setPoolSubTab] = useState<"five" | "all">("five");
  const [rarityFilter, setRarityFilter] = useState<number>(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);

  const filteredRecords = useMemo(() => {
    const kw = searchTerm.trim().toLowerCase();
    return currentPool.records.filter((r) => {
      if (rarityFilter !== 0 && r.quality_level !== rarityFilter) return false;
      if (kw && !r.name.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [currentPool, rarityFilter, searchTerm]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredRecords.length / GACHA_PAGE_SIZE)
  );
  const pagedRecords = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * GACHA_PAGE_SIZE;
    return filteredRecords.slice(start, start + GACHA_PAGE_SIZE);
  }, [filteredRecords, page, totalPages]);

  return (
    <div className="rounded-2xl border border-[#EAE6DF] bg-white p-6">
      {/* 顶部卡池胶囊切换 + 五星/明细切换 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#EAE6DF] bg-white p-1">
          {pools.map((p) => {
            const active = p.pool_type === currentPool.pool_type;
            return (
              <button
                key={p.pool_type}
                onClick={() => {
                  onSelectPool(p.pool_type);
                  setPage(1);
                }}
                className={`rounded-lg px-3.5 py-1.5 text-[12.5px] transition ${
                  active
                    ? "border border-[var(--accent-border)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                    : "font-medium text-[#57534E] hover:text-[var(--accent)]"
                }`}
              >
                {p.short_name}
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center gap-1 rounded-xl border border-[#EAE6DF] bg-white p-1 text-[12px]">
          <button
            onClick={() => setPoolSubTab("five")}
            className={`rounded-lg px-3 py-1 transition ${
              poolSubTab === "five"
                ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                : "text-[#78716C] hover:text-[#1C1917]"
            }`}
          >
            五星记录
          </button>
          <button
            onClick={() => {
              setPoolSubTab("all");
              setPage(1);
            }}
            className={`rounded-lg px-3 py-1 transition ${
              poolSubTab === "all"
                ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                : "text-[#78716C] hover:text-[#1C1917]"
            }`}
          >
            完整明细
          </button>
        </div>
      </div>

      {/* 池概要提示行 */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pb-3 text-[12.5px] text-[#78716C]">
        <span>
          本池共{" "}
          <strong className="font-mono font-bold text-[#1C1917]">
            {currentPool.total_pulls}
          </strong>{" "}
          抽 · 五星{" "}
          <strong className="font-mono font-bold text-[#1C1917]">
            {currentPool.five_star_count}
          </strong>{" "}
          · 四星{" "}
          <strong className="font-mono font-bold text-[#1C1917]">
            {currentPool.four_star_count}
          </strong>
        </span>
        {poolSubTab === "five" && (
          <span className="text-[12px] text-[#A8A29E]">
            红色 = 超过 {currentPool.pity_cap === 50 ? 40 : 65} 抽
          </span>
        )}
      </div>

      {/* 五星记录极简水平进度条 */}
      {poolSubTab === "five" ? (
        currentPool.five_stars.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Star className="h-8 w-8 text-[var(--accent-border)]" />
            <div className="mt-2.5 text-[13.5px] font-medium text-[#57534E]">
              {currentPool.pool_name} 暂无五星出金记录
            </div>
            <div className="mt-1 text-[12px] text-[#A8A29E]">
              当前已垫 {currentPool.current_pity} / {currentPool.pity_cap} 抽
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#F5F3EF]">
            {currentPool.five_stars.map((item, idx) => {
              const pct = Math.max(
                1.5,
                Math.min(
                  100,
                  (item.pity / Math.max(1, currentPool.pity_cap)) * 100
                )
              );
              const high = isHighPity(item.pity, currentPool.pity_cap);
              return (
                <div
                  key={`${item.time}_${item.name}_${idx}`}
                  className="flex items-center gap-5 py-3.5"
                >
                  <div className="flex w-[156px] shrink-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#EAE6DF] bg-white text-[13px] font-bold text-[#1C1917]">
                      {Array.from(item.name)[0] || "★"}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-bold text-[#1C1917]">
                          {item.name}
                        </span>
                        <OutcomeTag
                          outcome={item.outcome}
                          has5050={currentPool.has_5050}
                        />
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#A8A29E]">
                        {shortDateOnly(item.time)}
                      </div>
                    </div>
                  </div>

                  <div className="h-[6px] flex-1 overflow-hidden rounded-full bg-[var(--accent-track)]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: pityBarHex(
                          item.pity,
                          currentPool.pity_cap
                        ),
                      }}
                    />
                  </div>

                  <div className="w-11 shrink-0 text-right">
                    <div
                      className={`font-mono text-[14.5px] font-bold leading-tight tabular-nums ${
                        high ? "text-[#C43E4B]" : "text-[#1C1917]"
                      }`}
                    >
                      {item.pity}
                    </div>
                    <div className="text-[10.5px] text-[#A8A29E]">抽</div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* 完整明细 */
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 border-y border-[#F5F3EF] py-2.5">
            <div className="flex items-center gap-1.5">
              {[
                { v: 0, label: "全部" },
                { v: 5, label: "5★" },
                { v: 4, label: "4★" },
                { v: 3, label: "3★" },
              ].map((opt) => (
                <button
                  key={opt.v}
                  onClick={() => {
                    setRarityFilter(opt.v);
                    setPage(1);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition ${
                    rarityFilter === opt.v
                      ? "bg-[var(--accent)] text-white"
                      : "border border-[#E6E2DC] bg-white text-[#57534E] hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="搜索角色或武器..."
                className="w-48 rounded-xl border border-[#E6E2DC] bg-white py-1.5 pl-8 pr-3 text-[12px] text-[#1C1917] outline-none focus:border-[var(--accent)] select-text"
              />
            </div>
          </div>

          {pagedRecords.length === 0 ? (
            <div className="py-14 text-center text-[13px] text-[#A8A29E]">
              没有匹配的抽卡明细记录
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#F5F3EF] text-[11.5px] text-[#A8A29E]">
                    <th className="py-2 pr-3 font-medium">名称</th>
                    <th className="px-3 py-2 font-medium">星级</th>
                    <th className="px-3 py-2 font-medium">类型</th>
                    <th className="py-2 pl-3 text-right font-medium">时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5F3EF] text-[12.5px]">
                  {pagedRecords.map((r, idx) => (
                    <tr
                      key={`${r.time}_${r.resource_id}_${idx}`}
                      className="hover:bg-[var(--accent-soft)]"
                    >
                      <td
                        className={`py-2.5 pr-3 font-medium ${
                          r.quality_level === 5
                            ? "font-semibold text-[#B45309]"
                            : r.quality_level === 4
                            ? "text-[#7C3AED]"
                            : "text-[#44403C]"
                        }`}
                      >
                        {r.name}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                            r.quality_level === 5
                              ? "bg-[#FFFBEB] text-[#B45309]"
                              : r.quality_level === 4
                              ? "bg-[#F5F3FF] text-[#7C3AED]"
                              : "border border-[#E6E2DC] bg-white text-[#78716C]"
                          }`}
                        >
                          {r.quality_level}★
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[#78716C]">
                        {r.resource_type || "--"}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-[12px] text-[#A8A29E] tabular-nums">
                        {r.time}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {filteredRecords.length > GACHA_PAGE_SIZE && (
            <div className="mt-3 flex items-center justify-between border-t border-[#F5F3EF] pt-3 text-[12px] text-[#78716C]">
              <span>
                共 {filteredRecords.length.toLocaleString()} 条 · 第{" "}
                {Math.min(page, totalPages)} / {totalPages} 页
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-[#E6E2DC] bg-white px-2.5 py-1 hover:border-[var(--accent-border)] hover:text-[var(--accent)] disabled:opacity-40"
                >
                  上一页
                </button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-[#E6E2DC] bg-white px-2.5 py-1 hover:border-[var(--accent-border)] hover:text-[var(--accent)] disabled:opacity-40"
                >
                  下一页
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
