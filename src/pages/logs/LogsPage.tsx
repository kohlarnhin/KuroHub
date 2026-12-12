import React, { useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderOpen, ScrollText } from "lucide-react";
import { useGsapStagger } from "../../hooks/useGsapReveal";
import type { LogEntry } from "../../types";

interface LogsPageProps {
  logs: LogEntry[];
}

export default function LogsPage({ logs }: LogsPageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  useGsapStagger(rootRef, []);

  return (
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-4"
    >
      <section className="gsap-reveal flex shrink-0 flex-wrap items-end justify-between gap-3 pt-1">
        <div>
          <div className="font-mono text-[10.5px] font-semibold tracking-[0.24em] text-[#6A88AC]">
            SYSTEM RUNTIME · LOGS
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <h1 className="text-[32px] font-bold leading-none tracking-tight text-[#0E2240]">
              运行日志
            </h1>
            <span className="font-light tracking-[0.24em] text-[#6E88A8]">
              LOGS
            </span>
          </div>
          <p className="mt-1.5 text-[12.5px] text-[#5B7290]">
            实时记录启动委托、同步切态、抽卡拉取与官方日历缓存状态（共 {logs.length} 条）
          </p>
        </div>

        <button
          type="button"
          onClick={() => invoke("open_channel_folder", { channel: "data" })}
          className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-semibold text-[#2E486B] transition hover:border-[#9EC9F5] hover:bg-white hover:text-[#1F74DC]"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          打开数据目录
        </button>
      </section>

      <section className="gsap-reveal kh-glass-card flex min-h-0 flex-1 flex-col rounded-[22px] p-5">
        {logs.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center text-[#8297B2]">
            <ScrollText className="h-8 w-8 text-[#B5D2F2]" />
            <div className="mt-2.5 text-[13px]">暂无运行日志</div>
          </div>
        ) : (
          <div className="kh-card-scroll min-h-0 flex-1 divide-y divide-[#EAF2FA] overflow-y-auto pr-1.5 font-mono text-[12px]">
            {[...logs].reverse().map((l, idx) => (
              <div
                key={`${l.time}-${idx}`}
                className="flex items-start gap-3 py-2.5 leading-relaxed select-text"
              >
                <span className="shrink-0 text-[#8297B2]">[{l.time}]</span>
                <span
                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    l.level === "ok"
                      ? "bg-[#E6F7F0] text-[#17875C]"
                      : l.level === "error"
                        ? "bg-[#FDECEF] text-[#C43E57]"
                        : l.level === "warn"
                          ? "bg-[#FFF4DC] text-[#A86910]"
                          : "bg-[#EAF4FF] text-[#1E68C8]"
                  }`}
                >
                  {l.level}
                </span>
                <span className="text-[#1F3554]">{l.message}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
