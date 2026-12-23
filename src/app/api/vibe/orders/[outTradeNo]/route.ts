import { after, NextResponse } from "next/server";
import { onOrderUpdated } from "@/lib/webhooks/deliver";
import { queryTrade } from "@/lib/alipay/page-pay";
import { AlipayApiError, alipayFor, PayModeUnavailableError } from "@/lib/alipay/client";
import { AlipayNotConfiguredError } from "@/lib/alipay/config";
import { isTradeStatus, type TradeStatus } from "@/lib/alipay/rules";
import { refreshPendingRefunds, refundedTotal, refundJson } from "@/lib/refunds/refunds";
import { getOrderStore, type Order } from "@/lib/orders/store";
import { merchantFromRequest } from "@/lib/merchants/session";
import { DatabaseRequiredError } from "@/lib/db";
import { getAuthToken } from "@/lib/merchants/alipay-auth";

/**
 * GET /api/vibe/orders/:outTradeNo[?app_auth_token=...]
 * 查订单状态：先看本地订单（异步通知会更新它）；还没付款的，再调 alipay.trade.query 补查并写回。
 * 不能只靠异步通知：通知可能晚到（重试最长 24 小时）或丢失。
 * 本地没有的订单（比如换了数据库之前下的单）直接查支付宝。
 *
 * 鉴权：带 API Key 只能查自己的订单；不带 Key（仅本地开发、仅沙箱）只能查不属于任何商户的订单。
 * 订单是沙箱还是正式，按下单时用的 Key 记在订单上（order.mode）。
 */
export async function GET(req: Request, ctx: { params: Promise<{ outTradeNo: string }> }) {
  const { outTradeNo } = await ctx.params;
  const debugToken = new URL(req.url).searchParams.get("app_auth_token") || undefined;
  const store = getOrderStore();
  try {
    const who = await merchantFromRequest(req);
    if (who === "invalid") return NextResponse.json({ error: "API Key 无效或已作废" }, { status: 401 });
    // 不带 Key 的查单只给本地开发用
    if (who === "none" && process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "缺少 API Key（Authorization: Bearer bbp_...）" }, { status: 401 });
    }
    const merchantId = who === "none" ? null : who.id;
    // 路径里是商户自己的订单号，只在这个商户的订单里找（别人的同号订单查不到）
    const order = await store.getByOrderNo(merchantId, outTradeNo);
    if (!order && merchantId) return NextResponse.json({ error: "订单不存在" }, { status: 404 });
    if (order && order.status !== "WAIT_BUYER_PAY") return NextResponse.json(await withRefunds(toJson(order, "notify_or_cache"), order));
    // 正式订单用商户自己的授权令牌、在正式应用里查；沙箱订单在 BBpay 沙箱应用里查
    const mode = order?.mode ?? "test";
    const client = alipayFor(mode);
    if (!client) return NextResponse.json({ error: new PayModeUnavailableError(mode).message }, { status: 503 });
    const appAuthToken = mode === "live"
      ? (merchantId ? (await getAuthToken(merchantId)) ?? undefined : undefined)
      : merchantId ? undefined : debugToken;
    if (mode === "live" && !appAuthToken) {
      return NextResponse.json({ error: "支付宝收款账户已解除绑定，无法查询这笔正式订单，请重新绑定" }, { status: 409 });
    }

    let res;
    try {
      res = await queryTrade(order?.outTradeNo ?? outTradeNo, appAuthToken, client);
    } catch (err) {
      // 还没付款时支付宝返回 ACQ.TRADE_NOT_EXIST（买家还没登录收银台），本地有单就按待付款返回
      if (order && err instanceof AlipayApiError && err.subCode === "ACQ.TRADE_NOT_EXIST") {
        return NextResponse.json(await withRefunds(toJson(order, "local"), order));
      }
      throw err;
    }
    const extra = res as { buyerLogonId?: string; sendPayDate?: string };
    if (order && isTradeStatus(res.tradeStatus)) {
      const result = await store.applyTradeUpdate({
        outTradeNo: order.outTradeNo,
        status: res.tradeStatus,
        tradeNo: res.tradeNo,
        buyerLogonId: extra.buyerLogonId,
        paidAt: extra.sendPayDate,
      });
      if (result) {
        // 查单补到了付款（异步通知还没来）：一样推 Webhook，不会和通知重复推（只有状态真的变了才推）
        if (result.changed) after(() => onOrderUpdated(result.order, result.previousStatus));
        return NextResponse.json(await withRefunds(toJson(result.order, "trade_query"), result.order));
      }
    }
    return NextResponse.json({
      out_trade_no: outTradeNo,
      trade_no: res.tradeNo,
      trade_status: res.tradeStatus as TradeStatus,
      total_amount: res.totalAmount,
      buyer_logon_id: extra.buyerLogonId,
      send_pay_date: extra.sendPayDate,
      source: "trade_query",
    });
  } catch (err) {
    if (err instanceof DatabaseRequiredError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof AlipayNotConfiguredError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof AlipayApiError) {
      const status = err.subCode === "ACQ.TRADE_NOT_EXIST" ? 404 : 502;
      return NextResponse.json({ error: err.message, sub_code: err.subCode }, { status });
    }
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

/** 带 Key 的订单附上退款记录和已退总额（处理中的退款顺便向支付宝确认一次）。 */
async function withRefunds<T extends object>(json: T, o: Order) {
  if (!o.merchantId || o.status === "WAIT_BUYER_PAY") return { ...json, refunded_amount: "0.00", refunds: [] };
  const refunds = await refreshPendingRefunds(o);
  return { ...json, refunded_amount: refundedTotal(refunds), refunds: refunds.map(refundJson) };
}

/** source：状态从哪来的。notify_or_cache = 本地已是终态（多半是异步通知写入的）。 */
function toJson(o: Order, source: "notify_or_cache" | "trade_query" | "local") {
  return {
    out_trade_no: o.orderNo,
    alipay_out_trade_no: o.outTradeNo,
    trade_no: o.tradeNo,
    trade_status: o.status,
    total_amount: o.amount,
    buyer_logon_id: o.buyerLogonId,
    paid_at: o.paidAt,
    channel: o.channel,
    livemode: o.mode === "live",
    source,
  };
}
