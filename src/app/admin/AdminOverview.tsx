"use client";

import { useState } from "react";
import type { Summary } from "@/lib/orders/stats";
import { RevenueChart, type Range } from "@/app/dashboard/Overview";
import { yuan } from "./format";

export interface PlatformKpis {
  merchants: number;
  newMerchants30: number;
  activeMerchants30: number;
  disabled: number;
  /** 注册了但还没付款的 */
  unpaid: number;
  mrr: number;
  basic: number;
  pro: number;
}

/** 总览上半部分：KPI + 全平台每日交易额折线图（可切 7/30 天）。 */
export function AdminOverview({ s, k }: { s: Summary; k: PlatformKpis }) {
  const [range, setRange] = useState<Range>(30);
  const a = s.daily.slice(-range);
  const b = s.prevDaily.slice(-range);
  const sum = a.reduce((x, v) => x + v, 0);
  const prevSum = b.reduce((x, v) => x + v, 0);
  const delta = prevSum > 0 ? (sum / prevSum - 1) * 100 : null;
  const conv = s.created30 > 0 ? (s.paid30 / s.created30) * 100 : null;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>平台总览</h1>
          <div className="sub">所有商户的数据。今天全平台收到 <b className="num" style={{ color: "var(--ink)" }}>{s.paidToday}</b> 笔付款。</div>
        </div>
        <div className="actions">
          <div className="seg" role="group" aria-label="时间范围">
            {([7, 30] as Range[]).map((r) => (
              <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>{r} 天</button>
            ))}
          </div>
        </div>
      </div>

      <div className="kpis">
        <div className="kpi">
          <div className="l">商户</div>
          <div className="v">{k.merchants}</div>
          <span className="h">近 30 天新增 {k.newMerchants30} · 有交易 {k.activeMerchants30}{k.unpaid ? ` · 免费体验/未付款 ${k.unpaid}` : ""}</span>
        </div>
        <div className="kpi">
          <div className="l">全平台交易额（{range} 天）</div>
          <div className="v">¥{yuan(sum)}</div>
          {delta === null ? <span className="h">上期没有交易</span> : (
            <><span className={`delta ${delta >= 0 ? "up" : "down"}`}>{delta >= 0 ? "↑" : "↓"} {Math.abs(delta).toFixed(1)}%</span><span className="h">较上期</span></>
          )}
        </div>
        <div className="kpi">
          <div className="l">成功订单（30 天）</div>
          <div className="v">{s.paid30}</div>
          <span className="h">下单 {s.created30} 笔 · 转化 {conv === null ? "—" : `${conv.toFixed(1)}%`}</span>
        </div>
        <div className="kpi">
          <div className="l">月订阅收入（按当前套餐）</div>
          <div className="v">¥{k.mrr.toLocaleString("zh-CN")}</div>
          <span className="h">基础版 {k.basic} · 专业版 {k.pro}{k.disabled ? ` · 停用 ${k.disabled}` : ""}</span>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-h">
          <h3>全平台每日交易额（¥）</h3>
          <div className="lg">
            <span><i style={{ background: "var(--accent)" }} />本期</span>
            <span><i style={{ background: "var(--muted)", opacity: 0.5 }} />上期</span>
          </div>
        </div>
        <RevenueChart cur={a} prev={b} range={range} startDate={s.startDate} />
      </div>
    </>
  );
}
