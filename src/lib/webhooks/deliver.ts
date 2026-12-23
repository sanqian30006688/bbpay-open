import "server-only";
import { requireSql, getSql } from "@/lib/db";
import { randomToken } from "@/lib/merchants/crypto";
import type { Order } from "@/lib/orders/store";
import type { TradeStatus } from "@/lib/alipay/rules";
import { epayAccountByPid, getEpayOrder } from "@/lib/epay/store";
import { isEpayAck, signParams, successFields, withQuery } from "@/lib/epay/rules";
import {
  eventForStatus, formSign, MAX_ATTEMPTS, newWebhookSecret, retryDelay, SIGNATURE_HEADER, signatureHeader, type WebhookEvent,
} from "./sign";

/**
 * Webhook 推送。订单状态往前走（付款成功 / 关闭）时给商户的网站发 POST：
 *   请求体 JSON：{ id, type, created, data: { out_trade_no, ... } }
 *   请求头：BBpay-Signature（验签见 sign.ts）、BBpay-Event、BBpay-Delivery
 * 商户 8 秒内返回 2xx 算成功；否则按 1m/5m/30m/2h/6h/12h/24h 重试，共 8 次。
 * 同一事件可能送达多次（比如商户处理成功但响应超时），商户要按 data.out_trade_no 去重。
 *
 * 按单回调：下单时带了 notify_url 的订单，改为往 notify_url POST 表单（formFields + timestamp / notify_id / sign，
 * 签名见 sign.ts 的 formSign），不再推商户的 Webhook 地址。重试规则一样。签名密钥仍是商户「到账通知」（Webhook）页的密钥。
 *
 * 易支付兼容入口下的单（order.notifyFormat = epay）：付款成功时按易支付格式 GET 商户的 notify_url
 * （参数见 lib/epay/rules.ts 的 successFields，用该 pid 当时的 MD5 密钥签名），商户回 success 才算送达，重试规则一样。
 * 这类订单的关闭 / 退款事件没有易支付格式，商户配了 Webhook 地址的话照常推 JSON。
 */

const TIMEOUT_MS = 8000;

export interface Endpoint { url: string; secret: string; updatedAt: string }

export interface Delivery {
  id: string;
  eventType: WebhookEvent;
  outTradeNo: string | null;
  status: "pending" | "succeeded" | "failed";
  attempts: number;
  lastStatusCode: number | null;
  lastError: string | null;
  nextAttemptAt: string;
  deliveredAt: string | null;
  createdAt: string;
  /** 请求体原文（后台「查看内容」用） */
  payload?: string;
}

// ---------- 地址和密钥 ----------

export async function getEndpoint(merchantId: string): Promise<Endpoint | null> {
  const sql = await requireSql();
  const rows = await sql<{ url: string; secret: string; updated_at: Date }[]>`
    select url, secret, updated_at from webhook_endpoints where merchant_id = ${merchantId}`;
  return rows[0] ? { url: rows[0].url, secret: rows[0].secret, updatedAt: rows[0].updated_at.toISOString() } : null;
}

/** 保存地址；第一次保存时生成密钥，之后改地址不换密钥。 */
export async function saveEndpoint(merchantId: string, url: string): Promise<Endpoint> {
  const sql = await requireSql();
  const rows = await sql<{ url: string; secret: string; updated_at: Date }[]>`
    insert into webhook_endpoints (merchant_id, url, secret) values (${merchantId}, ${url}, ${newWebhookSecret()})
    on conflict (merchant_id) do update set url = excluded.url, updated_at = now()
    returning url, secret, updated_at`;
  return { url: rows[0].url, secret: rows[0].secret, updatedAt: rows[0].updated_at.toISOString() };
}

export async function rotateSecret(merchantId: string): Promise<void> {
  const sql = await requireSql();
  await sql`update webhook_endpoints set secret = ${newWebhookSecret()}, updated_at = now() where merchant_id = ${merchantId}`;
}

export async function deleteEndpoint(merchantId: string): Promise<void> {
  const sql = await requireSql();
  await sql`delete from webhook_endpoints where merchant_id = ${merchantId}`;
}

// ---------- 事件 ----------

