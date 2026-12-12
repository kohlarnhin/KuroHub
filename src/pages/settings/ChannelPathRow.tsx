import React from "react";
import { AlertTriangle, CheckCircle2, FolderOpen } from "lucide-react";

interface ChannelPathRowProps {
  badge: string;
  dotCls: string;
  title: string;
  desc: string;
  pathValue: string;
  pathPlaceholder: string;
  pathOk: boolean;
  pathStatus: string;
  onChangePath: (val: string) => void;
  onPickPath: () => void;
  exeValue: string;
  exePlaceholder: string;
  exeOk: boolean;
  onChangeExe: (val: string) => void;
  onPickExe: () => void;
}

export default function ChannelPathRow({
  badge,
  dotCls,
  title,
  desc,
  pathValue,
  pathPlaceholder,
  pathOk,
  pathStatus,
  onChangePath,
  onPickPath,
  exeValue,
  exePlaceholder,
  exeOk,
  onChangeExe,
  onPickExe,
}: ChannelPathRowProps) {
  return (
    <section className="grid grid-cols-1 gap-5 rounded-2xl border border-[#EAE6DF] bg-white px-6 py-5 lg:grid-cols-[206px_1fr_1fr] lg:items-center">
      {/* 左侧渠道图标与名称 */}
      <div className="flex items-center gap-3.5">
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#EAE6DF] bg-white text-[13.5px] font-bold text-[#1C1917]">
          {badge}
          <span
            className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${dotCls}`}
          />
        </div>
        <div className="min-w-0">
          <div className="text-[14.5px] font-bold text-[#1C1917]">{title}</div>
          <div className="mt-0.5 text-[11.5px] text-[#A8A29E]">{desc}</div>
        </div>
      </div>

      {/* 中间：游戏目录输入框 + 内嵌更改按钮 */}
      <div className="min-w-0">
        <label className="mb-1.5 block text-[11.5px] font-medium text-[#78716C]">
          游戏目录
        </label>
        <div className="flex items-center rounded-xl border border-[#E6E2DC] bg-white transition focus-within:border-[var(--accent)]">
          <input
            value={pathValue}
            onChange={(e) => onChangePath(e.target.value)}
            placeholder={pathPlaceholder}
            className="min-w-0 flex-1 bg-transparent px-3.5 py-2 font-mono text-[12.5px] text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none select-text"
          />
          <button
            type="button"
            onClick={onPickPath}
            className="m-1 inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E6E2DC] bg-white px-2.5 py-1 text-[12px] font-medium text-[#44403C] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#78716C]" />
            更改
          </button>
        </div>
        <div
          className={`mt-2 flex items-center gap-1.5 text-[11.5px] ${
            pathOk ? "text-[#16A34A]" : "text-[#D97706]"
          }`}
        >
          {pathOk ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">{pathStatus}</span>
        </div>
      </div>

      {/* 右侧：官方启动器输入框 + 内嵌更改按钮 */}
      <div className="min-w-0">
        <label className="mb-1.5 block text-[11.5px] font-medium text-[#78716C]">
          官方启动器
        </label>
        <div className="flex items-center rounded-xl border border-[#E6E2DC] bg-white transition focus-within:border-[var(--accent)]">
          <input
            value={exeValue}
            onChange={(e) => onChangeExe(e.target.value)}
            placeholder={exePlaceholder}
            className="min-w-0 flex-1 bg-transparent px-3.5 py-2 font-mono text-[12.5px] text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none select-text"
          />
          <button
            type="button"
            onClick={onPickExe}
            className="m-1 inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E6E2DC] bg-white px-2.5 py-1 text-[12px] font-medium text-[#44403C] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#78716C]" />
            更改
          </button>
        </div>
        <div
          className={`mt-2 flex items-center gap-1.5 text-[11.5px] ${
            exeOk ? "text-[#16A34A]" : "text-[#D97706]"
          }`}
        >
          {exeOk ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{exeOk ? "已找到" : "未配置，启动该渠道时需指定 .exe"}</span>
        </div>
      </div>
    </section>
  );
}
