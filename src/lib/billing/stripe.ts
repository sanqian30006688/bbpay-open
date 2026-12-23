import "server-only";
import { checkoutSessionForm, paidSession, type PaidSession, type StripeMode } from "./stripe-rules";
export type { StripeMode };

/**
 * 月费走 Stripe 收支付宝 / 微信（境外 Stripe 账号，用户付人民币，不需要 ICP 备案）。
 * 环境变量：STRIPE_SECRET_KEY（建 / 查 Checkout Session）、STRIPE_WEBHOOK_SECRET（/api/stripe/webhook 验签）、
 * BILLING_STRIPE=1（月费默认走 Stripe；不设就还是支付宝网页收银台，只在用户点「微信付款」时走 Stripe）。
 */
const API = "https://api.stripe.com/v1";

export function stripeMode(env: Record<string, string | undefined> = process.env): StripeMode {
  if (!env.STRIPE_SECRET_KEY) return "off";
  return env.BILLING_STRIPE === "1" ? "all" : "wechat";
}

export function stripeBillingEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.BILLING_STRIPE === "1" && !!env.STRIPE_SECRET_KEY;
}

async function stripeFetch(path: string, init?: { method?: string; body?: URLSearchParams }): Promise<Record<string, unknown>> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY 没有配置");
  const res = await fetch(`${API}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      authorization: `Bearer ${key}`,
      ...(init?.body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: init?.body,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = (json.error ?? {}) as { message?: string; code?: string };
    throw new Error(`Stripe ${res.status} ${err.code ?? ""} ${err.message ?? ""}`.trim());
  }
  return json;
}

/** 建 Checkout Session，返回收银台地址和 session id（存在月费订单的 trade_no 上，回来时用它查单）。 */
export async function createStripeCheckout(input: {
  outTradeNo: string; amount: string; subject: string; successUrl: string; cancelUrl: string; email?: string;
}): Promise<{ url: string; sessionId: string }> {
  const s = await stripeFetch("/checkout/sessions", {
    method: "POST",
    body: checkoutSessionForm({ ...input, expiresAt: Math.floor(Date.now() / 1000) + 31 * 60 }),
  });
  if (typeof s.url !== "string" || typeof s.id !== "string") throw new Error("Stripe 没有返回收银台地址");
  return { url: s.url, sessionId: s.id };
}

/** 查 Checkout Session：已付款返回订单号和金额，否则 null。 */
export async function retrievePaidSession(sessionId: string): Promise<PaidSession | null> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return null;
  return paidSession(await stripeFetch(`/checkout/sessions/${sessionId}`));
}
