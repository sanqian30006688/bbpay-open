import { NextResponse } from "next/server";
import { verifyStripeSignature, paidSession } from "@/lib/billing/stripe-rules";
import { isBillingTradeNo } from "@/lib/billing/rules";
import { markBillingPaid } from "@/lib/billing/store";

/**
 * Stripe 通知：月费用 Stripe 收支付宝时，付款成功在这里开通 / 续费。
 * 在 Stripe 后台建 webhook 指向 https://<你的域名>/api/stripe/webhook，
 * 事件选 checkout.session.completed 和 checkout.session.async_payment_succeeded，签名密钥填 STRIPE_WEBHOOK_SECRET。
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), secret, Math.floor(Date.now() / 1000))) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  let event: { type?: string; data?: { object?: unknown } };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const paid = paidSession(event.data?.object);
    if (paid && isBillingTradeNo(paid.outTradeNo)) {
      // 金额不一致 markBillingPaid 会拒绝并记日志；重复通知是幂等的
      await markBillingPaid(paid.outTradeNo, { tradeNo: paid.paymentIntent ?? undefined, amount: paid.amount });
    }
  }
  return NextResponse.json({ received: true });
}
