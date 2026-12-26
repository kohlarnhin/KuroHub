import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { BannerNotice } from "../../types";

interface NoticeBannerProps {
  notice: BannerNotice | null;
  onDismiss: () => void;
  autoHideMs?: number;
}

const STYLE = {
  ok: { bg: "#E8F8EC", ink: "#0F5A28", icon: "#1F9D45" },
  error: { bg: "#FFF0EE", ink: "#7A1C14", icon: "#D7372B" },
  info: { bg: "#E9F2FF", ink: "#0A3D91", icon: "#007AFF" },
};

export default function NoticeBanner({
  notice,
  onDismiss,
  autoHideMs = 3000,
}: NoticeBannerProps) {
  const [hovered, setHovered] = useState(false);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    if (!notice || autoHideMs <= 0 || hovered) return;
    const timer = window.setTimeout(() => {
      dismissRef.current();
    }, autoHideMs);
    return () => window.clearTimeout(timer);
  }, [notice, autoHideMs, hovered]);

  if (!notice) return null;

  const s = notice.type === "ok" ? STYLE.ok : notice.type === "error" ? STYLE.error : STYLE.info;

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="flex items-start justify-between gap-3 rounded-[18px] px-4 py-3 text-[13px]"
      style={{ background: s.bg, color: s.ink }}
      role="status"
    >
      <span className="flex min-w-0 items-start gap-2">
        {notice.type === "ok" ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: s.icon }} />
        ) : notice.type === "error" ? (
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: s.icon }} />
        ) : (
          <Info className="mt-0.5 h-4 w-4 shrink-0" style={{ color: s.icon }} />
        )}
        <span className="min-w-0 leading-relaxed">{notice.text}</span>
      </span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="关闭提示"
        className="mt-0.5 shrink-0 rounded-full p-0.5 opacity-60 transition-opacity hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
