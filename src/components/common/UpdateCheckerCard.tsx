import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FlaskConical,
  FolderOpen,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import type {
  AppMetaInfo,
  UpdateCheckResult,
  UpdateProgressEvent,
} from "../../types";
import { Badge, IOS, PillButton, Progress, Tile, Toggle, Widget } from "../ui/ios";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/* 设置式分组（本文件局部实现） */
function Group({
  title,
  footer,
  children,
}: {
  title: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-2 px-2 text-[13px] font-semibold text-[#8E8E93]">{title}</div>
      <Widget className="!px-5 !py-1">
        <div className="divide-y divide-[#F0F0F3]">{children}</div>
      </Widget>
      {footer && <div className="mt-2 px-2 text-[12px] text-[#8E8E93]">{footer}</div>}
    </section>
  );
}

function Row({
  icon,
  iconBg,
  title,
  desc,
  control,
  children,
}: {
  icon: React.ReactNode;
  iconBg: string;
  title: React.ReactNode;
  desc?: React.ReactNode;
  control?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="py-3.5">
      <div className="flex items-center gap-3.5">
        <span
          className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] text-white"
          style={{ background: iconBg }}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[15px] font-semibold text-black">
            {title}
          </div>
          {desc && (
            <div className="mt-0.5 text-[12.5px] leading-snug text-[#8E8E93]">{desc}</div>
          )}
        </div>
        {control && <div className="flex shrink-0 items-center gap-2">{control}</div>}
      </div>
      {children && <div className="mt-3 pl-[44px]">{children}</div>}
    </div>
  );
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

  const progressPct = progress
    ? progress.phase === "replacing" || progress.phase === "verifying"
      ? 100
      : Math.max(progress.percent, updating ? 4 : 0)
    : 0;

  return (
    <div className="space-y-5">
      <Group title="软件更新" footer="每次启动静默检查，只升不降">
        {/* 当前版本 + 检查更新 */}
        <Row
          icon={<RefreshCw className="h-4 w-4" />}
          iconBg={IOS.blue}
          title={
            <>
              <span>当前版本</span>
              <span className="kh-num text-[#007AFF]">v{meta?.version || "1.0.0"}</span>
              {meta?.is_preview_build && <Badge tone="orange">预览版</Badge>}
            </>
          }
          desc="Windows 绿色免安装 · 加密 SQLite"
          control={
            <>
              <PillButton
                variant="tinted"
                size="sm"
                onClick={() =>
                  handleOpenUrl(meta?.repo_url || "https://github.com/kohlarnhin/KuroHub")
                }
                icon={<ExternalLink className="h-3.5 w-3.5" />}
              >
                GitHub
              </PillButton>
              <PillButton
                size="sm"
                onClick={handleCheckUpdate}
                disabled={checking || updating}
                icon={
                  checking ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )
                }
              >
                {checking ? "检查中" : "检查更新"}
              </PillButton>
            </>
          }
        />

        {/* 检查结果 */}
        {checkRes && (
          <Row
            icon={
              checkRes.has_update ? (
                <Sparkles className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )
            }
            iconBg={checkRes.has_update ? IOS.orange : IOS.green}
            title={
              <>
                <span className="min-w-0 break-all">{checkRes.message}</span>
                {checkRes.has_update && checkRes.is_preview && (
                  <Badge tone="orange">预览版</Badge>
                )}
                {checkRes.has_update && checkRes.is_required_step && (
                  <Badge tone="red">必经版本</Badge>
                )}
              </>
            }
            control={
              <>
                {checkRes.html_url && (
                  <PillButton
                    variant="tinted"
                    size="sm"
                    onClick={() => handleOpenUrl(checkRes.html_url)}
                    icon={<ExternalLink className="h-3.5 w-3.5" />}
                  >
                    发布页
                  </PillButton>
                )}
                {checkRes.has_update && checkRes.download_url && (
                  <PillButton
                    size="sm"
                    onClick={handleApplyUpdate}
                    disabled={updating}
                    title={
                      checkRes.asset_size > 0
                        ? `安装包 ${formatBytes(checkRes.asset_size)}`
                        : undefined
                    }
                    icon={
                      updating ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )
                    }
                  >
                    {updating
                      ? "更新中"
                      : `立即更新${
                          checkRes.asset_size > 0
                            ? ` · ${formatBytes(checkRes.asset_size)}`
                            : ""
                        }`}
                  </PillButton>
                )}
              </>
            }
          >
            {(checkRes.release_notes || progress) && (
              <div className="space-y-3">
                {checkRes.release_notes && (
                  <Tile className="kh-card-scroll max-h-36 overflow-y-auto whitespace-pre-wrap text-[12.5px] leading-relaxed text-[#3A3A3C] select-text">
                    {checkRes.release_notes}
                  </Tile>
                )}
                {progress && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-[12px]">
                      <span className="truncate text-[#3A3A3C]">{progress.message}</span>
                      <span className="kh-num shrink-0 font-bold text-[#007AFF]">
                        {progress.total > 0
                          ? `${progress.percent.toFixed(1)}%`
                          : formatBytes(progress.downloaded)}
                      </span>
                    </div>
                    <Progress
                      value={progressPct / 100}
                      color={progress.phase === "error" ? IOS.red : IOS.blue}
                    />
                  </div>
                )}
              </div>
            )}
          </Row>
        )}

        {/* 预览版开关 */}
        <Row
          icon={<FlaskConical className="h-4 w-4" />}
          iconBg={IOS.orange}
          title="接收预览版更新"
          desc={
            previewOn
              ? "已开启：更新到最新预览版或正式版"
              : "已关闭：只更新正式版；预览版更新更快但可能不稳定"
          }
          control={
            <Toggle
              label="接收预览版更新"
              checked={previewOn}
              onChange={() => handleTogglePreview()}
              disabled={savingPreview || updating}
            />
          }
        />

        {/* 下载加速前缀 */}
        <Row
          icon={<Zap className="h-4 w-4" />}
          iconBg={IOS.purple}
          title="下载加速"
          desc="GitHub 下载慢时填写镜像前缀，留空直连"
          control={
            mirrorPrefix ? (
              <PillButton variant="plain" size="sm" onClick={() => setMirrorPrefix("")}>
                清空
              </PillButton>
            ) : undefined
          }
        >
          <input
            value={mirrorPrefix}
            onChange={(e) => setMirrorPrefix(e.target.value)}
            disabled={updating}
            placeholder="例如 https://gh-proxy.com/"
            className="h-9 w-full rounded-[12px] bg-[#F5F6F9] px-3.5 font-mono text-[12.5px] text-black outline-none ring-[#007AFF]/40 placeholder:font-sans placeholder:text-[#AEAEB2] focus:ring-2 disabled:opacity-50 select-text"
          />
        </Row>

        {errorMsg && (
          <div className="py-3.5">
            <div className="rounded-[14px] bg-[#FFF0EE] px-4 py-2.5 text-[12.5px] leading-relaxed text-[#D7372B] select-text">
              {errorMsg}
            </div>
          </div>
        )}
      </Group>

      <Group title="数据存储" footer="键名与内容全量密文，外部扫描无法识别明文">
        <Row
          icon={<Database className="h-4 w-4" />}
          iconBg={IOS.green}
          title="加密数据库"
          desc={
            <span className="block truncate font-mono text-[12px] select-text" title={meta?.db_path}>
              {meta?.db_path || "%USERPROFILE%\\KuroHub\\kurohub.db"}
            </span>
          }
          control={
            <PillButton
              variant="tinted"
              size="sm"
              onClick={handleOpenDataDir}
              icon={<FolderOpen className="h-3.5 w-3.5" />}
            >
              打开目录
            </PillButton>
          }
        />
        <Row
          icon={<ShieldCheck className="h-4 w-4" />}
          iconBg={IOS.gray}
          title="主密钥保护"
          desc="本机随机主密钥，经 Windows DPAPI 隔离保护"
        />
      </Group>
    </div>
  );
}
