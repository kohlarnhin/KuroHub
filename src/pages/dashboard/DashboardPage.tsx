import React, { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Crown,
  FolderOpen,
  GitFork,
  Play,
  Repeat2,
  Settings,
} from "lucide-react";
import shorekeeperPortrait from "../../assets/shorekeeper-portrait.webp";
import { useGsapRing, useGsapStagger } from "../../hooks/useGsapReveal";
import type { HomeOverviewData } from "../../hooks/useHomeOverview";
import type { DiskStateMeta } from "../../hooks/useSyncWorkspace";
import type { AppConfig, EnvironmentSummary, NavKey } from "../../types";

interface DashboardPageProps {
  config: AppConfig | null;
  env: EnvironmentSummary | null;
  overview: HomeOverviewData;
  diskStateMeta: DiskStateMeta;
  isBusy: boolean;
  statusBannerSlot?: React.ReactNode;
  onNavigate: (key: NavKey) => void;
  onOpenGachaAccount: (accountKey: string | null) => void;
  onLaunch: (channel: "cn" | "wegame" | "gp") => void;
  onSelectHeroPoster?: (posterUrl: string) => void;
}

function splitRemaining(endUnix: number, nowUnix: number) {
  const diff = Math.max(0, endUnix - nowUnix);
  return {
    diff,
    days: Math.floor(diff / 86400),
    hours: Math.floor((diff % 86400) / 3600),
  };
}

function compactPath(raw: string | null | undefined): string {
  if (!raw) return "未配置鸣潮目录";
  const parts = raw.split("\\").filter(Boolean);
  if (parts.length <= 3) return raw;
  return `${parts[0]}\\${parts[1]}\\${parts[2]}`;
}

