"use client";

import { useEffect, useRef, useState } from "react";

const EVERY_MS = 3000;
const MAX_TRIES = 600; // 30 分钟

/** 每 3 秒查一次付款结果：到账后跳回商家（有 return_url）或刷新成「付款成功」。 */
export function EpayPoller({ token }: { token: string }) {
  const [paid, setPaid] = useState(false);
  const tries = useRef(0);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop || tries.current >= MAX_TRIES) return;
      tries.current += 1;
      try {
        const res = await fetch(`/epay/pay/${encodeURIComponent(token)}/status`, { cache: "no-store" });
        const s = (await res.json()) as { status: string; next?: string | null };
        if (s.status === "paid") {
          setPaid(true);
          window.location.replace(s.next || window.location.href);
          return;
        }
        if (s.status === "closed" || s.status === "missing") {
          window.location.reload();
          return;
        }
      } catch {
        // 网络抖动：下次再查
      }
      timer = setTimeout(tick, EVERY_MS);
    };
    timer = setTimeout(tick, EVERY_MS);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [token]);

  return (
    <p className="mini-wait" aria-live="polite">
      {paid ? "付款成功，正在跳转…" : <><span className="spinner" aria-hidden="true" /> 等待付款…</>}
    </p>
  );
}
