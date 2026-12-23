import "server-only";
import { createPagePayUrl, createQrPay } from "@/lib/alipay/page-pay";
import { AlipayApiError, type AlipayClient } from "@/lib/alipay/client";
import type { PayMode } from "@/lib/alipay/config";
import { alipayErrorSummary, fallbackTradeNo, formatAmount, sameAmount, type PayChannel } from "@/lib/alipay/rules";
import { randomToken } from "@/lib/merchants/crypto";
import { effectiveChannel } from "@/lib/alipay/wap-off";
import { getOrderStore, type NotifyFormat } from "./store";

/**
 * 下单的公共部分（/api/vibe/orders 和易支付兼容入口共用）：先落库，再向支付宝要支付链接 / 订单码。
 * 参数校验、鉴权、收款方（app_auth_token）由调用方先处理好。
 */
export interface PlaceOrderInput {
  merchantId: string | null;
  mode: PayMode;
  client: AlipayClient;
  /** 正式订单 = 商户授权令牌；沙箱不传（用 BBpay 沙箱应用收款） */
  authToken?: string;
  /** 商户自己的订单号 */
  orderNo: string;
  amount: string;
  subject: string;
  channel: PayChannel;
  notifyUrl?: string | null;
  notifyFormat?: NotifyFormat | null;
  returnUrl?: string;
  royaltyFreeze?: boolean;
  buyerIp?: string;
}

export interface PlacedOrder {
  /** 发给支付宝的单号（一般等于 orderNo，和别的商户撞号时另生成） */
  alipayNo: string;
  /** 支付宝收银台链接；订单码支付时就是码串 */
  payUrl: string;
  /** 订单码支付的码串（https://qr.alipay.com/…） */
  qrCode?: string;
  /** 这个订单号之前已经下过（金额一致、还没付款），这次只是重新拿了一次链接 */
  reused: boolean;
}

/** 同一个订单号已经存在，但金额不同、已付款 / 关闭，或不是同一种下单方式。 */
export class OrderConflictError extends Error {
  constructor() {
    super("订单号已存在（金额不同或已付款/关闭）");
  }
}

export async function placeOrder(placeInput: PlaceOrderInput): Promise<PlacedOrder> {
  // 商户的手机网站支付被支付宝停用（ALIPAY_WAP_OFF）时，手机订单改走电脑网站支付收银台
  const input = { ...placeInput, channel: effectiveChannel(placeInput.channel, placeInput.merchantId, process.env) };
  const store = getOrderStore();
  // 先落库：异步通知到达时要靠它核对金额。同一个订单号重复下单时，金额一致且还没付款就重新给链接
  const order = {
    orderNo: input.orderNo,
    merchantId: input.merchantId,
    mode: input.mode,
    notifyUrl: input.notifyUrl || null,
    notifyFormat: input.notifyFormat ?? null,
    channel: input.channel,
    subject: input.subject.slice(0, 256),
    amount: formatAmount(input.amount),
  } as const;
  let alipayNo = input.orderNo;
  let reused = false;
  let created = await store.create({ ...order, outTradeNo: alipayNo });
  if (created === "duplicate_trade") {
    // 别的商户已经用过这个单号：换一个发给支付宝，商户这边照样用自己的订单号
    alipayNo = fallbackTradeNo(Date.now(), randomToken(9));
    created = await store.create({ ...order, outTradeNo: alipayNo });
    if (created === "duplicate_trade") throw new Error("生成支付宝单号失败，请重试");
  }
  if (created === "duplicate_order") {
    const existing = await store.getByOrderNo(input.merchantId, input.orderNo);
    if (!existing || existing.mode !== input.mode || !sameAmount(existing.amount, input.amount)
      || existing.status !== "WAIT_BUYER_PAY" || (existing.notifyFormat ?? null) !== order.notifyFormat) {
      throw new OrderConflictError();
    }
    alipayNo = existing.outTradeNo;
    reused = true;
  }
  if (input.channel === "qr") {
    // 订单码支付要先向支付宝预下单拿码串；失败时订单留在本地待付款，同一个单号可以直接重试。
    // 支付宝的报错记在订单上（后台订单列表能看到），客服不用再找商户要截图
    let qrCode: string;
    try {
      qrCode = await createQrPay({
        appAuthToken: input.authToken,
        outTradeNo: alipayNo,
        amount: input.amount,
        subject: input.subject,
        royaltyFreeze: input.royaltyFreeze,
        buyerIp: input.buyerIp,
        client: input.client,
      });
    } catch (err) {
      if (err instanceof AlipayApiError) {
        await store.setLastError(alipayNo, alipayErrorSummary(err.subCode, err.subMsg, err.code)).catch(() => {});
      }
      throw err;
    }
    if (reused) await store.setLastError(alipayNo, null).catch(() => {});
    return { alipayNo, payUrl: qrCode, qrCode, reused };
  }
  const payUrl = createPagePayUrl({
    appAuthToken: input.authToken,
    outTradeNo: alipayNo,
    amount: input.amount,
    subject: input.subject,
    returnUrl: input.returnUrl,
    channel: input.channel,
    royaltyFreeze: input.royaltyFreeze,
    client: input.client,
  });
  return { alipayNo, payUrl, reused };
}
