import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Download,
  FileJson,
  Link2,
  Loader2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import RegionBadge from "../../components/common/RegionBadge";
import type { GachaAccountAnalysis } from "../../types";
import { shortMonthDayTime } from "../../utils/format";
import { accountDisplayName, avatarChar } from "./gachaHelpers";

interface GachaDetailHeroProps {
  analysis: GachaAccountAnalysis;
  busy: boolean;
  onSaveAlias: (newAlias: string) => Promise<void>;
  onExportUigf: () => void;
  onExportRawJson: () => void;
  onSyncAccount: () => void;
  onOpenManual: () => void;
  onDeleteAccount: () => void;
}

export default function GachaDetailHero({
  analysis,
  busy,
  onSaveAlias,
  onExportUigf,
  onExportRawJson,
  onSyncAccount,
  onOpenManual,
  onDeleteAccount,
}: GachaDetailHeroProps) {
  const [editingAlias, setEditingAlias] = useState(false);
  const [aliasInput, setAliasInput] = useState(analysis.alias || "");
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAliasInput(analysis.alias || "");
    setEditingAlias(false);
    setConfirmDelete(false);
    setMenuOpen(false);
  }, [analysis.account_key, analysis.alias]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setConfirmDelete(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const dispName = accountDisplayName(
    analysis.alias,
    analysis.role_name,
    analysis.region,
    analysis.server_label
  );

  const commitAlias = async () => {
    await onSaveAlias(aliasInput);
    setEditingAlias(false);
  };

  return (
    <section className="flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-[#EAE6DF] bg-white px-6 py-4">
      {/* 左侧：圆形白底头像 + 名称 + 区服 + UID */}
      <div className="flex items-center gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E6E2DC] bg-white text-[15px] font-bold text-[#1C1917]">
          {avatarChar(analysis.alias, analysis.role_name, analysis.region)}
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            {editingAlias ? (
              <div className="flex items-center gap-1.5">
                <input
                  autoFocus
                  value={aliasInput}
                  onChange={(e) => setAliasInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitAlias();
                    if (e.key === "Escape") setEditingAlias(false);
                  }}
                  placeholder="输入备注名"
                  className="w-40 rounded-lg border border-[var(--accent)] bg-white px-2.5 py-1 text-[14px] font-semibold text-[#1C1917] outline-none select-text"
                />
                <button
                  onClick={commitAlias}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setEditingAlias(false)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E6E2DC] bg-white text-[#78716C]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <>
                <h1 className="text-[18px] font-bold tracking-tight text-[#1C1917]">
                  {dispName}
                </h1>
                <RegionBadge
                  region={analysis.region}
                  serverLabel={analysis.server_label}
                />
                <button
                  onClick={() => {
                    setAliasInput(analysis.alias || "");
                    setEditingAlias(true);
                  }}
                  className="rounded-md p-1 text-[#A8A29E] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                  title="修改备注名"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>

          <div className="mt-0.5 flex items-center gap-2 font-mono text-[12px] text-[#A8A29E]">
            <span className="select-text">UID {analysis.uid}</span>
            <span>·</span>
            <span>上次同步 {shortMonthDayTime(analysis.last_updated)}</span>
          </div>
        </div>
      </div>

      {/* 中间：竖线分隔的 4 组关键指标 */}
      <div className="flex flex-wrap items-center gap-7 border-l border-[#F5F3EF] pl-6">
        <div>
          <div className="text-[11.5px] text-[#A8A29E]">总抽数</div>
          <div className="mt-0.5 font-mono text-[20px] font-bold text-[#1C1917] tabular-nums">
            {analysis.total_pulls.toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[11.5px] text-[#A8A29E]">五星</div>
          <div className="mt-0.5 font-mono text-[20px] font-bold text-[#1C1917] tabular-nums">
            {analysis.total_five_stars}
          </div>
        </div>
        <div>
          <div className="text-[11.5px] text-[#A8A29E]">平均出金</div>
          <div className="mt-0.5 flex items-baseline gap-0.5">
            <span className="font-mono text-[20px] font-bold text-[#1C1917] tabular-nums">
              {analysis.overall_avg_pity > 0
                ? analysis.overall_avg_pity.toFixed(1)
                : "--"}
            </span>
            {analysis.overall_avg_pity > 0 && (
              <span className="text-[11.5px] text-[#A8A29E]">抽</span>
            )}
          </div>
        </div>
        <div>
          <div className="text-[11.5px] text-[#A8A29E]">UP 不歪</div>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span className="font-mono text-[20px] font-bold text-[#1C1917] tabular-nums">
              {analysis.overall_total_5050 > 0
                ? `${Math.round(analysis.overall_win_5050_rate)}%`
                : "--"}
            </span>
            {analysis.overall_total_5050 > 0 && (
              <span className="font-mono text-[11.5px] text-[#A8A29E]">
                {analysis.overall_won_5050}/{analysis.overall_total_5050}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 右侧：导出 + 皇家蓝同步 + 更多 */}
      <div className="flex items-center gap-2">
        <button
          onClick={onExportUigf}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E2DC] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#292524] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-45"
        >
          <Download className="h-3.5 w-3.5" />
          导出
        </button>

        <button
          onClick={onSyncAccount}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-[12.5px] font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          同步
        </button>

        <div className="relative" ref={menuRef}>
          <button
            onClick={() => {
              setMenuOpen((v) => !v);
              setConfirmDelete(false);
            }}
            className="inline-flex h-[36px] w-[36px] items-center justify-center rounded-xl border border-[#E6E2DC] bg-white text-[#57534E] transition hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
            title="更多操作"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-[42px] z-30 w-48 rounded-xl border border-[#EAE6DF] bg-white p-1.5 shadow-[0_12px_28px_rgba(15,23,42,0.08)]">
              <button
                onClick={() => {
                  setMenuOpen(false);
                  setAliasInput(analysis.alias || "");
                  setEditingAlias(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] text-[#44403C] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              >
                <Pencil className="h-3.5 w-3.5" />
                修改备注名
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onOpenManual();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] text-[#44403C] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              >
                <Link2 className="h-3.5 w-3.5" />
                粘贴链接同步
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onExportRawJson();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] text-[#44403C] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              >
                <FileJson className="h-3.5 w-3.5" />
                导出原生 JSON
              </button>
              <div className="my-1 border-t border-[#F5F3EF]" />
              {!confirmDelete ? (
                <button
                  onClick={() => setConfirmDelete(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] text-[#DC2626] hover:bg-[#FEF2F2]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  删除此账号存档
                </button>
              ) : (
                <div className="rounded-lg bg-[#FEF2F2] p-2">
                  <div className="text-[11.5px] font-medium text-[#991B1B]">
                    确认删除本地存档？
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      onClick={() => {
                        setConfirmDelete(false);
                        setMenuOpen(false);
                        onDeleteAccount();
                      }}
                      className="flex-1 rounded-md bg-[#DC2626] py-1 text-[11.5px] font-semibold text-white"
                    >
                      确认
                    </button>
                    <button
                      onClick={() => setConfirmDelete(false)}
                      className="flex-1 rounded-md border border-[#E6E2DC] bg-white py-1 text-[11.5px] text-[#57534E]"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
