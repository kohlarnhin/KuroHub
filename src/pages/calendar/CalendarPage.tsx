import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  CheckCircle2,
  Coins,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import NoticeBanner from "../../components/common/NoticeBanner";
import { useGsapStagger } from "../../hooks/useGsapReveal";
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
import {
  CalendarPosterModal,
  WikiEventModal,
  type EventModalState,
} from "./WikiEventModal";
import VersionResourcesModal from "./VersionResourcesModal";

function accountChipLabel(acc: CachedActiveProfile): string {
  if (acc.alias.trim()) return acc.alias.trim();
  if (acc.role_name.trim()) return acc.role_name.trim();
  return `UID ${acc.uid.slice(-4)}`;
}

function splitRemaining(endUnix: number, nowUnix: number) {
  const diff = Math.max(0, endUnix - nowUnix);
  return {
    diff,
    days: Math.floor(diff / 86400),
    hours: Math.floor((diff % 86400) / 3600),
  };
}

function fmtShortRemain(endUnix: number, startUnix: number, nowUnix: number): string {
  if (endUnix === 0) return "—";
  if (startUnix > nowUnix) {
    const d = Math.max(1, Math.ceil((startUnix - nowUnix) / 86400));
    return `${d}天后`;
  }
  if (endUnix <= nowUnix) return "已结束";
  const { days, hours } = splitRemaining(endUnix, nowUnix);
  if (days >= 1) return `${days}天`;
  return `${Math.max(1, hours)}时`;
}

function sortByShortestRemaining<
  T extends { start_unix: number; end_unix: number },
