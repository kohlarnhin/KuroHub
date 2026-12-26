/**
 * KuroHub iOS 小组件设计组件库（预览版 b1 起）
 *
 * 规则：
 * - 画布 #EEF3FA，卡片纯白 26px 圆角、无描边、极淡阴影，不做悬浮位移/缩放
 * - 重点卡用彩色渐变「主卡」（蓝 / 绿 / 紫 / 橙 / 红），其余用浅色底「色卡」
 * - 标签 13px 灰；大数字粗体等宽数字；按钮全部为胶囊
 * - 只有探索大厅保留立绘，其余页面不放立绘
 */
import React from "react";
import { useRoleAvatars } from "../../hooks/useRoleAvatars";

export type Tone = "blue" | "green" | "purple" | "orange" | "red" | "gold" | "gray";

/**
 * 主卡：浅色柔和渐变（用户要求不要纯色卡片，太刺眼）
 * 文字为深色，强调色用于数字/进度
 */
const HERO_BG: Record<Tone, string> = {
  blue: "linear-gradient(155deg,#E2EDFF 0%,#F3F7FF 62%,#FFFFFF 100%)",
  green: "linear-gradient(155deg,#DFF5E6 0%,#F1FAF4 62%,#FFFFFF 100%)",
  purple: "linear-gradient(155deg,#E9E8FF 0%,#F4F3FF 62%,#FFFFFF 100%)",
  orange: "linear-gradient(155deg,#FFEBD3 0%,#FFF6EA 62%,#FFFFFF 100%)",
  red: "linear-gradient(155deg,#FFE3DF 0%,#FFF3F1 62%,#FFFFFF 100%)",
  gold: "linear-gradient(155deg,#FFEFC8 0%,#FFF8E6 62%,#FFFFFF 100%)",
  gray: "linear-gradient(155deg,#ECECF1 0%,#F6F6F9 62%,#FFFFFF 100%)",
};

/** 主卡强调色 */
export const HERO_ACCENT: Record<Tone, string> = {
  blue: "#007AFF",
  green: "#1F9D45",
  purple: "#5856D6",
  orange: "#D97706",
  red: "#D7372B",
  gold: "#B7791F",
  gray: "#636366",
};

/** 色卡：浅底 + 同色系标题/数字 */
export const TINT: Record<Tone, { bg: string; label: string; ink: string }> = {
  blue: { bg: "#E9F2FF", label: "#007AFF", ink: "#0A3D91" },
  green: { bg: "#E8F8EC", label: "#1F9D45", ink: "#0F5A28" },
  purple: { bg: "#F3EBFF", label: "#8E44D9", ink: "#4B1F82" },
  orange: { bg: "#FFF3E3", label: "#D97706", ink: "#7A4300" },
  red: { bg: "#FFF0EE", label: "#D7372B", ink: "#7A1C14" },
  gold: { bg: "#FFF5DC", label: "#B7791F", ink: "#7A4B00" },
  gray: { bg: "#EEF4FC", label: "#8E8E93", ink: "#1C1C1E" },
};

/** 语义色（与系统一致） */
export const IOS = {
  blue: "#007AFF",
  green: "#34C759",
  orange: "#FF9500",
  red: "#FF3B30",
  purple: "#5856D6",
  gray: "#8E8E93",
  gray2: "#AEAEB2",
  fill: "#F6F8FC",
  separator: "#EDF2F9",
  ink: "#000000",
};

function cx(...xs: Array<string | false | null | undefined>) {
  return xs.filter(Boolean).join(" ");
}

/* ------------------------------------------------------------------ */
/* 页面骨架                                                            */
/* ------------------------------------------------------------------ */

