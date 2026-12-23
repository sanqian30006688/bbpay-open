import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { Logo } from "@/components/Logo";
import { getBillingMiniAlipay } from "@/lib/alipay/client";
import { currentCheckout } from "@/lib/billing/checkout";
import { billingSubject, channelForUserAgent } from "@/lib/billing/rules";
import { isMiniOrderNo, miniLaunchUrl, minutesLeft, returnPath } from "@/lib/billing/mini-rules";
import { syncBillingOrder } from "@/lib/billing/store";
import { switchToWebPayAction } from "../../actions";
import { Poller } from "./Poller";

export const metadata: Metadata = { title: "付款 · BBpay", robots: { index: false } };

/**
 * 月费付款页 /billing/pay/<单号>（开了月费小程序时，开通 / 续费会先到这里）。
 * 电脑上扫二维码、手机上点按钮，都是打开支付宝里的 BBpay 小程序付款；付完这个页面自动跳走。
 * 只有发起付款的那个浏览器能打开（凭 checkout cookie），别人拿到链接看不到。
 */
export default async function BillingPayPage({ params }: { params: Promise<{ no: string }> }) {
  const { no } = await params;
  const mini = getBillingMiniAlipay();
  const mine = isMiniOrderNo(no) && (await currentCheckout()) === no;
  const order = mine ? await syncBillingOrder(no) : null;
  if (order && order.status !== "WAIT_BUYER_PAY") redirect(returnPath(order.kind));

  if (!mini || !order || order.channel !== "mini") {
    return (
      <Shell>
        <div className="applied">
          <h2>没找到这笔付款</h2>
          <p>请用发起付款的同一个浏览器打开。已经付过款的话直接登录就好。</p>
          <p className="form-alt"><Link href="/login">去登录</Link> · <Link href="/signup">重新开通</Link></p>
        </div>
      </Shell>
    );
  }

  const left = minutesLeft(order.createdAt, Date.now());
  const url = miniLaunchUrl(mini.config.appId, order.outTradeNo);
  const mobile = channelForUserAgent((await headers()).get("user-agent")) === "wap";
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 400, errorCorrectionLevel: "M" });

  return (
    <Shell>
      <h1>支付宝付款</h1>
      <p className="sub">{billingSubject(order.plan, order.months, order.kind)}</p>
      <div className="mini-amount">¥<span className="num">{order.amount}</span></div>
      {left > 0 ? (
        <>
          {mobile ? (
            <a className="btn btn-primary" href={url}>打开支付宝付款</a>
          ) : (
            <div className="mini-qr">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="支付宝扫码付款" width={200} height={200} />
              <strong>打开支付宝，扫一扫</strong>
              <p>会打开 BBpay 小程序，确认金额后付款。付完这个页面会自动跳转。</p>
            </div>
          )}
          <p className="form-alt">订单 {left} 分钟内有效 · 单号 <span className="mono">{order.outTradeNo}</span></p>
          <Poller />
        </>
      ) : (
        <div className="applied">
          <h2>订单已过期</h2>
          <p>请回去重新发起一次付款。</p>
        </div>
      )}
      <form action={switchToWebPayAction} className="mini-alt">
        <span>{left <= 0 ? "也可以" : mobile ? "打不开支付宝？" : "扫不了码？"}</span>
        <button type="submit" className="linklike">改用支付宝网页收银台</button>
      </form>
    </Shell>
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
