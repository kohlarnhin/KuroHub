import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Copy,
  Crown,
  GripVertical,
  Loader2,
  Pencil,
  RefreshCw,
} from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import {
  Badge,
  BigNumber,
  EmptyState,
  HeroWidget,
  IOS,
  PageHeader,
  PillButton,
  RoleAvatar,
  TintWidget,
  Tile,
  Widget,
  WidgetHeader,
} from "../../components/ui/ios";
import { useLongPressCardSort } from "../../hooks/useLongPressCardSort";
import type { BannerNotice, SavedPgrAccount } from "../../types";
import { fmtLoginTime } from "../../utils/format";

interface PgrAccountsPageProps {
  onAccountsChanged?: () => void;
}

const INPUT_CLS =
  "w-full rounded-[14px] bg-white px-3 py-2 text-[13px] text-black outline-none ring-1 ring-transparent placeholder:text-[#AEAEB2] focus:ring-[#007AFF] select-text";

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
          text: `扫描完成：共识别 ${list.length} 位战双指挥官。`,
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

  const displayName = (acc: SavedPgrAccount) =>
    acc.alias.trim() || acc.role_name.trim() || `UID ${acc.uid}`;

  /* 左列概览数据 */
  const mainAcc = useMemo(
    () => accounts.find((a) => a.is_main) || accounts[0] || null,
    [accounts]
  );
  const latestAcc = useMemo(() => {
    if (accounts.length === 0) return null;
    return [...accounts].sort(
      (a, b) => (b.last_login_unix || 0) - (a.last_login_unix || 0)
    )[0];
  }, [accounts]);
  const notedCount = accounts.filter((a) => a.notes.trim()).length;

  const renderPgrCard = (
    acc: SavedPgrAccount,
    opts?: { isHolding?: boolean; isFloatingOverlay?: boolean }
  ) => {
    const title = displayName(acc);
    const showOrig =
      acc.alias.trim() &&
      acc.role_name.trim() &&
      acc.alias.trim() !== acc.role_name.trim();
    const isEditing = !opts?.isFloatingOverlay && editingUid === acc.uid;
    const isMain = Boolean(acc.is_main);

    return (
      <Widget
        className={`flex h-full flex-col p-5 ${
          canReorder && !isEditing && !opts?.isFloatingOverlay
            ? "cursor-grab active:cursor-grabbing"
            : ""
        } ${opts?.isHolding ? "ring-2 ring-[#007AFF]/50" : ""}`}
      >
        <div className="flex items-start gap-3.5">
          <RoleAvatar
            name={title}
            size={52}
            ring={isMain ? IOS.orange : undefined}
          />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[17px] font-bold text-black">
                {title}
              </span>
              {isMain && <Badge tone="orange">主号</Badge>}
            </div>
            {showOrig && (
              <div className="truncate text-[12px] text-[#8E8E93]">
                角色名 {acc.role_name}
              </div>
            )}
            <button
              type="button"
              onClick={() => handleCopyUid(acc.uid)}
              className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-[#8E8E93] transition-colors hover:text-[#007AFF]"
              title="点击复制 UID"
            >
              <span className="kh-num">UID {acc.uid}</span>
              <span>· {acc.server_name || "国服"}</span>
              {copiedUid === acc.uid ? (
                <Check className="h-3 w-3 text-[#34C759]" />
              ) : (
                <Copy className="h-3 w-3 opacity-60" />
              )}
            </button>
          </div>
          {canReorder && !isEditing && (
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EEF4FC] text-[#AEAEB2]"
              title="长按卡片拖动排序"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <Tile className="px-3 py-2.5">
            <div className="text-[12px] text-[#8E8E93]">等级</div>
            <div className="kh-num mt-1 text-[17px] font-bold text-black">
              {acc.role_level !== null ? `Lv.${acc.role_level}` : "--"}
            </div>
          </Tile>
          <Tile className="px-3 py-2.5">
            <div className="text-[12px] text-[#8E8E93]">区服</div>
            <div className="mt-1 truncate text-[15px] font-bold text-black">
              {acc.server_name || "国服"}
            </div>
          </Tile>
          <Tile className="px-3 py-2.5">
            <div className="text-[12px] text-[#8E8E93]">最近登录</div>
            <div className="kh-num mt-1 truncate text-[13px] font-bold leading-[22px] text-black">
              {fmtLoginTime(acc.last_login_time)}
            </div>
          </Tile>
        </div>

        {isEditing ? (
          <Tile className="mt-3 space-y-2 p-3">
            <input
              autoFocus
              value={editAlias}
              onChange={(e) => setEditAlias(e.target.value)}
              placeholder="备注名（如：大号）"
              className={INPUT_CLS}
            />
            <input
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="备忘（如：阵容计划）"
              className={INPUT_CLS}
            />
            <div className="flex justify-end gap-2 pt-0.5">
              <PillButton
                variant="plain"
                size="sm"
                onClick={() => setEditingUid(null)}
              >
                取消
              </PillButton>
              <PillButton
                variant="primary"
                size="sm"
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
              >
                保存
              </PillButton>
            </div>
          </Tile>
        ) : (
          acc.notes && (
            <div className="mt-3 truncate text-[13px] text-[#3A3A3C]">
              <span className="text-[#8E8E93]">备注 </span>
              {acc.notes}
            </div>
          )
        )}

        <div className="mt-auto flex items-center gap-2 pt-4">
          {isMain ? (
            <PillButton
              variant="plain"
              className="flex-1"
              disabled
              icon={<Crown className="h-3.5 w-3.5" />}
            >
              当前主号
            </PillButton>
          ) : (
            <PillButton
              variant="primary"
              className="flex-1"
              icon={<Crown className="h-3.5 w-3.5" />}
              onClick={() =>
                handleUpdate(
                  acc.uid,
                  { is_main: true },
                  "已设为主指挥官：探索大厅已同步。"
                )
              }
            >
              设为主号
            </PillButton>
          )}
          <PillButton
            variant="tinted"
            icon={<Pencil className="h-3.5 w-3.5" />}
            onClick={() => {
              if (isEditing) {
                setEditingUid(null);
              } else {
                setEditingUid(acc.uid);
                setEditAlias(acc.alias || "");
                setEditNotes(acc.notes || "");
              }
            }}
          >
            备注
          </PillButton>
          <PillButton
            variant="tinted"
            icon={
              copiedUid === acc.uid ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )
            }
            onClick={() => handleCopyUid(acc.uid)}
          >
            {copiedUid === acc.uid ? "已复制" : "复制UID"}
          </PillButton>
        </div>
      </Widget>
    );
  };

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col">
      <PageHeader
        sub="战双帕弥什"
        title="账号管理"
        className="shrink-0"
        actions={
          <>
            {canReorder && (
              <span className="inline-flex items-center gap-1 text-[13px] text-[#8E8E93]">
                <GripVertical className="h-3.5 w-3.5" />
                长按卡片可排序
              </span>
            )}
            <PillButton
              variant="primary"
              onClick={() => refresh(true)}
              disabled={loading}
              icon={
                loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )
              }
            >
              扫描日志
            </PillButton>
          </>
        }
      />

      {notice && (
        <div className="mb-4 shrink-0">
          <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-4">
        {/* 左列：概览小组件 */}
        <aside className="flex w-[300px] shrink-0 flex-col gap-4">
          <HeroWidget tone="blue" className="p-5">
            <WidgetHeader label="指挥官" onHero />
            <BigNumber
              value={accounts.length}
              unit="位"
              size={48}
              className="mt-3"
            />
            <div className="mt-4 rounded-[18px] bg-white/15 p-3">
              <div className="text-[12px] text-white/75">主号</div>
              <div className="mt-0.5 truncate text-[15px] font-bold">
                {mainAcc ? displayName(mainAcc) : "未识别"}
              </div>
            </div>
          </HeroWidget>

          <TintWidget tone="green" className="p-5">
            <WidgetHeader label="最近登录" tone="green" />
            {latestAcc ? (
              <div className="mt-3 flex items-center gap-3">
                <RoleAvatar name={displayName(latestAcc)} size={40} />
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-bold text-[#0F5A28]">
                    {displayName(latestAcc)}
                  </div>
                  <div className="kh-num truncate text-[12px] text-[#1F9D45]">
                    {fmtLoginTime(latestAcc.last_login_time)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-3 text-[13px] text-[#1F9D45]">暂无记录</div>
            )}
          </TintWidget>

          <Widget className="p-5">
            <WidgetHeader label="本机数据" />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Tile className="py-2.5">
                <div className="text-[12px] text-[#8E8E93]">有备注</div>
                <div className="kh-num mt-1 text-[20px] font-bold text-black">
                  {notedCount}
                </div>
              </Tile>
              <Tile className="py-2.5">
                <div className="text-[12px] text-[#8E8E93]">区服数</div>
                <div className="kh-num mt-1 text-[20px] font-bold text-black">
                  {new Set(accounts.map((a) => a.server_name || "国服")).size}
                </div>
              </Tile>
            </div>
            <div className="mt-3 text-[12px] leading-relaxed text-[#8E8E93]">
              只读扫描本机战双日志，不上传任何数据。
            </div>
          </Widget>
        </aside>

        {/* 右侧：账号卡 */}
        <div
          ref={scrollRef}
          className="kh-card-scroll -mx-2 min-h-0 flex-1 overflow-y-auto px-2 pb-4"
        >
          {loading && sortedAccounts.length === 0 ? (
            <Widget className="flex flex-col items-center justify-center py-20 text-[#8E8E93]">
              <Loader2 className="h-6 w-6 animate-spin text-[#007AFF]" />
              <div className="mt-2.5 text-[13px]">正在扫描本机日志…</div>
            </Widget>
          ) : sortedAccounts.length === 0 ? (
            <Widget>
              <EmptyState
                title="未发现战双指挥官"
                hint="登录一次国服后，点「扫描日志」即可识别。"
                action={
                  <PillButton variant="primary" onClick={() => refresh(true)}>
                    扫描日志
                  </PillButton>
                }
              />
            </Widget>
          ) : (
            <div className="grid grid-cols-1 gap-4 pb-2 xl:grid-cols-2">
              {sortedAccounts.map((acc) => {
                const isDraggingSlot = draggingKey === acc.uid;
                const isHolding = holdingKey === acc.uid && !isDraggingSlot;
                const isEditing = editingUid === acc.uid;

                return (
                  <div
                    key={acc.uid}
                    ref={registerItemRef(acc.uid)}
                    onPointerDown={getCardPointerDown(acc.uid, isEditing)}
                    className="relative rounded-[26px]"
                  >
                    {isDraggingSlot ? (
                      <div className="relative h-full rounded-[26px] border-2 border-dashed border-[#007AFF]/50 bg-[#E9F2FF]">
                        <div className="pointer-events-none opacity-0">
                          {renderPgrCard(acc)}
                        </div>
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[13px] font-semibold text-[#007AFF]">
                          松手放在这里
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
          className="pointer-events-none z-50 rounded-[26px] shadow-[0_20px_48px_rgba(0,0,0,0.16)]"
        >
          {renderPgrCard(draggingItem, { isFloatingOverlay: true })}
        </div>
      )}
    </div>
  );
}
