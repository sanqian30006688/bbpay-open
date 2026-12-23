import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { NowpayError } from "@/lib/nowpay/api";
import { nowpayContext, nowpayErrorResponse, safeReturnUrl } from "@/lib/nowpay/http";
import { getNowpay } from "@/lib/nowpay/store";
import { externalBuyerId, isValidBuyerId, isValidRequestId, outRequestNo } from "@/lib/nowpay/rules";

/**
 * POST /api/nowpay/products/:key/purchase-links
 * { "buyer_id": "u_123", "sku_id"?: "...", "return_url"?: "https://...", "request_id"?: "..." }
 * 生成购买链接。不传 sku_id，用户在支付宝托管页自己选档位；传了就锁定那一档。
 * request_id 可选：传了的话同一个 request_id 重试拿到的是同一条链接。
 */
export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const ctx = await nowpayContext(req, key);
  if (ctx instanceof NextResponse) return ctx;
  const { merchant, product } = ctx;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const buyerId = typeof body.buyer_id === "string" ? body.buyer_id : "";
  if (!isValidBuyerId(buyerId)) return NextResponse.json({ error: "buyer_id 必填：你系统里的用户 id，1–100 位，不含空格" }, { status: 400 });
  const requestId = body.request_id === undefined ? randomBytes(12).toString("base64url") : String(body.request_id);
  if (!isValidRequestId(requestId)) return NextResponse.json({ error: "request_id 只能包含字母数字和 _ . : -，最长 64 位" }, { status: 400 });
  const skuId = body.sku_id === undefined ? undefined : String(body.sku_id);
  if (skuId !== undefined && !/^[A-Za-z0-9_-]{1,128}$/.test(skuId)) return NextResponse.json({ error: "sku_id 格式不对" }, { status: 400 });
  const returnUrl = safeReturnUrl(body.return_url);
  if (returnUrl === false) return NextResponse.json({ error: "return_url 必须是 http(s) 地址" }, { status: 400 });

  const input = {
    requestNo: outRequestNo(merchant.id, "p", requestId), productId: product.id, ownerId: merchant.id,
    buyerId: externalBuyerId(merchant.id, buyerId), skuId, callbackUrl: returnUrl,
  };
  const np = getNowpay();
  try {
    let link;
    try {
      link = await np.purchaseCreate(input);
    } catch (err) {
      // 结果未知：用同一个 out_request_no 再试一次，支付宝按幂等返回同一条链接
      if (!(err instanceof NowpayError) || !err.unknown) throw err;
      link = await np.purchaseCreate(input);
    }
    return NextResponse.json({
      product: product.key, buyer_id: buyerId, request_id: requestId,
      purchase_url: link.purchaseUrl, purchase_qr_code: link.purchaseQrCode ?? null, expire_time: link.expireTime ?? null,
    });
  } catch (err) {
    return nowpayErrorResponse(err);
  }
}
