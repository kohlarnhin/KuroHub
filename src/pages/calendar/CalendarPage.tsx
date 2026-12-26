import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Coins, Image as ImageIcon, Loader2, RefreshCw, RotateCcw, SlidersHorizontal } from "lucide-react";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import NoticeBanner from "../../components/common/NoticeBanner";
import {
  BigNumber,
  IOS,
  PageHeader,
  PillButton,
  Progress,
  TINT,
  TintWidget,
  Widget,
  type Tone,
} from "../../components/ui/ios";
import type {
  BannerNotice,
  CachedActiveProfile,
  CalendarBanner,
  CalendarEvent,
  CalendarResponse,
  EndgameCycleItem,
  MachineAccountsReport,
  WikiEventDetail,
} from "../../types";
import { shortDateOnly } from "../../utils/format";
import { CalendarPosterModal, WikiEventModal, type EventModalState } from "./WikiEventModal";
import VersionResourcesModal from "./VersionResourcesModal";
import VersionHeroCard from "./VersionHeroCard";
import BannerListCard from "./BannerListCard";
import EventListCard from "./EventListCard";
import { unixMonthDay } from "./calendarUi";

function accountChipLabel(acc: CachedActiveProfile): string {
  if (acc.alias.trim()) return acc.alias.trim();
  if (acc.role_name.trim()) return acc.role_name.trim();
  return `UID ${acc.uid.slice(-4)}`;
}

function sortByShortestRemaining<T extends { start_unix: number; end_unix: number }>(
  items: T[],
  nowUnix: number
): T[] {
  const rank = (item: T) => {
    // 1. 进行中且有截止时间：剩余时间越短越靠前
    if (item.end_unix > nowUnix && item.start_unix <= nowUnix) {
      return { group: 0, key: item.end_unix - nowUnix };
    }
    // 2. 未开始（同样剩余时间短靠前）
    if (item.end_unix > nowUnix) {
      return { group: 1, key: item.end_unix - nowUnix };
    }
    // 3. 常驻/长期（无截止时间）
    if (item.end_unix === 0) {
      return { group: 2, key: Number.MAX_SAFE_INTEGER };
    }
    // 4. 已结束沉底
    return { group: 3, key: nowUnix - item.end_unix };
  };

  return [...items].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra.group !== rb.group) return ra.group - rb.group;
    return ra.key - rb.key;
  });
}

const CYCLE_TONE: Record<string, Tone> = {
  tower: "orange",
  whiwa: "blue",
  matrix: "purple",
  gateways: "green",
};

