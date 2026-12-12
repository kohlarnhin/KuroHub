import React, { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Clock,
  Copy,
  Crown,
  GripVertical,
  Loader2,
  Pencil,
  RefreshCw,
  UserCheck,
} from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import { useLongPressCardSort } from "../../hooks/useLongPressCardSort";
import type { BannerNotice, SavedPgrAccount } from "../../types";
import { fmtLoginTime } from "../../utils/format";

interface PgrAccountsPageProps {
  onAccountsChanged?: () => void;
}

export default function PgrAccountsPage({
  onAccountsChanged,
}: PgrAccountsPageProps = {}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [accounts, setAccounts] = useState<SavedPgrAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editAlias, setEditAlias] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [copiedUid, setCopiedUid] = useState<string | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const refresh = useCallback(async (showFeedback = false) => {
    setLoading(true);
    try {
      const list = await invoke<SavedPgrAccount[]>("get_pgr_accounts");
      setAccounts(list);
      if (showFeedback) {
        setNotice({
          type: "ok",
          text: `扫描完成：共识别 ${list.length} 位战双指挥官档案。`,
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

  const canReorder = accounts.length > 1;
  const getUid = useCallback((acc: SavedPgrAccount) => acc.uid, []);

  const handleCommitOrder = useCallback(
    async (orderedUids: string[]) => {
      try {
        await invoke("reorder_pgr_accounts", { orderedUids });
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
    items: accounts,
    getKey: getUid,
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

  const handleUpdate = async (
    uid: string,
    patch: {
      alias?: string;
      notes?: string;
      pinned?: boolean;
      is_main?: boolean;
    },
    successText?: string
  ) => {
    try {
      await invoke("update_pgr_account_profile", {
        uid,
        alias: patch.alias ?? null,
        notes: patch.notes ?? null,
        pinned: patch.pinned ?? null,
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

  const renderPgrCard = (
    acc: SavedPgrAccount,
    opts?: { isHolding?: boolean; isFloatingOverlay?: boolean }
  ) => {
    const title = acc.alias.trim() || acc.role_name.trim() || `UID ${acc.uid}`;
    const showOrig =
      acc.alias.trim() &&
      acc.role_name.trim() &&
      acc.alias.trim() !== acc.role_name.trim();
    const isEditing = !opts?.isFloatingOverlay && editingUid === acc.uid;
    const isMain = Boolean(acc.is_main);
    const avatar = Array.from(title)[0]?.toUpperCase() || "战";

    return (
      <div
        className={`kh-glass-card group flex h-full flex-col justify-between rounded-[20px] p-5 transition ${
          isMain ? "ring-1 ring-[#1F74DC]/45" : ""
        } ${
          canReorder && !isEditing && !opts?.isFloatingOverlay
            ? "cursor-grab active:cursor-grabbing"
            : ""
        } ${opts?.isHolding ? "ring-2 ring-[#2993EC]/55" : ""}`}
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-bold ${
                  isMain
                    ? "bg-gradient-to-br from-[#1D6FD6] to-[#3FB8F4] text-white shadow-sm"
                    : "border border-[#CBE0F7] bg-[#F3F8FF] text-[#1D5EB5]"
                }`}
              >
                {avatar}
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
                  {showOrig && (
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
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#CBE5D6] bg-[#F3FAF6] px-2 py-0.5 text-[11px] font-medium text-[#246A49]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2E7D5B]" />
                    {acc.server_name || "国服"}
                  </span>
                  <button
                    onClick={() => handleCopyUid(acc.uid)}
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
              {!isMain && (
                <button
                  type="button"
                  onClick={() =>
                    handleUpdate(
                      acc.uid,
                      { is_main: true },
                      "已设为主指挥官账号：战双大厅已同步更新。"
                    )
                  }
                  className="rounded-lg p-1.5 text-[#7D94B2] transition hover:bg-[#FFF4DC] hover:text-[#B47614]"
                  title="设为主账号"
                >
                  <Crown className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (isEditing) {
                    setEditingUid(null);
                  } else {
                    setEditingUid(acc.uid);
                    setEditAlias(acc.alias || "");
                    setEditNotes(acc.notes || "");
                  }
                }}
                className="rounded-lg p-1.5 text-[#7D94B2] transition hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
                title="编辑备注"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {isEditing && (
            <div className="mt-3 space-y-2 rounded-xl border border-[#C5DFF9] bg-[#F2F8FF] p-3">
              <input
                autoFocus
                value={editAlias}
                onChange={(e) => setEditAlias(e.target.value)}
                placeholder="自定义备注名（如：大号 / 满级号）"
                className="w-full rounded-lg border border-[#C5DFF9] bg-white px-2.5 py-1.5 text-[12px] text-[#0F1F38] outline-none focus:border-[#1F74DC] select-text"
              />
              <div className="flex items-center gap-2">
                <input
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="可选备忘（如：黑卡目标、阵容计划等）"
                  className="flex-1 rounded-lg border border-[#C5DFF9] bg-white px-2.5 py-1.5 text-[12px] text-[#526784] outline-none focus:border-[#1F74DC] select-text"
                />
                <button
                  onClick={async () => {
                    await handleUpdate(
                      acc.uid,
                      {
                        alias: editAlias,
                        notes: editNotes,
                      },
                      "指挥官备注已保存。"
                    );
                    setEditingUid(null);
                  }}
                  className="kh-azure-btn rounded-lg px-3 py-1.5 text-[11.5px] font-semibold"
                >
                  保存
                </button>
                <button
                  onClick={() => setEditingUid(null)}
                  className="rounded-lg border border-[#CBE0F7] bg-white px-2.5 py-1.5 text-[11.5px] text-[#566C8A]"
                >
                  取消
                </button>
              </div>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between rounded-xl border border-[#E2EEF9] bg-[#F8FBFF]/80 px-3.5 py-2.5 text-[12px]">
            <span className="inline-flex items-center gap-1.5 text-[#6B819E]">
              <Clock className="h-3.5 w-3.5 text-[#8297B2]" />
              最近登录
            </span>
            <span className="font-mono font-semibold text-[#0F1F38] tabular-nums">
              {fmtLoginTime(acc.last_login_time)}
            </span>
          </div>

          {acc.notes && (
            <div className="mt-2.5 text-[12px] text-[#526784]">
              备注：{acc.notes}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-4 pt-1">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10.5px] font-semibold tracking-[0.24em] text-[#6A88AC]">
            COMMANDER ARCHIVE · PGR
          </div>
          <h1 className="mt-1 text-[32px] font-bold leading-tight tracking-tight text-[#0E2240]">
            账号管理
          </h1>
          <p className="mt-1 text-[12.5px] text-[#5B7290]">
            纯本机只读扫描战双客户端日志 · 设置主指挥官账号、长按卡片拖动排序与备注
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {canReorder && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF4FF] px-3 py-1 text-[11.5px] font-medium text-[#1D64C2]">
              <GripVertical className="h-3 w-3" />
              长按卡片拖动可调整全局排序
            </span>
          )}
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
            扫描本机日志
          </button>
        </div>
      </div>

      {notice && (
        <div className="shrink-0">
          <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      <div
        ref={scrollRef}
        className="kh-card-scroll -mx-3 min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-1"
      >
        {loading && sortedAccounts.length === 0 ? (
          <div className="kh-glass-card flex flex-col items-center justify-center rounded-[22px] py-20 text-[#5B7290]">
            <Loader2 className="h-6 w-6 animate-spin text-[#1F74DC]" />
            <div className="mt-2.5 text-[13px]">正在只读扫描战双本地日志...</div>
          </div>
        ) : sortedAccounts.length === 0 ? (
          <div className="kh-glass-card flex flex-col items-center justify-center rounded-[22px] py-16 text-center">
            <UserCheck className="h-9 w-9 text-[#8DB9E8]" />
            <div className="mt-3 text-[14px] font-semibold text-[#0F1F38]">
              暂未在本地日志中发现战双指挥官记录
            </div>
            <div className="mt-1 text-[12px] text-[#6B819E]">
              登录一次战双帕弥什国服后，点击右上角「扫描本机日志」即可自动识别。
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 pb-2 md:grid-cols-2 xl:grid-cols-3">
            {sortedAccounts.map((acc) => {
              const isDraggingSlot = draggingKey === acc.uid;
              const isHolding = holdingKey === acc.uid && !isDraggingSlot;
              const isEditing = editingUid === acc.uid;

              return (
                <div
                  key={acc.uid}
                  ref={registerItemRef(acc.uid)}
                  onPointerDown={getCardPointerDown(acc.uid, isEditing)}
                  className={`relative rounded-[20px] transition-transform duration-150 ${
                    isHolding ? "scale-[0.985]" : ""
                  }`}
                >
                  {isDraggingSlot ? (
                    <div className="relative h-full rounded-[20px] border-2 border-dashed border-[#4BA4F2]/80 bg-[#EAF4FF]/65">
                      <div className="pointer-events-none opacity-0">
                        {renderPgrCard(acc)}
                      </div>
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[12.5px] font-semibold text-[#1F74DC]">
                        松手放置于此
                      </div>
                    </div>
                  ) : (
                    renderPgrCard(acc, { isHolding })
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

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
          {renderPgrCard(draggingItem, { isFloatingOverlay: true })}
        </div>
      )}
    </div>
  );
}
