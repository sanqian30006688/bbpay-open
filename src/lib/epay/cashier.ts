import "server-only";
import { isPaid } from "@/lib/alipay/rules";
import { getOrderStore, type Order } from "@/lib/orders/store";
import { syncPendingOrder } from "@/lib/orders/sync";
import { signParams, successFields, withQuery } from "./rules";
import { epayAccountByPid, epayOrderByToken, type EpayOrder } from "./store";

export type CashierState =
  | { kind: "missing" }
  | { kind: "paid"; order: Order; epay: EpayOrder; next: string | null }
  | { kind: "closed"; order: Order; epay: EpayOrder }
  | { kind: "pending"; order: Order; epay: EpayOrder };

/**
 * 收银页 /epay/pay/<令牌> 的当前状态。待付款的先向支付宝补查一次。
 * 付款成功且商户给了 return_url：next = 带上签好名的易支付参数的跳回地址（和异步通知同一套字段和签名）。
 * 注意：跳回只是让买家回到商户网站，到账以异步通知 / 查单为准（文档里也这么写）。
 */
export async function cashierState(token: string): Promise<CashierState> {
  const epay = await epayOrderByToken(token);
  if (!epay) return { kind: "missing" };
  const local = await getOrderStore().get(epay.outTradeNo);
  if (!local) return { kind: "missing" };
  const order = await syncPendingOrder(local);
  if (isPaid(order.status)) return { kind: "paid", order, epay, next: await returnTarget(order, epay) };
  if (order.status === "TRADE_CLOSED") return { kind: "closed", order, epay };
  return { kind: "pending", order, epay };
}

async function returnTarget(order: Order, epay: EpayOrder): Promise<string | null> {
  if (!epay.returnUrl) return null;
  const account = await epayAccountByPid(epay.pid);
  if (!account) return epay.returnUrl;
  const fields = successFields({
    pid: epay.pid, tradeNo: order.outTradeNo, outTradeNo: order.orderNo, type: epay.payType,
    name: epay.name, money: order.amount, param: epay.param,
  });
  return withQuery(epay.returnUrl, signParams(fields, account.secret));
}
