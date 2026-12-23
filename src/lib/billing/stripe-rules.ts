/**
 * 月费走 Stripe（支付宝 / 微信付人民币，Stripe 账号在境外，不需要 ICP 备案）：纯函数部分，方便单测。
 * 文档：https://docs.stripe.com/payments/alipay 、https://docs.stripe.com/webhooks#verify-manually
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** 月费付款按钮："off" 只有支付宝网页收银台；"wechat" 另加一个「微信付款」（走 Stripe）；"all" 全部走 Stripe（收银台里支付宝、微信都有）。 */
export type StripeMode = "off" | "wechat" | "all";

/** "54.40" → 5440（人民币按分）。 */
export function toMinorUnits(amount: string): number {
  return Math.round(Number(amount) * 100);
}

/** 5440 → "54.40" */
export function fromMinorUnits(minor: number): string {
  return (minor / 100).toFixed(2);
}

/** 建 Checkout Session 的表单参数（application/x-www-form-urlencoded）。 */
export function checkoutSessionForm(input: {
  outTradeNo: string; amount: string; subject: string; successUrl: string; cancelUrl: string; email?: string;
  /** 秒级时间戳；Stripe 要求至少 30 分钟后 */
  expiresAt?: number;
}): URLSearchParams {
  const f = new URLSearchParams();
  f.set("mode", "payment");
  // Stripe 已不让在 Checkout 里传 payment_method_types：收银台显示哪些付款方式由后台「支付方式」设置决定
  // （人民币下有支付宝、微信支付、银行卡）。微信要声明是网页端，付款页会出二维码。
  f.set("payment_method_options[wechat_pay][client]", "web");
  f.set("line_items[0][quantity]", "1");
  f.set("line_items[0][price_data][currency]", "cny");
  f.set("line_items[0][price_data][unit_amount]", String(toMinorUnits(input.amount)));
  f.set("line_items[0][price_data][product_data][name]", input.subject.slice(0, 250));
  f.set("client_reference_id", input.outTradeNo);
  f.set("metadata[out_trade_no]", input.outTradeNo);
  f.set("payment_intent_data[metadata][out_trade_no]", input.outTradeNo);
  f.set("success_url", input.successUrl);
  f.set("cancel_url", input.cancelUrl);
  f.set("locale", "zh");
  if (input.email) f.set("customer_email", input.email);
  if (input.expiresAt) f.set("expires_at", String(input.expiresAt));
  return f;
}

/**
 * 校验 Stripe-Signature 头（t=时间戳,v1=签名，可能有多个 v1）：HMAC-SHA256(secret, `${t}.${body}`)。
 * 时间戳和现在相差超过 tolerance 秒视为重放。
 */
export function verifyStripeSignature(rawBody: string, header: string | null, secret: string, nowSec: number, toleranceSec = 300): boolean {
  if (!header || !secret) return false;
  let t: string | null = null;
  const sigs: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2).map((s) => s?.trim());
    if (k === "t") t = v ?? null;
    else if (k === "v1" && v) sigs.push(v);
  }
  if (!t || !/^\d+$/.test(t) || sigs.length === 0) return false;
  if (Math.abs(nowSec - Number(t)) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest();
  return sigs.some((s) => {
    if (!/^[0-9a-f]+$/i.test(s)) return false;
    const got = Buffer.from(s, "hex");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export interface PaidSession {
  outTradeNo: string;
  amount: string;
  paymentIntent: string | null;
}

/** Checkout Session（webhook 里的或查回来的）是否已付款，已付就取出订单号和金额；币种不是人民币一律不认。 */
export function paidSession(session: unknown): PaidSession | null {
  const s = (session ?? {}) as Record<string, unknown>;
  if (s.object !== "checkout.session" || s.payment_status !== "paid") return null;
  if (String(s.currency ?? "").toLowerCase() !== "cny") return null;
  const meta = (s.metadata ?? {}) as Record<string, unknown>;
  const outTradeNo = (typeof meta.out_trade_no === "string" && meta.out_trade_no) || (typeof s.client_reference_id === "string" && s.client_reference_id) || "";
  if (!outTradeNo || typeof s.amount_total !== "number") return null;
  const pi = s.payment_intent;
  return {
    outTradeNo,
    amount: fromMinorUnits(s.amount_total),
    paymentIntent: typeof pi === "string" ? pi : (pi && typeof (pi as { id?: unknown }).id === "string" ? (pi as { id: string }).id : null),
  };
}
