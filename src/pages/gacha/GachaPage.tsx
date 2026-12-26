import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Crown, Link2, RefreshCw, Upload } from "lucide-react";
import { EmptyState, PillButton, Segmented, Widget } from "../../components/ui/ios";
import type {
  BannerNotice,
  CachedActiveProfile,
  GachaAccountAnalysis,
  GachaAccountSummary,
  GachaFetchResult,
  GachaProgressEvent,
  PoolAnalysis,
  ScannedGachaUrl,
} from "../../types";
import GachaDetailHero from "./GachaDetailHero";
import GachaOverviewGrid from "./GachaOverviewGrid";
import GachaRecordsCard from "./GachaRecordsCard";
import GachaSharedBanners from "./GachaSharedBanners";
import GachaSidebar from "./GachaSidebar";
import { buildPityHistogram } from "./gachaHelpers";

interface GachaPageProps {
  initialAccountKey?: string | null;
  onConsumeInitialKey?: () => void;
}

export default function GachaPage({
  initialAccountKey,
  onConsumeInitialKey,
}: GachaPageProps = {}) {
  const [accounts, setAccounts] = useState<GachaAccountSummary[]>([]);
  const [mainAccountKey, setMainAccountKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<GachaAccountAnalysis | null>(null);
  const [selectedPoolType, setSelectedPoolType] = useState<number>(1);

  const [scannedUrls, setScannedUrls] = useState<ScannedGachaUrl[]>([]);
  const [showManual, setShowManual] = useState(false);
  const [manualUrl, setManualUrl] = useState("");

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<GachaProgressEvent | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const loadAnalysis = useCallback(async (key: string) => {
    try {
      const rep = await invoke<GachaAccountAnalysis>("get_gacha_analysis", {
        accountKey: key,
      });
      setAnalysis(rep);
      setSelectedPoolType((prev) =>
        rep.pools.some((p) => p.pool_type === prev) ? prev : rep.pools[0]?.pool_type ?? 1
      );
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  }, []);

  const refreshAccounts = useCallback(
    async (autoPick = false) => {
      try {
        const [list, cachedProfiles] = await Promise.all([
          invoke<GachaAccountSummary[]>("list_gacha_accounts"),
          invoke<CachedActiveProfile[]>("get_cached_active_accounts").catch(
            () => [] as CachedActiveProfile[]
          ),
        ]);
        const mainProf = cachedProfiles.find((p) => p.is_main) || cachedProfiles[0] || null;
        const resolvedMainKey = mainProf?.account_key ?? null;
        setMainAccountKey(resolvedMainKey);
        setAccounts(list);
        if (autoPick && list.length > 0) {
          // 默认优先打开主账号，否则按账号管理中设定的全局排序取第一位
          const preferred =
            (resolvedMainKey && list.find((a) => a.account_key === resolvedMainKey)) || list[0];
          setSelectedKey(preferred.account_key);
          await loadAnalysis(preferred.account_key);
        }
        return list;
      } catch (err) {
        setNotice({ type: "error", text: String(err) });
        return [] as GachaAccountSummary[];
      }
    },
    [loadAnalysis]
  );

  const onConsumeRef = useRef(onConsumeInitialKey);
  onConsumeRef.current = onConsumeInitialKey;
  const initialKeyRef = useRef(initialAccountKey);

  // 仅在首次挂载时初始化一次：只读取已归档账号（点击「同步记录」时才扫描本地日志）
  useEffect(() => {
    const initKey = initialKeyRef.current;
    if (initKey) {
      refreshAccounts(false);
      setSelectedKey(initKey);
      loadAnalysis(initKey);
      onConsumeRef.current?.();
    } else {
      refreshAccounts(true);
    }

    let active = true;
    const unlistenPromise = listen<GachaProgressEvent>("gacha-progress", (ev) => {
      if (active) setProgress(ev.payload);
    });
    return () => {
      active = false;
      unlistenPromise.then((fn) => fn());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 从账号名片/首页再次点选特定账号跳转时，仅响应非空 initialAccountKey
  useEffect(() => {
    if (!initialAccountKey) return;
    setSelectedKey(initialAccountKey);
    loadAnalysis(initialAccountKey);
    onConsumeRef.current?.();
  }, [initialAccountKey, loadAnalysis]);

  const activePool: PoolAnalysis | null = useMemo(() => {
    if (!analysis) return null;
    return analysis.pools.find((p) => p.pool_type === selectedPoolType) || analysis.pools[0] || null;
  }, [analysis, selectedPoolType]);

  const savedKeySet = useMemo(() => new Set(accounts.map((a) => a.account_key)), [accounts]);

  const pendingSources = useMemo(
    () => scannedUrls.filter((s) => !savedKeySet.has(`${s.region}_${s.uid}`)),
    [scannedUrls, savedKeySet]
  );

  const histogram = useMemo(() => buildPityHistogram(analysis, activePool), [analysis, activePool]);

  const selectAccount = (key: string) => {
    setSelectedKey(key);
    loadAnalysis(key);
  };

  const fetchSource = async (src: ScannedGachaUrl) => {
    setBusy(true);
    setProgress(null);
    setNotice({ type: "info", text: `正在拉取 ${src.server_label} UID ${src.uid} 的全卡池记录…` });
    try {
      const res = await invoke<GachaFetchResult>("fetch_gacha_by_source", { source: src });
      setNotice({ type: "ok", text: res.message });
      await refreshAccounts(false);
      setSelectedKey(res.account_key);
      await loadAnalysis(res.account_key);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleSyncOrScan = async () => {
    setBusy(true);
    setNotice({ type: "info", text: "正在扫描国服、WeGame 与国际服本地日志…" });
    try {
      const found = await invoke<ScannedGachaUrl[]>("scan_gacha_urls");
      setScannedUrls(found);
      if (found.length === 0) {
        setNotice({
          type: "error",
          text: "本地日志里没有抽卡链接。请先在游戏内打开「唤取 → 唤取记录」翻一页再同步。",
        });
        return;
      }

      const target =
        (analysis && found.find((s) => `${s.region}_${s.uid}` === analysis.account_key)) || found[0];
      const res = await invoke<GachaFetchResult>("fetch_gacha_by_source", { source: target });
      setNotice({ type: "ok", text: res.message });
      await refreshAccounts(false);
      setSelectedKey(res.account_key);
      await loadAnalysis(res.account_key);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleManualFetch = async () => {
    const trimmed = manualUrl.trim();
    if (!trimmed) return;
    setBusy(true);
    setProgress(null);
    setNotice({ type: "info", text: "正在解析并拉取全卡池唤取记录…" });
    try {
      const res = await invoke<GachaFetchResult>("fetch_gacha_by_url", { rawUrl: trimmed });
      setNotice({ type: "ok", text: res.message });
      setManualUrl("");
      setShowManual(false);
      await refreshAccounts(false);
      setSelectedKey(res.account_key);
      await loadAnalysis(res.account_key);
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleImport = async () => {
    try {
      const imported = await invoke<GachaAccountSummary[]>("import_gacha_account");
      if (imported.length === 0) return;
      await refreshAccounts(false);
      setSelectedKey(imported[0].account_key);
      await loadAnalysis(imported[0].account_key);
      setNotice({ type: "ok", text: `已导入合并 ${imported.length} 个账号的抽卡记录。` });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleExportUigf = async () => {
    try {
      const saved = await invoke<string | null>("export_gacha_uigf", {
        accountKey: selectedKey ?? null,
      });
      if (saved) setNotice({ type: "ok", text: `UIGF v4.0 已导出至：${saved}` });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleExportRawJson = async () => {
    if (!analysis) return;
    try {
      const saved = await invoke<string | null>("export_gacha_account", {
        accountKey: analysis.account_key,
      });
      if (saved) setNotice({ type: "ok", text: `JSON 备份已导出至：${saved}` });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleSaveAlias = async (newAlias: string) => {
    if (!analysis) return;
    try {
      await invoke("rename_gacha_account", {
        accountKey: analysis.account_key,
        alias: newAlias.trim(),
      });
      await refreshAccounts(false);
      await loadAnalysis(analysis.account_key);
      setNotice({ type: "ok", text: "备注已更新。" });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleDeleteAccount = async () => {
    if (!analysis) return;
    const key = analysis.account_key;
    try {
      await invoke("delete_gacha_account", { accountKey: key });
      setAnalysis(null);
      setSelectedKey(null);
      const list = await refreshAccounts(true);
      if (list.length === 0) setAnalysis(null);
      setNotice({ type: "ok", text: `已删除 UID ${analysis.uid} 的本地存档。` });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col">
      <GachaDetailHero
        analysis={analysis}
        busy={busy}
        hasAccounts={accounts.length > 0}
        onSaveAlias={handleSaveAlias}
        onExportUigf={handleExportUigf}
        onExportRawJson={handleExportRawJson}
        onSyncAccount={handleSyncOrScan}
        onOpenManual={() => setShowManual(true)}
        onDeleteAccount={handleDeleteAccount}
        onImport={handleImport}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4">
        {/* 卡池 + 账号切换 */}
        {(analysis?.pools.length || accounts.length > 1) && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
            {analysis && analysis.pools.length > 0 ? (
              <Segmented<string>
                value={String(activePool?.pool_type ?? "")}
                onChange={(v) => setSelectedPoolType(Number(v))}
                options={analysis.pools.map((p) => ({ value: String(p.pool_type), label: p.short_name }))}
              />
            ) : (
              <span />
            )}
            {accounts.length > 1 && (
              <Segmented<string>
                size="sm"
                value={selectedKey ?? ""}
                onChange={selectAccount}
                options={accounts.map((acc) => ({
                  value: acc.account_key,
                  label: (
                    <span className="inline-flex items-center gap-1">
                      {acc.account_key === mainAccountKey && <Crown className="h-3 w-3 text-[#FF9500]" />}
                      {acc.alias?.trim() || acc.role_name?.trim() || `UID ${acc.uid.slice(-4)}`}
                    </span>
                  ),
                }))}
              />
            )}
          </div>
        )}

        <GachaSharedBanners
          busy={busy}
          progress={progress}
          notice={notice}
          showManual={showManual}
          manualUrl={manualUrl}
          onDismissNotice={() => setNotice(null)}
          onCloseManual={() => setShowManual(false)}
          onChangeManualUrl={setManualUrl}
          onManualFetch={handleManualFetch}
          pendingSources={pendingSources}
          onFetchSource={fetchSource}
          onIgnoreSources={() => setScannedUrls([])}
        />

        {analysis && activePool ? (
          <section className="grid min-h-0 flex-1 grid-cols-12 gap-4">
            <div className="col-span-4 min-h-0">
              <GachaSidebar currentPool={activePool} analysis={analysis} />
            </div>
            <div className="col-span-8 flex min-h-0 flex-col gap-4">
              <div className="shrink-0">
                <GachaOverviewGrid analysis={analysis} histogramData={histogram} />
              </div>
              <div className="min-h-0 flex-1">
                <GachaRecordsCard currentPool={activePool} />
              </div>
            </div>
          </section>
        ) : (
          <Widget className="flex flex-1 items-center justify-center">
            <EmptyState
              title="还没有抽卡记录"
              hint="扫描本地日志自动获取链接，或粘贴链接 / 导入 UIGF 备份。"
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <PillButton
                    disabled={busy}
                    onClick={handleSyncOrScan}
                    icon={<RefreshCw className="h-3.5 w-3.5" />}
                  >
                    扫描日志
                  </PillButton>
                  <PillButton
                    variant="tinted"
                    onClick={() => setShowManual(true)}
                    icon={<Link2 className="h-3.5 w-3.5" />}
                  >
                    粘贴链接
                  </PillButton>
                  <PillButton
                    variant="tinted"
                    disabled={busy}
                    onClick={handleImport}
                    icon={<Upload className="h-3.5 w-3.5" />}
                  >
                    导入
                  </PillButton>
                </div>
              }
            />
          </Widget>
        )}
      </div>
    </div>
  );
}
