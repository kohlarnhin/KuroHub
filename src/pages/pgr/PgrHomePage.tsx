import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  ChevronRight,
  FolderOpen,
  Loader2,
  Play,
  Repeat2,
  Settings,
} from "lucide-react";
import shorekeeperPortrait from "../../assets/shorekeeper-portrait.webp";
import NoticeBanner from "../../components/common/NoticeBanner";
import {
  Badge,
  BigNumber,
  HeroWidget,
  IOS,
  PillButton,
  Progress,
  RoleAvatar,
  Stat,
  Tile,
  Widget,
  WidgetHeader,
} from "../../components/ui/ios";
import type { HomeOverviewData } from "../../hooks/useHomeOverview";
import type {
  AppConfig,
  BannerNotice,
  PgrEnvironment,
  PgrNavKey,
} from "../../types";

interface PgrHomePageProps {
  config: AppConfig | null;
  overview: HomeOverviewData;
  isBusy: boolean;
  onNavigate: (key: PgrNavKey) => void;
}

function splitRemaining(endUnix: number, nowUnix: number) {
  const diff = Math.max(0, endUnix - nowUnix);
  return {
    days: Math.floor(diff / 86400),
    hours: Math.floor((diff % 86400) / 3600),
  };
}

function compactPath(raw: string | null | undefined): string {
  if (!raw) return "未配置战双目录";
  const parts = raw.split("\\").filter(Boolean);
  if (parts.length <= 3) return raw;
  return `${parts[0]}\\${parts[1]}\\${parts[2]}`;
}

/** 首页顶部状态胶囊（白底小胶囊，压在立绘舞台上） */
function StageChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="kh-widget inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 py-1 text-[12px] font-semibold text-[#3A3A3C]">
      {children}
    </span>
  );
}

