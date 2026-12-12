import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CalendarCheck2,
  Check,
  GripVertical,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type {
  KuroBbsAccountPatch,
  KuroBbsAccountView,
  KuroBbsRole,
} from "../../types";

interface KuroBbsAccountCardProps {
  account: KuroBbsAccountView;
  today: string;
  canReorder: boolean;
  isHolding?: boolean;
  isFloatingOverlay?: boolean;
  busy: boolean;
  onUpdate: (patch: KuroBbsAccountPatch) => void;
  onCheckin: () => void;
  onRefreshRoles: () => void;
  onInspectRole: (role: KuroBbsRole) => void;
  onRelogin: () => void;
  onDelete: () => void;
}

function TogglePill({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
        checked ? "bg-[#1F74DC]" : "bg-[#D5E3F2]"
      } ${disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"}`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-[18px]" : "translate-x-[3px]"
        }`}
      />
    </button>
  );
}

function roleStatusBadge(role: KuroBbsRole, today: string, gameOn: boolean) {
  if (!gameOn || !role.enabled_signin) {
    return (
      <span className="rounded-md bg-[#F2F6FB] px-1.5 py-0.5 text-[10.5px] font-medium text-[#8297B2]">
        不签
      </span>
    );
  }
  if (
    role.last_signin_date === today &&
    (role.last_signin_status === "ok" || role.last_signin_status === "already")
  ) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-md bg-[#E6F7F0] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#15803D]">
        <Check className="h-2.5 w-2.5 stroke-[3]" />
        已签
      </span>
    );
  }
  if (role.last_signin_status === "error") {
    return (
      <span
        className="rounded-md bg-[#FDECEF] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#C43E57]"
        title={role.last_signin_msg}
      >
        失败
      </span>
    );
  }
  return (
    <span className="rounded-md bg-[#EAF4FF] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#1E68C8]">
      待签
    </span>
  );
}

export default function KuroBbsAccountCard({
  account,
  today,
  canReorder,
  isHolding = false,
  isFloatingOverlay = false,
  busy,
  onUpdate,
  onCheckin,
  onRefreshRoles,
  onInspectRole,
  onRelogin,
  onDelete,
}: KuroBbsAccountCardProps) {
  const [editingRemark, setEditingRemark] = useState(false);
  const [remarkDraft, setRemarkDraft] = useState(account.remark || "");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const wuwaRoles = account.roles.filter((r) => r.game_id === 3);
  const pgrRoles = account.roles.filter((r) => r.game_id === 2);

  const title =
    account.remark.trim() ||
    account.user_name.trim() ||
    account.mobile_masked ||
    `UID ${account.user_id}`;
  const showOrigName =
    account.remark.trim().length > 0 &&
    account.user_name.trim().length > 0 &&
    account.remark.trim() !== account.user_name.trim();
  const avatarChar = Array.from(title)[0]?.toUpperCase() || "库";

  const bbsDoneToday = account.last_bbs_signin_date === today;

  // 本账号今日签到进度（直接内嵌到账号卡片内）
  const progress = useMemo(() => {
    let total = 0;
    let done = 0;
    if (account.signin_bbs) {
      total += 1;
      if (bbsDoneToday) done += 1;
    }
    for (const r of account.roles) {
      const gameOn =
        (r.game_id === 3 && account.signin_wuwa) ||
        (r.game_id === 2 && account.signin_pgr);
      if (!gameOn || !r.enabled_signin) continue;
      total += 1;
      if (
        r.last_signin_date === today &&
        (r.last_signin_status === "ok" || r.last_signin_status === "already")
      ) {
        done += 1;
      }
    }
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, pct, allDone: total > 0 && done >= total };
  }, [account, today, bbsDoneToday]);

  return (
    <div
      className={`kh-glass-card group flex h-full flex-col justify-between rounded-[20px] p-5 transition ${
        account.token_invalid ? "ring-1 ring-rose-300" : ""
      } ${
        canReorder && !editingRemark && !isFloatingOverlay
          ? "cursor-grab active:cursor-grabbing"
          : ""
      } ${isHolding ? "ring-2 ring-[#2993EC]/55" : ""}`}
    >
      <div>
        {/* 头部：库街区身份名片 + 快捷编辑/删除 */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            {account.head_url ? (
              <img
                src={account.head_url}
                alt={title}
                className="h-10 w-10 shrink-0 rounded-full border border-[#CBE0F7] object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#1D6FD6] to-[#3FB8F4] text-[15px] font-bold text-white shadow-sm">
                {avatarChar}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-[15px] font-bold text-[#0F1F38]">
                  {title}
                </span>
                {showOrigName && (
                  <span className="truncate text-[11.5px] text-[#8297B2]">
                    ({account.user_name})
                  </span>
                )}
                {account.token_invalid && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FDECEF] px-2 py-0.5 text-[10.5px] font-semibold text-[#C43E57]">
                    <AlertTriangle className="h-2.5 w-2.5" />
                    登录过期
                  </span>
                )}
              </div>

              <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-[#6B819E]">
                {account.mobile_masked && <span>{account.mobile_masked}</span>}
                <span>ID {account.user_id}</span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            {canReorder && !editingRemark && (
              <span
                className="flex items-center justify-center rounded-lg p-1 text-[#9CB2CE] transition group-hover:text-[#1F74DC]"
                title="长按卡片拖动排序"
              >
                <GripVertical className="h-3.5 w-3.5" />
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setRemarkDraft(account.remark || "");
                setEditingRemark((v) => !v);
              }}
              className="rounded-lg p-1.5 text-[#7D94B2] transition hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
              title="修改备注"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            {confirmDelete ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  onDelete();
                }}
                onMouseLeave={() => setConfirmDelete(false)}
                className="rounded-lg bg-rose-500 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-rose-600"
              >
                确认删除
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="rounded-lg p-1.5 text-[#7D94B2] transition hover:bg-rose-50 hover:text-rose-500"
                title="移除此库街区账号"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 备注原地编辑 */}
        {editingRemark && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#C5DFF9] bg-[#F2F8FF] p-2.5">
            <input
              autoFocus
              value={remarkDraft}
              onChange={(e) => setRemarkDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  onUpdate({ remark: remarkDraft });
                  setEditingRemark(false);
                }
                if (e.key === "Escape") setEditingRemark(false);
              }}
              placeholder="输入备注（如：鸣潮主号 / 战双专号）"
              className="min-w-0 flex-1 rounded-lg border border-[#C5DFF9] bg-white px-2.5 py-1 text-[12px] text-[#0F1F38] outline-none focus:border-[#1F74DC] select-text"
            />
            <button
              type="button"
              onClick={() => {
                onUpdate({ remark: remarkDraft });
                setEditingRemark(false);
              }}
              className="kh-azure-btn rounded-lg px-2.5 py-1 text-[11.5px] font-semibold"
            >
              保存
            </button>
          </div>
        )}

        {/* 本账号今日签到进度条（直接内嵌在卡片中） */}
        <div className="mt-3.5 rounded-xl border border-[#E2EEF9] bg-[#F4F9FF]/90 px-3 py-2">
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="font-semibold text-[#3C5370]">
              今日签到进度
            </span>
            {progress.total === 0 ? (
              <span className="text-[#8DA2BD]">未勾选签到项</span>
            ) : progress.allDone ? (
              <span className="inline-flex items-center gap-1 font-mono font-bold text-[#15803D]">
                <Check className="h-3 w-3 stroke-[3]" />
                {progress.done}/{progress.total} 全部完成
              </span>
            ) : (
              <span className="font-mono font-bold text-[#1F74DC]">
                {progress.done}/{progress.total} 已完成
              </span>
            )}
          </div>
          <div className="mt-1.5 h-[5px] w-full overflow-hidden rounded-full bg-[#E1EEFB]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                progress.allDone ? "bg-[#19B27B]" : "kh-glow-bar"
              }`}
              style={{ width: `${progress.pct}%` }}
            />
          </div>
        </div>

        {/* 按游戏独立选择签到开关 + 每角色按需「查看数据」按钮 */}
        <div className="mt-3 space-y-2.5 rounded-2xl border border-[#E2EEF9] bg-[#F8FBFF]/85 p-3">
          {/* 1. 鸣潮 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#1F74DC]" />
                <span className="text-[12.5px] font-bold text-[#0F1F38]">
                  鸣潮签到
                </span>
                {wuwaRoles.length === 0 && (
                  <span className="text-[11px] text-[#8DA2BD]">未绑定角色</span>
                )}
              </div>
              <TogglePill
                checked={account.signin_wuwa && wuwaRoles.length > 0}
                disabled={wuwaRoles.length === 0}
                onChange={(next) => onUpdate({ signin_wuwa: next })}
              />
            </div>

            {wuwaRoles.length > 0 && (
              <div className="space-y-1.5 pl-3.5">
                {wuwaRoles.map((r) => (
                  <div
                    key={`wuwa-${r.role_id}`}
                    className="flex items-center justify-between gap-2 text-[11.5px]"
                  >
                    <button
                      type="button"
                      disabled={!account.signin_wuwa}
                      onClick={() =>
                        onUpdate({
                          toggle_role_game_id: r.game_id,
                          toggle_role_id: r.role_id,
                          toggle_role_enabled: !r.enabled_signin,
                        })
                      }
                      className={`flex min-w-0 items-center gap-1.5 text-left transition ${
                        account.signin_wuwa && r.enabled_signin
                          ? "text-[#2E486B]"
                          : "text-[#94A8C2] line-through"
                      }`}
                      title="点击可单独开关该角色签到"
                    >
                      <span className="truncate font-medium">
                        {r.role_name || `UID ${r.role_id}`}
                      </span>
                      {r.role_level !== null && (
                        <span className="shrink-0 font-mono text-[10.5px] text-[#6B819E]">
                          Lv.{r.role_level}
                        </span>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {roleStatusBadge(r, today, account.signin_wuwa)}
                      {!account.token_invalid && (
                        <button
                          type="button"
                          onClick={() => onInspectRole(r)}
                          className="inline-flex items-center gap-0.5 rounded-md border border-[#C6E1FA] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-[#1B68C9] transition hover:border-[#1F74DC] hover:bg-[#EAF4FF]"
                          title="按需请求查看该角色的波片、深塔/海墟与版本星声资源"
                        >
                          <BarChart3 className="h-3 w-3" />
                          数据
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="h-[1px] bg-[#E8F1FA]" />

          {/* 2. 战双帕弥什 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#38B2AC]" />
                <span className="text-[12.5px] font-bold text-[#0F1F38]">
                  战双签到
                </span>
                {pgrRoles.length === 0 && (
                  <span className="text-[11px] text-[#8DA2BD]">未绑定角色</span>
                )}
              </div>
              <TogglePill
                checked={account.signin_pgr && pgrRoles.length > 0}
                disabled={pgrRoles.length === 0}
                onChange={(next) => onUpdate({ signin_pgr: next })}
              />
            </div>

            {pgrRoles.length > 0 && (
              <div className="space-y-1.5 pl-3.5">
                {pgrRoles.map((r) => (
                  <div
                    key={`pgr-${r.role_id}`}
                    className="flex items-center justify-between gap-2 text-[11.5px]"
                  >
                    <button
                      type="button"
                      disabled={!account.signin_pgr}
                      onClick={() =>
                        onUpdate({
                          toggle_role_game_id: r.game_id,
                          toggle_role_id: r.role_id,
                          toggle_role_enabled: !r.enabled_signin,
                        })
                      }
                      className={`flex min-w-0 items-center gap-1.5 text-left transition ${
                        account.signin_pgr && r.enabled_signin
                          ? "text-[#2E486B]"
                          : "text-[#94A8C2] line-through"
                      }`}
                      title="点击可单独开关该角色签到"
                    >
                      <span className="truncate font-medium">
                        {r.role_name || `UID ${r.role_id}`}
                      </span>
                      {r.role_level !== null && (
                        <span className="shrink-0 font-mono text-[10.5px] text-[#6B819E]">
                          Lv.{r.role_level}
                        </span>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {roleStatusBadge(r, today, account.signin_pgr)}
                      {!account.token_invalid && (
                        <button
                          type="button"
                          onClick={() => onInspectRole(r)}
                          className="inline-flex items-center gap-0.5 rounded-md border border-[#C6E1FA] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-[#1B68C9] transition hover:border-[#1F74DC] hover:bg-[#EAF4FF]"
                          title="按需请求查看该指挥官的血清、囚笼/战区/历战映射进度"
                        >
                          <BarChart3 className="h-3 w-3" />
                          数据
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="h-[1px] bg-[#E8F1FA]" />

          {/* 3. 库街区社区签到 */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#D69E2E]" />
              <span className="text-[12.5px] font-semibold text-[#2E486B]">
                库街区社区签到
              </span>
              {account.signin_bbs && bbsDoneToday && (
                <span className="inline-flex items-center gap-0.5 rounded-md bg-[#E6F7F0] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#15803D]">
                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                  已签
                </span>
              )}
            </div>
            <TogglePill
              checked={account.signin_bbs}
              onChange={(next) => onUpdate({ signin_bbs: next })}
            />
          </div>
        </div>
      </div>

      {/* 底部：自动签到开关 + 单账号操作 */}
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E6EFF8] pt-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[#526784]">
          <TogglePill
            checked={account.auto_signin}
            onChange={(next) => onUpdate({ auto_signin: next })}
          />
          <span>自动签到</span>
        </label>

        <div className="flex items-center gap-1.5">
          {account.token_invalid ? (
            <button
              type="button"
              onClick={onRelogin}
              className="kh-azure-btn inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-semibold"
            >
              <RotateCcw className="h-3 w-3" />
              重新登录
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onRefreshRoles}
                className="inline-flex items-center gap-1 rounded-xl border border-[#CBE0F7] bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-[#526784] transition hover:border-[#1F74DC] hover:text-[#1F74DC] disabled:opacity-45"
                title="重新拉取该手机号绑定的鸣潮/战双角色"
              >
                <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
                角色
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onCheckin}
                className="kh-azure-btn inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-semibold disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <CalendarCheck2 className="h-3.5 w-3.5" />
                )}
                立即签到
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
