import React from "react";
import {
  AlertTriangle,
  Check,
  HardDrive,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { TempCacheItem } from "../../types";
import type { VolumeMetrics } from "../../hooks/useSyncWorkspace";
import { fmtBytes } from "../../utils/format";

interface StorageCleanPageProps {
  volumeMetrics: VolumeMetrics;
  allSameVolume: boolean;
  caches: TempCacheItem[];
  isBusy: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onCleanCache: (id: string) => void;
}

export default function StorageCleanPage({
  volumeMetrics,
  allSameVolume,
  caches,
  isBusy,
  refreshing,
  onRefresh,
  onCleanCache,
}: StorageCleanPageProps) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#0E2240]">
            存储与清理
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#5B7290]">
            检查分区余量并安全清理未完成下载临时目录，不触碰任何游戏本体或硬链接
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={isBusy || refreshing}
          className="kh-azure-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-bold disabled:opacity-45"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 text-white ${refreshing ? "animate-spin" : ""}`}
          />
          重新扫描
        </button>
      </div>

      {/* 分区健康概览卡 */}
      <section className="rounded-2xl border border-[#EAE6DF] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[12px] text-[#78716C]">
                {volumeMetrics.driveLabel} · 已用 {volumeMetrics.usedPct}%
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="font-mono text-[24px] font-bold tracking-tight text-[#1C1917] tabular-nums">
                  {volumeMetrics.freeGbFull}
                </span>
                <span className="text-[12.5px] text-[#78716C]">
                  GB 可用空间
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-[#EAE6DF] bg-white px-3.5 py-1.5 text-[12px] font-medium">
            {allSameVolume ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                <span className="text-[#16A34A]">
                  三渠道位于同一分区 · 支持零占盘硬链接
                </span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-3.5 w-3.5 text-[#DC2626]" />
                <span className="text-[#DC2626]">
                  检测到跨分区 · 请在「渠道设置」中统一分区
                </span>
              </>
            )}
          </div>
        </div>
        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[var(--accent-track)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
            style={{ width: `${volumeMetrics.usedPct}%` }}
          />
        </div>
      </section>

      {/* 临时缓存列表 */}
      <section className="space-y-3.5 rounded-2xl border border-[#EAE6DF] bg-white p-6">
        <div>
          <h2 className="text-[15px] font-bold text-[#1C1917]">
            未完成下载临时缓存
          </h2>
          <p className="mt-0.5 text-[12px] text-[#A8A29E]">
            清理下方目录不会影响已安装的国服、WeGame 或国际服本体文件
          </p>
        </div>

        <div className="space-y-3">
          {caches.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#EAE6DF] bg-white p-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-bold text-[#1C1917]">
                    {item.label}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                      item.exists && item.size_bytes > 0
                        ? "bg-[#FFFBEB] text-[#B45309]"
                        : "bg-[var(--accent-soft)] text-[#78716C]"
                    }`}
                  >
                    {item.exists ? fmtBytes(item.size_bytes) : "无残留"}
                  </span>
                </div>
                <p className="mt-1 truncate font-mono text-[11.5px] text-[#A8A29E] select-text">
                  {item.path}
                </p>
                <p className="mt-1 text-[12px] text-[#78716C]">{item.hint}</p>
              </div>
              <button
                onClick={() => onCleanCache(item.id)}
                disabled={isBusy || !item.exists}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECACA] bg-white px-4 py-2 text-[12.5px] font-semibold text-[#DC2626] transition hover:bg-[#FEF2F2] disabled:border-[#EAE6DF] disabled:text-[#A8A29E] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                清理缓存
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
