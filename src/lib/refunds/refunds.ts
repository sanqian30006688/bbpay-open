import "server-only";
import { requireSql } from "@/lib/db";
import { randomToken } from "@/lib/merchants/crypto";
import { getAuthToken } from "@/lib/merchants/alipay-auth";
import { alipayFor, AlipayApiError, PayModeUnavailableError } from "@/lib/alipay/client";
import { queryRefund, refundTrade } from "@/lib/alipay/page-pay";
import { formatAmount } from "@/lib/alipay/rules";
import type { Order } from "@/lib/orders/store";
import { onRefundSucceeded } from "@/lib/webhooks/deliver";
import { exceedsRefundable, REFUND_ERROR_HINT, refundErrorOutcome, refundResponseOutcome, type RefundStatus } from "./rules";

/**
 * 退款。流程：
 * 1. 锁住订单行，核对「已成功 + 处理中」的退款加上这次不超过订单金额，记一条 pending；
 * 2. 调 alipay.trade.refund（正式订单用商户的授权令牌）；fund_change=Y 即成功，否则再查一次退款；
 * 3. 结果不明（系统错误、网络）保持 pending，商户用同一个退款单号再调一次即可，不会重复退；
 * 4. 成功后推 refund.succeeded（Webhook 或按单回调）。
 * 钱从商户自己的支付宝账户退给买家，BBpay 不经手资金。
 */

export interface Refund {
  refundNo: string;
  amount: string;
  reason: string | null;
  status: RefundStatus;
  error: string | null;
  createdAt: string;
  succeededAt: string | null;
}

type Row = {
  id: string; refund_no: string; amount: string; reason: string | null; status: RefundStatus; error: string | null;
  created_at: Date; succeeded_at: Date | null;
};

const fromRow = (r: Row): Refund => ({
  refundNo: r.refund_no, amount: r.amount, reason: r.reason, status: r.status, error: r.error,
  createdAt: r.created_at.toISOString(), succeededAt: r.succeeded_at?.toISOString() ?? null,
});

export class RefundError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

/** API 返回的退款对象。 */
export function refundJson(r: Refund) {
  return {
    out_refund_no: r.refundNo,
    refund_amount: r.amount,
    status: r.status,
    reason: r.reason,
    error: r.error,
    created_at: r.createdAt,
    succeeded_at: r.succeededAt,
  };
}

/** 订单的退款记录（旧的在前）。 */
export async function listRefunds(orderTradeNo: string): Promise<Refund[]> {
  const sql = await requireSql();
  const rows = await sql<Row[]>`select * from refunds where order_trade_no = ${orderTradeNo} order by created_at`;
  return rows.map(fromRow);
}

/** 已退成功的总额。 */
export function refundedTotal(refunds: Refund[]): string {
  const cents = refunds.filter((r) => r.status === "succeeded").reduce((s, r) => s + Math.round(Number(r.amount) * 100), 0);
  return (cents / 100).toFixed(2);
}

/** 正式订单用商户的授权令牌、在正式应用里退；沙箱订单在 BBpay 沙箱应用里退。 */
async function clientFor(order: Order) {
  const client = alipayFor(order.mode);
  if (!client) throw new RefundError(new PayModeUnavailableError(order.mode).message, 503);
  let token: string | undefined;
  if (order.mode === "live") {
    token = order.merchantId ? (await getAuthToken(order.merchantId)) ?? undefined : undefined;
    if (!token) throw new RefundError("支付宝收款账户已解除绑定，无法退款，请先在后台「收款账户」重新绑定", 409);
  }
  return { client, token };
}

/**
 * 发起（或重试）一笔退款。同一个 refundNo 再调：已成功直接返回；处理中 / 失败会用同样的单号和金额再向支付宝请求一次。
 */
export async function createRefund(
  order: Order,
  input: { refundNo: string; amount: string; reason?: string },
): Promise<{ refund: Refund; refunds: Refund[] }> {
  if (!order.merchantId) throw new RefundError("只能退带 API Key 下的订单", 400);
  const amount = formatAmount(input.amount);
  const sql = await requireSql();

  // 同一个退款单号已经成功：直接返回（全额退款后交易已关闭，重放也要能拿到结果）
  const [done] = await sql<Row[]>`
    select * from refunds where order_trade_no = ${order.outTradeNo} and refund_no = ${input.refundNo} and status = 'succeeded'`;
  if (done) {
    if (formatAmount(done.amount) !== amount) throw new RefundError("这个退款单号已经用过，金额和这次不一样", 409);
    return { refund: fromRow(done), refunds: await listRefunds(order.outTradeNo) };
  }
  if (order.status !== "TRADE_SUCCESS") {
    const why = order.status === "TRADE_FINISHED" ? "交易已完结，支付宝不允许再退款"
      : order.status === "TRADE_CLOSED" ? "交易已关闭（未付款或已全额退款），不能再退款"
      : "订单还没有付款成功，不能退款";
    throw new RefundError(why, 409);
  }

  // 1. 锁订单 → 核对金额 → 记 pending（或把同单号失败过的改回 pending）
  const claimed = await sql.begin(async (tx) => {
    await tx`select 1 from orders where out_trade_no = ${order.outTradeNo} for update`;
    const [existing] = await tx<Row[]>`
      select * from refunds where order_trade_no = ${order.outTradeNo} and refund_no = ${input.refundNo}`;
    if (existing) {
      if (formatAmount(existing.amount) !== amount) throw new RefundError("这个退款单号已经用过，金额和这次不一样", 409);
      if (existing.status === "succeeded") return { row: existing, call: false };
    }
    const [{ total }] = await tx<{ total: string }[]>`
      select coalesce(sum(amount), 0)::text as total from refunds
      where order_trade_no = ${order.outTradeNo} and status in ('pending', 'succeeded')
        and refund_no <> ${input.refundNo}`;
    if (exceedsRefundable(order.amount, formatAmountSafe(total), amount)) {
      throw new RefundError(`累计退款不能超过订单金额 ¥${order.amount}（已退或处理中 ¥${formatAmountSafe(total)}）`, 409);
    }
    if (existing) {
      const [row] = await tx<Row[]>`
        update refunds set status = 'pending', error = null where id = ${existing.id} returning *`;
      return { row, call: true };
    }
    const [row] = await tx<Row[]>`
      insert into refunds (id, merchant_id, order_trade_no, refund_no, amount, reason)
      values (${`re_${randomToken(12)}`}, ${order.merchantId}, ${order.outTradeNo}, ${input.refundNo}, ${amount},
        ${input.reason?.slice(0, 256) || null})
      returning *`;
    return { row, call: true };
  });

  let row = claimed.row;
  if (claimed.call) {
    const result = await callAlipay(order, row);
    row = result.row;
    if (result.newlySucceeded) await notifySucceeded(order, row);
  }
  const refunds = await listRefunds(order.outTradeNo);
  return { refund: fromRow(row), refunds };
}

