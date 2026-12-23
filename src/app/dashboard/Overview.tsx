"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { niceStep, type Summary } from "@/lib/orders/stats";

export type Range = 7 | 30;

const yuan = (v: number) => v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function greeting(): string {
  const h = Number(new Intl.DateTimeFormat("en", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Shanghai" }).format(new Date()));
  return h < 6 ? "夜深了" : h < 12 ? "早上好" : h < 18 ? "下午好" : "晚上好";
}

/**
 * 后台首页：标题栏 + （可选）开通进度 + 收款统计。数据来自商户自己的订单。
 * guiding = 还在走开通流程：标题栏只说「跟着下面做」；showStats = 有没有必要给他看统计（一笔钱都没收过就不给看空图表）。
 */
export function Overview({
  name, s, connected, alipayBound, fee, signed = [], guiding = false, showStats = true, top,
}: {
  name: string; s: Summary; alipayBound: boolean;
  /** 网站是怎么接进来的（「API 密钥 2 个」「易支付」）；还没接是 null */
  connected: string | null;
  /** 月费状态：一句话 + 颜色 */
  fee: { text: string; tone: "ok" | "info" | "warn" };
  signed?: string[]; guiding?: boolean; showStats?: boolean; top?: ReactNode;
}) {
  const [range, setRange] = useState<Range>(30);
  const a = s.daily.slice(-range);
  const b = s.prevDaily.slice(-range);
  const sum = a.reduce((x, v) => x + v, 0);
  const prevSum = b.reduce((x, v) => x + v, 0);
  const delta = prevSum > 0 ? ((sum / prevSum - 1) * 100) : null;
  const conv = s.created30 > 0 ? (s.paid30 / s.created30) * 100 : null;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{guiding ? `${greeting()}，${name}` : "首页"}</h1>
          <div className="sub">
            {guiding
              ? "跟着下面的步骤一步步做，就能在你的网站上用支付宝收款。每次只用做一件事。"
              : <>{greeting()}，{name}。今天已收到 <b className="num" style={{ color: "var(--ink)" }}>{s.paidToday}</b> 笔付款。</>}
          </div>
        </div>
        {showStats && (
          <div className="actions">
            <div className="seg" role="group" aria-label="时间范围">
              {([7, 30] as Range[]).map((r) => (
                <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>
                  {r} 天
                </button>
              ))}
            </div>
            <Link className="btn btn-primary btn-sm" href="/dashboard/connect">怎么接入</Link>
          </div>
        )}
      </div>

      {top}
      {showStats && (
        <>
          <div className="kpis">
            <div className="kpi">
              <div className="l">收款总额（{range} 天）</div>
              <div className="v">¥{yuan(sum)}</div>
              {delta === null ? <span className="h">上期没有收款</span> : (
                <><span className={`delta ${delta >= 0 ? "up" : "down"}`}>{delta >= 0 ? "↑" : "↓"} {Math.abs(delta).toFixed(1)}%</span><span className="h">较上期</span></>
              )}
            </div>
            <div className="kpi">
              <div className="l">成功订单（30 天）</div>
              <div className="v">{s.paid30}</div>
              <span className="h">共下单 {s.created30} 笔</span>
            </div>
            <div className="kpi">
              <div className="l">付款转化率（30 天）</div>
              <div className="v">{conv === null ? "—" : `${conv.toFixed(1)}%`}</div>
              <span className="h">下单 → 付款</span>
            </div>
            <div className="kpi">
              <div className="l">钱去哪了</div>
              <div className="v" style={{ fontSize: 18 }}>直接进你的支付宝</div>
              <span className="chip info">BBpay 不经手资金</span>
            </div>
          </div>

          <div className="grid2">
            <div className="panel">
              <div className="panel-h">
                <h3>每日收款（¥）</h3>
                <div className="lg">
                  <span><i style={{ background: "var(--accent)" }} />本期</span>
                  <span><i style={{ background: "var(--muted)", opacity: 0.5 }} />上期</span>
                </div>
              </div>
              <RevenueChart cur={a} prev={b} range={range} startDate={s.startDate} />
            </div>
            <div className="panel">
              <div className="panel-h"><h3>收款状态</h3></div>
              <div className="auth">
                <div><span>支付宝收款账户</span>{alipayBound ? <span className="chip ok">已绑定</span> : <Link className="chip warn" href="/dashboard/alipay">去绑定</Link>}</div>
                <div>
                  <span>收款产品</span>
                  {signed.length > 0
                    ? <Link className="chip ok" href="/dashboard/alipay#products">{signed.join("、")}</Link>
                    : <Link className="chip warn" href="/dashboard/alipay#products">去查看</Link>}
                </div>
                <div><span>月费</span><Link className={`chip ${fee.tone}`} href="/dashboard/account">{fee.text}</Link></div>
                <div><span>接到网站</span>{connected ? <Link className="chip ok" href="/dashboard/connect">{connected}</Link> : <Link className="chip warn" href="/dashboard/connect">去接入</Link>}</div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}

/** 每日收款折线图：本期实线 + 渐变面积，上期虚线。宽度跟随容器。 */
export function RevenueChart({ cur, prev, range, startDate }: { cur: number[]; prev: number[]; range: Range; startDate: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 240, P = { l: 44, r: 12, t: 12, b: 26 };
  const n = cur.length;
  const step0 = niceStep(Math.max(...cur, ...prev));
  const max = Math.max(step0, Math.ceil(Math.max(...cur, ...prev) / step0) * step0);
  const X = (i: number) => P.l + (i * (W - P.l - P.r)) / (n - 1);
  const Y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b);
  const line = (d: number[]) => d.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ");
  const area = `${line(cur)} L${X(n - 1)} ${Y(0)} L${X(0)} ${Y(0)} Z`;
  const grid: number[] = [];
  for (let k = 0; k * step0 <= max + 1e-9; k++) grid.push(Number((k * step0).toFixed(4)));
  const step = range === 30 ? 7 : 1;
  const ticks: { i: number; label: string }[] = [];
  const [year, month, day] = startDate.split("-").map(Number);
  for (let i = 0; i < n; i += step) {
    const d = new Date(year, month - 1, day + (30 - range) + i);
    ticks.push({ i, label: `${d.getMonth() + 1}/${d.getDate()}` });
  }
  const last = cur[n - 1];
  const font = { fontSize: 11, fill: "var(--muted)", fontFamily: "Sora" };

  return (
    <svg ref={ref} id="chart" role="img" aria-label="每日收款折线图" viewBox={`0 0 ${W} ${H}`}>
      <defs>
        <linearGradient id="ga" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity=".22" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {grid.map((v) => (
        <g key={v}>
          <line x1={P.l} x2={W - P.r} y1={Y(v)} y2={Y(v)} stroke="var(--line)" />
          <text x={P.l - 8} y={Y(v) + 4} textAnchor="end" {...font}>{v}</text>
        </g>
      ))}
      {ticks.map((t) => (
        <text key={t.i} x={X(t.i)} y={H - 6} textAnchor="middle" {...font}>{t.label}</text>
      ))}
      <path d={line(prev)} fill="none" stroke="var(--muted)" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="4 4" />
      <path d={area} fill="url(#ga)" />
      <path d={line(cur)} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx={X(n - 1)} cy={Y(last)} r="5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2.2" />
      <text x={X(n - 1) - 8} y={Y(last) - 12} textAnchor="end" fontSize="12" fontWeight="600" fill="var(--ink)" fontFamily="Sora">
        ¥{last.toLocaleString()}
      </text>
    </svg>
  );
}
