import React, { useEffect, useRef, useState } from "react";
import {
  Download,
  FileJson,
  Link2,
  Loader2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { PageHeader, PillButton } from "../../components/ui/ios";
import type { GachaAccountAnalysis } from "../../types";
import { shortMonthDayTime } from "../../utils/format";
import { accountDisplayName, GachaModal } from "./gachaHelpers";

interface GachaDetailHeroProps {
  analysis: GachaAccountAnalysis | null;
  busy: boolean;
  /** 是否已有归档账号（决定导出是否可用） */
  hasAccounts?: boolean;
  onSaveAlias: (newAlias: string) => Promise<void>;
  onExportUigf: () => void;
  onExportRawJson: () => void;
  onSyncAccount: () => void;
  onOpenManual: () => void;
  onDeleteAccount: () => void;
  onImport?: () => void;
}

function MenuItem({
  icon,
  children,
  danger,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-left text-[14px] font-medium transition-colors disabled:opacity-40 ${
        danger ? "text-[#FF3B30] hover:bg-[#FFF0EE]" : "text-black hover:bg-[#F2F2F7]"
      }`}
    >
      <span className={danger ? "text-[#FF3B30]" : "text-[#8E8E93]"}>{icon}</span>
      {children}
    </button>
  );
}

/** 页头：标题 + 账号信息 + 胶囊操作（次要操作收进「更多」） */
export default function GachaDetailHero({
  analysis,
  busy,
  hasAccounts = true,
  onSaveAlias,
  onExportUigf,
  onExportRawJson,
  onSyncAccount,
  onOpenManual,
  onDeleteAccount,
  onImport,
}: GachaDetailHeroProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [aliasInput, setAliasInput] = useState(analysis?.alias || "");
  const [saving, setSaving] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAliasInput(analysis?.alias || "");
    setRenameOpen(false);
    setDeleteOpen(false);
    setMenuOpen(false);
  }, [analysis?.account_key, analysis?.alias]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const dispName = analysis
    ? accountDisplayName(analysis.alias, analysis.role_name, analysis.region, analysis.server_label)
    : "";

  const sub = analysis
    ? `${dispName} · UID ${analysis.uid} · ${analysis.server_label} · ${
        analysis.last_updated ? `同步于 ${shortMonthDayTime(analysis.last_updated)}` : "刚刚同步"
      }`
    : "多账号归档与出金分析";

  const commitAlias = async () => {
    setSaving(true);
    try {
      await onSaveAlias(aliasInput);
      setRenameOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        className="shrink-0"
        sub={<span className="kh-num">{sub}</span>}
        title="抽卡手账"
        actions={
          <>
            <PillButton variant="tinted" onClick={onOpenManual} icon={<Link2 className="h-3.5 w-3.5" />}>
              粘贴链接
            </PillButton>
            {onImport && (
              <PillButton
                variant="tinted"
                disabled={busy}
                onClick={onImport}
                icon={<Upload className="h-3.5 w-3.5" />}
              >
                导入
              </PillButton>
            )}
            <PillButton
              variant="tinted"
              disabled={busy || !hasAccounts}
              onClick={onExportUigf}
              icon={<Download className="h-3.5 w-3.5" />}
            >
              导出
            </PillButton>
            <PillButton
              disabled={busy}
              onClick={onSyncAccount}
              icon={
                busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />
              }
            >
              {analysis ? "同步记录" : "扫描日志"}
            </PillButton>

            {analysis && (
              <div className="relative" ref={menuRef}>
                <PillButton
                  variant="plain"
                  className="!px-2.5"
                  aria-label="更多"
                  title="更多"
                  onClick={() => setMenuOpen((v) => !v)}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </PillButton>
                {menuOpen && (
                  <div className="absolute right-0 top-[44px] z-40 w-48 rounded-[18px] bg-white p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.14)]">
                    <MenuItem
                      icon={<Pencil className="h-4 w-4" />}
                      onClick={() => {
                        setMenuOpen(false);
                        setAliasInput(analysis.alias || "");
                        setRenameOpen(true);
                      }}
                    >
                      修改备注
                    </MenuItem>
                    <MenuItem
                      icon={<FileJson className="h-4 w-4" />}
                      disabled={busy}
                      onClick={() => {
                        setMenuOpen(false);
                        onExportRawJson();
                      }}
                    >
                      导出 JSON 备份
                    </MenuItem>
                    <div className="mx-3 my-1 h-px bg-[#F0F0F3]" />
                    <MenuItem
                      danger
                      icon={<Trash2 className="h-4 w-4" />}
                      disabled={busy}
                      onClick={() => {
                        setMenuOpen(false);
                        setDeleteOpen(true);
                      }}
                    >
                      删除存档
                    </MenuItem>
                  </div>
                )}
              </div>
            )}
          </>
        }
      />

      <GachaModal
        open={renameOpen}
        title="修改备注"
        onClose={() => setRenameOpen(false)}
        footer={
          <>
            <PillButton variant="plain" onClick={() => setRenameOpen(false)}>
              取消
            </PillButton>
            <PillButton disabled={saving} onClick={commitAlias}>
              保存
            </PillButton>
          </>
        }
      >
        <input
          autoFocus
          value={aliasInput}
          onChange={(e) => setAliasInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitAlias();
          }}
          placeholder="输入备注名，留空则用角色名"
          className="w-full select-text rounded-[14px] bg-[#F5F6F9] px-4 py-2.5 text-[15px] font-semibold text-black outline-none placeholder:font-normal placeholder:text-[#AEAEB2] focus:bg-[#E9F2FF]"
        />
      </GachaModal>

      <GachaModal
        open={deleteOpen}
        title="删除本地存档？"
        onClose={() => setDeleteOpen(false)}
        footer={
          <>
            <PillButton variant="plain" onClick={() => setDeleteOpen(false)}>
              取消
            </PillButton>
            <PillButton
              variant="danger"
              onClick={() => {
                setDeleteOpen(false);
                onDeleteAccount();
              }}
            >
              删除
            </PillButton>
          </>
        }
      >
        {analysis ? (
          <span className="kh-num">
            将删除「{dispName}」UID {analysis.uid} 的全部抽卡记录，无法撤销。建议先导出备份。
          </span>
        ) : null}
      </GachaModal>
    </>
  );
}