export default function PgrHomePage({
  overview,
  isBusy,
  onNavigate,
}: PgrHomePageProps) {
  const [pgrEnv, setPgrEnv] = useState<PgrEnvironment | null>(null);
  const [launching, setLaunching] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [bannerIdx, setBannerIdx] = useState(0);
  const [pgrAccIdx, setPgrAccIdx] = useState(0);
  const nowUnix = Math.floor(Date.now() / 1000);

  const loadEnv = useCallback(async () => {
    try {
      const e = await invoke<PgrEnvironment>("get_pgr_environment");
      setPgrEnv(e);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  }, []);

  useEffect(() => {
    loadEnv();
  }, [loadEnv]);

  const handleLaunchPgr = async () => {
    setLaunching(true);
    setNotice(null);
    try {
      const msg = await invoke<string>("launch_pgr");
      setNotice({ type: "ok", text: msg });
      await loadEnv();
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setLaunching(false);
    }
  };

  const mainCmd = overview.pgrPrimaryAccount;
  const pgrList = overview.pgrAccountsList;
  useEffect(() => {
    if (!mainCmd || pgrList.length === 0) {
      setPgrAccIdx(0);
      return;
    }
    const idx = pgrList.findIndex((a) => a.uid === mainCmd.uid);
    setPgrAccIdx(idx >= 0 ? idx : 0);
  }, [mainCmd?.uid, pgrList]);

  const safePgrIdx = pgrList.length > 0 ? pgrAccIdx % pgrList.length : 0;
  const cardCmd = pgrList[safePgrIdx] ?? mainCmd;
  const isCardMainCmd = Boolean(
    mainCmd && cardCmd && cardCmd.uid === mainCmd.uid
  );
  const cmd = mainCmd;
  const cal = overview.pgrCalendar;
  const verTitle = cal?.snapshot.version_title || "流光抛诸寰宇";
  const verRem = splitRemaining(
    cal?.snapshot.version_end_unix || nowUnix + 4 * 86400,
    nowUnix
  );

  const cycles = useMemo(() => {
    const raw = cal?.endgame_cycles || [];
    if (raw.length > 0) {
      return raw.slice(0, 3).map((c) => {
        const rem = splitRemaining(c.end_unix, nowUnix);
        const span = Math.max(1, c.end_unix - c.start_unix);
        const pct = Math.round(
          Math.min(0.95, Math.max(0.12, (nowUnix - c.start_unix) / span)) * 100
        );
        const done = cmd != null && c.completed_accounts.includes(cmd.uid);
        return {
          id: c.id,
          name: c.name,
          days: rem.days,
          hours: rem.hours,
          pct,
          done,
        };
      });
    }
    return [
      { id: "ppc", name: "幻痛囚笼", days: 1, hours: 8, pct: 80, done: false },
      { id: "warzone", name: "纷争战区", days: 0, hours: 21, pct: 86, done: false },
      { id: "clash", name: "历战映射", days: 11, hours: 8, pct: 46, done: false },
    ];
  }, [cal, nowUnix, cmd]);

  const activeBanners = useMemo(() => {
    const all = cal?.snapshot.banners || [];
    const active = all.filter((b) => b.end_unix === 0 || b.end_unix > nowUnix);
    const list = active.length > 0 ? active : all;
    return [...list].sort(
      (a, b) =>
        (a.end_unix || Number.MAX_SAFE_INTEGER) -
        (b.end_unix || Number.MAX_SAFE_INTEGER)
    );
  }, [cal, nowUnix]);

  const safeBannerIdx =
    activeBanners.length > 0 ? bannerIdx % activeBanners.length : 0;
  const featuredBanner = activeBanners[safeBannerIdx] || null;

  const bannerRem = splitRemaining(
    featuredBanner?.end_unix ||
      cal?.snapshot.version_end_unix ||
      nowUnix + 4 * 86400,
    nowUnix
  );

  const featuredCardArt =
    featuredBanner?.images?.[0] ||
    cal?.snapshot.version_cover ||
    shorekeeperPortrait;

  const cmdName = cmd?.alias?.trim() || cmd?.role_name || "未扫描";
  const cardName =
    cardCmd?.alias?.trim() || cardCmd?.role_name || "待识别指挥官";

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1480px] flex-col justify-between gap-4">
      {/* 1. 左侧欢迎区 + 启动卡（右侧让给版本立绘舞台） */}
      <section className="relative flex min-h-0 flex-1 flex-col justify-center">
        <div className="flex w-full max-w-[540px] flex-col gap-4">
          {notice && (
            <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <StageChip>
              <span className="h-1.5 w-1.5 rounded-full bg-[#007AFF]" />
              <span className="kh-num">v{pgrEnv?.version || "4.9.1"}</span>
              <span className="max-w-[180px] truncate">
                {verTitle.replace(/【|】/g, "")}
              </span>
            </StageChip>
            <StageChip>
              本期剩余
              <span className="kh-num font-bold text-black">
                {verRem.days}天{verRem.hours}时
              </span>
            </StageChip>
            <StageChip>
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: pgrEnv?.is_running ? IOS.orange : IOS.green }}
              />
              {pgrEnv?.is_running ? "战双运行中" : "国服就绪"}
            </StageChip>
          </div>

          <div>
            <h1 className="text-[44px] font-bold leading-none tracking-tight text-black">
              战双帕弥什
            </h1>
            <p className="mt-3 text-[15px] text-[#3A3A3C]">
              欢迎回来，指挥官{" "}
              <span className="font-bold text-black">{cmdName}</span>
            </p>
          </div>

          {/* 启动卡 */}
          <Widget className="p-4 pl-5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[13px] text-[#8E8E93]">游戏目录</div>
                <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                  <span className="kh-num truncate text-[13px] font-semibold text-black">
                    {compactPath(pgrEnv?.game_dir_resolved)}
                  </span>
                  {pgrEnv?.game_dir_resolved && (
                    <button
                      type="button"
                      onClick={() => invoke("open_pgr_folder").catch(() => {})}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EEF4FC] text-[#8E8E93] transition-colors hover:text-[#007AFF]"
                      title="打开目录"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <PillButton
                  variant="tinted"
                  icon={<Settings className="h-3.5 w-3.5" />}
                  onClick={() => onNavigate("pgr_settings")}
                >
                  配置
                </PillButton>
                <PillButton
                  variant="primary"
                  className="px-6 py-2.5 text-[14px]"
                  onClick={handleLaunchPgr}
                  disabled={launching || isBusy}
                  icon={
                    launching ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-white" />
                    )
                  }
                >
                  启动战双
                </PillButton>
              </div>
            </div>
          </Widget>
        </div>
      </section>

      {/* 2. 底部三张小组件 */}
      <section className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-3">
        {/* 指挥官 */}
        <Widget
          onClick={() => onNavigate("pgr_accounts")}
          className="flex cursor-pointer flex-col p-5"
        >
          <WidgetHeader
            label={isCardMainCmd ? "主指挥官" : "指挥官"}
            right={
              pgrList.length > 1 ? (
                <PillButton
                  variant="tinted"
                  size="sm"
                  className="px-2.5 py-1"
                  icon={<Repeat2 className="h-3 w-3" />}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPgrAccIdx((prev) => (prev + 1) % pgrList.length);
                  }}
                  title="切换到下一位指挥官"
                >
                  <span className="kh-num">
                    {safePgrIdx + 1}/{pgrList.length}
                  </span>
                </PillButton>
              ) : undefined
            }
          />

          <div className="mt-3 flex items-center gap-3">
            <RoleAvatar
              name={cardName}
              size={48}
              ring={isCardMainCmd ? IOS.orange : undefined}
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[17px] font-bold text-black">
                {cardName}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                {isCardMainCmd && <Badge tone="orange">主号</Badge>}
                <Badge tone="blue">{cardCmd?.server_name || "星火服"}</Badge>
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <Tile className="py-2.5">
              <Stat label="UID" value={cardCmd?.uid || "--"} size={16} />
            </Tile>
            <Tile className="py-2.5">
              <Stat
                label="等级"
                value={cardCmd?.role_level ? `Lv.${cardCmd.role_level}` : "--"}
                size={16}
                color={IOS.blue}
              />
            </Tile>
          </div>

          <div className="mt-auto flex items-center justify-between pt-3 text-[13px]">
            <span className="text-[#8E8E93]">
              本机共{" "}
              <span className="kh-num font-semibold text-black">
                {overview.pgrAccountsCount}
              </span>{" "}
              个指挥官
            </span>
            <span className="inline-flex items-center font-semibold text-[#007AFF]">
              管理
              <ChevronRight className="h-4 w-4" />
            </span>
          </div>
        </Widget>

        {/* 周期倒计时 */}
        <Widget
          onClick={() => onNavigate("pgr_calendar")}
          className="flex cursor-pointer flex-col p-5"
        >
          <WidgetHeader
            label="周期倒计时"
            right={
              <span className="inline-flex items-center text-[#007AFF]">
                打卡
                <ChevronRight className="h-4 w-4" />
              </span>
            }
          />
          <div className="mt-3 flex flex-1 flex-col justify-between gap-2">
            {cycles.map((c) => (
              <Tile key={c.id} className="px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full ${
                        c.done
                          ? "bg-[#34C759] text-white"
                          : "border-[1.5px] border-[#C7C7CC] bg-white text-transparent"
                      }`}
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                    <span className="truncate text-[14px] font-semibold text-black">
                      {c.name}
                    </span>
                  </div>
                  <span className="kh-num shrink-0 text-[13px] font-bold text-black">
                    {c.days}
                    <span className="font-medium text-[#8E8E93]">天</span>
                    {c.hours}
                    <span className="font-medium text-[#8E8E93]">时</span>
                  </span>
                </div>
                <Progress
                  className="mt-2"
                  value={c.pct / 100}
                  height={5}
                  color={c.done ? IOS.green : IOS.blue}
                />
              </Tile>
            ))}
          </div>
        </Widget>

        {/* 当期研发池（首页保留卡池立绘） */}
        <HeroWidget
          tone="blue"
          onClick={() => onNavigate("pgr_calendar")}
          className="relative flex cursor-pointer flex-col justify-between overflow-hidden p-5"
        >
          <img
            key={featuredCardArt}
            src={featuredCardArt}
            alt={featuredBanner?.title || "当期研发池"}
            className="pointer-events-none absolute right-0 top-0 h-full w-[55%] object-cover object-top"
            style={{
              maskImage:
                "linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.75) 45%, rgba(0,0,0,1) 100%)",
              WebkitMaskImage:
                "linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.75) 45%, rgba(0,0,0,1) 100%)",
            }}
          />

          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2">
              <WidgetHeader label="当期研发池" onHero />
              {activeBanners.length > 1 && (
                <PillButton
                  variant="white"
                  size="sm"
                  className="px-2.5 py-1"
                  icon={<Repeat2 className="h-3 w-3" />}
                  onClick={(e) => {
                    e.stopPropagation();
                    setBannerIdx((prev) => (prev + 1) % activeBanners.length);
                  }}
                  title="切换下一个研发卡池"
                >
                  <span className="kh-num">
                    {safeBannerIdx + 1}/{activeBanners.length}
                  </span>
                </PillButton>
              )}
            </div>
            <h3 className="mt-2.5 max-w-[60%] truncate text-[20px] font-bold leading-tight">
              {featuredBanner?.title || "主题活动研发池"}
            </h3>
            <div className="mt-1 max-w-[60%] truncate text-[13px] text-white/80">
              {cal?.snapshot.clash_buff_title
                ? `历战词缀 · ${cal.snapshot.clash_buff_title}`
                : "60 抽必出当期 UP"}
            </div>
          </div>

          <div className="relative z-10 mt-4">
            <div className="text-[13px] font-semibold text-white/80">剩余</div>
            <div className="mt-1 flex items-baseline gap-2">
              <BigNumber value={bannerRem.days} unit="天" size={36} />
              <BigNumber value={bannerRem.hours} unit="时" size={36} />
            </div>
            <div className="mt-2 text-[12px] text-white/75">
              <span className="kh-num">{(cal?.snapshot.banners || []).length}</span> 个卡池 ·{" "}
              <span className="kh-num">{(cal?.snapshot.events || []).length}</span> 项活动
            </div>
          </div>
        </HeroWidget>
      </section>
    </div>
  );
}
