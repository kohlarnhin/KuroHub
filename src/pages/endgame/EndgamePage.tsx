import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Loader2, RefreshCw, Timer } from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import type {
  BannerNotice,
  CachedActiveProfile,
  CalendarResponse,
  EndgameCycleItem,
  MachineAccountsReport,
} from "../../types";
import { fmtCountdown, shortDateOnly } from "../../utils/format";
import EndgameCycleCard from "./EndgameCycleCard";

function accountChipLabel(acc: CachedActiveProfile): string {
  if (acc.alias.trim()) return acc.alias.trim();
  if (acc.role_name.trim()) return acc.role_name.trim();
  return `UID ${acc.uid.slice(-4)}`;
}

export default function EndgamePage() {
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [activeAccounts, setActiveAccounts] = useState<CachedActiveProfile[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [calibratingId, setCalibratingId] = useState<string | null>(null);
  const [calibDate, setCalibDate] = useState("");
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
      if (forceRefresh) {
        setNotice({ type: "ok", text: "周期挑战倒计时与矩阵截止时间已刷新。" });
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
        text: `已校准周期锚点（下次刷新 ${calibDate.trim()} 04:00）。`,
      });
      await loadData(false);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1360px] space-y-6 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-bold tracking-tight text-[#1C1917]">
            周期挑战
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#78716C]">
            深塔与海墟固定 28 天交错刷新 · 终焉矩阵随官方公告同步 · 点击账号名记录本期已清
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
          <div className="mt-2.5 text-[13px]">正在加载周期挑战...</div>
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {data.endgame_cycles.map((c: EndgameCycleItem) => (
              <EndgameCycleCard
                key={c.id}
                cycle={c}
                nowUnix={nowUnix}
                checklistAccounts={checklistAccounts}
                isCalibOpen={calibratingId === c.id}
                calibDate={calibDate}
                onChangeCalibDate={setCalibDate}
                onToggleCalib={() => {
                  if (calibratingId === c.id) {
                    setCalibratingId(null);
                  } else {
                    setCalibratingId(c.id);
                    setCalibDate(shortDateOnly(c.end_time));
                  }
                }}
                onSaveCalib={() => handleSaveCalibrate(c.id)}
                onCloseCalib={() => setCalibratingId(null)}
                onToggleDone={handleToggleDone}
              />
            ))}
          </div>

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
