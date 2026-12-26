import React from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderOpen, X } from "lucide-react";
import type { LogEntry } from "../../types";
import { EmptyState, PillButton, TINT, type Tone } from "../ui/ios";

interface LogsDrawerProps {
  open: boolean;
  logs: LogEntry[];
  onClose: () => void;
}

const LEVEL: Record<LogEntry["level"], { label: string; tone: Tone }> = {
  ok: { label: "成功", tone: "green" },
  info: { label: "信息", tone: "blue" },
  warn: { label: "警告", tone: "orange" },
  error: { label: "错误", tone: "red" },
};

export default function LogsDrawer({ open, logs, onClose }: LogsDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35 p-3"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="操作日志"
        className="flex h-full w-full max-w-[520px] flex-col rounded-[28px] bg-white shadow-[0_24px_60px_-20px_rgba(0,0,0,0.35)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-6 pb-3 pt-5">
          <div className="flex items-baseline gap-2">
            <h3 className="text-[17px] font-bold text-black">操作日志</h3>
            <span className="kh-num text-[13px] text-[#8E8E93]">{logs.length} 条</span>
          </div>
          <div className="flex items-center gap-2">
            <PillButton
              variant="tinted"
              size="sm"
              onClick={() => invoke("open_channel_folder", { channel: "data" })}
              icon={<FolderOpen className="h-3.5 w-3.5" />}
            >
              数据目录
            </PillButton>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F2F7] text-[#6B6B70] transition-colors hover:bg-[#E8E8ED]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="kh-card-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-5">
          {logs.length === 0 ? (
            <EmptyState className="h-full" title="暂无运行日志" />
          ) : (
            <div className="space-y-1.5">
              {logs.map((l, i) => {
                const m = LEVEL[l.level] || LEVEL.info;
                const t = TINT[m.tone];
                return (
                  <div
                    key={i}
                    className="flex items-start gap-2.5 rounded-[14px] bg-[#F5F6F9] px-3.5 py-2.5 select-text"
                  >
                    <span
                      className="mt-[1px] shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold"
                      style={{ background: t.bg, color: t.label }}
                    >
                      {m.label}
                    </span>
                    <span className="min-w-0 flex-1 break-all text-[12.5px] leading-relaxed text-[#1C1C1E]">
                      {l.message}
                    </span>
                    <span className="kh-num shrink-0 text-[11.5px] text-[#8E8E93]">{l.time}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
