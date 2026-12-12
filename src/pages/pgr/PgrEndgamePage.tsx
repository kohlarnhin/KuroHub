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
import type {
  BannerNotice,
  PgrCalendarResponse,
  PgrEndgameCycle,
  SavedPgrAccount,
} from "../../types";
import { fmtCountdown, shortDateOnly } from "../../utils/format";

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

  const renderIcon = (id: string) => {
    const cls =
      "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]";
    if (id === "ppc")
      return (
        <div className={cls}>
          <Skull className="h-4.5 w-4.5" />
        </div>
      );
    if (id === "warzone")
      return (
        <div className={cls}>
          <Swords className="h-4.5 w-4.5" />
        </div>
      );
    if (id === "clash")
      return (
        <div className={cls}>
          <Flame className="h-4.5 w-4.5" />
        </div>
      );
    return (
      <div className={cls}>
        <Shield className="h-4.5 w-4.5" />
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-[1360px] space-y-5 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-bold tracking-tight text-[#1C1917]">
            周期挑战
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#78716C]">
            幻痛囚笼、纷争战区、历战映射与诺曼复兴战实时周期 · 自动同步官方 BOSS 与天气词条
          </p>
        </div>

        <button
          onClick={() => loadData(true)}
          disabled={loading || refreshing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E2DC] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#292524] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-45"
        >
          {loading || refreshing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          刷新周期
        </button>
      </div>

      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      {loading && !data ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#EAE6DF] bg-white py-20 text-[#78716C]">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
          <div className="mt-2.5 text-[13px]">正在同步战双周期挑战...</div>
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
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
                <div
                  key={c.id}
                  className={`flex flex-col justify-between rounded-2xl border bg-white p-6 transition ${
                    allDone
                      ? "border-[#CBE5D6]"
                      : isUrgent
                      ? "border-[var(--accent-border)]"
                      : "border-[#EAE6DF]"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {renderIcon(c.id)}
                        <div>
                          <div className="text-[16px] font-bold text-[#1C1917]">
                            {c.name}
                          </div>
                          <div className="mt-0.5 text-[12px] text-[#78716C]">
                            {c.subtitle}
                          </div>
                        </div>
                      </div>

                      {allDone ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#CBE5D6] bg-[#F3FAF6] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#246A49]">
                          <Check className="h-3 w-3" />
                          全号已清
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-[#EAE6DF] bg-white px-2.5 py-0.5 font-mono text-[11.5px] font-medium text-[#57534E]">
                          {doneCount} / {checklistAccounts.length}
                        </span>
                      )}
                    </div>

                    {/* 倒计时与截止 */}
                    <div className="mt-5 flex items-end justify-between">
                      <div>
                        <div className="text-[11.5px] text-[#78716C]">
                          距本期结算
                        </div>
                        <div
                          className={`mt-1 font-mono text-[23px] font-bold tracking-tight tabular-nums ${
                            isUrgent
                              ? "text-[var(--accent)]"
                              : "text-[#1C1917]"
                          }`}
                        >
                          {fmtCountdown(remain)}
                        </div>
                      </div>
                      <div className="text-right font-mono text-[11.5px] text-[#78716C]">
                        <div>截止 {c.end_time.slice(5, 16)}</div>
                        <div className="mt-0.5 text-[#A8A29E]">
                          起始 {shortDateOnly(c.start_time).slice(5)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 h-[6px] w-full overflow-hidden rounded-full bg-[var(--accent-track)]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: allDone
                            ? "#2E7D5B"
                            : "var(--accent)",
                        }}
                      />
                    </div>

                    {/* 幻痛囚笼本周 BOSS 头像 */}
                    {c.id === "ppc" && displayBosses.length > 0 && (
                      <div className="mt-4 rounded-xl border border-[#EFECE7] bg-white p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-[11.5px] font-medium text-[#78716C]">
                            本周讨伐 BOSS
                          </span>
                          <div className="inline-flex rounded-lg border border-[#EAE6DF] bg-white p-0.5 text-[11px]">
                            {(["终极区", "高级区"] as const).map((tier) => (
                              <button
                                key={tier}
                                onClick={() => setPpcTier(tier)}
                                className={`rounded-md px-2 py-0.5 transition ${
                                  ppcTier === tier
                                    ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                                    : "text-[#78716C] hover:text-[#1C1917]"
                                }`}
                              >
                                {tier}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {displayBosses.map((b, i) => (
                            <img
                              key={i}
                              src={b.img_url}
                              alt={`BOSS ${i + 1}`}
                              className="h-14 w-full rounded-lg border border-[#EFECE7] object-cover"
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 历战映射当期增益 */}
                    {c.buff_title && (
                      <div className="mt-4 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5">
                        <div className="text-[12px] font-bold text-[var(--accent)]">
                          当期词条 · {c.buff_title}
                        </div>
                        {c.buff_desc && (
                          <p className="mt-1 text-[11.5px] leading-relaxed text-[#57534E]">
                            {c.buff_desc}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 多指挥官打卡 */}
                  <div className="mt-5 border-t border-[#F5F3EF] pt-4">
                    <div className="text-[11.5px] text-[#78716C]">
                      本期已完成指挥官（下期自动重置）
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {checklistAccounts.map((acc) => {
                        const checked = c.completed_accounts.includes(acc.key);
                        return (
                          <button
                            key={acc.key}
                            onClick={() =>
                              handleToggleDone(c.cycle_key, acc.key)
                            }
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition ${
                              checked
                                ? "border-[#CBE5D6] bg-[#F3FAF6] text-[#246A49]"
                                : "border-[#E6E2DC] bg-white text-[#44403C] hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                            }`}
                          >
                            <span
                              className={`flex h-4 w-4 items-center justify-center rounded-full ${
                                checked
                                  ? "bg-[#2E7D5B] text-white"
                                  : "border border-[#D6D3D1] bg-white"
                              }`}
                            >
                              {checked && <Check className="h-2.5 w-2.5" />}
                            </span>
                            <span className="max-w-[140px] truncate">
                              {acc.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 日常与周常刷新条 */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data.resets.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-2xl border border-[#EAE6DF] bg-white px-5 py-4"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                    <Timer className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-[14px] font-bold text-[#1C1917]">
                      {r.name}
                    </div>
                    <div className="text-[12px] text-[#78716C]">{r.desc}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-[15px] font-bold text-[var(--accent)] tabular-nums">
                    剩 {fmtCountdown(Math.max(0, r.next_reset_unix - nowUnix))}
                  </div>
                  <div className="font-mono text-[11px] text-[#A8A29E]">
                    {r.next_reset_time.slice(5, 16)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
