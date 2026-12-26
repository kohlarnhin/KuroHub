import React from "react";
import { AlertTriangle, CheckCircle2, HardDrive, RefreshCw, Trash2 } from "lucide-react";
import {
  Badge,
  BigNumber,
  EmptyState,
  HeroWidget,
  PageHeader,
  PillButton,
  Progress,
  TINT,
  TintWidget,
  Widget,
  WidgetHeader,
} from "../../components/ui/ios";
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
  const leftover = caches.filter((c) => c.exists && c.size_bytes > 0);
  const leftoverBytes = leftover.reduce((s, c) => s + c.size_bytes, 0);
  const nearFull = volumeMetrics.usedPct >= 90;
  const volTone = allSameVolume ? "green" : "red";

  return (
    <div className="space-y-1">
      <PageHeader
        sub="鸣潮 · 磁盘与缓存"
        title="存储与清理"
        actions={
          <PillButton
            onClick={onRefresh}
            disabled={isBusy || refreshing}
            icon={<RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />}
          >
            重新扫描
          </PillButton>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {/* 可用空间主卡 */}
        <HeroWidget tone={nearFull ? "orange" : "blue"}>
          <div className="flex items-center justify-between gap-3">
            <WidgetHeader onHero label="可用空间" />
            <HardDrive className="h-5 w-5 text-white/80" />
          </div>
          <BigNumber value={volumeMetrics.freeGbFull} unit="GB" size={44} className="mt-2" />
          <div className="mt-1 text-[13px] text-white/85">
            {volumeMetrics.driveLabel} · 已用 {volumeMetrics.usedPct}%
          </div>
          <Progress
            value={volumeMetrics.usedPct / 100}
            color="#FFFFFF"
            track="rgba(255,255,255,0.28)"
            height={8}
            className="mt-4"
          />
        </HeroWidget>

        {/* 分区状态 */}
        <TintWidget tone={volTone}>
          <div className="flex items-center gap-2">
            {allSameVolume ? (
              <CheckCircle2 className="h-[18px] w-[18px]" style={{ color: TINT.green.label }} />
            ) : (
              <AlertTriangle className="h-[18px] w-[18px]" style={{ color: TINT.red.label }} />
            )}
            <span className="text-[13px] font-semibold" style={{ color: TINT[volTone].label }}>
              分区状态
            </span>
          </div>
          <div className="mt-3 text-[22px] font-bold leading-tight" style={{ color: TINT[volTone].ink }}>
            {allSameVolume ? "同一分区" : "跨分区"}
          </div>
          <div className="mt-1.5 text-[12.5px] leading-snug" style={{ color: TINT[volTone].ink, opacity: 0.75 }}>
            {allSameVolume ? "三渠道支持零占盘硬链接" : "请在「路径与多渠道」统一分区"}
          </div>
        </TintWidget>

        {/* 残留汇总 */}
        <Widget>
          <WidgetHeader label="可清理残留" />
          <BigNumber
            value={leftoverBytes > 0 ? fmtBytes(leftoverBytes) : "0"}
            size={32}
            className="mt-3"
          />
          <div className="mt-1.5 text-[12.5px] text-[#8E8E93]">
            {leftover.length > 0 ? `${leftover.length} 个目录有残留` : "没有未完成的下载"}
          </div>
        </Widget>
      </div>

      {/* 临时缓存列表 */}
      <section className="pt-4">
        <div className="mb-2 px-2 text-[13px] font-semibold text-[#8E8E93]">未完成下载缓存</div>
        <Widget className="!px-5 !py-1">
          {caches.length === 0 ? (
            <EmptyState title="暂无缓存目录" hint="点「重新扫描」检查" />
          ) : (
            <div className="divide-y divide-[#F0F0F3]">
              {caches.map((item) => {
                const has = item.exists && item.size_bytes > 0;
                return (
                  <div key={item.id} className="flex items-center gap-4 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[15px] font-semibold text-black">{item.label}</span>
                        <Badge tone={has ? "orange" : "gray"}>
                          <span className="kh-num">{item.exists ? fmtBytes(item.size_bytes) : "无残留"}</span>
                        </Badge>
                      </div>
                      <div
                        className="mt-1 truncate font-mono text-[12px] text-[#8E8E93] select-text"
                        title={item.path}
                      >
                        {item.path}
                      </div>
                      <div className="mt-0.5 text-[12.5px] text-[#6B6B70]">{item.hint}</div>
                    </div>
                    <PillButton
                      variant="danger"
                      size="sm"
                      onClick={() => onCleanCache(item.id)}
                      disabled={isBusy || !item.exists}
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                    >
                      清理
                    </PillButton>
                  </div>
                );
              })}
            </div>
          )}
        </Widget>
        <div className="mt-2 px-2 text-[12px] text-[#8E8E93]">
          只删除临时目录，不影响已安装的国服、WeGame 与国际服本体
        </div>
      </section>
    </div>
  );
}
