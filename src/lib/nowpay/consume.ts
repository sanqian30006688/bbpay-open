import "server-only";
import { NextResponse } from "next/server";
import { NowpayError, type Consumption } from "./api";
import { dropConsumption, getNowpay, saveConsumption, type ConsumptionRecord, type NowpayProduct } from "./store";

/** 接口返回给商户的扣减结果（buyer_id 去掉 BBpay 加的商户前缀）。 */
export function consumptionView(merchantId: string, product: NowpayProduct, r: ConsumptionRecord) {
  const prefix = `${merchantId}.`;
  return {
    request_id: r.requestId,
    product: product.key,
    buyer_id: r.buyerId.startsWith(prefix) ? r.buyerId.slice(prefix.length) : r.buyerId,
    amount: r.amount,
    status: r.status,
    consumed: r.status === "SUCCEEDED" ? r.consumed ?? r.amount : 0,
    remaining: r.remaining ?? null,
    unit: r.quotaUnit ?? product.quotaUnit ?? null,
    consume_order_id: r.consumeOrderId ?? null,
    reason_code: r.reasonCode ?? null,
    created_at: r.createdAt,
  };
}

/**
 * 推进一条扣减：verifyFirst=false 时先查（结果未知后的重试），查不到再扣。
 * out_request_no 由商户 id + request_id 决定，所以重复调用支付宝也只会扣一次。
 * 支付宝明确拒绝 → 删除记录并返回 422；仍未知 → 保持 PROCESSING，返回 202 让商户稍后再查。
 */
export async function driveConsumption(merchantId: string, product: NowpayProduct, rec: ConsumptionRecord, verifyFirst: boolean): Promise<NextResponse> {
  const np = getNowpay();
  const key = { requestNo: rec.outRequestNo, productId: product.id, ownerId: merchantId, buyerId: rec.buyerId };
  let c: Consumption | null = null;
  try {
    if (!verifyFirst) c = await np.quotaRefresh(key);
    if (c === null) c = await np.quotaVerify({ ...key, amount: rec.amount, reason: rec.reason });
    if (c.status === "PROCESSING") c = (await np.quotaRefresh(key)) ?? c;
  } catch (err) {
    if (err instanceof NowpayError && !err.unknown) {
      await dropConsumption(rec.outRequestNo);
      return NextResponse.json({ error: err.subMsg || "支付宝拒绝了这次扣减", code: err.subCode ?? err.code }, { status: 422 });
    }
    console.error("[nowpay] consumption unknown", rec.outRequestNo, err);
    return NextResponse.json(consumptionView(merchantId, product, { ...rec, status: "PROCESSING" }), { status: 202 });
  }
  if (c.recorded === false) {
    // 余额不足：支付宝没受理，不占用 request_id，用户买了次数包后同一个 request_id 可以再扣
    await dropConsumption(rec.outRequestNo);
    return NextResponse.json(consumptionView(merchantId, product, { ...rec, ...c }));
  }
  await saveConsumption(rec.outRequestNo, c);
  const view = consumptionView(merchantId, product, { ...rec, ...c });
  return NextResponse.json(view, { status: c.status === "PROCESSING" ? 202 : 200 });
}
