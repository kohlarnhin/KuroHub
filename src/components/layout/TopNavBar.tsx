import React, { useMemo, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import { useGsapNavUnderline } from "../../hooks/useGsapReveal";
import type { GameKey, NavKey, PgrNavKey } from "../../types";
import KuroLogo from "../common/KuroLogo";

const PGR_NAV_ITEMS: { key: PgrNavKey; label: string }[] = [
  { key: "pgr_home", label: "探索大厅" },
  { key: "pgr_accounts", label: "账号管理" },
  { key: "pgr_calendar", label: "周期与活动" },
  { key: "pgr_settings", label: "偏好设置" },
  { key: "pgr_logs", label: "日志" },
];

interface TopNavBarProps {
  game: GameKey;
  onSelectGame: (game: GameKey) => void;
  wuwaNav: NavKey;
  onSelectWuwaNav: (key: NavKey) => void;
  pgrNav: PgrNavKey;
  onSelectPgrNav: (key: PgrNavKey) => void;
  kuroBbsActive: boolean;
  onOpenKuroBbs: () => void;
  remindersActive: boolean;
  onOpenReminders: () => void;
  aboutActive: boolean;
  onOpenAbout: () => void;
  hasUpdate: boolean;
  multiChannelEnabled: boolean;
  unsavedChangesCount: number;
  hasErrorLog: boolean;
}

/**
 * 一体化融合标题栏（取代系统原生顶栏）：
 * - 任意空白处按住左键即可流畅拖动窗口
 * - 左侧：唤取 Logo + 双游切换
 * - 中部：探索大厅 / 账号管理 / 抽卡手账 / 周期与活动 / (多渠道) / 偏好设置 / 日志
 * - 右侧：系统风格三枚窗口按键（最小化 / 固定尺寸占位 / 关闭至后台托盘）
 */
export default function TopNavBar({
  game,
  onSelectGame,
  wuwaNav,
  onSelectWuwaNav,
  pgrNav,
  onSelectPgrNav,
  kuroBbsActive,
  onOpenKuroBbs,
  remindersActive,
  onOpenReminders,
  aboutActive,
  onOpenAbout,
  hasUpdate,
  multiChannelEnabled,
  unsavedChangesCount,
  hasErrorLog,
}: TopNavBarProps) {
  const navRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);

  const wuwaNavItems = useMemo(() => {
    const items: { key: NavKey; label: string }[] = [
      { key: "dashboard", label: "探索大厅" },
      { key: "accounts", label: "账号管理" },
      { key: "gacha", label: "抽卡手账" },
      { key: "calendar", label: "周期与活动" },
      { key: "resources", label: "版本资源" },
    ];
    if (multiChannelEnabled) {
      items.push({ key: "multi_channel", label: "多渠道" });
    }
    items.push({ key: "paths", label: "偏好设置" });
    items.push({ key: "logs", label: "日志" });
    return items;
  }, [multiChannelEnabled]);

  const normalizedWuwaKey: NavKey =
    wuwaNav === "endgame"
      ? "calendar"
      : wuwaNav === "cache" || wuwaNav === "guide"
        ? "paths"
        : wuwaNav;

  const normalizedPgrKey: PgrNavKey =
    pgrNav === "pgr_endgame" ? "pgr_calendar" : pgrNav;

  const activeKey = kuroBbsActive
    ? "kurobbs"
    : remindersActive
      ? "reminders"
      : aboutActive
        ? "about"
        : game === "wuwa"
          ? normalizedWuwaKey
          : normalizedPgrKey;

  useGsapNavUnderline(
    navRef,
    indicatorRef,
    `[data-nav-key="${activeKey}"]`,
    [game, activeKey, kuroBbsActive, remindersActive, aboutActive, multiChannelEnabled]
  );

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a, input, select, textarea, [data-no-drag]")) {
      return;
    }
    getCurrentWindow()
      .startDragging()
      .catch(() => {});
  };

  const handleMinimize = () => {
    getCurrentWindow()
      .minimize()
      .catch(() => {});
  };

  const handleCloseToTray = () => {
    // 走标准 close()，触发后端 CloseRequested -> 自动隐藏到系统托盘（与 Alt+F4 行为完全一致）
    getCurrentWindow()
      .close()
      .catch(() => {});
  };

  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleHeaderMouseDown}
      className="relative z-20 flex h-[62px] shrink-0 items-center justify-between pl-7 pr-3.5"
    >
      {/* 左侧：鸣潮唤取 Logo + 双游切换胶囊 */}
      <div className="flex shrink-0 items-center gap-4">
        <button
          type="button"
          onClick={() =>
            game === "wuwa"
              ? onSelectWuwaNav("dashboard")
              : onSelectPgrNav("pgr_home")
          }
          className="flex shrink-0 items-center gap-2.5 text-left transition hover:opacity-90"
        >
          <KuroLogo size={36} className="shrink-0" />
          <div className="leading-tight">
            <div className="text-[15.5px] font-bold tracking-tight text-[#0F1F38]">
              KuroHub
            </div>
            <div className="text-[10.5px] text-[#7A90AD]">库洛游戏助手</div>
          </div>
        </button>

        <div className="kh-light-pill inline-flex items-center rounded-full p-1 text-[12px]">
          <button
            type="button"
            onClick={() => onSelectGame("wuwa")}
            className={`rounded-full px-3.5 py-1 transition-all duration-200 ${
              game === "wuwa"
                ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-[0_3px_10px_rgba(29,111,214,0.28)]"
                : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
            }`}
          >
            鸣潮
          </button>
          <button
            type="button"
            onClick={() => onSelectGame("pgr")}
            className={`rounded-full px-3.5 py-1 transition-all duration-200 ${
              game === "pgr"
                ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-[0_3px_10px_rgba(29,111,214,0.28)]"
                : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
            }`}
          >
            战双帕弥什
          </button>
        </div>
      </div>

      {/* 中部：主导航菜单 */}
      <nav
        ref={navRef}
        className="relative flex h-full items-center gap-1 px-2"
      >
        <div
          ref={indicatorRef}
          className="pointer-events-none absolute bottom-[11px] left-0 h-[2.5px] rounded-full opacity-0"
          style={{
            background: "linear-gradient(90deg, #1E70D8 0%, #4AC3FA 100%)",
            boxShadow: "0 2px 8px rgba(31, 116, 220, 0.35)",
          }}
        />

        {game === "wuwa"
          ? wuwaNavItems.map((item) => {
              const active =
                !kuroBbsActive &&
                !remindersActive &&
                !aboutActive &&
                normalizedWuwaKey === item.key;
              return (
                <React.Fragment key={item.key}>
                  {item.key === "paths" && (
                    <>
                      <button
                        data-nav-key="kurobbs"
                        type="button"
                        onClick={onOpenKuroBbs}
                        className={`relative flex h-full shrink-0 items-center whitespace-nowrap px-2.5 text-[13px] transition-colors ${
                          kuroBbsActive
                            ? "font-bold text-[#1967CC]"
                            : "font-medium text-[#4D6380] hover:text-[#0F1F38]"
                        }`}
                      >
                        库街区
                      </button>
                      <button
                        data-nav-key="reminders"
                        type="button"
                        onClick={onOpenReminders}
                        className={`relative flex h-full shrink-0 items-center whitespace-nowrap px-2.5 text-[13px] transition-colors ${
                          remindersActive
                            ? "font-bold text-[#1967CC]"
                            : "font-medium text-[#4D6380] hover:text-[#0F1F38]"
                        }`}
                      >
                        提醒
                      </button>
                    </>
                  )}
                  <button
                    data-nav-key={item.key}
                    type="button"
                    onClick={() => onSelectWuwaNav(item.key)}
                    className={`relative flex h-full shrink-0 items-center whitespace-nowrap px-2.5 text-[13px] transition-colors ${
                      active
                        ? "font-bold text-[#1967CC]"
                        : "font-medium text-[#4D6380] hover:text-[#0F1F38]"
                    }`}
                  >
                    {item.label}
                    {item.key === "paths" && unsavedChangesCount > 0 && (
                      <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-[#1F74DC]" />
                    )}
                    {item.key === "logs" && hasErrorLog && (
                      <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-[#E2485B]" />
                    )}
                  </button>
                </React.Fragment>
              );
            })
          : PGR_NAV_ITEMS.map((item) => {
              const active =
                !kuroBbsActive &&
                !remindersActive &&
                !aboutActive &&
                normalizedPgrKey === item.key;
              return (
                <React.Fragment key={item.key}>
                  {item.key === "pgr_settings" && (
                    <>
                      <button
                        data-nav-key="kurobbs"
                        type="button"
                        onClick={onOpenKuroBbs}
                        className={`relative flex h-full shrink-0 items-center whitespace-nowrap px-2.5 text-[13px] transition-colors ${
                          kuroBbsActive
                            ? "font-bold text-[#1967CC]"
                            : "font-medium text-[#4D6380] hover:text-[#0F1F38]"
                        }`}
                      >
                        库街区
                      </button>
                      <button
                        data-nav-key="reminders"
                        type="button"
                        onClick={onOpenReminders}
                        className={`relative flex h-full shrink-0 items-center whitespace-nowrap px-2.5 text-[13px] transition-colors ${
                          remindersActive
                            ? "font-bold text-[#1967CC]"
                            : "font-medium text-[#4D6380] hover:text-[#0F1F38]"
                        }`}
                      >
                        提醒
                      </button>
                    </>
                  )}
                  <button
                    data-nav-key={item.key}
                    type="button"
                    onClick={() => onSelectPgrNav(item.key)}
                    className={`relative flex h-full shrink-0 items-center whitespace-nowrap px-2.5 text-[13px] transition-colors ${
                      active
                        ? "font-bold text-[#1967CC]"
                        : "font-medium text-[#4D6380] hover:text-[#0F1F38]"
                    }`}
                  >
                    {item.label}
                    {item.key === "pgr_settings" && unsavedChangesCount > 0 && (
                      <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-[#1F74DC]" />
                    )}
                    {item.key === "pgr_logs" && hasErrorLog && (
                      <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-[#E2485B]" />
                    )}
                  </button>
                </React.Fragment>
              );
            })}

        <button
          data-nav-key="about"
          type="button"
          onClick={onOpenAbout}
          title={hasUpdate ? "发现 KuroHub 新版本，点击前往更新" : "关于 KuroHub 与版本更新"}
          className={`relative flex h-full shrink-0 items-center whitespace-nowrap px-2.5 text-[13px] transition-colors ${
            aboutActive
              ? "font-bold text-[#1967CC]"
              : "font-medium text-[#4D6380] hover:text-[#0F1F38]"
          }`}
        >
          关于
          {hasUpdate && (
            <span className="ml-1.5 inline-flex h-2 w-2 rounded-full bg-[#1F74DC] shadow-[0_0_8px_rgba(31,116,220,0.75)]" />
          )}
        </button>
      </nav>

      {/* 右侧：融合系统三按键（最小化 / 固定尺寸占位 / 关闭到托盘） */}
      <div className="flex w-[140px] shrink-0 items-center justify-end gap-1">
        <button
          type="button"
          onClick={handleMinimize}
          onMouseDown={(e) => e.stopPropagation()}
          aria-label="最小化"
          title="最小化"
          className="flex h-8 w-9 items-center justify-center rounded-lg text-[#354E6E] transition-colors hover:bg-white/80 hover:text-[#0F1F38]"
        >
          <Minus className="h-4 w-4 stroke-[1.75]" />
        </button>

        <button
          type="button"
          disabled
          onMouseDown={(e) => e.stopPropagation()}
          aria-label="已锁定固定窗口尺寸"
          title="已锁定固定窗口尺寸"
          className="flex h-8 w-9 cursor-default items-center justify-center rounded-lg text-[#354E6E] opacity-30"
        >
          <Square className="h-[11.5px] w-[11.5px] stroke-[1.7]" />
        </button>

        <button
          type="button"
          onClick={handleCloseToTray}
          onMouseDown={(e) => e.stopPropagation()}
          aria-label="关闭至系统托盘"
          title="关闭（隐藏至系统托盘）"
          className="flex h-8 w-9 items-center justify-center rounded-lg text-[#354E6E] transition-colors hover:bg-[#E5485D] hover:text-white"
        >
          <X className="h-4 w-4 stroke-[1.8]" />
        </button>
      </div>
    </header>
  );
}