function orderData(o: Order) {
  return {
    out_trade_no: o.orderNo,
    alipay_out_trade_no: o.outTradeNo,
    trade_no: o.tradeNo,
    trade_status: o.status,
    amount: o.amount,
    subject: o.subject,
    channel: o.channel,
    buyer_logon_id: o.buyerLogonId,
    paid_at: o.paidAt,
    created_at: o.createdAt,
  };
}

async function enqueue(merchantId: string, type: WebhookEvent, data: object, outTradeNo: string | null, livemode: boolean): Promise<string> {
  const sql = await requireSql();
  const id = `evt_${randomToken(12)}`;
  const payload = JSON.stringify({ id, type, created: new Date().toISOString(), livemode, data });
  await sql`
    insert into webhook_deliveries (id, merchant_id, event_type, out_trade_no, payload)
    values (${id}, ${merchantId}, ${type}, ${outTradeNo}, ${payload})`;
  return id;
}

/** 退款成功事件附带的字段。 */
export interface RefundInfo { refundNo: string; amount: string; reason: string | null }

/** 按单回调的表单字段（不含 timestamp / notify_id / sign，这三个每次发送时现算）。 */
export function formFields(type: WebhookEvent, o: Order, refund?: RefundInfo & { refundedAmount: string }): Record<string, string> {
  const extra: Record<string, string> = refund
    ? { refund_no: refund.refundNo, refund_amount: refund.amount, refunded_amount: refund.refundedAmount }
    : {};
  return {
    ...extra,
    event: type,
    out_trade_no: o.orderNo,
    trade_no: o.tradeNo ?? "",
    trade_status: o.status,
    amount: o.amount,
    livemode: o.mode === "live" ? "true" : "false",
    paid_at: o.paidAt ?? "",
  };
}

/** 易支付格式的付款成功通知（payload 存未签名的字段，发送时用 pid 当前的密钥签名）。 */
async function enqueueEpay(merchantId: string, order: Order, url: string): Promise<string | null> {
  const extra = await getEpayOrder(order.outTradeNo);
  if (!extra) {
    console.error("[webhook] 易支付订单缺少附加信息", order.outTradeNo);
    return null;
  }
  const fields = successFields({
    pid: extra.pid, tradeNo: order.outTradeNo, outTradeNo: order.orderNo, type: extra.payType,
    name: extra.name, money: order.amount, param: extra.param,
  });
  const sql = await requireSql();
  const id = `evt_${randomToken(12)}`;
  await sql`
    insert into webhook_deliveries (id, merchant_id, event_type, out_trade_no, payload, target_url, format)
    values (${id}, ${merchantId}, ${"payment.succeeded"}, ${order.orderNo}, ${JSON.stringify(fields)}, ${url}, 'epay')`;
  return id;
}

async function enqueueForm(
  merchantId: string, type: WebhookEvent, order: Order, url: string, refund?: RefundInfo & { refundedAmount: string },
): Promise<string> {
  const sql = await requireSql();
  const id = `evt_${randomToken(12)}`;
  await sql`
    insert into webhook_deliveries (id, merchant_id, event_type, out_trade_no, payload, target_url, format)
    values (${id}, ${merchantId}, ${type}, ${order.orderNo}, ${JSON.stringify(formFields(type, order, refund))}, ${url}, 'form')`;
  return id;
}

/**
 * 订单状态变了以后调用（异步通知、查单补偿都会走到）。商户没配地址就什么都不做。
 * 放在 after() 里跑，不拖慢给支付宝的响应。
 */
export async function onOrderUpdated(order: Order, previousStatus: TradeStatus | null): Promise<void> {
  try {
    if (!order.merchantId) return;
    const type = eventForStatus(previousStatus, order.status);
    if (!type) return;
    const epay = order.notifyFormat === "epay";
    if (epay && type === "payment.succeeded") {
      const id = order.notifyUrl ? await enqueueEpay(order.merchantId, order, order.notifyUrl) : null;
      if (id) await attempt(id);
      return;
    }
    if (!(await getEndpoint(order.merchantId))) return;
    const id = order.notifyUrl && !epay
      ? await enqueueForm(order.merchantId, type, order, order.notifyUrl)
      : await enqueue(order.merchantId, type, orderData(order), order.orderNo, order.mode === "live");
    await attempt(id);
  } catch (err) {
    console.error("[webhook] 入队/推送失败", order.outTradeNo, err);
  }
}

