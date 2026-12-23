import "server-only";
import { NextResponse } from "next/server";
import { AlipayApiError, alipayFor, PayModeUnavailableError } from "@/lib/alipay/client";
import { AlipayNotConfiguredError } from "@/lib/alipay/config";
import { isIpLiteral, isPaid, qrPayErrorHint, type PayChannel } from "@/lib/alipay/rules";
import { bjToday } from "@/lib/admin/access";
import { channelForUserAgent, orderBlock } from "@/lib/billing/rules";
import { DatabaseRequiredError } from "@/lib/db";
import { getAuthToken } from "@/lib/merchants/alipay-auth";
import { merchantById } from "@/lib/merchants/accounts";
import { OrderConflictError, placeOrder } from "@/lib/orders/place";
import { getOrderStore, type Order } from "@/lib/orders/store";
import { sweepAfterResponse, syncPendingOrder } from "@/lib/orders/sync";
import { siteUrl } from "@/lib/site";
import { validateWebhookUrl } from "@/lib/webhooks/sign";
import { mergeParams, parseSubmit, sameSecret, verifyEpaySign, type EpayParams } from "./rules";
import {
  epayAccountByPid, getEpayOrder, newCashierToken, saveEpayOrder, touchEpayAccount, type EpayAccount,
} from "./store";

/**
 * 易支付协议兼容入口（网关地址 https://<你的域名>/epay/）：
 * - submit.php：浏览器表单提交（GET / POST），302 跳到支付宝收银台或 BBpay 收银页；
 * - mapi.php：服务器调用，返回 JSON { code: 1, trade_no, payurl, qrcode }；
 * - api.php：act=order 查单（pid + key），act=query 查商户。
 * 参数和签名见 rules.ts；付款成功后的通知见 lib/webhooks/deliver.ts（format = epay）。
 */

class EpayError extends Error {}

/** 读请求参数：GET 只有查询串；POST 再加表单体（同一个参数两处值不同时拒绝）。 */
async function readParams(req: Request): Promise<EpayParams> {
  const url = new URL(req.url);
  let form: URLSearchParams | null = null;
  if (req.method === "POST") {
    const type = req.headers.get("content-type") ?? "";
    if (type.includes("multipart/form-data")) {
      const fd = await req.formData();
      form = new URLSearchParams();
      for (const [k, v] of fd.entries()) if (typeof v === "string") form.append(k, v);
    } else {
      form = new URLSearchParams(await req.text());
    }
  }
  const merged = mergeParams(url.searchParams, form);
  if ("error" in merged) throw new EpayError(merged.error);
  return merged.params;
}

/** 收单成功的结果。 */
interface Submitted {
  tradeNo: string;
  /** 订单码支付的码串；网站支付时为空 */
  qrCode: string | null;
  /** 支付宝收银台链接（网站支付）或码串（订单码） */
  alipayUrl: string;
  /** BBpay 收银页（订单码：电脑扫码 / 手机跳支付宝；付完跳回商户的 return_url） */
  cashierUrl: string;
  channel: PayChannel;
}

async function submit(params: EpayParams, opts: { mobile: boolean }): Promise<Submitted> {
  const parsed = parseSubmit(params);
  if ("error" in parsed) throw new EpayError(parsed.error);
  const p = parsed.value;
  const account = await epayAccountByPid(p.pid);
  if (!account) throw new EpayError("商户 ID 不存在或已关闭，请到 BBpay 后台「易支付兼容」页核对");
  if (!verifyEpaySign(params, account.secret)) throw new EpayError("签名错误：请核对商户密钥（BBpay 后台「易支付兼容」页）");
  const merchant = await merchantById(account.merchantId);
  if (!merchant) throw new EpayError("商户不存在");
  const blocked = orderBlock(merchant, account.mode, bjToday());
  if (blocked === "trial") throw new EpayError("BBpay 还在免费体验，正式收款请站长先在 BBpay 后台「账号与续费」页付第一个月月费");
  if (blocked) throw new EpayError(`BBpay 套餐已于 ${merchant.paidUntil} 到期，请站长登录 BBpay 后台续费`);
  const badNotify = validateWebhookUrl(p.notifyUrl, process.env.NODE_ENV !== "production");
  if (badNotify) throw new EpayError(`notify_url ${badNotify}`);

  const client = alipayFor(account.mode);
  if (!client) throw new EpayError(new PayModeUnavailableError(account.mode).message);
  let authToken: string | undefined;
  if (account.mode === "live") {
    authToken = (await getAuthToken(account.merchantId)) ?? undefined;
    if (!authToken) throw new EpayError("站长还没有在 BBpay 后台绑定支付宝收款账户");
  }
  const channel: PayChannel = account.channel === "qr" ? "qr" : (p.mobile || opts.mobile) ? "wap" : "page";
  const token = newCashierToken();
  const cashierUrl = `${await siteUrl()}/epay/pay/${token}`;
  const placed = await placeOrder({
    merchantId: account.merchantId,
    mode: account.mode,
    client,
    authToken,
    orderNo: p.outTradeNo,
    amount: p.money,
    subject: p.name,
    channel,
    notifyUrl: p.notifyUrl,
    notifyFormat: "epay",
    // 网站支付付完先回 BBpay 收银页：确认到账后再带着签好名的参数跳回商户的 return_url
    returnUrl: channel === "qr" ? undefined : cashierUrl,
    buyerIp: p.clientIp && isIpLiteral(p.clientIp) ? p.clientIp : undefined,
  });
  await saveEpayOrder({
    outTradeNo: placed.alipayNo,
    pid: account.pid,
    payType: p.type,
    name: p.name,
    returnUrl: p.returnUrl,
    param: p.param,
    payUrl: placed.payUrl,
    qrCode: placed.qrCode ?? null,
    cashierToken: token,
  });
  await touchEpayAccount(account.pid).catch(() => {});
  sweepAfterResponse(); // 顺手补查几个通知可能丢了的待付款订单
  return { tradeNo: placed.alipayNo, qrCode: placed.qrCode ?? null, alipayUrl: placed.payUrl, cashierUrl, channel };
}

