import { NextResponse } from "next/server";
import { DatabaseRequiredError } from "@/lib/db";
import { AlipayApiError } from "@/lib/alipay/client";
import { isMiniOrderNo } from "@/lib/billing/mini-rules";
import { createMiniTrade, MiniPayError } from "@/lib/billing/store";

/**
 * POST /api/billing/mini/pay   { no: "SUB…", auth_code: "…" }
 * 月费小程序点「付款」：auth_code 来自 my.getAuthCode({ scopes: "auth_base" })（静默，不弹授权框）。
 * 200 { trade_no } → 小程序 my.tradePay({ tradeNO })。付款结果以支付宝异步通知为准。
 */
export async function POST(req: Request) {
  let body: { no?: unknown; auth_code?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式不对" }, { status: 400 });
  }
  const { no, auth_code: authCode } = body;
  if (!isMiniOrderNo(no) || typeof authCode !== "string" || !authCode || authCode.length > 128) {
    return NextResponse.json({ error: "参数不对" }, { status: 400 });
  }
  try {
    const tradeNo = await createMiniTrade(no, authCode);
    return NextResponse.json({ trade_no: tradeNo });
  } catch (err) {
    if (err instanceof MiniPayError) return NextResponse.json({ error: err.message }, { status: 409 });
    if (err instanceof DatabaseRequiredError) return NextResponse.json({ error: err.message }, { status: 503 });
    console.error("[billing mini] 下单失败", no, err);
    const msg = err instanceof AlipayApiError && err.subMsg ? `支付宝下单失败：${err.subMsg}` : "下单失败，请稍后再试";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
