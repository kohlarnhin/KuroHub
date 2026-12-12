import React from "react";
import { Download, Link2, Loader2, X } from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import type { BannerNotice, GachaProgressEvent } from "../../types";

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
}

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
}: GachaSharedBannersProps) {
  return (
    <>
      {busy && progress && (
        <div className="rounded-2xl border border-[var(--accent-border)] bg-white px-5 py-3.5">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="flex items-center gap-2 font-medium text-[var(--accent)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {progress.stage}
            </span>
            <span className="font-mono text-[12px] text-[#78716C] tabular-nums">
              {progress.current} / {progress.total}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--accent-track)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
              style={{
                width: `${Math.round(
                  (progress.current / Math.max(1, progress.total)) * 100
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      <NoticeBanner notice={notice} onDismiss={onDismissNotice} />

      {showManual && (
        <div className="rounded-2xl border border-[var(--accent-border)] bg-white p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#1C1917]">
              <Link2 className="h-4 w-4 text-[var(--accent)]" />
              手动粘贴抽卡记录链接（自动识别国服 / 国际服并按 UID 归档）
            </div>
            <button
              onClick={onCloseManual}
              className="rounded-lg p-1 text-[#78716C] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2.5 flex gap-2.5">
            <input
              type="text"
              value={manualUrl}
              onChange={(e) => onChangeManualUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && manualUrl.trim() && !busy) {
                  onManualFetch();
                }
              }}
              placeholder="https://aki-gm-resources.aki-game.com/aki/gacha/index.html#/record?svr_id=... 或国际服 oversea 链接"
              className="flex-1 rounded-xl border border-[#E6E2DC] bg-white px-3.5 py-2 font-mono text-[12px] text-[#1C1917] outline-none transition focus:border-[var(--accent)] select-text"
            />
            <button
              onClick={onManualFetch}
              disabled={busy || !manualUrl.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-[12.5px] font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-45"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              拉取并归档
            </button>
          </div>
        </div>
      )}
    </>
  );
}
