import { NextResponse } from "next/server";
import { AlipayApiError, alipayFor, PayModeUnavailableError } from "@/lib/alipay/client";
import type { PayMode } from "@/lib/alipay/config";
import { AlipayNotConfiguredError } from "@/lib/alipay/config";
import { isIpLiteral, isValidOutTradeNo, parsePayChannel, qrPayErrorHint } from "@/lib/alipay/rules";
import { OrderConflictError, placeOrder } from "@/lib/orders/place";
import { sweepAfterResponse } from "@/lib/orders/sync";
import { merchantFromRequest } from "@/lib/merchants/session";
import { DatabaseRequiredError } from "@/lib/db";
import { BILLING_PREFIX, isBillingTradeNo, orderBlock, orderBlockMessage } from "@/lib/billing/rules";
import { bjToday } from "@/lib/admin/access";
import { getAuthToken } from "@/lib/merchants/alipay-auth";
import { getEndpoint } from "@/lib/webhooks/deliver";
import { validateWebhookUrl } from "@/lib/webhooks/sign";

/**
 * POST /api/vibe/orders
 * 创建一笔 vibe pay 订单，返回支付宝收银台链接。
 * channel: "page"（电脑网站支付，默认）、"wap"（手机网站支付）或 "qr"（订单码支付 alipay.trade.precreate）。
 * qr 返回的 pay_url / qr_code 是 https://qr.alipay.com/xxx：电脑上画成二维码，手机上直接打开会跳支付宝 App。
 * royalty_freeze: true = 这笔要分账，资金先冻结（见 /api/vibe/orders/:no/royalty）。
 *
 * 鉴权：Authorization: Bearer bbp_test_xxx / bbp_live_xxx（商户后台「API 密钥」里创建），订单归到该商户名下。
 * - bbp_test_：走支付宝沙箱，BBpay 沙箱账户收款，不扣真钱；
 * - bbp_live_：走 BBpay 第三方应用，用商户绑定支付宝得到的 app_auth_token 代调用，钱进商户账户。
 * 本地开发时不带 Key 也能在沙箱下单（给 sandbox:pay 脚本用），这种订单不属于任何商户，可以在请求体传 app_auth_token。
 *
 * out_trade_no 只要在同一个商户里唯一。发给支付宝的单号一般就是它；和别的商户撞号时 BBpay 另生成一个，
 * 在响应的 alipay_out_trade_no 里返回（商户去支付宝账单里对账时用）。
 */
export async function POST(req: Request) {
  let merchantId: string | null = null;
  // 不带 Key 的调试请求只能走沙箱
  let mode: PayMode = "test";
  try {
    const who = await merchantFromRequest(req);
    if (who === "invalid") return NextResponse.json({ error: "API Key 无效或已作废" }, { status: 401 });
    // 线上必须带 Key：不然谁都能往订单库里写，垃圾单多了还会把真订单挤出每天的补查名额
    if (who === "none" && process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "缺少 API Key（Authorization: Bearer bbp_...）" }, { status: 401 });
    }
    if (who !== "none") {
      const blocked = orderBlock(who, who.keyMode, bjToday());
      if (blocked) return NextResponse.json({ error: orderBlockMessage(blocked, who.paidUntil) }, { status: 402 });
      merchantId = who.id;
      mode = who.keyMode;
    }
  } catch (err) {
    if (err instanceof DatabaseRequiredError) return NextResponse.json({ error: err.message }, { status: 503 });
    throw err;
  }
  const client = alipayFor(mode);
  if (!client) return NextResponse.json({ error: new PayModeUnavailableError(mode).message }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const { app_auth_token, out_trade_no, amount, subject, return_url, notify_url, buyer_ip } = body as Record<string, string | undefined>;
  const royaltyFreeze = body.royalty_freeze === true;
  const channel = parsePayChannel(body.channel);
  if (!channel) {
    return NextResponse.json({ error: "channel 只能是 page、wap 或 qr" }, { status: 400 });
  }
  if (buyer_ip !== undefined && (typeof buyer_ip !== "string" || !isIpLiteral(buyer_ip))) {
    return NextResponse.json({ error: "buyer_ip 必须是 IPv4 或 IPv6 地址" }, { status: 400 });
  }
  if (!out_trade_no || !amount || !subject) {
    return NextResponse.json({ error: "缺少 out_trade_no / amount / subject" }, { status: 400 });
  }
  if (!isValidOutTradeNo(out_trade_no)) {
    return NextResponse.json({ error: "out_trade_no 只能包含字母、数字、下划线、中划线，最长 64 位" }, { status: 400 });
  }
  if (isBillingTradeNo(out_trade_no)) {
    return NextResponse.json({ error: `out_trade_no 不能以 ${BILLING_PREFIX} 开头（BBpay 内部保留）` }, { status: 400 });
  }
  // 按单回调：只给带 Key 的商户用，签名用商户「到账通知」（Webhook）页的密钥，所以要先在那里保存过一次
  if (notify_url !== undefined && notify_url !== "") {
    if (typeof notify_url !== "string") return NextResponse.json({ error: "notify_url 必须是字符串" }, { status: 400 });
    const bad = validateWebhookUrl(notify_url, process.env.NODE_ENV !== "production");
    if (bad) return NextResponse.json({ error: `notify_url ${bad}` }, { status: 400 });
    if (!merchantId) return NextResponse.json({ error: "notify_url 要配合 API Key 使用" }, { status: 400 });
    if (!(await getEndpoint(merchantId))) {
      return NextResponse.json({ error: "使用 notify_url 前，请先在后台「到账通知」（Webhook）页保存一次地址，拿到签名密钥" }, { status: 400 });
    }
  }
  // 收款方：
  // - 正式（bbp_live_）：必须用商户绑定支付宝得到的授权令牌代调用，钱进商户自己的账户；
  // - 沙箱（bbp_test_）：用 BBpay 的沙箱应用收款，不扣真钱（沙箱里做不了真实商户授权）；
  //   不带 Key 的调试请求可以在请求体里直接传 app_auth_token。
  let authToken: string | undefined;
  if (mode === "live") {
    authToken = merchantId ? (await getAuthToken(merchantId)) ?? undefined : undefined;
    if (!authToken) {
      return NextResponse.json({ error: "还没有绑定支付宝收款账户，请先在后台「收款账户」扫码绑定" }, { status: 403 });
    }
  } else if (!merchantId) {
    authToken = app_auth_token || undefined;
  }
  try {
    const placed = await placeOrder({
      merchantId,
      mode,
      client,
      authToken,
      orderNo: out_trade_no,
      amount,
      subject,
      channel,
      notifyUrl: notify_url || null,
      returnUrl: return_url,
      royaltyFreeze,
      buyerIp: buyer_ip,
    });
    const base = { out_trade_no, alipay_out_trade_no: placed.alipayNo, livemode: mode === "live", channel };
    // qr 返回的 pay_url / qr_code 都是码串
    sweepAfterResponse(); // 顺手补查几个通知可能丢了的待付款订单
    return NextResponse.json(placed.qrCode ? { ...base, pay_url: placed.qrCode, qr_code: placed.qrCode } : { ...base, pay_url: placed.payUrl });
  } catch (err) {
    if (err instanceof OrderConflictError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof AlipayNotConfiguredError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof AlipayApiError) {
      const hint = qrPayErrorHint(err.subCode);
      return NextResponse.json({ error: hint ?? err.message, sub_code: err.subCode, sub_msg: err.subMsg }, { status: 502 });
    }
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
