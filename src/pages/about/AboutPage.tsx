import React, { useEffect, useState } from "react";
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
import { HeroWidget, PageHeader, PillButton, TINT, TintWidget, type Tone } from "../../components/ui/ios";
import type { AppMetaInfo, UpdateCheckResult } from "../../types";

interface AboutPageProps {
  updateCheckResult: UpdateCheckResult | null;
  onUpdateCheckResult: (res: UpdateCheckResult) => void;
}

const HIGHLIGHTS: {
  icon: typeof ShieldCheck;
  tone: Tone;
  title: string;
  desc: string;
}[] = [
  {
    icon: ShieldCheck,
    tone: "blue",
    title: "零注入",
    desc: "不改游戏内存、不替换官方启动器、无需管理员权限。",
  },
  {
    icon: Database,
    tone: "green",
    title: "加密存储",
    desc: "数据存入 kurohub.db，随机主密钥经 DPAPI 保护，磁盘零明文。",
  },
  {
    icon: RefreshCw,
    tone: "purple",
    title: "日历同步",
    desc: "对接官方公告与 Wiki，换版本自动拉新卡池并清理旧数据。",
  },
  {
    icon: Sparkles,
    tone: "orange",
    title: "原地升级",
    desc: "任意目录双击运行，启动静默检测，GitHub 一键更新。",
  },
];

const FEATURES = [
  "多账号管理",
  "抽卡手账 · UIGF",
  "版本日历",
  "周期打卡",
  "多渠道共享",
  "库街区签到",
  "桌面提醒",
];

export default function AboutPage({
  updateCheckResult,
  onUpdateCheckResult,
}: AboutPageProps) {
  const [meta, setMeta] = useState<AppMetaInfo | null>(null);

  useEffect(() => {
    invoke<AppMetaInfo>("get_app_meta")
      .then(setMeta)
      .catch(() => {});
  }, []);


  const repoUrl = meta?.repo_url || "https://github.com/kohlarnhin/KuroHub";
  const openUrl = (url: string) => {
    invoke("open_external_url", { url }).catch(() => {});
  };

  return (
    <div
      className="kh-card-scroll mx-auto h-full min-h-0 w-full max-w-[1480px] overflow-y-auto pb-4"
    >
      <PageHeader
        
        sub="项目与版本"
        title="关于 KuroHub"
        actions={
          <>
            <PillButton
              variant="tinted"
              onClick={() => openUrl(`${repoUrl}/releases`)}
              icon={<Tag className="h-3.5 w-3.5" />}
            >
              历史版本
            </PillButton>
            <PillButton
              variant="tinted"
              onClick={() => openUrl(`${repoUrl}/issues`)}
              icon={<Bug className="h-3.5 w-3.5" />}
            >
              反馈建议
            </PillButton>
            <PillButton
              onClick={() => openUrl(repoUrl)}
              icon={<ExternalLink className="h-3.5 w-3.5" />}
            >
              开源仓库
            </PillButton>
          </>
        }
      />

      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* 左列：项目主卡 + 四个原则色卡 */}
        <div className="flex min-w-0 flex-col gap-4">
          <HeroWidget tone="blue" >
            <div className="flex items-center gap-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[20px] bg-white">
                <KuroLogo size={46} />
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-white/80">库洛游戏桌面助手</div>
                <div className="mt-0.5 text-[28px] font-bold leading-tight">KuroHub</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="kh-num rounded-full bg-white/25 px-2.5 py-0.5 text-[12px] font-bold">
                    v{meta?.version || "1.0.1"}
                  </span>
                  {meta?.is_preview_build && (
                    <span className="rounded-full bg-[#FFF3E3] px-2.5 py-0.5 text-[12px] font-bold !text-[#D97706]">
                      预览版
                    </span>
                  )}
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[12px] font-semibold text-white/90">
                    Tauri 2 · Rust · React
                  </span>
                </div>
              </div>
            </div>

            <p className="mt-5 text-[14px] leading-relaxed text-white/90">
              专为 Windows PC 玩家打造的轻量单文件助手，同时覆盖《鸣潮》与《战双帕弥什》。
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {FEATURES.map((f) => (
                <span
                  key={f}
                  className="rounded-full bg-white/15 px-3 py-1 text-[12.5px] font-semibold text-white"
                >
                  {f}
                </span>
              ))}
            </div>
          </HeroWidget>

          <div className="grid flex-1 auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              const t = TINT[item.tone];
              return (
                <TintWidget key={item.title} tone={item.tone} className="flex flex-col justify-between !p-5">
                  <span
                    className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-white/75"
                    style={{ color: t.label }}
                  >
                    <Icon className="h-[22px] w-[22px]" />
                  </span>
                  <div className="mt-4">
                    <div className="text-[17px] font-bold" style={{ color: t.ink }}>
                      {item.title}
                    </div>
                    <p className="mt-1.5 text-[12.5px] leading-relaxed" style={{ color: t.ink, opacity: 0.75 }}>
                      {item.desc}
                    </p>
                  </div>
                </TintWidget>
              );
            })}
          </div>
        </div>

        {/* 右列：版本更新与数据存储 */}
        <div className="min-w-0">
          <UpdateCheckerCard
            initialResult={updateCheckResult}
            onCheckResult={onUpdateCheckResult}
          />
        </div>
      </div>
    </div>
  );
}
