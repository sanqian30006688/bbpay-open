import "server-only";
import { NextResponse } from "next/server";
import { AlipayNotConfiguredError } from "@/lib/alipay/config";
import { DatabaseRequiredError } from "@/lib/db";
import { orderBlock, orderBlockMessage } from "@/lib/billing/rules";
import { bjToday } from "@/lib/admin/access";
import type { Merchant } from "@/lib/merchants/accounts";
import { merchantFromRequest } from "@/lib/merchants/session";
import { NowpayError } from "./api";
import { nowpayEnabled, productByKey, type NowpayProduct } from "./store";
import { isValidProductKey } from "./rules";

/** 即刻收接口的公共前置：开关、API Key、套餐到期、商品归属。返回 NextResponse 表示要直接返回错误。 */
export async function nowpayContext(req: Request, productKey: string): Promise<{ merchant: Merchant; product: NowpayProduct } | NextResponse> {
  if (!nowpayEnabled()) {
    return NextResponse.json({ error: "即刻收还没有开放", code: "NOWPAY_NOT_AVAILABLE" }, { status: 503 });
  }
  try {
    const who = await merchantFromRequest(req);
    if (who === "none") return NextResponse.json({ error: "缺少 API Key（Authorization: Bearer bbp_...）" }, { status: 401 });
    if (who === "invalid") return NextResponse.json({ error: "API Key 无效或已作废" }, { status: 401 });
    const blocked = orderBlock(who, who.keyMode, bjToday());
    if (blocked) return NextResponse.json({ error: orderBlockMessage(blocked, who.paidUntil) }, { status: 402 });
    if (!isValidProductKey(productKey)) return NextResponse.json({ error: "商品 key 格式不对" }, { status: 400 });
    const product = await productByKey(who.id, productKey);
    if (!product) return NextResponse.json({ error: `没有 key 为 ${productKey} 的商品，请先在后台「即刻收商品」里创建` }, { status: 404 });
    return { merchant: who, product };
  } catch (err) {
    if (err instanceof DatabaseRequiredError) return NextResponse.json({ error: err.message }, { status: 503 });
    throw err;
  }
}

/** 支付宝错误 → 接口响应。结果未知的给 503，让商户用同样的参数重试。 */
export function nowpayErrorResponse(err: unknown): NextResponse {
  if (err instanceof NowpayError) {
    if (err.unknown) {
      return NextResponse.json({ error: "支付宝暂时繁忙，请用同样的参数重试", code: "ALIPAY_BUSY" }, { status: 503 });
    }
    return NextResponse.json({ error: err.subMsg || "支付宝拒绝了这次请求", code: err.subCode ?? err.code }, { status: 422 });
  }
  if (err instanceof AlipayNotConfiguredError || err instanceof DatabaseRequiredError) {
    return NextResponse.json({ error: "服务暂时不可用，请稍后再试" }, { status: 503 });
  }
  console.error("[nowpay]", err);
  return NextResponse.json({ error: "支付宝暂时无法访问，请用同样的参数重试", code: "ALIPAY_UNREACHABLE" }, { status: 503 });
}

/** 商户传来的跳回地址：只允许 http(s)。 */
export function safeReturnUrl(v: unknown): string | undefined | false {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || v.length > 512) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : false;
  } catch {
    return false;
  }
}
