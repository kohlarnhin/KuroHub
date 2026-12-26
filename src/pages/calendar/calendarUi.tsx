/**
 * 周期与活动页共用的小工具（iOS 小组件风格）
 */
import React from "react";
import { useRoleAvatars } from "../../hooks/useRoleAvatars";
import { RoleAvatar } from "../../components/ui/ios";
import { shortDateOnly } from "../../utils/format";

export type RemainState = "upcoming" | "ended" | "forever" | "active";

/** 剩余时间拆成「数字 + 单位」，用于大号数字显示 */
export function remainParts(
  endUnix: number,
  startUnix: number,
  nowUnix: number
): { value: string; unit: string; state: RemainState } {
  if (endUnix === 0) return { value: "常驻", unit: "", state: "forever" };
  if (startUnix > nowUnix) {
    const d = Math.max(1, Math.ceil((startUnix - nowUnix) / 86400));
    return { value: String(d), unit: "天后", state: "upcoming" };
  }
  if (endUnix <= nowUnix) return { value: "已结束", unit: "", state: "ended" };
  const diff = endUnix - nowUnix;
  const days = Math.floor(diff / 86400);
  if (days >= 1) return { value: String(days), unit: "天", state: "active" };
  return { value: String(Math.max(1, Math.floor(diff / 3600))), unit: "时", state: "active" };
}

/** 剩余比例 0~1（进度条表示还剩多少） */
export function remainRatio(startUnix: number, endUnix: number, nowUnix: number): number {
  if (endUnix === 0) return 1;
  if (endUnix <= nowUnix) return 0;
  const start = startUnix || endUnix - 21 * 86400;
  if (start > nowUnix) return 1;
  const total = Math.max(86400, endUnix - start);
  return Math.max(0.04, Math.min(1, (endUnix - nowUnix) / total));
}

/** unix → MM-DD（本地时区） */
export function unixMonthDay(unix: number): string {
  if (!unix) return "";
  const d = new Date(unix * 1000);
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** MM-DD ~ MM-DD；时间字符串缺失时退回 unix */
export function shortSpan(start: string, end: string, startUnix = 0, endUnix = 0): string {
  const s = shortDateOnly(start || "").replace(/^\d{4}-/, "") || unixMonthDay(startUnix);
  const e = shortDateOnly(end || "").replace(/^\d{4}-/, "") || unixMonthDay(endUnix);
  if (s && e) return `${s} ~ ${e}`;
  return s || e || "长期开放";
}

const PUNCT = /[\s「」『』【】（）()《》:：,，.。!！?？\-—~·]/;

/**
 * 在一段文字里找出头像索引里存在的角色/武器名（优先最长匹配，至少 2 个字）
 * preferred：优先匹配的名字（例如当期卡池五星）
 */
export function useRoleNameFinder() {
  const { ready, resolve } = useRoleAvatars();
  return React.useCallback(
    (text: string, preferred: string[] = []): string | null => {
      const t = (text || "").trim();
      if (!t || !ready) return null;
      const pref = [...preferred].filter((n) => n && n.length >= 2).sort((a, b) => b.length - a.length);
      for (const n of pref) {
        if (t.includes(n) && resolve(null, n)) return n;
      }
      const chars = Array.from(t);
      const maxLen = Math.min(8, chars.length);
      for (let len = maxLen; len >= 2; len--) {
        for (let i = 0; i + len <= chars.length; i++) {
          const sub = chars.slice(i, i + len).join("");
          // 允许「秧秧·玄翎」这类中间带点的名字
          const core = sub.replace(/^(\S+)·(\S+)$/, "$1$2");
          if (PUNCT.test(core)) continue;
          if (resolve(null, sub)) return sub;
        }
      }
      return null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready]
  );
}

/** 活动自带图标（圆角方形），加载失败时退回彩色首字方块 */
export function SquareIcon({ url, name, size = 44 }: { url?: string; name: string; size?: number }) {
  const [broken, setBroken] = React.useState(false);
  React.useEffect(() => setBroken(false), [url]);
  if (url && !broken) {
    return (
      <img
        src={url}
        alt={name}
        title={name}
        loading="lazy"
        draggable={false}
        onError={() => setBroken(true)}
        className="shrink-0 bg-[#E9EEF5] object-cover"
        style={{ width: size, height: size, borderRadius: Math.round(size * 0.28) }}
      />
    );
  }
  return <LetterSquare name={name} size={size} />;
}

const LETTER_BG = ["#FF9500", "#5856D6", "#34C759", "#FF2D55", "#007AFF", "#AF52DE", "#5AC8FA"];

/** 彩色首字方块（不走头像索引，避免活动名误匹配） */
export function LetterSquare({ name, size = 44 }: { name: string; size?: number }) {
  const label = (name || "?").replace(/^[「『【《\s]+/, "") || "?";
  let h = 0;
  for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) >>> 0;
  return (
    <span
      title={name}
      className="inline-flex shrink-0 items-center justify-center font-bold text-white"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        background: LETTER_BG[h % LETTER_BG.length],
        fontSize: Math.round(size * 0.42),
      }}
    >
      {Array.from(label)[0]}
    </span>
  );
}

/** 小头像叠放 */
export function AvatarStack({
  names,
  size = 26,
  max = 3,
  border = "#F5F6F9",
}: {
  names: string[];
  size?: number;
  max?: number;
  border?: string;
}) {
  if (names.length === 0) return null;
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  const overlap = -Math.round(size * 0.3);
  return (
    <div className="flex shrink-0 items-center" title={names.join(" / ")}>
      {shown.map((n, i) => (
        <span
          key={`${n}-${i}`}
          className="inline-flex rounded-full"
          style={{ marginLeft: i === 0 ? 0 : overlap, boxShadow: `0 0 0 2px ${border}` }}
        >
          <RoleAvatar name={n} size={size} />
        </span>
      ))}
      {rest > 0 && (
        <span
          className="kh-num inline-flex items-center justify-center rounded-full bg-[#E4E6EB] text-[10px] font-bold text-[#6B6B70]"
          style={{ width: size, height: size, marginLeft: overlap, boxShadow: `0 0 0 2px ${border}` }}
        >
          +{rest}
        </span>
      )}
    </div>
  );
}

/** 卡片标题：17px 粗体 + 灰色计数 */
export function CardTitle({ title, count }: { title: React.ReactNode; count?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-baseline gap-2">
      <h2 className="truncate text-[17px] font-bold text-black">{title}</h2>
      {count !== undefined && (
        <span className="kh-num shrink-0 text-[13px] font-semibold text-[#8E8E93]">{count}</span>
      )}
    </div>
  );
}

/** iOS 弹窗外壳：半透明黑遮罩 + 白色 28px 圆角卡 */
export function IosSheet({
  onClose,
  className,
  style,
  z = 50,
  children,
}: {
  onClose: () => void;
  className?: string;
  style?: React.CSSProperties;
  z?: number;
  children: React.ReactNode;
}) {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 flex items-center justify-center bg-black/40 p-6"
      style={{ zIndex: z }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_20px_60px_rgba(0,0,0,0.18)] ${className || ""}`}
        style={style}
      >
        {children}
      </div>
    </div>
  );
}

/** 圆形关闭按钮 */
export function CloseButton({ onClick, onDark }: { onClick: () => void; onDark?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="关闭"
      className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full transition-colors ${
        onDark ? "bg-white/90 text-black hover:bg-white" : "bg-[#F2F2F7] text-[#6B6B70] hover:bg-[#E8E8ED]"
      }`}
    >
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}
