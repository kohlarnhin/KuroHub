import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { GripVertical, Loader2, RefreshCw, Search, UserCheck } from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import { useLongPressCardSort } from "../../hooks/useLongPressCardSort";
import type {
  BannerNotice,
  GachaFetchResult,
  MachineAccountInfo,
  MachineAccountsReport,
} from "../../types";
import AccountCard from "./AccountCard";

interface AccountsPageProps {
  onOpenGachaAccount: (accountKey: string | null) => void;
  onAccountsChanged?: () => void;
}

export default function AccountsPage({
  onOpenGachaAccount,
  onAccountsChanged,
}: AccountsPageProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [report, setReport] = useState<MachineAccountsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchingKey, setFetchingKey] = useState<string | null>(null);

  const [scope, setScope] = useState<"active" | "hidden">("active");
  const [regionFilter, setRegionFilter] = useState<"all" | "cn" | "global">(
    "all"
  );
  const [searchTerm, setSearchTerm] = useState("");

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editAlias, setEditAlias] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [copiedUid, setCopiedUid] = useState<string | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const refresh = useCallback(async (showFeedback = false) => {
    setLoading(true);
    try {
      const rep = await invoke<MachineAccountsReport>("get_machine_accounts");
      setReport(rep);
      if (showFeedback) {
        setNotice({
          type: "ok",
          text: `扫描完成：共识别 ${rep.active_count} 个常用账号（已归档抽卡 ${rep.archived_gacha_count} 个）。`,
        });
      }
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh(false);
  }, [refresh]);

  const counts = useMemo(() => {
    const list = report?.accounts ?? [];
    const activeList = list.filter((a) => a.is_active && !a.hidden);
    const hidden = list.filter((a) => a.hidden).length;
    const cn = activeList.filter((a) => a.region === "cn").length;
    const global = activeList.filter((a) => a.region === "global").length;
    const archived = activeList.filter((a) => a.gacha_archived).length;
    return { active: activeList.length, hidden, cn, global, archived };
  }, [report]);

  const displayedAccounts = useMemo(() => {
    const list = report?.accounts ?? [];
    const kw = searchTerm.trim().toLowerCase();
    return list.filter((a) => {
      if (scope === "active") {
        if (a.hidden || !a.is_active) return false;
      } else if (!a.hidden) {
        return false;
      }
      if (regionFilter !== "all" && a.region !== regionFilter) return false;
      if (kw) {
        const hay = `${a.uid} ${a.role_name} ${a.alias} ${a.notes} ${a.server_label}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [report, scope, regionFilter, searchTerm]);

  const canReorder =
    scope === "active" &&
    regionFilter === "all" &&
    !searchTerm.trim() &&
    displayedAccounts.length > 1;

  const getAccountKey = useCallback(
    (acc: MachineAccountInfo) => acc.account_key,
    []
  );

  const handleCommitOrder = useCallback(
    async (orderedKeys: string[]) => {
      try {
        await invoke("reorder_wuwa_accounts", { orderedKeys });
        await refresh(false);
        onAccountsChanged?.();
      } catch (err) {
        setNotice({ type: "error", text: String(err) });
      }
    },
    [refresh, onAccountsChanged]
  );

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
    items: displayedAccounts,
    getKey: getAccountKey,
    enabled: canReorder,
    scrollContainerRef: scrollRef,
    onCommitOrder: handleCommitOrder,
  });

  const handleCopyUid = (uid: string) => {
    navigator.clipboard?.writeText(uid).catch(() => {});
    setCopiedUid(uid);
    window.setTimeout(() => {
      setCopiedUid((cur) => (cur === uid ? null : cur));
    }, 1400);
  };

  const handleUpdateMeta = async (
    accountKey: string,
    patch: {
      alias?: string;
      pinned?: boolean;
      hidden?: boolean;
      notes?: string;
      is_main?: boolean;
    },
    successText?: string
  ) => {
    try {
      await invoke("update_account_profile", {
        accountKey,
        alias: patch.alias ?? null,
        pinned: patch.pinned ?? null,
        hidden: patch.hidden ?? null,
        notes: patch.notes ?? null,
        isMain: patch.is_main ?? null,
      });
      await refresh(false);
      onAccountsChanged?.();
      if (successText) {
        setNotice({ type: "ok", text: successText });
      }
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleStartEdit = (acc: MachineAccountInfo) => {
    setEditingKey(acc.account_key);
    setEditAlias(acc.alias || "");
    setEditNotes(acc.notes || "");
  };

  const handleSaveEdit = async (accountKey: string) => {
    await handleUpdateMeta(
      accountKey,
      {
        alias: editAlias,
        notes: editNotes,
      },
      "账号备注已保存，并与抽卡手账自动同步。"
    );
    setEditingKey(null);
  };

  const handleFetchAndOpenGacha = async (acc: MachineAccountInfo) => {
    if (!acc.scanned_gacha_url) {
      onOpenGachaAccount(null);
      return;
    }
    setFetchingKey(acc.account_key);
    setNotice({
      type: "info",
      text: `正在拉取 UID ${acc.uid}（${acc.server_label}）的抽卡记录...`,
    });
    try {
      const res = await invoke<GachaFetchResult>("fetch_gacha_by_source", {
        source: acc.scanned_gacha_url,
      });
      setNotice({ type: "ok", text: res.message });
      await refresh(false);
      onAccountsChanged?.();
      onOpenGachaAccount(res.account_key);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setFetchingKey(null);
    }
  };

  const renderCard = (
    acc: MachineAccountInfo,
    opts?: { isHolding?: boolean; isFloatingOverlay?: boolean }
  ) => (
    <AccountCard
      acc={acc}
      canReorder={canReorder}
      isHolding={opts?.isHolding}
      isFloatingOverlay={opts?.isFloatingOverlay}
      isEditing={!opts?.isFloatingOverlay && editingKey === acc.account_key}
      editAlias={editAlias}
      editNotes={editNotes}
      isFetching={fetchingKey === acc.account_key}
      copiedUid={copiedUid}
      onChangeEditAlias={setEditAlias}
      onChangeEditNotes={setEditNotes}
      onCopyUid={handleCopyUid}
      onSetMain={() =>
        handleUpdateMeta(
          acc.account_key,
          { is_main: true },
          "已设为主账号：首页欢迎语与默认抽卡手账已同步更新。"
        )
      }
      onToggleEdit={() =>
        editingKey === acc.account_key
          ? setEditingKey(null)
          : handleStartEdit(acc)
      }
      onCancelEdit={() => setEditingKey(null)}
      onSaveEdit={() => handleSaveEdit(acc.account_key)}
      onToggleHidden={() =>
        handleUpdateMeta(acc.account_key, { hidden: !acc.hidden })
      }
      onOpenGacha={onOpenGachaAccount}
      onFetchGacha={() => handleFetchAndOpenGacha(acc)}
    />
  );

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-4 pt-1">
      {/* 页头 */}
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10.5px] font-semibold tracking-[0.24em] text-[#6A88AC]">
            RESONATOR ARCHIVE · ACCOUNTS
          </div>
          <h1 className="mt-1 text-[32px] font-bold leading-tight tracking-tight text-[#0E2240]">
            账号管理
          </h1>
          <p className="mt-1 text-[12.5px] text-[#5B7290]">
            纯本机只读扫描 · 设置主账号、长按卡片拖动排序、备注与抽卡归档联动
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7D94B2]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="搜昵称 / 备注 / UID..."
              className="kh-light-pill w-48 rounded-xl py-2 pl-8 pr-3 text-[12.5px] text-[#0F1F38] placeholder:text-[#8396B0] outline-none transition focus:border-[#1F74DC] select-text"
            />
          </div>

          <div className="kh-light-pill inline-flex items-center rounded-full p-0.5 text-[12px]">
            {(
              [
                { id: "all", label: "全部" },
                { id: "cn", label: "国服" },
                { id: "global", label: "国际服" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => setRegionFilter(opt.id)}
                className={`rounded-full px-3 py-1 transition ${
                  regionFilter === opt.id
                    ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                    : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => refresh(true)}
            disabled={loading}
            className="kh-azure-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-bold disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 text-white" />
            )}
            扫描本机账号
          </button>
        </div>
      </div>

      {/* 统计与拖拽提示条 */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-5 text-[12.5px] text-[#5B7290]">
          <span>
            常用账号{" "}
            <strong className="ml-0.5 font-mono font-bold text-[#0E2240] tabular-nums">
              {counts.active}
            </strong>
          </span>
          <span>
            已归档抽卡{" "}
            <strong className="ml-0.5 font-mono font-bold text-[#1F74DC] tabular-nums">
              {counts.archived}
            </strong>
          </span>
          <span>
            国服 / 国际服{" "}
            <strong className="ml-0.5 font-mono font-bold text-[#0E2240] tabular-nums">
              {counts.cn} · {counts.global}
            </strong>
          </span>
          {counts.active > 1 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF4FF] px-2.5 py-0.5 text-[11.5px] font-medium text-[#1D64C2]">
              <GripVertical className="h-3 w-3" />
              {canReorder
                ? "长按任意卡片即可拖动排序，全站切换均按此顺序"
                : "切换到「全部」并清空搜索后可长按拖动排序"}
            </span>
          )}
        </div>

        {counts.hidden > 0 && (
          <div className="kh-light-pill inline-flex items-center rounded-full p-0.5 text-[12px]">
            <button
              onClick={() => setScope("active")}
              className={`rounded-full px-3 py-1 transition ${
                scope === "active"
                  ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                  : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
              }`}
            >
              常用账号 ({counts.active})
            </button>
            <button
              onClick={() => setScope("hidden")}
              className={`rounded-full px-3 py-1 transition ${
                scope === "hidden"
                  ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                  : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
              }`}
            >
              已隐藏 ({counts.hidden})
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="shrink-0">
          <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      {/* 内部滚动区，确保整页零外层滚动 */}
      <div
        ref={scrollRef}
        className="kh-card-scroll -mx-3 min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-1"
      >
        {loading && !report ? (
          <div className="kh-glass-card flex flex-col items-center justify-center rounded-[22px] py-20 text-[#5B7290]">
            <Loader2 className="h-6 w-6 animate-spin text-[#1F74DC]" />
            <div className="mt-3 text-[13px]">
              正在只读扫描 LocalStorage.db 与 3.8 加密日志...
            </div>
          </div>
        ) : sortedAccounts.length === 0 ? (
          <div className="kh-glass-card flex flex-col items-center justify-center rounded-[22px] py-16 text-center">
            <UserCheck className="h-9 w-9 text-[#8DB9E8]" />
            <div className="mt-3 text-[14px] font-semibold text-[#0F1F38]">
              当前筛选条件下暂无账号
            </div>
            <div className="mt-1 text-[12px] text-[#6B819E]">
              登录过对应渠道游戏后，点击右上角「扫描本机账号」即可自动识别。
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 pb-2 md:grid-cols-2 xl:grid-cols-3">
            {sortedAccounts.map((acc) => {
              const isDraggingSlot = draggingKey === acc.account_key;
              const isHolding =
                holdingKey === acc.account_key && !isDraggingSlot;
              const isEditing = editingKey === acc.account_key;

              return (
                <div
                  key={acc.account_key}
                  ref={registerItemRef(acc.account_key)}
                  onPointerDown={getCardPointerDown(acc.account_key, isEditing)}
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

      {/* 60fps 跟随光标的悬浮拖动卡片 */}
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
    </div>
  );
}
