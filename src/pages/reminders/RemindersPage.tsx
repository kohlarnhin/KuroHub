import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Bell, BellRing, Check, Flame, Loader2, MonitorSmartphone, Send, Swords } from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import {
  Badge,
  BigNumber,
  EmptyState,
  HeroWidget,
  IOS,
  PageHeader,
  PillButton,
  Tile,
  Toggle,
  Widget,
  WidgetHeader,
} from "../../components/ui/ios";
import type {
  BannerNotice,
  PgrReminderSlot,
  PgrReminderStatusView,
} from "../../types";

function formatCountdown(targetUnix: number, nowUnix: number): string {
  const diff = Math.max(0, targetUnix - nowUnix);
  const hours = Math.floor(diff / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `剩 ${days}天 ${hours % 24}时`;
  }
  if (hours > 0) return `剩 ${hours}时 ${mins}分`;
  return `剩 ${Math.max(1, mins)}分钟`;
}

function formatClockNow(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function logKindBadge(kind: string) {
  if (kind === "warzone") return <Badge tone="blue">纷争战区</Badge>;
  if (kind === "clash") return <Badge tone="orange">历战映射</Badge>;
  return <Badge tone="green">通知测试</Badge>;
}

interface TimelineRuleCardProps {
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  description: React.ReactNode;
  enabled: boolean;
  isToday: boolean;
  hours: number[];
  slots: PgrReminderSlot[];
  fallbackLabel: string;
  nextRemindLabel: string;
  settleTitle: string;
  settleValue: string;
  nowUnix: number;
  disabled: boolean;
  onToggle: (next: boolean) => void;
}

function TimelineRuleCard({
  icon,
  iconBg,
  title,
  description,
  enabled,
  isToday,
  hours,
  slots,
  fallbackLabel,
  nextRemindLabel,
  settleTitle,
  settleValue,
  nowUnix,
  disabled,
  onToggle,
}: TimelineRuleCardProps) {
  return (
    <Widget className="flex flex-col !p-5">
      {/* 头部：图标 + 标题 + 开关 */}
      <div className="flex items-center gap-3.5">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] text-white"
          style={{ background: enabled ? iconBg : "#C7C7CC" }}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[17px] font-bold text-black">{title}</span>
            {enabled && isToday && <Badge tone="blue">今日生效</Badge>}
          </div>
          <div className="mt-0.5 truncate text-[12.5px] text-[#8E8E93]">{description}</div>
        </div>
        <Toggle
          label={`${title}开关`}
          checked={enabled}
          disabled={disabled}
          onChange={onToggle}
        />
      </div>

      {/* 下次提醒日 + 结算 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <Tile>
          <div className="text-[12px] text-[#8E8E93]">下次提醒日</div>
          <div className="kh-num mt-1 truncate text-[15px] font-bold text-black">{nextRemindLabel}</div>
        </Tile>
        <Tile>
          <div className="text-[12px] text-[#8E8E93]">{settleTitle}</div>
          <div className="kh-num mt-1 truncate text-[15px] font-bold text-black">{settleValue}</div>
        </Tile>
      </div>

      {/* 三个整点 */}
      <div className="mt-2.5 grid grid-cols-3 gap-2.5">
        {hours.map((h) => {
          const slot = slots.find((s) => s.hour === h);
          const state = !enabled
            ? "disabled"
            : !isToday || !slot
              ? "scheduled"
              : slot.status;

          const muted = state === "disabled" || state === "passed";
          const dot =
            state === "fired"
              ? IOS.green
              : state === "pending"
                ? IOS.blue
                : state === "scheduled"
                  ? "#AEAEB2"
                  : "#D1D1D6";

          const badge =
            state === "fired" ? (
              <Badge tone="green">已提醒</Badge>
            ) : state === "pending" ? (
              <Badge tone="blue">
                {slot ? formatCountdown(slot.fire_unix, nowUnix) : "今日待触发"}
              </Badge>
            ) : state === "passed" ? (
              <Badge tone="gray">今日已过</Badge>
            ) : state === "scheduled" ? (
              <Badge tone="gray">{fallbackLabel}</Badge>
            ) : (
              <Badge tone="gray">未开启</Badge>
            );

          return (
            <Tile
              key={h}
              className={`flex flex-col items-start ${state === "pending" ? "ring-2 ring-[#007AFF]" : ""}`}
            >
              <div className="flex w-full items-center justify-between">
                <span
                  className={`kh-num text-[22px] font-extrabold leading-none ${
                    muted ? "text-[#AEAEB2]" : "text-black"
                  }`}
                >
                  {h}:00
                </span>
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full text-white"
                  style={{ background: dot }}
                >
                  {state === "fired" && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
              </div>
              <div className="mt-2">{badge}</div>
            </Tile>
          );
        })}
      </div>
    </Widget>
  );
}

export default function RemindersPage() {
  const [status, setStatus] = useState<PgrReminderStatusView | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [nowUnix, setNowUnix] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const timer = window.setInterval(
      () => setNowUnix(Math.floor(Date.now() / 1000)),
      30_000
    );
    return () => window.clearInterval(timer);
  }, []);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const view = await invoke<PgrReminderStatusView>("get_pgr_reminder_status");
      setStatus(view);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
    let active = true;
    const unlistenPromise = listen<PgrReminderStatusView>(
      "pgr-reminders-updated",
      (ev) => {
        if (active) setStatus(ev.payload);
      }
    );
    return () => {
      active = false;
      unlistenPromise.then((fn) => fn());
    };
  }, [loadStatus]);


  const handleToggleRule = async (
    kind: "warzone" | "clash",
    nextEnabled: boolean
  ) => {
    setUpdating(true);
    setNotice(null);
    try {
      const view = await invoke<PgrReminderStatusView>(
        "update_pgr_reminder_rules",
        {
          warzoneEnabled: kind === "warzone" ? nextEnabled : null,
          clashEnabled: kind === "clash" ? nextEnabled : null,
        }
      );
      setStatus(view);
      const label = kind === "warzone" ? "纷争战区" : "历战映射";
      setNotice({
        type: "ok",
        text: nextEnabled
          ? `已开启「${label}」提醒，之后每天启动会按日期自动排程。`
          : `已关闭「${label}」提醒。`,
      });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setUpdating(false);
    }
  };

  const handleTestToast = async () => {
    setTesting(true);
    setNotice(null);
    try {
      const view = await invoke<PgrReminderStatusView>("send_test_pgr_reminder");
      setStatus(view);
      setNotice({
        type: "ok",
        text: "已发送测试提醒，请留意屏幕右下角的系统通知。",
      });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setTesting(false);
    }
  };

  const todaySlots = useMemo(() => status?.today_slots || [], [status]);

  const pendingSlots = useMemo(
    () =>
      todaySlots
        .filter((s) => s.status === "pending")
        .sort((a, b) => a.fire_unix - b.fire_unix),
    [todaySlots]
  );

  const nextPendingSlot = pendingSlots[0] || null;

  const warzoneSlots = useMemo(
    () => todaySlots.filter((s) => s.kind === "warzone"),
    [todaySlots]
  );

  const clashSlots = useMemo(
    () => todaySlots.filter((s) => s.kind === "clash"),
    [todaySlots]
  );

  const activeRulesCount =
    (status?.warzone_enabled ? 1 : 0) + (status?.clash_enabled ? 1 : 0);

  const nextEnabledRemindDate = useMemo(() => {
    if (!status) return "--";
    if (status.warzone_enabled && status.clash_enabled) {
      return `${status.next_warzone_date} / ${status.next_clash_remind_date}`;
    }
    if (status.warzone_enabled) return status.next_warzone_date;
    if (status.clash_enabled) return status.next_clash_remind_date;
    return "--";
  }, [status]);

  const recentLogs = status?.recent_logs || [];

  return (
    <div
      className="kh-card-scroll mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-4 overflow-y-auto pb-2"
    >
      <PageHeader
        className="shrink-0 !pb-1"
        sub="战双帕弥什 · 纷争战区与历战映射"
        title="到期提醒"
        actions={
          <>
            <span className="kh-num inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-[#3A3A3C] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              {status?.today || "--"} {status?.today_weekday_label || ""}
              <span className="text-[#C7C7CC]">|</span>
              <span className="text-[#007AFF]">{formatClockNow(nowUnix)}</span>
            </span>
            <PillButton
              onClick={handleTestToast}
              disabled={testing}
              icon={
                testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )
              }
            >
              测试提醒
            </PillButton>
          </>
        }
      />

      {notice && (
        <div className="shrink-0">
          <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      {/* 第一行：今日概览 */}
      <section className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-3">
        <HeroWidget tone="blue" className="flex items-center justify-between gap-3 !p-5">
          <div className="min-w-0">
            <WidgetHeader onHero label="今日待触发" />
            <BigNumber value={pendingSlots.length} unit="项" size={40} className="mt-1.5" />
            <div className="mt-2 truncate text-[12.5px] font-medium text-white/85">
              {nextPendingSlot
                ? `下一条 ${nextPendingSlot.name} ${nextPendingSlot.time_label} · ${formatCountdown(nextPendingSlot.fire_unix, nowUnix)}`
                : activeRulesCount === 0
                  ? "规则都未开启"
                  : "今日无待触发，下个提醒日自动排程"}
            </div>
          </div>
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/20">
            {pendingSlots.length > 0 ? <BellRing className="h-6 w-6" /> : <Bell className="h-6 w-6" />}
          </span>
        </HeroWidget>

        <Widget className="!p-5">
          <WidgetHeader label="已启用规则" />
          <BigNumber
            value={activeRulesCount}
            unit="/ 2"
            size={40}
            className="mt-1.5"
          />
          <div className="mt-2 flex items-center gap-3 text-[12.5px] font-medium text-[#3A3A3C]">
            {[
              { on: status?.warzone_enabled, label: "纷争战区" },
              { on: status?.clash_enabled, label: "历战映射" },
            ].map((r) => (
              <span key={r.label} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: r.on ? IOS.green : "#D1D1D6" }}
                />
                {r.label}
              </span>
            ))}
          </div>
        </Widget>

        <Widget className="flex items-center justify-between gap-3 !p-5">
          <div className="min-w-0">
            <WidgetHeader label="通知方式" />
            <div className="mt-2 text-[20px] font-bold text-black">Windows 桌面通知</div>
            <div className="mt-1.5 text-[12.5px] leading-snug text-[#8E8E93]">
              启动或跨天自动排程，后台隐藏时照常弹出
            </div>
          </div>
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#E8F8EC] text-[#1F9D45]">
            <MonitorSmartphone className="h-6 w-6" />
          </span>
        </Widget>
      </section>

      {/* 第二行：两条规则 */}
      <section className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <TimelineRuleCard
          icon={<Swords className="h-5 w-5" />}
          iconBg={IOS.blue}
          title="纷争战区"
          description="每周日 18:00 结算，15–17 点整点提醒"
          enabled={Boolean(status?.warzone_enabled)}
          isToday={Boolean(status?.warzone_is_today)}
          hours={[15, 16, 17]}
          slots={warzoneSlots}
          fallbackLabel="周日创建"
          nextRemindLabel={status?.next_warzone_date || "--"}
          settleTitle="每周结算"
          settleValue="周日 18:00"
          nowUnix={nowUnix}
          disabled={updating || loading}
          onToggle={(next) => handleToggleRule("warzone", next)}
        />

        <TimelineRuleCard
          icon={<Flame className="h-5 w-5" />}
          iconBg={IOS.orange}
          title="历战映射"
          description="每期 08:00 结束，前一天 20–22 点整点提醒"
          enabled={Boolean(status?.clash_enabled)}
          isToday={Boolean(status?.clash_is_today)}
          hours={[20, 21, 22]}
          slots={clashSlots}
          fallbackLabel="前一日创建"
          nextRemindLabel={status?.next_clash_remind_date || "--"}
          settleTitle="本期截止"
          settleValue={status?.clash_end_time || "--"}
          nowUnix={nowUnix}
          disabled={updating || loading}
          onToggle={(next) => handleToggleRule("clash", next)}
        />
      </section>

      {/* 第三行：今日队列 + 提醒记录 */}
      <section className="grid min-h-[260px] flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        <Widget className="flex min-h-0 flex-col !p-5 lg:col-span-5">
          <WidgetHeader label="今日提醒队列" right={`${todaySlots.length} 项`} />
          {todaySlots.length === 0 ? (
            <EmptyState
              className="flex-1"
              title={activeRulesCount === 0 ? "还没开启提醒" : "今日无需提醒"}
              hint={
                activeRulesCount === 0
                  ? "在上方打开任一规则即可自动排程"
                  : `下次提醒：${nextEnabledRemindDate}`
              }
            />
          ) : (
            <div className="kh-card-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {todaySlots.map((slot) => {
                const isPending = slot.status === "pending";
                const isFired = slot.status === "fired";
                return (
                  <Tile key={slot.slot_id} className="flex items-center gap-3 !py-2.5">
                    <span
                      className="kh-num shrink-0 rounded-full px-2.5 py-1 text-[13px] font-bold"
                      style={
                        isPending
                          ? { background: IOS.blue, color: "#fff" }
                          : isFired
                            ? { background: "#E8F8EC", color: "#1F9D45" }
                            : { background: "#E5E5EA", color: "#8E8E93" }
                      }
                    >
                      {slot.time_label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-semibold text-black">{slot.name}</div>
                      <div className="truncate text-[12px] text-[#8E8E93]">{slot.body}</div>
                    </div>
                    {isFired ? (
                      <Badge tone="green">已提醒</Badge>
                    ) : isPending ? (
                      <Badge tone="blue">{formatCountdown(slot.fire_unix, nowUnix)}</Badge>
                    ) : (
                      <Badge tone="gray">今日已过</Badge>
                    )}
                  </Tile>
                );
              })}
            </div>
          )}
        </Widget>

        <Widget className="flex min-h-0 flex-col !p-5 lg:col-span-7">
          <WidgetHeader label="最近提醒记录" right={`${recentLogs.length} 条`} />
          {recentLogs.length === 0 ? (
            <EmptyState
              className="flex-1"
              title="暂无提醒记录"
              hint="点右上角「测试提醒」预览通知效果"
            />
          ) : (
            <div className="kh-card-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {recentLogs.map((log, idx) => (
                <Tile key={`${log.time}-${idx}`} className="!py-2.5">
                  <div className="flex items-center gap-2">
                    {logKindBadge(log.kind)}
                    <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-black">
                      {log.title}
                    </span>
                    <span className="kh-num shrink-0 text-[12px] text-[#8E8E93]">{log.time}</span>
                  </div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[#6B6B70]">{log.body}</p>
                </Tile>
              ))}
            </div>
          )}
        </Widget>
      </section>
    </div>
  );
}
