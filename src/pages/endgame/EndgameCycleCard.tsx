import React from "react";
import { Check, Flame, SlidersHorizontal, Swords, Waves } from "lucide-react";
import type { EndgameCycleItem } from "../../types";
import { Badge, BigNumber, IOS, PillButton, Progress, TINT, Widget, type Tone } from "../../components/ui/ios";
import { shortDateOnly } from "../../utils/format";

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

const CYCLE_TONE: Record<string, Tone> = { tower: "orange", whiwa: "blue", matrix: "purple", gateways: "green" };

function CycleIcon({ id }: { id: string }) {
  const t = TINT[CYCLE_TONE[id] ?? "purple"];
  const Icon = id === "tower" ? Swords : id === "whiwa" ? Waves : Flame;
  return (
    <div
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
      style={{ background: t.bg, color: t.label }}
    >
      <Icon className="h-[18px] w-[18px]" />
    </div>
  );
}

/** 周期挑战白卡：大号剩余时间 + 进度条 + 多账号本期完成打卡 */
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
  const days = Math.floor(remain / 86400);
  const hours = Math.floor((remain % 86400) / 3600);
  const isUrgent = remain > 0 && remain <= 3 * 86400;
  const doneCount = checklistAccounts.filter((a) => c.completed_accounts.includes(a.key)).length;
  const allDone = checklistAccounts.length > 0 && doneCount === checklistAccounts.length;
  const tone = CYCLE_TONE[c.id] ?? "purple";

  return (
    <Widget className="flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <CycleIcon id={c.id} />
          <div className="min-w-0">
            <div className="truncate text-[17px] font-bold text-black">{c.name}</div>
            {c.subtitle && <div className="mt-0.5 truncate text-[12px] text-[#8E8E93]">{c.subtitle}</div>}
          </div>
        </div>
        {allDone ? (
          <Badge tone="green">全号已清</Badge>
        ) : isUrgent ? (
          <Badge tone="red">即将刷新</Badge>
        ) : (
          <Badge tone="gray">
            <span className="kh-num">
              {doneCount}/{checklistAccounts.length}
            </span>
          </Badge>
        )}
      </div>

      <div className="mt-5 flex items-end justify-between gap-3">
        <div>
          <div className="text-[13px] text-[#8E8E93]">{c.id === "matrix" ? "距本期结束" : "距下次刷新"}</div>
          <div className="mt-1 flex items-end gap-1.5">
            <BigNumber value={days} unit="天" size={40} color={isUrgent ? IOS.red : "#000"} />
            <span className="kh-num mb-[3px] text-[14px] font-semibold text-[#8E8E93]">{hours} 时</span>
          </div>
        </div>
        <div className="kh-num text-right text-[12px] text-[#8E8E93]">
          <div>截止 {c.end_time.slice(5, 16)}</div>
          <div className="mt-0.5">起始 {shortDateOnly(c.start_time).slice(5)}</div>
        </div>
      </div>

      <Progress
        value={elapsed / total}
        color={allDone ? IOS.green : isUrgent ? IOS.red : TINT[tone].label}
        height={6}
        className="mt-3.5"
      />

      <div className="mt-5 flex items-center justify-between text-[13px] text-[#8E8E93]">
        <span>本期完成</span>
        {c.calibratable ? (
          <PillButton
            size="sm"
            variant="tinted"
            onClick={onToggleCalib}
            title={c.source_note}
            icon={<SlidersHorizontal className="h-3 w-3" />}
          >
            校准
          </PillButton>
        ) : (
          <span className="text-[12px]">随版本同步</span>
        )}
      </div>

      {isCalibOpen && (
        <div className="mt-2.5 flex items-center gap-2 rounded-[18px] bg-[#F3F7FD] p-2.5">
          <input
            type="date"
            value={calibDate}
            onChange={(e) => onChangeCalibDate(e.target.value)}
            className="kh-num min-w-0 flex-1 rounded-full bg-white px-3 py-1.5 text-[13px] text-black outline-none focus:ring-2 focus:ring-[#007AFF]/30"
          />
          <PillButton size="sm" onClick={onSaveCalib}>
            保存
          </PillButton>
          <PillButton size="sm" variant="plain" onClick={onCloseCalib}>
            取消
          </PillButton>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {checklistAccounts.map((acc) => {
          const checked = c.completed_accounts.includes(acc.key);
          return (
            <button
              key={acc.key}
              type="button"
              onClick={() => onToggleDone(c.cycle_key, acc.key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
                checked ? "bg-[#E8F8EC] text-[#1F9D45]" : "bg-[#EEF4FC] text-[#1C1C1E] hover:bg-[#E2ECFA]"
              }`}
            >
              <span
                className={`flex h-4 w-4 items-center justify-center rounded-full ${
                  checked ? "bg-[#34C759] text-white" : "bg-white shadow-[inset_0_0_0_1.5px_#C7C7CC]"
                }`}
              >
                {checked && <Check className="h-2.5 w-2.5" />}
              </span>
              <span className="max-w-[110px] truncate">{acc.label}</span>
            </button>
          );
        })}
      </div>
    </Widget>
  );
}
