import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Bug,
  Database,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
} from "lucide-react";
import KuroLogo from "../../components/common/KuroLogo";
import UpdateCheckerCard from "../../components/common/UpdateCheckerCard";
import { useGsapStagger } from "../../hooks/useGsapReveal";
import type { AppMetaInfo, UpdateCheckResult } from "../../types";

interface AboutPageProps {
  updateCheckResult: UpdateCheckResult | null;
  onUpdateCheckResult: (res: UpdateCheckResult) => void;
}

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    tag: "ZERO INJECTION",
    title: "零注入 · 零权限守护",
    desc: "不修改游戏内存、不替换官方启动器、无需管理员权限，游玩期间零后台游戏扫描。",
  },
  {
    icon: Database,
    tag: "ENCRYPTED SQLITE",
    title: "本机随机密钥加密库",
    desc: "数据统一存入用户目录 kurohub.db，DPAPI 隔离保护随机主密钥，磁盘零明文防外部扫描。",
  },
  {
    icon: RefreshCw,
    tag: "AUTO SYNC & PRUNE",
    title: "双游日历实时同步",
    desc: "自动对接官方公告与 Wiki，换版本自动拉取新卡池与活动，并自动清理过期旧版残留。",
  },
  {
    icon: Sparkles,
    tag: "PORTABLE UPDATER",
    title: "绿色单文件原地升级",
    desc: "任意文件夹双击即可运行，每次启动静默检测新版本，支持 GitHub Releases 一键热更新。",
  },
];

export default function AboutPage({
  updateCheckResult,
  onUpdateCheckResult,
}: AboutPageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [meta, setMeta] = useState<AppMetaInfo | null>(null);

  useEffect(() => {
    invoke<AppMetaInfo>("get_app_meta")
      .then(setMeta)
      .catch(() => {});
  }, []);

  useGsapStagger(rootRef, []);

  const repoUrl = meta?.repo_url || "https://github.com/kohlarnhin/KuroHub";
  const openUrl = (url: string) => {
    invoke("open_external_url", { url }).catch(() => {});
  };

  return (
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-4 pt-1"
    >
      {/* 1. 页头 */}
      <section className="gsap-reveal flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10.5px] font-semibold tracking-[0.24em] text-[#6A88AC]">
            ABOUT · KUROHUB
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <h1 className="text-[32px] font-bold leading-none tracking-tight text-[#0E2240]">
              关于 KuroHub
            </h1>
            <span className="font-light tracking-[0.24em] text-[#6E88A8]">
              ABOUT
            </span>
          </div>
          <p className="mt-1 text-[12.5px] text-[#5B7290]">
            项目介绍、架构原则、本地加密数据目录与在线版本检查更新
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openUrl(`${repoUrl}/releases`)}
            className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold text-[#33527A] transition hover:border-[#9EC9F5] hover:bg-white hover:text-[#1F74DC]"
          >
            <Tag className="h-3.5 w-3.5" />
            历史版本
          </button>
          <button
            type="button"
            onClick={() => openUrl(`${repoUrl}/issues`)}
            className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold text-[#33527A] transition hover:border-[#9EC9F5] hover:bg-white hover:text-[#1F74DC]"
          >
            <Bug className="h-3.5 w-3.5" />
            反馈建议
          </button>
          <button
            type="button"
            onClick={() => openUrl(repoUrl)}
            className="kh-azure-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12px] font-bold"
          >
            <ExternalLink className="h-3.5 w-3.5 text-white" />
            开源仓库
          </button>
        </div>
      </section>

      {/* 2. 主介绍卡 */}
      <section className="gsap-reveal kh-glass-accent shrink-0 rounded-[22px] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <KuroLogo size={54} className="shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[22px] font-bold tracking-tight text-[#0E2240]">
                  KuroHub · 库洛游戏多端同步与账号中心
                </h2>
                <span className="rounded-full border border-[#B9DAFC] bg-white/95 px-2.5 py-0.5 font-mono text-[11.5px] font-bold text-[#1D6FD6]">
                  v{meta?.version || "1.0.1"}
                </span>
                <span className="rounded-full border border-[#CBEBD9] bg-[#F1FBF6] px-2.5 py-0.5 text-[11px] font-semibold text-[#168A5B]">
                  Windows PC · Tauri 2 + Rust + React
                </span>
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#3C5678]">
                专为 Windows PC 库洛游戏玩家打造的轻量单文件桌面助手，同时覆盖{" "}
                <strong className="text-[#0E2240]">《鸣潮》</strong> 与{" "}
                <strong className="text-[#0E2240]">《战双帕弥什》</strong>
                ：聚合本机多账号管理与主账号排序、跨服抽卡手账（支持 UIGF 导出）、官方实时版本日历与高难周期打卡、按需开启的 WeGame / Google Play 国际服零额外占盘共享同步、独立库街区多账号签到与按需角色数据查询，以及战双高难节点 Windows 原生桌面提醒。
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. 四列设计原则 */}
      <section className="grid shrink-0 grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {HIGHLIGHTS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.tag}
              className="gsap-reveal kh-glass-card flex flex-col justify-between rounded-[20px] p-4"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9.5px] font-semibold tracking-[0.15em] text-[#7D94B2]">
                    {item.tag}
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#DCEBFA] bg-[#F4F9FF] text-[#1D6FD6]">
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <h3 className="mt-2 text-[14.5px] font-bold text-[#0E2240]">
                  {item.title}
                </h3>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#5B7290]">
                  {item.desc}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      {/* 4. 版本更新与本地加密库面板（承接启动自动检查结果，支持卡片内滚动查看长更新日志） */}
      <div className="kh-card-scroll min-h-0 flex-1 overflow-y-auto pr-0.5">
        <UpdateCheckerCard
          initialResult={updateCheckResult}
          onCheckResult={onUpdateCheckResult}
        />
      </div>
    </div>
  );
}