function errorMessage(err: unknown): string | null {
  if (err instanceof EpayError || err instanceof OrderConflictError || err instanceof DatabaseRequiredError
    || err instanceof AlipayNotConfiguredError) return err.message;
  if (err instanceof AlipayApiError) return qrPayErrorHint(err.subCode) ?? `支付宝返回错误：${err.subMsg ?? err.message}`;
  return null;
}

/** submit.php：成功 302 跳走；失败给买家看一个简单的错误页。 */
export async function handleSubmitPhp(req: Request): Promise<Response> {
  try {
    const params = await readParams(req);
    const mobile = channelForUserAgent(req.headers.get("user-agent")) === "wap";
    const r = await submit(params, { mobile });
    // 订单码：去 BBpay 收银页（电脑上显示二维码）；网站支付：直接去支付宝收银台
    return NextResponse.redirect(r.channel === "qr" ? r.cashierUrl : r.alipayUrl, 302);
  } catch (err) {
    const msg = errorMessage(err);
    if (!msg) console.error("[epay submit]", err);
    return errorPage(msg ?? "系统繁忙，请稍后再试");
  }
}

/** mapi.php：返回 JSON，失败也是 HTTP 200 + code=-1（协议惯例，插件按 code 判断）。 */
export async function handleMapiPhp(req: Request): Promise<Response> {
  try {
    const params = await readParams(req);
    const r = await submit(params, { mobile: false });
    return NextResponse.json({
      code: 1,
      msg: "success",
      trade_no: r.tradeNo,
      // 订单码：payurl = BBpay 收银页，qrcode / payurl2 = 支付宝码串（手机打开直接跳支付宝 App）
      payurl: r.channel === "qr" ? r.cashierUrl : r.alipayUrl,
      ...(r.qrCode ? { qrcode: r.qrCode, payurl2: r.qrCode } : {}),
    });
  } catch (err) {
    const msg = errorMessage(err);
    if (!msg) console.error("[epay mapi]", err);
    return NextResponse.json({ code: -1, msg: msg ?? "系统繁忙，请稍后再试" });
  }
}

/** api.php：act=order 查单、act=query 查商户；用明文 key 鉴权（协议如此）。 */
export async function handleApiPhp(req: Request): Promise<Response> {
  try {
    const params = await readParams(req);
    const account = await authByKey(params);
    const act = params.act ?? "";
    if (act === "query") {
      return NextResponse.json({ code: 1, msg: "success", pid: account.pid, active: 1, type: "alipay", livemode: account.mode === "live" });
    }
    if (act === "order") return NextResponse.json(await queryOrder(account, params));
    if (act === "refund") {
      return NextResponse.json({ code: -1, msg: "BBpay 的易支付兼容接口暂不支持退款，请用 BBpay 退款接口 POST /api/vibe/refunds（见网站 /docs）" });
    }
    return NextResponse.json({ code: -1, msg: "不支持的 act（支持 order、query）" });
  } catch (err) {
    const msg = errorMessage(err);
    if (!msg) console.error("[epay api]", err);
    return NextResponse.json({ code: -1, msg: msg ?? "系统繁忙，请稍后再试" });
  }
}

async function authByKey(params: EpayParams): Promise<EpayAccount> {
  const account = params.pid ? await epayAccountByPid(params.pid) : null;
  if (!account || !params.key || !sameSecret(params.key, account.secret)) throw new EpayError("商户 ID 或密钥不对");
  return account;
}

async function queryOrder(account: EpayAccount, params: EpayParams) {
  const store = getOrderStore();
  let order: Order | null = null;
  if (params.trade_no) {
    order = await store.get(params.trade_no);
  } else if (params.out_trade_no) {
    order = await store.getByOrderNo(account.merchantId, params.out_trade_no);
  } else {
    throw new EpayError("缺少 out_trade_no 或 trade_no");
  }
  if (!order || order.merchantId !== account.merchantId || order.mode !== account.mode) throw new EpayError("订单不存在");
  order = await syncPendingOrder(order);
  const extra = await getEpayOrder(order.outTradeNo);
  return {
    code: 1,
    msg: "success",
    trade_no: order.outTradeNo,
    out_trade_no: order.orderNo,
    api_trade_no: order.tradeNo ?? "",
    type: extra?.payType ?? "alipay",
    pid: account.pid,
    addtime: bjTime(order.createdAt),
    endtime: order.paidAt ? bjTime(order.paidAt) : "",
    name: extra?.name ?? order.subject,
    money: order.amount,
    status: isPaid(order.status) ? 1 : 0,
    trade_status: order.status,
    param: extra?.param ?? "",
    buyer: order.buyerLogonId ?? "",
  };
}

/** ISO 时间 → 北京时间 "YYYY-MM-DD HH:mm:ss"（易支付返回的时间格式）。 */
export function bjTime(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 8 * 3600_000);
  return d.toISOString().slice(0, 19).replace("T", " ");
}

function errorPage(msg: string): Response {
  const esc = msg.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>下单失败 · BBpay</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;color:#1d1d1f}
h1{font-size:20px}p{color:#555}small{color:#999}</style></head>
<body><h1>下单失败</h1><p>${esc}</p><small>由 BBpay 提供收款 · 请返回商家网站重试，或联系商家</small></body></html>`;
  return new Response(html, { status: 400, headers: { "content-type": "text/html; charset=utf-8" } });
}
