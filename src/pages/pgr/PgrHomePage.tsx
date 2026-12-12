import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  Crown,
  FolderOpen,
  Loader2,
  Play,
  Repeat2,
  Settings,
  Users,
} from "lucide-react";
import shorekeeperPortrait from "../../assets/shorekeeper-portrait.webp";
import NoticeBanner from "../../components/common/NoticeBanner";
import { useGsapStagger } from "../../hooks/useGsapReveal";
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

export default function PgrHomePage({
  overview,
  isBusy,
  onNavigate,
}: PgrHomePageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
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

  useGsapStagger(rootRef, [overview.loaded]);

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

  return (
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col justify-between gap-4"
    >
      {/* 1. 左侧聚焦舞台（提示 + 欢迎区 + 紧凑启动卡，右侧完全让出给版本视觉图） */}
      <section className="gsap-reveal relative flex min-h-0 flex-1 flex-col justify-center">
        <div className="flex w-full max-w-[545px] flex-col gap-4">
          {notice && (
            <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C6E1FA] bg-white/95 px-3 py-1 text-[11.5px] font-semibold text-[#175EB8] shadow-[0_4px_12px_rgba(29,111,214,0.08)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1F74DC]" />
              v{pgrEnv?.version || "4.9.1"} · {verTitle.replace(/【|】/g, "")}
            </span>
            <span className="kh-light-pill rounded-full px-3 py-1 text-[11.5px] font-medium text-[#425B7A]">
              本期剩余{" "}
              <span className="font-mono font-bold text-[#0F1F38]">
                {verRem.days} 天 {verRem.hours} 时
              </span>
            </span>
            <span className="kh-light-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-medium text-[#2E5E4E]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#16B37D]" />
              {pgrEnv?.is_running ? "战双运行中" : "官方国服就绪"}
            </span>
          </div>

          <div>
            <div className="font-mono text-[10.5px] font-semibold tracking-[0.26em] text-[#6A88AC]">
              COMMAND ARCHIVE · BABYLONIA
            </div>
            <h1 className="mt-1.5 text-[44px] font-bold leading-none tracking-tight text-[#0E2240]">
              战双帕弥什
            </h1>
            <div className="mt-2 flex items-center gap-3 text-[12.5px] font-light tracking-[0.26em] text-[#5B7596]">
              <span className="h-[1px] w-7 bg-[#8DB2DC]" />
              <span>PUNISHING : GRAY RAVEN</span>
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-[#4C6482]">
              欢迎回来，指挥官{" "}
              <span className="font-bold text-[#0F1F38]">
                {cmd?.alias?.trim() || cmd?.role_name || "未扫描"}
              </span>
              。已同步战双官方 Wiki 版本研发池、幻痛囚笼轮换与历战映射词缀。
            </p>
          </div>

          {/* 左侧紧凑启动卡 */}
          <div className="kh-launch-dock rounded-[20px] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] font-medium text-[#7D94B2]">
                  官方国服安装目录 · 零注入直启
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[12px] font-semibold text-[#0F1F38]">
                  <span className="truncate">
                    {compactPath(pgrEnv?.game_dir_resolved)}
                  </span>
                  {pgrEnv?.game_dir_resolved && (
                    <button
                      type="button"
                      onClick={() => invoke("open_pgr_folder").catch(() => {})}
                      className="shrink-0 rounded-md p-0.5 text-[#7D94B2] transition hover:bg-[#EAF4FF] hover:text-[#1F74DC]"
                      title="打开目录"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate("pgr_settings")}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#CBE2FA] bg-white px-3 py-2 text-[12px] font-semibold text-[#2E486B] transition hover:border-[#1F74DC] hover:text-[#1F74DC]"
                >
                  <Settings className="h-3.5 w-3.5" />
                  配置
                </button>

                <button
                  type="button"
                  onClick={handleLaunchPgr}
                  disabled={launching || isBusy}
                  className="kh-azure-btn inline-flex items-center gap-2 rounded-xl px-5 py-2 text-[13px] font-bold disabled:opacity-50"
                >
                  <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-white/25 text-white">
                    {launching ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Play className="ml-0.5 h-2.5 w-2.5 fill-white" />
                    )}
                  </span>
                  <span>启动战双</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. 底部三列 Bento 卡片 */}
      <section className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          onClick={() => onNavigate("pgr_accounts")}
          className="gsap-reveal kh-glass-card kh-glass-card-hover col-span-12 cursor-pointer rounded-[22px] p-5 lg:col-span-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#7D94B2]">
                COMMANDER PROFILE
              </div>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[#6B819E]">
                {isCardMainCmd && <Crown className="h-3 w-3 text-[#D49A2A]" />}
                <span>{isCardMainCmd ? "主指挥官档案" : "指挥官档案"}</span>
              </div>
              <h2 className="mt-0.5 truncate text-[16px] font-bold text-[#0F1F38]">
                {cardCmd?.alias?.trim() || cardCmd?.role_name || "待识别指挥官"}
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="rounded-full bg-[#E8F3FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1E68C8]">
                {cardCmd?.server_name || "星火服"}
              </span>
              {pgrList.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPgrAccIdx((prev) => (prev + 1) % pgrList.length);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-[#CBE0F7] bg-white px-2 text-[11px] font-semibold text-[#1E68C8] transition hover:border-[#1F74DC] hover:bg-[#EAF4FF]"
                  title="按账号排序切换到下一位指挥官（循环）"
                >
                  <Repeat2 className="h-3 w-3" />
                  <span className="font-mono text-[10px]">
                    {safePgrIdx + 1}/{pgrList.length}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1E6FD6] to-[#42BDF5] text-[18px] font-bold text-white shadow-[0_8px_18px_rgba(31,116,220,0.25)]">
              {(cardCmd?.alias?.trim() || cardCmd?.role_name || "指").slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[#6B819E]">指挥官 UID</span>
                <span className="font-mono font-bold text-[#0F1F38]">
                  {cardCmd?.uid || "--"}
                </span>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[#6B819E]">指挥官等级</span>
                <span className="font-mono font-bold text-[#1F74DC]">
                  {cardCmd?.role_level ? `Lv.${cardCmd.role_level}` : "--"}
                </span>
              </div>
              <div className="flex items-center gap-1.5 pt-0.5 text-[11px] text-[#6B819E]">
                <Users className="h-3.5 w-3.5 text-[#1F74DC]" />
                <span>本机共发现 {overview.pgrAccountsCount} 个活跃指挥官 →</span>
              </div>
            </div>
          </div>
        </div>

        <div
          onClick={() => onNavigate("pgr_calendar")}
          className="gsap-reveal kh-glass-card kh-glass-card-hover col-span-12 cursor-pointer rounded-[22px] p-5 lg:col-span-4"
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

          <div className="mt-4 space-y-3.5">
            {cycles.map((c) => (
              <div key={c.id}>
                <div className="flex items-center justify-between text-[12.5px]">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                        c.done
                          ? "border-[#1F74DC] bg-[#1F74DC] text-white"
                          : "border-[#B4CBE8] bg-white text-transparent"
                      }`}
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                    <span className="font-semibold text-[#0F1F38]">{c.name}</span>
                  </div>
                  <span className="font-mono text-[11.5px] text-[#556985]">
                    剩{" "}
                    <strong className="font-bold text-[#0F1F38]">
                      {c.days}天 {c.hours}时
                    </strong>
                  </span>
                </div>
                <div className="relative mt-1.5 h-[5.5px] w-full rounded-full bg-[#E6EFF8]">
                  <div
                    className="kh-glow-bar relative h-full rounded-full transition-all duration-700"
                    style={{ width: `${c.pct}%` }}
                  >
                    <span className="absolute -right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-[2.5px] border-[#2993EC] bg-white shadow-[0_0_8px_rgba(41,147,236,0.5)]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          onClick={() => onNavigate("pgr_calendar")}
          className="gsap-reveal kh-glass-accent relative col-span-12 flex cursor-pointer flex-col justify-between overflow-hidden rounded-[22px] p-5 lg:col-span-4"
        >
          <img
            key={featuredCardArt}
            src={featuredCardArt}
            alt={featuredBanner?.title || "当期研发池"}
            className="pointer-events-none absolute right-0 top-0 h-full w-[56%] object-cover object-center opacity-70 transition-opacity duration-300"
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
                FEATURED RESEARCH
              </div>
              {activeBanners.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setBannerIdx((prev) => (prev + 1) % activeBanners.length);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-[#BBD9F7] bg-white/90 px-2.5 text-[11px] font-semibold text-[#1A65C6] shadow-sm backdrop-blur-md transition hover:border-[#1F74DC] hover:bg-white"
                  title="切换下一个研发卡池（循环切换）"
                >
                  <Repeat2 className="h-3 w-3" />
                  <span className="font-mono text-[10px]">
                    {safeBannerIdx + 1}/{activeBanners.length}
                  </span>
                </button>
              )}
            </div>
            <span className="mt-1.5 inline-block rounded-full border border-[#C6E1FA] bg-white/90 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#1B68C9]">
              当期研发池
            </span>

            <h3 className="mt-2.5 max-w-[205px] truncate text-[20px] font-bold tracking-tight text-[#0E2240]">
              {featuredBanner?.title || "主题活动研发池"}
            </h3>
            <div className="mt-0.5 max-w-[205px] truncate text-[12px] font-medium text-[#466B98]">
              {cal?.snapshot.clash_buff_title
                ? `历战映射词缀 · ${cal.snapshot.clash_buff_title}`
                : "60 抽 100% 当期 UP 机体"}
            </div>

            <p className="mt-2.5 max-w-[205px] text-[11.5px] leading-relaxed text-[#566C8A]">
              {(cal?.snapshot.banners || []).length} 个研发卡池与{" "}
              {(cal?.snapshot.events || []).length} 项官方活动实时同步，每小时本地缓存。
            </p>
          </div>

          <div className="relative z-10 mt-4 flex items-baseline justify-between border-t border-[#D2E6FA] pt-3">
            <span className="text-[11.5px] font-medium text-[#566C8A]">
              剩余时间
            </span>
            <div className="rounded-lg bg-white/80 px-2.5 py-0.5 font-mono text-[#0E2240] backdrop-blur-sm">
              <span className="text-[19px] font-bold text-[#1A65C6]">
                {bannerRem.days}
              </span>
              <span className="mx-1 text-[11px] text-[#566C8A]">天</span>
              <span className="text-[19px] font-bold text-[#1A65C6]">
                {bannerRem.hours}
              </span>
              <span className="ml-1 text-[11px] text-[#566C8A]">时</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
