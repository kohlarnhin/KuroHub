import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FolderOpen,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type {
  AppMetaInfo,
  UpdateCheckResult,
  UpdateProgressEvent,
} from "../../types";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

interface UpdateCheckerCardProps {
  initialResult?: UpdateCheckResult | null;
  onCheckResult?: (res: UpdateCheckResult) => void;
}

export default function UpdateCheckerCard({
  initialResult = null,
  onCheckResult,
}: UpdateCheckerCardProps = {}) {
  const [meta, setMeta] = useState<AppMetaInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [checkRes, setCheckRes] = useState<UpdateCheckResult | null>(
    initialResult
  );
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mirrorPrefix, setMirrorPrefix] = useState("");
  const [previewOn, setPreviewOn] = useState(false);
  const [savingPreview, setSavingPreview] = useState(false);

  useEffect(() => {
    if (initialResult && !checkRes) {
      setCheckRes(initialResult);
    }
  }, [initialResult, checkRes]);

  useEffect(() => {
    invoke<AppMetaInfo>("get_app_meta")
      .then((m) => {
        setMeta(m);
        setPreviewOn(!!m.update_preview);
      })
      .catch(() => {});

    let unlisten: (() => void) | null = null;
    listen<UpdateProgressEvent>("update-progress", (ev) => {
      setProgress(ev.payload);
      if (ev.payload.phase === "error") {
        setUpdating(false);
        setErrorMsg(ev.payload.message);
      }
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const handleCheckUpdate = async () => {
    setChecking(true);
    setErrorMsg(null);
    setProgress(null);
    try {
      const res = await invoke<UpdateCheckResult>("check_github_update", {
        silent: false,
      });
      setCheckRes(res);
      onCheckResult?.(res);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setChecking(false);
    }
  };

  const handleTogglePreview = async () => {
    const next = !previewOn;
    setSavingPreview(true);
    setErrorMsg(null);
    try {
      await invoke<boolean>("set_update_preview", { enabled: next });
      setPreviewOn(next);
      setCheckRes(null);
      setProgress(null);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setSavingPreview(false);
    }
  };

  const handleApplyUpdate = async () => {
    if (!checkRes?.download_url) return;
    setUpdating(true);
    setErrorMsg(null);
    setProgress({
      phase: "downloading",
      downloaded: 0,
      total: checkRes.asset_size || 0,
      percent: 0,
      message: "正在连接 GitHub 获取安装包...",
    });
    try {
      await invoke<string>("download_and_apply_update", {
        downloadUrl: checkRes.download_url,
        mirrorPrefix: mirrorPrefix.trim() || null,
      });
    } catch (e) {
      setUpdating(false);
      setErrorMsg(String(e));
    }
  };

  const handleOpenDataDir = async () => {
    try {
      await invoke("open_data_dir");
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  const handleOpenUrl = async (url: string) => {
    try {
      await invoke("open_external_url", { url });
    } catch {
      // ignore
    }
  };

  return (
    <section className="rounded-2xl border border-[#DCE8F6] bg-white/95 p-6 shadow-[0_8px_28px_-14px_rgba(29,111,214,0.16)]">
      {/* 顶部标题与版本徽章 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D4E6FA] bg-[#EFF6FF] text-[#1D6FD6]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-bold text-[#0E2240]">
                绿色单文件数据存储与在线更新
              </span>
              <span className="rounded-full border border-[#CDE1FA] bg-[#EFF6FF] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#1D6FD6]">
                v{meta?.version || "1.0.0"}
              </span>
              {meta?.is_preview_build && (
                <span className="rounded-full border border-[#F3DDB0] bg-[#FFF8EA] px-2.5 py-0.5 text-[11px] font-semibold text-[#A8701A]">
                  预览版
                </span>
              )}
              <span className="rounded-full border border-[#CFE9DC] bg-[#F1FBF6] px-2.5 py-0.5 text-[11px] font-medium text-[#1F7A52]">
                Windows 绿色免安装 · 加密 SQLite
              </span>
            </div>
            <p className="mt-0.5 text-[12px] text-[#5B7290]">
              任意位置双击即可运行；所有配置、抽卡与凭据均经本机随机密钥加密后存入用户目录单文件数据库
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              handleOpenUrl(
                meta?.repo_url || "https://github.com/kohlarnhin/KuroHub"
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE8F6] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#33527A] transition hover:border-[#8ABCF0] hover:bg-[#F3F8FE] hover:text-[#1D6FD6]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            GitHub 仓库
          </button>

          <button
            type="button"
            onClick={handleCheckUpdate}
            disabled={checking || updating}
            className="kh-azure-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-bold disabled:opacity-45"
          >
            {checking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 text-white" />
            )}
            {checking ? "检查中..." : "检查更新"}
          </button>
        </div>
      </div>

      {/* 加密数据库位置 + 可选下载加速前缀 */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E4EEF9] bg-[#F7FBFF] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#1B3A63]">
              <Database className="h-3.5 w-3.5 text-[#1D6FD6]" />
              <span>加密数据库路径（本机 DPAPI 随机主密钥）</span>
            </div>
            <button
              type="button"
              onClick={handleOpenDataDir}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D4E6FA] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1D6FD6] transition hover:bg-[#EFF6FF]"
            >
              <FolderOpen className="h-3 w-3" />
              打开目录
            </button>
          </div>
          <div className="mt-1.5 truncate font-mono text-[11.5px] text-[#355377] select-text">
            {meta?.db_path || "%USERPROFILE%\\KuroHub\\kurohub.db"}
          </div>
          <div className="mt-1 text-[11px] text-[#6B84A3]">
            库内键名与内容全量密文存储，外部软件扫描磁盘无法识别任何明文或账号记录
          </div>
        </div>

        <div className="rounded-xl border border-[#E4EEF9] bg-[#F7FBFF] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[12px] font-bold text-[#1B3A63]">
              GitHub 下载加速前缀（可选）
            </label>
            {mirrorPrefix ? (
              <button
                type="button"
                onClick={() => setMirrorPrefix("")}
                className="text-[11px] font-medium text-[#1D6FD6] hover:underline"
              >
                清空直连
              </button>
            ) : (
              <span className="text-[11px] text-[#6B84A3]">
                留空则直连 / 走网络代理
              </span>
            )}
          </div>
          <input
            value={mirrorPrefix}
            onChange={(e) => setMirrorPrefix(e.target.value)}
            disabled={updating}
            placeholder="例如 https://gh-proxy.com/（仅在更新下载慢时按需填写）"
            className="mt-1.5 w-full rounded-lg border border-[#D4E6FA] bg-white px-3 py-1.5 font-mono text-[11.5px] text-[#0E2240] placeholder:text-[#8CA4C2] focus:border-[#1D6FD6] focus:outline-none select-text"
          />
        </div>
      </div>

      {/* 预览版更新开关 */}
      <div className="mt-3.5 flex items-center justify-between gap-4 rounded-xl border border-[#E4EEF9] bg-[#F7FBFF] px-4 py-3">
        <div className="min-w-0">
          <div className="text-[12px] font-bold text-[#1B3A63]">接收预览版更新</div>
          <div className="mt-0.5 text-[11px] text-[#6B84A3]">
            {previewOn
              ? "已开启：会更新到最新的预览版或正式版，只升不降"
              : "已关闭：只更新正式版；预览版功能更新，但可能不稳定"}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={previewOn}
          aria-label="接收预览版更新"
          onClick={handleTogglePreview}
          disabled={savingPreview || updating}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
            previewOn ? "bg-[#1D6FD6]" : "bg-[#CBD8E8]"
          }`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${
              previewOn ? "left-[22px]" : "left-0.5"
            }`}
          />
        </button>
      </div>

      {/* 错误提示 */}
      {errorMsg && (
        <div className="mt-3.5 rounded-xl border border-[#F8D0D5] bg-[#FFF5F6] px-4 py-2.5 text-[12px] text-[#B42336]">
          {errorMsg}
        </div>
      )}

      {/* 检查结果展示 */}
      {checkRes && (
        <div
          className={`mt-3.5 rounded-xl border px-4 py-3.5 ${
            checkRes.has_update
              ? "border-[#B9DAFC] bg-[#F2F8FF]"
              : "border-[#DCE8F6] bg-[#FAFCFF]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {checkRes.has_update ? (
                <Sparkles className="h-4 w-4 text-[#1D6FD6]" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-[#1F7A52]" />
              )}
              <span className="text-[13px] font-bold text-[#0E2240]">
                {checkRes.message}
              </span>
              {checkRes.has_update && checkRes.is_preview && (
                <span className="rounded-full border border-[#F3DDB0] bg-[#FFF8EA] px-2 py-0.5 text-[11px] font-semibold text-[#A8701A]">
                  预览版
                </span>
              )}
              {checkRes.has_update && checkRes.is_required_step && (
                <span className="rounded-full border border-[#F8D0D5] bg-[#FFF5F6] px-2 py-0.5 text-[11px] font-semibold text-[#B42336]">
                  必经版本
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {checkRes.html_url && (
                <button
                  type="button"
                  onClick={() => handleOpenUrl(checkRes.html_url)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D4E6FA] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#33527A] transition hover:border-[#8ABCF0] hover:text-[#1D6FD6]"
                >
                  <ExternalLink className="h-3 w-3" />
                  查看发布页
                </button>
              )}

              {checkRes.has_update && checkRes.download_url && (
                <button
                  type="button"
                  onClick={handleApplyUpdate}
                  disabled={updating}
                  className="kh-azure-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-[12px] font-bold disabled:opacity-50"
                >
                  {updating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-white" />
                  )}
                  {updating
                    ? "正在更新..."
                    : `立即下载并更新${
                        checkRes.asset_size > 0
                          ? ` (${formatBytes(checkRes.asset_size)})`
                          : ""
                      }`}
                </button>
              )}
            </div>
          </div>

          {checkRes.release_notes && (
            <div className="kh-card-scroll mt-2.5 max-h-32 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#E4EEF9] bg-white px-3.5 py-2.5 text-[12px] leading-relaxed text-[#355377] select-text">
              {checkRes.release_notes}
            </div>
          )}

          {/* 实时下载与替换进度 */}
          {progress && (
            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px] font-medium text-[#2A4C75]">
                <span>{progress.message}</span>
                <span className="font-mono font-semibold text-[#1D6FD6]">
                  {progress.total > 0
                    ? `${progress.percent.toFixed(1)}%`
                    : formatBytes(progress.downloaded)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCEAFB]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#1D6FD6] to-[#37A9EF] transition-all duration-150"
                  style={{
                    width: `${
                      progress.phase === "replacing" ||
                      progress.phase === "verifying"
                        ? 100
                        : Math.max(progress.percent, updating ? 4 : 0)
                    }%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
