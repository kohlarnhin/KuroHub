import React from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { BannerNotice } from "../../types";

interface NoticeBannerProps {
  notice: BannerNotice | null;
  onDismiss: () => void;
}

export default function NoticeBanner({ notice, onDismiss }: NoticeBannerProps) {
  if (!notice) return null;

  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-2.5 text-[12.5px] ${
        notice.type === "ok"
          ? "border-[#CBE5D6] bg-[#F3FAF6] text-[#1F5E3F]"
          : notice.type === "error"
          ? "border-[#F1C7CC] bg-[#FDF4F5] text-[#9A2733]"
          : "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[#57534E]"
      }`}
    >
      <span className="flex items-start gap-2">
        {notice.type === "ok" ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2E7D5B]" />
        ) : notice.type === "error" ? (
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C43E4B]" />
        ) : (
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
        )}
        <span className="leading-relaxed">{notice.text}</span>
      </span>
      <button
        onClick={onDismiss}
        className="shrink-0 opacity-60 transition hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
