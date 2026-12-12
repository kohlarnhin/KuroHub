import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import NoticeBanner from "../../components/common/NoticeBanner";
import { useGsapStagger } from "../../hooks/useGsapReveal";
import type {
  BannerNotice,
  CalendarEvent,
  PgrBannerItem,
  PgrCalendarResponse,
  PgrEndgameCycle,
  PgrEventItem,
  SavedPgrAccount,
  WikiEventDetail,
} from "../../types";
import { shortDateOnly } from "../../utils/format";
import {
  WikiEventModal,
  type EventModalState,
} from "../calendar/WikiEventModal";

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
    if (item.end_unix > nowUnix && item.start_unix <= nowUnix) {
      return { group: 0, key: item.end_unix - nowUnix };
    }
    if (item.end_unix > nowUnix) {
      return { group: 1, key: item.end_unix - nowUnix };
    }
    if (item.end_unix === 0) {
      return { group: 2, key: Number.MAX_SAFE_INTEGER };
    }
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

function pgrCycleEnglish(id: string): string {
  if (id === "ppc") return "PHANTOM PAIN CAGE";
  if (id === "warzone") return "WAR ZONE";
  if (id === "clash") return "CLASH REFLECTION";
  return "NORMAN REVIVAL";
}

function PgrCycleCard({
  cycle,
  nowUnix,
  dark,
  accounts,
  onRequestComplete,
  onUndoDone,
}: {
  cycle: PgrEndgameCycle;
  nowUnix: number;
  dark: boolean;
  accounts: { key: string; label: string }[];
  onRequestComplete: (
    cycleKey: string,
    cycleName: string,
    uid: string,
    accountLabel: string
  ) => void;
  onUndoDone: (cycleKey: string, uid: string) => void;
}) {
  const rem = splitRemaining(cycle.end_unix, nowUnix);
  const total = Math.max(86400, cycle.end_unix - cycle.start_unix);
  const ratio = Math.min(0.96, Math.max(0.08, rem.diff / total));
  const r = 42;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - ratio);
  const doneSet = new Set(cycle.completed_accounts);
  const pendingAccounts = accounts.filter((a) => !doneSet.has(a.key));
  const doneCount = accounts.length - pendingAccounts.length;
  const lastDoneKey = [...cycle.completed_accounts]
    .reverse()
    .find((k) => accounts.some((a) => a.key === k));

  return (
    <div
      className={`gsap-reveal flex flex-col justify-between rounded-[22px] p-5 text-[#0F1F38] ${
        dark ? "kh-glass-accent" : "kh-glass-card"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div
            className={`font-mono text-[10px] font-semibold tracking-[0.15em] ${
              dark ? "text-[#4C7EB8]" : "text-[#8396B0]"
            }`}
          >
            {pgrCycleEnglish(cycle.id)}
          </div>
          <h2 className="mt-0.5 text-[17px] font-bold text-[#0F1F38]">
            {cycle.name}
          </h2>
        </div>

        {cycle.buff_title && (
          <span className="rounded-full border border-[#C6E1FA] bg-white/90 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#1E68C8]">
            {cycle.buff_title}
          </span>
        )}
      </div>

      <div className="mt-3.5 flex items-center gap-5">
        <div className="relative h-[98px] w-[98px] shrink-0">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 104 104">
            <circle
              cx="52"
              cy="52"
              r={r}
              fill="none"
              stroke={dark ? "#D6E8FA" : "#E6EFF8"}
              strokeWidth="8.5"
            />
            <circle
              cx="52"
              cy="52"
              r={r}
              fill="none"
              stroke={dark ? "#1E6FD6" : "#2D8EEB"}
              strokeWidth="8.5"
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={offset}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-[25px] font-bold leading-none text-[#0F1F38]">
              {rem.days}
            </span>
            <span className="mt-1 font-mono text-[10px] text-[#7D94B2]">
              天 {rem.hours} 时
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="truncate text-[11.5px] text-[#6B819E]">
            {cycle.subtitle}
          </div>

          {cycle.boss_icons && cycle.boss_icons.length > 0 && (
            <div className="flex items-center gap-1.5">
              {cycle.boss_icons.slice(0, 5).map((b, i) => (
                <img
                  key={`${b.entry_id}-${i}`}
                  src={b.img_url}
                  alt={b.tier}
                  title={b.tier}
                  className="h-7 w-7 rounded-lg border border-[#D4E6FA] object-cover"
                />
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {pendingAccounts.length > 0 ? (
              pendingAccounts.map((acc) => (
                <button
                  key={acc.key}
                  type="button"
                  onClick={() =>
                    onRequestComplete(cycle.cycle_key, cycle.name, acc.key, acc.label)
                  }
                  title={`点击标记「${acc.label}」本期已完成`}
                  className="inline-flex items-center rounded-full border border-[#CBE0F7] bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-[#4C6484] transition hover:border-[#1F74DC] hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
                >
                  <span>{acc.label}</span>
                </button>
              ))
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#CBEBD9] bg-[#EFFBF4] px-2.5 py-0.5 text-[11px] font-semibold text-[#168A5B]">
                <CheckCircle2 className="h-3 w-3 shrink-0" />
                <span>本期已完成 ({doneCount}/{accounts.length})</span>
              </span>
            )}
            {lastDoneKey && (
              <button
                type="button"
                onClick={() => onUndoDone(cycle.cycle_key, lastDoneKey)}
                className="rounded-full p-1 text-[#8BA4C2] transition hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
                title="误点？撤销最近一次完成"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 战双帕弥什「周期与活动」合并页（统一守岸星海风格 + 卡片内滚动 + 临期优先）
 */
export default function PgrCalendarPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<PgrCalendarResponse | null>(null);
  const [accounts, setAccounts] = useState<SavedPgrAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeModal, setActiveModal] = useState<EventModalState | null>(null);
  const [detailCache, setDetailCache] = useState<
    Record<string, WikiEventDetail>
  >({});
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [pendingComplete, setPendingComplete] = useState<{
    cycleKey: string;
    cycleName: string;
    uid: string;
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
      const [cal, accs] = await Promise.all([
        invoke<PgrCalendarResponse>("get_pgr_calendar", { forceRefresh }),
        invoke<SavedPgrAccount[]>("get_pgr_accounts").catch(() => []),
      ]);
      setData(cal);
      setAccounts(accs);
      if (cal.fetch_warning) {
        setNotice({ type: "info", text: cal.fetch_warning });
      } else if (forceRefresh) {
        setNotice({
          type: "ok",
          text: `已同步战双官方 Wiki 最新数据：${cal.snapshot.version_title || "当前版本"}`,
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
    if (accounts.length > 0) {
      return accounts.map((a) => ({
        key: a.uid,
        label: a.alias.trim() || a.role_name.trim() || `UID ${a.uid.slice(-4)}`,
      }));
    }
    return [{ key: "default_cmd", label: "主指挥官" }];
  }, [accounts]);

  const sortedBanners = useMemo<PgrBannerItem[]>(
    () => sortByShortestRemaining(data?.snapshot.banners || [], nowUnix),
    [data, nowUnix]
  );

  const sortedEvents = useMemo<PgrEventItem[]>(
    () => sortByShortestRemaining(data?.snapshot.events || [], nowUnix),
    [data, nowUnix]
  );

  const handleToggleDone = async (cycleKey: string, uid: string) => {
    try {
      const updated = await invoke<string[]>("toggle_pgr_endgame_completion", {
        cycleKey,
        accountKey: uid,
      });
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          endgame_cycles: prev.endgame_cycles.map((c) =>
            c.cycle_key === cycleKey ? { ...c, completed_accounts: updated } : c
          ),
        };
      });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleOpenEvent = async (ev: PgrEventItem) => {
    const eid = (ev.wiki_entry_id || "").trim();
    if (!eid) {
      if (ev.link_url) {
        invoke("open_external_url", { url: ev.link_url }).catch(() => {});
      }
      return;
    }
    const compatEv: CalendarEvent = {
      id: ev.id,
      title: ev.title,
      category: "event",
      start_time: ev.start_time,
      end_time: ev.end_time,
      start_unix: ev.start_unix,
      end_unix: ev.end_unix,
      image_url: ev.image_url,
      link_url: ev.link_url,
      wiki_entry_id: ev.wiki_entry_id,
    };
    const cached = detailCache[eid];
    if (cached) {
      setActiveModal({ ev: compatEv, detail: cached, loading: false, error: null });
      return;
    }
    setActiveModal({ ev: compatEv, detail: null, loading: true, error: null });
    try {
      const detail = await invoke<WikiEventDetail>("get_wiki_event_detail", {
        entryId: eid,
        wikiType: "2",
      });
      setDetailCache((prev) => ({ ...prev, [eid]: detail }));
      setActiveModal({ ev: compatEv, detail, loading: false, error: null });
    } catch (err) {
      setActiveModal({
        ev: compatEv,
        detail: null,
        loading: false,
        error: String(err),
      });
    }
  };

  return (
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-4"
    >
      <section className="gsap-reveal flex shrink-0 flex-wrap items-end justify-between gap-3 pt-1">
        <div>
          <div className="font-mono text-[10.5px] font-semibold tracking-[0.24em] text-[#6A88AC]">
            CYCLE MONITOR · PGR EVENTS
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
              ? `${data.snapshot.version_title || "当前版本"} · ${sortedBanners.length} 个研发卡池 · ${sortedEvents.length} 项官方活动 · 剩余时间越短越靠前`
              : "正在同步战双帕弥什官方 Wiki 周期与活动..."}
          </p>
        </div>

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
      </section>

      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      {loading && !data ? (
        <div className="kh-glass-card flex flex-col items-center justify-center rounded-[24px] py-20 text-[#556985]">
          <Loader2 className="h-6 w-6 animate-spin text-[#2271D6]" />
          <div className="mt-2.5 text-[13px]">正在同步战双官方 Wiki 数据...</div>
        </div>
      ) : data ? (
        <>
          {/* Row 1: 战双高难周期（最多 3 列，第 1 张幻痛囚笼深蓝主卡） */}
          <section className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-3">
            {data.endgame_cycles.slice(0, 3).map((cycle, idx) => (
              <PgrCycleCard
                key={cycle.id}
                cycle={cycle}
                nowUnix={nowUnix}
                dark={idx === 0}
                accounts={checklistAccounts}
                onRequestComplete={(cycleKey, cycleName, uid, accountLabel) =>
                  setPendingComplete({ cycleKey, cycleName, uid, accountLabel })
                }
                onUndoDone={handleToggleDone}
              />
            ))}
          </section>

          {/* Row 2: 2 列卡片内滚动列表（占满整页剩余高度，临期优先） */}
          <section className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="gsap-reveal kh-glass-card flex min-h-0 flex-col rounded-[22px] p-5">
              <div className="flex shrink-0 items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] font-semibold tracking-[0.15em] text-[#8396B0]">
                    RESEARCH BANNERS
                  </div>
                  <h2 className="mt-0.5 text-[16px] font-bold text-[#0F1F38]">
                    当期研发卡池
                  </h2>
                </div>
                <span className="text-[12px] font-semibold text-[#2271D6]">
                  共 {sortedBanners.length} 个 · 临期优先
                </span>
              </div>

              <div className="kh-card-scroll mt-3 min-h-0 flex-1 divide-y divide-[#EAF2FA] overflow-y-auto pr-1.5">
                {sortedBanners.map((b) => {
                  const ended = b.end_unix > 0 && b.end_unix <= nowUnix;
                  const urgent =
                    b.end_unix > nowUnix && b.end_unix - nowUnix <= 5 * 86400;
                  const pct = remainingPct(b.start_unix, b.end_unix, nowUnix);
                  return (
                    <div
                      key={b.id}
                      className={`flex items-center gap-3.5 py-3 ${
                        ended ? "opacity-50" : ""
                      }`}
                    >
                      {b.images?.[0] ? (
                        <img
                          src={b.images[0]}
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
                          {b.title}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#7D94B2]">
                          {shortSpan(b.start_time, b.end_time)}
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          urgent
                            ? "bg-[#FFF3DC] text-[#A86910]"
                            : "bg-[#E8F3FF] text-[#1E68C8]"
                        }`}
                      >
                        {b.category === "arrival_70" ? "70% UP" : "100% UP"}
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
                })}
              </div>
            </div>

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
                {sortedEvents.map((ev) => {
                  const ended = ev.end_unix > 0 && ev.end_unix <= nowUnix;
                  const urgent =
                    ev.end_unix > nowUnix && ev.end_unix - nowUnix <= 5 * 86400;
                  const pct = remainingPct(ev.start_unix, ev.end_unix, nowUnix);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => handleOpenEvent(ev)}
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
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          ended
                            ? "bg-[#F1F5FA] text-[#8A9BB2]"
                            : urgent
                              ? "bg-[#FFF3DC] text-[#A86910]"
                              : "bg-[#E8F3FF] text-[#1E68C8]"
                        }`}
                      >
                        {ended ? "已结束" : urgent ? "即将结束" : "进行中"}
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
                })}
              </div>
            </div>
          </section>
        </>
      ) : null}

      {activeModal && (
        <WikiEventModal
          modal={activeModal}
          onClose={() => setActiveModal(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingComplete)}
        title="确认完成周期挑战"
        description={
          pendingComplete ? (
            <>
              确认将指挥官{" "}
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
            handleToggleDone(pendingComplete.cycleKey, pendingComplete.uid);
            setPendingComplete(null);
          }
        }}
      />
    </div>
  );
}
