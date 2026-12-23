import "server-only";
import { after } from "next/server";
import { alipayFor, AlipayApiError } from "@/lib/alipay/client";
import { queryTrade } from "@/lib/alipay/page-pay";
import { isTradeStatus } from "@/lib/alipay/rules";
import { getAuthToken } from "@/lib/merchants/alipay-auth";
import { onOrderUpdated } from "@/lib/webhooks/deliver";
import { getOrderStore, type Order } from "./store";

/**
 * 待付款的订单向支付宝补查一次（异步通知可能晚到），状态变了就写回并推通知。
 * 查不到（买家还没打开收银台）、收款账户已解绑、网络出错时原样返回本地订单，不抛错。
 */
export async function syncPendingOrder(order: Order): Promise<Order> {
  if (order.status !== "WAIT_BUYER_PAY") return order;
  const client = alipayFor(order.mode);
  if (!client) return order;
  const token = order.mode === "live" && order.merchantId ? (await getAuthToken(order.merchantId)) ?? undefined : undefined;
  if (order.mode === "live" && !token) return order;
  let res;
  try {
    res = await queryTrade(order.outTradeNo, token, client);
  } catch (err) {
    if (!(err instanceof AlipayApiError)) console.error("[order sync] 查单失败", order.outTradeNo, err);
    return order;
  }
  if (!isTradeStatus(res.tradeStatus)) return order;
  const extra = res as { buyerLogonId?: string; sendPayDate?: string };
  const result = await getOrderStore().applyTradeUpdate({
    outTradeNo: order.outTradeNo,
    status: res.tradeStatus,
    tradeNo: res.tradeNo,
    buyerLogonId: extra.buyerLogonId,
    paidAt: extra.sendPayDate,
  });
  if (!result) return order;
  if (result.changed) after(() => onOrderUpdated(result.order, result.previousStatus));
  return result.order;
}

export interface SweepResult {
  /** 查了几个单 */
  checked: number;
  /** 其中几个状态有变化（已付款 / 已关闭），已经推了通知 */
  updated: number;
}

/**
 * 补查一批「下单超过 20 分钟还在待付款」的订单（规则见 sweep-rules.ts），兜住支付宝丢了的异步通知。
 * 每天的定时任务查一大批；收到支付宝通知、有人下单时顺手查几个。出错不抛。
 */
export async function sweepPendingOrders(limit: number): Promise<SweepResult> {
  let batch: Order[];
  try {
    batch = await getOrderStore().claimSweepBatch(limit);
  } catch (err) {
    console.error("[order sweep] 取待补查订单失败", err);
    return { checked: 0, updated: 0 };
  }
  let updated = 0;
  // 一次查几个，别一下子把支付宝接口打满
  for (let i = 0; i < batch.length; i += 5) {
    const done = await Promise.all(batch.slice(i, i + 5).map((o) => syncPendingOrder(o)));
    updated += done.filter((o, j) => o.status !== batch[i + j].status).length;
  }
  if (updated) console.info("[order sweep] 补查到状态变化", updated, "/", batch.length);
  return { checked: batch.length, updated };
}

/** 响应发出去之后顺手补查几个（不拖慢当前请求）。 */
export function sweepAfterResponse(limit = 3): void {
  after(() => sweepPendingOrders(limit).then(() => undefined));
}