/** 退款成功后调用：推 refund.succeeded（下单带了 notify_url 的推表单）。 */
export async function onRefundSucceeded(order: Order, refund: RefundInfo, refundedAmount: string): Promise<void> {
  try {
    if (!order.merchantId) return;
    if (!(await getEndpoint(order.merchantId))) return;
    const type = "refund.succeeded" as const;
    const id = order.notifyUrl && order.notifyFormat !== "epay"
      ? await enqueueForm(order.merchantId, type, order, order.notifyUrl, { ...refund, refundedAmount })
      : await enqueue(order.merchantId, type, {
        ...orderData(order),
        refund: { refund_no: refund.refundNo, amount: refund.amount, reason: refund.reason },
        refunded_amount: refundedAmount,
      }, order.orderNo, order.mode === "live");
    await attempt(id);
  } catch (err) {
    console.error("[webhook] 退款事件入队/推送失败", order.outTradeNo, err);
  }
}

/** 后台「发送测试通知」。 */
export async function sendTestEvent(merchantId: string): Promise<Delivery | null> {
  const id = await enqueue(merchantId, "webhook.test", {
    out_trade_no: "TEST-ORDER-0001", alipay_out_trade_no: "TEST-ORDER-0001", trade_no: "2026110222001400000000000000", trade_status: "TRADE_SUCCESS",
    amount: "0.01", subject: "BBpay 测试事件", channel: "wap", buyer_logon_id: "tes***@example.com",
    paid_at: new Date().toISOString(), created_at: new Date().toISOString(),
  }, null, false);
  await attempt(id);
  return getDelivery(merchantId, id);
}

// ---------- 发送 ----------

