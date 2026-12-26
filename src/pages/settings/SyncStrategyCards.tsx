import React from "react";
import { Check, Gauge } from "lucide-react";
import { Badge, IOS } from "../../components/ui/ios";
import type { AppConfig } from "../../types";
import { RowIcon, SettingRow, SettingsGroup } from "./ChannelPathRow";

interface SyncStrategyCardsProps {
  draft: AppConfig;
  onChangeDraft: (next: AppConfig) => void;
}

type SyncMode = AppConfig["sync_mode"];

function ModeOption({
  active,
  title,
  badge,
  value,
  unit,
  desc,
  onClick,
}: {
  active: boolean;
  title: string;
  badge?: React.ReactNode;
  value: string;
  unit: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`flex min-w-0 flex-col rounded-[18px] p-4 text-left transition-colors ${
        active ? "bg-[#E9F2FF] ring-2 ring-[#007AFF]" : "bg-[#F5F6F9] hover:bg-[#EEF0F4]"
      }`}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[15px] font-bold text-black">{title}</span>
          {badge}
        </div>
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
            active ? "bg-[#007AFF] text-white" : "border-2 border-[#C7C7CC] bg-white"
          }`}
        >
          {active && <Check className="h-3 w-3 stroke-[3]" />}
        </span>
      </div>
      <div className="kh-num mt-3 w-full text-[26px] font-extrabold leading-none text-black">
        {value}
        <span className="ml-1 text-[13px] font-medium text-[#8E8E93]">{unit}</span>
      </div>
      <p className="mt-2 w-full text-[12.5px] leading-snug text-[#6B6B70]">{desc}</p>
    </button>
  );
}

/**
 * 多渠道开启后的同步策略：省空间方式（单选）+ 同时下载线程
 * 代理与启动行为属于通用设置，由偏好设置页统一放在「通用」分组
 */
export default function SyncStrategyCards({
  draft,
  onChangeDraft,
}: SyncStrategyCardsProps) {
  const setMode = (mode: SyncMode) => onChangeDraft({ ...draft, sync_mode: mode });

  return (
    <div className="space-y-5">
      <SettingsGroup title="省空间方式" footer="国际服要不要和国服共用那 80 GB 大文件">
        <div className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-2" role="radiogroup">
          <ModeOption
            active={draft.sync_mode === "shared_tail_swap"}
            title="最省空间"
            badge={<Badge tone="green">推荐</Badge>}
            value="省 180"
            unit="GB"
            desc="三渠道共用一份文件，切到国际服时改写几 KB，约 1–2 秒。"
            onClick={() => setMode("shared_tail_swap")}
          />
          <ModeOption
            active={draft.sync_mode === "independent_copy"}
            title="国际服单独存"
            value="多占 80"
            unit="GB"
            desc="不用切换，随开随玩；WeGame 仍不占空间，下载省 80% 流量。"
            onClick={() => setMode("independent_copy")}
          />
        </div>
      </SettingsGroup>

      <SettingsGroup title="下载" footer="只有国际服下载差异文件时用到">
        <SettingRow
          icon={
            <RowIcon bg={IOS.orange}>
              <Gauge className="h-4 w-4" />
            </RowIcon>
          }
          title="同时下载"
          desc="线程越多越快，网络差时调低"
          control={
            <span className="kh-num w-16 text-right text-[15px] font-bold text-[#007AFF]">
              {draft.download_concurrency} 线程
            </span>
          }
        >
          <div className="flex items-center gap-3 pl-[44px]">
            <span className="kh-num text-[12px] text-[#8E8E93]">4</span>
            <input
              type="range"
              min={4}
              max={24}
              value={draft.download_concurrency}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  download_concurrency: Number(e.target.value),
                })
              }
              aria-label="同时下载线程数"
              className="h-1.5 flex-1 cursor-pointer accent-[#007AFF]"
            />
            <span className="kh-num text-[12px] text-[#8E8E93]">24</span>
          </div>
        </SettingRow>
      </SettingsGroup>
    </div>
  );
}
