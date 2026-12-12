import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Bell,
  BellRing,
  Calendar,
  CalendarClock,
  Check,
  Clock,
  Flame,
  Loader2,
  ScrollText,
  Send,
  ShieldCheck,
  Swords,
} from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import { useGsapStagger } from "../../hooks/useGsapReveal";
import type {
  BannerNotice,
  PgrReminderSlot,
  PgrReminderStatusView,
} from "../../types";

function RuleToggle({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition ${
        checked
          ? "border-[#B8D9FA] bg-[#EDF6FF] text-[#1764C6]"
          : "border-[#DCE8F6] bg-white text-[#7A91AD]"
      } ${disabled ? "opacity-50" : "cursor-pointer hover:border-[#8ABCF0]"}`}
      aria-pressed={checked}
    >
      <span
        className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full transition-colors ${
          checked ? "bg-[#1F74DC]" : "bg-[#D2E2F3]"
        }`}
      >
        <span
          className={`inline-block h-[14px] w-[14px] rounded-full bg-white shadow-sm transition-transform ${
            checked ? "translate-x-[16px]" : "translate-x-[2px]"
          }`}
        />
      </span>
      <span>{checked ? "已开启" : "已关闭"}</span>
    </button>
  );
}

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
  if (kind === "warzone") {
    return (
      <span className="rounded-md bg-[#EAF4FF] px-2 py-0.5 text-[10.5px] font-semibold text-[#1B68C9]">
        纷争战区
      </span>
    );
  }
  if (kind === "clash") {
    return (
      <span className="rounded-md bg-[#FFF4E5] px-2 py-0.5 text-[10.5px] font-semibold text-[#B46910]">
        历战映射
      </span>
    );
  }
  return (
    <span className="rounded-md bg-[#ECFBF3] px-2 py-0.5 text-[10.5px] font-semibold text-[#168A5B]">
      通知测试
    </span>
  );
}

