import React, { useEffect } from "react";
import { PillButton } from "../ui/ios";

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      onClick={onCancel}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-[380px] rounded-[28px] bg-white p-6 text-center shadow-[0_24px_60px_-20px_rgba(0,0,0,0.35)]"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-[17px] font-bold text-black">{title}</h3>
        <div className="mt-2 text-[13.5px] leading-relaxed text-[#3A3A3C]">{description}</div>
        {hint && (
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#8E8E93]">{hint}</p>
        )}

        <div className="mt-6 grid grid-cols-2 gap-2.5">
          <PillButton variant="plain" onClick={onCancel} className="!py-2.5">
            {cancelText}
          </PillButton>
          <PillButton onClick={onConfirm} className="!py-2.5">
            {confirmText}
          </PillButton>
        </div>
      </div>
    </div>
  );
}
