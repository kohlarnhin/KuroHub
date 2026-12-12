import React from "react";
import { Zap } from "lucide-react";
import type { AppConfig } from "../../types";
import type { DiskStateMeta } from "../../hooks/useSyncWorkspace";

interface DiskStateBarProps {
  config: AppConfig | null;
  diskStateMeta: DiskStateMeta;
  hasTailPatches: boolean;
  isBusy: boolean;
  onSwitchState: (target: "cn" | "global") => void;
}

export default function DiskStateBar({
  config,
  diskStateMeta,
  hasTailPatches,
  isBusy,
  onSwitchState,
}: DiskStateBarProps) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAE6DF] bg-white px-5 py-4">
      <div className="flex flex-wrap items-center gap-5">
        <div className="border-r border-[#EFECE7] pr-5">
          <div className="text-[11px] text-[#A8A29E]">当前磁盘态</div>
          <div className="mt-0.5 flex items-center gap-2 text-[14.5px] font-bold text-[#1C1917]">
            <span className={`h-2 w-2 rounded-full ${diskStateMeta.dot}`} />
            <span>{diskStateMeta.label}</span>
          </div>
        </div>

        {config?.sync_mode === "shared_tail_swap" ? (
          <div className="inline-flex items-center gap-1 rounded-xl border border-[#EAE6DF] bg-white p-1">
            <button
              type="button"
              onClick={() => onSwitchState("cn")}
              disabled={isBusy || !hasTailPatches}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12.5px] transition disabled:cursor-not-allowed disabled:opacity-45 ${
                diskStateMeta.key === "cn"
                  ? "border border-[var(--accent-border)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                  : "bg-white font-medium text-[#57534E] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  diskStateMeta.key === "cn" ? "bg-white" : "bg-[#16A34A]"
                }`}
              />
              国服 / WeGame
            </button>
            <button
              type="button"
              onClick={() => onSwitchState("global")}
              disabled={isBusy || !hasTailPatches}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12.5px] transition disabled:cursor-not-allowed disabled:opacity-45 ${
                diskStateMeta.key === "global"
                  ? "border border-[var(--accent-border)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                  : "bg-white font-medium text-[#57534E] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  diskStateMeta.key === "global" ? "bg-white" : "bg-[var(--accent)]"
                }`}
              />
              国际服 GP
            </button>
          </div>
        ) : (
          <span className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--accent)]">
            当前为国际服单独存模式（三服同时就绪，无需切换）
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 text-[12px] text-[#78716C]">
        <Zap className="h-3.5 w-3.5 text-[var(--accent)]" />
        <span>尾部原地切态 · 约 1–2 秒 · 断电可回滚</span>
      </div>
    </section>
  );
}
