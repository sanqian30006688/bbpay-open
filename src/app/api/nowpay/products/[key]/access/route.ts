import { NextResponse } from "next/server";
import { nowpayContext, nowpayErrorResponse, safeReturnUrl } from "@/lib/nowpay/http";
import { getNowpay } from "@/lib/nowpay/store";
import { externalBuyerId, isValidBuyerId } from "@/lib/nowpay/rules";

/**
 * GET /api/nowpay/products/:key/access?buyer_id=u_123&return_url=https://...
 * 这个用户现在能不能用这个商品。
 * - 买断 / 时长包：allowed + 有效期；不能用时带 purchase_url（手机上跳转）和 purchase_qr_code（电脑上展示二维码）。
 * - 次数 / 积分包：allowed = 还有余额，带 quota 余额；没余额时调 purchase-links 拿购买链接。
 * 用户买完回到你的网站后，再调一次这个接口确认（不要只凭跳回就放行）。
 */
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const ctx = await nowpayContext(req, key);
  if (ctx instanceof NextResponse) return ctx;
  const { merchant, product } = ctx;

  const url = new URL(req.url);
  const buyerId = url.searchParams.get("buyer_id") ?? "";
  if (!isValidBuyerId(buyerId)) {
    return NextResponse.json({ error: "buyer_id 必填：你系统里的用户 id，1–100 位，不含空格" }, { status: 400 });
  }
  const returnUrl = safeReturnUrl(url.searchParams.get("return_url"));
  if (returnUrl === false) return NextResponse.json({ error: "return_url 必须是 http(s) 地址" }, { status: 400 });

  const buyer = externalBuyerId(merchant.id, buyerId);
  try {
    if (product.billingMode === "QUANTITY") {
      const q = await getNowpay().quotaQuery(product.id, merchant.id, buyer);
      return NextResponse.json({
        product: product.key, buyer_id: buyerId, billing_mode: product.billingMode,
        allowed: q.remaining > 0,
        quota: { unit: q.quotaUnit, total: q.total, used: q.used, remaining: q.remaining, as_of: q.asOf ?? null },
      });
    }
    const r = await getNowpay().purchaseConsult(product.id, merchant.id, buyer, returnUrl);
    return NextResponse.json({
      product: product.key, buyer_id: buyerId, billing_mode: product.billingMode,
      allowed: r.decision === "ALLOW",
      decision: r.decision,
      reason_code: r.reasonCode ?? null,
      valid_from: r.validFrom ?? null,
      valid_until: r.validUntil ?? null,
      purchase_url: r.purchaseUrl ?? null,
      purchase_qr_code: r.purchaseQrCode ?? null,
    });
  } catch (err) {
    return nowpayErrorResponse(err);
  }
}
