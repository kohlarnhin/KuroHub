import React from "react";
import { Check, Flame, SlidersHorizontal, Swords, Waves } from "lucide-react";
import type { EndgameCycleItem } from "../../types";
import { fmtCountdown, shortDateOnly } from "../../utils/format";

interface EndgameCycleCardProps {
  cycle: EndgameCycleItem;
  nowUnix: number;
  checklistAccounts: { key: string; label: string }[];
  isCalibOpen: boolean;
  calibDate: string;
  onChangeCalibDate: (val: string) => void;
  onToggleCalib: () => void;
  onSaveCalib: () => void;
  onCloseCalib: () => void;
  onToggleDone: (cycleKey: string, accountKey: string) => void;
}

function CycleIcon({ id }: { id: string }) {
  if (id === "tower") {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]">
        <Swords className="h-4.5 w-4.5" />
      </div>
    );
  }
  if (id === "whiwa") {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
        <Waves className="h-4.5 w-4.5" />
      </div>
    );
  }
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#DDD6FE] bg-[#F5F3FF] text-[#7C3AED]">
      <Flame className="h-4.5 w-4.5" />
    </div>
  );
}

export default function EndgameCycleCard({
  cycle: c,
  nowUnix,
  checklistAccounts,
  isCalibOpen,
  calibDate,
  onChangeCalibDate,
  onToggleCalib,
  onSaveCalib,
  onCloseCalib,
  onToggleDone,
}: EndgameCycleCardProps) {
  const total = Math.max(1, c.end_unix - c.start_unix);
  const elapsed = Math.max(0, Math.min(total, nowUnix - c.start_unix));
  const remain = Math.max(0, c.end_unix - nowUnix);
  const pct = Math.min(100, Math.max(0, Math.round((elapsed / total) * 100)));
  const isUrgent = remain > 0 && remain <= 3 * 86400;
  const doneCount = checklistAccounts.filter((a) =>
    c.completed_accounts.includes(a.key)
  ).length;
  const allDone =
    checklistAccounts.length > 0 && doneCount === checklistAccounts.length;

  return (
    <div
      className={`flex flex-col justify-between rounded-2xl border bg-white p-6 transition ${
        allDone
          ? "border-[#BBF7D0]"
          : isUrgent
          ? "border-[#FECACA]"
          : "border-[#EAE6DF]"
      }`}
    >
      <div>
        {/* 顶部标题 */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <CycleIcon id={c.id} />
            <div>
              <div className="text-[16px] font-bold text-[#1C1917]">
                {c.name}
              </div>
              <div className="mt-0.5 text-[12px] text-[#78716C]">
                {c.subtitle}
              </div>
            </div>
          </div>

          {allDone ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#15803D]">
              <Check className="h-3 w-3" />
              全号已清
            </span>
          ) : isUrgent ? (
            <span className="shrink-0 rounded-full bg-[#FEF2F2] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#DC2626]">
              即将刷新
            </span>
          ) : (
            <span className="shrink-0 rounded-full border border-[#EAE6DF] bg-white px-2.5 py-0.5 font-mono text-[11.5px] font-medium text-[#57534E]">
              {doneCount} / {checklistAccounts.length}
            </span>
          )}
        </div>

        {/* 倒计时数值 */}
        <div className="mt-6 flex items-end justify-between">
          <div>
            <div className="text-[11.5px] text-[#78716C]">
              {c.id === "matrix" ? "距本期结束" : "距下次刷新"}
            </div>
            <div
              className={`mt-1 font-mono text-[24px] font-bold tracking-tight tabular-nums ${
                isUrgent ? "text-[#DC2626]" : "text-[#1C1917]"
              }`}
            >
              {fmtCountdown(remain)}
            </div>
          </div>
          <div className="text-right font-mono text-[11.5px] text-[#78716C]">
            <div>截止 {c.end_time.slice(5, 16)}</div>
            <div className="mt-0.5 text-[#A8A29E]">
              起始 {shortDateOnly(c.start_time).slice(5)}
            </div>
          </div>
        </div>

        {/* 进度条 */}
        <div className="mt-3.5 h-[6px] w-full overflow-hidden rounded-full bg-[var(--accent-track)]">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${pct}%`,
              backgroundColor: allDone
                ? "#16A34A"
                : isUrgent
                ? "#C43E4B"
                : "var(--accent)",
            }}
          />
        </div>
      </div>

      {/* 多账号本期打卡区 */}
      <div className="mt-5 border-t border-[#F5F3EF] pt-4">
        <div className="flex items-center justify-between text-[11.5px] text-[#78716C]">
          <span>本期已完成账号（下期自动重置）</span>
          {c.calibratable ? (
            <button
              onClick={onToggleCalib}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[var(--accent)] transition hover:bg-[var(--accent-soft)]"
              title={c.source_note}
            >
              <SlidersHorizontal className="h-3 w-3" />
              校准
            </button>
          ) : (
            <span className="text-[11px] text-[#A8A29E]">随版本同步</span>
          )}
        </div>

        {isCalibOpen && (
          <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-2.5">
            <input
              type="date"
              value={calibDate}
              onChange={(e) => onChangeCalibDate(e.target.value)}
              className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 font-mono text-[12px] text-[#1C1917] outline-none focus:border-[var(--accent)]"
            />
            <button
              onClick={onSaveCalib}
              className="rounded-lg bg-[var(--accent)] px-3 py-1 text-[11.5px] font-semibold text-white transition hover:bg-[var(--accent-hover)]"
            >
              保存
            </button>
            <button
              onClick={onCloseCalib}
              className="rounded-lg border border-[#E6E2DC] bg-white px-2.5 py-1 text-[11.5px] text-[#57534E]"
            >
              取消
            </button>
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          {checklistAccounts.map((acc) => {
            const checked = c.completed_accounts.includes(acc.key);
            return (
              <button
                key={acc.key}
                onClick={() => onToggleDone(c.cycle_key, acc.key)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition ${
                  checked
                    ? "border-[#86EFAC] bg-[#F0FDF4] text-[#15803D]"
                    : "border-[#E6E2DC] bg-white text-[#44403C] hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                }`}
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full ${
                    checked
                      ? "bg-[#16A34A] text-white"
                      : "border border-[#CBD5E1] bg-white"
                  }`}
                >
                  {checked && <Check className="h-2.5 w-2.5" />}
                </span>
                <span className="max-w-[110px] truncate">{acc.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
