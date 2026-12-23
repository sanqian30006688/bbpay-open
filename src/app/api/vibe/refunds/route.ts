import { NextResponse } from "next/server";
import { getOrderStore } from "@/lib/orders/store";
import { merchantFromRequest } from "@/lib/merchants/session";
import { DatabaseRequiredError } from "@/lib/db";
import { AlipayNotConfiguredError } from "@/lib/alipay/config";
import { alipayFor } from "@/lib/alipay/client";
import { getAuthToken } from "@/lib/merchants/alipay-auth";
import { queryTrade } from "@/lib/alipay/page-pay";
import { formatAmount, isTradeStatus } from "@/lib/alipay/rules";
import { isValidRefundNo } from "@/lib/refunds/rules";
import { createRefund, RefundError, refundedTotal, refundJson } from "@/lib/refunds/refunds";
import { onOrderUpdated } from "@/lib/webhooks/deliver";

/**
 * POST /api/vibe/refunds   退款（必须带 API Key）
 * body: { out_trade_no, out_refund_no, refund_amount, reason? }
 *
 * - out_refund_no：你的退款单号，同一笔订单里唯一。结果是 pending 或请求超时时，用同一个单号和金额再调一次，不会重复退。
 * - 可以多次部分退款，累计不超过订单金额；全额退完后支付宝会关闭交易（会再收到 order.closed）。
 * - 钱从商户自己的支付宝账户原路退给买家（沙箱订单在沙箱里退）。
 */
export async function POST(req: Request) {
  try {
    const who = await merchantFromRequest(req);
    if (who === "invalid") return NextResponse.json({ error: "API Key 无效或已作废" }, { status: 401 });
    if (who === "none") return NextResponse.json({ error: "退款必须带 API Key" }, { status: 401 });

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
    }
    const { out_trade_no, out_refund_no, refund_amount, reason } = body as Record<string, string | undefined>;
    if (!out_trade_no || !out_refund_no || !refund_amount) {
      return NextResponse.json({ error: "缺少 out_trade_no / out_refund_no / refund_amount" }, { status: 400 });
    }
    if (typeof out_refund_no !== "string" || !isValidRefundNo(out_refund_no)) {
      return NextResponse.json({ error: "out_refund_no 只能包含字母、数字、下划线、中划线，最长 64 位" }, { status: 400 });
    }
    try {
      formatAmount(String(refund_amount));
    } catch (err) {
      return NextResponse.json({ error: `refund_amount ${(err as Error).message}` }, { status: 400 });
    }
    if (reason !== undefined && typeof reason !== "string") {
      return NextResponse.json({ error: "reason 必须是字符串" }, { status: 400 });
    }

    const store = getOrderStore();
    let order = await store.getByOrderNo(who.id, String(out_trade_no));
    if (!order) return NextResponse.json({ error: "订单不存在" }, { status: 404 });

    // 本地还是待付款（异步通知没到）：先向支付宝确认一次
    if (order.status === "WAIT_BUYER_PAY") {
      const client = alipayFor(order.mode);
      const token = order.mode === "live" ? (await getAuthToken(who.id)) ?? undefined : undefined;
      const res = client ? await queryTrade(order.outTradeNo, token, client).catch(() => null) : null;
      if (res && isTradeStatus(res.tradeStatus)) {
        const r = await store.applyTradeUpdate({
          outTradeNo: order.outTradeNo, status: res.tradeStatus, tradeNo: res.tradeNo,
          buyerLogonId: (res as { buyerLogonId?: string }).buyerLogonId, paidAt: (res as { sendPayDate?: string }).sendPayDate,
        });
        if (r) {
          order = r.order;
          // 先推 payment.succeeded，保证商户先收到付款、再收到退款
          if (r.changed) await onOrderUpdated(r.order, r.previousStatus);
        }
      }
    }

    const { refund, refunds } = await createRefund(order, {
      refundNo: out_refund_no, amount: String(refund_amount), reason: reason || undefined,
    });
    return NextResponse.json({
      out_trade_no: order.orderNo,
      ...refundJson(refund),
      refunded_amount: refundedTotal(refunds),
      livemode: order.mode === "live",
    }, { status: refund.status === "failed" ? 422 : 200 });
  } catch (err) {
    if (err instanceof RefundError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof DatabaseRequiredError || err instanceof AlipayNotConfiguredError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
