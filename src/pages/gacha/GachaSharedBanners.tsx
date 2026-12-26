import React from "react";
import { Download, Loader2 } from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import { PillButton, Progress, TINT } from "../../components/ui/ios";
import type { BannerNotice, GachaProgressEvent, ScannedGachaUrl } from "../../types";
import { GachaModal } from "./gachaHelpers";

interface GachaSharedBannersProps {
  busy: boolean;
  progress: GachaProgressEvent | null;
  notice: BannerNotice | null;
  showManual: boolean;
  manualUrl: string;
  onDismissNotice: () => void;
  onCloseManual: () => void;
  onChangeManualUrl: (val: string) => void;
  onManualFetch: () => void;
  /** 扫描到但尚未归档的本地日志账号 */
  pendingSources?: ScannedGachaUrl[];
  onFetchSource?: (src: ScannedGachaUrl) => void;
  onIgnoreSources?: () => void;
}

/** 进度 / 通知 / 待归档提示 / 粘贴链接弹窗 */
export default function GachaSharedBanners({
  busy,
  progress,
  notice,
  showManual,
  manualUrl,
  onDismissNotice,
  onCloseManual,
  onChangeManualUrl,
  onManualFetch,
  pendingSources = [],
  onFetchSource,
  onIgnoreSources,
}: GachaSharedBannersProps) {
  const blue = TINT.blue;
  return (
    <>
      {progress && (
        <div className="shrink-0 rounded-[18px] px-5 py-3" style={{ background: blue.bg }}>
          <div className="flex items-center justify-between text-[13px] font-semibold" style={{ color: blue.label }}>
            <span className="flex min-w-0 items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              <span className="truncate">
                {progress.stage}
                {progress.pool_name ? ` · ${progress.pool_name}` : ""}
              </span>
            </span>
            <span className="kh-num shrink-0">
              {progress.current}/{progress.total}
            </span>
          </div>
          <Progress
            className="mt-2"
            value={progress.current / Math.max(1, progress.total)}
            track="rgba(0,122,255,.15)"
            height={5}
          />
        </div>
      )}

      {notice && (
        <div className="shrink-0">
          <NoticeBanner notice={notice} onDismiss={onDismissNotice} />
        </div>
      )}

      {pendingSources.length > 0 && (
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[18px] px-5 py-3"
          style={{ background: blue.bg }}
        >
          <div className="min-w-0 text-[13px]" style={{ color: blue.ink }}>
            发现 <strong className="kh-num">{pendingSources.length}</strong> 个未归档账号：
            <span className="kh-num">
              {pendingSources.map((s) => `${s.server_label} ${s.uid}`).join(" / ")}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pendingSources.map((src) => (
              <PillButton
                key={`${src.region}_${src.uid}`}
                size="sm"
                disabled={busy}
                onClick={() => onFetchSource?.(src)}
              >
                导入 {src.uid.slice(-4)}
              </PillButton>
            ))}
            <PillButton size="sm" variant="plain" onClick={() => onIgnoreSources?.()}>
              忽略
            </PillButton>
          </div>
        </div>
      )}

      <GachaModal
        open={showManual}
        title="粘贴抽卡链接"
        onClose={onCloseManual}
        width={520}
        footer={
          <>
            <PillButton variant="plain" onClick={onCloseManual}>
              取消
            </PillButton>
            <PillButton
              disabled={busy || !manualUrl.trim()}
              onClick={onManualFetch}
              icon={busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            >
              拉取归档
            </PillButton>
          </>
        }
      >
        <div className="text-[13px] text-[#8E8E93]">游戏内打开「唤取记录」后复制链接，自动识别区服并按 UID 归档。</div>
        <textarea
          autoFocus
          value={manualUrl}
          onChange={(e) => onChangeManualUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && manualUrl.trim() && !busy) {
              e.preventDefault();
              onManualFetch();
            }
          }}
          rows={3}
          placeholder="https://aki-gm-resources.aki-game.com/aki/gacha/index.html#/record?svr_id=..."
          className="kh-num mt-3 w-full select-text resize-none rounded-[18px] bg-[#F6F8FC] px-4 py-3 font-mono text-[12px] text-black outline-none placeholder:text-[#AEAEB2] focus:bg-[#E9F2FF]"
        />
      </GachaModal>
    </>
  );
}
