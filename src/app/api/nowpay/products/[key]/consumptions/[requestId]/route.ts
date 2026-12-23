import { NextResponse } from "next/server";
import { nowpayContext } from "@/lib/nowpay/http";
import { consumptionView, driveConsumption } from "@/lib/nowpay/consume";
import { getConsumption } from "@/lib/nowpay/store";

/** GET /api/nowpay/products/:key/consumptions/:request_id —— 查一笔扣减的结果；还在处理的会去支付宝查最新状态。 */
export async function GET(req: Request, { params }: { params: Promise<{ key: string; requestId: string }> }) {
  const { key, requestId } = await params;
  const ctx = await nowpayContext(req, key);
  if (ctx instanceof NextResponse) return ctx;
  const { merchant, product } = ctx;
  const rec = await getConsumption(merchant.id, requestId);
  if (!rec || rec.productId !== product.id) return NextResponse.json({ error: "没有这笔扣减" }, { status: 404 });
  if (rec.status !== "PROCESSING") return NextResponse.json(consumptionView(merchant.id, product, rec));
  return driveConsumption(merchant.id, product, rec, false);
}