export default function DashboardPage({
  config,
  env,
  overview,
  diskStateMeta,
  isBusy,
  statusBannerSlot,
  onNavigate,
  onOpenGachaAccount,
  onLaunch,
  onSelectHeroPoster,
}: DashboardPageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const pityRingRef = useRef<SVGCircleElement>(null);
  const multiEnabled = Boolean(config?.multi_channel_enabled);
  const [selectedChannel, setSelectedChannel] = useState<"cn" | "wegame" | "gp">(
    () => (env?.disk_state.state === "global" ? "gp" : "cn")
  );
  const [gachaIdx, setGachaIdx] = useState(0);
  const [bannerIdx, setBannerIdx] = useState(0);
  const nowUnix = Math.floor(Date.now() / 1000);

  // 主账号：若仅 1 个账号默认为主账号；首页欢迎语与默认抽卡卡片始终以主账号为准
  const mainAcc = overview.wuwaPrimaryAccount;
  const gachaList = overview.wuwaGachaList;
  const cal = overview.wuwaCalendar;

  // 当主账号或排序变化时，首页抽卡卡片自动对齐到主账号所在索引
  useEffect(() => {
    if (!mainAcc || gachaList.length === 0) {
      setGachaIdx(0);
      return;
    }
    const idx = gachaList.findIndex(
      (g) => g.account_key === mainAcc.account_key
    );
    setGachaIdx(idx >= 0 ? idx : 0);
  }, [mainAcc?.account_key, gachaList]);

  const safeGachaIdx = gachaList.length > 0 ? gachaIdx % gachaList.length : 0;
  const gacha = gachaList[safeGachaIdx] ?? overview.wuwaPrimaryGacha;

  const roleName =
    mainAcc?.alias?.trim() ||
    mainAcc?.role_name?.trim() ||
    overview.wuwaPrimaryGacha?.alias?.trim() ||
    overview.wuwaPrimaryGacha?.role_name?.trim() ||
    "漂泊者";
  const versionCode =
    cal?.snapshot.version.version_code || env?.cn_info?.version || "--";
  const versionName = cal?.snapshot.version.version_name || "版本同步中";

  const nextOpenDays = useMemo(() => {
    const u = cal?.snapshot.version.next_open_unix || 0;
    if (u <= nowUnix) return null;
    return Math.max(1, Math.ceil((u - nowUnix) / 86400));
  }, [cal, nowUnix]);

  const charPity = gacha?.char_up_pity ?? 0;
  const charCap = gacha?.char_up_cap ?? 80;
  const ringR = 40;
  const ringC = 2 * Math.PI * ringR;

  useGsapStagger(rootRef, [overview.loaded]);
  useGsapRing(pityRingRef, ringC, charPity / Math.max(1, charCap), [
    charPity,
    charCap,
    gacha?.account_key,
  ]);

  const cycles = useMemo(() => {
    const raw = cal?.endgame_cycles || [];
    if (raw.length > 0) {
      return raw.slice(0, 4).map((c) => {
        const rem = splitRemaining(c.end_unix, nowUnix);
        const totalSpan = Math.max(1, c.end_unix - c.start_unix);
        const elapsedRatio = Math.min(
          0.95,
          Math.max(0.08, (nowUnix - c.start_unix) / totalSpan)
        );
        const done =
          mainAcc != null && c.completed_accounts.includes(mainAcc.account_key);
        return {
          id: c.id,
          name: c.name,
          days: rem.days,
          hours: rem.hours,
          pct: Math.round(elapsedRatio * 100),
          done,
        };
      });
    }
    return [
      { id: "tower", name: "逆境深塔", days: 22, hours: 6, pct: 22, done: false },
      { id: "whiwa", name: "冥歌海墟", days: 8, hours: 6, pct: 71, done: false },
      { id: "matrix", name: "终焉矩阵", days: 9, hours: 6, pct: 64, done: false },
      { id: "gateways", name: "千道门扉的异想", days: 1, hours: 3, pct: 84, done: false },
    ];
  }, [cal, nowUnix, mainAcc]);

  const activeUpBanners = useMemo(() => {
    const all = cal?.snapshot.banners || [];
    const active = all.filter((b) => b.end_unix === 0 || b.end_unix > nowUnix);
    const list = active.length > 0 ? active : all;
    const catRank = (cat: string) =>
      cat === "char_up"
        ? 0
        : cat === "reverb_char"
          ? 1
          : cat === "weapon_up"
            ? 2
            : 3;
    return [...list].sort((a, b) => {
      const ra = catRank(a.category);
      const rb = catRank(b.category);
      if (ra !== rb) return ra - rb;
      const da =
        a.end_unix > nowUnix ? a.end_unix - nowUnix : Number.MAX_SAFE_INTEGER;
      const db =
        b.end_unix > nowUnix ? b.end_unix - nowUnix : Number.MAX_SAFE_INTEGER;
      return da - db;
    });
  }, [cal, nowUnix]);

  const safeBannerIdx =
    activeUpBanners.length > 0 ? bannerIdx % activeUpBanners.length : 0;
  const featuredBanner = activeUpBanners[safeBannerIdx] || null;

  useEffect(() => {
    if (!onSelectHeroPoster) return;
    const p =
      featuredBanner?.poster_url || cal?.snapshot.featured_poster_url || "";
    onSelectHeroPoster(p);
  }, [featuredBanner, cal?.snapshot.featured_poster_url, onSelectHeroPoster]);

  const verInfo = cal?.snapshot.version;
  const [verPulls, setVerPulls] = useState<{ f2p: number; monthly: number; bp: number } | null>(null);
  useEffect(() => {
    let alive = true;
    invoke<any>("get_wuwa_version_resources", { forceRefresh: false })
      .then((data) => {
        if (!alive) return;
        const list: any[] = data?.dataset?.versions || [];
        const code = (verInfo?.version_code || "").trim();
        const v = list.find((x) => x.version_code === code) ?? list[0];
        if (v)
          setVerPulls({
            f2p: v.totals.f2p.limited_char_pulls,
            monthly: v.totals.monthly.limited_char_pulls,
            bp: v.totals.monthly_bp.limited_char_pulls,
          });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [verInfo?.version_code]);
  const nextVer = useMemo(() => {
    const unix = verInfo?.next_open_unix || 0;
    const t = verInfo?.next_open_time || "";
    let day = t.length >= 10 ? t.slice(5, 10) : "";
    if (!day && unix > 0) {
      const d = new Date(unix * 1000);
      day = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
    const days = unix > nowUnix ? Math.ceil((unix - nowUnix) / 86400) : 0;
    return { day, days };
  }, [verInfo?.next_open_unix, verInfo?.next_open_time, nowUnix]);

  const featuredRem = useMemo(() => {
    if (!featuredBanner || featuredBanner.end_unix <= nowUnix) {
      const vEnd = cal?.snapshot.version.end_unix || nowUnix + 10 * 86400;
      return splitRemaining(vEnd, nowUnix);
    }
    return splitRemaining(featuredBanner.end_unix, nowUnix);
  }, [featuredBanner, cal, nowUnix]);

  const featuredTitle =
    featuredBanner?.five_stars?.[0] ||
    featuredBanner?.title?.split("·")[0]?.trim() ||
    "当期 UP 唤取";

  const featuredCategoryLabel =
    featuredBanner?.category === "weapon_up"
      ? "武器活动唤取"
      : featuredBanner?.category === "reverb_char"
        ? "忆旅复刻角色"
        : featuredBanner?.category === "reverb_weapon"
          ? "忆旅复刻武器"
          : "当期 UP 唤取";

  const featuredSubtitle =
    featuredBanner?.title && featuredBanner.title !== featuredTitle
      ? `${featuredBanner.title} · 限时 UP`
      : "专武与复刻卡池同步 UP";

  const featuredCardArt =
    featuredBanner?.icon_urls?.[0] ||
    featuredBanner?.poster_url ||
    cal?.snapshot.featured_portrait_url ||
    shorekeeperPortrait;

  const gachaAccountTag = gacha
    ? gacha.alias?.trim() ||
      gacha.role_name?.trim() ||
      `${gacha.server_label} · ${gacha.uid.slice(-4)}`
    : "";
  const isShowingMainGacha =
    Boolean(mainAcc && gacha && gacha.account_key === mainAcc.account_key);

  const activeBannerCount = (cal?.snapshot.banners || []).filter(
    (b) => b.end_unix === 0 || b.end_unix > nowUnix
  ).length;
  const activeEventCount = (cal?.snapshot.events || []).filter(
    (e) => e.end_unix === 0 || e.end_unix > nowUnix
  ).length;
  const towerDays = cycles[0]?.days ?? 22;

  const launchChannel: "cn" | "wegame" | "gp" = multiEnabled
    ? selectedChannel
    : "cn";
  const launchLabel =
    launchChannel === "wegame"
      ? "启动 WeGame"
      : launchChannel === "gp"
        ? "切态启动国际服"
        : "启动鸣潮";

  return (
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1480px] flex-col justify-between gap-4"
    >
      {/* ==================== 1. 左侧聚焦舞台（消息提示 + 欢迎区 + 紧凑启动区，右侧 100% 完整留给角色立绘） ==================== */}
      <section className="gsap-reveal relative flex min-h-0 flex-1 flex-col justify-center">
        <div className="flex w-full max-w-[545px] flex-col gap-4">
          {/* 仅占左侧区域的提示条，绝不横跨遮挡右侧角色 */}
          {statusBannerSlot}

          {/* 版本状态药丸 */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C6E1FA] bg-white/95 px-3 py-1 text-[11.5px] font-semibold text-[#175EB8] shadow-[0_4px_12px_rgba(29,111,214,0.08)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1F74DC]" />
              v{versionCode} · {versionName}
            </span>

            {nextOpenDays !== null && (
              <span className="kh-light-pill rounded-full px-3 py-1 text-[11.5px] font-medium text-[#425B7A]">
                距下版本开服{" "}
                <span className="font-mono font-bold text-[#0F1F38]">
                  {nextOpenDays}
                </span>{" "}
                天
              </span>
            )}

            <span className="kh-light-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-medium text-[#2E5E4E]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#16B37D]" />
              {multiEnabled ? diskStateMeta.label : "国服 · 官服就绪"}
            </span>
          </div>

          {/* 标题与主账号欢迎语 */}
          <div>
            <div className="font-mono text-[10.5px] font-semibold tracking-[0.26em] text-[#6A88AC]">
              RESONANCE ARCHIVE · SOLARIS-3
            </div>
            <h1 className="mt-1.5 text-[46px] font-bold leading-none tracking-tight text-[#0E2240]">
              鸣潮
            </h1>
            <div className="mt-2 flex items-center gap-3 text-[12.5px] font-light tracking-[0.28em] text-[#5B7596]">
              <span className="h-[1px] w-7 bg-[#8DB2DC]" />
              <span>WUTHERING WAVES</span>
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-[#4C6482]">
              欢迎回来，
              <span className="font-bold text-[#0F1F38]">{roleName}</span>。
              逆境深塔本期还有{" "}
              <span className="font-mono font-bold text-[#1F74DC]">
                {towerDays} 天
              </span>
              ，
              {overview.wuwaPrimaryGacha
                ? `主账号角色 UP 池已垫 ${overview.wuwaPrimaryGacha.char_up_pity} 抽（累计 ${overview.wuwaPrimaryGacha.total_pulls.toLocaleString()} 抽）。`
                : "前往「抽卡手账」可手动同步并永久归档唤取记录。"}
            </p>
          </div>

          {/* 左侧紧凑启动卡片（不再横跨整行！） */}
          <div className="kh-launch-dock rounded-[20px] p-4 space-y-3">
            {multiEnabled && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 rounded-full border border-[#CCE2FA] bg-[#F2F8FF] p-0.5 text-[11.5px]">
                  {(
                    [
                      { id: "cn", label: "国服" },
                      { id: "wegame", label: "WeGame" },
                      { id: "gp", label: "国际服 GP" },
                    ] as const
                  ).map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedChannel(ch.id)}
                      className={`rounded-full px-3 py-1 transition ${
                        selectedChannel === ch.id
                          ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                          : "font-medium text-[#566C8A] hover:text-[#0F1F38]"
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate("multi_channel")}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-[#1F74DC] transition hover:bg-[#EAF4FF]"
                >
                  <GitFork className="h-3.5 w-3.5" />
                  版本同步 →
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] font-medium text-[#7D94B2]">
                  {multiEnabled ? `当前磁盘态：${diskStateMeta.label}` : "安装目录"}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[12px] font-semibold text-[#0F1F38]">
                  <span className="truncate">
                    {compactPath(env?.cn_resolved)}
                  </span>
                  {env?.cn_resolved && (
                    <button
                      type="button"
                      onClick={() =>
                        invoke("open_channel_folder", { channel: "cn" })
                      }
                      className="shrink-0 rounded-md p-0.5 text-[#7D94B2] transition hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
                      title="打开目录"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {!multiEnabled && (
                  <button
                    type="button"
                    onClick={() => onNavigate("paths")}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#CBE2FA] bg-white px-3 py-2 text-[12px] font-semibold text-[#2E486B] transition hover:border-[#1F74DC] hover:text-[#1F74DC]"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    配置
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onLaunch(launchChannel)}
                  disabled={isBusy}
                  className="kh-azure-btn inline-flex items-center gap-2 rounded-xl px-5 py-2 text-[13px] font-bold disabled:opacity-50"
                >
                  <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-white/25 text-white">
                    <Play className="ml-0.5 h-2.5 w-2.5 fill-white" />
                  </span>
                  <span>{launchLabel}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 2. 底部三列纯白珠光 Bento 卡片 ==================== */}
      <section className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 左卡：抽卡手账（默认显示主账号，点按钮按账号管理排序循环切换） */}
        <div
          onClick={() => onOpenGachaAccount(gacha?.account_key ?? null)}
          className="gsap-reveal kh-glass-card kh-glass-card-hover col-span-12 cursor-pointer rounded-[22px] p-5 lg:col-span-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#7D94B2]">
                CONVENE LOG
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#6B819E]">
                <span>抽卡手账</span>
                {gachaAccountTag && (
                  <span className="inline-flex max-w-[120px] items-center gap-0.5 truncate rounded bg-[#EAF4FF] px-1.5 py-[1px] font-medium text-[#1E68C8]">
                    {isShowingMainGacha && (
                      <Crown className="h-2.5 w-2.5 shrink-0 text-[#D49A2A]" />
                    )}
                    <span className="truncate">{gachaAccountTag}</span>
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 text-[16px] font-bold text-[#0F1F38]">
                角色 UP 实时水位
              </h2>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {gacha && gacha.total_5050_count > 0 && (
                <span className="rounded-full bg-[#E8F3FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1E68C8]">
                  不歪 {Math.round(gacha.win_5050_rate)}%
                </span>
              )}
              {gachaList.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setGachaIdx((prev) => (prev + 1) % gachaList.length);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-[#CBE0F7] bg-white px-2 text-[11px] font-semibold text-[#1E68C8] transition hover:border-[#1F74DC] hover:bg-[#EAF4FF]"
                  title="按账号排序切换到下一个账号（循环）"
                >
                  <Repeat2 className="h-3 w-3" />
                  <span className="font-mono text-[10px]">
                    {safeGachaIdx + 1}/{gachaList.length}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-4">
            <div className="relative h-[96px] w-[96px] shrink-0">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
                <defs>
                  <linearGradient
                    id="home-pity-grad"
                    x1="0"
                    y1="0"
                    x2="100"
                    y2="100"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#1E6FD6" />
                    <stop offset="100%" stopColor="#4BC3FA" />
                  </linearGradient>
                </defs>
                <circle
                  cx="50"
                  cy="50"
                  r={ringR}
                  fill="none"
                  stroke="#E8F0F8"
                  strokeWidth="8.5"
                />
                <circle
                  ref={pityRingRef}
                  cx="50"
                  cy="50"
                  r={ringR}
                  fill="none"
                  stroke="url(#home-pity-grad)"
                  strokeWidth="8.5"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  strokeDashoffset={ringC}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-[26px] font-bold leading-none text-[#0F1F38]">
                  {charPity}
                </span>
                <span className="mt-1 font-mono text-[10px] text-[#7D94B2]">
                  / {charCap} 抽
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-baseline justify-between text-[12px]">
                <span className="text-[#6B819E]">累计唤取</span>
                <span className="font-mono font-bold text-[#0F1F38]">
                  {gacha
                    ? `${gacha.total_pulls.toLocaleString()} 抽 · ${gacha.five_star_count} 金`
                    : "待导入"}
                </span>
              </div>
              <div className="flex items-baseline justify-between text-[12px]">
                <span className="text-[#6B819E]">平均出金</span>
                <span className="font-mono font-bold text-[#1F74DC]">
                  {gacha && gacha.avg_five_star_pity > 0
                    ? `${gacha.avg_five_star_pity.toFixed(1)} 抽 / 金`
                    : "--"}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {gacha && gacha.recent_five_stars.length > 0 ? (
                  gacha.recent_five_stars.slice(0, 3).map((item, idx) => {
                    const chipCls =
                      item.pity <= 25
                        ? "bg-[#FFF5DE] text-[#9A6816]"
                        : item.pity >= 65
                          ? "bg-[#FDECEF] text-[#B83B52]"
                          : "bg-[#E8F3FF] text-[#1D63BD]";
                    return (
                      <span
                        key={`${item.name}-${idx}`}
                        className={`rounded-lg px-2 py-0.5 text-[10.5px] font-semibold ${chipCls}`}
                      >
                        {item.name} {item.pity}
                      </span>
                    );
                  })
                ) : (
                  <span className="text-[11px] text-[#8396B0]">
                    点击进入抽卡手账同步
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 中卡：周期倒计时 */}
        <div
          onClick={() => onNavigate("calendar")}
          className="gsap-reveal kh-glass-card kh-glass-card-hover col-span-12 cursor-pointer rounded-[22px] p-5 lg:col-span-3"
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#7D94B2]">
                CYCLE MONITOR
              </div>
              <div className="mt-0.5 text-[11px] text-[#6B819E]">周期倒计时</div>
              <h2 className="mt-0.5 text-[16px] font-bold text-[#0F1F38]">
                高难刷新提醒
              </h2>
            </div>
            <span className="text-[12px] font-semibold text-[#1F74DC]">
              打卡 →
            </span>
          </div>

          <div className="mt-2.5 space-y-2">
            {cycles.map((c) => (
              <div key={c.id}>
                <div className="flex items-center justify-between text-[12px]">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-3.5 w-3.5 items-center justify-center rounded-full border ${
                        c.done
                          ? "border-[#1F74DC] bg-[#1F74DC] text-white"
                          : "border-[#B4CBE8] bg-white text-transparent"
                      }`}
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                    <span className="font-semibold text-[#0F1F38]">{c.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[#556985]">
                    剩{" "}
                    <strong className="font-bold text-[#0F1F38]">
                      {c.days}天 {c.hours}时
                    </strong>
                  </span>
                </div>

                <div className="relative mt-1 h-[5px] w-full rounded-full bg-[#E6EFF8]">
                  <div
                    className="kh-glow-bar relative h-full rounded-full transition-all duration-700"
                    style={{ width: `${c.pct}%` }}
                  >
                    <span className="absolute -right-1.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border-[2px] border-[#2993EC] bg-white shadow-[0_0_8px_rgba(41,147,236,0.5)]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 右卡：当期 UP 唤取（一键循环切池 + 切图 + 联动背景海报） */}
        <div
          onClick={() => onNavigate("calendar")}
          className="gsap-reveal kh-glass-accent relative col-span-12 flex cursor-pointer flex-col justify-between overflow-hidden rounded-[22px] p-5 lg:col-span-3"
        >
          <img
            key={featuredCardArt}
            src={featuredCardArt}
            alt={featuredTitle}
            className="pointer-events-none absolute right-0 top-0 h-full w-[56%] object-cover object-top opacity-75 transition-opacity duration-300"
            style={{
              maskImage:
                "linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.68) 44%, rgba(0,0,0,1) 100%)",
              WebkitMaskImage:
                "linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.68) 44%, rgba(0,0,0,1) 100%)",
            }}
          />

          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-[10px] font-semibold tracking-[0.18em] text-[#4C7EB8]">
                FEATURED CONVENE
              </div>
              {activeUpBanners.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setBannerIdx((prev) => (prev + 1) % activeUpBanners.length);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-[#BBD9F7] bg-white/90 px-2.5 text-[11px] font-semibold text-[#1A65C6] shadow-sm backdrop-blur-md transition hover:border-[#1F74DC] hover:bg-white"
                  title="切换下一个当期 UP 卡池（循环切换）"
                >
                  <Repeat2 className="h-3 w-3" />
                  <span className="font-mono text-[10px]">
                    {safeBannerIdx + 1}/{activeUpBanners.length}
                  </span>
                </button>
              )}
            </div>
            <span className="mt-1.5 inline-block rounded-full border border-[#C6E1FA] bg-white/90 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#1B68C9]">
              {featuredCategoryLabel}
            </span>

            <h3 className="mt-2.5 max-w-[150px] truncate text-[20px] font-bold tracking-tight text-[#0E2240]">
              {featuredTitle}
            </h3>
            <div className="mt-0.5 max-w-[150px] truncate text-[12px] font-medium text-[#466B98]">
              {featuredSubtitle}
            </div>

            <p className="mt-2.5 max-w-[160px] text-[11.5px] leading-relaxed text-[#566C8A]">
              {activeBannerCount} 个当期卡池与 {activeEventCount}{" "}
              项官方活动实时同步，每小时本地缓存。
            </p>
          </div>

          <div className="relative z-10 mt-4 flex items-baseline justify-between border-t border-[#D2E6FA] pt-3">
            <span className="text-[11.5px] font-medium text-[#566C8A]">
              剩余时间
            </span>
            <div className="rounded-lg bg-white/80 px-2.5 py-0.5 font-mono text-[#0E2240] backdrop-blur-sm">
              <span className="text-[19px] font-bold text-[#1A65C6]">
                {featuredRem.days}
              </span>
              <span className="mx-1 text-[11px] text-[#566C8A]">天</span>
              <span className="text-[19px] font-bold text-[#1A65C6]">
                {featuredRem.hours}
              </span>
              <span className="ml-1 text-[11px] text-[#566C8A]">时</span>
            </div>
          </div>
        </div>

        {/* 第四卡：当前版本资源 + 下版本开启日期 */}
        <div
          onClick={() => onNavigate("resources")}
          className="gsap-reveal kh-glass-card kh-glass-card-hover col-span-12 flex cursor-pointer flex-col rounded-[22px] p-5 lg:col-span-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#7D94B2]">
                VERSION SUPPLY
              </div>
              <div className="mt-0.5 text-[11px] text-[#6B819E]">
                {verInfo ? `当前版本 v${verInfo.version_code}` : "当前版本"}
              </div>
              <h2 className="mt-0.5 truncate text-[16px] font-bold text-[#0F1F38]" title={verInfo?.version_name}>
                {verInfo?.version_name || "版本资源"}
              </h2>
            </div>
            <span className="shrink-0 text-[12px] font-semibold text-[#1F74DC]">明细 →</span>
          </div>

          <div className="mt-3 text-[11px] text-[#6B819E]">本版本可得限定角色抽</div>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {[
              { k: "零氪", v: verPulls?.f2p },
              { k: "小月卡", v: verPulls?.monthly },
              { k: "大小月卡", v: verPulls?.bp },
            ].map((t) => (
              <div key={t.k} className="min-w-0 rounded-xl bg-white/70 px-2.5 py-2">
                <div className="truncate text-[11px] text-[#6B819E]">{t.k}</div>
                <div className="mt-0.5 truncate font-mono text-[18px] font-bold text-[#0F1F38]">
                  {t.v !== undefined ? t.v.toFixed(1) : "--"}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-auto flex items-baseline justify-between border-t border-[#D2E6FA] pt-3">
            <span className="text-[11.5px] font-medium text-[#566C8A]">
              下版本 {nextVer.day || "待定"} 开启
            </span>
            <span className="font-mono text-[12px] text-[#566C8A]">
              还有 <strong className="text-[16px] font-bold text-[#1A65C6]">{nextVer.days}</strong> 天
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
