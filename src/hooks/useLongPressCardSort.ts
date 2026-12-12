import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface UseLongPressCardSortOptions<T> {
  items: T[];
  getKey: (item: T) => string;
  enabled: boolean;
  holdMs?: number;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  onCommitOrder: (orderedKeys: string[]) => void | Promise<void>;
}

interface FloatingBox {
  width: number;
  height: number;
  x: number;
  y: number;
}

const INTERACTIVE_SELECTOR =
  "button, input, textarea, select, a, label, [data-no-card-drag]";

/**
 * 桌面级「长按卡片拖动排序」Hook（支持多列网格实时预览 + 60fps 浮层跟随 + 零误触点击）
 */
export function useLongPressCardSort<T>({
  items,
  getKey,
  enabled,
  holdMs = 220,
  scrollContainerRef,
  onCommitOrder,
}: UseLongPressCardSortOptions<T>) {
  const [holdingKey, setHoldingKey] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [orderedKeys, setOrderedKeys] = useState<string[] | null>(null);
  const [floatingBox, setFloatingBox] = useState<FloatingBox | null>(null);

  const floatingRef = useRef<HTMLDivElement | null>(null);
  const itemNodesRef = useRef<Map<string, HTMLElement>>(new Map());

  const holdTimerRef = useRef<number | null>(null);
  const draggingKeyRef = useRef<string | null>(null);
  const holdingKeyRef = useRef<string | null>(null);
  const initialKeysRef = useRef<string[]>([]);
  const workingKeysRef = useRef<string[]>([]);
  const startPointRef = useRef({ x: 0, y: 0 });
  const grabOffsetRef = useRef({ x: 0, y: 0 });
  const pointerPosRef = useRef({ x: 0, y: 0 });
  const lastSwapRef = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const onCommitRef = useRef(onCommitOrder);
  onCommitRef.current = onCommitOrder;

  const itemKeysSignature = useMemo(
    () => items.map(getKey).join("|"),
    [items, getKey]
  );

  // 当后端刷新返回最新顺序或筛选集变化时，清理乐观排序状态
  useEffect(() => {
    if (draggingKeyRef.current) return;
    if (!orderedKeys) return;
    const incoming = items.map(getKey);
    const sameOrder =
      incoming.length === orderedKeys.length &&
      incoming.every((k, i) => k === orderedKeys[i]);
    const sameSet =
      incoming.length === orderedKeys.length &&
      incoming.every((k) => orderedKeys.includes(k));
    if (sameOrder || !sameSet) {
      setOrderedKeys(null);
    }
  }, [itemKeysSignature, items, getKey, orderedKeys]);

  const sortedItems = useMemo(() => {
    if (!orderedKeys) return items;
    const byKey = new Map(items.map((item) => [getKey(item), item]));
    const out: T[] = [];
    const seen = new Set<string>();
    for (const k of orderedKeys) {
      const found = byKey.get(k);
      if (found) {
        out.push(found);
        seen.add(k);
      }
    }
    for (const item of items) {
      const k = getKey(item);
      if (!seen.has(k)) out.push(item);
    }
    return out;
  }, [items, getKey, orderedKeys]);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const cleanupDragVisuals = useCallback(() => {
    clearHoldTimer();
    holdingKeyRef.current = null;
    draggingKeyRef.current = null;
    setHoldingKey(null);
    setDraggingKey(null);
    setFloatingBox(null);
    document.body.style.cursor = "";
  }, [clearHoldTimer]);

  const finishDrag = useCallback(
    (cancelled: boolean) => {
      const wasDragging = draggingKeyRef.current !== null;
      const finalKeys = [...workingKeysRef.current];
      const initKeys = [...initialKeysRef.current];
      cleanupDragVisuals();

      if (!wasDragging) return;
      if (cancelled) {
        setOrderedKeys(null);
        return;
      }

      const changed =
        finalKeys.length === initKeys.length &&
        finalKeys.some((k, i) => k !== initKeys[i]);

      if (changed) {
        setOrderedKeys(finalKeys);
        void onCommitRef.current(finalKeys);
      } else {
        setOrderedKeys(null);
      }
    },
    [cleanupDragVisuals]
  );

  // 全局 pointermove / pointerup / Escape 监听
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      pointerPosRef.current = { x: e.clientX, y: e.clientY };

      // 还在长按蓄力阶段：位移超过 8px 则视为普通滑动/点击，取消长按
      if (holdingKeyRef.current && !draggingKeyRef.current) {
        const dx = e.clientX - startPointRef.current.x;
        const dy = e.clientY - startPointRef.current.y;
        if (Math.hypot(dx, dy) > 8) {
          clearHoldTimer();
          holdingKeyRef.current = null;
          setHoldingKey(null);
        }
        return;
      }

      const activeKey = draggingKeyRef.current;
      if (!activeKey) return;

      // 1. 直接 GPU transform 更新浮层卡片位置（0 React 重渲染延迟）
      if (floatingRef.current) {
        const fx = e.clientX - grabOffsetRef.current.x;
        const fy = e.clientY - grabOffsetRef.current.y;
        floatingRef.current.style.transform = `translate3d(${fx}px, ${fy}px, 0) scale(1.025)`;
      }

      // 2. 靠近滚动区上下边缘时柔和自动滚动
      const scroller = scrollContainerRef?.current;
      if (scroller) {
        const sRect = scroller.getBoundingClientRect();
        const edge = 52;
        if (e.clientY < sRect.top + edge) {
          scroller.scrollTop -= 12;
        } else if (e.clientY > sRect.bottom - edge) {
          scroller.scrollTop += 12;
        }
      }

      // 3. 命中检测：检查光标进入了哪张卡片区域，实时重排网格
      const now = performance.now();
      const currentKeys = workingKeysRef.current;
      const fromIdx = currentKeys.indexOf(activeKey);
      if (fromIdx < 0) return;

      for (const candidateKey of currentKeys) {
        if (candidateKey === activeKey) continue;
        const el = itemNodesRef.current.get(candidateKey);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const padX = Math.min(14, rect.width * 0.1);
        const padY = Math.min(14, rect.height * 0.12);
        if (
          e.clientX >= rect.left + padX &&
          e.clientX <= rect.right - padX &&
          e.clientY >= rect.top + padY &&
          e.clientY <= rect.bottom - padY
        ) {
          if (
            lastSwapRef.current.key === candidateKey &&
            now - lastSwapRef.current.at < 140
          ) {
            break;
          }
          const toIdx = currentKeys.indexOf(candidateKey);
          if (toIdx >= 0 && toIdx !== fromIdx) {
            const next = [...currentKeys];
            const [moved] = next.splice(fromIdx, 1);
            next.splice(toIdx, 0, moved);
            workingKeysRef.current = next;
            lastSwapRef.current = { key: candidateKey, at: now };
            setOrderedKeys(next);
          }
          break;
        }
      }
    };

    const handlePointerUp = () => {
      if (draggingKeyRef.current) {
        finishDrag(false);
      } else if (holdingKeyRef.current) {
        cleanupDragVisuals();
      }
    };

    const handlePointerCancel = () => {
      if (draggingKeyRef.current || holdingKeyRef.current) {
        finishDrag(true);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (draggingKeyRef.current || holdingKeyRef.current)) {
        finishDrag(true);
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [clearHoldTimer, cleanupDragVisuals, finishDrag, scrollContainerRef]);

  useEffect(() => {
    return () => {
      clearHoldTimer();
      document.body.style.cursor = "";
    };
  }, [clearHoldTimer]);

  const registerItemRef = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (el) {
        itemNodesRef.current.set(key, el);
      } else {
        itemNodesRef.current.delete(key);
      }
    },
    []
  );

  const getCardPointerDown = useCallback(
    (key: string, locked = false) =>
      (e: React.PointerEvent<HTMLElement>) => {
        if (!enabled || locked || e.button !== 0) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest(INTERACTIVE_SELECTOR)) return;

        const node = itemNodesRef.current.get(key) ?? e.currentTarget;
        const rect = node.getBoundingClientRect();

        startPointRef.current = { x: e.clientX, y: e.clientY };
        pointerPosRef.current = { x: e.clientX, y: e.clientY };
        grabOffsetRef.current = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        };

        holdingKeyRef.current = key;
        setHoldingKey(key);
        clearHoldTimer();

        const snapshotKeys = sortedItems.map(getKey);

        holdTimerRef.current = window.setTimeout(() => {
          if (holdingKeyRef.current !== key) return;
          initialKeysRef.current = snapshotKeys;
          workingKeysRef.current = [...snapshotKeys];
          draggingKeyRef.current = key;
          setDraggingKey(key);
          setOrderedKeys([...snapshotKeys]);
          setFloatingBox({
            width: rect.width,
            height: rect.height,
            x: pointerPosRef.current.x - grabOffsetRef.current.x,
            y: pointerPosRef.current.y - grabOffsetRef.current.y,
          });
          document.body.style.cursor = "grabbing";
        }, holdMs);
      },
    [enabled, sortedItems, getKey, clearHoldTimer, holdMs]
  );

  const draggingItem = useMemo(() => {
    if (!draggingKey) return null;
    return sortedItems.find((item) => getKey(item) === draggingKey) ?? null;
  }, [draggingKey, sortedItems, getKey]);

  return {
    sortedItems,
    holdingKey,
    draggingKey,
    draggingItem,
    floatingBox,
    floatingRef,
    registerItemRef,
    getCardPointerDown,
  };
}
