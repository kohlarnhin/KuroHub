import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Loader2, Save, Search } from "lucide-react";
import {
  PageHeader,
  PillButton,
  Toggle,
  Widget,
  WidgetHeader,
} from "../../components/ui/ios";
import type { AppConfig, PgrEnvironment } from "../../types";
import ChannelPathRow from "../settings/ChannelPathRow";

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
    <div className="space-y-4">
      <PageHeader
        sub="战双帕弥什"
        title="偏好设置"
        className="pb-1"
        actions={
          <PillButton
            variant="primary"
            onClick={onAutoDetect}
            disabled={isBusy}
            icon={
              busyAction === "detect" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )
            }
          >
            自动查找
          </PillButton>
        }
      />

      <ChannelPathRow
        badge="战"
        dotCls="bg-[#007AFF]"
        title="战双帕弥什"
        desc="国服 · 由官方启动器启动"
        pathValue={draft.pgr_path}
        pathPlaceholder="例如 E:\Punishing Gray Raven\Punishing Gray Raven Game"
        pathOk={Boolean(pgrEnv?.executable_exists)}
        pathStatus={
          pgrEnv?.executable_exists
            ? `已识别 · 版本 ${pgrEnv.version || "就绪"}`
            : "未识别 PGR.exe，点「更改」选择目录"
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

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Widget>
          <WidgetHeader
            label="网络代理"
            right={<span className="font-medium">可选 · 与鸣潮共用</span>}
          />
          <input
            value={draft.custom_proxy || ""}
            onChange={(e) =>
              onChangeDraft({ ...draft, custom_proxy: e.target.value })
            }
            placeholder="不填则跟随系统代理"
            className="kh-num mt-3 w-full rounded-[14px] bg-[#F6F8FC] px-3.5 py-2.5 text-[13px] text-black outline-none ring-1 ring-transparent placeholder:text-[#AEAEB2] focus:ring-[#007AFF] select-text"
          />
          <div className="mt-3 flex justify-end">
            <PillButton
              variant="tinted"
              size="sm"
              onClick={() =>
                onChangeDraft({
                  ...draft,
                  custom_proxy: "http://127.0.0.1:7890",
                })
              }
            >
              填入 7890
            </PillButton>
          </div>
        </Widget>

        <Widget className="py-3">
          <div className="flex items-center justify-between gap-4 border-b border-[#EDF2F9] py-3">
            <div className="min-w-0">
              <div className="text-[15px] font-semibold text-black">开机自启</div>
              <div className="text-[12px] text-[#8E8E93]">随 Windows 启动，静默驻留托盘</div>
            </div>
            <Toggle
              label="开机自启"
              checked={draft.auto_start_enabled}
              onChange={(v) => onChangeDraft({ ...draft, auto_start_enabled: v })}
            />
          </div>
          <div className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              <div className="text-[15px] font-semibold text-black">启动后退出</div>
              <div className="text-[12px] text-[#8E8E93]">唤起官方启动器后自动退出 KuroHub</div>
            </div>
            <Toggle
              label="启动后退出"
              checked={draft.auto_exit_on_launch}
              onChange={(v) => onChangeDraft({ ...draft, auto_exit_on_launch: v })}
            />
          </div>
        </Widget>
      </section>

      <Widget className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex items-center gap-2 text-[13px]">
          {unsavedChangesCount > 0 ? (
            <>
              <span className="h-2 w-2 rounded-full bg-[#FF9500]" />
              <span className="font-medium text-black">
                有{" "}
                <span className="kh-num font-bold text-[#FF9500]">
                  {unsavedChangesCount}
                </span>{" "}
                项改动未保存
              </span>
            </>
          ) : (
            <>
              <span className="h-2 w-2 rounded-full bg-[#34C759]" />
              <span className="text-[#8E8E93]">设置均已保存</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <PillButton
            variant="plain"
            onClick={onDiscard}
            disabled={isBusy || unsavedChangesCount === 0}
          >
            放弃
          </PillButton>
          <PillButton
            variant="primary"
            onClick={onSave}
            disabled={isBusy}
            icon={
              busyAction === "save_cfg" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )
            }
          >
            保存
          </PillButton>
        </div>
      </Widget>
    </div>
  );
}
