import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Bell,
  BellRing,
  CalendarClock,
  Check,
  Clock,
  Info,
  Loader2,
  ScrollText,
  Send,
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
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
        checked ? "bg-[#1F74DC]" : "bg-[#D5E3F2]"
      } ${disabled ? "opacity-50" : "cursor-pointer"}`}
      aria-pressed={checked}
    >
      <span
        className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-[22px]" : "translate-x-[3px]"
        }`}
      />
    </button>
  );
}

function slotBadge(
  slot: PgrReminderSlot | undefined,
  enabled: boolean,
  isToday: boolean,
  fallbackDayText: string
) {
  if (!enabled) {
    return (
      <span className="rounded-md bg-[#F2F6FB] px-2 py-0.5 text-[11px] font-medium text-[#8297B2]">
        未开启
      </span>
    );
  }
  if (!isToday || !slot) {
    return (
      <span className="rounded-md bg-[#EEF6FF] px-2 py-0.5 text-[11px] font-medium text-[#466B98]">
        {fallbackDayText}
      </span>
    );
  }
  if (slot.status === "fired") {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-md bg-[#E6F7F0] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
        <Check className="h-3 w-3 stroke-[3]" />
        已提醒
      </span>
    );
  }
  if (slot.status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-[#EAF4FF] px-2 py-0.5 text-[11px] font-semibold text-[#1E68C8]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#1F74DC]" />
        今日待触发
      </span>
    );
  }
  return (
    <span className="rounded-md bg-[#F2F6FB] px-2 py-0.5 text-[11px] font-medium text-[#8DA2BD]">
      今日已过
    </span>
  );
}

