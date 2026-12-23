import { NextResponse } from "next/server";
import { DatabaseRequiredError } from "@/lib/db";
import { billingSubject } from "@/lib/billing/rules";
import { isMiniOrderNo, isMiniPayable, minutesLeft } from "@/lib/billing/mini-rules";
import { syncBillingOrder } from "@/lib/billing/store";

/**
 * GET /api/billing/mini/order?no=SUB…   月费小程序打开付款页时查订单（付完也用它确认结果）。
 * 200 { no, subject, amount, status, payable, minutes_left }
 * 只给金额和套餐名，不带商户信息：单号本身带随机串，拿到链接的人最多替别人付款。
 */
export async function GET(req: Request) {
  const no = new URL(req.url).searchParams.get("no");
  if (!isMiniOrderNo(no)) return NextResponse.json({ error: "订单号不对" }, { status: 400 });
  try {
    const order = await syncBillingOrder(no);
    if (!order || order.channel !== "mini") return NextResponse.json({ error: "没找到这笔订单" }, { status: 404 });
    const now = Date.now();
    return NextResponse.json({
      no: order.outTradeNo,
      subject: billingSubject(order.plan, order.months, order.kind),
      amount: order.amount,
      status: order.status === "WAIT_BUYER_PAY" ? "pending" : "paid",
      payable: isMiniPayable(order, now),
      minutes_left: order.status === "WAIT_BUYER_PAY" ? minutesLeft(order.createdAt, now) : 0,
    });
  } catch (err) {
    if (err instanceof DatabaseRequiredError) return NextResponse.json({ error: err.message }, { status: 503 });
    console.error("[billing mini] 查单失败", no, err);
    return NextResponse.json({ error: "服务器出错了，请稍后再试" }, { status: 500 });
  }
}
