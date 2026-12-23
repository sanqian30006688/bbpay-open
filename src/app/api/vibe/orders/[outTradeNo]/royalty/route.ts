import { NextResponse } from "next/server";
import { queryTrade } from "@/lib/alipay/page-pay";
import { AlipayApiError } from "@/lib/alipay/client";
import { readAlipayConfig, readTestAlipayConfig } from "@/lib/alipay/config";
import { isPaid, isTradeStatus } from "@/lib/alipay/rules";
import { bindRoyaltyReceiver, querySettle, settleRoyalty } from "@/lib/alipay/royalty";
import { getOrderStore } from "@/lib/orders/store";

/**
 * 沙箱调试（只在本地开发时可用，生产构建一律 404）：对一笔已付款订单发起分账（BBpay 抽成）。
 *
 * POST /api/vibe/orders/:outTradeNo/royalty   body: { ratio?: 0.3, receiver_user_id?: "2088..." }
 *   绑定收入方 → 分账（带 royalty_finish 解冻剩余资金）→ 返回分账结果
 * GET  /api/vibe/orders/:outTradeNo/royalty   查分账结果
 *
 * 收入方：receiver_user_id > BBPAY_ROYALTY_USER_ID > （仅沙箱）这笔订单的买家。
 * 沙箱里只有一个买家和一个卖家，没有单独的「BBpay 账户」，所以拿买家账号充当收入方。
 * 分账请求号由订单号派生，重复调用支付宝只会分一次。
 *
 * TODO（正式版）：按商家套餐自动在异步通知后 30 秒发起，代商家调用（app_auth_token），结果写库。
 */

const outRequestNo = (outTradeNo: string) => `RY${outTradeNo.replace(/[^A-Za-z0-9]/g, "")}`.slice(0, 64);

function guard() {
  // 没有鉴权的调试接口：只在本地开发时开放
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "not found" }, { status: 404 });
  const cfg = readAlipayConfig();
  if (!cfg) return NextResponse.json({ error: "支付宝未配置" }, { status: 503 });
  if (cfg.env !== "sandbox" || !readTestAlipayConfig()) return NextResponse.json({ error: "分账接口目前只开放沙箱调试" }, { status: 501 });
  return null;
}

export async function POST(req: Request, ctx: { params: Promise<{ outTradeNo: string }> }) {
  const blocked = guard();
  if (blocked) return blocked;
  const { outTradeNo } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { ratio?: number; receiver_user_id?: string };
  const ratio = body.ratio ?? 0.3;

  try {
    const order = await getOrderStore().get(outTradeNo);
    if (!order) return NextResponse.json({ error: "订单不存在" }, { status: 404 });
    if (order.mode !== "test") return NextResponse.json({ error: "分账接口目前只开放沙箱调试" }, { status: 501 });
    // 以支付宝为准再查一次：拿交易号、确认已付款，沙箱下顺便拿买家 userId
    const trade = await queryTrade(outTradeNo);
    if (!isTradeStatus(trade.tradeStatus) || !isPaid(trade.tradeStatus)) {
      return NextResponse.json({ error: `订单未付款（${trade.tradeStatus}）` }, { status: 409 });
    }
    const receiverId = body.receiver_user_id || process.env.BBPAY_ROYALTY_USER_ID || trade.buyerUserId;
    if (!receiverId) return NextResponse.json({ error: "没有分账收入方（BBPAY_ROYALTY_USER_ID）" }, { status: 400 });

    const no = outRequestNo(outTradeNo);
    const bind = await bindRoyaltyReceiver({ userId: receiverId }, `B${no}`.slice(0, 64));
    const settle = await settleRoyalty({
      tradeNo: trade.tradeNo,
      orderAmount: order.amount,
      ratio,
      receiver: { userId: receiverId },
      outRequestNo: no,
    });
    const result = await querySettle(trade.tradeNo, no);
    return NextResponse.json({
      out_trade_no: outTradeNo,
      trade_no: trade.tradeNo,
      order_amount: order.amount,
      royalty_amount: settle.royaltyAmount,
      receiver: maskUserId(receiverId),
      already_bound: bind.alreadyBound,
      settle_no: settle.settleNo,
      details: result.details,
    });
  } catch (err) {
    return errorJson(err);
  }
}

export async function GET(_req: Request, ctx: { params: Promise<{ outTradeNo: string }> }) {
  const blocked = guard();
  if (blocked) return blocked;
  const { outTradeNo } = await ctx.params;
  try {
    const order = await getOrderStore().get(outTradeNo);
    if (order && order.mode !== "test") return NextResponse.json({ error: "分账接口目前只开放沙箱调试" }, { status: 501 });
    const trade = await queryTrade(outTradeNo);
    const result = await querySettle(trade.tradeNo, outRequestNo(outTradeNo));
    return NextResponse.json({ out_trade_no: outTradeNo, trade_no: trade.tradeNo, details: result.details });
  } catch (err) {
    return errorJson(err);
  }
}

function maskUserId(id: string) {
  return id.length > 8 ? `${id.slice(0, 4)}********${id.slice(-4)}` : id;
}

function errorJson(err: unknown) {
  if (err instanceof AlipayApiError) {
    return NextResponse.json({ error: err.message, sub_code: err.subCode }, { status: 502 });
  }
  return NextResponse.json({ error: (err as Error).message }, { status: 500 });
}
