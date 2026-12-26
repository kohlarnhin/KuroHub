import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Loader2, RefreshCw, Timer } from "lucide-react";
import { BigNumber, PageHeader, PillButton, TINT, Widget } from "../../components/ui/ios";
import NoticeBanner from "../../components/common/NoticeBanner";
import type {
  BannerNotice,
  CachedActiveProfile,
  CalendarResponse,
  EndgameCycleItem,
  MachineAccountsReport,
} from "../../types";
import { shortDateOnly } from "../../utils/format";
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
    <div className="mx-auto w-full max-w-[1480px] space-y-4">
      <PageHeader
        sub="深塔与海墟 28 天交错刷新 · 矩阵随公告同步"
        title="周期挑战"
        actions={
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
            刷新周期
          </PillButton>
        }
      />

      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      {loading && !data ? (
        <Widget className="flex flex-col items-center justify-center py-20 text-[#8E8E93]">
          <Loader2 className="h-6 w-6 animate-spin text-[#007AFF]" />
          <div className="mt-2.5 text-[13px]">正在加载周期挑战…</div>
        </Widget>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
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

          {data.resets.length > 0 && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {data.resets.map((r) => {
                const diff = Math.max(0, r.next_reset_unix - nowUnix);
                const d = Math.floor(diff / 86400);
                const h = Math.floor((diff % 86400) / 3600);
                const m = Math.floor((diff % 3600) / 60);
                return (
                  <Widget key={r.id} className="flex items-center justify-between gap-4 px-5 py-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
                        style={{ background: TINT.blue.bg, color: TINT.blue.label }}
                      >
                        <Timer className="h-[18px] w-[18px]" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-bold text-black">{r.name}</div>
                        <div className="truncate text-[12px] text-[#8E8E93]">{r.desc}</div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <BigNumber
                        value={d > 0 ? d : h > 0 ? h : Math.max(1, m)}
                        unit={d > 0 ? `天 ${h} 时` : h > 0 ? `时 ${m} 分` : "分"}
                        size={24}
                        color={diff <= 0 ? "#8E8E93" : "#000"}
                      />
                      <div className="kh-num mt-1 text-[11.5px] text-[#8E8E93]">{r.next_reset_time.slice(5, 16)}</div>
                    </div>
                  </Widget>
                );
              })}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