>(items: T[], nowUnix: number): T[] {
  const rank = (item: T) => {
    // 1. 进行中且有截止时间：剩余时间越短越靠前
    if (item.end_unix > nowUnix && item.start_unix <= nowUnix) {
      return { group: 0, key: item.end_unix - nowUnix };
    }
    // 2. 进行中但无开始时间戳（同样剩余时间短靠前）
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

function remainingPct(startUnix: number, endUnix: number, nowUnix: number): number {
  if (endUnix === 0) return 100;
  if (endUnix <= nowUnix) return 0;
  const total = Math.max(86400, endUnix - (startUnix || endUnix - 21 * 86400));
  const rem = Math.max(0, endUnix - nowUnix);
  return Math.max(8, Math.min(100, Math.round((rem / total) * 100)));
}

function shortSpan(start: string, end: string): string {
  const s = shortDateOnly(start).replace(/^\d{4}-/, "");
  const e = shortDateOnly(end).replace(/^\d{4}-/, "");
  if (s && e) return `${s} ~ ${e}`;
  return s || e || "长期开放";
}

function cycleEnglish(id: string): string {
  if (id === "tower") return "TOWER OF ADVERSITY";
  if (id === "whiwa") return "WHIMPERING WASTES";
  if (id === "gateways") return "THOUSAND GATEWAYS";
  return "TERMINAL MATRIX";
}

function CycleDial({
  cycle,
  nowUnix,
  dark,
  accounts,
  onRequestComplete,
  onUndoDone,
  onOpenCalibrate,
}: {
  cycle: EndgameCycleItem;
  nowUnix: number;
  dark: boolean;
  accounts: { key: string; label: string }[];
  onRequestComplete: (
    cycleKey: string,
    cycleName: string,
    accountKey: string,
    accountLabel: string
  ) => void;
  onUndoDone: (cycleKey: string, accountKey: string) => void;
  onOpenCalibrate?: () => void;
}) {
  const rem = splitRemaining(cycle.end_unix, nowUnix);
  const total = Math.max(86400, cycle.end_unix - cycle.start_unix);
  const ratio = Math.min(0.96, Math.max(0.08, rem.diff / total));
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - ratio);

  const doneSet = new Set(cycle.completed_accounts);
  const doneAccounts = accounts.filter((a) => doneSet.has(a.key));
  const pendingAccounts = accounts.filter((a) => !doneSet.has(a.key));
  const doneCount = doneAccounts.length;
  const lastDoneKey = [...cycle.completed_accounts]
    .reverse()
    .find((k) => accounts.some((a) => a.key === k));

  return (
    <div
      className={`gsap-reveal relative flex flex-col justify-between rounded-[22px] p-4 text-[#0F1F38] ${
        dark ? "kh-glass-accent" : "kh-glass-card"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div
            className={`truncate font-mono text-[9.5px] font-semibold tracking-[0.14em] ${
              dark ? "text-[#4C7EB8]" : "text-[#8396B0]"
            }`}
          >
            {cycleEnglish(cycle.id)}
          </div>
          <h2 className="mt-0.5 truncate text-[15.5px] font-bold text-[#0F1F38]">
            {cycle.name}
          </h2>
        </div>

        {cycle.calibratable && onOpenCalibrate && (
          <button
            type="button"
            onClick={onOpenCalibrate}
            className="shrink-0 rounded-lg p-1 text-[#7D94B2] transition hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
            title="校准周期刷新锚点"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="mt-2.5 flex items-center gap-3.5">
        <div className="relative h-[82px] w-[82px] shrink-0">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 84 84">
            <circle
              cx="42"
              cy="42"
              r={r}
              fill="none"
              stroke={dark ? "#D6E8FA" : "#E6EFF8"}
              strokeWidth="7.5"
            />
            <circle
              cx="42"
              cy="42"
              r={r}
              fill="none"
              stroke={dark ? "#1E6FD6" : "#2D8EEB"}
              strokeWidth="7.5"
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={offset}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-[21px] font-bold leading-none text-[#0F1F38]">
              {rem.days}
            </span>
            <span className="mt-0.5 font-mono text-[9.5px] text-[#7D94B2]">
              天 {rem.hours} 时
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between border-b border-[#E3EEF9] pb-1 text-[11.5px]">
            <span className="text-[#7D94B2]">刷新截止</span>
            <span className="font-mono font-semibold text-[#0F1F38]">
              {shortDateOnly(cycle.end_time).replace(/^\d{4}-/, "")} 04:00
            </span>
          </div>

          <div className="flex items-center justify-between text-[11.5px]">
            <span className="text-[#7D94B2]">本期进度</span>
            <div className="flex items-center gap-1.5">
              <span
                className={`font-mono font-bold ${
                  pendingAccounts.length === 0 && accounts.length > 0
                    ? "text-[#169C67]"
                    : "text-[#1F74DC]"
                }`}
              >
                {doneCount} / {accounts.length} 号
              </span>
              {lastDoneKey && (
                <button
                  type="button"
                  onClick={() => onUndoDone(cycle.cycle_key, lastDoneKey)}
                  className="rounded p-0.5 text-[#8BA4C2] transition hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
                  title="误点？撤销最近一次完成"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="truncate text-[10.5px] text-[#7D94B2]">
            {cycle.subtitle}
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex min-h-[28px] flex-wrap items-center gap-1.5 border-t border-[#E6F0FA] pt-2">
        {pendingAccounts.length > 0 ? (
          pendingAccounts.map((acc) => (
            <button
              key={acc.key}
              type="button"
              onClick={() =>
                onRequestComplete(cycle.cycle_key, cycle.name, acc.key, acc.label)
              }
              title={`点击标记「${acc.label}」本期已完成`}
              className="inline-flex items-center rounded-full border border-[#CBE0F7] bg-white/95 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#4C6484] transition hover:border-[#1F74DC] hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
            >
              <span>{acc.label}</span>
            </button>
          ))
        ) : (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#CBEBD9] bg-[#EFFBF4] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#168A5B]">
            <CheckCircle2 className="h-3 w-3 shrink-0" />
            <span>本期全部已完成 · 下次重置恢复</span>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 鸣潮「周期与活动」合并页：
 * - 上方 4 列高难与周常周期（逆境深塔 + 冥歌海墟 + 终焉矩阵 + 千道门扉的异想）
 * - 下方 2 列卡池 & 官方活动（卡片内平滑滑动 + 剩余时间短的严格排在上面）
 */
export default function CalendarPage() {
  const rootRef = useRef<HTMLDivElement>(null);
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

  useGsapStagger(rootRef, [Boolean(data)]);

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
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-4"
    >
      {/* 1. 浅色冰雾页头 */}
      <section className="gsap-reveal flex shrink-0 flex-wrap items-end justify-between gap-3 pt-1">
        <div>
          <div className="font-mono text-[10.5px] font-semibold tracking-[0.24em] text-[#6A88AC]">
            CYCLE MONITOR · EVENTS
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <h1 className="text-[34px] font-bold leading-none tracking-tight text-[#0E2240]">
              周期与活动
            </h1>
            <span className="font-light tracking-[0.26em] text-[#6E88A8]">
              CYCLES
            </span>
          </div>
          <p className="mt-1.5 text-[12.5px] text-[#5B7290]">
            {data
              ? `v${ver?.version_code}「${ver?.version_name}」· ${sortedBanners.length} 个卡池 · ${sortedEvents.length} 项官方活动 · 剩余时间越短越靠前`
              : "正在同步高难周期倒计时、当期唤取卡池与官方 Wiki 活动..."}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowResources(true)}
            className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-semibold text-[#1B68C9] transition hover:border-[#8DC0F5] hover:bg-white hover:text-[#1559B5]"
          >
            <Coins className="h-3.5 w-3.5" />
            版本资源汇总
          </button>

          {ver?.calendar_image_url && (
            <button
              type="button"
              onClick={() => setShowPoster(true)}
              className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-semibold text-[#2E486B] transition hover:border-[#9EC9F5] hover:bg-white hover:text-[#1F74DC]"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              官方日历图
            </button>
          )}

          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={loading || refreshing}
            className="kh-azure-btn inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-[12.5px] font-bold disabled:opacity-45"
          >
            {loading || refreshing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 text-white" />
            )}
            立即同步
          </button>
        </div>
      </section>

      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      {/* 锚点校准微条 */}
      {calibratingId && (
        <div className="kh-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5 text-[12.5px]">
          <span className="font-semibold text-[#0F1F38]">
            校准「{calibratingId === "tower" ? "逆境深塔" : "冥歌海墟"}」下次刷新日期（04:00）：
          </span>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={calibDate}
              onChange={(e) => setCalibDate(e.target.value)}
              className="rounded-xl border border-[#CBE0F7] bg-white px-3 py-1.5 font-mono text-[12px] text-[#0F1F38]"
            />
            <button
              type="button"
              onClick={() => handleSaveCalibrate(calibratingId)}
              className="kh-azure-btn rounded-xl px-4 py-1.5 text-[12px] font-semibold"
            >
              保存锚点
            </button>
            <button
              type="button"
              onClick={() => setCalibratingId(null)}
              className="rounded-xl border border-[#CBE0F7] px-3 py-1.5 text-[12px] text-[#556985]"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {loading && !data ? (
        <div className="kh-glass-card flex flex-col items-center justify-center rounded-[24px] py-20 text-[#556985]">
          <Loader2 className="h-6 w-6 animate-spin text-[#2271D6]" />
          <div className="mt-2.5 text-[13px]">正在同步周期与官方活动...</div>
        </div>
      ) : data ? (
        <>
          {/* Row 1: 4 列周期挑战（逆境深塔深蓝主卡 + 冥歌海墟 + 终焉矩阵 + 千道门扉的异想） */}
          <section className="grid shrink-0 grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-4">
            {data.endgame_cycles.slice(0, 4).map((cycle, idx) => (
              <CycleDial
                key={cycle.id}
                cycle={cycle}
                nowUnix={nowUnix}
                dark={idx === 0}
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

          {/* Row 2: 2 列卡片内滑动列表（占满整页剩余高度，绝不触发整页滚动，临期优先） */}
          <section className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
            {/* 左：当期卡池 */}
            <div className="gsap-reveal kh-glass-card flex min-h-0 flex-col rounded-[22px] p-5">
              <div className="flex shrink-0 items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] font-semibold tracking-[0.15em] text-[#8396B0]">
                    CONVENE BANNERS
                  </div>
                  <h2 className="mt-0.5 text-[16px] font-bold text-[#0F1F38]">
                    当期卡池
                  </h2>
                </div>
                <span className="text-[12px] font-semibold text-[#2271D6]">
                  共 {sortedBanners.length} 个 · 临期优先
                </span>
              </div>

              <div className="kh-card-scroll mt-3 min-h-0 flex-1 divide-y divide-[#EAF2FA] overflow-y-auto pr-1.5">
                {sortedBanners.length === 0 ? (
                  <div className="py-12 text-center text-[13px] text-[#8396B0]">
                    暂无当期卡池信息
                  </div>
                ) : (
                  sortedBanners.map((b) => {
                    const ended = b.end_unix > 0 && b.end_unix <= nowUnix;
                    const urgent =
                      b.end_unix > nowUnix && b.end_unix - nowUnix <= 5 * 86400;
                    const pct = remainingPct(b.start_unix, b.end_unix, nowUnix);
                    const tag = ended
                      ? { text: "已结束", cls: "bg-[#F1F5FA] text-[#8A9BB2]" }
                      : urgent
                        ? { text: "即将结束", cls: "bg-[#FFF3DC] text-[#A86910]" }
                        : b.category.includes("reverb")
                          ? { text: "复刻", cls: "bg-[#E6F7F0] text-[#17875C]" }
                          : b.category.includes("weapon")
                            ? { text: "专武", cls: "bg-[#E9F5FF] text-[#1474C4]" }
                            : b.end_unix === 0
                              ? { text: "常驻", cls: "bg-[#F1F5FA] text-[#6B819E]" }
                              : { text: "UP", cls: "bg-[#E8F3FF] text-[#1E68C8]" };

                    return (
                      <div
                        key={b.id}
                        className={`flex items-center gap-3.5 py-3 ${
                          ended ? "opacity-50" : ""
                        }`}
                      >
                        {b.icon_urls?.[0] ? (
                          <img
                            src={b.icon_urls[0]}
                            alt={b.title}
                            className="h-11 w-11 shrink-0 rounded-xl border border-[#DCEBFA] object-cover"
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2A7CE0] to-[#6BC8FA] text-white">
                            <Sparkles className="h-5 w-5" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13.5px] font-bold text-[#0F1F38]">
                            {b.five_stars.length > 0
                              ? `${b.five_stars.join(" / ")} · ${b.title}`
                              : b.title}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-[#7D94B2]">
                            {shortSpan(b.start_time, b.end_time)}
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tag.cls}`}
                        >
                          {tag.text}
                        </span>

                        <div className="hidden w-20 sm:block">
                          <div className="h-[5px] w-full overflow-hidden rounded-full bg-[#E5EFF8]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${pct}%`,
                                background: urgent
                                  ? "linear-gradient(90deg, #E89635, #F5BC56)"
                                  : "linear-gradient(90deg, #2578DF, #51C2FA)",
                              }}
                            />
                          </div>
                        </div>

                        <div
                          className={`w-12 shrink-0 text-right font-mono text-[12.5px] font-bold ${
                            urgent ? "text-[#B56E0C]" : "text-[#0F1F38]"
                          }`}
                        >
                          {fmtShortRemain(b.end_unix, b.start_unix, nowUnix)}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* 右：官方活动 */}
            <div className="gsap-reveal kh-glass-card flex min-h-0 flex-col rounded-[22px] p-5">
              <div className="flex shrink-0 items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] font-semibold tracking-[0.15em] text-[#8396B0]">
                    OFFICIAL EVENTS
                  </div>
                  <h2 className="mt-0.5 text-[16px] font-bold text-[#0F1F38]">
                    官方活动
                  </h2>
                </div>
                <span className="text-[12px] font-semibold text-[#2271D6]">
                  共 {sortedEvents.length} 项 · 临期优先
                </span>
              </div>

              <div className="kh-card-scroll mt-3 min-h-0 flex-1 divide-y divide-[#EAF2FA] overflow-y-auto pr-1.5">
                {sortedEvents.length === 0 ? (
                  <div className="py-12 text-center text-[13px] text-[#8396B0]">
                    暂无官方活动数据
                  </div>
                ) : (
                  sortedEvents.map((ev) => {
                    const ended = ev.end_unix > 0 && ev.end_unix <= nowUnix;
                    const urgent =
                      ev.end_unix > nowUnix && ev.end_unix - nowUnix <= 5 * 86400;
                    const upcoming = ev.start_unix > nowUnix;
                    const pct = remainingPct(ev.start_unix, ev.end_unix, nowUnix);
                    const badge = ended
                      ? { text: "已结束", cls: "bg-[#F1F5FA] text-[#8A9BB2]" }
                      : urgent
                        ? { text: "即将结束", cls: "bg-[#FFF3DC] text-[#A86910]" }
                        : upcoming
                          ? { text: "即将开启", cls: "bg-[#E6F7F0] text-[#17875C]" }
                          : { text: "进行中", cls: "bg-[#E8F3FF] text-[#1E68C8]" };

                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => handleOpenEventDetail(ev)}
                        className={`flex w-full items-center gap-3.5 py-3 text-left transition hover:bg-[#F4F9FF] ${
                          ended ? "opacity-50" : ""
                        }`}
                      >
                        {ev.image_url ? (
                          <img
                            src={ev.image_url}
                            alt={ev.title}
                            className="h-11 w-11 shrink-0 rounded-xl border border-[#DCEBFA] object-cover"
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1C498A] to-[#46A8EE] text-white">
                            <Sparkles className="h-5 w-5" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13.5px] font-bold text-[#0F1F38]">
                            {ev.title}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-[#7D94B2]">
                            {shortSpan(ev.start_time, ev.end_time)}
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                        >
                          {badge.text}
                        </span>

                        <div className="hidden w-20 sm:block">
                          <div className="h-[5px] w-full overflow-hidden rounded-full bg-[#E5EFF8]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${pct}%`,
                                background: urgent
                                  ? "linear-gradient(90deg, #E89635, #F5BC56)"
                                  : "linear-gradient(90deg, #2578DF, #51C2FA)",
                              }}
                            />
                          </div>
                        </div>

                        <div
                          className={`w-12 shrink-0 text-right font-mono text-[12.5px] font-bold ${
                            urgent ? "text-[#B56E0C]" : "text-[#0F1F38]"
                          }`}
                        >
                          {fmtShortRemain(ev.end_unix, ev.start_unix, nowUnix)}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </section>
        </>
      ) : null}

      {showPoster && ver?.calendar_image_url && (
        <CalendarPosterModal
          imageUrl={ver.calendar_image_url}
          onClose={() => setShowPoster(false)}
        />
      )}

      <VersionResourcesModal
        open={showResources}
        currentVersionCode={ver?.version_code}
        currentVersionName={ver?.version_name}
        onClose={() => setShowResources(false)}
      />

      {activeEventModal && (
        <WikiEventModal
          modal={activeEventModal}
          onClose={() => setActiveEventModal(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingComplete)}
        title="确认完成周期挑战"
        description={
          pendingComplete ? (
            <>
              确认将账号{" "}
              <strong className="text-[#0E2240]">
                「{pendingComplete.accountLabel}」
              </strong>{" "}
              的{" "}
              <strong className="text-[#1D6FD6]">
                「{pendingComplete.cycleName}」
              </strong>{" "}
              标记为本期已完成吗？
            </>
          ) : null
        }
        hint="确认后该账号标签将立即隐藏，并在下个周期重置后自动恢复展示。"
        confirmText="确认完成"
        onCancel={() => setPendingComplete(null)}
        onConfirm={() => {
          if (pendingComplete) {
            handleToggleDone(
              pendingComplete.cycleKey,
              pendingComplete.accountKey
            );
            setPendingComplete(null);
          }
        }}
      />
    </div>
  );
}
