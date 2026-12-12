import React from "react";
import type { AppConfig } from "../../types";

interface SyncStrategyCardsProps {
  draft: AppConfig;
  onChangeDraft: (next: AppConfig) => void;
}

export default function SyncStrategyCards({
  draft,
  onChangeDraft,
}: SyncStrategyCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* 左卡片：省空间方式 */}
      <section className="rounded-2xl border border-[#EAE6DF] bg-white p-6">
        <h2 className="text-[15px] font-bold text-[#1C1917]">省空间方式</h2>
        <p className="mt-0.5 text-[12px] text-[#A8A29E]">
          国际服要不要和国服共用那 80 GB 的大文件
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() =>
              onChangeDraft({ ...draft, sync_mode: "shared_tail_swap" })
            }
            className={`flex flex-col justify-between rounded-2xl border bg-white p-4 text-left transition ${
              draft.sync_mode === "shared_tail_swap"
                ? "border-[var(--accent)] ring-1 ring-[var(--accent)]/25"
                : "border-[#EAE6DF] hover:border-[var(--accent-border)]"
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13.5px] font-bold text-[#1C1917]">
                    最省空间
                  </span>
                  <span className="rounded-md bg-[#ECFDF5] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#15803D]">
                    推荐
                  </span>
                </div>
                <span
                  className={`h-4 w-4 shrink-0 rounded-full transition ${
                    draft.sync_mode === "shared_tail_swap"
                      ? "border-[5px] border-[var(--accent)] bg-white"
                      : "border border-[#CBD5E1] bg-white"
                  }`}
                />
              </div>

              <div className="mt-3 flex items-baseline gap-1">
                <span className="font-mono text-[22px] font-bold tracking-tight text-[#1C1917] tabular-nums">
                  省 180
                </span>
                <span className="text-[12.5px] font-medium text-[#78716C]">
                  GB
                </span>
              </div>
            </div>

            <p className="mt-2.5 text-[12px] leading-relaxed text-[#78716C]">
              三个渠道共用一份文件，切到国际服时自动改写几 KB，约 1–2 秒。
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeDraft({ ...draft, sync_mode: "independent_copy" })
            }
            className={`flex flex-col justify-between rounded-2xl border bg-white p-4 text-left transition ${
              draft.sync_mode === "independent_copy"
                ? "border-[var(--accent)] ring-1 ring-[var(--accent)]/25"
                : "border-[#EAE6DF] hover:border-[var(--accent-border)]"
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-bold text-[#1C1917]">
                  国际服单独存
                </span>
                <span
                  className={`h-4 w-4 shrink-0 rounded-full transition ${
                    draft.sync_mode === "independent_copy"
                      ? "border-[5px] border-[var(--accent)] bg-white"
                      : "border border-[#CBD5E1] bg-white"
                  }`}
                />
              </div>

              <div className="mt-3 flex items-baseline gap-1">
                <span className="font-mono text-[22px] font-bold tracking-tight text-[#1C1917] tabular-nums">
                  多占 80
                </span>
                <span className="text-[12.5px] font-medium text-[#78716C]">
                  GB
                </span>
              </div>
            </div>

            <p className="mt-2.5 text-[12px] leading-relaxed text-[#78716C]">
              不用切换，随开随玩。WeGame 依旧不占空间，下载也能省 80% 流量。
            </p>
          </button>
        </div>
      </section>

      {/* 右卡片：下载设置 */}
      <section className="flex flex-col justify-between rounded-2xl border border-[#EAE6DF] bg-white p-6">
        <div className="space-y-4">
          <div>
            <h2 className="text-[15px] font-bold text-[#1C1917]">下载设置</h2>
            <p className="mt-0.5 text-[12px] text-[#A8A29E]">
              只有国际服下载差异文件时用到
            </p>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-[12.5px] font-semibold text-[#1C1917]">
                代理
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
            <p className="mt-1.5 text-[11.5px] text-[#A8A29E]">
              支持 http:// 和 socks5://
            </p>
          </div>

          <div className="pt-1">
            <div className="mb-2 text-[12.5px] font-semibold text-[#1C1917]">
              同时下载
            </div>
            <div className="flex items-center gap-4">
              <input
                type="range"
                min={4}
                max={24}
                value={draft.download_concurrency}
                onChange={(e) =>
                  onChangeDraft({
                    ...draft,
                    download_concurrency: Number(e.target.value),
                  })
                }
                className="h-1.5 flex-1 cursor-pointer accent-[var(--accent)]"
              />
              <span className="w-16 text-right font-mono text-[13px] font-bold text-[var(--accent)] tabular-nums">
                {draft.download_concurrency} 线程
              </span>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#F5F3EF] pt-4 text-[12px] text-[#57534E]">
          <label className="flex cursor-pointer items-center gap-2">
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
            <span>随 Windows 开机自启（静默托盘）</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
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
            <span>启动官方启动器后自动退出</span>
          </label>
        </div>
      </section>
    </div>
  );
}
