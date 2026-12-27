import React, { useMemo } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Bell,
  CalendarClock,
  Info,
  Layers,
  LayoutGrid,
  MessagesSquare,
  Minus,
  Package,
  ScrollText,
  Settings2,
  Sparkles,
  Square,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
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

const NAV_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutGrid,
  pgr_home: LayoutGrid,
  accounts: UserRound,
  pgr_accounts: UserRound,
  gacha: Sparkles,
  calendar: CalendarClock,
  pgr_calendar: CalendarClock,
  resources: Package,
  multi_channel: Layers,
  kurobbs: MessagesSquare,
  reminders: Bell,
  paths: Settings2,
  pgr_settings: Settings2,
  logs: ScrollText,
  pgr_logs: ScrollText,
  about: Info,
};

interface DockItem {
  key: string;
  label: string;
  active: boolean;
  onClick: () => void;
  dot?: "blue" | "red" | null;
  title?: string;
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

  const dockItems: DockItem[] = [];
  const pushSpecial = () => {
    dockItems.push({
      key: "kurobbs",
      label: "库街区",
      active: activeKey === "kurobbs",
      onClick: onOpenKuroBbs,
    });
    dockItems.push({
      key: "reminders",
      label: "提醒",
      active: activeKey === "reminders",
      onClick: onOpenReminders,
    });
  };
  if (game === "wuwa") {
    for (const item of wuwaNavItems) {
      if (item.key === "paths") pushSpecial();
      dockItems.push({
        key: item.key,
        label: item.label,
        active: activeKey === item.key,
        onClick: () => onSelectWuwaNav(item.key),
        dot:
          item.key === "paths" && unsavedChangesCount > 0
            ? "blue"
            : item.key === "logs" && hasErrorLog
              ? "red"
              : null,
      });
    }
  } else {
    for (const item of PGR_NAV_ITEMS) {
      if (item.key === "pgr_settings") pushSpecial();
      dockItems.push({
        key: item.key,
        label: item.label,
        active: activeKey === item.key,
        onClick: () => onSelectPgrNav(item.key),
        dot:
          item.key === "pgr_settings" && unsavedChangesCount > 0
            ? "blue"
            : item.key === "pgr_logs" && hasErrorLog
              ? "red"
              : null,
      });
    }
  }
  dockItems.push({
    key: "about",
    label: "关于",
    active: activeKey === "about",
    onClick: onOpenAbout,
    dot: hasUpdate ? "blue" : null,
    title: hasUpdate ? "发现 KuroHub 新版本，点击前往更新" : "关于 KuroHub 与版本更新",
  });

  const gameBtn = (key: GameKey, label: string) => (
    <button
      type="button"
      onClick={() => onSelectGame(key)}
      className={`rounded-full px-3.5 py-1 transition-colors duration-200 ${
        game === key
          ? "bg-[#007AFF] font-semibold text-white"
          : "font-medium text-[#5B6B80] hover:text-[#1C1C1E]"
      }`}
    >
      {label}
    </button>
  );

  return (
    <>
      <header
        data-tauri-drag-region
        onMouseDown={handleHeaderMouseDown}
        className="relative z-20 flex h-[64px] shrink-0 items-center justify-between pl-7 pr-3.5"
      >
        {/* 左侧：Logo + 双游切换 */}
        <div className="flex shrink-0 items-center gap-4">
          <button
            type="button"
            onClick={() =>
              game === "wuwa"
                ? onSelectWuwaNav("dashboard")
                : onSelectPgrNav("pgr_home")
            }
            className="flex shrink-0 items-center gap-2.5 text-left transition-opacity hover:opacity-90"
          >
            <KuroLogo size={34} className="shrink-0" />
            <div className="text-[15.5px] font-bold tracking-tight text-[#0F1F38]">
              KuroHub
            </div>
          </button>

          <div className="inline-flex items-center rounded-full bg-white p-[3px] text-[12.5px] shadow-[0_0_0_1px_rgba(15,31,56,0.06)]">
            {gameBtn("wuwa", "鸣潮")}
            {gameBtn("pgr", "战双帕弥什")}
          </div>
        </div>

        {/* 顶部 Dock：当前页显示图标+名称，其余只显示图标 */}
        <nav
          data-no-drag
          className="kh-dock absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-0.5 rounded-[20px] p-1.5"
        >
          {dockItems.map((item) => {
            const Icon = NAV_ICONS[item.key] ?? LayoutGrid;
            return (
              <button
                key={item.key}
                data-nav-key={item.key}
                type="button"
                onClick={item.onClick}
                title={item.title ?? item.label}
                aria-label={item.label}
                className={`relative flex h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-[14px] text-[13px] font-semibold transition-colors duration-200 ${
                  item.active
                    ? "bg-[#007AFF] px-4 text-white"
                    : "w-[40px] justify-center text-[#5B6B80] hover:bg-[#EEF4FC] hover:text-[#1C1C1E]"
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0 stroke-[1.9]" />
                {item.active && <span>{item.label}</span>}
                {item.dot && (
                  <span
                    className={`absolute right-[7px] top-[7px] h-2 w-2 rounded-full ring-2 ${
                      item.active ? "ring-[#007AFF]" : "ring-white"
                    } ${item.dot === "red" ? "bg-[#E5484D]" : item.active ? "bg-white" : "bg-[#007AFF]"}`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* 右侧：最小化 / 固定尺寸占位 / 关闭到托盘 */}
        <div className="flex w-[140px] shrink-0 items-center justify-end gap-1">
          <button
            type="button"
            onClick={handleMinimize}
            onMouseDown={(e) => e.stopPropagation()}
            aria-label="最小化"
            title="最小化"
            className="flex h-8 w-9 items-center justify-center rounded-lg text-[#354E6E] transition-colors hover:bg-white hover:text-[#0F1F38]"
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

    </>
  );
}
