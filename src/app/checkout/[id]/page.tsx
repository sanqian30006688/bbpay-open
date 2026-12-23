import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { DEMO_LINKS } from "@/lib/demo-data";
import { PayPanel } from "./PayPanel";

export const metadata: Metadata = { title: "付款 · BBpay" };

/**
 * 买家收银台 /checkout/[id]
 * 现在读演示数据；接入即刻收后，这里按链接 code 查商品，再调支付宝下单。
 */
export default async function CheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const link = DEMO_LINKS.find((l) => l.code === id && l.status === "on");
  if (!link) notFound();
  const orderNo = "BB20261101221402";

  return (
    <div className="co-shell">
      <div className="co-left">
        <div className="co-inner">
          <div className="merchant">
            <span className="av">{link.merchant.initial}</span>
            <div>
              {link.merchant.name}
              <small>{link.merchant.domain} · 由 BBpay 提供收款</small>
            </div>
          </div>
          <div className="co-amount">
            应付金额<span className="num">¥{link.total}</span>
          </div>
          <div className="items">
            <div className="item">
              <div className="thumb">{link.thumb}</div>
              <div>
                <div className="t">{link.title}</div>
                <div className="d">{link.desc}</div>
              </div>
              <div className="num">¥{link.price}</div>
            </div>
          </div>
          <div className="sum">
            <div><span>小计</span><span className="num">¥{link.price}</span></div>
            {link.discount && (
              <div><span>新用户立减</span><span className="num">−¥{link.discount}</span></div>
            )}
            <div className="tot"><span>合计</span><span className="num">¥{link.total}</span></div>
          </div>
          <div className="co-foot">
            🔒 订单号 <span style={{ fontFamily: "var(--f-mono)" }}>{orderNo}</span>
          </div>
        </div>
      </div>
      <div className="co-right">
        <PayPanel amount={link.total} orderNo={orderNo} merchantName={link.merchant.name.split(" ")[0]} title={link.title} />
      </div>
    </div>
  );
}
