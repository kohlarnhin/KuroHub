import React, { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  BarChart3,
  CalendarCheck2,
  GripVertical,
  Loader2,
  Plus,
  Smartphone,
} from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import { useGsapStagger } from "../../hooks/useGsapReveal";
import { useLongPressCardSort } from "../../hooks/useLongPressCardSort";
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

  useGsapStagger(rootRef, [loading]);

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
      setNotice({ type: "ok", text: "已刷新该账号的鸣潮/战双绑定角色与今日状态。" });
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

  return (
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-4 pt-1"
    >
      {/* 1. 页头与全局控制 */}
      <section className="gsap-reveal flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10.5px] font-semibold tracking-[0.24em] text-[#6A88AC]">
            KUROBBS · INDEPENDENT ACCOUNTS
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <h1 className="text-[32px] font-bold leading-none tracking-tight text-[#0E2240]">
              库街区
            </h1>
            <span className="font-light tracking-[0.24em] text-[#6E88A8]">
              CHECK-IN & DATA
            </span>
          </div>
          <p className="mt-1.5 text-[12.5px] text-[#5B7290]">
            独立多账号管理（不与本地鸣潮/战双账号绑定）· 卡片内查看签到进度，点击角色「数据」按需查询波片、周期挑战与版本资源
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleGlobalAuto}
            className={`kh-light-pill inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12.5px] font-semibold transition ${
              state?.auto_signin_enabled
                ? "border-[#A9D1F7] text-[#1761C4]"
                : "text-[#6B819E]"
            }`}
            title="软件启动或跨日时，自动为勾选了自动签到的账号完成当日签到"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                state?.auto_signin_enabled ? "bg-[#16B37D]" : "bg-[#B6C7DC]"
              }`}
            />
            每日自动签到：{state?.auto_signin_enabled ? "已开启" : "已关闭"}
          </button>

          <button
            type="button"
            onClick={handleCheckinAll}
            disabled={busyAll || accounts.length === 0}
            className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-semibold text-[#1B68C9] transition hover:border-[#8DC0F5] hover:bg-white disabled:opacity-45"
          >
            {busyAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CalendarCheck2 className="h-3.5 w-3.5" />
            )}
            一键全部签到
          </button>

          <button
            type="button"
            onClick={() => {
              setReloginAcc(null);
              setLoginOpen(true);
            }}
            className="kh-azure-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-bold"
          >
            <Plus className="h-4 w-4" />
            添加库街区账号
          </button>
        </div>
      </section>

      {/* 次级说明条 */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-[12px] text-[#5B7290]">
        <div className="flex flex-wrap items-center gap-4">
          <span>
            已登录账号{" "}
            <strong className="font-mono font-bold text-[#0E2240]">
              {accounts.length}
            </strong>{" "}
            个
          </span>
          <span className="inline-flex items-center gap-1 text-[#466B98]">
            <BarChart3 className="h-3.5 w-3.5 text-[#1F74DC]" />
            角色资源与周期数据仅在点击「数据」时主动拉取，进入本页绝不自动刷新
          </span>
        </div>

        {canReorder && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF4FF] px-2.5 py-0.5 text-[11px] font-medium text-[#1D64C2]">
            <GripVertical className="h-3 w-3" />
            长按卡片拖动排序
          </span>
        )}
      </div>

      {notice && (
        <div className="shrink-0">
          <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      {/* 2. 全宽多账号卡片网格（内部悬停滚动，无签到记录侧栏） */}
      <div
        ref={scrollRef}
        className="kh-card-scroll -mx-3 min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-1"
      >
        {loading && !state ? (
          <div className="kh-glass-card flex flex-col items-center justify-center rounded-[22px] py-20 text-[#5B7290]">
            <Loader2 className="h-6 w-6 animate-spin text-[#1F74DC]" />
            <div className="mt-2.5 text-[13px]">正在读取本地库街区账号...</div>
          </div>
        ) : sortedAccounts.length === 0 ? (
          <div className="kh-glass-card flex h-full min-h-[360px] flex-col items-center justify-center rounded-[22px] px-8 py-12 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF4FF] text-[#1F74DC]">
              <Smartphone className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-[17px] font-bold text-[#0E2240]">
              还没有添加库街区账号
            </h2>
            <p className="mt-2 max-w-[480px] text-[12.5px] leading-relaxed text-[#5B7290]">
              支持使用多个库洛通行证手机号通过<strong>短信验证码</strong>独立登录，不与本机鸣潮/战双账号耦合。每个账号卡片内可自由选择只签鸣潮、只签战双或全签，也可随时按需查看角色波片/血清、周期挑战与版本星声资源。
            </p>
            <button
              type="button"
              onClick={() => {
                setReloginAcc(null);
                setLoginOpen(true);
              }}
              className="kh-azure-btn mt-5 inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-[13px] font-bold"
            >
              <Plus className="h-4 w-4" />
              手机验证码登录第一个账号
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sortedAccounts.map((acc) => {
              const isDraggingSlot = draggingKey === acc.id;
              const isHolding = holdingKey === acc.id && !isDraggingSlot;
              return (
                <div
                  key={acc.id}
                  ref={registerItemRef(acc.id)}
                  onPointerDown={getCardPointerDown(acc.id, false)}
                  className={`relative rounded-[20px] transition-transform duration-150 ${
                    isHolding ? "scale-[0.985]" : ""
                  }`}
                >
                  {isDraggingSlot ? (
                    <div className="relative h-full rounded-[20px] border-2 border-dashed border-[#4BA4F2]/80 bg-[#EAF4FF]/65">
                      <div className="pointer-events-none opacity-0">
                        {renderCard(acc)}
                      </div>
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[12.5px] font-semibold text-[#1F74DC]">
                        松手放置于此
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

      {/* 长按拖动浮层卡片 */}
      {draggingItem && floatingBox && (
        <div
          ref={floatingRef}
          style={{
            position: "fixed",
            left: 0,
            top: 0,
            width: floatingBox.width,
            transform: `translate3d(${floatingBox.x}px, ${floatingBox.y}px, 0) scale(1.025)`,
            willChange: "transform",
          }}
          className="pointer-events-none z-50 rounded-[20px] shadow-[0_24px_56px_rgba(24,80,150,0.24)] ring-2 ring-[#2993EC]/70"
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

      {/* 按需查看单角色实时数据 / 周期挑战 / 版本资源简报弹窗 */}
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
