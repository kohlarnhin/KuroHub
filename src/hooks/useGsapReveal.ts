import { useEffect, useLayoutEffect, type RefObject } from "react";
import gsap from "gsap";

/**
 * 交错浮现入场动效（React 18 StrictMode 安全，卸载自动 revert）
 */
export function useGsapStagger(
  containerRef: RefObject<HTMLElement | null>,
  deps: readonly unknown[] = []
) {
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      const targets = el.querySelectorAll(".gsap-reveal");
      if (targets.length === 0) return;
      gsap.fromTo(
        targets,
        { y: 18, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.58,
          stagger: 0.065,
          ease: "power3.out",
          clearProps: "transform",
        }
      );
    }, el);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * 守岸人立绘轻盈悬浮呼吸动效
 */
export function useGsapFloat(
  targetRef: RefObject<HTMLElement | null>,
  deps: readonly unknown[] = []
) {
  useLayoutEffect(() => {
    const el = targetRef.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, x: 24, scale: 0.97 },
        {
          opacity: 1,
          x: 0,
          scale: 1,
          duration: 0.85,
          ease: "power3.out",
        }
      );
      gsap.to(el, {
        y: -8,
        duration: 3.6,
        ease: "sine.inOut",
        repeat: -1,
        yoyo: true,
        delay: 0.4,
      });
    }, el);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * 顶栏发光星光下划线平滑追踪滑块
 */
export function useGsapNavUnderline(
  navRef: RefObject<HTMLElement | null>,
  indicatorRef: RefObject<HTMLElement | null>,
  activeSelector: string,
  deps: readonly unknown[] = []
) {
  useEffect(() => {
    const move = (instant: boolean) => {
      const nav = navRef.current;
      const bar = indicatorRef.current;
      if (!nav || !bar) return;
      const activeBtn = nav.querySelector<HTMLElement>(activeSelector);
      if (!activeBtn) {
        gsap.set(bar, { opacity: 0 });
        return;
      }
      const x = activeBtn.offsetLeft + 14;
      const w = Math.max(20, activeBtn.offsetWidth - 28);
      if (instant) {
        gsap.set(bar, { x, width: w, opacity: 1 });
      } else {
        gsap.to(bar, {
          x,
          width: w,
          opacity: 1,
          duration: 0.42,
          ease: "power3.out",
        });
      }
    };

    const raf = requestAnimationFrame(() => move(false));
    const onResize = () => move(true);
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * SVG 保底星环描边推进动效
 */
export function useGsapRing(
  circleRef: RefObject<SVGCircleElement | null>,
  circumference: number,
  ratio: number,
  deps: readonly unknown[] = []
) {
  useLayoutEffect(() => {
    const circle = circleRef.current;
    if (!circle) return;
    const clamped = Math.max(0.03, Math.min(1, ratio));
    const targetOffset = circumference * (1 - clamped);
    const tween = gsap.fromTo(
      circle,
      { strokeDashoffset: circumference },
      {
        strokeDashoffset: targetOffset,
        duration: 0.92,
        delay: 0.14,
        ease: "power3.out",
      }
    );
    return () => {
      tween.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circumference, ratio, ...deps]);
}
