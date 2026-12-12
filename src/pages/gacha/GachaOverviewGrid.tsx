import React from "react";
import {
  ChevronRight,
  Download,
  Loader2,
  Plus,
  Star,
} from "lucide-react";
import RegionBadge from "../../components/common/RegionBadge";
import type { GachaAccountSummary, ScannedGachaUrl } from "../../types";
import { shortMonthDayTime } from "../../utils/format";
import {
  accountDisplayName,
  avatarChar,
  pityBarHex,
  shortFullMinute,
} from "./gachaHelpers";

interface GachaOverviewGridProps {
  accounts: GachaAccountSummary[];
  pendingSources: ScannedGachaUrl[];
  nowUnix: number;
  busy: boolean;
  onOpenDetail: (accountKey: string) => void;
  onFetchSource: (src: ScannedGachaUrl) => void;
  onIgnoreSource: (key: string) => void;
  onOpenManual: () => void;
  onScanLocal: () => void;
  onImport: () => void;
}

export default function GachaOverviewGrid({
  accounts,
  pendingSources,
  nowUnix,
  busy,
  onOpenDetail,
  onFetchSource,
  onIgnoreSource,
  onOpenManual,
  onScanLocal,
  onImport,
}: GachaOverviewGridProps) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {accounts.map((acc) => {
        const dispName = accountDisplayName(
          acc.alias,
          acc.role_name,
          acc.region,
          acc.server_label
        );
        const charPct = Math.min(
          100,
          (acc.char_up_pity / Math.max(1, acc.char_up_cap)) * 100
        );
        const weapPct = Math.min(
          100,
          (acc.weapon_up_pity / Math.max(1, acc.weapon_up_cap)) * 100
        );

        return (
          <div
            key={acc.account_key}
            onClick={() => onOpenDetail(acc.account_key)}
            className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-[#EAE6DF] bg-white p-5 transition hover:border-[var(--accent-border)]"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E6E2DC] bg-white text-[15px] font-bold text-[#1C1917]">
                    {avatarChar(acc.alias, acc.role_name, acc.region)}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-bold text-[#1C1917] transition group-hover:text-[var(--accent)]">
                      {dispName}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <RegionBadge
                        region={acc.region}
                        serverLabel={acc.server_label}
                      />
                      <span className="truncate font-mono text-[11.5px] text-[#A8A29E]">
                        UID {acc.uid}
                      </span>
                    </div>
                  </div>
                </div>
                <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[#CBD5E1] transition group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
              </div>

              <div className="mt-4 grid grid-cols-3 divide-x divide-[#F5F3EF] rounded-xl border border-[#EFECE7] bg-white py-2.5">
                <div className="px-3">
                  <div className="text-[11px] text-[#A8A29E]">总抽数</div>
                  <div className="mt-0.5 font-mono text-[16px] font-bold text-[#1C1917] tabular-nums">
                    {acc.total_pulls.toLocaleString()}
                  </div>
                </div>
                <div className="px-3">
                  <div className="text-[11px] text-[#A8A29E]">五星</div>
                  <div className="mt-0.5 font-mono text-[16px] font-bold text-[#1C1917] tabular-nums">
                    {acc.five_star_count}
                  </div>
                </div>
                <div className="px-3">
                  <div className="text-[11px] text-[#A8A29E]">平均出金</div>
                  <div className="mt-0.5 flex items-baseline gap-0.5">
                    <span className="font-mono text-[16px] font-bold text-[#1C1917] tabular-nums">
                      {acc.avg_five_star_pity > 0
                        ? acc.avg_five_star_pity.toFixed(1)
                        : "--"}
                    </span>
                    {acc.avg_five_star_pity > 0 && (
                      <span className="text-[11px] text-[#A8A29E]">抽</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 space-y-2">
                <div className="flex items-center gap-2.5 text-[11.5px]">
                  <span className="w-12 shrink-0 text-[#78716C]">角色 UP</span>
                  <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-[var(--accent-track)]">
                    {acc.char_up_pity > 0 && (
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(3, charPct)}%`,
                          backgroundColor: pityBarHex(
                            acc.char_up_pity,
                            acc.char_up_cap
                          ),
                        }}
                      />
                    )}
                  </div>
                  <span className="w-12 shrink-0 text-right font-mono font-medium text-[#44403C] tabular-nums">
                    {acc.char_up_pity} / {acc.char_up_cap}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 text-[11.5px]">
                  <span className="w-12 shrink-0 text-[#78716C]">武器 UP</span>
                  <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-[var(--accent-track)]">
                    {acc.weapon_up_pity > 0 && (
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(3, weapPct)}%`,
                          backgroundColor: pityBarHex(
                            acc.weapon_up_pity,
                            acc.weapon_up_cap
                          ),
                        }}
                      />
                    )}
                  </div>
                  <span className="w-12 shrink-0 text-right font-mono font-medium text-[#44403C] tabular-nums">
                    {acc.weapon_up_pity} / {acc.weapon_up_cap}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 border-t border-[#F5F3EF] pt-3">
              <div className="flex min-h-[24px] flex-wrap items-center gap-1.5">
                <span className="mr-0.5 text-[11px] text-[#A8A29E]">
                  最近出金
                </span>
                {acc.recent_five_stars.length === 0 ? (
                  <span className="text-[11px] text-[#CBD5E1]">
                    暂无五星记录
                  </span>
                ) : (
                  acc.recent_five_stars.map((b, i) => (
                    <span
                      key={`${b.name}_${b.time}_${i}`}
                      className="inline-flex items-center gap-1 rounded-md bg-[#FFFBEB] px-2 py-0.5 text-[11.5px] font-medium text-[#92400E]"
                    >
                      <Star className="h-2.5 w-2.5 fill-[#D97706] text-[#D97706]" />
                      <span className="max-w-[74px] truncate">{b.name}</span>
                      <span className="font-mono text-[11px] font-semibold text-[#B45309]">
                        {b.pity}
                      </span>
                    </span>
                  ))
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#A8A29E]">
                <span>
                  UP 不歪率{" "}
                  {acc.total_5050_count > 0
                    ? `${acc.win_5050_rate.toFixed(1)}%`
                    : "--"}
                </span>
                <span className="font-mono">
                  更新于 {shortMonthDayTime(acc.last_updated)}
                </span>
              </div>
            </div>
          </div>
        );
      })}

      {/* 新发现的待归档账号 */}
      {pendingSources.map((src) => {
        const pKey = `${src.region}_${src.uid}`;
        const maybeExpired =
          src.file_mtime_unix > 0 && nowUnix - src.file_mtime_unix > 86400;

        return (
          <div
            key={pKey}
            className="flex flex-col justify-between rounded-2xl border border-[var(--accent-border)] bg-white p-5"
          >
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[15px] font-bold text-[var(--accent)]">
                  ?
                </div>
                <div className="min-w-0">
                  <div className="text-[15px] font-bold text-[#1C1917]">
                    新发现的账号
                  </div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <RegionBadge
                      region={src.region}
                      serverLabel={src.server_label}
                    />
                    <span className="truncate font-mono text-[11.5px] text-[#A8A29E]">
                      UID {src.uid}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[12px] leading-relaxed text-[#92400E]">
                在{src.channel_label}{" "}
                <span className="font-mono font-medium">{src.source_file}</span>{" "}
                中找到抽卡链接（{shortFullMinute(src.file_mtime)}）。
                {maybeExpired
                  ? "链接可能已过期，拉取失败时请在游戏内重新打开唤取记录。"
                  : "点击下方即可拉取并永久归档。"}
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button
                onClick={() => onFetchSource(src)}
                disabled={busy}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2.5 text-[12.5px] font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                拉取并归档
              </button>
              <button
                onClick={() => onIgnoreSource(pKey)}
                disabled={busy}
                className="rounded-xl border border-[#E6E2DC] bg-white px-4 py-2.5 text-[12.5px] font-medium text-[#57534E] transition hover:border-[#CBD5E1]"
              >
                忽略
              </button>
            </div>
          </div>
        );
      })}

      {/* 虚线添加账号卡 */}
      <div
        onClick={onOpenManual}
        className="group flex min-h-[244px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-6 text-center transition hover:border-[var(--accent)]"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] transition group-hover:scale-105">
          <Plus className="h-5 w-5" />
        </div>
        <div className="mt-3 text-[14px] font-semibold text-[#1C1917]">
          添加账号
        </div>
        <div className="mt-1 text-[12px] text-[#78716C]">
          扫描本地日志，或粘贴抽卡链接 / 导入 UIGF
        </div>
        <div
          className="mt-3.5 flex items-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={onScanLocal}
            disabled={busy}
            className="rounded-lg border border-[#E6E2DC] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#57534E] hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
          >
            扫描日志
          </button>
          <button
            onClick={onOpenManual}
            disabled={busy}
            className="rounded-lg border border-[#E6E2DC] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#57534E] hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
          >
            粘贴链接
          </button>
          <button
            onClick={onImport}
            disabled={busy}
            className="rounded-lg border border-[#E6E2DC] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#57534E] hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
          >
            导入 UIGF
          </button>
        </div>
      </div>
    </div>
  );
}
