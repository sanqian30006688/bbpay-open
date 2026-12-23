import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/session";
import { listAllOrders, listMerchants, ORDER_STATUSES } from "@/lib/admin/queries";
import { OrdersTable } from "@/app/dashboard/OrdersTable";
import { yuan } from "../format";

export const metadata: Metadata = { title: "全部订单 · 平台总后台" };

const STATUS_LABEL: Record<string, string> = {
  WAIT_BUYER_PAY: "待付款", TRADE_SUCCESS: "已付款", TRADE_FINISHED: "已完成", TRADE_CLOSED: "已关闭",
};

/** 全平台订单 /admin/orders?merchant=&status= （最近 300 笔） */
export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  const merchant = one(sp.merchant);
  const status = one(sp.status);
  const [orders, merchants] = await Promise.all([
    listAllOrders({ merchantId: merchant, status, limit: 300 }),
    listMerchants(),
  ]);
  const paid = orders.filter((o) => o.status === "TRADE_SUCCESS" || o.status === "TRADE_FINISHED");
  const paidSum = paid.reduce((s, o) => s + Number(o.amount), 0);
  const filtered = Boolean(merchant || status);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>全部订单</h1>
          <div className="sub">
            显示 {orders.length} 笔{orders.length === 300 ? "（最近 300 笔）" : ""}，其中已付款 {paid.length} 笔，合计 ¥{yuan(paidSum)}。
          </div>
        </div>
      </div>
      <div className="panel">
        <form className="filters" method="get">
          <select name="merchant" defaultValue={merchant ?? ""} aria-label="商户">
            <option value="">全部商户</option>
            {merchants.map((m) => <option key={m.id} value={m.id}>{m.name}（{m.email}）</option>)}
            <option value="none">没带 API Key 的测试单</option>
          </select>
          <select name="status" defaultValue={status ?? ""} aria-label="状态">
            <option value="">全部状态</option>
            {ORDER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          <button className="btn btn-line btn-sm" type="submit">筛选</button>
          {filtered && <Link className="btn btn-ghost btn-sm" href="/admin/orders">清除</Link>}
        </form>
        {orders.length === 0 ? <div className="empty">没有符合条件的订单。</div> : (
          <OrdersTable
            orders={orders}
            merchantOf={(o) => o.merchantName ?? <span className="prodtype">测试单</span>}
          />
        )}
      </div>
    </>
  );
}
