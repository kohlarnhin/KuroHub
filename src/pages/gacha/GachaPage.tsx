import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Crown,
  Download,
  Link2,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  Upload,
} from "lucide-react";
import NoticeBanner from "../../components/common/NoticeBanner";
import { useGsapRing, useGsapStagger } from "../../hooks/useGsapReveal";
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

interface GachaPageProps {
  initialAccountKey?: string | null;
  onConsumeInitialKey?: () => void;
}

const AVATAR_STYLES = [
  "bg-gradient-to-br from-[#F3C969] to-[#D69632] text-white",
  "bg-gradient-to-br from-[#56B9F5] to-[#2778DB] text-white",
  "bg-gradient-to-br from-[#7B9CF5] to-[#4A64CF] text-white",
  "bg-gradient-to-br from-[#4DD0B8] to-[#1A9889] text-white",
  "bg-gradient-to-br from-[#F39BB3] to-[#D45B7F] text-white",
];

function avatarTone(name: string, idx: number): string {
  const code = name ? name.charCodeAt(0) : idx;
  return AVATAR_STYLES[(code + idx) % AVATAR_STYLES.length];
}

function shortDay(time: string): string {
  if (!time) return "";
  const m = time.match(/(\d{2}-\d{2})/);
  return m ? m[1] : time.slice(0, 10);
}

function outcomeBadge(outcome: string): { label: string; cls: string } {
  if (outcome === "up_won") {
    return { label: "UP", cls: "bg-[#E8F3FF] text-[#1D67C8]" };
  }
  if (outcome === "up_guaranteed") {
    return { label: "大保底", cls: "bg-[#EEF1FF] text-[#4C5ED6]" };
  }
  if (outcome === "off_banner") {
    return { label: "歪", cls: "bg-[#FDECEF] text-[#C43E57]" };
  }
  return { label: "常驻", cls: "bg-[#F2F6FB] text-[#5B708E]" };
}

function barGradient(pity: number): string {
  if (pity <= 35) return "linear-gradient(90deg, #27C58B 0%, #48E0A8 100%)";
  if (pity >= 65) return "linear-gradient(90deg, #E85E78 0%, #F48395 100%)";
  return "linear-gradient(90deg, #267AE0 0%, #4FC0F8 100%)";
}

function computeDistribution(pool: PoolAnalysis | null, allPools: PoolAnalysis[]) {
  const source =
    pool && pool.five_stars.length > 0
      ? pool.five_stars
      : allPools.flatMap((p) => p.five_stars);
  // 12 个区间（每 ~7 抽一柱，覆盖 1..80）
  const binCount = 12;
  const counts = new Array<number>(binCount).fill(0);
  let minPity = Infinity;
  let maxPity = 0;

  for (const s of source) {
    const p = Math.max(1, Math.min(80, s.pity));
    if (p < minPity) minPity = p;
    if (p > maxPity) maxPity = p;
    const idx = Math.min(binCount - 1, Math.floor(((p - 1) / 80) * binCount));
    counts[idx] += 1;
  }

  const maxBin = Math.max(1, ...counts);
  let peakIdx = 0;
  for (let i = 1; i < counts.length; i++) {
    if (counts[i] >= counts[peakIdx]) peakIdx = i;
  }
  const peakStart = Math.round((peakIdx / binCount) * 80) + 1;
  const peakEnd = Math.min(80, Math.round(((peakIdx + 1) / binCount) * 80));

  return {
    counts,
    maxBin,
    peakIdx,
    minPity: Number.isFinite(minPity) ? minPity : 0,
    maxPity,
    peakRange: source.length > 0 ? `${peakStart}-${peakEnd}` : "--",
    totalCount: source.length,
  };
}