export function PageHeader({
  sub,
  title,
  actions,
  className,
}: {
  sub?: React.ReactNode;
  title: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex items-end justify-between gap-4 pb-5 pt-2", className)}>
      <div className="min-w-0">
        {sub && <div className="truncate text-[13px] font-semibold text-[#8E8E93]">{sub}</div>}
        <h1 className="mt-1 text-[32px] font-bold leading-tight tracking-tight text-black">{title}</h1>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 卡片                                                                */
/* ------------------------------------------------------------------ */

type DivProps = React.HTMLAttributes<HTMLDivElement>;

/** 白色小组件卡 */
export function Widget({ className, children, ...rest }: DivProps) {
  return (
    <div
      className={cx("kh-widget rounded-[26px] bg-white p-6", className)}
      {...rest}
    >
      {children}
    </div>
  );
}

/** 主卡（浅色柔和渐变 + 深色文字，强调色见 HERO_ACCENT） */
export function HeroWidget({
  tone = "blue",
  className,
  style,
  children,
  ...rest
}: DivProps & { tone?: Tone }) {
  return (
    <div
      className={cx("kh-widget kh-hero kh-mono rounded-[26px] bg-white p-6 text-[#1C1C1E]", className)}
      style={{ ["--hero-accent" as any]: "#007AFF", ...style }}
      data-tone={tone}
      {...rest}
    >
      {children}
    </div>
  );
}

/** 浅色色卡 */
export function TintWidget({
  tone = "blue",
  className,
  style,
  children,
  ...rest
}: DivProps & { tone?: Tone }) {
  return (
    <div
      className={cx("kh-widget kh-mono rounded-[26px] bg-white p-6", className)}
      style={style}
      data-tone={tone}
      {...rest}
    >
      {children}
    </div>
  );
}

/** 卡内灰底小格 */
export function Tile({ className, children, ...rest }: DivProps) {
  return (
    <div className={cx("rounded-[18px] bg-[#F6F8FC] p-3.5", className)} {...rest}>
      {children}
    </div>
  );
}

/** 卡片标题行：左标签，右附加（链接/说明） */
export function WidgetHeader({
  label,
  right,
  tone,
  onHero,
  className,
}: {
  label: React.ReactNode;
  right?: React.ReactNode;
  tone?: Tone;
  onHero?: boolean;
  className?: string;
}) {
  // 克制配色：标题统一中性灰，色彩只留给状态
  void tone;
  void onHero;
  const color = "#8E8E93";
  return (
    <div className={cx("flex items-center justify-between gap-3", className)}>
      <span className="truncate text-[13px] font-semibold" style={{ color }}>
        {label}
      </span>
      {right && <span className="shrink-0 text-[13px] font-semibold text-[#8E8E93]">{right}</span>}
    </div>
  );
}

/** 大数字 */
export function BigNumber({
  value,
  unit,
  size = 44,
  color,
  className,
}: {
  value: React.ReactNode;
  unit?: React.ReactNode;
  size?: number;
  color?: string;
  className?: string;
}) {
  return (
    <div
      className={cx("kh-num font-extrabold leading-none", className)}
      style={{ fontSize: size, color }}
    >
      {value}
      {unit !== undefined && unit !== null && (
        <span className="ml-1 font-medium opacity-60" style={{ fontSize: Math.max(12, Math.round(size * 0.36)) }}>
          {unit}
        </span>
      )}
    </div>
  );
}

/** 数据小格：标签 + 数字 + 说明 */
export function Stat({
  label,
  value,
  unit,
  hint,
  color,
  size = 24,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  unit?: React.ReactNode;
  hint?: React.ReactNode;
  color?: string;
  size?: number;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="truncate text-[12px] text-[#8E8E93]">{label}</div>
      <BigNumber value={value} unit={unit} size={size} color={color} className="mt-1" />
      {hint && <div className="mt-1 truncate text-[12px] text-[#8E8E93]">{hint}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 控件                                                                */
/* ------------------------------------------------------------------ */

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  disabled?: boolean;
}

/** 分段控件（灰底 + 白色选中块） */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
  className,
}: {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const btnRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const [thumb, setThumb] = React.useState<{ left: number; width: number } | null>(null);
  const [animate, setAnimate] = React.useState(false);

  const measure = React.useCallback(() => {
    const el = btnRefs.current[value];
    if (!el) {
      setThumb(null);
      return;
    }
    setThumb({ left: el.offsetLeft, width: el.offsetWidth });
  }, [value]);

  // 首次定位不做动画，之后切换时滑动
  React.useLayoutEffect(() => {
    measure();
  }, [measure, options.length]);
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);
  React.useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div
      ref={wrapRef}
      role="tablist"
      className={cx(
        "relative inline-flex items-center rounded-full bg-[#E3ECF8] p-1 font-semibold",
        size === "sm" ? "text-[12px]" : "text-[13px]",
        className
      )}
    >
      {thumb && (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-1 top-1 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
          style={{
            left: thumb.left,
            width: thumb.width,
            transition: animate
              ? "left 280ms cubic-bezier(0.32,0.72,0,1), width 280ms cubic-bezier(0.32,0.72,0,1)"
              : "none",
          }}
        />
      )}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              btnRefs.current[o.value] = el;
            }}
            type="button"
            role="tab"
            aria-selected={on}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cx(
              "relative z-[1] whitespace-nowrap rounded-full transition-colors duration-200 disabled:opacity-40",
              size === "sm" ? "px-3 py-1" : "px-4 py-1.5",
              on ? "text-black" : "text-[#6B6B70] hover:text-black"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

type BtnVariant = "primary" | "tinted" | "plain" | "danger" | "white";

/** iOS 卡片式按钮：白底、细描边、黑字，图标带强调色 */
const BTN_BASE = "border border-[#E3E8F0] bg-white text-[#1C1C1E] shadow-[0_1px_2px_rgba(15,31,56,0.04)] hover:bg-[#F7FAFE]";
const BTN: Record<BtnVariant, string> = {
  primary: BTN_BASE,
  tinted: BTN_BASE,
  plain: BTN_BASE,
  danger: "border border-[#F5D5D1] bg-white text-[#D7372B] shadow-[0_1px_2px_rgba(15,31,56,0.04)] hover:bg-[#FFF8F7]",
  white: BTN_BASE,
};
const BTN_ICON: Record<BtnVariant, string> = {
  primary: "text-[#007AFF]",
  tinted: "text-[#007AFF]",
  plain: "text-[#1C1C1E]",
  danger: "text-[#D7372B]",
  white: "text-[var(--hero-accent,#007AFF)]",
};

/** 按钮（无位移动画） */
export function PillButton({
  variant = "primary",
  size = "md",
  icon,
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  size?: "sm" | "md";
  icon?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45",
        size === "sm" ? "rounded-[10px] px-3 py-1.5 text-[12px]" : "rounded-[12px] px-4 py-2 text-[13px]",
        BTN[variant],
        className
      )}
      {...rest}
    >
      {icon && <span className={cx("inline-flex shrink-0", BTN_ICON[variant])}>{icon}</span>}
      {children}
    </button>
  );
}