export default function RemindersPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<PgrReminderStatusView | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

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

  const pendingSlots = useMemo(
    () => (status?.today_slots || []).filter((s) => s.status === "pending"),
    [status]
  );

  const warzoneSlots = useMemo(
    () => (status?.today_slots || []).filter((s) => s.kind === "warzone"),
    [status]
  );

  const clashSlots = useMemo(
    () => (status?.today_slots || []).filter((s) => s.kind === "clash"),
    [status]
  );

  const activeRulesCount =
    (status?.warzone_enabled ? 1 : 0) + (status?.clash_enabled ? 1 : 0);

  return (
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-4 pt-1"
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
          <p className="mt-1.5 text-[12.5px] text-[#5B7290]">
            仅对战双帕弥什「纷争战区」与「历战映射」生效 · 每条规则默认关闭，开启后每天启动自动按日期创建提醒
          </p>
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
      </section>

      {notice && (
        <div className="shrink-0">
          <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      {/* 2. 主体双栏 */}
      <section className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 左侧：两条独立提醒规则卡 */}
        <div className="flex min-h-0 flex-col gap-4 lg:col-span-7">
          {/* 规则 1：战双 · 纷争战区 */}
          <div
            className={`gsap-reveal kh-glass-card rounded-[22px] p-5 transition ${
              status?.warzone_enabled ? "ring-1 ring-[#1F74DC]/40" : ""
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#EAF4FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B68C9]">
                    战双帕弥什
                  </span>
                  <span className="font-mono text-[10.5px] font-semibold tracking-[0.14em] text-[#7D94B2]">
                    WAR ZONE · SUNDAY 18:00 SETTLE
                  </span>
                </div>
                <h2 className="mt-1.5 text-[19px] font-bold text-[#0E2240]">
                  纷争战区到期提醒
                </h2>
                <p className="mt-1 text-[12.5px] text-[#5B7290]">
                  每周日 <strong className="text-[#0F1F38]">18:00</strong>{" "}
                  进入结算，于每周日{" "}
                  <strong className="font-mono text-[#1F74DC]">
                    15:00 · 16:00 · 17:00
                  </strong>{" "}
                  每隔 1 小时整点提醒一次。
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1">
                <RuleToggle
                  checked={Boolean(status?.warzone_enabled)}
                  disabled={updating || loading}
                  onChange={(next) => handleToggleRule("warzone", next)}
                />
                <span className="text-[11px] font-medium text-[#6B819E]">
                  {status?.warzone_enabled ? "已开启" : "默认关闭"}
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              {[15, 16, 17].map((h) => {
                const slot = warzoneSlots.find((s) => s.hour === h);
                return (
                  <div
                    key={h}
                    className="flex items-center justify-between rounded-xl border border-[#E2EEF9] bg-[#F8FBFF]/90 px-3.5 py-2.5"
                  >
                    <span className="inline-flex items-center gap-1.5 font-mono text-[13px] font-bold text-[#0F1F38]">
                      <Clock className="h-3.5 w-3.5 text-[#1F74DC]" />
                      {h}:00
                    </span>
                    {slotBadge(
                      slot,
                      Boolean(status?.warzone_enabled),
                      Boolean(status?.warzone_is_today),
                      "周日创建"
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between text-[11.5px] text-[#6B819E]">
              <span>
                下次提醒日：
                <strong className="ml-1 font-mono font-semibold text-[#0F1F38]">
                  {status?.next_warzone_date || "--"}
                </strong>
              </span>
              <span>
                {status?.warzone_is_today
                  ? "今日为周日结算日"
                  : "非周日不创建提醒"}
              </span>
            </div>
          </div>

          {/* 规则 2：战双 · 历战映射 */}
          <div
            className={`gsap-reveal kh-glass-card rounded-[22px] p-5 transition ${
              status?.clash_enabled ? "ring-1 ring-[#1F74DC]/40" : ""
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#EAF4FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B68C9]">
                    战双帕弥什
                  </span>
                  <span className="font-mono text-[10.5px] font-semibold tracking-[0.14em] text-[#7D94B2]">
                    CLASH REFLECTION · ENDS AT 08:00
                  </span>
                </div>
                <h2 className="mt-1.5 text-[19px] font-bold text-[#0E2240]">
                  历战映射到期提醒
                </h2>
                <p className="mt-1 text-[12.5px] text-[#5B7290]">
                  每期于 <strong className="text-[#0F1F38]">08:00</strong>{" "}
                  结束，于结束前一天（次日到期日）在{" "}
                  <strong className="font-mono text-[#1F74DC]">
                    20:00 · 21:00 · 22:00
                  </strong>{" "}
                  各整点提醒一次。
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1">
                <RuleToggle
                  checked={Boolean(status?.clash_enabled)}
                  disabled={updating || loading}
                  onChange={(next) => handleToggleRule("clash", next)}
                />
                <span className="text-[11px] font-medium text-[#6B819E]">
                  {status?.clash_enabled ? "已开启" : "默认关闭"}
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              {[20, 21, 22].map((h) => {
                const slot = clashSlots.find((s) => s.hour === h);
                return (
                  <div
                    key={h}
                    className="flex items-center justify-between rounded-xl border border-[#E2EEF9] bg-[#F8FBFF]/90 px-3.5 py-2.5"
                  >
                    <span className="inline-flex items-center gap-1.5 font-mono text-[13px] font-bold text-[#0F1F38]">
                      <Clock className="h-3.5 w-3.5 text-[#1F74DC]" />
                      {h}:00
                    </span>
                    {slotBadge(
                      slot,
                      Boolean(status?.clash_enabled),
                      Boolean(status?.clash_is_today),
                      "前一日创建"
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6B819E]">
              <span>
                下次提醒日：
                <strong className="ml-1 font-mono font-semibold text-[#0F1F38]">
                  {status?.next_clash_remind_date || "--"}
                </strong>
              </span>
              <span>
                本期结束：
                <strong className="ml-1 font-mono font-semibold text-[#466B98]">
                  {status?.clash_end_time || "--"}
                </strong>
              </span>
            </div>
          </div>

          {/* 范围说明条 */}
          <div className="gsap-reveal kh-light-pill flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[12px] leading-relaxed text-[#466284]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1F74DC]" />
            <span>
              仅对以上两项战双周期创建提醒，不打扰其他活动。规则开启后，每天启动软件（或后台托盘跨天）会根据当天日期自动判断并创建对应整点提醒，到点通过{" "}
              <strong className="text-[#0F1F38]">Windows 系统桌面通知</strong>{" "}
              准时弹出（即使窗口隐藏在系统托盘也能收到）。
            </span>
          </div>
        </div>

        {/* 右侧：今日提醒队列 + 最近提醒流水 */}
        <div className="flex min-h-0 flex-col gap-4 lg:col-span-5">
          <div className="gsap-reveal kh-glass-accent shrink-0 rounded-[22px] p-5">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#4C7EB8]">
                  TODAY SCHEDULE · {status?.today || "--"}{" "}
                  {status?.today_weekday_label || ""}
                </div>
                <h2 className="mt-0.5 text-[16px] font-bold text-[#0E2240]">
                  今日提醒调度
                </h2>
              </div>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/85 text-[#1F74DC] shadow-sm">
                {pendingSlots.length > 0 ? (
                  <BellRing className="h-4 w-4" />
                ) : (
                  <Bell className="h-4 w-4" />
                )}
              </span>
            </div>

            <div className="mt-3 flex items-baseline gap-2">
              <span className="font-mono text-[32px] font-bold leading-none text-[#0E2240]">
                {pendingSlots.length}
              </span>
              <span className="text-[13px] font-semibold text-[#5B7290]">
                个待触发提醒（已开启 {activeRulesCount}/2 条规则）
              </span>
            </div>

            {pendingSlots.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {pendingSlots.map((s) => (
                  <span
                    key={s.slot_id}
                    className="inline-flex items-center gap-1 rounded-full border border-[#C6E1FA] bg-white/90 px-2.5 py-0.5 font-mono text-[11.5px] font-semibold text-[#1B68C9]"
                  >
                    <CalendarClock className="h-3 w-3" />
                    {s.name} {s.time_label}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2.5 text-[12px] text-[#526784]">
                {activeRulesCount === 0
                  ? "所有提醒规则当前均为关闭状态，按需在左侧开启即可。"
                  : "今日暂无待触发的整点提醒，系统将在下一个到期提醒日自动创建。"}
              </p>
            )}
          </div>

          <div className="gsap-reveal kh-glass-card flex min-h-0 flex-1 flex-col rounded-[22px] p-5">
            <div className="flex shrink-0 items-center justify-between">
              <div>
                <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#7D94B2]">
                  REMINDER HISTORY
                </div>
                <h3 className="mt-0.5 text-[15px] font-bold text-[#0F1F38]">
                  最近提醒记录
                </h3>
              </div>
              <span className="font-mono text-[11px] text-[#7D94B2]">
                {(status?.recent_logs || []).length} 条
              </span>
            </div>

            {(status?.recent_logs || []).length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-[#8297B2]">
                <ScrollText className="h-7 w-7 text-[#B5D2F2]" />
                <div className="mt-2 text-[12.5px]">暂无提醒触发记录</div>
                <div className="mt-0.5 text-[11px]">
                  可点击右上角「发送测试提醒」预览桌面通知效果
                </div>
              </div>
            ) : (
              <div className="kh-card-scroll mt-3 min-h-0 flex-1 divide-y divide-[#EAF2FA] overflow-y-auto pr-1.5">
                {(status?.recent_logs || []).map((log, idx) => (
                  <div
                    key={`${log.time}-${idx}`}
                    className="py-2.5 text-[12px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-[#0F1F38]">
                        {log.title}
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px] text-[#8DA2BD]">
                        {log.time}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#5B7290]">
                      {log.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