interface TimelineRuleCardProps {
  icon: React.ReactNode;
  eyebrow: string;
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
  eyebrow,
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
    <div
      className={`gsap-reveal flex flex-col justify-between rounded-[22px] p-5 transition ${
        enabled
          ? "kh-glass-card ring-1 ring-[#2B88EB]/35"
          : "kh-glass-card"
      }`}
    >
      {/* 头部：图标 + 标题 + 胶囊开关 */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition ${
              enabled
                ? "border-[#B9DAFC] bg-gradient-to-br from-[#EAF4FF] to-[#D8ECFF] text-[#1D6FD6] shadow-[0_6px_16px_-8px_rgba(29,111,214,0.35)]"
                : "border-[#E0ECF8] bg-[#F5FAFF] text-[#7D97B8]"
            }`}
          >
            {icon}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-[#EAF4FF] px-2 py-0.5 text-[10.5px] font-semibold text-[#1B68C9]">
                战双帕弥什
              </span>
              <span className="truncate font-mono text-[10px] font-semibold tracking-[0.14em] text-[#7D94B2]">
                {eyebrow}
              </span>
            </div>
            <h2 className="mt-1 text-[18px] font-bold leading-tight text-[#0E2240]">
              {title}
            </h2>
            <p className="mt-1 text-[12px] leading-relaxed text-[#5B7290]">
              {description}
            </p>
          </div>
        </div>

        <RuleToggle checked={enabled} disabled={disabled} onChange={onToggle} />
      </div>

      {/* 中段：下次提醒日 + 结算时间 信息条 */}
      <div className="mt-3.5 grid grid-cols-2 gap-3 rounded-2xl border border-[#E1EEFB] bg-[#F6FAFF]/90 px-4 py-2.5">
        <div className="min-w-0">
          <div className="text-[10.5px] font-medium text-[#7A91AD]">
            下次提醒日
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[12.5px] font-bold text-[#0E2240]">
              {nextRemindLabel}
            </span>
            {isToday && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF4FF] px-2 py-0.5 text-[10px] font-semibold text-[#1B68C9]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#1F74DC]" />
                今日生效
              </span>
            )}
          </div>
        </div>
        <div className="min-w-0 border-l border-[#DCEAF9] pl-3">
          <div className="text-[10.5px] font-medium text-[#7A91AD]">
            {settleTitle}
          </div>
          <div className="mt-0.5 truncate font-mono text-[12.5px] font-semibold text-[#33527A]">
            {settleValue}
          </div>
        </div>
      </div>

      {/* 底部：三整点连接时间轴 */}
      <div className="relative mt-4 pt-1">
        {/* 连接横线 */}
        <div
          className="pointer-events-none absolute left-[16.6%] right-[16.6%] top-[13px] h-[2px] rounded-full bg-[#DCEBFA]"
          aria-hidden
        />
        <div className="relative grid grid-cols-3 gap-2">
          {hours.map((h) => {
            const slot = slots.find((s) => s.hour === h);
            const state = !enabled
              ? "disabled"
              : !isToday || !slot
                ? "scheduled"
                : slot.status;

            const dotCls =
              state === "fired"
                ? "border-[#169C67] bg-[#169C67] text-white shadow-[0_0_10px_rgba(22,156,103,0.35)]"
                : state === "pending"
                  ? "border-[#1F74DC] bg-white text-[#1F74DC] shadow-[0_0_10px_rgba(31,116,220,0.35)]"
                  : state === "scheduled"
                    ? "border-[#99C3F0] bg-white text-[#4E79AD]"
                    : "border-[#D4E2F1] bg-[#F7FAFD] text-[#9BB0C9]";

            const badge =
              state === "fired" ? (
                <span className="rounded-full bg-[#E8F9F0] px-2 py-0.5 text-[10.5px] font-semibold text-[#15803D]">
                  已提醒
                </span>
              ) : state === "pending" ? (
                <span className="rounded-full bg-[#EAF4FF] px-2 py-0.5 text-[10.5px] font-semibold text-[#1D6FD6]">
                  {slot ? formatCountdown(slot.fire_unix, nowUnix) : "今日待触发"}
                </span>
              ) : state === "passed" ? (
                <span className="rounded-full bg-[#F1F6FC] px-2 py-0.5 text-[10.5px] font-medium text-[#8BA1BC]">
                  今日已过
                </span>
              ) : state === "scheduled" ? (
                <span className="rounded-full bg-[#F1F7FE] px-2 py-0.5 text-[10.5px] font-medium text-[#4A6E99]">
                  {fallbackLabel}
                </span>
              ) : (
                <span className="rounded-full bg-[#F4F8FC] px-2 py-0.5 text-[10.5px] font-medium text-[#92A6BE]">
                  未开启
                </span>
              );

            return (
              <div
                key={h}
                className="flex flex-col items-center text-center"
              >
                <div
                  className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition ${dotCls}`}
                >
                  {state === "fired" ? (
                    <Check className="h-3 w-3 stroke-[3]" />
                  ) : state === "pending" ? (
                    <span className="h-2 w-2 rounded-full bg-[#1F74DC]" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />
                  )}
                </div>
                <div
                  className={`mt-1.5 font-mono text-[15px] font-bold leading-none ${
                    state === "disabled" || state === "passed"
                      ? "text-[#8DA2BD]"
                      : "text-[#0E2240]"
                  }`}
                >
                  {h}:00
                </div>
                <div className="mt-1.5">{badge}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function RemindersPage() {
  const rootRef = useRef<HTMLDivElement>(null);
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

  useGsapStagger(rootRef, [loading]);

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
          ? `已开启「${label}」到期提醒，后续每天启动将按日期自动创建提醒。`
          : `已关闭「${label}」到期提醒。`,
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
        text: "已触发测试提醒：请注意查看电脑右下角 Windows 系统通知与界面提示。",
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

  return (
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-3.5 pt-1"
    >
      {/* 1. 页头 */}
      <section className="gsap-reveal flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10.5px] font-semibold tracking-[0.24em] text-[#6A88AC]">
            EXPIRY REMINDERS · PGR ONLY
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <h1 className="text-[32px] font-bold leading-none tracking-tight text-[#0E2240]">
              到期提醒
            </h1>
            <span className="font-light tracking-[0.24em] text-[#6E88A8]">
              REMINDERS
            </span>
          </div>
          <p className="mt-1 text-[12.5px] text-[#5B7290]">
            仅对战双帕弥什「纷争战区」与「历战映射」生效 · 每条规则默认关闭，按需开启自动排程
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="kh-light-pill inline-flex items-center gap-2 rounded-xl px-3.5 py-2 font-mono text-[12px] font-semibold text-[#33527A]">
            <Calendar className="h-3.5 w-3.5 text-[#1F74DC]" />
            <span>
              {status?.today || "--"} {status?.today_weekday_label || ""}
            </span>
            <span className="text-[#9AB3CE]">|</span>
            <span className="text-[#1D6FD6]">{formatClockNow(nowUnix)}</span>
          </div>

          <button
            type="button"
            onClick={handleTestToast}
            disabled={testing}
            className="kh-azure-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-bold disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
            ) : (
              <Send className="h-3.5 w-3.5 text-white" />
            )}
            发送测试提醒
          </button>
        </div>
      </section>

