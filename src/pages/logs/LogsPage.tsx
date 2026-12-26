import React, { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderOpen, Search } from "lucide-react";
import {
  EmptyState,
  PageHeader,
  PillButton,
  Segmented,
  Widget,
  type Tone,
  TINT,
} from "../../components/ui/ios";
import type { LogEntry } from "../../types";

interface LogsPageProps {
  logs: LogEntry[];
}

type LevelFilter = "all" | LogEntry["level"];

const LEVEL_META: Record<LogEntry["level"], { label: string; tone: Tone }> = {
  ok: { label: "成功", tone: "green" },
  info: { label: "信息", tone: "blue" },
  warn: { label: "警告", tone: "orange" },
  error: { label: "错误", tone: "red" },
};

export default function LogsPage({ logs }: LogsPageProps) {
  const [level, setLevel] = useState<LevelFilter>("all");
  const [keyword, setKeyword] = useState("");

  const counts = useMemo(() => {
    const c: Record<LogEntry["level"], number> = { ok: 0, info: 0, warn: 0, error: 0 };
    for (const l of logs) if (c[l.level] !== undefined) c[l.level] += 1;
    return c;
  }, [logs]);

  const visible = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return [...logs]
      .reverse()
      .filter((l) => (level === "all" ? true : l.level === level))
      .filter((l) => (kw ? l.message.toLowerCase().includes(kw) : true));
  }, [logs, level, keyword]);

  const options: { value: LevelFilter; label: React.ReactNode }[] = [
    { value: "all", label: `全部 ${logs.length}` },
    { value: "error", label: `错误 ${counts.error}` },
    { value: "warn", label: `警告 ${counts.warn}` },
    { value: "ok", label: `成功 ${counts.ok}` },
    { value: "info", label: `信息 ${counts.info}` },
  ];

  return (
    <div
      className="mx-auto flex h-full min-h-0 w-full max-w-[1480px] flex-col"
    >
      <PageHeader
        className="shrink-0"
        sub="启动、同步、抽卡与日历"
        title="运行日志"
        actions={
          <PillButton
            variant="tinted"
            onClick={() => invoke("open_channel_folder", { channel: "data" })}
            icon={<FolderOpen className="h-3.5 w-3.5" />}
          >
            数据目录
          </PillButton>
        }
      />

      <Widget className="flex min-h-0 flex-1 flex-col !p-5">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
          <Segmented value={level} options={options} onChange={setLevel} />
          <label className="flex h-9 w-[260px] items-center gap-2 rounded-full bg-[#F3F7FD] px-3.5 ring-[#007AFF]/40 focus-within:ring-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#8E8E93]" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索日志内容"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-black outline-none placeholder:text-[#AEAEB2] select-text"
            />
          </label>
        </div>

        {visible.length === 0 ? (
          <EmptyState
            className="flex-1"
            title={logs.length === 0 ? "暂无运行日志" : "没有符合条件的日志"}
            hint={logs.length === 0 ? "启动、同步等操作会记录在这里" : "换个筛选条件试试"}
          />
        ) : (
          <div className="kh-card-scroll mt-4 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
            {visible.map((l, idx) => {
              const m = LEVEL_META[l.level] || LEVEL_META.info;
              const t = TINT[m.tone];
              return (
                <div
                  key={`${l.time}-${idx}`}
                  className="flex items-start gap-3 rounded-[14px] bg-[#F3F7FD] px-3.5 py-2.5 select-text"
                >
                  <span
                    className="mt-[1px] shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold"
                    style={{ background: t.bg, color: t.label }}
                  >
                    {m.label}
                  </span>
                  <span className="min-w-0 flex-1 break-all text-[13px] leading-relaxed text-[#1C1C1E]">
                    {l.message}
                  </span>
                  <span className="kh-num mt-[2px] shrink-0 text-[12px] text-[#8E8E93]">
                    {l.time}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Widget>
    </div>
  );
}