/** 发一次。成功标记 succeeded；失败记下原因，排下次重试或标记 failed。 */
export async function attempt(deliveryId: string): Promise<void> {
  const sql = await requireSql();
  // 先占住这一条（把下次时间往后推），避免 cron 和实时推送同时发同一条
  const claimed = await sql<{
    merchant_id: string; payload: string; attempts: number; event_type: string; target_url: string | null; format: string;
  }[]>`
    update webhook_deliveries set next_attempt_at = now() + interval '2 minutes'
    where id = ${deliveryId} and status = 'pending' and next_attempt_at <= now() + interval '1 second'
    returning merchant_id, payload, attempts, event_type, target_url, format`;
  const d = claimed[0];
  if (!d) return;
  const t = Math.floor(Date.now() / 1000);
  let req: { url: string; init: RequestInit; epay: boolean };
  if (d.format === "epay" && d.target_url) {
    // 易支付格式：用 pid 当前的密钥签名，GET 到商户的 notify_url
    const fields = JSON.parse(d.payload) as Record<string, string>;
    const account = await epayAccountByPid(fields.pid ?? "");
    if (!account) {
      await sql`update webhook_deliveries set status = 'failed', last_error = '易支付商户 ID 已关闭' where id = ${deliveryId}`;
      return;
    }
    req = {
      url: withQuery(d.target_url, signParams(fields, account.secret)),
      init: { method: "GET", headers: { "user-agent": "BBpay-Epay-Notify/1.0", "BBpay-Delivery": deliveryId } },
      epay: true,
    };
  } else {
    const ep = await getEndpoint(d.merchant_id);
    if (!ep) {
      await sql`update webhook_deliveries set status = 'failed', last_error = '已删除 Webhook 地址' where id = ${deliveryId}`;
      return;
    }
    let url = ep.url;
    let contentType = "application/json";
    let body = d.payload;
    if (d.format === "form" && d.target_url) {
      url = d.target_url;
      contentType = "application/x-www-form-urlencoded";
      const params: Record<string, string> = { ...JSON.parse(d.payload), notify_id: deliveryId, timestamp: String(t) };
      params.sign = formSign(ep.secret, params);
      body = new URLSearchParams(params).toString();
    }
    req = {
      url,
      init: {
        method: "POST",
        headers: {
          "content-type": contentType,
          "user-agent": "BBpay-Webhook/1.0",
          [SIGNATURE_HEADER]: signatureHeader(ep.secret, t, body),
          "BBpay-Event": d.event_type,
          "BBpay-Delivery": deliveryId,
        },
        body,
      },
      epay: false,
    };
  }
  let code: number | null = null;
  let error: string | null = null;
  try {
    const res = await fetch(req.url, { ...req.init, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    code = res.status;
    if (req.epay) {
      const text = await res.text().catch(() => "");
      if (!isEpayAck(code, text)) {
        error = code < 200 || code >= 300 ? `HTTP ${code}` : `没有返回 success（返回了：${text.trim().slice(0, 60) || "空"}）`;
      }
    } else {
      await res.body?.cancel().catch(() => {});
      if (code < 200 || code >= 300) error = `HTTP ${code}`;
    }
  } catch (err) {
    error = err instanceof Error ? (err.name === "TimeoutError" ? `${TIMEOUT_MS / 1000} 秒没有响应` : err.message) : String(err);
  }
  const attempts = d.attempts + 1;
  if (!error) {
    await sql`
      update webhook_deliveries set status = 'succeeded', attempts = ${attempts}, last_status_code = ${code},
        last_error = null, delivered_at = now()
      where id = ${deliveryId}`;
    return;
  }
  const delay = retryDelay(attempts);
  // 测试事件不重试
  const giveUp = delay === null || attempts >= MAX_ATTEMPTS || d.event_type === "webhook.test";
  await sql`
    update webhook_deliveries set attempts = ${attempts}, last_status_code = ${code}, last_error = ${error.slice(0, 300)},
      status = ${giveUp ? "failed" : "pending"},
      next_attempt_at = now() + make_interval(secs => ${delay ?? 0})
    where id = ${deliveryId}`;
}

/** 补发到期该重试的（cron、异步通知进来时顺手调用）。 */
export async function retryDue(limit = 20): Promise<number> {
  const sql = await getSql();
  if (!sql) return 0;
  const due = await sql<{ id: string }[]>`
    select id from webhook_deliveries where status = 'pending' and next_attempt_at <= now()
    order by next_attempt_at limit ${limit}`;
  for (const { id } of due) await attempt(id).catch((e) => console.error("[webhook] 重试失败", id, e));
  return due.length;
}

/** 后台「重发」：不管之前成功失败，再发一次（不影响自动重试次数上限）。 */
export async function resend(merchantId: string, deliveryId: string): Promise<void> {
  const sql = await requireSql();
  const rows = await sql`
    update webhook_deliveries set status = 'pending', next_attempt_at = now()
    where id = ${deliveryId} and merchant_id = ${merchantId}
    returning id`;
  if (rows[0]) await attempt(deliveryId);
}

// ---------- 记录 ----------

type DRow = {
  id: string; event_type: WebhookEvent; out_trade_no: string | null; status: Delivery["status"]; attempts: number;
  last_status_code: number | null; last_error: string | null; next_attempt_at: Date; delivered_at: Date | null; created_at: Date;
  payload?: string;
};
const fromRow = (r: DRow): Delivery => ({
  id: r.id, eventType: r.event_type, outTradeNo: r.out_trade_no, status: r.status, attempts: r.attempts,
  lastStatusCode: r.last_status_code, lastError: r.last_error, nextAttemptAt: r.next_attempt_at.toISOString(),
  deliveredAt: r.delivered_at?.toISOString() ?? null, createdAt: r.created_at.toISOString(), payload: r.payload,
});

export async function listDeliveries(merchantId: string, limit = 50): Promise<Delivery[]> {
  const sql = await requireSql();
  const rows = await sql<DRow[]>`
    select id, event_type, out_trade_no, status, attempts, last_status_code, last_error, next_attempt_at, delivered_at, created_at, payload
    from webhook_deliveries where merchant_id = ${merchantId} order by created_at desc limit ${limit}`;
  return rows.map(fromRow);
}

export async function getDelivery(merchantId: string, id: string): Promise<Delivery | null> {
  const sql = await requireSql();
  const rows = await sql<DRow[]>`
    select id, event_type, out_trade_no, status, attempts, last_status_code, last_error, next_attempt_at, delivered_at, created_at
    from webhook_deliveries where merchant_id = ${merchantId} and id = ${id}`;
  return rows[0] ? fromRow(rows[0]) : null;
}
