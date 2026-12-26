import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ExternalLink, Loader2, Maximize2 } from "lucide-react";
import type { CalendarEvent, WikiEventDetail } from "../../types";
import { PillButton, Tile } from "../../components/ui/ios";
import { shortRange } from "../../utils/format";
import { CloseButton, IosSheet, LetterSquare, SquareIcon } from "./calendarUi";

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

  // 封面宽度 >= 420px 才算高清，提供「查看大图」；页面内只显示小图标，不铺大图
  useEffect(() => {
    setHdValid(false);
    if (!hdCoverUrl) return;
    let cancelled = false;
    const probe = new Image();
    probe.onload = () => {
      if (!cancelled) setHdValid(probe.naturalWidth >= 420);
    };
    probe.onerror = () => {
      if (!cancelled) setHdValid(false);
    };
    probe.src = hdCoverUrl;
    return () => {
      cancelled = true;
    };
  }, [hdCoverUrl]);

  const iconUrl = smallThumbUrl || hdCoverUrl;
  const title = modal.detail?.title || modal.ev.title;
  const wikiUrl = modal.detail?.wiki_url || modal.ev.link_url;

  return (
    <>
      <IosSheet onClose={onClose} className="max-h-[84vh] w-full max-w-[600px]">
        {/* 标题 */}
        <div className="flex shrink-0 items-start gap-3.5 px-6 pb-4 pt-6">
          {iconUrl ? <SquareIcon url={iconUrl} name={title} size={52} /> : <LetterSquare name={title} size={52} />}
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[17px] font-bold text-black" title={title}>
              {title}
            </h3>
            <div className="kh-num mt-1 text-[13px] text-[#8E8E93]">
              {shortRange(modal.ev.start_time, modal.ev.end_time)}
            </div>
          </div>
          <CloseButton onClick={onClose} />
        </div>

        {/* 内容 */}
        <div className="kh-card-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto px-6 pb-2">
          {modal.loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[13px] text-[#8E8E93]">
              <Loader2 className="h-4 w-4 animate-spin text-[#007AFF]" />
              正在加载活动详情…
            </div>
          ) : modal.error ? (
            <div className="rounded-[18px] bg-[#FFF0EE] px-4 py-3 text-[13px] text-[#D7372B]">{modal.error}</div>
          ) : modal.detail && modal.detail.sections.length > 0 ? (
            modal.detail.sections.map((sec, idx) => (
              <Tile key={idx} className="p-4">
                <div className="text-[13px] font-semibold text-[#8E8E93]">{sec.title}</div>
                <div className="mt-1.5 select-text whitespace-pre-line text-[14px] leading-relaxed text-[#1C1C1E]">
                  {sec.text}
                </div>
              </Tile>
            ))
          ) : (
            <div className="py-10 text-center text-[13px] text-[#8E8E93]">暂无更多说明</div>
          )}
        </div>

        {/* 底部按钮 */}
        <div className="flex shrink-0 items-center justify-end gap-2 px-6 pb-5 pt-3">
          {hdValid && hdCoverUrl && (
            <PillButton variant="plain" icon={<Maximize2 className="h-3.5 w-3.5" />} onClick={() => setZoomOpen(true)}>
              查看大图
            </PillButton>
          )}
          {wikiUrl && (
            <PillButton
              variant="tinted"
              icon={<ExternalLink className="h-3.5 w-3.5" />}
              onClick={() => {
                invoke("open_external_url", { url: wikiUrl }).catch(() => {});
              }}
            >
              打开 Wiki
            </PillButton>
          )}
          <PillButton onClick={onClose}>关闭</PillButton>
        </div>
      </IosSheet>

      {zoomOpen && hdCoverUrl && <CalendarPosterModal imageUrl={hdCoverUrl} onClose={() => setZoomOpen(false)} />}
    </>
  );
}

/** 全屏看图（官方日历图 / 活动高清封面），只在用户点按钮后打开 */
export function CalendarPosterModal({ imageUrl, onClose }: { imageUrl: string; onClose: () => void }) {
  return (
    <div onClick={onClose} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-6">
      <div onClick={(e) => e.stopPropagation()} className="relative max-h-[90vh] max-w-[92vw]">
        <div className="absolute right-3 top-3 z-10">
          <CloseButton onClick={onClose} onDark />
        </div>
        <img src={imageUrl} alt="原图" className="max-h-[88vh] max-w-[90vw] rounded-[20px] object-contain" />
      </div>
    </div>
  );
}
