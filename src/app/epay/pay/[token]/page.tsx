import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { Logo } from "@/components/Logo";
import { channelForUserAgent } from "@/lib/billing/rules";
import { cashierState } from "@/lib/epay/cashier";
import { EpayPoller } from "./Poller";

export const metadata: Metadata = { title: "付款 · BBpay", robots: { index: false } };

/**
 * 易支付兼容入口的收银页 /epay/pay/<令牌>（令牌是下单时生成的随机串，只有拿到下单结果的人知道）。
 * - 订单码支付：电脑上显示支付宝二维码，手机上一个按钮直接跳支付宝 App；
 * - 网站支付：支付宝付完先跳回这里，确认到账后再带着签好名的参数跳回商户的 return_url。
 * 付款前每 3 秒查一次，到账自动跳走。
 */
export default async function EpayCashierPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const state = await cashierState(token);
  if (state.kind === "paid" && state.next) redirect(state.next);

  if (state.kind === "missing") {
    return <Shell><Notice title="没找到这笔订单" text="链接可能已失效。请回到商家网站重新下单。" /></Shell>;
  }
  if (state.kind === "paid") {
    return <Shell><Notice title="付款成功" text="可以关闭这个页面，回到商家网站查看订单。" /></Shell>;
  }
  if (state.kind === "closed") {
    return <Shell><Notice title="订单已关闭" text="超时未付款或已退款。请回到商家网站重新下单。" /></Shell>;
  }

  const { order, epay } = state;
  const mobile = channelForUserAgent((await headers()).get("user-agent")) === "wap";
  const qr = epay.qrCode ? await QRCode.toDataURL(epay.qrCode, { margin: 1, width: 400, errorCorrectionLevel: "M" }) : null;
  const payLink = epay.qrCode ?? epay.payUrl;

  return (
    <Shell>
      <h1>支付宝付款</h1>
      <p className="sub">{epay.name}</p>
      <div className="mini-amount">¥<span className="num">{order.amount}</span></div>
      {qr && !mobile ? (
        <div className="mini-qr">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="支付宝扫码付款" width={200} height={200} />
          <strong>打开支付宝，扫一扫</strong>
          <p>付完这个页面会自动跳转。</p>
        </div>
      ) : payLink ? (
        <a className="btn btn-primary" href={payLink}>打开支付宝付款</a>
      ) : null}
      <p className="form-alt">单号 <span className="mono">{order.orderNo}</span></p>
      <EpayPoller token={token} />
      <p className="form-alt" style={{ fontSize: 12 }}>钱直接付给商家的支付宝账户 · 由 BBpay 提供收款</p>
    </Shell>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="applied">
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Logo />
        {children}
      </div>
    </main>
  );
}
