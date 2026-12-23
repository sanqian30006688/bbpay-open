"use client";

import { useEffect } from "react";

/**
 * 官网的全部「动起来」的效果都在这里统一处理，页面本身仍是服务端组件：
 * - [data-reveal]：进入视口时加上 .in，CSS 负责渐入（支持 --d 设置错峰延迟）
 * - [data-count]：进入视口时数字从 0 滚到目标值
 * - [data-spot]：鼠标跟随的光斑（CSS 变量 --mx / --my）
 * - [data-progress]：随滚动从 0 到 1 的进度（CSS 变量 --p）
 * - smooth：用 Lenis 做惯性平滑滚动（只在桌面鼠标滚轮生效，触屏保持原生）
 * 系统开了「减少动态效果」时，全部跳过，内容直接显示。
 */
export function Motion({ smooth = false }: { smooth?: boolean }) {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reveal = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (reduce || !("IntersectionObserver" in window)) {
      reveal.forEach((el) => el.classList.add("in"));
      return;
    }

    const counted = new WeakSet<Element>();
    const countUp = (el: HTMLElement) => {
      if (counted.has(el)) return;
      counted.add(el);
      const target = Number(el.dataset.count);
      const decimals = (el.dataset.count!.split(".")[1] || "").length;
      const dur = 1600;
      const t0 = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / dur);
        const eased = 1 - Math.pow(2, -10 * k); // easeOutExpo
        el.textContent = (target * (k === 1 ? 1 : eased)).toFixed(decimals);
        if (k < 1) requestAnimationFrame(tick);
      };
      el.textContent = (0).toFixed(decimals);
      requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          el.classList.add("in");
          el.querySelectorAll<HTMLElement>("[data-count]").forEach(countUp);
          if (el.dataset.count) countUp(el);
          io.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    reveal.forEach((el) => io.observe(el));

    // 鼠标光斑
    const onMove = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>("[data-spot]");
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", onMove, { passive: true });

    // 滚动进度
    const prog = Array.from(document.querySelectorAll<HTMLElement>("[data-progress]"));
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const vh = window.innerHeight;
        for (const el of prog) {
          const r = el.getBoundingClientRect();
          const p = Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (r.height + vh * 0.25)));
          el.style.setProperty("--p", p.toFixed(3));
        }
      });
    };
    if (prog.length) {
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }

    // 惯性平滑滚动
    let lenis: { destroy(): void } | null = null;
    let cancelled = false;
    if (smooth && window.matchMedia("(pointer: fine)").matches) {
      import("lenis").then(({ default: Lenis }) => {
        if (cancelled) return;
        lenis = new Lenis({ autoRaf: true, anchors: { offset: -72 }, lerp: 0.11, wheelMultiplier: 1 });
      });
    }

    return () => {
      cancelled = true;
      io.disconnect();
      document.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
      lenis?.destroy();
    };
  }, [smooth]);
  return null;
}
