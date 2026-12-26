import React from "react";
import { GitFork, Globe, Loader2, LogOut, Power, Save, Search } from "lucide-react";
import { IOS, PageHeader, PillButton, Toggle, Widget } from "../../components/ui/ios";
import type { AppConfig, EnvironmentSummary } from "../../types";
import ChannelPathRow, { FieldInput, RowIcon, SettingRow, SettingsGroup } from "./ChannelPathRow";
import SyncStrategyCards from "./SyncStrategyCards";

interface ChannelSettingsPageProps {
  draft: AppConfig;
  env: EnvironmentSummary | null;
  unsavedChangesCount: number;
  busyAction: string | null;
  isBusy: boolean;
  onChangeDraft: (next: AppConfig) => void;
  onAutoDetect: () => void;
  onPickFolder: (
    field: "cn_path" | "gp_path" | "wegame_path" | "pgr_path",
    title: string
  ) => void;
  onPickExe: (
    field:
      | "cn_launcher_exe"
      | "gp_launcher_exe"
      | "wegame_launcher_exe"
      | "pgr_launcher_exe",
    title: string
  ) => void;
  onDiscard: () => void;
  onSave: () => void;
}

export default function ChannelSettingsPage({
  draft,
  env,
  unsavedChangesCount,
  busyAction,
  isBusy,
  onChangeDraft,
  onAutoDetect,
  onPickFolder,
  onPickExe,
  onDiscard,
  onSave,
}: ChannelSettingsPageProps) {
  const dirty = unsavedChangesCount > 0;

  return (
    <div className="space-y-1">
      <PageHeader
        sub="鸣潮 · 目录与启动"
        title="偏好设置"
        actions={
          <PillButton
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

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* 左列：渠道目录 + 同步策略 */}
        <div className="min-w-0 space-y-5">
          <section>
            <div className="mb-2 px-2 text-[13px] font-semibold text-[#8E8E93]">游戏目录</div>
            <div className="space-y-4">
              <ChannelPathRow
                badge="国"
                dotCls="bg-[#34C759]"
                title="官方国服"
                desc="鸣潮主目录，单渠道或基准源"
                pathValue={draft.cn_path}
                pathPlaceholder="例如 D:\Games\Wuthering Waves\Wuthering Waves Game"
                pathOk={Boolean(env?.cn_resolved)}
                pathStatus={
                  env?.cn_resolved
                    ? `已识别 · 版本 ${env.cn_info?.version || "就绪"}`
                    : "未识别游戏目录，点「更改」选择"
                }
                onChangePath={(v) => onChangeDraft({ ...draft, cn_path: v })}
                onPickPath={() => onPickFolder("cn_path", "官方国服 游戏目录")}
                exeValue={draft.cn_launcher_exe}
                exePlaceholder="例如 E:\KuroGames Launcher\launcher.exe"
                exeOk={Boolean(draft.cn_launcher_exe.trim())}
                onChangeExe={(v) => onChangeDraft({ ...draft, cn_launcher_exe: v })}
                onPickExe={() =>
                  onPickExe("cn_launcher_exe", "官方国服 官方启动器 (.exe)")
                }
              />

              {draft.multi_channel_enabled && (
                <>
                  <ChannelPathRow
                    badge="W"
                    dotCls="bg-[#FF9500]"
                    title="WeGame"
                    desc="保留 WeGame 活动与奖励"
                    pathValue={draft.wegame_path}
                    pathPlaceholder="例如 E:\WeGameApps\rail_apps\Wuthering Waves(2002137)"
                    pathOk={Boolean(env?.wegame_resolved)}
                    pathStatus={
                      env?.wegame_resolved
                        ? env.all_same_volume
                          ? "已识别 · 与国服同一个盘"
                          : "已识别 · 跨分区无法硬链接"
                        : "未识别 WeGame 鸣潮目录"
                    }
                    onChangePath={(v) => onChangeDraft({ ...draft, wegame_path: v })}
                    onPickPath={() => onPickFolder("wegame_path", "WeGame 游戏目录")}
                    exeValue={draft.wegame_launcher_exe}
                    exePlaceholder="例如 E:\WeGame\wegame.exe"
                    exeOk={Boolean(draft.wegame_launcher_exe.trim())}
                    onChangeExe={(v) =>
                      onChangeDraft({ ...draft, wegame_launcher_exe: v })
                    }
                    onPickExe={() =>
                      onPickExe("wegame_launcher_exe", "WeGame 官方启动器 (.exe)")
                    }
                  />

                  <ChannelPathRow
                    badge="G"
                    dotCls="bg-[#5856D6]"
                    title="国际服"
                    desc="Google Play PC 版"
                    pathValue={draft.gp_path}
                    pathPlaceholder="例如 E:\google play\Wuthering Waves"
                    pathOk={Boolean(env?.gp_game_resolved)}
                    pathStatus={
                      env?.gp_game_resolved
                        ? `已识别 · appId ${env.gp_detected_app_id || "50009"}`
                        : "建议选外层启动器目录，自动读取 KRApp.conf"
                    }
                    onChangePath={(v) => onChangeDraft({ ...draft, gp_path: v })}
                    onPickPath={() => onPickFolder("gp_path", "国际服 游戏目录")}
                    exeValue={draft.gp_launcher_exe}
                    exePlaceholder="例如 E:\google play\Wuthering Waves\launcher.exe"
                    exeOk={Boolean(draft.gp_launcher_exe.trim())}
                    onChangeExe={(v) =>
                      onChangeDraft({ ...draft, gp_launcher_exe: v })
                    }
                    onPickExe={() =>
                      onPickExe("gp_launcher_exe", "国际服 官方启动器 (.exe)")
                    }
                  />
                </>
              )}
            </div>
          </section>

          {draft.multi_channel_enabled && (
            <SyncStrategyCards draft={draft} onChangeDraft={onChangeDraft} />
          )}
        </div>

        {/* 右列：保存状态 + 通用设置 */}
        <div className="min-w-0 space-y-5 lg:sticky lg:top-0">
          <Widget className="!p-5">
            <div className="flex items-center gap-2.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: dirty ? IOS.orange : IOS.green }}
              />
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-black">
                {dirty ? (
                  <>
                    改了{" "}
                    <span className="kh-num font-bold text-[#FF9500]">{unsavedChangesCount}</span>{" "}
                    项，未保存
                  </>
                ) : (
                  "设置已全部生效"
                )}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <PillButton
                variant="tinted"
                onClick={onDiscard}
                disabled={isBusy || !dirty}
              >
                放弃
              </PillButton>
              <PillButton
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

          <SettingsGroup title="通用">
            <SettingRow
              icon={
                <RowIcon bg={IOS.purple}>
                  <GitFork className="h-4 w-4" />
                </RowIcon>
              }
              title="多渠道共享"
              desc="WeGame / 国际服共用国服文件"
              control={
                <Toggle
                  label="开启多渠道共享同步"
                  checked={draft.multi_channel_enabled}
                  onChange={(v) =>
                    onChangeDraft({ ...draft, multi_channel_enabled: v })
                  }
                />
              }
            />
            <SettingRow
              icon={
                <RowIcon bg={IOS.green}>
                  <Power className="h-4 w-4" />
                </RowIcon>
              }
              title="开机自启"
              desc="静默驻留托盘，零后台轮询"
              control={
                <Toggle
                  label="随 Windows 开机自启"
                  checked={draft.auto_start_enabled}
                  onChange={(v) => onChangeDraft({ ...draft, auto_start_enabled: v })}
                />
              }
            />
            <SettingRow
              icon={
                <RowIcon bg={IOS.gray}>
                  <LogOut className="h-4 w-4" />
                </RowIcon>
              }
              title="启动后退出"
              desc="唤起官方启动器后关闭 KuroHub"
              control={
                <Toggle
                  label="唤起官方启动器后自动退出"
                  checked={draft.auto_exit_on_launch}
                  onChange={(v) => onChangeDraft({ ...draft, auto_exit_on_launch: v })}
                />
              }
            />
          </SettingsGroup>

          <SettingsGroup title="网络" footer="支持 http:// 与 socks5://，留空跟随系统代理">
            <SettingRow
              icon={
                <RowIcon bg={IOS.blue}>
                  <Globe className="h-4 w-4" />
                </RowIcon>
              }
              title="代理"
              desc="拉取日历、抽卡与差异包时使用"
              control={
                <PillButton
                  variant="tinted"
                  size="sm"
                  onClick={() =>
                    onChangeDraft({ ...draft, custom_proxy: "http://127.0.0.1:7890" })
                  }
                >
                  用 7890
                </PillButton>
              }
            >
              <FieldInput
                value={draft.custom_proxy || ""}
                onChange={(e) => onChangeDraft({ ...draft, custom_proxy: e.target.value })}
                placeholder="不填就跟随系统代理"
              />
            </SettingRow>
          </SettingsGroup>
        </div>
      </div>
    </div>
  );
}
