import type { ReactNode } from "react";
import Link from "next/link";
import type { Order } from "@/lib/orders/store";

const STATUS: Record<string, [string, string]> = {
  WAIT_BUYER_PAY: ["warn", "待付款"],
  TRADE_SUCCESS: ["ok", "已付款"],
  TRADE_FINISHED: ["ok", "已完成"],
  TRADE_CLOSED: ["bad", "已关闭"],
};

const CHANNEL: Record<string, string> = { page: "电脑网站", wap: "手机网站", qr: "订单码" };

const fmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

/**
 * 订单表格（服务端渲染）。时间按北京时间显示。
 * merchantOf 传了就多一列「商户」（平台总后台用）。
 * errorHelpHref 传了就在「支付宝报错」后面加一个「怎么解决」链接（商户后台用）。
 * compact = 手机上只留「商品、状态、金额」三列，时间、订单号、收银台挪到商品名下面，不用横向滑动就能看到付没付（商户后台用）。
 */
export function OrdersTable<O extends Order>({ orders, merchantOf, errorHelpHref, compact = false }: {
  orders: O[];
  merchantOf?: (o: O) => ReactNode;
  errorHelpHref?: string;
  compact?: boolean;
}) {
  const min = compact ? "c-min" : undefined;
  return (
    <div className={`tbl-wrap${compact ? " tbl-compact" : ""}`}>
      <table>
        <thead>
          <tr><th className={compact ? "c-time" : undefined}>下单时间</th>{merchantOf && <th>商户</th>}<th>商品</th><th className={min}>收银台</th><th className={min}>订单号</th><th className={min}>买家</th><th>状态</th><th className="amt">金额</th></tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const [cls, label] = STATUS[o.status] ?? ["info", o.status];
            return (
              <tr key={o.outTradeNo}>
                <td className={`num${compact ? " c-time" : ""}`}>{fmt.format(new Date(o.createdAt))}</td>
                {merchantOf && <td>{merchantOf(o)}</td>}
                <td className={compact ? "c-main" : undefined}>
                  {o.subject}
                  {compact && (
                    <div className="c-sub">
                      {o.mode === "test" && <span className="chip info">测试</span>}
                      <span>{fmt.format(new Date(o.createdAt))}</span>
                      <span className="mono">{o.orderNo}</span>
                      <span>{CHANNEL[o.channel] ?? o.channel}</span>
                    </div>
                  )}
                </td>
                <td className={min}><span className="prodtype">{CHANNEL[o.channel] ?? o.channel}</span></td>
                <td className={min}><span className="mono" title={o.orderNo !== o.outTradeNo ? `支付宝单号 ${o.outTradeNo}` : undefined}>{o.orderNo}</span>{o.mode === "test" && <> <span className="chip info">测试</span></>}</td>
                <td className={min}><span className="mono">{o.buyerLogonId ?? "—"}</span></td>
                <td>
                  <span className={`chip ${cls}`}>{label}</span>
                  {o.refundedAmount && o.refundedAmount !== "0.00" && <> <span className="chip warn">{o.refundedAmount === o.amount ? "已全额退款" : `已退 ¥${o.refundedAmount}`}</span></>}
                  {o.status === "WAIT_BUYER_PAY" && o.lastError && (
                    <div className="sub ord-err">
                      支付宝报错：{o.lastError}
                      {errorHelpHref && <> <Link href={errorHelpHref} style={{ color: "var(--accent)", whiteSpace: "nowrap" }}>怎么解决 →</Link></>}
                    </div>
                  )}
                </td>
                <td className="amt">¥{o.amount}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
