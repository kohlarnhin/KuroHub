import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Download, GripVertical, Loader2, RefreshCw, Search } from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import { useLongPressCardSort } from "../../hooks/useLongPressCardSort";
import {
  EmptyState,
  HeroWidget,
  PageHeader,
  PillButton,
  RoleAvatar,
  Segmented,
  TINT,
  TintWidget,
  Widget,
  WidgetHeader,
  BigNumber,
} from "../../components/ui/ios";
import type {
  BannerNotice,
  GachaFetchResult,
  MachineAccountInfo,
  MachineAccountsReport,
} from "../../types";
import AccountCard, { isAccountOnline } from "./AccountCard";

interface AccountsPageProps {
  onOpenGachaAccount: (accountKey: string | null) => void;
  onAccountsChanged?: () => void;
}

function accName(a: MachineAccountInfo) {
  return a.alias.trim() || a.role_name.trim() || (a.region === "global" ? "国际服账号" : "国服账号");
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
    const online = activeList.filter(isAccountOnline).length;
    return { active: activeList.length, hidden, cn, global, archived, online };
  }, [report]);

  // 左列汇总：主号、抽卡汇总、待处理
  const summary = useMemo(() => {
    const list = report?.accounts ?? [];
    const activeList = list.filter((a) => a.is_active && !a.hidden);
    const main = activeList.find((a) => a.is_main) ?? null;
    let pulls = 0;
    let fives = 0;
    let gachaAccounts = 0;
    const recent: { name: string; pity: number }[] = [];
    const seen = new Set<string>();
    for (const a of activeList) {
      const gs = a.gacha_archived ? a.gacha_summary : null;
      if (!gs) continue;
      gachaAccounts += 1;
      pulls += gs.total_pulls;
      fives += gs.five_star_count;
      for (const f of gs.recent_five_stars) {
        if (seen.has(f.name)) continue;
        seen.add(f.name);
        recent.push({ name: f.name, pity: f.pity });
      }
    }
    const fetchable = activeList.filter((a) => !a.gacha_archived && a.scanned_gacha_url);
    const noGacha = activeList.filter((a) => !a.gacha_archived && !a.scanned_gacha_url);
    return { main, pulls, fives, gachaAccounts, recent: recent.slice(0, 5), fetchable, noGacha };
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
      "备注已保存，抽卡手账已同步。"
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
          "已设为主号，首页与默认抽卡手账已同步。"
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

  const todoCount = summary.fetchable.length + (counts.hidden > 0 ? 1 : 0);

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1480px] flex-col pt-1">
      <PageHeader
        className="shrink-0"
        sub={`${counts.active} 个账号 · ${counts.online} 个在线`}
        title="账号管理"
        actions={
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="搜昵称 / 备注 / UID"
                className="kh-widget w-48 rounded-full bg-white py-2 pl-9 pr-3.5 text-[13px] text-black outline-none placeholder:text-[#AEAEB2] focus:ring-2 focus:ring-[#007AFF]/30 select-text"
              />
            </div>
            <Segmented
              value={regionFilter}
              onChange={setRegionFilter}
              options={[
                { value: "all", label: "全部" },
                { value: "cn", label: "国服" },
                { value: "global", label: "国际服" },
              ]}
            />
            <PillButton
              onClick={() => refresh(true)}
              disabled={loading}
              icon={loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            >
              扫描本机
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
          <HeroWidget tone="blue" className="p-5">
            <div className="text-[13px] font-semibold text-white/85">本机账号</div>
            <div className="mt-2 flex items-end justify-between gap-3">
              <BigNumber value={counts.active} unit="个" size={48} />
              <div className="kh-num pb-1 text-right text-[12.5px] text-white/80">
                国服 {counts.cn} · 国际服 {counts.global}
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-[18px] bg-white/15 px-3.5 py-2.5">
                <div className="text-[12px] text-white/75">在线</div>
                <div className="kh-num mt-0.5 text-[20px] font-bold">{counts.online}</div>
              </div>
              <div className="rounded-[18px] bg-white/15 px-3.5 py-2.5">
                <div className="text-[12px] text-white/75">已归档</div>
                <div className="kh-num mt-0.5 text-[20px] font-bold">{counts.archived}</div>
              </div>
            </div>
            {summary.main && (
              <div className="mt-3 flex items-center gap-2.5 rounded-[18px] bg-white/15 px-3 py-2">
                <RoleAvatar name={accName(summary.main)} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{accName(summary.main)}</div>
                  <div className="kh-num truncate text-[11.5px] text-white/75">主号 · UID {summary.main.uid}</div>
                </div>
              </div>
            )}
          </HeroWidget>

          <TintWidget tone="gold" className="p-5">
            <WidgetHeader
              label="抽卡汇总"
              tone="gold"
              right={summary.gachaAccounts > 0 ? `${summary.gachaAccounts} 个账号` : undefined}
            />
            {summary.gachaAccounts > 0 ? (
              <>
                <div className="mt-2 flex items-end gap-5">
                  <div>
                    <BigNumber value={summary.pulls.toLocaleString()} unit="抽" size={32} color={TINT.gold.ink} />
                  </div>
                  <div>
                    <BigNumber value={summary.fives} unit="金" size={32} color="#C9902E" />
                  </div>
                </div>
                {summary.recent.length > 0 && (
                  <div className="mt-4">
                    <div className="text-[12px] font-semibold" style={{ color: TINT.gold.label }}>
                      最近出金
                    </div>
                    <div className="mt-2 flex items-center pl-1">
                      {summary.recent.map((f, i) => (
                        <RoleAvatar
                          key={f.name}
                          name={f.name}
                          size={38}
                          ring="#F2C14E"
                          className={i > 0 ? "-ml-1.5" : ""}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="mt-2 text-[13px]" style={{ color: TINT.gold.ink }}>
                还没有归档的抽卡记录
              </div>
            )}
          </TintWidget>

          {todoCount > 0 ? (
            <TintWidget tone="orange" className="p-5">
              <WidgetHeader label="需要处理" tone="orange" right={`${todoCount} 项`} />
              <div className="mt-2.5 space-y-2">
                {summary.fetchable.map((a) => (
                  <div key={a.account_key} className="flex items-center gap-2.5 rounded-[18px] bg-white/70 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-black">{accName(a)}</div>
                      <div className="truncate text-[11.5px] text-[#8E8E93]">有抽卡链接未拉取</div>
                    </div>
                    <PillButton
                      size="sm"
                      disabled={fetchingKey === a.account_key}
                      icon={
                        fetchingKey === a.account_key ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )
                      }
                      onClick={() => handleFetchAndOpenGacha(a)}
                    >
                      拉取
                    </PillButton>
                  </div>
                ))}
                {counts.hidden > 0 && (
                  <div className="flex items-center gap-2.5 rounded-[18px] bg-white/70 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-black">
                        已隐藏 {counts.hidden} 个账号
                      </div>
                      <div className="truncate text-[11.5px] text-[#8E8E93]">不参与切换与排序</div>
                    </div>
                    <PillButton
                      size="sm"
                      variant="tinted"
                      onClick={() => setScope(scope === "hidden" ? "active" : "hidden")}
                    >
                      {scope === "hidden" ? "返回" : "查看"}
                    </PillButton>
                  </div>
                )}
              </div>
            </TintWidget>
          ) : (
            <Widget className="p-5">
              <WidgetHeader label="需要处理" />
              <div className="mt-2 text-[15px] font-semibold text-black">一切正常</div>
              <div className="mt-0.5 text-[12.5px] text-[#8E8E93]">
                {summary.noGacha.length > 0
                  ? `${summary.noGacha.length} 个账号还没归档抽卡`
                  : "所有账号都已归档抽卡"}
              </div>
            </Widget>
          )}
        </aside>

        {/* 右侧：账号卡片 */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
            {counts.hidden > 0 ? (
              <Segmented
                size="sm"
                value={scope}
                onChange={setScope}
                options={[
                  { value: "active", label: `常用 ${counts.active}` },
                  { value: "hidden", label: `已隐藏 ${counts.hidden}` },
                ]}
              />
            ) : (
              <span className="text-[13px] font-semibold text-[#8E8E93]">常用账号</span>
            )}
            {counts.active > 1 && (
              <span className="inline-flex items-center gap-1 text-[12.5px] text-[#8E8E93]">
                <GripVertical className="h-3.5 w-3.5" />
                {canReorder ? "长按卡片拖动排序" : "选「全部」并清空搜索后可排序"}
              </span>
            )}
          </div>

          <div
            ref={scrollRef}
            className="kh-card-scroll -mx-3 min-h-0 flex-1 overflow-y-auto px-3 pb-4"
          >
            {loading && !report ? (
              <Widget className="flex flex-col items-center justify-center py-20 text-[#8E8E93]">
                <Loader2 className="h-6 w-6 animate-spin text-[#007AFF]" />
                <div className="mt-3 text-[13px]">正在只读扫描本机账号…</div>
              </Widget>
            ) : sortedAccounts.length === 0 ? (
              <Widget>
                <EmptyState
                  title="没有符合条件的账号"
                  hint="登录过游戏后点「扫描本机」即可识别"
                  action={
                    <PillButton onClick={() => refresh(true)} disabled={loading}>
                      扫描本机
                    </PillButton>
                  }
                />
              </Widget>
            ) : (
              <div className="grid grid-cols-2 gap-4 pb-2">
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

      {/* 跟随光标的拖动卡片 */}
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
    </div>
  );
}
