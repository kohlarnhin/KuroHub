import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CalendarCheck2, GripVertical, Loader2, Plus, RotateCcw } from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import { useLongPressCardSort } from "../../hooks/useLongPressCardSort";
import {
  BigNumber,
  EmptyState,
  HeroWidget,
  IOS,
  PageHeader,
  PillButton,
  Progress,
  TintWidget,
  Toggle,
  Widget,
  WidgetHeader,
} from "../../components/ui/ios";
import type {
  BannerNotice,
  KuroBbsAccountPatch,
  KuroBbsAccountView,
  KuroBbsCheckinReport,
  KuroBbsResourceBriefing,
  KuroBbsRole,
  KuroBbsRoleDetailReport,
  KuroBbsStateView,
} from "../../types";
import KuroBbsAccountCard from "./KuroBbsAccountCard";
import KuroBbsLoginModal from "./KuroBbsLoginModal";
import KuroBbsRoleDetailModal from "./KuroBbsRoleDetailModal";

function accLabel(acc: KuroBbsAccountView) {
  return acc.remark.trim() || acc.user_name.trim() || acc.mobile_masked || `ID ${acc.user_id}`;
}

function isDone(status: string) {
  return status === "ok" || status === "already";
}

/** 全部账号今日签到汇总（与卡片内进度同一口径） */
function computeToday(accounts: KuroBbsAccountView[], today: string) {
  let total = 0;
  let done = 0;
  let failed = 0;
  for (const a of accounts) {
    if (a.signin_bbs) {
      total += 1;
      if (a.last_bbs_signin_date === today) done += 1;
    }
    for (const r of a.roles) {
      const gameOn = (r.game_id === 3 && a.signin_wuwa) || (r.game_id === 2 && a.signin_pgr);
      if (!gameOn || !r.enabled_signin) continue;
      total += 1;
      if (r.last_signin_date === today && isDone(r.last_signin_status)) done += 1;
      else if (r.last_signin_status === "error") failed += 1;
    }
  }
  return { total, done, failed, pending: Math.max(0, total - done - failed) };
}

const LOG_COLOR: Record<string, string> = {
  ok: IOS.green,
  already: IOS.blue,
  error: IOS.red,
};

