import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ExternalLink, Loader2, Maximize2, X } from "lucide-react";
import type { CalendarEvent, WikiEventDetail } from "../../types";
import { shortRange } from "../../utils/format";

export interface EventModalState {
  ev: CalendarEvent;
  detail: WikiEventDetail | null;
  loading: boolean;
  error: string | null;
}

export function WikiEventModal({
  modal,
  onClose,
}: {
  modal: EventModalState;
  onClose: () => void;
}) {
  const hdCoverUrl = (modal.detail?.cover_url || "").trim();
  const smallThumbUrl = (modal.ev.image_url || "").trim();
  const [hdValid, setHdValid] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  // 智能探测封面分辨率：仅当图片真实宽度 >= 420px 时才铺满顶部横幅，绝不把 120x120 缩略图拉伸糊屏
  useEffect(() => {
    setHdValid(false);
    if (!hdCoverUrl) return;
    let cancelled = false;
    const probe = new Image();
    probe.onload = () => {
      if (!cancelled) {
        setHdValid(probe.naturalWidth >= 420);
      }
    };
    probe.onerror = () => {
      if (!cancelled) setHdValid(false);
    };
    probe.src = hdCoverUrl;
    return () => {
      cancelled = true;
    };
  }, [hdCoverUrl]);

  const iconUrl = !hdValid ? hdCoverUrl || smallThumbUrl : "";

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#09152E]/55 p-6 backdrop-blur-[4px]"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[84vh] w-full max-w-[640px] flex-col overflow-hidden rounded-[24px] border border-white/80 bg-white/95 shadow-[0_24px_70px_rgba(6,18,44,0.45)] backdrop-blur-2xl"
        >
          {/* 仅当官方 Wiki 返回真正的高清大图（>= 420px）时才展示顶图横幅，支持点击查看完整原图 */}
          {hdValid && hdCoverUrl && (
            <div className="group relative h-52 w-full shrink-0 overflow-hidden bg-[#0E2246]">
              <img
                src={hdCoverUrl}
                alt={modal.ev.title}
                onClick={() => setZoomOpen(true)}
                className="h-full w-full cursor-zoom-in object-cover object-top transition duration-300 group-hover:scale-[1.02]"
              />
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-[#0D2144]/70 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md transition hover:bg-[#0D2144]/90"
              >
                <Maximize2 className="h-3 w-3" />
                查看完整高清原图
              </button>
              <button
                type="button"
                onClick={onClose}
                className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#0F1F38] shadow transition hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* 标题栏（若仅有 120px 缩略图，则以清晰 52x52 圆角徽章展示，绝不拉伸模糊） */}
          <div className="flex items-center justify-between gap-3 border-b border-[#E5EFF8] px-5 py-4">
            <div className="flex min-w-0 items-center gap-3.5">
              {iconUrl && (
                <img
                  src={iconUrl}
                  alt={modal.ev.title}
                  className="h-13 w-13 shrink-0 rounded-2xl border border-[#D4E6FA] bg-[#F4F9FF] object-cover shadow-sm"
                  style={{ width: 52, height: 52 }}
                />
              )}
              <div className="min-w-0">
                <h3 className="truncate text-[16px] font-bold text-[#0F1F38]">
                  {modal.detail?.title || modal.ev.title}
                </h3>
                <div className="mt-1 font-mono text-[12px] text-[#6B819E]">
                  {shortRange(modal.ev.start_time, modal.ev.end_time)}
                </div>
              </div>
            </div>
            {!hdValid && (
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#6B819E] transition hover:bg-[#EAF4FF] hover:text-[#2271D6]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="kh-card-scroll flex-1 space-y-3 overflow-y-auto px-5 py-4">
            {modal.loading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-[#6B819E]">
                <Loader2 className="h-4 w-4 animate-spin text-[#2271D6]" />
                正在加载官方 Wiki 活动详情...
              </div>
            ) : modal.error ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-700">
                {modal.error}
              </div>
            ) : modal.detail && modal.detail.sections.length > 0 ? (
              modal.detail.sections.map((sec, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-[#E4EFFA] bg-[#F8FBFF]/80 p-4"
                >
                  <div className="text-[12.5px] font-bold text-[#2271D6]">
                    {sec.title}
                  </div>
                  <div className="mt-1.5 whitespace-pre-line text-[12.5px] leading-relaxed text-[#334863] select-text">
                    {sec.text}
                  </div>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-[12.5px] text-[#7D94B2]">
                该活动暂无更多补充说明。
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#E5EFF8] px-5 py-3">
            {(modal.detail?.wiki_url || modal.ev.link_url) && (
              <button
                type="button"
                onClick={() => {
                  const url = modal.detail?.wiki_url || modal.ev.link_url;
                  if (url) {
                    invoke("open_external_url", { url }).catch(() => {});
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CFE2F7] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#2E4360] transition hover:border-[#2271D6] hover:text-[#2271D6]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                在浏览器打开官方 Wiki
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="kh-azure-btn rounded-xl px-5 py-1.5 text-[12px] font-semibold"
            >
              关闭
            </button>
          </div>
        </div>
      </div>

      {zoomOpen && hdCoverUrl && (
        <CalendarPosterModal
          imageUrl={hdCoverUrl}
          onClose={() => setZoomOpen(false)}
        />
      )}
    </>
  );
}

export function CalendarPosterModal({
  imageUrl,
  onClose,
}: {
  imageUrl: string;
  onClose: () => void;
}) {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#071228]/70 p-6 backdrop-blur-[4px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[90vh] max-w-[92vw] overflow-hidden rounded-2xl border border-white/30 bg-[#0D2144]/85 p-2 shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#0F1F38] shadow hover:bg-white"
        >
          <X className="h-4 w-4" />
        </button>
        <img
          src={imageUrl}
          alt="高清原图"
          className="max-h-[85vh] max-w-[88vw] rounded-xl object-contain"
        />
      </div>
    </div>
  );
}