/** 周期色卡：大号剩余天数 + 本期完成情况（点账号名标记完成） */
function CycleWidget({
  cycle,
  nowUnix,
  accounts,
  onRequestComplete,
  onUndoDone,
  onOpenCalibrate,
}: {
  cycle: EndgameCycleItem;
  nowUnix: number;
  accounts: { key: string; label: string }[];
  onRequestComplete: (cycleKey: string, cycleName: string, accountKey: string, accountLabel: string) => void;
  onUndoDone: (cycleKey: string, accountKey: string) => void;
  onOpenCalibrate?: () => void;
}) {
  const tone = CYCLE_TONE[cycle.id] ?? "gray";
  const t = TINT[tone];
  const diff = Math.max(0, cycle.end_unix - nowUnix);
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const total = Math.max(86400, cycle.end_unix - cycle.start_unix);
  const urgent = diff > 0 && diff <= 3 * 86400;

  const doneSet = new Set(cycle.completed_accounts);
  const pendingAccounts = accounts.filter((a) => !doneSet.has(a.key));
  const doneCount = accounts.length - pendingAccounts.length;
  const allDone = accounts.length > 0 && pendingAccounts.length === 0;
  const lastDoneKey = [...cycle.completed_accounts].reverse().find((k) => accounts.some((a) => a.key === k));
  const endDay = shortDateOnly(cycle.end_time || "").replace(/^\d{4}-/, "") || unixMonthDay(cycle.end_unix);

  return (
    <TintWidget tone={tone} className="flex h-full min-w-0 flex-col p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-bold" style={{ color: t.ink }} title={cycle.subtitle || cycle.name}>
            {cycle.name}
          </div>
          <div className="mt-0.5 truncate text-[12px] font-semibold" style={{ color: t.label }}>
            {urgent ? "即将刷新" : cycle.id === "matrix" ? "距本期结束" : "距下次刷新"}
          </div>
        </div>
        {cycle.calibratable && onOpenCalibrate && (
          <button
            type="button"
            onClick={onOpenCalibrate}
            title="校准刷新日期"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/70 transition-colors hover:bg-white"
            style={{ color: t.label }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="mt-2 flex items-end gap-1.5">
        <BigNumber value={days} unit="天" size={40} color={urgent ? IOS.red : t.ink} />
        <span className="kh-num mb-[3px] text-[13px] font-semibold" style={{ color: t.label }}>
          {hours} 时
        </span>
      </div>

      <Progress
        value={diff / total}
        color={urgent ? IOS.red : t.label}
        track="rgba(255,255,255,.75)"
        height={5}
        className="mt-2.5"
      />

      <div className="mt-2 flex items-center justify-between gap-2 text-[12px]">
        <span className="kh-num truncate" style={{ color: t.label }}>
          截止 {endDay} 04:00
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <span className="kh-num font-bold" style={{ color: allDone ? "#1F9D45" : t.ink }}>
            {doneCount}/{accounts.length} 号
          </span>
          {lastDoneKey && (
            <button
              type="button"
              onClick={() => onUndoDone(cycle.cycle_key, lastDoneKey)}
              title="撤销最近一次完成"
              className="flex h-5 w-5 items-center justify-center rounded-full transition-colors hover:bg-white/70"
              style={{ color: t.label }}
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </span>
      </div>

      <div className="mt-auto flex min-h-[28px] flex-wrap items-center gap-1.5 pt-3">
        {allDone ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-[#1F9D45]">
            <Check className="h-3 w-3" />
            本期已完成
          </span>
        ) : (
          pendingAccounts.map((acc) => (
            <button
              key={acc.key}
              type="button"
              onClick={() => onRequestComplete(cycle.cycle_key, cycle.name, acc.key, acc.label)}
              title={`标记「${acc.label}」本期已完成`}
              className="inline-flex max-w-full items-center rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold transition-colors hover:bg-white/70"
              style={{ color: t.ink }}
            >
              <span className="truncate">{acc.label}</span>
            </button>
          ))
        )}
      </div>
    </TintWidget>
  );
}

/**
 * 鸣潮「周期与活动」合并页（iOS 小组件风格）
 * - 第一行：紫色主卡当前版本 + 4 张周期色卡（深塔 / 海墟 / 矩阵 / 门扉）
 * - 第二行：当期卡池 + 官方活动（卡内滚动，剩余时间短的排前面）
 */
export default function CalendarPage() {
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [activeAccounts, setActiveAccounts] = useState<CachedActiveProfile[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [calibratingId, setCalibratingId] = useState<string | null>(null);
  const [calibDate, setCalibDate] = useState("");
  const [showPoster, setShowPoster] = useState(false);
  const [showResources, setShowResources] = useState(false);
  const [activeEventModal, setActiveEventModal] =
    useState<EventModalState | null>(null);
  const [detailCache, setDetailCache] = useState<
    Record<string, WikiEventDetail>
  >({});
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [pendingComplete, setPendingComplete] = useState<{
    cycleKey: string;
    cycleName: string;
    accountKey: string;
    accountLabel: string;
  } | null>(null);

  const nowUnix = Math.floor(Date.now() / 1000);

  const loadData = useCallback(async (forceRefresh: boolean) => {
    if (forceRefresh) {
      setRefreshing(true);
      setNotice(null);
    } else {
      setLoading(true);
    }
    try {
      const [cal, cachedProfiles] = await Promise.all([
        invoke<CalendarResponse>("get_version_calendar", { forceRefresh }),
        invoke<CachedActiveProfile[]>("get_cached_active_accounts").catch(
          () => []
        ),
      ]);
      setData(cal);
      if (cachedProfiles.length > 0) {
        setActiveAccounts(cachedProfiles);
      } else {
        invoke<MachineAccountsReport>("get_machine_accounts")
          .then((rep) =>
            setActiveAccounts(
              rep.accounts.filter((a) => a.is_active && !a.hidden)
            )
          )
          .catch(() => {});
      }
      if (cal.fetch_warning) {
        setNotice({ type: "info", text: cal.fetch_warning });
      } else if (forceRefresh) {
        setNotice({
          type: "ok",
          text: `已同步最新官方周期与活动：v${cal.snapshot.version.version_code}「${cal.snapshot.version.version_name}」`,
        });
      }
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const checklistAccounts = useMemo(() => {
    if (activeAccounts.length > 0) {
      return activeAccounts.map((a) => ({
        key: a.account_key,
        label: accountChipLabel(a),
      }));
    }
    return [{ key: "default_main", label: "主账号" }];
  }, [activeAccounts]);

  const sortedBanners = useMemo<CalendarBanner[]>(
    () => sortByShortestRemaining(data?.snapshot.banners || [], nowUnix),
    [data, nowUnix]
  );

  const sortedEvents = useMemo<CalendarEvent[]>(
    () => sortByShortestRemaining(data?.snapshot.events || [], nowUnix),
    [data, nowUnix]
  );

  const handleToggleDone = async (cycleKey: string, accountKey: string) => {
    try {
      const updatedList = await invoke<string[]>("toggle_endgame_completion", {
        cycleKey,
        accountKey,
      });
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          endgame_cycles: prev.endgame_cycles.map((c) =>
            c.cycle_key === cycleKey
              ? { ...c, completed_accounts: updatedList }
              : c
          ),
        };
      });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleSaveCalibrate = async (mode: string) => {
    if (!calibDate.trim()) return;
    try {
      await invoke<string>("calibrate_endgame_anchor", {
        mode,
        nextResetDate: calibDate.trim(),
      });
      setCalibratingId(null);
      setNotice({
        type: "ok",
        text: `已校准锚点（下次刷新 ${calibDate.trim()} 04:00）。`,
      });
      await loadData(false);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleOpenEventDetail = async (ev: CalendarEvent) => {
    const eid = (ev.wiki_entry_id || "").trim();
    if (!eid) {
      if (ev.link_url) {
        invoke("open_external_url", { url: ev.link_url }).catch(() => {});
      }
      return;
    }
    const cached = detailCache[eid];
    if (cached) {
      setActiveEventModal({ ev, detail: cached, loading: false, error: null });
      return;
    }
    setActiveEventModal({ ev, detail: null, loading: true, error: null });
    try {
      const detail = await invoke<WikiEventDetail>("get_wiki_event_detail", {
        entryId: eid,
      });
      setDetailCache((prev) => ({ ...prev, [eid]: detail }));
      setActiveEventModal({ ev, detail, loading: false, error: null });
    } catch (err) {
      setActiveEventModal({
        ev,
        detail: null,
        loading: false,
        error: String(err),
      });
    }
  };

  const ver = data?.snapshot.version;

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-3.5">
      <PageHeader
        className="shrink-0 !pb-1"
        sub={
          data && ver
            ? `v${ver.version_code}「${ver.version_name}」· ${sortedBanners.length} 个卡池 · ${sortedEvents.length} 项活动`
            : "正在同步…"
        }
        title="周期与活动"
        actions={
          <>
            <PillButton variant="tinted" icon={<Coins className="h-3.5 w-3.5" />} onClick={() => setShowResources(true)}>
              版本资源
            </PillButton>
            {ver?.calendar_image_url && (
              <PillButton
                variant="tinted"
                icon={<ImageIcon className="h-3.5 w-3.5" />}
                onClick={() => setShowPoster(true)}
              >
                日历图
              </PillButton>
            )}
            <PillButton
              onClick={() => loadData(true)}
              disabled={loading || refreshing}
              icon={
                loading || refreshing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )
              }
            >
              立即同步
            </PillButton>
          </>
        }
      />

      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      {/* 锚点校准 */}
      {calibratingId && (
        <Widget className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <span className="text-[14px] font-semibold text-black">
            校准「{calibratingId === "tower" ? "逆境深塔" : "冥歌海墟"}」下次刷新日期（04:00）
          </span>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={calibDate}
              onChange={(e) => setCalibDate(e.target.value)}
              className="kh-num rounded-full bg-[#F5F6F9] px-4 py-1.5 text-[13px] text-black outline-none focus:ring-2 focus:ring-[#007AFF]/30"
            />
            <PillButton size="sm" onClick={() => handleSaveCalibrate(calibratingId)}>
              保存
            </PillButton>
            <PillButton size="sm" variant="plain" onClick={() => setCalibratingId(null)}>
              取消
            </PillButton>
          </div>
        </Widget>
      )}

      {loading && !data ? (
        <Widget className="flex flex-1 flex-col items-center justify-center text-[#8E8E93]">
          <Loader2 className="h-6 w-6 animate-spin text-[#007AFF]" />
          <div className="mt-2.5 text-[13px]">正在同步周期与活动…</div>
        </Widget>
      ) : data ? (
        <>
          <section className="grid shrink-0 grid-cols-[minmax(300px,1.35fr)_repeat(4,minmax(0,1fr))] gap-3.5">
            <VersionHeroCard version={data.snapshot.version} nowUnix={nowUnix} />
            {data.endgame_cycles.slice(0, 4).map((cycle) => (
              <CycleWidget
                key={cycle.id}
                cycle={cycle}
                nowUnix={nowUnix}
                accounts={checklistAccounts}
                onRequestComplete={(cycleKey, cycleName, accountKey, accountLabel) =>
                  setPendingComplete({ cycleKey, cycleName, accountKey, accountLabel })
                }
                onUndoDone={handleToggleDone}
                onOpenCalibrate={
                  cycle.calibratable
                    ? () => {
                        setCalibratingId(cycle.id);
                        setCalibDate(shortDateOnly(cycle.end_time));
                      }
                    : undefined
                }
              />
            ))}
          </section>

          <section className="grid min-h-0 flex-1 grid-cols-2 gap-3.5">
            <BannerListCard banners={sortedBanners} nowUnix={nowUnix} />
            <EventListCard events={sortedEvents} nowUnix={nowUnix} onSelectEvent={handleOpenEventDetail} />
          </section>
        </>
      ) : null}

      {showPoster && ver?.calendar_image_url && (
        <CalendarPosterModal imageUrl={ver.calendar_image_url} onClose={() => setShowPoster(false)} />
      )}

      <VersionResourcesModal
        open={showResources}
        currentVersionCode={ver?.version_code}
        currentVersionName={ver?.version_name}
        onClose={() => setShowResources(false)}
      />

      {activeEventModal && <WikiEventModal modal={activeEventModal} onClose={() => setActiveEventModal(null)} />}

      <ConfirmDialog
        open={Boolean(pendingComplete)}
        title="确认完成周期挑战"
        description={
          pendingComplete ? (
            <>
              将账号 <strong className="text-black">「{pendingComplete.accountLabel}」</strong> 的{" "}
              <strong className="text-[#007AFF]">「{pendingComplete.cycleName}」</strong> 标记为本期已完成？
            </>
          ) : null
        }
        hint="下个周期重置后自动恢复。"
        confirmText="确认完成"
        onCancel={() => setPendingComplete(null)}
        onConfirm={() => {
          if (pendingComplete) {
            handleToggleDone(pendingComplete.cycleKey, pendingComplete.accountKey);
            setPendingComplete(null);
          }
        }}
      />
    </div>
  );
}
