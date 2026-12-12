import React from "react";
import { invoke } from "@tauri-apps/api/core";
import { Bell, FolderOpen, X } from "lucide-react";
import type { LogEntry } from "../../types";

interface LogsDrawerProps {
  open: boolean;
  logs: LogEntry[];
  onClose: () => void;
}

export default function LogsDrawer({ open, logs, onClose }: LogsDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#09152E]/45 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-[540px] flex-col border-l border-[#CBE0F7] bg-white/95 backdrop-blur-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E4EFFA] px-5 py-4">
          <div className="flex items-center gap-2">
            <h3 className="text-[15px] font-bold text-[#0F1F38]">操作日志</h3>
            <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
              {logs.length} 条
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => invoke("open_channel_folder", { channel: "data" })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4E6FA] bg-white px-2.5 py-1 text-[12px] font-medium text-[#3C506B] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              数据目录
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B819E] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 font-mono text-[12px]">
          {logs.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-[#A8A29E]">
              <Bell className="h-7 w-7 text-[var(--accent-border)]" />
              <span className="mt-2 text-[12.5px]">暂无运行日志</span>
            </div>
          ) : (
            <div className="divide-y divide-[#F5F3EF]">
              {logs.map((l, i) => (
                <div
                  key={i}
                  className="flex gap-2.5 py-2 leading-relaxed select-text"
                >
                  <span className="shrink-0 text-[#A8A29E]">[{l.time}]</span>
                  <span
                    className={
                      l.level === "ok"
                        ? "font-medium text-[#246A49]"
                        : l.level === "error"
                        ? "font-medium text-[#C43E4B]"
                        : l.level === "warn"
                        ? "font-medium text-[#A9772E]"
                        : "text-[#44403C]"
                    }
                  >
                    {l.message}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