export default function GachaPage({
  initialAccountKey,
  onConsumeInitialKey,
}: GachaPageProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<SVGCircleElement>(null);

  const [accounts, setAccounts] = useState<GachaAccountSummary[]>([]);
  const [mainAccountKey, setMainAccountKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<GachaAccountAnalysis | null>(null);
  const [selectedPoolType, setSelectedPoolType] = useState<number>(1);
  const [recordTab, setRecordTab] = useState<"five" | "all">("five");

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
        rep.pools.some((p) => p.pool_type === prev)
          ? prev
          : rep.pools[0]?.pool_type ?? 1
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
        const mainProf =
          cachedProfiles.find((p) => p.is_main) || cachedProfiles[0] || null;
        const resolvedMainKey = mainProf?.account_key ?? null;
        setMainAccountKey(resolvedMainKey);
        setAccounts(list);
        if (autoPick && list.length > 0) {
          // 默认优先打开主账号，否则按账号管理中设定的全局排序取第一位
          const preferred =
            (resolvedMainKey &&
              list.find((a) => a.account_key === resolvedMainKey)) ||
            list[0];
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

  // 仅在首次挂载时初始化一次：仅读取已归档账号列表（不自动全盘扫描历史日志，点击「同步记录」时才按需扫描）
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

  // 后续若从账号名片/首页再次点选特定账号跳转，仅响应非空 initialAccountKey
  useEffect(() => {
    if (!initialAccountKey) return;
    setSelectedKey(initialAccountKey);
    loadAnalysis(initialAccountKey);
    onConsumeRef.current?.();
  }, [initialAccountKey, loadAnalysis]);

  const activePool: PoolAnalysis | null = useMemo(() => {
    if (!analysis) return null;
    return (
      analysis.pools.find((p) => p.pool_type === selectedPoolType) ||
      analysis.pools[0] ||
      null
    );
  }, [analysis, selectedPoolType]);

  const savedKeySet = useMemo(
    () => new Set(accounts.map((a) => a.account_key)),
    [accounts]
  );

  const pendingSources = useMemo(
    () => scannedUrls.filter((s) => !savedKeySet.has(`${s.region}_${s.uid}`)),
    [scannedUrls, savedKeySet]
  );

  const dist = useMemo(
    () => computeDistribution(activePool, analysis?.pools || []),
    [activePool, analysis]
  );

  const ringR = 54;
  const ringC = 2 * Math.PI * ringR;
  const currentPity = activePool?.current_pity ?? 0;
  const pityCap = activePool?.pity_cap ?? 80;

  useGsapStagger(rootRef, [selectedKey]);
  useGsapRing(ringRef, ringC, currentPity / Math.max(1, pityCap), [
    currentPity,
    pityCap,
    selectedPoolType,
    selectedKey,
  ]);

  const fetchSource = async (src: ScannedGachaUrl) => {
    setBusy(true);
    setProgress(null);
    setNotice({
      type: "info",
      text: `正在拉取 ${src.server_label} UID ${src.uid} 的全卡池记录...`,
    });
    try {
      const res = await invoke<GachaFetchResult>("fetch_gacha_by_source", {
        source: src,
      });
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
    setNotice({
      type: "info",
      text: "正在扫描国服、WeGame 与国际服本地日志（自动解密 3.x 日志）...",
    });
    try {
      const found = await invoke<ScannedGachaUrl[]>("scan_gacha_urls");
      setScannedUrls(found);
      if (found.length === 0) {
        setNotice({
          type: "error",
          text: "未在本地日志中找到抽卡链接。请先进入游戏打开「唤取 → 唤取记录」翻看一页后再点击同步。",
        });
        return;
      }

      const target =
        (analysis &&
          found.find((s) => `${s.region}_${s.uid}` === analysis.account_key)) ||
        found[0];
      const res = await invoke<GachaFetchResult>("fetch_gacha_by_source", {
        source: target,
      });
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
    setNotice({ type: "info", text: "正在解析并拉取全卡池唤取记录..." });
    try {
      const res = await invoke<GachaFetchResult>("fetch_gacha_by_url", {
        rawUrl: trimmed,
      });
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
      const imported = await invoke<GachaAccountSummary[]>(
        "import_gacha_account"
      );
      if (imported.length === 0) return;
      await refreshAccounts(false);
      setSelectedKey(imported[0].account_key);
      await loadAnalysis(imported[0].account_key);
      setNotice({
        type: "ok",
        text: `已导入合并 ${imported.length} 个账号的抽卡记录。`,
      });
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const handleExportUigf = async () => {
    try {
      const saved = await invoke<string | null>("export_gacha_uigf", {
        accountKey: selectedKey ?? null,
      });
      if (saved) {
        setNotice({ type: "ok", text: `UIGF v4.0 已导出至：${saved}` });
      }
    } catch (err) {
      setNotice({ type: "error", text: String(err) });
    }
  };

  const upFiveCount = useMemo(() => {
    if (!analysis) return 0;
    return analysis.pools.reduce((acc, p) => acc + p.up_five_star_count, 0);
  }, [analysis]);
  const stdFiveCount = Math.max(
    0,
    (analysis?.total_five_stars ?? 0) - upFiveCount
  );

  return (
    <div
      ref={rootRef}
      className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-4"
    >
      {/* ==================== 1. 浅色冰雾页头 + 操作按钮 + 池子胶囊栏 ==================== */}
      <section className="gsap-reveal flex shrink-0 flex-wrap items-end justify-between gap-3 pt-1">
        <div className="space-y-3">
          <div>
            <div className="font-mono text-[10.5px] font-semibold tracking-[0.24em] text-[#6A88AC]">
              CONVENE LOG · RECORDS
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-3">
              <h1 className="text-[34px] font-bold leading-none tracking-tight text-[#0E2240]">
                抽卡手账
              </h1>
              <span className="font-light tracking-[0.26em] text-[#6E88A8]">
                CONVENE
              </span>

              {/* 多账号快速切换器 */}
              {accounts.length > 1 && (
                <div className="kh-light-pill ml-1 inline-flex items-center gap-1 rounded-full p-0.5 text-[11.5px]">
                  {accounts.map((acc) => {
                    const active = acc.account_key === selectedKey;
                    const label =
                      acc.alias?.trim() ||
                      acc.role_name?.trim() ||
                      `UID ${acc.uid.slice(-4)}`;
                    return (
                      <button
                        key={acc.account_key}
                        type="button"
                        onClick={() => {
                          setSelectedKey(acc.account_key);
                          loadAnalysis(acc.account_key);
                        }}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 transition ${
                          active
                            ? "bg-gradient-to-r from-[#1D6FD6] to-[#34A4EE] font-semibold text-white shadow-sm"
                            : "text-[#566C8A] hover:text-[#0F1F38]"
                        }`}
                      >
                        {acc.account_key === mainAccountKey && (
                          <Crown
                            className={`h-2.5 w-2.5 ${
                              active ? "text-[#FFE699]" : "text-[#D49A2A]"
                            }`}
                          />
                        )}
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <p className="mt-1.5 text-[12.5px] text-[#5B7290]">
              {analysis
                ? `已同步 ${analysis.total_pulls.toLocaleString()} 条唤取记录 · UID ${analysis.uid}（${analysis.server_label}）· 上次同步 ${analysis.last_updated || "刚刚"}`
                : "仅在点击「同步记录」时主动扫描本地日志 · 多账号永久归档与出金分析"}
            </p>
          </div>

          {/* 池子筛选瓷白药丸栏（与浅色设计图一致） */}
          {analysis && analysis.pools.length > 0 && (
            <div className="kh-light-pill inline-flex flex-wrap items-center gap-1 rounded-full p-1">
              {analysis.pools.map((pool) => {
                const active = pool.pool_type === activePool?.pool_type;
                return (
                  <button
                    key={pool.pool_type}
                    type="button"
                    onClick={() => setSelectedPoolType(pool.pool_type)}
                    className={`rounded-full px-4 py-1 text-[12.5px] transition-all ${
                      active
                        ? "bg-white font-bold text-[#1967CC] shadow-[0_2px_10px_rgba(24,80,150,0.12)]"
                        : "font-medium text-[#5B7290] hover:text-[#0F1F38]"
                    }`}
                  >
                    {pool.short_name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 右侧操作栏（纯白二级按钮 + 守岸冰蓝主按钮，绝无黑按钮） */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12.5px] font-medium text-[#3B5270] transition hover:border-[#9EC9F5] hover:bg-white hover:text-[#1F74DC]"
            title="手动粘贴抽卡链接同步"
          >
            <Link2 className="h-3.5 w-3.5" />
            粘贴链接
          </button>

          <button
            type="button"
            onClick={handleImport}
            disabled={busy}
            className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12.5px] font-medium text-[#3B5270] transition hover:border-[#9EC9F5] hover:bg-white hover:text-[#1F74DC] disabled:opacity-45"
          >
            <Upload className="h-3.5 w-3.5" />
            导入
          </button>

          <button
            type="button"
            onClick={handleExportUigf}
            disabled={busy || accounts.length === 0}
            className="kh-light-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12.5px] font-semibold text-[#2E486B] transition hover:border-[#9EC9F5] hover:bg-white hover:text-[#1F74DC] disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            导出 UIGF
          </button>

          <button
            type="button"
            onClick={handleSyncOrScan}
            disabled={busy}
            className="kh-azure-btn inline-flex items-center gap-2 rounded-xl px-5 py-2 text-[13px] font-bold disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 text-white" />
            )}
            <span>{analysis ? "同步记录" : "扫描本地日志"}</span>
          </button>
        </div>
      </section>

      {/* 手动粘贴链接面板 */}
      {showManual && (
        <div className="kh-glass-card flex flex-wrap items-center gap-3 rounded-2xl p-4">
          <input
            type="text"
            value={manualUrl}
            onChange={(e) => setManualUrl(e.target.value)}
            placeholder="粘贴鸣潮唤取记录页面链接（含 svr_id、player_id、record_id）..."
            className="min-w-[280px] flex-1 rounded-xl border border-[#CBE0F7] bg-white px-3.5 py-2 font-mono text-[12px] text-[#0F1F38] outline-none focus:border-[#2271D6]"
          />
          <button
            type="button"
            onClick={handleManualFetch}
            disabled={busy || !manualUrl.trim()}
            className="kh-azure-btn rounded-xl px-4 py-2 text-[12.5px] font-semibold disabled:opacity-45"
          >
            立即拉取
          </button>
        </div>
      )}

      {/* 进度条 & 通知 & 新发现日志提示 */}
      {progress && (
        <div className="kh-glass-card rounded-2xl px-5 py-3.5 text-[12.5px] text-[#0F1F38]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-semibold">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2271D6]" />
              {progress.stage} · {progress.pool_name}
            </span>
            <span className="font-mono text-[#2271D6]">
              {progress.current}/{progress.total}
            </span>
          </div>
        </div>
      )}

      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      {pendingSources.length > 0 && (
        <div className="kh-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5">
          <div className="text-[12.5px] text-[#0F1F38]">
            发现{" "}
            <strong className="font-bold text-[#2271D6]">
              {pendingSources.length}
            </strong>{" "}
            个尚未归档的本地日志账号（
            {pendingSources
              .map((s) => `${s.server_label} UID ${s.uid}`)
              .join(" / ")}
            ）
          </div>
          <div className="flex items-center gap-2">
            {pendingSources.map((src) => (
              <button
                key={`${src.region}_${src.uid}`}
                type="button"
                disabled={busy}
                onClick={() => fetchSource(src)}
                className="kh-azure-btn rounded-xl px-3.5 py-1.5 text-[12px] font-semibold disabled:opacity-45"
              >
                导入 UID {src.uid.slice(-4)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setScannedUrls([])}
              className="rounded-xl border border-[#CBE0F7] bg-white px-3 py-1.5 text-[12px] font-medium text-[#556985] transition hover:text-[#0F1F38]"
            >
              忽略
            </button>
          </div>
        </div>
      )}

      {/* ==================== 2. 主体数据视图（4 KPI + 3 Bento，严格对齐设计图） ==================== */}
      {analysis && activePool ? (
        <>
          {/* Row 1: 4 枚珠光白 KPI 卡 */}
          <section className="grid shrink-0 grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="gsap-reveal kh-glass-card rounded-[20px] p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[#8396B0]">
                    TOTAL
                  </div>
                  <div className="mt-0.5 text-[13px] font-semibold text-[#3C506B]">
                    累计唤取
                  </div>
                </div>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#2271D6]">
                  <Sparkles className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1">
                <span className="font-mono text-[30px] font-bold leading-none text-[#0F1F38]">
                  {analysis.total_pulls.toLocaleString()}
                </span>
                <span className="text-[13px] font-semibold text-[#556985]">抽</span>
              </div>
              <div className="mt-2 text-[11.5px] text-[#7D94B2]">
                约合星声{" "}
                <span className="font-mono font-semibold text-[#2271D6]">
                  {analysis.total_astrite.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="gsap-reveal kh-glass-card rounded-[20px] p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[#8396B0]">
                    5-STAR
                  </div>
                  <div className="mt-0.5 text-[13px] font-semibold text-[#3C506B]">
                    五星数
                  </div>
                </div>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#2271D6]">
                  <Target className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1">
                <span className="font-mono text-[30px] font-bold leading-none text-[#0F1F38]">
                  {analysis.total_five_stars}
                </span>
                <span className="text-[13px] font-semibold text-[#556985]">金</span>
              </div>
              <div className="mt-2 text-[11.5px] text-[#7D94B2]">
                UP 角色{" "}
                <span className="font-mono font-semibold text-[#2271D6]">
                  {upFiveCount}
                </span>{" "}
                · 常驻{" "}
                <span className="font-mono font-semibold text-[#556985]">
                  {stdFiveCount}
                </span>
              </div>
            </div>

            <div className="gsap-reveal kh-glass-card rounded-[20px] p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[#8396B0]">
                    AVERAGE
                  </div>
                  <div className="mt-0.5 text-[13px] font-semibold text-[#3C506B]">
                    平均出金
                  </div>
                </div>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#2271D6]">
                  <TrendingUp className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1">
                <span className="font-mono text-[30px] font-bold leading-none text-[#0F1F38]">
                  {analysis.overall_avg_pity > 0
                    ? analysis.overall_avg_pity.toFixed(1)
                    : "--"}
                </span>
                <span className="text-[13px] font-semibold text-[#556985]">
                  抽/金
                </span>
              </div>
              <div className="mt-2 text-[11.5px] text-[#7D94B2]">
                {analysis.luck_rank ? `运势评级：${analysis.luck_rank}` : "理论期望约 54 抽"}
              </div>
            </div>

            <div className="gsap-reveal kh-glass-card rounded-[20px] p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[#8396B0]">
                    WIN RATE
                  </div>
                  <div className="mt-0.5 text-[13px] font-semibold text-[#3C506B]">
                    UP 不歪率
                  </div>
                </div>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#2271D6]">
                  <Sparkles className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1">
                <span className="font-mono text-[30px] font-bold leading-none text-[#0F1F38]">
                  {analysis.overall_total_5050 > 0
                    ? Math.round(analysis.overall_win_5050_rate)
                    : "--"}
                </span>
                <span className="text-[13px] font-semibold text-[#556985]">%</span>
              </div>
              <div className="mt-2 text-[11.5px] text-[#7D94B2]">
                小保底{" "}
                <span className="font-mono font-semibold text-[#0F1F38]">
                  {analysis.overall_total_5050}
                </span>{" "}
                次中{" "}
                <span className="font-mono font-semibold text-[#2271D6]">
                  {analysis.overall_won_5050}
                </span>{" "}
                次
              </div>
            </div>
          </section>

          {/* Row 2: 3 列 Bento（占满剩余一屏，列表严格卡片内滚动） */}
          <section className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
            {/* 左：当前水位圆环 */}
            <div className="gsap-reveal kh-glass-card col-span-12 flex flex-col justify-between rounded-[22px] p-5 lg:col-span-3">
              <div>
                <div className="font-mono text-[10px] font-semibold tracking-[0.15em] text-[#8396B0]">
                  PITY GAUGE
                </div>
                <h2 className="mt-0.5 text-[16px] font-bold text-[#0F1F38]">
                  当前水位
                </h2>
              </div>

              <div className="my-5 flex items-center justify-center">
                <div className="relative h-[156px] w-[156px]">
                  <svg className="h-full w-full -rotate-90" viewBox="0 0 132 132">
                    <defs>
                      <linearGradient
                        id="gacha-pity-grad"
                        x1="0"
                        y1="0"
                        x2="132"
                        y2="132"
                        gradientUnits="userSpaceOnUse"
                      >
                        <stop offset="0%" stopColor="#1B5AB8" />
                        <stop offset="100%" stopColor="#3BB8F2" />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="66"
                      cy="66"
                      r={ringR}
                      fill="none"
                      stroke="#E5EEF8"
                      strokeWidth="11"
                    />
                    <circle
                      ref={ringRef}
                      cx="66"
                      cy="66"
                      r={ringR}
                      fill="none"
                      stroke="url(#gacha-pity-grad)"
                      strokeWidth="11"
                      strokeLinecap="round"
                      strokeDasharray={ringC}
                      strokeDashoffset={ringC}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-mono text-[38px] font-bold leading-none text-[#0F1F38]">
                      {currentPity}
                    </span>
                    <span className="mt-1.5 text-[11px] font-medium text-[#7D94B2]">
                      / {pityCap} 抽 ·{" "}
                      {activePool.has_5050
                        ? activePool.next_is_guaranteed
                          ? "大保底"
                          : "小保底"
                        : "必出 UP"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#E4EEF9] pt-3.5 text-[11.5px] text-[#7D94B2]">
                <span>
                  软保底起点{" "}
                  <strong className="font-mono font-bold text-[#0F1F38]">
                    66
                  </strong>
                </span>
                <span>
                  距硬保底{" "}
                  <strong className="font-mono font-bold text-[#2271D6]">
                    {Math.max(0, pityCap - currentPity)}
                  </strong>{" "}
                  抽
                </span>
              </div>
            </div>

            {/* 中：五星记录（卡片内平滑滑动） */}
            <div className="gsap-reveal kh-glass-card col-span-12 flex min-h-0 flex-col rounded-[22px] p-5 lg:col-span-5">
              <div className="flex shrink-0 items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] font-semibold tracking-[0.15em] text-[#8396B0]">
                    5-STAR HISTORY
                  </div>
                  <h2 className="mt-0.5 text-[16px] font-bold text-[#0F1F38]">
                    {recordTab === "five" ? "五星记录" : "完整抽卡明细"}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRecordTab((t) => (t === "five" ? "all" : "five"))
                  }
                  className="text-[12px] font-semibold text-[#2271D6] transition hover:underline"
                >
                  {recordTab === "five"
                    ? `完整 ${activePool.total_pulls} 条 →`
                    : `返回五星 (${activePool.five_stars.length}) →`}
                </button>
              </div>

              <div className="kh-card-scroll mt-3 min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1.5">
                {recordTab === "five" ? (
                  activePool.five_stars.length === 0 ? (
                    <div className="flex h-[220px] items-center justify-center text-[13px] text-[#8396B0]">
                      当前卡池暂无五星出金记录
                    </div>
                  ) : (
                    activePool.five_stars.map((s, idx) => {
                      const badge = outcomeBadge(s.outcome);
                      const pct = Math.max(
                        4,
                        Math.min(100, Math.round((s.pity / pityCap) * 100))
                      );
                      return (
                        <div
                          key={`${s.name}-${s.time}-${idx}`}
                          className="flex items-center gap-3.5 rounded-2xl px-1 py-1 transition hover:bg-[#F3F8FF]"
                        >
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[14px] font-bold shadow-sm ${avatarTone(
                              s.name,
                              idx
                            )}`}
                          >
                            {s.name.slice(0, 1)}
                          </div>

                          <div className="w-[120px] shrink-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[13.5px] font-bold text-[#0F1F38]">
                                {s.name}
                              </span>
                              <span
                                className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10.5px] text-[#8396B0]">
                              {activePool.short_name} · {shortDay(s.time)}
                            </div>
                          </div>

                          <div className="flex-1">
                            <div className="h-[7px] w-full overflow-hidden rounded-full bg-[#E6EFF8]">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${pct}%`,
                                  background: barGradient(s.pity),
                                }}
                              />
                            </div>
                          </div>

                          <div className="w-12 text-right font-mono text-[13px] font-bold text-[#0F1F38]">
                            {s.pity}
                            <span className="ml-0.5 text-[11px] font-normal text-[#7D94B2]">
                              抽
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )
                ) : (
                  <div className="divide-y divide-[#EBF2FA] text-[12px]">
                    {activePool.records.slice(0, 120).map((r, i) => (
                      <div
                        key={`${r.time}-${r.resource_id}-${i}`}
                        className="flex items-center justify-between py-2"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-bold ${
                              r.quality_level === 5
                                ? "bg-[#FFF3D6] text-[#9A6816]"
                                : r.quality_level === 4
                                  ? "bg-[#EFEAFF] text-[#5B45C8]"
                                  : "bg-[#F1F5FA] text-[#7D94B2]"
                            }`}
                          >
                            {r.quality_level}★
                          </span>
                          <span className="font-medium text-[#0F1F38]">
                            {r.name}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-[#8396B0]">
                          {r.time}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 右：纯白瓷感出金分布柱图（冰蓝渐变 + 香槟金峰值，100% 对齐浅色参考图） */}
            <div className="gsap-reveal kh-glass-card col-span-12 flex flex-col justify-between rounded-[22px] p-5 lg:col-span-4">
              <div>
                <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#8396B0]">
                  DISTRIBUTION
                </div>
                <h2 className="mt-0.5 text-[16px] font-bold text-[#0F1F38]">
                  出金分布
                </h2>
              </div>

              <div className="my-4">
                <div className="flex h-[176px] items-end justify-between gap-2 px-1">
                  {dist.counts.map((cnt, idx) => {
                    const hPct =
                      cnt === 0
                        ? 8
                        : Math.max(18, Math.round((cnt / dist.maxBin) * 100));
                    const isPeak = idx === dist.peakIdx && cnt > 0;
                    const isHighZone = idx >= 9 && cnt > 0;
                    return (
                      <div
                        key={idx}
                        className="flex h-full flex-1 items-end"
                        title={`第 ${Math.round((idx / 12) * 80) + 1}-${Math.round(((idx + 1) / 12) * 80)} 抽：${cnt} 金`}
                      >
                        <div
                          className="w-full rounded-t-md transition-all duration-700"
                          style={{
                            height: `${hPct}%`,
                            background: isPeak || isHighZone
                              ? "linear-gradient(180deg, #DCAA4E 0%, #F2D8A3 68%, rgba(242,216,163,0.28) 100%)"
                              : "linear-gradient(180deg, #54B2EE 0%, #B4DDF8 70%, rgba(196,228,252,0.25) 100%)",
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 flex justify-between px-1 font-mono text-[10.5px] text-[#8297B2]">
                  <span>1</span>
                  <span>20</span>
                  <span>40</span>
                  <span>60</span>
                  <span>80</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 border-t border-[#E6EFF8] pt-3.5">
                <div>
                  <div className="text-[11px] text-[#7D94B2]">最欧</div>
                  <div className="mt-0.5 font-mono text-[17px] font-bold text-[#0F1F38]">
                    {dist.minPity > 0 ? `${dist.minPity} 抽` : "--"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#7D94B2]">最非</div>
                  <div className="mt-0.5 font-mono text-[17px] font-bold text-[#0F1F38]">
                    {dist.maxPity > 0 ? `${dist.maxPity} 抽` : "--"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#7D94B2]">集中区间</div>
                  <div className="mt-0.5 font-mono text-[17px] font-bold text-[#1F74DC]">
                    {dist.peakRange}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      ) : (
        <div className="gsap-reveal kh-glass-card flex flex-col items-center justify-center rounded-[24px] py-20 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF4FF] text-[#2271D6]">
            <Sparkles className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-[17px] font-bold text-[#0F1F38]">
            尚无已归档的唤取手账
          </h3>
          <p className="mt-1.5 max-w-[420px] text-[13px] text-[#556985]">
            点击右上角「扫描本地日志」自动解密国服 / WeGame / 国际服抽卡链接，或直接导入 UIGF v4.0 备份文件。
          </p>
          <button
            type="button"
            onClick={handleSyncOrScan}
            disabled={busy}
            className="kh-azure-btn mt-5 rounded-xl px-6 py-2.5 text-[13px] font-semibold"
          >
            立即扫描本地日志
          </button>
        </div>
      )}
    </div>
  );
}
