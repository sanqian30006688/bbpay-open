import { NextResponse } from "next/server";
import { nowpayContext } from "@/lib/nowpay/http";
import { consumptionView, driveConsumption } from "@/lib/nowpay/consume";
import { getConsumption, insertConsumption } from "@/lib/nowpay/store";
import { externalBuyerId, isValidBuyerId, isValidRequestId, outRequestNo } from "@/lib/nowpay/rules";

/**
 * POST /api/nowpay/products/:key/consumptions
 * { "buyer_id": "u_123", "amount": 1, "reason": "生成一篇文章", "request_id": "task-8842" }
 * 扣用户的次数 / 积分（只适用于次数 / 积分包商品）。
 * request_id 必填，用来防重复：同一个 request_id 无论重试多少次只扣一次，返回同一个结果。
 * 返回 200 = 有结果（status 为 SUCCEEDED 或 FAILED；余额不足的 FAILED 不占用 request_id，用户充值后可用同一个 request_id 重试）；202 = 还在处理，稍后 GET .../consumptions/:request_id 查询。
 */
export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const ctx = await nowpayContext(req, key);
  if (ctx instanceof NextResponse) return ctx;
  const { merchant, product } = ctx;
  if (product.billingMode !== "QUANTITY") {
    return NextResponse.json({ error: "这个商品不是次数 / 积分包，不需要扣减；用 access 接口判断能不能用" }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const buyerId = typeof body.buyer_id === "string" ? body.buyer_id : "";
  const requestId = typeof body.request_id === "string" ? body.request_id : "";
  const amount = body.amount === undefined ? 1 : body.amount;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!isValidBuyerId(buyerId)) return NextResponse.json({ error: "buyer_id 必填：你系统里的用户 id，1–100 位，不含空格" }, { status: 400 });
  if (!isValidRequestId(requestId)) return NextResponse.json({ error: "request_id 必填，只能包含字母数字和 _ . : -，最长 64 位" }, { status: 400 });
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 1 || amount > 1_000_000) {
    return NextResponse.json({ error: "amount 必须是 1 到 1000000 之间的整数" }, { status: 400 });
  }
  if (!reason || reason.length > 256) return NextResponse.json({ error: "reason 必填（最多 256 字），会显示在用户的使用记录里" }, { status: 400 });

  const fields = {
    outRequestNo: outRequestNo(merchant.id, "c", requestId), requestId, productId: product.id,
    buyerId: externalBuyerId(merchant.id, buyerId), amount, reason,
  };
  const fresh = await insertConsumption(merchant.id, fields);
  if (fresh) return driveConsumption(merchant.id, product, fresh, true);

  // 同一个 request_id 之前提交过
  const prev = await getConsumption(merchant.id, requestId);
  if (!prev) return NextResponse.json({ error: "请用同样的参数重试" }, { status: 409 });
  if (prev.productId !== product.id || prev.buyerId !== fields.buyerId || prev.amount !== amount) {
    return NextResponse.json({ error: "这个 request_id 已经用于另一笔扣减（商品、用户或数量不同）", code: "REQUEST_ID_REUSED" }, { status: 409 });
  }
  if (prev.status !== "PROCESSING") return NextResponse.json(consumptionView(merchant.id, product, prev));
  return driveConsumption(merchant.id, product, prev, false);
}
