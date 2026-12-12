import React, { useEffect } from "react";
import { CheckCircle2, X } from "lucide-react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: React.ReactNode;
  hint?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({
  open,
  title,
  description,
  hint,
  confirmText = "确认完成",
  cancelText = "取消",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
      if (e.key === "Enter") {
        e.preventDefault();
        onConfirm();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel, onConfirm]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2748]/25 p-4 backdrop-blur-[4px]"
      onClick={onCancel}
    >
      <div
        className="kh-glass-card w-full max-w-[400px] rounded-[22px] bg-white/95 p-5 shadow-[0_24px_60px_-20px_rgba(14,34,64,0.32)] ring-1 ring-[#C6E1FA]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#CBE0F7] bg-[#EFF6FF] text-[#1D6FD6]">
              <CheckCircle2 className="h-[18px] w-[18px]" />
            </span>
            <h3 className="text-[16px] font-bold text-[#0E2240]">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-[#7D94B2] transition hover:bg-[#EAF4FF] hover:text-[#0F1F38]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 text-[13px] leading-relaxed text-[#355276]">
          {description}
        </div>
        {hint && (
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#7A91AD]">
            {hint}
          </p>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[#DCE8F6] bg-white px-4 py-1.5 text-[12.5px] font-semibold text-[#4E6684] transition hover:border-[#9EC9F5] hover:bg-[#F4F9FF] hover:text-[#1D6FD6]"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="kh-azure-btn rounded-xl px-4 py-1.5 text-[12.5px] font-bold"
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
