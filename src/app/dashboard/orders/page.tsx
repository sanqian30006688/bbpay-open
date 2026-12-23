import type { Metadata } from "next";
import Link from "next/link";
import { requireMerchant } from "@/lib/merchants/session";
import { getOrderStore } from "@/lib/orders/store";
import { OrdersTable } from "../OrdersTable";

export const metadata: Metadata = { title: "订单 · BBpay" };

/** 订单列表 /dashboard/orders（最近 200 笔）。顶部用大白话解释每个状态是什么意思。 */
export default async function OrdersPage() {
  const m = await requireMerchant();
  const orders = await getOrderStore().listByMerchant(m.id, 200);
  const hasTest = orders.some((o) => o.mode === "test");
  const hasError = orders.some((o) => o.status === "WAIT_BUYER_PAY" && o.lastError);
  return (
    <>
      <div className="topbar">
        <div>
          <h1>订单</h1>
          <div className="sub">
            买家在你的网站上每下一单，这里就多一行。买家付款后，一般几秒内就会变成「已付款」，钱在你自己的支付宝里。这里显示最近 200 笔。
          </div>
        </div>
        {/* 普通链接下载文件，不用 next/link 预取 */}
        <a className="btn btn-line btn-sm" href="/dashboard/orders/export" download>导出全部订单</a>
      </div>

      {orders.length > 0 && (
        <div className="g-legend">
          <span><span className="chip warn">待付款</span>买家还没付，或者打开了付款页没付</span>
          <span><span className="chip ok">已付款</span>钱已经进了你的支付宝</span>
          <span><span className="chip bad">已关闭</span>超时没付自动关闭，或者已经全额退款</span>
          {hasTest && <span><span className="chip info">测试</span>测试模式的订单，是假钱，不会到账</span>}
        </div>
      )}

      {hasError && (
        <div className="notice info" style={{ marginTop: 14 }}>
          有订单被支付宝拒绝了（下面红字）。最常见的原因是这个收款产品还没在支付宝开通。
          到 <Link href="/dashboard/alipay#products">收款账户</Link> 看开通状态，或者看 <Link href="/dashboard/help#failures">常见报错怎么解决</Link>。
        </div>
      )}

      <div className="panel">
        {orders.length > 0 ? <OrdersTable orders={orders} errorHelpHref="/dashboard/help#failures" compact /> : (
          <div className="empty">
            <p style={{ margin: 0 }}>还没有订单。买家在你的网站上下单以后，这里才会出现。</p>
            <p style={{ margin: "8px 0 0" }}>
              还没把收款接到网站上？看 <Link href="/dashboard/connect">怎么接入</Link>。不知道现在该做什么？回 <Link href="/dashboard">首页</Link> 看下一步。
            </p>
          </div>
        )}
      </div>
    </>
  );
}