export default function KuroBbsPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const [state, setState] = useState<KuroBbsStateView | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAll, setBusyAll] = useState(false);
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const [loginOpen, setLoginOpen] = useState(false);
  const [reloginAcc, setReloginAcc] = useState<KuroBbsAccountView | null>(null);

  // 按需角色数据弹窗状态（严格只在用户主动点击「数据」按钮时请求，进入库街区绝不自动刷新）
  const [inspectTarget, setInspectTarget] = useState<{
    accountId: string;
    accountLabel: string;
    role: KuroBbsRole;
  } | null>(null);
  const [roleReportCache, setRoleReportCache] = useState<
    Record<string, KuroBbsRoleDetailReport>
  >({});
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // 仅读取本地持久化状态，不向库街区发任何网络请求
  const loadLocalState = useCallback(async () => {
    setLoading(true);
    try {
      const view = await invoke<KuroBbsStateView>("kurobbs_get_state");
      setState(view);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLocalState();
    let active = true;
    const unlistenPromise = listen<KuroBbsStateView>("kurobbs-updated", (ev) => {
      if (active) setState(ev.payload);
    });
    return () => {
      active = false;
      unlistenPromise.then((fn) => fn());
    };
  }, [loadLocalState]);

  const accounts = state?.accounts ?? [];
  const today = state?.today ?? "";
  const canReorder = accounts.length > 1;
  const getAccId = useCallback((acc: KuroBbsAccountView) => acc.id, []);

  const handleCommitOrder = useCallback(async (orderedIds: string[]) => {
    try {
      const next = await invoke<KuroBbsStateView>("kurobbs_reorder_accounts", {
        orderedIds,
      });
      setState(next);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  }, []);

  const {
    sortedItems: sortedAccounts,
    holdingKey,
    draggingKey,
    draggingItem,
    floatingBox,
    floatingRef,
    registerItemRef,
    getCardPointerDown,
  } = useLongPressCardSort({
    items: accounts,
    getKey: getAccId,
    enabled: canReorder,
    scrollContainerRef: scrollRef,
    onCommitOrder: handleCommitOrder,
  });

  const handleToggleGlobalAuto = async () => {
    if (!state) return;
    const nextEnabled = !state.auto_signin_enabled;
    try {
      const next = await invoke<KuroBbsStateView>("kurobbs_set_auto_signin", {
        enabled: nextEnabled,
      });
      setState(next);
      setNotice({
        type: "ok",
        text: nextEnabled
          ? "已开启每日自动签到：软件启动或跨日后将自动为启用账号签到。"
          : "已关闭每日自动签到，可随时手动点击签到。",
      });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleCheckinAll = async () => {
    setBusyAll(true);
    setNotice({
      type: "info",
      text: "正在按各账号已勾选的游戏配置执行库街区签到...",
    });
    try {
      const report = await invoke<KuroBbsCheckinReport>("kurobbs_run_checkin", {
        accountId: null,
      });
      setState(report.state);
      setNotice({
        type:
          report.failed_count > 0 && report.success_count === 0
            ? "error"
            : "ok",
        text: report.summary,
      });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setBusyAll(false);
    }
  };

  const handleCheckinOne = async (accountId: string) => {
    setBusyAccountId(accountId);
    try {
      const report = await invoke<KuroBbsCheckinReport>("kurobbs_run_checkin", {
        accountId,
      });
      setState(report.state);
      setNotice({
        type:
          report.failed_count > 0 && report.success_count === 0
            ? "error"
            : "ok",
        text: report.summary,
      });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleRefreshOne = async (accountId: string) => {
    setBusyAccountId(accountId);
    try {
      const next = await invoke<KuroBbsStateView>("kurobbs_refresh_roles", {
        accountId,
      });
      setState(next);
      setNotice({ type: "ok", text: "已刷新绑定角色与今日状态。" });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
      loadLocalState();
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleUpdateAccount = async (
    accountId: string,
    patch: KuroBbsAccountPatch
  ) => {
    try {
      const next = await invoke<KuroBbsStateView>("kurobbs_update_account", {
        accountId,
        patch,
      });
      setState(next);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    try {
      const next = await invoke<KuroBbsStateView>("kurobbs_delete_account", {
        accountId,
      });
      setState(next);
      setNotice({ type: "ok", text: "已移除该库街区账号（本地游戏账号不受影响）。" });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const fetchRoleDetail = useCallback(
    async (accountId: string, role: KuroBbsRole) => {
      const cacheKey = `${accountId}_${role.game_id}_${role.role_id}`;
      setInspectLoading(true);
      setInspectError(null);
      try {
        const rep = await invoke<KuroBbsRoleDetailReport>(
          "kurobbs_fetch_role_detail",
          {
            accountId,
            gameId: role.game_id,
            roleId: role.role_id,
          }
        );
        setRoleReportCache((prev) => ({ ...prev, [cacheKey]: rep }));
      } catch (err) {
        setInspectError(String(err));
        loadLocalState();
      } finally {
        setInspectLoading(false);
      }
    },
    [loadLocalState]
  );

  const handleOpenRoleDetail = (acc: KuroBbsAccountView, role: KuroBbsRole) => {
    const label =
      acc.remark.trim() ||
      acc.user_name.trim() ||
      acc.mobile_masked ||
      `ID ${acc.user_id}`;
    const cacheKey = `${acc.id}_${role.game_id}_${role.role_id}`;
    setInspectTarget({ accountId: acc.id, accountLabel: label, role });
    setInspectError(null);
    // 若本次会话尚未查过该角色，则发起按需请求；若已查过则先展示缓存，可点弹窗内「手动刷新」再拉取
    if (!roleReportCache[cacheKey]) {
      void fetchRoleDetail(acc.id, role);
    }
  };

  const currentCacheKey = inspectTarget
    ? `${inspectTarget.accountId}_${inspectTarget.role.game_id}_${inspectTarget.role.role_id}`
    : "";
  const activeRoleReport = currentCacheKey
    ? roleReportCache[currentCacheKey] ?? null
    : null;

  const handleUpdateBriefing = (briefing: KuroBbsResourceBriefing) => {
    if (!currentCacheKey) return;
    setRoleReportCache((prev) => {
      const cur = prev[currentCacheKey];
      if (!cur) return prev;
      return {
        ...prev,
        [currentCacheKey]: {
          ...cur,
          resource_briefing: briefing,
        },
      };
    });
  };

  const renderCard = (
    acc: KuroBbsAccountView,
    opts?: { isHolding?: boolean; isFloatingOverlay?: boolean }
  ) => (
    <KuroBbsAccountCard
      account={acc}
      today={today}
      canReorder={canReorder}
      isHolding={opts?.isHolding}
      isFloatingOverlay={opts?.isFloatingOverlay}
      busy={busyAll || busyAccountId === acc.id}
      onUpdate={(patch) => handleUpdateAccount(acc.id, patch)}
      onCheckin={() => handleCheckinOne(acc.id)}
      onRefreshRoles={() => handleRefreshOne(acc.id)}
      onInspectRole={(role) => handleOpenRoleDetail(acc, role)}
      onRelogin={() => {
        setReloginAcc(acc);
        setLoginOpen(true);
      }}
      onDelete={() => handleDeleteAccount(acc.id)}
    />
  );

  const todayStats = useMemo(() => computeToday(accounts, today), [accounts, today]);
  const expired = accounts.filter((a) => a.token_invalid);
  const logs = (state?.recent_logs ?? []).slice(0, 8);

  const openAdd = () => {
    setReloginAcc(null);
    setLoginOpen(true);
  };

  return (
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col pt-1"
    >
      <PageHeader
        className="shrink-0"
        sub={
          accounts.length > 0
            ? `${accounts.length} 个账号 · 今日 ${todayStats.done}/${todayStats.total} 已签`
            : "独立登录，不绑定本机账号"
        }
        title="库街区"
        actions={
          <>
            <PillButton
              variant="tinted"
              onClick={handleCheckinAll}
              disabled={busyAll || accounts.length === 0}
              icon={
                busyAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CalendarCheck2 className="h-3.5 w-3.5" />
                )
              }
            >
              全部签到
            </PillButton>
            <PillButton onClick={openAdd} icon={<Plus className="h-4 w-4" />}>
              添加账号
            </PillButton>
          </>
        }
      />

      {notice && (
        <div className="mb-3 shrink-0">
          <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-4">
        {/* 左列：汇总小组件 */}
        <aside className="kh-card-scroll -ml-3 w-[308px] shrink-0 space-y-4 overflow-y-auto pb-4 pl-3 pr-0.5">
          <HeroWidget tone="green" className="p-5">
            <div className="text-[13px] font-semibold text-white/85">今日签到</div>
            <div className="mt-2 flex items-end justify-between gap-3">
              <BigNumber value={todayStats.done} unit={`/ ${todayStats.total}`} size={48} />
              <div className="pb-1 text-[12.5px] text-white/80">
                {todayStats.total === 0
                  ? "未勾选签到项"
                  : todayStats.done >= todayStats.total
                    ? "全部完成"
                    : `还差 ${todayStats.total - todayStats.done} 项`}
              </div>
            </div>
            <Progress
              className="mt-3"
              value={todayStats.total > 0 ? todayStats.done / todayStats.total : 0}
              color="#fff"
              track="rgba(255,255,255,.25)"
            />
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-[18px] bg-white/15 px-3.5 py-2.5">
                <div className="text-[12px] text-white/75">待签</div>
                <div className="kh-num mt-0.5 text-[20px] font-bold">{todayStats.pending}</div>
              </div>
              <div className="rounded-[18px] bg-white/15 px-3.5 py-2.5">
                <div className="text-[12px] text-white/75">失败</div>
                <div className="kh-num mt-0.5 text-[20px] font-bold">{todayStats.failed}</div>
              </div>
            </div>
          </HeroWidget>

          <Widget className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-black">每日自动签到</div>
                <div className="mt-0.5 truncate text-[12.5px] text-[#8E8E93]">
                  {state?.last_auto_run_date ? `上次运行 ${state.last_auto_run_date}` : "启动或跨日时自动签到"}
                </div>
              </div>
              <Toggle
                label="每日自动签到"
                checked={Boolean(state?.auto_signin_enabled)}
                disabled={!state}
                onChange={() => handleToggleGlobalAuto()}
              />
            </div>
          </Widget>

          {expired.length > 0 && (
            <TintWidget tone="red" className="p-5">
              <WidgetHeader label="登录过期" tone="red" right={`${expired.length} 个`} />
              <div className="mt-2.5 space-y-2">
                {expired.map((a) => (
                  <div key={a.id} className="flex items-center gap-2.5 rounded-[18px] bg-white/70 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-black">{accLabel(a)}</div>
                      <div className="truncate text-[11.5px] text-[#8E8E93]">重新登录后恢复签到</div>
                    </div>
                    <PillButton
                      size="sm"
                      icon={<RotateCcw className="h-3 w-3" />}
                      onClick={() => {
                        setReloginAcc(a);
                        setLoginOpen(true);
                      }}
                    >
                      重登
                    </PillButton>
                  </div>
                ))}
              </div>
            </TintWidget>
          )}

          <Widget className="p-5">
            <WidgetHeader label="最近签到" />
            {logs.length === 0 ? (
              <div className="mt-2 text-[13px] text-[#8E8E93]">暂无记录</div>
            ) : (
              <div className="mt-1.5">
                {logs.map((l, i) => (
                  <div
                    key={`${l.time}-${i}`}
                    className="flex items-start gap-2.5 border-b border-[#F0F0F3] py-2 last:border-0"
                    title={l.message}
                  >
                    <span
                      className="mt-[6px] h-2 w-2 shrink-0 rounded-full"
                      style={{ background: LOG_COLOR[l.status] ?? IOS.gray }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold text-black">
                          {l.account_label} · {l.target}
                        </span>
                        <span className="kh-num shrink-0 text-[11.5px] text-[#8E8E93]">
                          {l.time.length >= 16 ? l.time.slice(5, 16) : l.time}
                        </span>
                      </div>
                      <div className="truncate text-[12px] text-[#8E8E93]">{l.message}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Widget>
        </aside>

        {/* 右侧：账号卡片 */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="mb-3 flex shrink-0 items-center justify-between gap-3 text-[12.5px] text-[#8E8E93]">
            <span>角色数据仅在点「数据」时拉取</span>
            {canReorder && (
              <span className="inline-flex items-center gap-1">
                <GripVertical className="h-3.5 w-3.5" />
                长按卡片拖动排序
              </span>
            )}
          </div>

          <div
            ref={scrollRef}
            className="kh-card-scroll -mx-3 min-h-0 flex-1 overflow-y-auto px-3 pb-4"
          >
            {loading && !state ? (
              <Widget className="flex flex-col items-center justify-center py-20 text-[#8E8E93]">
                <Loader2 className="h-6 w-6 animate-spin text-[#007AFF]" />
                <div className="mt-2.5 text-[13px]">正在读取本地账号…</div>
              </Widget>
            ) : sortedAccounts.length === 0 ? (
              <Widget className="flex min-h-[360px] items-center justify-center">
                <EmptyState
                  title="还没有库街区账号"
                  hint="用库洛通行证手机号验证码登录，可添加多个账号，分别选择签哪个游戏"
                  action={
                    <PillButton onClick={openAdd} icon={<Plus className="h-4 w-4" />}>
                      添加账号
                    </PillButton>
                  }
                />
              </Widget>
            ) : (
              <div className="grid grid-cols-2 gap-4 pb-2">
                {sortedAccounts.map((acc) => {
                  const isDraggingSlot = draggingKey === acc.id;
                  const isHolding = holdingKey === acc.id && !isDraggingSlot;
                  return (
                    <div
                      key={acc.id}
                      ref={registerItemRef(acc.id)}
                      onPointerDown={getCardPointerDown(acc.id, false)}
                      className={`relative rounded-[26px] transition-transform duration-150 ${
                        isHolding ? "scale-[0.985]" : ""
                      }`}
                    >
                      {isDraggingSlot ? (
                        <div className="relative h-full rounded-[26px] border-2 border-dashed border-[#007AFF]/35 bg-[#E9F2FF]">
                          <div className="pointer-events-none opacity-0">
                            {renderCard(acc)}
                          </div>
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[13px] font-semibold text-[#007AFF]">
                            松手放在这里
                          </div>
                        </div>
                      ) : (
                        renderCard(acc, { isHolding })
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 长按拖动浮层卡片 */}
      {draggingItem && floatingBox && (
        <div
          ref={floatingRef}
          style={{
            position: "fixed",
            left: 0,
            top: 0,
            width: floatingBox.width,
            transform: `translate3d(${floatingBox.x}px, ${floatingBox.y}px, 0) scale(1.02)`,
            willChange: "transform",
          }}
          className="pointer-events-none z-50 rounded-[26px] shadow-[0_20px_48px_rgba(0,0,0,0.16)]"
        >
          {renderCard(draggingItem, { isFloatingOverlay: true })}
        </div>
      )}

      {/* 手机验证码登录弹窗 */}
      <KuroBbsLoginModal
        open={loginOpen}
        reloginAccount={reloginAcc}
        onClose={() => {
          setLoginOpen(false);
          setReloginAcc(null);
        }}
        onSuccess={(nextState, msg) => {
          setState(nextState);
          setNotice({ type: "ok", text: msg });
        }}
      />

      {/* 按需查看单角色数据弹窗 */}
      <KuroBbsRoleDetailModal
        open={inspectTarget !== null}
        accountId={inspectTarget?.accountId ?? null}
        accountLabel={inspectTarget?.accountLabel ?? ""}
        role={inspectTarget?.role ?? null}
        report={activeRoleReport}
        loading={inspectLoading}
        error={inspectError}
        onRefresh={() => {
          if (inspectTarget) {
            void fetchRoleDetail(inspectTarget.accountId, inspectTarget.role);
          }
        }}
        onUpdateBriefing={handleUpdateBriefing}
        onClose={() => {
          setInspectTarget(null);
          setInspectError(null);
        }}
      />
    </div>
  );
}
