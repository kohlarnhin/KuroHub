import React from "react";
import {
  ArrowRight,
  Check,
  Clock,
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
import RegionBadge from "../../components/common/RegionBadge";
import type { MachineAccountInfo } from "../../types";
import { fmtGamepadTime, fmtLoginTime } from "../../utils/format";

const CHANNEL_BADGE: Record<string, { label: string; cls: string }> = {
  cn: { label: "官服", cls: "bg-[#ECFDF5] text-[#15803D] border-[#D1FAE5]" },
  wegame: {
    label: "WeGame",
    cls: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
  },
  gp: {
    label: "Google Play",
    cls: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]",
  },
};

function primaryName(acc: MachineAccountInfo): string {
  if (acc.alias.trim()) return acc.alias.trim();
  if (acc.role_name.trim()) return acc.role_name.trim();
  return acc.region === "global"
    ? acc.server_label || "国际服账号"
    : "国服账号";
}

function avatarLetter(acc: MachineAccountInfo): string {
  const src = acc.alias.trim() || acc.role_name.trim();
  if (src) return Array.from(src)[0].toUpperCase();
  return acc.region === "global" ? "G" : "国";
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

  return (
    <div
      className={`kh-glass-card group flex h-full flex-col justify-between rounded-[20px] p-5 transition ${
        isMain ? "ring-1 ring-[#1F74DC]/45" : ""
      } ${
        canReorder && !isEditing && !isFloatingOverlay
          ? "cursor-grab active:cursor-grabbing"
          : ""
      } ${isHolding ? "ring-2 ring-[#2993EC]/55" : ""}`}
    >
      <div>
        {/* 顶部名片 + 排序与主账号按钮 */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-bold ${
                isMain
                  ? "bg-gradient-to-br from-[#1D6FD6] to-[#3FB8F4] text-white shadow-sm"
                  : "border border-[#CBE0F7] bg-[#F3F8FF] text-[#1D5EB5]"
              }`}
            >
              {avatarLetter(acc)}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-[15px] font-bold text-[#0F1F38]">
                  {title}
                </span>
                {isMain && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF4DC] px-2 py-0.5 text-[10.5px] font-bold text-[#A86A12]">
                    <Crown className="h-2.5 w-2.5" />
                    主账号
                  </span>
                )}
                {showSubRoleName && (
                  <span className="truncate text-[11.5px] text-[#8297B2]">
                    ({acc.role_name})
                  </span>
                )}
                {acc.role_level !== null && (
                  <span className="rounded-md bg-[#EAF4FF] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#1E68C8]">
                    Lv.{acc.role_level}
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <RegionBadge
                  region={acc.region}
                  serverLabel={acc.server_label}
                />
                <button
                  onClick={() => onCopyUid(acc.uid)}
                  className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 font-mono text-[11.5px] text-[#6B819E] transition hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
                  title="点击复制 UID"
                >
                  UID {acc.uid}
                  {copiedUid === acc.uid ? (
                    <Check className="h-3 w-3 text-[#16A34A]" />
                  ) : (
                    <Copy className="h-2.5 w-2.5 opacity-60" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            {canReorder && !isEditing && (
              <span
                className="flex items-center justify-center rounded-lg p-1 text-[#9CB2CE] transition group-hover:text-[#1F74DC]"
                title="长按卡片拖动排序"
              >
                <GripVertical className="h-3.5 w-3.5" />
              </span>
            )}
            {!acc.hidden && !isMain && (
              <button
                type="button"
                onClick={onSetMain}
                className="rounded-lg p-1.5 text-[#7D94B2] transition hover:bg-[#FFF4DC] hover:text-[#B47614]"
                title="设为主账号（首页默认展示此账号）"
              >
                <Crown className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleEdit}
              className="rounded-lg p-1.5 text-[#7D94B2] transition hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
              title="编辑备注与备忘"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleHidden}
              className="rounded-lg p-1.5 text-[#7D94B2] transition hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
              title={acc.hidden ? "恢复显示" : "隐藏账号"}
            >
              {acc.hidden ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* 原地备注编辑 */}
        {isEditing && (
          <div className="mt-3 space-y-2 rounded-xl border border-[#C5DFF9] bg-[#F2F8FF] p-3">
            <input
              autoFocus
              value={editAlias}
              onChange={(e) => onChangeEditAlias(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onSaveEdit();
                if (e.key === "Escape") onCancelEdit();
              }}
              placeholder="自定义备注名（如：主号 / 亚服小号）"
              className="w-full rounded-lg border border-[#C5DFF9] bg-white px-2.5 py-1.5 text-[12px] text-[#0F1F38] outline-none focus:border-[#1F74DC] select-text"
            />
            <div className="flex items-center gap-2">
              <input
                value={editNotes}
                onChange={(e) => onChangeEditNotes(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSaveEdit();
                }}
                placeholder="可选备忘（如：月卡剩余、目标角色等）"
                className="flex-1 rounded-lg border border-[#C5DFF9] bg-white px-2.5 py-1.5 text-[12px] text-[#526784] outline-none focus:border-[#1F74DC] select-text"
              />
              <button
                onClick={onSaveEdit}
                className="kh-azure-btn rounded-lg px-3 py-1.5 text-[11.5px] font-semibold"
              >
                保存
              </button>
              <button
                onClick={onCancelEdit}
                className="rounded-lg border border-[#CBE0F7] bg-white px-2.5 py-1.5 text-[11.5px] text-[#566C8A]"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* 渠道胶囊 */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {acc.channels.length === 0 ? (
            <span className="rounded-md border border-[#DCEBFA] bg-white px-2 py-0.5 text-[11px] text-[#8297B2]">
              导入归档
            </span>
          ) : (
            acc.channels.map((cid) => {
              const meta = CHANNEL_BADGE[cid] ?? {
                label: cid,
                cls: "bg-white text-[#566C8A] border-[#DCEBFA]",
              };
              const isRecent = acc.recently_logged_in_channels.includes(cid);
              return (
                <span
                  key={cid}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.cls}`}
                >
                  {isRecent && (
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  )}
                  {meta.label}
                  {isRecent ? " · 最近登录" : ""}
                </span>
              );
            })
          )}
        </div>

        {/* 纯净双列只读基础指标（已去除不准确的星声快照） */}
        <div className="mt-3.5 grid grid-cols-2 divide-x divide-[#E6EFF8] rounded-xl border border-[#E2EEF9] bg-[#F8FBFF]/80 py-2.5">
          <div className="px-3">
            <div className="flex items-center gap-1 text-[10.5px] text-[#8297B2]">
              <Clock className="h-3 w-3" />
              上次登录
            </div>
            <div className="mt-0.5 truncate font-mono text-[12px] font-semibold text-[#0F1F38] tabular-nums">
              {fmtLoginTime(acc.last_login_time)}
            </div>
          </div>

          <div className="px-3">
            <div className="text-[10.5px] text-[#8297B2]">深塔 / 称号</div>
            <div className="mt-0.5 truncate font-mono text-[12px] font-semibold text-[#0F1F38] tabular-nums">
              {acc.tower_season ? `S${acc.tower_season}` : "--"} ·{" "}
              {acc.title_count > 0 ? `${acc.title_count} 称号` : "--"}
            </div>
          </div>
        </div>

        {(acc.ship_tower_season || gamepadStr || acc.notes) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[#8297B2]">
            {acc.ship_tower_season && <span>海墟 S{acc.ship_tower_season}</span>}
            {acc.gacha_pool_opened > 0 && (
              <span>曾开 {acc.gacha_pool_opened} 卡池</span>
            )}
            {gamepadStr && (
              <span className="inline-flex items-center gap-1">
                <Gamepad2 className="h-3 w-3" />
                手柄 {gamepadStr}
              </span>
            )}
            {acc.notes && (
              <span className="truncate text-[#526784]">备注：{acc.notes}</span>
            )}
          </div>
        )}
      </div>

      {/* 底部抽卡联动 */}
      <div className="mt-4 border-t border-[#E6EFF8] pt-3">
        {acc.gacha_archived && acc.gacha_summary ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 text-[11.5px] text-[#5B7290]">
              <span className="font-mono font-semibold text-[#0F1F38]">
                {acc.gacha_summary.total_pulls.toLocaleString()}
              </span>{" "}
              抽 ·{" "}
              <span className="font-mono font-semibold text-[#B47614]">
                {acc.gacha_summary.five_star_count} 金
              </span>{" "}
              · UP{" "}
              <span className="font-mono font-semibold text-[#1F74DC]">
                {acc.gacha_summary.char_up_pity}/{acc.gacha_summary.char_up_cap}
              </span>
            </div>
            <button
              onClick={() => onOpenGacha(acc.account_key)}
              className="kh-azure-btn inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-semibold"
            >
              <Star className="h-3 w-3 fill-white text-white" />
              抽卡手账
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        ) : acc.scanned_gacha_url ? (
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11.5px] text-[#1F74DC]">
              检测到本地抽卡链接
            </span>
            <button
              onClick={onFetchGacha}
              disabled={isFetching}
              className="kh-azure-btn inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-semibold disabled:opacity-50"
            >
              {isFetching ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Download className="h-3 w-3" />
              )}
              拉取抽卡
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] text-[#8297B2]">尚未归档抽卡记录</span>
            <button
              onClick={() => onOpenGacha(null)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#CBE0F7] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#526784] transition hover:border-[#1F74DC] hover:text-[#1F74DC]"
            >
              去抽卡手账
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
