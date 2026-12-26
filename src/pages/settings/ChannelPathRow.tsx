import React from "react";
import { AlertTriangle, CheckCircle2, FolderOpen } from "lucide-react";
import { Badge, PillButton, Tile, Widget } from "../../components/ui/ios";

/* ------------------------------------------------------------------ */
/* iOS「设置」式分组列表（设置类页面共用的小部件）                       */
/* ------------------------------------------------------------------ */

/** 分组：组标题（13px 灰）+ 白色圆角卡，行之间细分隔线 */
export function SettingsGroup({
  title,
  right,
  footer,
  className,
  children,
}: {
  title?: React.ReactNode;
  right?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={className}>
      {(title || right) && (
        <div className="mb-2 flex items-center justify-between gap-3 px-2">
          {title && <span className="text-[13px] font-semibold text-[#8E8E93]">{title}</span>}
          {right && <span className="shrink-0">{right}</span>}
        </div>
      )}
      <Widget className="!px-5 !py-1">
        <div className="divide-y divide-[#EDF2F9]">{children}</div>
      </Widget>
      {footer && <div className="mt-2 px-2 text-[12px] text-[#8E8E93]">{footer}</div>}
    </section>
  );
}

/** 设置行：左标题 + 说明，右控件 */
export function SettingRow({
  icon,
  title,
  desc,
  control,
  children,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  desc?: React.ReactNode;
  control?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="py-3.5">
      <div className="flex items-center gap-3.5">
        {icon}
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold text-black">{title}</div>
          {desc && <div className="mt-0.5 text-[12.5px] leading-snug text-[#8E8E93]">{desc}</div>}
        </div>
        {control && <div className="flex shrink-0 items-center gap-2">{control}</div>}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}

/** 方形彩色小图标（设置行左侧） */
export function RowIcon({ bg, children }: { bg: string; children: React.ReactNode }) {
  return (
    <span
      className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] text-white"
      style={{ background: bg }}
    >
      {children}
    </span>
  );
}

/** 输入框（灰底，聚焦蓝圈） */
export function FieldInput({
  className,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...rest}
      className={`h-9 w-full min-w-0 rounded-[12px] bg-[#F6F8FC] px-3.5 font-mono text-[12.5px] text-black outline-none ring-[#007AFF]/40 placeholder:font-sans placeholder:text-[#AEAEB2] focus:ring-2 disabled:opacity-50 select-text ${
        className || ""
      }`}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 渠道目录卡                                                          */
/* ------------------------------------------------------------------ */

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

function PathField({
  label,
  value,
  placeholder,
  ok,
  status,
  onChange,
  onPick,
}: {
  label: string;
  value: string;
  placeholder: string;
  ok: boolean;
  status: string;
  onChange: (v: string) => void;
  onPick: () => void;
}) {
  return (
    <Tile className="min-w-0">
      <div className="text-[13px] font-semibold text-[#8E8E93]">{label}</div>
      <div className="mt-2 flex items-center gap-2">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          title={value || undefined}
          className="h-9 min-w-0 flex-1 rounded-[12px] bg-white px-3.5 font-mono text-[12.5px] text-black outline-none ring-[#007AFF]/40 placeholder:font-sans placeholder:text-[#AEAEB2] focus:ring-2 select-text"
        />
        <PillButton
          variant="tinted"
          size="sm"
          onClick={onPick}
          icon={<FolderOpen className="h-3.5 w-3.5" />}
        >
          更改
        </PillButton>
      </div>
      <div
        className="mt-2 flex min-w-0 items-center gap-1.5 text-[12px] font-medium"
        style={{ color: ok ? "#1F9D45" : "#D97706" }}
      >
        {ok ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="truncate" title={status}>
          {status}
        </span>
      </div>
    </Tile>
  );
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
  const allOk = pathOk && exeOk;
  return (
    <Widget className="!p-5">
      <div className="flex items-center gap-3.5">
        <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EEF4FC] text-[15px] font-bold text-black">
          {badge}
          <span
            className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${dotCls}`}
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[17px] font-bold text-black">{title}</div>
          <div className="truncate text-[12.5px] text-[#8E8E93]">{desc}</div>
        </div>
        <Badge tone={allOk ? "green" : "orange"}>
          {allOk ? "已就绪" : pathOk ? "缺启动器" : "未识别"}
        </Badge>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <PathField
          label="游戏目录"
          value={pathValue}
          placeholder={pathPlaceholder}
          ok={pathOk}
          status={pathStatus}
          onChange={onChangePath}
          onPick={onPickPath}
        />
        <PathField
          label="官方启动器"
          value={exeValue}
          placeholder={exePlaceholder}
          ok={exeOk}
          status={exeOk ? "已找到" : "未配置，启动时需指定 .exe"}
          onChange={onChangeExe}
          onPick={onPickExe}
        />
      </div>
    </Widget>
  );
}
