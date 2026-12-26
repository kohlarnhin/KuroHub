import React from "react";
import {
  Check,
  Copy,
  Crown,
  Download,
  Eye,
  EyeOff,
  Gamepad2,
  GripVertical,
  Loader2,
  Pencil,
  Star,
} from "lucide-react";
import { Badge, PillButton, RoleAvatar, Tile, type Tone } from "../../components/ui/ios";
import type { MachineAccountInfo } from "../../types";
import { fmtGamepadTime, fmtLoginTime } from "../../utils/format";

const CHANNEL_BADGE: Record<string, { label: string; tone: Tone }> = {
  cn: { label: "官服", tone: "green" },
  wegame: { label: "WeGame", tone: "orange" },
  gp: { label: "Google Play", tone: "blue" },
};

function primaryName(acc: MachineAccountInfo): string {
  if (acc.alias.trim()) return acc.alias.trim();
  if (acc.role_name.trim()) return acc.role_name.trim();
  return acc.region === "global"
    ? acc.server_label || "国际服账号"
    : "国服账号";
}

function regionLabel(acc: MachineAccountInfo): string {
  if (acc.region !== "global") return "国服";
  return acc.server_label && acc.server_label !== "国际服"
    ? acc.server_label.replace("国际服 · ", "国际·")
    : "国际服";
}

/** 最近有渠道登录记录即视为「在线」 */
export function isAccountOnline(acc: MachineAccountInfo): boolean {
  return acc.recently_logged_in_channels.length > 0;
}

interface AccountCardProps {
  acc: MachineAccountInfo;
  canReorder: boolean;
  isHolding?: boolean;
  isFloatingOverlay?: boolean;
  isEditing: boolean;
  editAlias: string;
  editNotes: string;
  isFetching: boolean;
  copiedUid: string | null;
  onChangeEditAlias: (val: string) => void;
  onChangeEditNotes: (val: string) => void;
  onCopyUid: (uid: string) => void;
  onSetMain: () => void;
  onToggleEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onToggleHidden: () => void;
  onOpenGacha: (accountKey: string | null) => void;
  onFetchGacha: () => void;
}

function IconBtn({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F2F7] text-[#8E8E93] transition-colors hover:bg-[#E8E8ED] hover:text-black"
    >
      {children}
    </button>
  );
}

function DataTile({
  label,
  value,
  hint,
  color,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  color?: string;
}) {
  return (
    <Tile className="min-w-0">
      <div className="truncate text-[12px] text-[#8E8E93]">{label}</div>
      <div
        className="kh-num mt-1 truncate text-[17px] font-bold leading-tight"
        style={{ color: color ?? "#000" }}
      >
        {value}
      </div>
      <div className="mt-0.5 truncate text-[11.5px] text-[#8E8E93]">{hint || "\u00a0"}</div>
    </Tile>
  );
}

const inputCls =
  "w-full rounded-full bg-white px-4 py-2 text-[13px] text-black outline-none placeholder:text-[#AEAEB2] focus:ring-2 focus:ring-[#007AFF]/30 select-text";

