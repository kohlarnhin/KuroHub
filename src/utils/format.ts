export function fmtBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const gb = bytes / 1073741824;
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / 1048576;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  if (kb >= 1) return `${kb.toFixed(0)} KB`;
  return `${bytes} B`;
}

export function fmtSpeed(bps: number): string {
  if (!bps || bps <= 0) return "--";
  const mb = bps / 1048576;
  if (mb >= 1) return `${mb.toFixed(1)} MB/s`;
  return `${(bps / 1024).toFixed(0)} KB/s`;
}

export function fmtCountdown(diffSec: number): string {
  if (diffSec <= 0) return "已结束";
  const totalMin = Math.floor(diffSec / 60);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days} 天 ${hours} 小时`;
  if (hours > 0) return `${hours} 小时 ${mins} 分钟`;
  return `${Math.max(1, mins)} 分钟`;
}

export function shortDateOnly(ts: string): string {
  return ts.length >= 10 ? ts.slice(0, 10) : ts;
}

export function shortRange(start: string, end: string): string {
  const s = start.length >= 16 ? start.slice(5, 16) : start;
  const e = end.length >= 16 ? end.slice(5, 16) : end;
  return `${s} ~ ${e}`;
}

export function shortMonthDayTime(ts: string): string {
  if (!ts) return "--";
  return ts.length >= 16 ? ts.slice(5, 16) : ts;
}

export function fmtLoginTime(ts: string): string {
  if (!ts) return "暂无记录";
  const nowYear = String(new Date().getFullYear());
  if (ts.startsWith(nowYear + "-") && ts.length >= 16) {
    return ts.slice(5, 16);
  }
  return ts.length >= 16 ? ts.slice(0, 16) : ts;
}

export function fmtGamepadTime(secs: number): string {
  if (!secs || secs < 60) return "";
  const hours = secs / 3600;
  if (hours >= 1) return `${hours.toFixed(1)} 小时`;
  return `${Math.round(secs / 60)} 分钟`;
}
