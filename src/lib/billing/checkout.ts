import "server-only";
import { cookies } from "next/headers";
import { requireSql } from "@/lib/db";
import { newCheckoutCookie, readCheckoutCookie } from "./checkout-rules";
import { syncBillingOrder } from "./store";

/**
 * 记住「这个浏览器正在付哪一笔月费」。付完跳回来凭它确认、自动登录：
 * 别人拿到跳转链接或单号也登不上，因为 cookie 里的随机串只在付款的那个浏览器里（见 checkout-rules.ts）。
 */
const COOKIE = "bbpay_checkout";

export async function rememberCheckout(outTradeNo: string): Promise<void> {
  const { value, hash } = newCheckoutCookie(outTradeNo);
  const sql = await requireSql();
  await sql`update billing_orders set checkout_hash = ${hash} where out_trade_no = ${outTradeNo}`;
  (await cookies()).set(COOKIE, value, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 86400,
  });
}

export async function currentCheckout(): Promise<string | null> {
  const c = readCheckoutCookie((await cookies()).get(COOKIE)?.value);
  if (!c) return null;
  const sql = await requireSql();
  const rows = await sql`select 1 from billing_orders where out_trade_no = ${c.outTradeNo} and checkout_hash = ${c.hash}`;
  return rows.length > 0 ? c.outTradeNo : null;
}

/** 用过就作废：同一个凭证不能再登录第二次。 */
export async function forgetCheckout(outTradeNo: string): Promise<void> {
  const sql = await requireSql();
  await sql`update billing_orders set checkout_hash = null where out_trade_no = ${outTradeNo}`;
  (await cookies()).delete(COOKIE);
}

/** 账号页打开时：如果这个浏览器刚续过费，确认一下付款（通知可能还没到）。 */
export async function confirmPendingRenewal(merchantId: string): Promise<"paid" | "waiting" | null> {
  const outTradeNo = await currentCheckout();
  if (!outTradeNo) return null;
  const order = await syncBillingOrder(outTradeNo);
  if (!order || order.merchantId !== merchantId || order.kind !== "renew") return null;
  return order.status === "WAIT_BUYER_PAY" ? "waiting" : "paid";
}