export default function AccountCard({
  acc,
  canReorder,
  isHolding = false,
  isFloatingOverlay = false,
  isEditing,
  editAlias,
  editNotes,
  isFetching,
  copiedUid,
  onChangeEditAlias,
  onChangeEditNotes,
  onCopyUid,
  onSetMain,
  onToggleEdit,
  onCancelEdit,
  onSaveEdit,
  onToggleHidden,
  onOpenGacha,
  onFetchGacha,
}: AccountCardProps) {
  const title = primaryName(acc);
  const showSubRoleName =
    acc.alias.trim().length > 0 &&
    acc.role_name.trim().length > 0 &&
    acc.alias.trim() !== acc.role_name.trim();
  const gamepadStr = fmtGamepadTime(acc.gamepad_seconds);
  const isMain = Boolean(acc.is_main);
  const online = isAccountOnline(acc);
  const gs = acc.gacha_archived ? acc.gacha_summary : null;

  const towerValue =
    acc.tower_season || acc.ship_tower_season
      ? [acc.tower_season ? `S${acc.tower_season}` : null, acc.ship_tower_season ? `S${acc.ship_tower_season}` : null]
          .filter(Boolean)
          .join(" / ")
      : "--";
  const towerHint =
    acc.tower_season && acc.ship_tower_season
      ? "深塔 / 海墟"
      : acc.ship_tower_season
        ? "海墟"
        : acc.title_count > 0
          ? `${acc.title_count} 个称号`
          : "暂无记录";

  const extras: React.ReactNode[] = [];
  if (acc.gacha_pool_opened > 0) extras.push(<span key="pool">曾开 {acc.gacha_pool_opened} 个卡池</span>);
  if (acc.tower_season && acc.title_count > 0) extras.push(<span key="title">{acc.title_count} 个称号</span>);
  if (gamepadStr)
    extras.push(
      <span key="pad" className="inline-flex items-center gap-1">
        <Gamepad2 className="h-3 w-3" />
        手柄 {gamepadStr}
      </span>
    );

  return (
    <div
      className={`kh-widget flex h-full flex-col rounded-[26px] bg-white p-5 ${
        canReorder && !isEditing && !isFloatingOverlay ? "cursor-grab active:cursor-grabbing" : ""
      } ${isHolding ? "ring-2 ring-[#007AFF]/40" : ""}`}
    >
      {/* 头部：头像 + 名字 + 徽章 */}
      <div className="flex items-start gap-3.5">
        <RoleAvatar name={title} size={52} ring={isMain ? "#007AFF" : undefined} />

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[17px] font-bold text-black">{title}</span>
            {acc.role_level !== null && (
              <span className="kh-num shrink-0 text-[12px] font-semibold text-[#8E8E93]">
                Lv.{acc.role_level}
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {isMain && (
              <Badge tone="blue" solid>
                <Crown className="mr-0.5 h-2.5 w-2.5" />
                主号
              </Badge>
            )}
            {online && <Badge tone="green">在线</Badge>}
            {acc.pinned && <Badge tone="gray">置顶</Badge>}
            {acc.hidden && <Badge tone="gray">已隐藏</Badge>}
            {showSubRoleName && (
              <span className="truncate text-[12px] text-[#8E8E93]">{acc.role_name}</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onCopyUid(acc.uid)}
            className="kh-num mt-1 inline-flex max-w-full items-center gap-1 truncate text-[12.5px] text-[#8E8E93] transition-colors hover:text-[#007AFF]"
            title="点击复制 UID"
          >
            UID {acc.uid} · {regionLabel(acc)}
            {copiedUid === acc.uid ? (
              <Check className="h-3 w-3 text-[#34C759]" />
            ) : (
              <Copy className="h-3 w-3 opacity-60" />
            )}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canReorder && !isEditing && (
            <span className="flex h-8 w-6 items-center justify-center text-[#C7C7CC]" title="长按卡片拖动排序">
              <GripVertical className="h-4 w-4" />
            </span>
          )}
          <IconBtn title={acc.hidden ? "恢复显示" : "隐藏账号"} onClick={onToggleHidden}>
            {acc.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </IconBtn>
        </div>
      </div>

      {/* 原地备注编辑 */}
      {isEditing && (
        <Tile className="mt-3.5 space-y-2">
          <input
            autoFocus
            value={editAlias}
            onChange={(e) => onChangeEditAlias(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSaveEdit();
              if (e.key === "Escape") onCancelEdit();
            }}
            placeholder="备注名（如：主号 / 亚服小号）"
            className={inputCls}
          />
          <input
            value={editNotes}
            onChange={(e) => onChangeEditNotes(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSaveEdit();
              if (e.key === "Escape") onCancelEdit();
            }}
            placeholder="备忘（选填，如：月卡剩余、目标角色）"
            className={inputCls}
          />
          <div className="flex justify-end gap-2 pt-0.5">
            <PillButton size="sm" variant="plain" onClick={onCancelEdit}>
              取消
            </PillButton>
            <PillButton size="sm" onClick={onSaveEdit}>
              保存
            </PillButton>
          </div>
        </Tile>
      )}

      {/* 渠道 */}
      <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
        {acc.channels.length === 0 ? (
          <Badge tone="gray">导入归档</Badge>
        ) : (
          acc.channels.map((cid) => {
            const meta = CHANNEL_BADGE[cid] ?? { label: cid, tone: "gray" as Tone };
            const isRecent = acc.recently_logged_in_channels.includes(cid);
            return (
              <Badge key={cid} tone={meta.tone}>
                {isRecent && <span className="mr-1 h-1.5 w-1.5 rounded-full bg-current" />}
                {meta.label}
                {isRecent ? " · 最近登录" : ""}
              </Badge>
            );
          })
        )}
      </div>

      {/* 三格数据（只用本机真实字段） */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <DataTile
          label="上次登录"
          value={acc.last_login_time ? fmtLoginTime(acc.last_login_time) : "--"}
          hint={acc.last_login_time ? undefined : "暂无记录"}
        />
        <DataTile
          label="唤取"
          value={gs ? gs.total_pulls.toLocaleString() : "--"}
          hint={gs ? `${gs.five_star_count} 金 · 垫 ${gs.char_up_pity}/${gs.char_up_cap}` : "未归档"}
        />
        <DataTile
          label={acc.tower_season ? "深塔" : acc.ship_tower_season ? "海墟" : "深塔"}
          value={towerValue}
          hint={towerHint}
        />
      </div>

      {(extras.length > 0 || acc.notes) && (
        <div className="mt-2.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#8E8E93]">
          {extras}
          {acc.notes && <span className="min-w-0 truncate text-[#3A3A3C]">备注：{acc.notes}</span>}
        </div>
      )}

      {/* 底部：主按钮 + 浅蓝按钮 */}
      <div className="mt-auto flex items-center gap-2 pt-4">
        {gs ? (
          <PillButton
            className="flex-1"
            icon={<Star className="h-3.5 w-3.5 fill-white" />}
            onClick={() => onOpenGacha(acc.account_key)}
          >
            抽卡手账
          </PillButton>
        ) : acc.scanned_gacha_url ? (
          <PillButton
            className="flex-1"
            disabled={isFetching}
            icon={isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            onClick={onFetchGacha}
            title="检测到本地抽卡链接"
          >
            拉取抽卡
          </PillButton>
        ) : (
          <PillButton className="flex-1" variant="plain" onClick={() => onOpenGacha(null)} title="尚未归档抽卡记录">
            去抽卡手账
          </PillButton>
        )}
        <PillButton
          variant="tinted"
          icon={<Pencil className="h-3.5 w-3.5" />}
          onClick={onToggleEdit}
          title="编辑备注与备忘"
        >
          编辑
        </PillButton>
        {!acc.hidden && !isMain && (
          <PillButton
            variant="tinted"
            icon={<Crown className="h-3.5 w-3.5" />}
            onClick={onSetMain}
            title="设为主账号（首页默认展示此账号）"
          >
            设主号
          </PillButton>
        )}
      </div>
    </div>
  );
}
