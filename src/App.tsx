import React, { useCallback, useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { BellRing, X } from "lucide-react";
import ShorekeeperStage from "./components/layout/ShorekeeperStage";
import StatusBanners, {
  SyncProgressBanner,
} from "./components/layout/StatusBanners";
import TopNavBar from "./components/layout/TopNavBar";
import { useHomeOverview } from "./hooks/useHomeOverview";
import { useSyncWorkspace } from "./hooks/useSyncWorkspace";
import AccountsPage from "./pages/accounts/AccountsPage";
import StorageCleanPage from "./pages/cache/StorageCleanPage";
import CalendarPage from "./pages/calendar/CalendarPage";
import DashboardPage from "./pages/dashboard/DashboardPage";
import GachaPage from "./pages/gacha/GachaPage";
import HelpGuidePage from "./pages/guide/HelpGuidePage";
import KuroBbsPage from "./pages/kurobbs/KuroBbsPage";
import LogsPage from "./pages/logs/LogsPage";
import MultiChannelPage from "./pages/multi/MultiChannelPage";
import PgrAccountsPage from "./pages/pgr/PgrAccountsPage";
import PgrCalendarPage from "./pages/pgr/PgrCalendarPage";
import PgrHomePage from "./pages/pgr/PgrHomePage";
import PgrSettingsPage from "./pages/pgr/PgrSettingsPage";
import RemindersPage from "./pages/reminders/RemindersPage";
import ChannelSettingsPage from "./pages/settings/ChannelSettingsPage";
import type {
  GameKey,
  NavKey,
  PgrNavKey,
  PgrReminderFiredPayload,
} from "./types";

function readInitialGame(): GameKey {
  try {
    const v = window.localStorage.getItem("kurohub_active_game");
    if (v === "pgr") return "pgr";
  } catch {
    // ignore
  }
  return "wuwa";
}

export default function App() {
  const [game, setGame] = useState<GameKey>(readInitialGame);
  const [wuwaNav, setWuwaNav] = useState<NavKey>("dashboard");
  const [pgrNav, setPgrNav] = useState<PgrNavKey>("pgr_home");
  const [kuroBbsActive, setKuroBbsActive] = useState(false);
  const [remindersActive, setRemindersActive] = useState(false);
  const [reminderToast, setReminderToast] =
    useState<PgrReminderFiredPayload | null>(null);
  const [gachaTargetKey, setGachaTargetKey] = useState<string | null>(null);
  const [heroPosterOverride, setHeroPosterOverride] = useState<string>("");

  const ws = useSyncWorkspace();
  const { overview, refreshOverview } = useHomeOverview();
  const multiChannelEnabled = Boolean(ws.config?.multi_channel_enabled);

  useEffect(() => {
    if (!multiChannelEnabled && wuwaNav === "multi_channel") {
      setWuwaNav("dashboard");
    }
  }, [multiChannelEnabled, wuwaNav]);

  useEffect(() => {
    let active = true;
    const unlistenPromise = listen<PgrReminderFiredPayload>(
      "pgr-reminder-fired",
      (ev) => {
        if (active) setReminderToast(ev.payload);
      }
    );
    return () => {
      active = false;
      unlistenPromise.then((fn) => fn());
    };
  }, []);

  const handleSelectGame = useCallback(
    (next: GameKey) => {
      ws.setBanner(null);
      setKuroBbsActive(false);
      setRemindersActive(false);
      setGame(next);
      try {
        window.localStorage.setItem("kurohub_active_game", next);
      } catch {
        // ignore
      }
    },
    [ws]
  );

  const handleSelectWuwaNav = useCallback(
    (key: NavKey) => {
      ws.setBanner(null);
      setKuroBbsActive(false);
      setRemindersActive(false);
      const mapped: NavKey = key === "endgame" ? "calendar" : key;
      setWuwaNav(mapped);
      if (
        mapped === "dashboard" ||
        mapped === "multi_channel" ||
        mapped === "cache"
      ) {
        ws.refreshAll();
        refreshOverview();
      }
    },
    [ws, refreshOverview]
  );

  const handleSelectPgrNav = useCallback(
    (key: PgrNavKey) => {
      ws.setBanner(null);
      setKuroBbsActive(false);
      setRemindersActive(false);
      const mapped: PgrNavKey = key === "pgr_endgame" ? "pgr_calendar" : key;
      setPgrNav(mapped);
      if (mapped === "pgr_home") {
        refreshOverview();
      }
    },
    [ws, refreshOverview]
  );

  const handleOpenKuroBbs = useCallback(() => {
    ws.setBanner(null);
    setRemindersActive(false);
    setKuroBbsActive(true);
  }, [ws]);

  const handleOpenReminders = useCallback(() => {
    ws.setBanner(null);
    setKuroBbsActive(false);
    setRemindersActive(true);
  }, [ws]);

  const handleOpenGachaAccount = useCallback((accountKey: string | null) => {
    setKuroBbsActive(false);
    setRemindersActive(false);
    setGame("wuwa");
    setGachaTargetKey(accountKey);
    setWuwaNav("gacha");
  }, []);

  const handleConsumeInitialGachaKey = useCallback(() => {
    setGachaTargetKey(null);
  }, []);

  const handleManualRefreshAll = useCallback(() => {
    ws.handleManualRefresh();
    refreshOverview();
  }, [ws, refreshOverview]);

  const dynamicPosterUrl = useMemo(() => {
    if (game === "wuwa") {
      return (
        heroPosterOverride ||
        overview.wuwaCalendar?.snapshot.featured_poster_url ||
        overview.wuwaCalendar?.snapshot.featured_portrait_url ||
        ""
      );
    }
    return overview.pgrCalendar?.snapshot.version_cover || "";
  }, [game, heroPosterOverride, overview]);

  const isStandaloneToolView = kuroBbsActive || remindersActive;

  const isHomeStage =
    !isStandaloneToolView &&
    ((game === "wuwa" && wuwaNav === "dashboard") ||
      (game === "pgr" && pgrNav === "pgr_home"));

  const isSingleScreenView =
    isStandaloneToolView ||
    (game === "wuwa" &&
      (wuwaNav === "dashboard" ||
        wuwaNav === "accounts" ||
        wuwaNav === "gacha" ||
        wuwaNav === "calendar" ||
        wuwaNav === "endgame" ||
        wuwaNav === "multi_channel" ||
        wuwaNav === "logs")) ||
    (game === "pgr" &&
      (pgrNav === "pgr_home" ||
        pgrNav === "pgr_accounts" ||
        pgrNav === "pgr_calendar" ||
        pgrNav === "pgr_endgame" ||
        pgrNav === "pgr_logs"));

  const isWuwaSettingsGroup =
    wuwaNav === "paths" || wuwaNav === "cache" || wuwaNav === "guide";

  const wuwaStatusBannerNode = (
    <StatusBanners
      volumeWarning={ws.env?.volume_warning}
      blockingProcs={ws.blockingProcs}
      advisoryProcs={ws.advisoryProcs}
      isGlobalDiskState={ws.env?.disk_state.state === "global"}
      multiChannelEnabled={multiChannelEnabled}
      banner={ws.banner}
      isBusy={ws.isBusy}
      refreshing={ws.refreshing}
      onManualRefresh={handleManualRefreshAll}
      onDismissBanner={() => ws.setBanner(null)}
    />
  );

  return (
    <div
      data-game={game}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#F3F8FE] text-[#0F1F38] select-none"
    >
      <ShorekeeperStage
        prominent={isHomeStage}
        dynamicPosterUrl={dynamicPosterUrl}
      />

      <TopNavBar
        game={game}
        onSelectGame={handleSelectGame}
        wuwaNav={wuwaNav}
        onSelectWuwaNav={handleSelectWuwaNav}
        pgrNav={pgrNav}
        onSelectPgrNav={handleSelectPgrNav}
        kuroBbsActive={kuroBbsActive}
        onOpenKuroBbs={handleOpenKuroBbs}
        remindersActive={remindersActive}
        onOpenReminders={handleOpenReminders}
        multiChannelEnabled={multiChannelEnabled}
        unsavedChangesCount={ws.unsavedChangesCount}
        hasErrorLog={ws.hasErrorLog}
      />

      <main
        className={`relative z-10 flex min-h-0 flex-1 flex-col px-7 pb-5 pt-1 ${
          isSingleScreenView ? "overflow-hidden" : "overflow-y-auto"
        }`}
      >
        {ws.progress && (
          <div className="shrink-0">
            <SyncProgressBanner
              progress={ws.progress}
              onCancel={ws.handleCancel}
            />
          </div>
        )}

        {/* ==================== 独立库街区 / 独立到期提醒视图 ==================== */}
        {kuroBbsActive && <KuroBbsPage />}
        {remindersActive && <RemindersPage />}

        {/* ==================== 鸣潮视图 ==================== */}
        {!isStandaloneToolView && game === "wuwa" && (
          <>
            {wuwaNav === "dashboard" && (
              <DashboardPage
                config={ws.config}
                env={ws.env}
                overview={overview}
                diskStateMeta={ws.diskStateMeta}
                isBusy={ws.isBusy}
                statusBannerSlot={wuwaStatusBannerNode}
                onNavigate={handleSelectWuwaNav}
                onOpenGachaAccount={handleOpenGachaAccount}
                onLaunch={ws.handleLaunch}
                onSelectHeroPoster={setHeroPosterOverride}
              />
            )}

            {wuwaNav === "accounts" && (
              <AccountsPage
                onOpenGachaAccount={handleOpenGachaAccount}
                onAccountsChanged={refreshOverview}
              />
            )}

            {wuwaNav === "gacha" && (
              <GachaPage
                initialAccountKey={gachaTargetKey}
                onConsumeInitialKey={handleConsumeInitialGachaKey}
              />
            )}

            {(wuwaNav === "calendar" || wuwaNav === "endgame") && (
              <CalendarPage />
            )}

            {wuwaNav === "multi_channel" && multiChannelEnabled && (
              <div className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-3">
                {wuwaStatusBannerNode}
                <div className="min-h-0 flex-1">
                  <MultiChannelPage
                    config={ws.config}
                    appState={ws.appState}
                    env={ws.env}
                    plan={ws.plan}
                    diskStateMeta={ws.diskStateMeta}
                    hasTailPatches={ws.hasTailPatches}
                    wegameSyncStatus={ws.wegameSyncStatus}
                    gpSyncStatus={ws.gpSyncStatus}
                    busyAction={ws.busyAction}
                    isBusy={ws.isBusy}
                    onNavigate={handleSelectWuwaNav}
                    onSwitchState={ws.handleSwitchState}
                    onLaunch={ws.handleLaunch}
                    onAnalyze={ws.handleAnalyze}
                    onSyncAll={ws.handleSyncAll}
                    onWeGameSync={ws.handleWeGameSync}
                    onGpSync={ws.handleGpSync}
                  />
                </div>
              </div>
            )}

            {isWuwaSettingsGroup && (
              <div className="kh-subpage-scope mx-auto w-full max-w-[1320px] space-y-4 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="kh-light-pill inline-flex items-center gap-1 rounded-full p-1 text-[12.5px]">
                    <button
                      type="button"
                      onClick={() => handleSelectWuwaNav("paths")}
                      className={`rounded-full px-4 py-1.5 transition ${
                        wuwaNav === "paths"
                          ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                          : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
                      }`}
                    >
                      路径与多渠道
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectWuwaNav("cache")}
                      className={`rounded-full px-4 py-1.5 transition ${
                        wuwaNav === "cache"
                          ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                          : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
                      }`}
                    >
                      存储与清理（{ws.volumeMetrics.shortRoot}{" "}
                      {ws.volumeMetrics.freeGb} GB）
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectWuwaNav("guide")}
                      className={`rounded-full px-4 py-1.5 transition ${
                        wuwaNav === "guide"
                          ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                          : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
                      }`}
                    >
                      使用指南
                    </button>
                  </div>
                </div>

                {wuwaStatusBannerNode}

                {wuwaNav === "paths" && ws.draft && (
                  <ChannelSettingsPage
                    draft={ws.draft}
                    env={ws.env}
                    unsavedChangesCount={ws.unsavedChangesCount}
                    busyAction={ws.busyAction}
                    isBusy={ws.isBusy}
                    onChangeDraft={ws.setDraft}
                    onAutoDetect={ws.handleAutoDetect}
                    onPickFolder={ws.pickFolderField}
                    onPickExe={ws.pickExeField}
                    onDiscard={ws.handleDiscardDraft}
                    onSave={ws.handleSaveConfig}
                  />
                )}

                {wuwaNav === "cache" && (
                  <StorageCleanPage
                    volumeMetrics={ws.volumeMetrics}
                    allSameVolume={Boolean(ws.env?.all_same_volume)}
                    caches={ws.caches}
                    isBusy={ws.isBusy}
                    refreshing={ws.refreshing}
                    onRefresh={handleManualRefreshAll}
                    onCleanCache={ws.handleCleanCache}
                  />
                )}

                {wuwaNav === "guide" && <HelpGuidePage />}
              </div>
            )}

            {wuwaNav === "logs" && <LogsPage logs={ws.logs} />}
          </>
        )}

        {/* ==================== 战双帕弥什视图 ==================== */}
        {!isStandaloneToolView && game === "pgr" && (
          <>
            {pgrNav === "pgr_home" && (
              <PgrHomePage
                config={ws.config}
                overview={overview}
                isBusy={ws.isBusy}
                onNavigate={handleSelectPgrNav}
              />
            )}

            {pgrNav === "pgr_accounts" && (
              <PgrAccountsPage onAccountsChanged={refreshOverview} />
            )}

            {(pgrNav === "pgr_calendar" || pgrNav === "pgr_endgame") && (
              <PgrCalendarPage />
            )}

            {pgrNav === "pgr_settings" && ws.draft && (
              <div className="kh-subpage-scope mx-auto w-full max-w-[1320px] space-y-4 pb-4">
                <StatusBanners
                  volumeWarning={null}
                  blockingProcs={[]}
                  advisoryProcs={[]}
                  isGlobalDiskState={false}
                  multiChannelEnabled={false}
                  banner={ws.banner}
                  isBusy={ws.isBusy}
                  refreshing={ws.refreshing}
                  onManualRefresh={handleManualRefreshAll}
                  onDismissBanner={() => ws.setBanner(null)}
                />
                <PgrSettingsPage
                  draft={ws.draft}
                  unsavedChangesCount={ws.unsavedChangesCount}
                  busyAction={ws.busyAction}
                  isBusy={ws.isBusy}
                  onChangeDraft={ws.setDraft}
                  onAutoDetect={ws.handleAutoDetect}
                  onPickFolder={ws.pickFolderField}
                  onPickExe={ws.pickExeField}
                  onDiscard={ws.handleDiscardDraft}
                  onSave={ws.handleSaveConfig}
                />
              </div>
            )}

            {pgrNav === "pgr_logs" && <LogsPage logs={ws.logs} />}
          </>
        )}
      </main>

      {/* 软件内右下角浮窗提醒（配合系统 Windows 11 原生桌面通知同步触发） */}
      {reminderToast && (
        <div className="kh-glass-card fixed bottom-5 right-6 z-50 flex w-[360px] items-start gap-3 rounded-2xl p-4 ring-1 ring-[#2993EC]/50">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1D6FD6] to-[#3FB8F4] text-white shadow-sm">
            <BellRing className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[13px] font-bold text-[#0E2240]">
                {reminderToast.title}
              </span>
              <button
                type="button"
                onClick={() => setReminderToast(null)}
                className="shrink-0 rounded-md p-0.5 text-[#7D94B2] transition hover:bg-[#EAF4FF] hover:text-[#0F1F38]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-[#4E6684]">
              {reminderToast.body}
            </p>
            <div className="mt-2 flex items-center justify-between">
              <span className="font-mono text-[10.5px] text-[#8DA2BD]">
                {reminderToast.time}
              </span>
              <button
                type="button"
                onClick={() => {
                  setReminderToast(null);
                  setKuroBbsActive(false);
                  setRemindersActive(false);
                  setGame("pgr");
                  setPgrNav("pgr_calendar");
                }}
                className="text-[11.5px] font-semibold text-[#1F74DC] hover:underline"
              >
                查看战双周期 →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
