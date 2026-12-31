import React from "react";
import {
  AlertTriangle,
  FolderOpen,
  GitFork,
  Globe,
  Loader2,
  LogOut,
  Power,
  RefreshCw,
  Save,
  Search,
  ShieldOff,
} from "lucide-react";
import { Badge, IOS, PageHeader, PillButton, Tile, Toggle, Widget } from "../../components/ui/ios";
import type { AppConfig, EnvironmentSummary, GpIpv6Status } from "../../types";
import ChannelPathRow, { FieldInput, RowIcon, SettingRow, SettingsGroup } from "./ChannelPathRow";
import SyncStrategyCards from "./SyncStrategyCards";

interface ChannelSettingsPageProps {
  draft: AppConfig;
  env: EnvironmentSummary | null;
  gpIpv6Status: GpIpv6Status | null;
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
  onToggleGpIpv6: (enabled: boolean) => void;
  onDiscard: () => void;
  onSave: () => void;
}

export default function ChannelSettingsPage({
  draft,
  env,
  gpIpv6Status,
  unsavedChangesCount,
  busyAction,
  isBusy,
  onChangeDraft,
  onAutoDetect,
  onPickFolder,
  onPickExe,
  onToggleGpIpv6,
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

          <SettingsGroup
            title="网络"
            footer="代理支持 http:// 与 socks5://；国际服禁用 IPv6 通过 Windows WFP 内核仅拦截国际服主程序，不影响国服与其他软件，切换需管理员授权。"
          >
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

            <SettingRow
              icon={
                <RowIcon bg={IOS.orange}>
                  <ShieldOff className="h-4 w-4" />
                </RowIcon>
              }
              title={
                <span className="inline-flex items-center gap-2">
                  <span>国际服禁用 IPv6</span>
                  {gpIpv6Status?.enabled ? (
                    gpIpv6Status.path_mismatch ? (
                      <Badge tone="orange">目录已变更</Badge>
                    ) : (
                      <Badge tone="green">生效中</Badge>
                    )
                  ) : (
                    <Badge tone="gray">未开启</Badge>
                  )}
                </span>
              }
              desc="仅拦截国际服客户端公网 IPv6（无需开防火墙），防止绕过代理直连高延迟节点"
              control={
                <>
                  {busyAction === "gp_ipv6" && (
                    <Loader2 className="h-4 w-4 animate-spin text-[#007AFF]" />
                  )}
                  <Toggle
                    label="对鸣潮国际服单独禁用 IPv6"
                    checked={Boolean(gpIpv6Status?.enabled)}
                    disabled={
                      isBusy ||
                      (!gpIpv6Status?.enabled && !gpIpv6Status?.exe_exists)
                    }
                    onChange={(v) => onToggleGpIpv6(v)}
                  />
                </>
              }
            >
              <Tile className="!p-3 space-y-2">
                {gpIpv6Status?.exe_exists && gpIpv6Status.exe_path ? (
                  <>
                    <div
                      className="truncate font-mono text-[11px] text-[#5B6B80]"
                      title={gpIpv6Status.exe_path}
                    >
                      {gpIpv6Status.exe_path}
                    </div>
                    {gpIpv6Status.enabled && gpIpv6Status.path_mismatch && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="flex items-center gap-1 text-[11.5px] font-medium text-[#D97706]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          国际服目录已变化，请重新应用规则
                        </span>
                        <PillButton
                          variant="tinted"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => onToggleGpIpv6(true)}
                          icon={<RefreshCw className="h-3 w-3" />}
                        >
                          重新应用
                        </PillButton>
                      </div>
                    )}
                    {gpIpv6Status.game_running && (
                      <div className="text-[11.5px] text-[#8E8E93]">
                        检测到鸣潮正在运行，切换后退出重登即可生效。
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] text-[#8E8E93]">
                      未识别到国际服主程序（Client-Win64-Shipping.exe）
                    </span>
                    <PillButton
                      variant="tinted"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => onPickFolder("gp_path", "国际服 游戏目录")}
                      icon={<FolderOpen className="h-3.5 w-3.5" />}
                    >
                      指定目录
                    </PillButton>
                  </div>
                )}
              </Tile>
            </SettingRow>
          </SettingsGroup>
        </div>
      </div>
    </div>
  );
}
