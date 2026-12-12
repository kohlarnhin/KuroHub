import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Loader2, Save, Search } from "lucide-react";
import type { AppConfig, PgrEnvironment } from "../../types";
import ChannelPathRow from "../settings/ChannelPathRow";
import UpdateCheckerCard from "../../components/common/UpdateCheckerCard";

interface PgrSettingsPageProps {
  draft: AppConfig;
  unsavedChangesCount: number;
  busyAction: string | null;
  isBusy: boolean;
  onChangeDraft: (next: AppConfig) => void;
  onAutoDetect: () => void;
  onPickFolder: (field: "pgr_path", title: string) => void;
  onPickExe: (field: "pgr_launcher_exe", title: string) => void;
  onDiscard: () => void;
  onSave: () => void;
}

export default function PgrSettingsPage({
  draft,
  unsavedChangesCount,
  busyAction,
  isBusy,
  onChangeDraft,
  onAutoDetect,
  onPickFolder,
  onPickExe,
  onDiscard,
  onSave,
}: PgrSettingsPageProps) {
  const [pgrEnv, setPgrEnv] = useState<PgrEnvironment | null>(null);

  useEffect(() => {
    invoke<PgrEnvironment>("get_pgr_environment")
      .then(setPgrEnv)
      .catch(() => {});
  }, [draft.pgr_path, draft.pgr_launcher_exe]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div>
          <div className="font-mono text-[10.5px] font-semibold tracking-[0.24em] text-[#6A88AC]">
            PREFERENCES · PGR
          </div>
          <h1 className="mt-1 text-[32px] font-bold leading-tight tracking-tight text-[#0E2240]">
            偏好设置
          </h1>
          <p className="mt-1 text-[12.5px] text-[#5B7290]">
            战双帕弥什仅需配置国服目录与官方启动器，点「自动查找」即可自动识别
          </p>
        </div>
        <button
          type="button"
          onClick={onAutoDetect}
          disabled={isBusy}
          className="kh-azure-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-bold disabled:opacity-45"
        >
          {busyAction === "detect" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
          ) : (
            <Search className="h-3.5 w-3.5 text-white" />
          )}
          自动查找
        </button>
      </div>

      <ChannelPathRow
        badge="战"
        dotCls="bg-[var(--accent)]"
        title="战双帕弥什"
        desc="国服单渠道 · 委托官方启动器"
        pathValue={draft.pgr_path}
        pathPlaceholder="例如 E:\Punishing Gray Raven\Punishing Gray Raven Game"
        pathOk={Boolean(pgrEnv?.executable_exists)}
        pathStatus={
          pgrEnv?.executable_exists
            ? `已识别 · 版本 ${pgrEnv.version || "就绪"}`
            : "尚未识别 PGR.exe，请点击右侧「更改」选择战双目录"
        }
        onChangePath={(v) => onChangeDraft({ ...draft, pgr_path: v })}
        onPickPath={() => onPickFolder("pgr_path", "战双帕弥什 游戏目录")}
        exeValue={draft.pgr_launcher_exe}
        exePlaceholder="例如 E:\KuroGames Launcher\launcher.exe"
        exeOk={Boolean(draft.pgr_launcher_exe.trim())}
        onChangeExe={(v) => onChangeDraft({ ...draft, pgr_launcher_exe: v })}
        onPickExe={() =>
          onPickExe("pgr_launcher_exe", "战双帕弥什 官方启动器 (.exe)")
        }
      />

      <section className="grid grid-cols-1 gap-5 rounded-2xl border border-[#EAE6DF] bg-white p-6 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-[13px] font-bold text-[#1C1917]">
              网络代理（可选，与鸣潮共用）
            </label>
            <button
              type="button"
              onClick={() =>
                onChangeDraft({
                  ...draft,
                  custom_proxy: "http://127.0.0.1:7890",
                })
              }
              className="rounded-lg border border-[#E6E2DC] bg-white px-2.5 py-0.5 font-mono text-[11.5px] font-medium text-[var(--accent)] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]"
            >
              用 127.0.0.1:7890
            </button>
          </div>
          <input
            value={draft.custom_proxy || ""}
            onChange={(e) =>
              onChangeDraft({ ...draft, custom_proxy: e.target.value })
            }
            placeholder="不填就跟随系统代理"
            className="w-full rounded-xl border border-[#E6E2DC] bg-white px-3.5 py-2 font-mono text-[12.5px] text-[#1C1917] placeholder:text-[#A8A29E] transition focus:border-[var(--accent)] focus:outline-none select-text"
          />
        </div>

        <div className="flex flex-col justify-center gap-3 text-[12.5px] text-[#44403C]">
          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={draft.auto_start_enabled}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  auto_start_enabled: e.target.checked,
                })
              }
              className="h-4 w-4 rounded accent-[var(--accent)]"
            />
            <span>随 Windows 开机自启（静默驻留托盘）</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={draft.auto_exit_on_launch}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  auto_exit_on_launch: e.target.checked,
                })
              }
              className="h-4 w-4 rounded accent-[var(--accent)]"
            />
            <span>唤起官方启动器后自动退出 KuroHub</span>
          </label>
        </div>
      </section>

      <UpdateCheckerCard />

      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white px-5 py-3.5 transition ${
          unsavedChangesCount > 0
            ? "border-[var(--accent-border)]"
            : "border-[#EAE6DF]"
        }`}
      >
        <div className="flex items-center gap-2 text-[13px]">
          {unsavedChangesCount > 0 ? (
            <>
              <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
              <span className="font-medium text-[#1C1917]">
                你改了{" "}
                <span className="font-mono font-bold text-[var(--accent)]">
                  {unsavedChangesCount}
                </span>{" "}
                项设置，还没保存
              </span>
            </>
          ) : (
            <>
              <span className="h-2 w-2 rounded-full bg-[#2E7D5B]" />
              <span className="text-[#78716C]">所有设置均已保存生效</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDiscard}
            disabled={isBusy || unsavedChangesCount === 0}
            className="rounded-xl border border-[#E6E2DC] bg-white px-4 py-2 text-[12.5px] font-medium text-[#57534E] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-40"
          >
            放弃
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-5 py-2 text-[12.5px] font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-45"
          >
            {busyAction === "save_cfg" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
