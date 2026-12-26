import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export interface RoleAvatarIndex {
  by_id: Record<string, string>;
  by_name: Record<string, string>;
  fetched_at: number;
}

let cache: RoleAvatarIndex | null = null;
let inflight: Promise<RoleAvatarIndex | null> | null = null;
const listeners = new Set<(i: RoleAvatarIndex | null) => void>();

function load(): Promise<RoleAvatarIndex | null> {
  if (cache) return Promise.resolve(cache);
  if (!inflight) {
    inflight = invoke<RoleAvatarIndex>("get_role_avatars", { force: false })
      .then((idx) => {
        cache = idx;
        listeners.forEach((l) => l(idx));
        return idx;
      })
      .catch(() => {
        inflight = null; // 允许下次重试
        return null;
      });
  }
  return inflight;
}

/** 名称归一：去掉空白与常见分隔差异（秧秧·玄翎 / 秧秧玄翎） */
function normName(n: string) {
  return n.replace(/\s+/g, "").replace(/[·・•]/g, "·");
}

export function useRoleAvatars() {
  const [idx, setIdx] = useState<RoleAvatarIndex | null>(cache);
  useEffect(() => {
    if (cache) {
      setIdx(cache);
      return;
    }
    listeners.add(setIdx);
    load();
    return () => {
      listeners.delete(setIdx);
    };
  }, []);

  const resolve = (id?: number | string | null, name?: string | null): string | null => {
    if (!idx) return null;
    if (id !== undefined && id !== null && String(id) !== "" && String(id) !== "0") {
      const u = idx.by_id[String(id)];
      if (u) return u;
    }
    if (name) {
      const n = normName(name);
      if (idx.by_name[n]) return idx.by_name[n];
      if (idx.by_name[name]) return idx.by_name[name];
      const noDot = n.replace(/·/g, "");
      const hit = Object.keys(idx.by_name).find((k) => k.replace(/·/g, "") === noDot);
      if (hit) return idx.by_name[hit];
    }
    return null;
  };

  return { ready: !!idx, resolve };
}
