import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CheckCircle2, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import NoticeBanner from "../../components/common/NoticeBanner";
import {
  Badge,
  BigNumber,
  EmptyState,
  HeroWidget,
  IOS,
  PageHeader,
  PillButton,
  Progress,
  RoleAvatar,
  TINT,
  TintWidget,
  Widget,
  WidgetHeader,
  type Tone,
} from "../../components/ui/ios";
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

const CYCLE_TONES: Tone[] = ["blue", "orange", "green"];

/** 卡池/活动缩略图：数据自带图标直接用，否则首字兜底 */
function ThumbAvatar({ src, name, size = 44 }: { src?: string; name: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) {
    return (
      <img
        src={src}
        alt={name}
        title={name}
        loading="lazy"
        draggable={false}
        onError={() => setBroken(true)}
        className="shrink-0 rounded-full bg-[#E9EEF5] object-cover object-top"
        style={{ width: size, height: size }}
      />
    );
  }
  return <RoleAvatar name={name} size={size} />;
}

function PgrCycleCard({
  cycle,
  nowUnix,
  tone,
  accounts,
  onRequestComplete,
  onUndoDone,
}: {
  cycle: PgrEndgameCycle;
  nowUnix: number;
  tone: Tone;
  accounts: { key: string; label: string }[];
  onRequestComplete: (
    cycleKey: string,
    cycleName: string,
    uid: string,
    accountLabel: string
  ) => void;
  onUndoDone: (cycleKey: string, uid: string) => void;
}) {
  const t = TINT[tone];
  const rem = splitRemaining(cycle.end_unix, nowUnix);
  const total = Math.max(86400, cycle.end_unix - cycle.start_unix);
  const elapsedRatio = Math.min(1, Math.max(0, 1 - rem.diff / total));
  const doneSet = new Set(cycle.completed_accounts);
  const pendingAccounts = accounts.filter((a) => !doneSet.has(a.key));
  const doneCount = accounts.length - pendingAccounts.length;
  const lastDoneKey = [...cycle.completed_accounts]
    .reverse()
    .find((k) => accounts.some((a) => a.key === k));

  return (
    <TintWidget tone={tone} className="flex min-w-0 flex-col p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-bold" style={{ color: t.ink }}>
            {cycle.name}
          </div>
          {cycle.subtitle && (
            <div className="mt-0.5 truncate text-[12px]" style={{ color: t.label }}>
              {cycle.subtitle}
            </div>
          )}
        </div>
        {cycle.buff_title && (
          <span
            className="max-w-[45%] shrink-0 truncate rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold"
            style={{ color: t.label }}
            title={cycle.buff_title}
          >
            {cycle.buff_title}
          </span>
        )}
      </div>

      <div className="mt-3 flex items-end justify-between gap-2">
        <div className="flex items-baseline gap-1.5" style={{ color: t.ink }}>
          <BigNumber value={rem.days} unit="天" size={36} />
          <BigNumber value={rem.hours} unit="时" size={20} />
        </div>
        {cycle.boss_icons && cycle.boss_icons.length > 0 && (
          <div className="flex -space-x-2">
            {cycle.boss_icons.slice(0, 4).map((b, i) => (
              <img
                key={`${b.entry_id}-${i}`}
                src={b.img_url}
                alt={b.tier}
                title={b.tier}
                className="h-8 w-8 rounded-full bg-white object-cover ring-2 ring-white"
              />
            ))}
          </div>
        )}
      </div>
      <Progress
        className="mt-2.5"
        value={elapsedRatio}
        height={5}
        color={t.label}
        track="rgba(255,255,255,0.85)"
      />

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {pendingAccounts.length > 0 ? (
          pendingAccounts.map((acc) => (
            <button
              key={acc.key}
              type="button"
              onClick={() =>
                onRequestComplete(cycle.cycle_key, cycle.name, acc.key, acc.label)
              }
              title={`标记「${acc.label}」本期已完成`}
              className="inline-flex max-w-[140px] items-center rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold transition-colors hover:bg-white/70"
              style={{ color: t.ink }}
            >
              <span className="truncate">{acc.label}</span>
            </button>
          ))
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#34C759] px-2.5 py-1 text-[12px] font-semibold text-white">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span className="kh-num">
              已完成 {doneCount}/{accounts.length}
            </span>
          </span>
        )}
        {lastDoneKey && (
          <button
            type="button"
            onClick={() => onUndoDone(cycle.cycle_key, lastDoneKey)}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/70 transition-colors hover:bg-white"
            style={{ color: t.label }}
            title="撤销最近一次完成"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        )}
      </div>
    </TintWidget>
  );
}