      {notice && (
        <div className="shrink-0">
          <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      {/* 2. Row 1: 三列顶部状态总览 */}
      <section className="grid shrink-0 grid-cols-1 gap-3.5 lg:grid-cols-3">
        {/* KPI 1: 今日调度 */}
        <div className="gsap-reveal kh-glass-accent flex items-center justify-between gap-3 rounded-[20px] px-5 py-4">
          <div className="min-w-0">
            <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#4C7EB8]">
              TODAY SCHEDULE
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-[28px] font-bold leading-none text-[#0E2240]">
                {pendingSlots.length}
              </span>
              <span className="text-[12.5px] font-semibold text-[#426084]">
                项今日待触发
              </span>
            </div>
            <div className="mt-1.5 truncate text-[11.5px] font-medium text-[#2A5C99]">
              {nextPendingSlot
                ? `下一条：${nextPendingSlot.name} ${nextPendingSlot.time_label}（${formatCountdown(nextPendingSlot.fire_unix, nowUnix)}）`
                : activeRulesCount === 0
                  ? "所有规则当前未开启"
                  : "今日无待触发节点，下个提醒日自动排程"}
            </div>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/90 text-[#1F74DC] shadow-sm">
            {pendingSlots.length > 0 ? (
              <BellRing className="h-5 w-5" />
            ) : (
              <Bell className="h-5 w-5" />
            )}
          </span>
        </div>

        {/* KPI 2: 规则启用状态 */}
        <div className="gsap-reveal kh-glass-card flex items-center justify-between gap-3 rounded-[20px] px-5 py-4">
          <div className="min-w-0">
            <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#7D94B2]">
              MONITORED RULES
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-[28px] font-bold leading-none text-[#0E2240]">
                {activeRulesCount}
                <span className="text-[16px] text-[#8DA2BD]"> / 2</span>
              </span>
              <span className="text-[12.5px] font-semibold text-[#5B7290]">
                条规则已启用
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-medium text-[#355276]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    status?.warzone_enabled ? "bg-[#169C67]" : "bg-[#C2D3E6]"
                  }`}
                />
                纷争战区
              </span>
              <span className="text-[#CBD9EA]">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-[#355276]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    status?.clash_enabled ? "bg-[#169C67]" : "bg-[#C2D3E6]"
                  }`}
                />
                历战映射
              </span>
            </div>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#DCEBFA] bg-[#F4F9FF] text-[#1D6FD6]">
            <CalendarClock className="h-5 w-5" />
          </span>
        </div>

        {/* KPI 3: 原生通知通道说明（取代原先孤立底部提示条） */}
        <div className="gsap-reveal kh-glass-card flex items-center justify-between gap-3 rounded-[20px] px-5 py-4">
          <div className="min-w-0">
            <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#7D94B2]">
              DELIVERY CHANNEL
            </div>
            <div className="mt-1 text-[16px] font-bold text-[#0E2240]">
              Windows 桌面原生通知
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-[#5B7290]">
              启动或托盘跨天自动创建当日提醒，后台隐藏时照常弹出，绝不打扰其他活动。
            </p>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#D1EEDF] bg-[#F1FBF6] text-[#169C67]">
            <ShieldCheck className="h-5 w-5" />
          </span>
        </div>
      </section>

      {/* 3. Row 2: 对称双栏核心规则卡（含三整点时间轴） */}
      <section className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <TimelineRuleCard
          icon={<Swords className="h-5 w-5" />}
          eyebrow="WAR ZONE · SUNDAY 18:00"
          title="纷争战区到期提醒"
          description={
            <>
              每周日 <strong className="text-[#0F1F38]">18:00</strong> 结算，周日{" "}
              <strong className="font-mono text-[#1F74DC]">
                15:00 · 16:00 · 17:00
              </strong>{" "}
              每小时整点提醒。
            </>
          }
          enabled={Boolean(status?.warzone_enabled)}
          isToday={Boolean(status?.warzone_is_today)}
          hours={[15, 16, 17]}
          slots={warzoneSlots}
          fallbackLabel="周日创建"
          nextRemindLabel={status?.next_warzone_date || "--"}
          settleTitle="每周结算节点"
          settleValue="每周日 18:00 结算"
          nowUnix={nowUnix}
          disabled={updating || loading}
          onToggle={(next) => handleToggleRule("warzone", next)}
        />

        <TimelineRuleCard
          icon={<Flame className="h-5 w-5" />}
          eyebrow="CLASH REFLECTION · 08:00 END"
          title="历战映射到期提醒"
          description={
            <>
              每期于 <strong className="text-[#0F1F38]">08:00</strong> 结束，提前一天在{" "}
              <strong className="font-mono text-[#1F74DC]">
                20:00 · 21:00 · 22:00
              </strong>{" "}
              各整点提醒。
            </>
          }
          enabled={Boolean(status?.clash_enabled)}
          isToday={Boolean(status?.clash_is_today)}
          hours={[20, 21, 22]}
          slots={clashSlots}
          fallbackLabel="前一日创建"
          nextRemindLabel={status?.next_clash_remind_date || "--"}
          settleTitle="本期结算截止"
          settleValue={status?.clash_end_time || "--"}
          nowUnix={nowUnix}
          disabled={updating || loading}
          onToggle={(next) => handleToggleRule("clash", next)}
        />
      </section>

      {/* 4. Row 3: 底部双栏活动坞（左：今日队列 / 右：提醒历史，卡片内滑动不留大面积空白） */}
      <section className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 左：今日排程明细 */}
        <div className="gsap-reveal kh-glass-card flex min-h-0 flex-col rounded-[22px] p-5 lg:col-span-5">
          <div className="flex shrink-0 items-center justify-between">
            <div>
              <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#7D94B2]">
                TODAY QUEUE
              </div>
              <h3 className="mt-0.5 text-[15px] font-bold text-[#0F1F38]">
                今日提醒队列
              </h3>
            </div>
            <span className="rounded-full border border-[#DCEBFA] bg-[#F5FAFF] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#33527A]">
              共 {todaySlots.length} 项
            </span>
          </div>

          {todaySlots.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center text-[#8297B2]">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F2F8FF] text-[#8EB7E5]">
                <Clock className="h-5 w-5" />
              </div>
              <div className="mt-2.5 text-[12.5px] font-semibold text-[#4B6482]">
                {activeRulesCount === 0
                  ? "暂未开启任何提醒规则"
                  : "今日无需触发提醒"}
              </div>
              <div className="mt-0.5 text-[11px] text-[#8297B2]">
                {activeRulesCount === 0
                  ? "在上方开启纷争战区或历战映射即可自动排程"
                  : `下次预计提醒：${nextEnabledRemindDate}`}
              </div>
            </div>
          ) : (
            <div className="kh-card-scroll mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {todaySlots.map((slot) => {
                const isPending = slot.status === "pending";
                const isFired = slot.status === "fired";
                return (
                  <div
                    key={slot.slot_id}
                    className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 transition ${
                      isPending
                        ? "border-[#CBE1FA] bg-[#F5FAFF]"
                        : "border-[#E8F1FA] bg-white/80"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`rounded-xl px-2.5 py-1 font-mono text-[12.5px] font-bold ${
                          isPending
                            ? "bg-[#1F74DC] text-white"
                            : isFired
                              ? "bg-[#E6F8EE] text-[#15803D]"
                              : "bg-[#EEF4FB] text-[#8297B2]"
                        }`}
                      >
                        {slot.time_label}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-bold text-[#0F1F38]">
                          {slot.name}
                        </div>
                        <div className="truncate text-[11px] text-[#6B819E]">
                          {slot.body}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isFired ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F8EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]">
                          <Check className="h-3 w-3 stroke-[3]" />
                          已提醒
                        </span>
                      ) : isPending ? (
                        <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#1D6FD6] shadow-sm">
                          {formatCountdown(slot.fire_unix, nowUnix)}
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#F1F6FC] px-2.5 py-0.5 text-[11px] font-medium text-[#8DA2BD]">
                          今日已过
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 右：最近提醒记录 */}
        <div className="gsap-reveal kh-glass-card flex min-h-0 flex-col rounded-[22px] p-5 lg:col-span-7">
          <div className="flex shrink-0 items-center justify-between">
            <div>
              <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#7D94B2]">
                REMINDER HISTORY
              </div>
              <h3 className="mt-0.5 text-[15px] font-bold text-[#0F1F38]">
                最近提醒记录
              </h3>
            </div>
            <span className="rounded-full border border-[#DCEBFA] bg-[#F5FAFF] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#33527A]">
              {(status?.recent_logs || []).length} 条
            </span>
          </div>

          {(status?.recent_logs || []).length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center text-[#8297B2]">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F2F8FF] text-[#8EB7E5]">
                <ScrollText className="h-5 w-5" />
              </div>
              <div className="mt-2.5 text-[12.5px] font-semibold text-[#4B6482]">
                暂无提醒触发记录
              </div>
              <div className="mt-0.5 text-[11px]">
                点击右上角「发送测试提醒」即可立即预览桌面通知效果
              </div>
            </div>
          ) : (
            <div className="kh-card-scroll mt-3 min-h-0 flex-1 divide-y divide-[#EAF2FA] overflow-y-auto pr-1.5">
              {(status?.recent_logs || []).map((log, idx) => (
                <div
                  key={`${log.time}-${idx}`}
                  className="flex items-start justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {logKindBadge(log.kind)}
                      <span className="truncate text-[12.5px] font-bold text-[#0F1F38]">
                        {log.title}
                      </span>
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-[#5B7290]">
                      {log.body}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[#F5FAFF] px-2 py-0.5 font-mono text-[10.5px] text-[#7D94B2]">
                    {log.time}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
