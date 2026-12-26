import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Flame,
  Loader2,
  RefreshCw,
  Shield,
  Skull,
  Swords,
  Timer,
} from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import {
  Badge,
  IOS,
  PageHeader,
  PillButton,
  Progress,
  Segmented,
  TINT,
  Tile,
  Widget,
  type Tone,
} from "../../components/ui/ios";
import type {
  BannerNotice,
  PgrCalendarResponse,
  PgrEndgameCycle,
  SavedPgrAccount,
} from "../../types";
import { fmtCountdown, shortDateOnly } from "../../utils/format";

const CYCLE_META: Record<string, { tone: Tone; Icon: typeof Skull }> = {
  ppc: { tone: "red", Icon: Skull },
  warzone: { tone: "orange", Icon: Swords },
  clash: { tone: "purple", Icon: Flame },
};

function CycleIcon({ id }: { id: string }) {
  const meta = CYCLE_META[id] || { tone: "blue" as Tone, Icon: Shield };
  const t = TINT[meta.tone];
  const Icon = meta.Icon;
  return (
    <div
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]"
      style={{ background: t.bg, color: t.label }}
    >
      <Icon className="h-5 w-5" />
    </div>
  );
}

export default function PgrEndgamePage() {
  const [data, setData] = useState<PgrCalendarResponse | null>(null);
  const [accounts, setAccounts] = useState<SavedPgrAccount[]>([]);
  const [ppcTier, setPpcTier] = useState<"终极区" | "高级区">("终极区");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const nowUnix = Math.floor(Date.now() / 1000);

  const loadData = useCallback(async (forceRefresh: boolean) => {
    if (forceRefresh) {
      setRefreshing(true);
      setNotice(null);
    } else {
      setLoading(true);
    }
    try {
      const [cal, cached] = await Promise.all([
        invoke<PgrCalendarResponse>("get_pgr_calendar", { forceRefresh }),
        invoke<SavedPgrAccount[]>("get_cached_pgr_accounts").catch(() => []),
      ]);
      setData(cal);
      if (cached.length > 0) {
        setAccounts(cached);
      } else {
        invoke<SavedPgrAccount[]>("get_pgr_accounts")
          .then(setAccounts)
          .catch(() => {});
      }
      if (forceRefresh) {
        setNotice({ type: "ok", text: "战双周期挑战与官方 BOSS / 词条数据已刷新。" });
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
        label:
          a.alias.trim() ||
          (a.role_name.trim()
            ? `${a.role_name.trim()} · ${a.uid.slice(-4)}`
            : `UID ${a.uid.slice(-4)}`),
      }));
    }
    return [{ key: "pgr_default", label: "主指挥官" }];
  }, [accounts]);

  const handleToggleDone = async (cycleKey: string, accountKey: string) => {
    try {
      const updated = await invoke<string[]>("toggle_pgr_endgame_completion", {
        cycleKey,
        accountKey,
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

  return (
    <div className="mx-auto w-full max-w-[1480px] pb-4">
      <PageHeader
        sub="战双帕弥什"
        title="周期挑战"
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
            刷新周期
          </PillButton>
        }
      />

      {notice && (
        <div className="mb-4">
          <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      {loading && !data ? (
        <Widget className="flex flex-col items-center justify-center py-20 text-[#8E8E93]">
          <Loader2 className="h-6 w-6 animate-spin text-[#007AFF]" />
          <div className="mt-2.5 text-[13px]">正在同步周期挑战…</div>
        </Widget>
      ) : data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {data.endgame_cycles.map((c: PgrEndgameCycle) => {
              const total = Math.max(1, c.end_unix - c.start_unix);
              const elapsed = Math.max(
                0,
                Math.min(total, nowUnix - c.start_unix)
              );
              const remain = Math.max(0, c.end_unix - nowUnix);
              const pct = Math.min(
                100,
                Math.max(0, Math.round((elapsed / total) * 100))
              );
              const isUrgent = remain > 0 && remain <= 2 * 86400;
              const doneCount = checklistAccounts.filter((a) =>
                c.completed_accounts.includes(a.key)
              ).length;
              const allDone =
                checklistAccounts.length > 0 &&
                doneCount === checklistAccounts.length;

              const bosses =
                c.id === "ppc"
                  ? c.boss_icons.filter((b) =>
                      ppcTier === "终极区"
                        ? b.tier.includes("终极")
                        : b.tier.includes("高级")
                    )
                  : [];
              const displayBosses =
                bosses.length > 0 ? bosses : c.boss_icons.slice(0, 3);

              return (
                <Widget key={c.id} className="flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <CycleIcon id={c.id} />
                        <div className="min-w-0">
                          <div className="truncate text-[17px] font-bold text-black">
                            {c.name}
                          </div>
                          <div className="mt-0.5 truncate text-[13px] text-[#8E8E93]">
                            {c.subtitle}
                          </div>
                        </div>
                      </div>
                      {allDone ? (
                        <Badge tone="green" solid className="gap-1">
                          <Check className="h-3 w-3" />
                          全号已清
                        </Badge>
                      ) : (
                        <Badge tone="gray" className="kh-num">
                          {doneCount}/{checklistAccounts.length}
                        </Badge>
                      )}
                    </div>

                    <div className="mt-5 flex items-end justify-between">
                      <div>
                        <div className="text-[13px] text-[#8E8E93]">距结算</div>
                        <div
                          className="kh-num mt-1 text-[28px] font-extrabold leading-none"
                          style={{ color: isUrgent ? IOS.orange : "#000" }}
                        >
                          {fmtCountdown(remain)}
                        </div>
                      </div>
                      <div className="kh-num text-right text-[12px] text-[#8E8E93]">
                        <div>截止 {c.end_time.slice(5, 16)}</div>
                        <div className="mt-0.5">起始 {shortDateOnly(c.start_time).slice(5)}</div>
                      </div>
                    </div>

                    <Progress
                      className="mt-3"
                      value={pct / 100}
                      color={allDone ? IOS.green : isUrgent ? IOS.orange : IOS.blue}
                    />

                    {c.id === "ppc" && displayBosses.length > 0 && (
                      <Tile className="mt-4">
                        <div className="mb-2.5 flex items-center justify-between">
                          <span className="text-[13px] font-semibold text-[#8E8E93]">
                            本周 BOSS
                          </span>
                          <Segmented
                            size="sm"
                            value={ppcTier}
                            onChange={setPpcTier}
                            options={[
                              { value: "终极区", label: "终极区" },
                              { value: "高级区", label: "高级区" },
                            ]}
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {displayBosses.map((b, i) => (
                            <img
                              key={i}
                              src={b.img_url}
                              alt={`BOSS ${i + 1}`}
                              className="h-14 w-full rounded-[14px] bg-white object-cover"
                            />
                          ))}
                        </div>
                      </Tile>
                    )}

                    {c.buff_title && (
                      <div
                        className="mt-4 rounded-[18px] px-3.5 py-3"
                        style={{ background: TINT.purple.bg }}
                      >
                        <div className="text-[13px] font-bold" style={{ color: TINT.purple.label }}>
                          当期词条 · {c.buff_title}
                        </div>
                        {c.buff_desc && (
                          <p className="mt-1 text-[12px] leading-relaxed" style={{ color: TINT.purple.ink }}>
                            {c.buff_desc}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 border-t border-[#EDF2F9] pt-4">
                    <div className="text-[13px] text-[#8E8E93]">本期已完成（下期重置）</div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {checklistAccounts.map((acc) => {
                        const checked = c.completed_accounts.includes(acc.key);
                        return (
                          <button
                            key={acc.key}
                            type="button"
                            onClick={() => handleToggleDone(c.cycle_key, acc.key)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                              checked
                                ? "bg-[#E8F8EC] text-[#1F9D45]"
                                : "bg-[#EEF4FC] text-[#3A3A3C] hover:bg-[#E9F2FF] hover:text-[#007AFF]"
                            }`}
                          >
                            <span
                              className={`flex h-4 w-4 items-center justify-center rounded-full ${
                                checked
                                  ? "bg-[#34C759] text-white"
                                  : "border-[1.5px] border-[#C7C7CC] bg-white"
                              }`}
                            >
                              {checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                            </span>
                            <span className="max-w-[140px] truncate">{acc.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </Widget>
              );
            })}
          </div>

          {data.resets.length > 0 && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {data.resets.map((r) => (
                <Widget key={r.id} className="flex items-center justify-between gap-3 px-5 py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px]"
                      style={{ background: TINT.blue.bg, color: TINT.blue.label }}
                    >
                      <Timer className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[15px] font-bold text-black">{r.name}</div>
                      <div className="truncate text-[12px] text-[#8E8E93]">{r.desc}</div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="kh-num text-[17px] font-bold text-[#007AFF]">
                      {fmtCountdown(Math.max(0, r.next_reset_unix - nowUnix))}
                    </div>
                    <div className="kh-num text-[12px] text-[#8E8E93]">
                      {r.next_reset_time.slice(5, 16)}
                    </div>
                  </div>
                </Widget>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