/**
 * 战双帕弥什「周期与活动」合并页（iOS 小组件 · 卡片内滚动 · 临期优先）
 */
export default function PgrCalendarPage() {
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

  const verStart = data?.snapshot.version_start_unix || 0;
  const verEnd = data?.snapshot.version_end_unix || 0;
  const verRem = splitRemaining(verEnd, nowUnix);
  const verRatio =
    verEnd > verStart && verStart > 0
      ? Math.min(1, Math.max(0, (nowUnix - verStart) / (verEnd - verStart)))
      : 0;

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col">
      <PageHeader
        sub="战双帕弥什 · 临期优先"
        title="周期与活动"
        className="shrink-0"
        actions={
          <PillButton
            variant="primary"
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
        }
      />

      {notice && (
        <div className="mb-4 shrink-0">
          <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      {loading && !data ? (
        <Widget className="flex flex-col items-center justify-center py-20 text-[#8E8E93]">
          <Loader2 className="h-6 w-6 animate-spin text-[#007AFF]" />
          <div className="mt-2.5 text-[13px]">正在同步官方 Wiki…</div>
        </Widget>
      ) : data ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          {/* 第一行：当前版本主卡 + 高难周期色卡 */}
          <section className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-4">
            <HeroWidget tone="purple" className="flex min-w-0 flex-col p-5">
              <WidgetHeader label="当前版本" onHero />
              <div className="mt-1 truncate text-[17px] font-bold" title={data.snapshot.version_title}>
                {(data.snapshot.version_title || "当前版本").replace(/【|】/g, "")}
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <BigNumber value={verRem.days} unit="天" size={36} />
                <BigNumber value={verRem.hours} unit="时" size={20} />
              </div>
              <Progress
                className="mt-2.5"
                value={verRatio}
                height={5}
                color="#FFFFFF"
                track="rgba(255,255,255,0.25)"
              />
              <div className="kh-num mt-2 flex justify-between text-[12px] text-white/75">
                <span>{shortDateOnly(data.snapshot.version_start).replace(/^\d{4}-/, "") || "--"}</span>
                <span>{shortDateOnly(data.snapshot.version_end).replace(/^\d{4}-/, "") || "--"}</span>
              </div>
              <div className="mt-auto grid grid-cols-2 gap-2 pt-3">
                <div className="rounded-[14px] bg-white/15 px-3 py-2">
                  <div className="text-[11px] text-white/75">卡池</div>
                  <div className="kh-num text-[17px] font-bold">{sortedBanners.length}</div>
                </div>
                <div className="rounded-[14px] bg-white/15 px-3 py-2">
                  <div className="text-[11px] text-white/75">活动</div>
                  <div className="kh-num text-[17px] font-bold">{sortedEvents.length}</div>
                </div>
              </div>
            </HeroWidget>

            {data.endgame_cycles.slice(0, 3).map((cycle, idx) => (
              <PgrCycleCard
                key={cycle.id}
                cycle={cycle}
                nowUnix={nowUnix}
                tone={CYCLE_TONES[idx % CYCLE_TONES.length]}
                accounts={checklistAccounts}
                onRequestComplete={(cycleKey, cycleName, uid, accountLabel) =>
                  setPendingComplete({ cycleKey, cycleName, uid, accountLabel })
                }
                onUndoDone={handleToggleDone}
              />
            ))}
          </section>

          {/* 第二行：卡池 + 活动（卡片内滚动，临期优先） */}
          <section className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
            <Widget className="flex min-h-0 flex-col p-5">
              <WidgetHeader
                className="shrink-0"
                label={<span className="text-[17px] font-bold text-black">当期研发池</span>}
                right={<span className="kh-num">{sortedBanners.length} 个</span>}
              />
              <div className="kh-card-scroll -mr-2 mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-2">
                {sortedBanners.length === 0 && <EmptyState title="暂无卡池" />}
                {sortedBanners.map((b) => {
                  const ended = b.end_unix > 0 && b.end_unix <= nowUnix;
                  const urgent =
                    b.end_unix > nowUnix && b.end_unix - nowUnix <= 5 * 86400;
                  return (
                    <div
                      key={b.id}
                      className={`flex items-center gap-3 rounded-[18px] bg-[#F5F6F9] px-3 py-2.5 ${
                        ended ? "opacity-50" : ""
                      }`}
                    >
                      <ThumbAvatar src={b.images?.[0]} name={b.title} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-semibold text-black">
                          {b.title}
                        </div>
                        <div className="kh-num mt-0.5 truncate text-[12px] text-[#8E8E93]">
                          {shortSpan(b.start_time, b.end_time)}
                        </div>
                      </div>
                      <Badge tone={b.category === "arrival_70" ? "purple" : "blue"}>
                        {b.category === "arrival_70" ? "70% UP" : "100% UP"}
                      </Badge>
                      <div
                        className="kh-num w-12 shrink-0 text-right text-[15px] font-bold"
                        style={{ color: urgent ? IOS.orange : "#000" }}
                      >
                        {fmtShortRemain(b.end_unix, b.start_unix, nowUnix)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Widget>

            <Widget className="flex min-h-0 flex-col p-5">
              <WidgetHeader
                className="shrink-0"
                label={<span className="text-[17px] font-bold text-black">官方活动</span>}
                right={<span className="kh-num">{sortedEvents.length} 项</span>}
              />
              <div className="kh-card-scroll -mr-2 mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-2">
                {sortedEvents.length === 0 && <EmptyState title="暂无活动" />}
                {sortedEvents.map((ev) => {
                  const ended = ev.end_unix > 0 && ev.end_unix <= nowUnix;
                  const upcoming = ev.start_unix > nowUnix;
                  const urgent =
                    !upcoming && ev.end_unix > nowUnix && ev.end_unix - nowUnix <= 5 * 86400;
                  const pct = remainingPct(ev.start_unix, ev.end_unix, nowUnix);
                  const color = ended
                    ? IOS.gray2
                    : upcoming
                      ? IOS.purple
                      : urgent
                        ? IOS.orange
                        : IOS.blue;
                  const status: { text: string; tone: Tone } = ended
                    ? { text: "已结束", tone: "gray" }
                    : upcoming
                      ? { text: "未开始", tone: "purple" }
                      : urgent
                        ? { text: "将结束", tone: "orange" }
                        : { text: "进行中", tone: "blue" };
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => handleOpenEvent(ev)}
                      className={`flex w-full items-center gap-3 rounded-[18px] bg-[#F5F6F9] px-3 py-2.5 text-left transition-colors hover:bg-[#EDEFF3] ${
                        ended ? "opacity-50" : ""
                      }`}
                    >
                      <span
                        className="h-9 w-1 shrink-0 rounded-full"
                        style={{ background: color }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-semibold text-black">
                          {ev.title}
                        </div>
                        <div className="kh-num mt-0.5 truncate text-[12px] text-[#8E8E93]">
                          {shortSpan(ev.start_time, ev.end_time)}
                        </div>
                      </div>
                      <Progress
                        className="hidden w-16 shrink-0 sm:block"
                        value={pct / 100}
                        height={5}
                        color={color}
                      />
                      <Badge tone={status.tone}>{status.text}</Badge>
                      <div
                        className="kh-num w-12 shrink-0 text-right text-[15px] font-bold"
                        style={{ color: urgent ? IOS.orange : "#000" }}
                      >
                        {fmtShortRemain(ev.end_unix, ev.start_unix, nowUnix)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </Widget>
          </section>
        </div>
      ) : (
        <Widget>
          <EmptyState
            title="暂无数据"
            action={
              <PillButton variant="primary" onClick={() => loadData(true)}>
                重新同步
              </PillButton>
            }
          />
        </Widget>
      )}

      {activeModal && (
        <WikiEventModal
          modal={activeModal}
          onClose={() => setActiveModal(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingComplete)}
        title="确认完成周期"
        description={
          pendingComplete ? (
            <>
              将{" "}
              <strong className="text-black">
                「{pendingComplete.accountLabel}」
              </strong>{" "}
              的{" "}
              <strong className="text-[#007AFF]">
                「{pendingComplete.cycleName}」
              </strong>{" "}
              标记为本期已完成？
            </>
          ) : null
        }
        hint="该账号标签会隐藏，下期重置后自动恢复。"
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