/** 查单时顺手把「处理中」的退款再向支付宝确认一次（距发起超过 10 秒的）。 */
export async function refreshPendingRefunds(order: Order): Promise<Refund[]> {
  const sql = await requireSql();
  const pending = await sql<Row[]>`
    select * from refunds where order_trade_no = ${order.outTradeNo} and status = 'pending'
      and created_at < now() - interval '10 seconds'`;
  for (const r of pending) {
    try {
      const { client, token } = await clientFor(order);
      const res = await queryRefund(order.outTradeNo, r.refund_no, token, client);
      if (res.refundStatus === "REFUND_SUCCESS") {
        const done = await markSucceeded(r.id);
        if (done) await notifySucceeded(order, done);
      }
    } catch (err) {
      console.warn("[refund] 查询退款失败", order.outTradeNo, r.refund_no, (err as Error).message);
    }
  }
  return listRefunds(order.outTradeNo);
}

async function callAlipay(order: Order, row: Row): Promise<{ row: Row; newlySucceeded: boolean }> {
  const sql = await requireSql();
  const { client, token } = await clientFor(order);
  try {
    const res = await refundTrade(
      { outTradeNo: order.outTradeNo, amount: row.amount, outRequestNo: row.refund_no, reason: row.reason ?? undefined },
      token, client,
    );
    if (refundResponseOutcome(res.fundChange) === "succeeded") return succeed(row);
    // fund_change=N：可能是重复请求（之前已退成功），也可能还没处理完，查一次为准
    const q = await queryRefund(order.outTradeNo, row.refund_no, token, client).catch(() => null);
    if (q?.refundStatus === "REFUND_SUCCESS") return succeed(row);
    return { row, newlySucceeded: false };
  } catch (err) {
    const subCode = err instanceof AlipayApiError ? err.subCode : undefined;
    if (refundErrorOutcome(subCode) === "pending") {
      console.warn("[refund] 结果未知，保持处理中", order.outTradeNo, row.refund_no, (err as Error).message);
      const [r] = await sql<Row[]>`update refunds set error = ${(err as Error).message.slice(0, 300)} where id = ${row.id} returning *`;
      return { row: r ?? row, newlySucceeded: false };
    }
    const msg = (subCode && REFUND_ERROR_HINT[subCode]) || (err as AlipayApiError).subMsg || (err as Error).message;
    const [r] = await sql<Row[]>`
      update refunds set status = 'failed', error = ${`${msg}${subCode ? `（${subCode}）` : ""}`.slice(0, 300)}
      where id = ${row.id} and status <> 'succeeded' returning *`;
    return { row: r ?? row, newlySucceeded: false };
  }
}

async function succeed(row: Row): Promise<{ row: Row; newlySucceeded: boolean }> {
  const done = await markSucceeded(row.id);
  if (done) return { row: done, newlySucceeded: true };
  const sql = await requireSql();
  const [fresh] = await sql<Row[]>`select * from refunds where id = ${row.id}`;
  return { row: fresh ?? row, newlySucceeded: false };
}

/** 只有从非成功变成成功时返回这一行（保证 refund.succeeded 只推一次）。 */
async function markSucceeded(id: string): Promise<Row | null> {
  const sql = await requireSql();
  const [r] = await sql<Row[]>`
    update refunds set status = 'succeeded', error = null, succeeded_at = now()
    where id = ${id} and status <> 'succeeded' returning *`;
  return r ?? null;
}

async function notifySucceeded(order: Order, row: Row) {
  const refunds = await listRefunds(order.outTradeNo);
  await onRefundSucceeded(order, { refundNo: row.refund_no, amount: row.amount, reason: row.reason }, refundedTotal(refunds));
}

function formatAmountSafe(total: string): string {
  return (Math.round(Number(total) * 100) / 100).toFixed(2);
}
