"use client";

import { useEffect, useRef, useState } from "react";
import { highlight } from "@/lib/highlight";
import { PUBLIC_SITE_URL } from "@/lib/public-url";

/**
 * 首屏的「实时收款演示」：一轮约 9 秒，循环播放。
 * 0 写代码 → 1 下单返回 → 2 买家扫码 → 3 支付成功 → 4 Webhook 送达 → 5 收入入账
 * 全部是演示数据，只用 CSS 做过渡；鼠标在首屏移动时整块轻微 3D 倾斜。
 */
const CODE = `const res = await fetch("${PUBLIC_SITE_URL}/api/vibe/orders", {
  method: "POST",
  headers: { Authorization: \`Bearer \${KEY}\` },
  body: JSON.stringify({
    out_trade_no: "LF-0042",
    amount: "29.90",
    subject: "AI 简历润色 · 10 次卡",
    channel: "qr",
  }),
})
const { pay_url } = await res.json()`;
const LINES = highlight(CODE).split("\n");

// 固定的伪二维码图案（确定性生成，服务端和浏览器渲染一致）
const QR = (() => {
  const n = 21;
  const cells: [number, number][] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const finder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) if (!finder(x, y) && rnd() > 0.52) cells.push([x, y]);
  return cells;
})();

const STEPS = [2300, 1000, 1700, 1300, 1300, 2600]; // 每个阶段停留时间（毫秒）

export function HeroDemo() {
  const [phase, setPhase] = useState(0);
  const [loop, setLoop] = useState(0);
  const tilt = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase(5);
      return;
    }
    const t = setTimeout(() => {
      if (phase === STEPS.length - 1) {
        setPhase(0);
        setLoop((l) => l + 1);
      } else setPhase(phase + 1);
    }, STEPS[phase]);
    return () => clearTimeout(t);
  }, [phase]);

  // 3D 倾斜：跟随鼠标，用插值让它有「弹簧」般的顺滑感
  useEffect(() => {
    const el = tilt.current;
    if (!el || !window.matchMedia("(pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let tx = 0, ty = 0, x = 0, y = 0, raf = 0;
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth - 0.5) * 2;
      ty = (e.clientY / window.innerHeight - 0.5) * 2;
      if (!raf) raf = requestAnimationFrame(step);
    };
    const step = () => {
      x += (tx - x) * 0.08;
      y += (ty - y) * 0.08;
      el.style.setProperty("--ry", `${(x * 7).toFixed(2)}deg`);
      el.style.setProperty("--rx", `${(-y * 5).toFixed(2)}deg`);
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.002 ? requestAnimationFrame(step) : 0;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="hd" data-phase={phase} aria-label="收款流程演示" role="img">
      <div className="hd-tilt" ref={tilt}>
        <div className="hd-code" key={`c${loop}`}>
          <div className="hd-bar">
            <i /><i /><i />
            <span className="hd-file">server/checkout.ts</span>
            <span className="hd-status">
              <b className="hd-req">POST /api/vibe/orders</b>
              <b className="hd-res">201 Created · 182ms</b>
            </span>
          </div>
          <pre>
            {LINES.map((l, i) => (
              <span key={i} className="hd-line" style={{ ["--i" as string]: i }} dangerouslySetInnerHTML={{ __html: l || " " }} />
            ))}
            <span className="hd-caret" />
          </pre>
        </div>

        <div className="hd-pay">
          <div className="hd-merchant">
            <span className="hd-av">LF</span>
            <div>LingoFix<small>由 BBpay 提供收款</small></div>
          </div>
          <div className="hd-amt">
            <small>应付金额</small>
            <span className="num">¥29.90</span>
          </div>
          <div className="hd-qr">
            <svg viewBox="0 0 21 21" aria-hidden="true">
              {[[0, 0], [14, 0], [0, 14]].map(([x, y]) => (
                <g key={`${x}${y}`}>
                  <rect x={x + 0.5} y={y + 0.5} width="6" height="6" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1" />
                  <rect x={x + 2} y={y + 2} width="3" height="3" rx=".6" fill="currentColor" />
                </g>
              ))}
              {QR.map(([x, y]) => <rect key={`${x}-${y}`} x={x + 0.1} y={y + 0.1} width=".8" height=".8" rx=".2" fill="currentColor" />)}
            </svg>
            <span className="hd-scan" />
            <div className="hd-ok">
              <svg viewBox="0 0 52 52" aria-hidden="true">
                <circle cx="26" cy="26" r="24" />
                <path d="M15 27 l7 7 l15 -16" />
              </svg>
              <b>支付成功</b>
            </div>
          </div>
          <div className="hd-pay-foot"><span className="hd-ali">支</span>支付宝扫码付款</div>
        </div>

        <div className="hd-hook">
          <span className="hd-dot" />
          <div>
            <b>payment.succeeded</b>
            <small>→ your.site/webhook · 200 OK</small>
          </div>
        </div>

        <div className="hd-income">
          <small>今日收款</small>
          <div className="hd-sum num">
            <span className="a">¥1,256.50</span>
            <span className="b">¥1,286.40</span>
          </div>
          <svg viewBox="0 0 160 40" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="hdg" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#4C7DFF" stopOpacity=".45" />
                <stop offset="1" stopColor="#4C7DFF" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path className="area" d="M0 34 L20 30 L40 32 L60 22 L80 25 L100 16 L120 19 L140 9 L160 4 L160 40 L0 40Z" fill="url(#hdg)" />
            <path className="line" d="M0 34 L20 30 L40 32 L60 22 L80 25 L100 16 L120 19 L140 9 L160 4" />
          </svg>
          <span className="hd-plus num">+¥29.90</span>
        </div>
      </div>
      <p className="hd-cap">演示数据 · 真实接口与沙箱一致</p>
    </div>
  );
}
