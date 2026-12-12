import React from "react";
import { GitFork, Loader2, Save, Search } from "lucide-react";
import type { AppConfig, EnvironmentSummary } from "../../types";
import ChannelPathRow from "./ChannelPathRow";
import SyncStrategyCards from "./SyncStrategyCards";
import UpdateCheckerCard from "../../components/common/UpdateCheckerCard";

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
  return (
    <div className="space-y-5">
      {/* 页头 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#0E2240]">
            偏好设置
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#5B7290]">
            配置鸣潮国服目录与官方启动器，多渠道共享功能可按需开启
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

      {/* 官方国服始终显示 */}
      <ChannelPathRow
        badge="国"
        dotCls="bg-[#2E7D5B]"
        title="官方国服"
        desc="鸣潮主目录，单渠道或基准源"
        pathValue={draft.cn_path}
        pathPlaceholder="例如 D:\Games\Wuthering Waves\Wuthering Waves Game"
        pathOk={Boolean(env?.cn_resolved)}
        pathStatus={
          env?.cn_resolved
            ? `已识别 · 版本 ${env.cn_info?.version || "就绪"}`
            : "尚未识别游戏目录，请点击右侧「更改」选择"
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

      {/* 多渠道共享总开关（默认关闭） */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAE6DF] bg-white px-6 py-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
            <GitFork className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[14.5px] font-bold text-[#1C1917]">
                开启多渠道共享同步（WeGame / Google Play 国际服）
              </span>
              <span className="rounded-md border border-[#EAE6DF] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#78716C]">
                默认关闭
              </span>
            </div>
            <p className="mt-0.5 text-[12px] text-[#78716C]">
              仅玩国服官服时保持关闭即可；开启后首页将展开多渠道切换、WeGame 硬链接与国际服增量同步。
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onChangeDraft({
              ...draft,
              multi_channel_enabled: !draft.multi_channel_enabled,
            })
          }
          className="inline-flex items-center gap-2.5 rounded-xl border border-[#EAE6DF] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#44403C] transition hover:border-[var(--accent-border)]"
        >
          <span
            className={`relative inline-flex h-[20px] w-[36px] items-center rounded-full transition-colors ${
              draft.multi_channel_enabled
                ? "bg-[var(--accent)]"
                : "bg-[var(--accent-track)]"
            }`}
          >
            <span
              className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow-sm transition-transform ${
                draft.multi_channel_enabled
                  ? "translate-x-[18px]"
                  : "translate-x-[2px]"
              }`}
            />
          </span>
          <span>{draft.multi_channel_enabled ? "已开启" : "已关闭"}</span>
        </button>
      </section>

      {/* 开启多渠道后才展开 WeGame / GP 目录与省盘策略 */}
      {draft.multi_channel_enabled ? (
        <>
          <div className="space-y-3.5">
            <ChannelPathRow
              badge="W"
              dotCls="bg-[#B07D32]"
              title="WeGame"
              desc="保留 WeGame 活动与奖励"
              pathValue={draft.wegame_path}
              pathPlaceholder="例如 E:\WeGameApps\rail_apps\Wuthering Waves(2002137)"
              pathOk={Boolean(env?.wegame_resolved)}
              pathStatus={
                env?.wegame_resolved
                  ? env.all_same_volume
                    ? "已识别 · 与国服同一个盘"
                    : "已识别 · 注意跨分区无法硬链接"
                  : "尚未识别 WeGame 鸣潮目录"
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
              dotCls="bg-[#637B96]"
              title="国际服"
              desc="Google Play PC 版"
              pathValue={draft.gp_path}
              pathPlaceholder="例如 E:\google play\Wuthering Waves"
              pathOk={Boolean(env?.gp_game_resolved)}
              pathStatus={
                env?.gp_game_resolved
                  ? `已识别 · appId ${env.gp_detected_app_id || "50009"}`
                  : "建议选择外层启动器目录以便自动读取 KRApp.conf"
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
          </div>

          <SyncStrategyCards draft={draft} onChangeDraft={onChangeDraft} />
        </>
      ) : (
        /* 单渠道精简常规设置卡片 */
        <section className="grid grid-cols-1 gap-5 rounded-2xl border border-[#EAE6DF] bg-white p-6 lg:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-[13px] font-bold text-[#1C1917]">
                网络代理（可选）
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
              placeholder="不填就跟随系统代理（拉取日历与抽卡记录时用到）"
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
              <span>随 Windows 开机自启（静默驻留系统托盘，零后台轮询）</span>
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
      )}

      {/* 绿色单文件加密数据库与 GitHub Releases 在线更新 */}
      <UpdateCheckerCard />

      {/* 底部未保存变更条 */}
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
