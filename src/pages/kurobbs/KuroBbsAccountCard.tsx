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
import {
  Badge,
  IOS,
  PillButton,
  Progress,
  RoleAvatar,
  Tile,
} from "../../components/ui/ios";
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

/** 卡内小号 iOS 开关 */
function MiniSwitch({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-[24px] w-[40px] shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        checked ? "bg-[#34C759]" : "bg-[#E4E4E9]"
      }`}
    >
      <span
        className={`absolute top-[2px] h-[20px] w-[20px] rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.15)] transition-[left] ${
          checked ? "left-[18px]" : "left-[2px]"
        }`}
      />
    </button>
  );
}

function roleStatusBadge(role: KuroBbsRole, today: string, gameOn: boolean) {
  if (!gameOn || !role.enabled_signin) {
    return <Badge tone="gray">不签</Badge>;
  }
  if (
    role.last_signin_date === today &&
    (role.last_signin_status === "ok" || role.last_signin_status === "already")
  ) {
    return (
      <Badge tone="green">
        <Check className="mr-0.5 h-2.5 w-2.5 stroke-[3]" />
        已签
      </Badge>
    );
  }
  if (role.last_signin_status === "error") {
    return (
      <span title={role.last_signin_msg}>
        <Badge tone="red">失败</Badge>
      </span>
    );
  }
  return <Badge tone="blue">待签</Badge>;
}

function GameSection({
  name,
  dot,
  roles,
  gameOn,
  today,
  tokenInvalid,
  onToggleGame,
  onToggleRole,
  onInspectRole,
}: {
  name: string;
  dot: string;
  roles: KuroBbsRole[];
  gameOn: boolean;
  today: string;
  tokenInvalid: boolean;
  onToggleGame: (next: boolean) => void;
  onToggleRole: (r: KuroBbsRole) => void;
  onInspectRole: (r: KuroBbsRole) => void;
}) {
  return (
    <Tile className="p-3">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: dot }} />
          <span className="text-[14px] font-semibold text-black">{name}</span>
          {roles.length === 0 && <span className="text-[12px] text-[#8E8E93]">未绑定角色</span>}
        </div>
        <MiniSwitch
          label={`${name}签到`}
          checked={gameOn && roles.length > 0}
          disabled={roles.length === 0}
          onChange={onToggleGame}
        />
      </div>

      {roles.length > 0 && (
        <div className="mt-2 space-y-1.5">
          {roles.map((r) => {
            const on = gameOn && r.enabled_signin;
            return (
              <div
                key={`${r.game_id}-${r.role_id}`}
                className="flex items-center gap-2.5 rounded-[14px] bg-white px-2.5 py-2"
              >
                <RoleAvatar id={r.role_id} name={r.role_name || "?"} size={32} />
                <button
                  type="button"
                  disabled={!gameOn}
                  onClick={() => onToggleRole(r)}
                  className="min-w-0 flex-1 text-left disabled:cursor-not-allowed"
                  title="点击单独开关该角色签到"
                >
                  <div
                    className={`truncate text-[13px] font-semibold ${
                      on ? "text-black" : "text-[#AEAEB2] line-through"
                    }`}
                  >
                    {r.role_name || `UID ${r.role_id}`}
                  </div>
                  <div className="kh-num truncate text-[11.5px] text-[#8E8E93]">
                    {r.role_level !== null ? `Lv.${r.role_level} · ` : ""}
                    {r.server_name || "官服"}
                  </div>
                </button>
                <div className="flex shrink-0 items-center gap-1.5">
                  {roleStatusBadge(r, today, gameOn)}
                  {!tokenInvalid && (
                    <PillButton
                      size="sm"
                      variant="tinted"
                      className="px-2.5 py-1"
                      icon={<BarChart3 className="h-3 w-3" />}
                      onClick={() => onInspectRole(r)}
                      title="按需查询该角色数据"
                    >
                      数据
                    </PillButton>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Tile>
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
  const [headBroken, setHeadBroken] = useState(false);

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

  const bbsDoneToday = account.last_bbs_signin_date === today;

  // 本账号今日签到进度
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
    return { total, done, allDone: total > 0 && done >= total };
  }, [account, today, bbsDoneToday]);

  const toggleRole = (r: KuroBbsRole) =>
    onUpdate({
      toggle_role_game_id: r.game_id,
      toggle_role_id: r.role_id,
      toggle_role_enabled: !r.enabled_signin,
    });

  const saveRemark = () => {
    onUpdate({ remark: remarkDraft });
    setEditingRemark(false);
  };

  return (
    <div
      className={`kh-widget flex h-full flex-col rounded-[26px] bg-white p-5 ${
        canReorder && !editingRemark && !isFloatingOverlay ? "cursor-grab active:cursor-grabbing" : ""
      } ${isHolding ? "ring-2 ring-[#007AFF]/40" : ""}`}
    >
      {/* 头部 */}
      <div className="flex items-start gap-3.5">
        {account.head_url && !headBroken ? (
          <img
            src={account.head_url}
            alt={title}
            draggable={false}
            onError={() => setHeadBroken(true)}
            className="h-[52px] w-[52px] shrink-0 rounded-full bg-[#E9EEF5] object-cover"
          />
        ) : (
          <RoleAvatar name={title} size={52} />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[17px] font-bold text-black">{title}</span>
            {account.token_invalid && (
              <Badge tone="red" solid className="shrink-0">
                <AlertTriangle className="mr-0.5 h-2.5 w-2.5" />
                登录过期
              </Badge>
            )}
          </div>
          {showOrigName && (
            <div className="mt-0.5 truncate text-[12px] text-[#8E8E93]">{account.user_name}</div>
          )}
          <div className="kh-num mt-0.5 truncate text-[12.5px] text-[#8E8E93]">
            {account.mobile_masked ? `${account.mobile_masked} · ` : ""}ID {account.user_id}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canReorder && !editingRemark && (
            <span className="flex h-8 w-6 items-center justify-center text-[#C7C7CC]" title="长按卡片拖动排序">
              <GripVertical className="h-4 w-4" />
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setRemarkDraft(account.remark || "");
              setEditingRemark((v) => !v);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F2F7] text-[#8E8E93] transition-colors hover:bg-[#E8E8ED] hover:text-black"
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
              className="h-8 rounded-full bg-[#FF3B30] px-3 text-[12px] font-semibold text-white transition-colors hover:bg-[#E0342A]"
            >
              确认删除
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F2F7] text-[#8E8E93] transition-colors hover:bg-[#FFF0EE] hover:text-[#FF3B30]"
              title="移除此库街区账号"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 备注编辑 */}
      {editingRemark && (
        <Tile className="mt-3.5 flex items-center gap-2 p-2.5">
          <input
            autoFocus
            value={remarkDraft}
            onChange={(e) => setRemarkDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveRemark();
              if (e.key === "Escape") setEditingRemark(false);
            }}
            placeholder="备注（如：鸣潮主号 / 战双专号）"
            className="min-w-0 flex-1 rounded-full bg-white px-4 py-2 text-[13px] text-black outline-none placeholder:text-[#AEAEB2] focus:ring-2 focus:ring-[#007AFF]/30 select-text"
          />
          <PillButton size="sm" variant="plain" onClick={() => setEditingRemark(false)}>
            取消
          </PillButton>
          <PillButton size="sm" onClick={saveRemark}>
            保存
          </PillButton>
        </Tile>
      )}

      {/* 今日进度 */}
      <Tile className="mt-3.5 px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] text-[#8E8E93]">今日签到</span>
          {progress.total === 0 ? (
            <span className="text-[12px] text-[#8E8E93]">未勾选签到项</span>
          ) : (
            <span
              className="kh-num text-[15px] font-bold"
              style={{ color: progress.allDone ? "#1F9D45" : IOS.blue }}
            >
              {progress.done}/{progress.total}
              <span className="ml-1 text-[12px] font-semibold">
                {progress.allDone ? "全部完成" : "已签"}
              </span>
            </span>
          )}
        </div>
        <Progress
          className="mt-2"
          value={progress.total > 0 ? progress.done / progress.total : 0}
          color={progress.allDone ? IOS.green : IOS.blue}
        />
      </Tile>

      {/* 分游戏签到与角色 */}
      <div className="mt-2.5 space-y-2.5">
        <GameSection
          name="鸣潮"
          dot={IOS.blue}
          roles={wuwaRoles}
          gameOn={account.signin_wuwa}
          today={today}
          tokenInvalid={account.token_invalid}
          onToggleGame={(next) => onUpdate({ signin_wuwa: next })}
          onToggleRole={toggleRole}
          onInspectRole={onInspectRole}
        />
        <GameSection
          name="战双"
          dot="#30B0C7"
          roles={pgrRoles}
          gameOn={account.signin_pgr}
          today={today}
          tokenInvalid={account.token_invalid}
          onToggleGame={(next) => onUpdate({ signin_pgr: next })}
          onToggleRole={toggleRole}
          onInspectRole={onInspectRole}
        />
        <Tile className="flex items-center justify-between gap-2 px-3.5 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#FF9500]" />
            <span className="text-[14px] font-semibold text-black">社区签到</span>
            {account.signin_bbs && bbsDoneToday && (
              <Badge tone="green">
                <Check className="mr-0.5 h-2.5 w-2.5 stroke-[3]" />
                已签
              </Badge>
            )}
          </div>
          <MiniSwitch
            label="库街区社区签到"
            checked={account.signin_bbs}
            onChange={(next) => onUpdate({ signin_bbs: next })}
          />
        </Tile>
      </div>

      {/* 底部 */}
      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
        <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-[#3A3A3C]">
          <MiniSwitch
            label="自动签到"
            checked={account.auto_signin}
            onChange={(next) => onUpdate({ auto_signin: next })}
          />
          自动签到
        </label>

        <div className="flex items-center gap-2">
          {account.token_invalid ? (
            <PillButton icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={onRelogin}>
              重新登录
            </PillButton>
          ) : (
            <>
              <PillButton
                variant="tinted"
                disabled={busy}
                icon={<RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />}
                onClick={onRefreshRoles}
                title="重新拉取绑定的鸣潮/战双角色"
              >
                刷新角色
              </PillButton>
              <PillButton
                disabled={busy}
                icon={
                  busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CalendarCheck2 className="h-3.5 w-3.5" />
                  )
                }
                onClick={onCheckin}
              >
                立即签到
              </PillButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
