"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { siteUrl } from "@/lib/site";
import { channelForUserAgent } from "@/lib/billing/rules";
import { returnPath } from "@/lib/billing/mini-rules";
import { getBillingOrder, startBillingPayment, syncBillingOrder } from "@/lib/billing/store";
import { currentCheckout, rememberCheckout } from "@/lib/billing/checkout";

export interface PollState {
  status?: "waiting" | "paid" | "missing";
  next?: string;
}

/** 付款页轮询：这个浏览器正在付的那笔月费付了没有（通知没到就主动查单）。 */
export async function pollCheckoutAction(_prev: PollState): Promise<PollState> {
  const no = await currentCheckout();
  if (!no) return { status: "missing" };
  const order = await syncBillingOrder(no);
  if (!order) return { status: "missing" };
  if (order.status === "WAIT_BUYER_PAY") return { status: "waiting" };
  return { status: "paid", next: returnPath(order.kind) };
}

/**
 * 备用：改用支付宝网页收银台（电脑网站支付 / 手机网站支付）。
 * 另建一笔新单，不和小程序那笔共用单号，免得两个产品抢同一个 out_trade_no。
 */
export async function switchToWebPayAction(): Promise<void> {
  const no = await currentCheckout();
  const order = no ? await getBillingOrder(no) : null;
  if (!order || order.status !== "WAIT_BUYER_PAY") redirect(order ? returnPath(order.kind) : "/login");
  const pay = await startBillingPayment({
    merchantId: order.merchantId, kind: order.kind, plan: order.plan, months: order.months,
    channel: channelForUserAgent((await headers()).get("user-agent")),
    returnUrl: `${await siteUrl()}${returnPath(order.kind)}`,
  });
  await rememberCheckout(pay.outTradeNo);
  redirect(pay.payUrl);
}
