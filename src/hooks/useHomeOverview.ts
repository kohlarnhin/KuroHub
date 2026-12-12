import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type {
  CalendarResponse,
  GachaAccountSummary,
  MachineAccountInfo,
  MachineAccountsReport,
  PgrCalendarResponse,
  SavedPgrAccount,
} from "../types";

export interface HomeOverviewData {
  wuwaPrimaryAccount: MachineAccountInfo | null;
  wuwaPrimaryGacha: GachaAccountSummary | null;
  wuwaGachaList: GachaAccountSummary[];
  wuwaCalendar: CalendarResponse | null;
  pgrPrimaryAccount: SavedPgrAccount | null;
  pgrAccountsList: SavedPgrAccount[];
  pgrAccountsCount: number;
  pgrCalendar: PgrCalendarResponse | null;
  loaded: boolean;
}

/**
 * 探索大厅聚合 Hook（严格遵循「主账号」标记与用户在账号管理中设定的全局排序）
 */
export function useHomeOverview() {
  const [data, setData] = useState<HomeOverviewData>({
    wuwaPrimaryAccount: null,
    wuwaPrimaryGacha: null,
    wuwaGachaList: [],
    wuwaCalendar: null,
    pgrPrimaryAccount: null,
    pgrAccountsList: [],
    pgrAccountsCount: 0,
    pgrCalendar: null,
    loaded: false,
  });

  const refreshOverview = useCallback(async () => {
    const [wuwaAccsRes, gachaListRes, wuwaCalRes, pgrAccsRes, pgrCalRes] =
      await Promise.allSettled([
        invoke<MachineAccountsReport>("get_machine_accounts"),
        invoke<GachaAccountSummary[]>("list_gacha_accounts"),
        invoke<CalendarResponse>("get_version_calendar", {
          forceRefresh: false,
        }),
        invoke<SavedPgrAccount[]>("get_pgr_accounts"),
        invoke<PgrCalendarResponse>("get_pgr_calendar", {
          forceRefresh: false,
        }),
      ]);

    const wuwaAccounts =
      wuwaAccsRes.status === "fulfilled"
        ? wuwaAccsRes.value.accounts.filter((a) => !a.hidden && a.is_active)
        : [];

    // 严格遵守主账号规则：优先 is_main（若仅 1 个账号或未设主账号，后端与此处均默认首位为主账号）
    const wuwaPrimaryAccount =
      wuwaAccounts.find((a) => a.is_main) || wuwaAccounts[0] || null;

    // 抽卡列表已由后端按账号管理中的 sort_order 排好序
    const gachaList =
      gachaListRes.status === "fulfilled" ? gachaListRes.value : [];
    const wuwaPrimaryGacha =
      (wuwaPrimaryAccount &&
        gachaList.find(
          (g) => g.account_key === wuwaPrimaryAccount.account_key
        )) ||
      gachaList[0] ||
      null;

    const pgrAccounts =
      pgrAccsRes.status === "fulfilled" ? pgrAccsRes.value : [];
    const pgrPrimaryAccount =
      pgrAccounts.find((a) => a.is_main) || pgrAccounts[0] || null;

    setData({
      wuwaPrimaryAccount,
      wuwaPrimaryGacha,
      wuwaGachaList: gachaList,
      wuwaCalendar:
        wuwaCalRes.status === "fulfilled" ? wuwaCalRes.value : null,
      pgrPrimaryAccount,
      pgrAccountsList: pgrAccounts,
      pgrAccountsCount: pgrAccounts.length,
      pgrCalendar: pgrCalRes.status === "fulfilled" ? pgrCalRes.value : null,
      loaded: true,
    });
  }, []);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

  return { overview: data, refreshOverview };
}
