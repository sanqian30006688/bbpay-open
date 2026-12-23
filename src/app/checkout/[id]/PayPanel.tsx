"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 收银台右侧：选择付款方式、二维码、付款按钮。
 * 目前是演示：二维码是示意图，点付款 1.4 秒后显示成功。
 * 接入支付宝后：按钮跳转支付宝收银台（vibe pay）或即刻收托管页，成功状态由异步通知驱动。
 */
export function PayPanel(props: { amount: string; orderNo: string; merchantName: string; title: string }) {
  const [state, setState] = useState<"idle" | "paying" | "done">("idle");
  const [left, setLeft] = useState(899);
  const qr = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const t = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (qr.current) drawFakeQr(qr.current);
  }, [state]);

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const perInstalment = (Number(props.amount) / 3).toFixed(2);

  if (state === "done") {
    return (
      <div className="co-inner">
        <div className="success on" aria-live="polite">
          <div className="big-tick">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--ok)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </div>
          <h2>付款成功</h2>
          <p>{props.title} 已开通，正在返回 {props.merchantName}…</p>
          <div className="receipt">
            <div><span>金额</span><span>¥{props.amount}</span></div>
            <div><span>付款方式</span><span>支付宝</span></div>
            <div><span>支付宝交易号</span><span>2026010122001400…</span></div>
            <div><span>BBpay 订单</span><span>{props.orderNo}</span></div>
          </div>
          <button className="btn btn-line" type="button" style={{ marginTop: 20 }} onClick={() => setState("idle")}>
            重新演示
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="co-inner">
      <h2>选择付款方式</h2>
      <div className="pm">
        <label htmlFor="pm-ali">
          <input type="radio" name="pm" id="pm-ali" defaultChecked />
          <span className="ali">支</span>
          <span className="meta"><b>支付宝</b><span>扫码或跳转支付宝 App 付款</span></span>
        </label>
        <label htmlFor="pm-huabei">
          <input type="radio" name="pm" id="pm-huabei" />
          <span className="ali" style={{ background: "#3B82F6" }}>花</span>
          <span className="meta"><b>花呗分期</b><span>3 期 · 每期约 ¥{perInstalment}</span></span>
        </label>
      </div>
      <div className="qr-box">
        <canvas ref={qr} width={132} height={132} aria-label="付款二维码示意" />
        <div>
          <strong>打开支付宝扫一扫</strong>
          <p>手机上浏览时，点下方按钮直接跳转支付宝 App。</p>
          <div className="timer">二维码 {mm}:{ss} 后失效</div>
        </div>
      </div>
      <button
        className="paybtn"
        type="button"
        disabled={state === "paying"}
        onClick={() => {
          setState("paying");
          setTimeout(() => setState("done"), 1400);
        }}
      >
        {state === "paying" ? (<><span className="spinner" />正在打开支付宝…</>) : `用支付宝付款 ¥${props.amount}`}
      </button>
      <div className="secure">
        <span>✓ 资金由支付宝结算</span>
        <span>✓ 支持原路退款</span>
        <span>✓ 交易加密传输</span>
      </div>
    </div>
  );
}

/** 画一个示意二维码（不是真实二维码）。 */
function drawFakeQr(c: HTMLCanvasElement) {
  const x = c.getContext("2d");
  if (!x) return;
  const N = 25, s = c.width / N;
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#0C1222";
  const finder = (cx: number, cy: number) => {
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
      const e = i === 0 || i === 6 || j === 0 || j === 6, m = i >= 2 && i <= 4 && j >= 2 && j <= 4;
      if (e || m) x.fillRect((cx + i) * s, (cy + j) * s, s, s);
    }
  };
  const inF = (i: number, j: number) => (i < 8 && j < 8) || (i > N - 9 && j < 8) || (i < 8 && j > N - 9);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { if (!inF(i, j) && r() > 0.52) x.fillRect(i * s, j * s, s, s); }
  finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
  x.fillStyle = "#fff"; x.fillRect(c.width / 2 - 14, c.height / 2 - 14, 28, 28);
  x.fillStyle = "#1677FF"; x.beginPath(); x.roundRect(c.width / 2 - 11, c.height / 2 - 11, 22, 22, 5); x.fill();
  x.fillStyle = "#fff"; x.font = "bold 13px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText("支", c.width / 2, c.height / 2 + 1);
}