/** 开关 */
export function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors disabled:opacity-45",
        checked ? "bg-[#34C759]" : "bg-[#E4E4E9]"
      )}
    >
      <span
        className={cx(
          "absolute top-[2px] h-[26px] w-[26px] rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.15)] transition-[left]",
          checked ? "left-[22px]" : "left-[2px]"
        )}
      />
    </button>
  );
}

/** 小徽章 */
export function Badge({
  tone = "blue",
  solid,
  className,
  children,
}: {
  tone?: Tone;
  solid?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  // 克制配色：徽章只保留 蓝/绿/橙/红/灰 五种语义色，紫/金归为灰
  const tn: Tone = tone === "purple" || tone === "gold" ? "gray" : tone;
  const t = TINT[tn];
  const solidColor: Record<Tone, string> = {
    blue: IOS.blue,
    green: IOS.green,
    purple: IOS.purple,
    orange: IOS.orange,
    red: IOS.red,
    gold: "#C9902E",
    gray: IOS.gray,
  };
  return (
    <span
      className={cx("kh-keep inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold", className)}
      style={solid ? { background: solidColor[tn], color: "#fff" } : { background: t.bg, color: t.label }}
    >
      {children}
    </span>
  );
}

/** 进度条 */
export function Progress({
  value,
  color = IOS.blue,
  track = "#E3ECF8",
  height = 6,
  className,
}: {
  value: number; // 0~1
  color?: string;
  track?: string;
  height?: number;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)) * 100;
  return (
    <div className={cx("overflow-hidden rounded-full", className)} style={{ background: track, height }}>
      <div
        className="h-full rounded-full"
        style={{ width: `${pct}%`, background: color === IOS.red || color === "#FF3B30" ? IOS.red : IOS.blue }}
      />
    </div>
  );
}

/** 列表行（卡内） */
export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  onClick,
  className,
}: {
  leading?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const Comp: any = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cx(
        "flex w-full items-center gap-3.5 border-b border-[#EDF2F9] py-3 text-left last:border-0",
        onClick && "transition-colors hover:bg-[#F6F9FE]",
        className
      )}
    >
      {leading}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold text-black">{title}</div>
        {subtitle && <div className="truncate text-[12px] text-[#8E8E93]">{subtitle}</div>}
      </div>
      {trailing && <div className="shrink-0">{trailing}</div>}
    </Comp>
  );
}

/** 空状态 */
export function EmptyState({
  title,
  hint,
  action,
  className,
}: {
  title: React.ReactNode;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col items-center justify-center py-10 text-center", className)}>
      <div className="text-[15px] font-semibold text-[#3A3A3C]">{title}</div>
      {hint && <div className="mt-1 text-[13px] text-[#8E8E93]">{hint}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 头像                                                                */
/* ------------------------------------------------------------------ */

const FALLBACK_BG = ["#E9EEF5"];

function hashName(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * 角色/武器头像：优先按 resourceId，其次按名称；取不到时显示首字圆形
 * ring 传颜色则加一圈描边（例如出金结果色）
 */
export function RoleAvatar({
  id,
  name,
  size = 48,
  ring,
  rounded = "full",
  className,
}: {
  id?: number | string | null;
  name?: string | null;
  size?: number;
  ring?: string;
  rounded?: "full" | "xl";
  className?: string;
}) {
  const { resolve } = useRoleAvatars();
  const url = resolve(id, name);
  const [broken, setBroken] = React.useState(false);
  React.useEffect(() => setBroken(false), [url]);
  const label = (name || "?").trim();
  const radius = rounded === "full" ? "9999px" : `${Math.round(size * 0.28)}px`;
  const style: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: radius,
    boxShadow: ring ? `0 0 0 3px #fff, 0 0 0 5px ${ring}` : undefined,
  };
  if (url && !broken) {
    return (
      <img
        src={url}
        alt={label}
        title={label}
        loading="lazy"
        draggable={false}
        onError={() => setBroken(true)}
        className={cx("shrink-0 bg-[#E9EEF5] object-cover", className)}
        style={style}
      />
    );
  }
  return (
    <span
      title={label}
      className={cx("inline-flex shrink-0 items-center justify-center font-bold text-[#5B6B80]", className)}
      style={{ ...style, background: FALLBACK_BG[hashName(label) % FALLBACK_BG.length], fontSize: Math.round(size * 0.4) }}
    >
      {label.slice(0, 1)}
    </span>
  );
}
