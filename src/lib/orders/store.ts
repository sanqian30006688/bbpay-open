import "server-only";
import { databaseUrl, getSql, type Sql } from "@/lib/db";
import { shouldAdvanceStatus, statusRank, type PayChannel, type TradeStatus } from "@/lib/alipay/rules";
import type { PayMode } from "@/lib/alipay/config";
import { isSweepDue, SWEEP_MAX_AGE_H, SWEEP_MIN_AGE_MIN, SWEEP_RECHECK_MIN } from "./sweep-rules";

/**
 * 订单存储。
 * - 配了 DATABASE_URL：用 Postgres（Vercel 上接 Neon，见 docs/deploy.md）。
 * - 没配：用进程内存，只适合本地开发，重启就没了。
 */

export interface Order {
  /** 商户自己的订单号（API、Webhook、后台里都用它），只在同一个商户里唯一 */
  orderNo: string;
  /** 发给支付宝的订单号：一般等于 orderNo；和别的商户撞号时由 BBpay 另生成 */
  outTradeNo: string;
  /** 下单的商户；沙箱里不带 API Key 下的单为 null */
  merchantId: string | null;
  /** test = 沙箱订单，live = 正式订单 */
  mode: PayMode;
  /** 下单时带的按单回调地址；有它就只往这里推表单，不推商户的 Webhook 地址 */
  notifyUrl?: string | null;
  /** 按单回调的格式：null = BBpay 表单（HMAC 签名），epay = 易支付格式（见 lib/epay） */
  notifyFormat?: NotifyFormat | null;
  channel: PayChannel;
  subject: string;
  amount: string;
  status: TradeStatus;
  tradeNo: string | null;
  buyerLogonId: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** 已退成功的总额（只有商户订单列表里带） */
  refundedAmount?: string;
  /** 最近一次向支付宝下单失败的原因（sub_code + 说明），下单成功后清空 */
  lastError?: string | null;
  lastErrorAt?: string | null;
}

export type NotifyFormat = "epay";

export interface NewOrder {
  orderNo: string;
  outTradeNo: string;
  merchantId: string | null;
  mode: PayMode;
  notifyUrl?: string | null;
  notifyFormat?: NotifyFormat | null;
  channel: PayChannel;
  subject: string;
  amount: string;
}

export interface TradeUpdate {
  outTradeNo: string;
  status: TradeStatus;
  tradeNo?: string;
  buyerLogonId?: string;
  paidAt?: string;
}

export type CreateResult = "ok" | "duplicate_order" | "duplicate_trade";

export interface TradeUpdateResult {
  order: Order;
  changed: boolean;
  previousStatus: TradeStatus;
}

export interface OrderStore {
  readonly kind: "postgres" | "memory";
  /**
   * 新建订单。ok = 建好了；duplicate_order = 这个商户已经有这个订单号；
   * duplicate_trade = 发给支付宝的单号被别的商户占了（换一个单号再建）。
   */
  create(order: NewOrder): Promise<CreateResult>;
  /** 按发给支付宝的单号查（异步通知用）。 */
  get(outTradeNo: string): Promise<Order | null>;
  /** 按商户自己的订单号查；merchantId 为 null = 不带 Key 的沙箱调试单。 */
  getByOrderNo(merchantId: string | null, orderNo: string): Promise<Order | null>;
  /** 商户的订单，按下单时间倒序。 */
  listByMerchant(merchantId: string, limit: number): Promise<Order[]>;
  /**
   * 按状态先后顺序更新（只前进不回退）。返回更新后的订单，以及这次状态有没有真的往前走
   * （changed + previousStatus 用来决定要不要推 Webhook）；订单不存在返回 null。
   */
  applyTradeUpdate(update: TradeUpdate): Promise<TradeUpdateResult | null>;
  /** 记录一条异步通知；同一个 notify_id 第二次来返回 false（重复通知）。 */
  recordNotify(notifyId: string, outTradeNo: string, raw: Record<string, string>): Promise<boolean>;
  /**
   * 领走一批该补查的待付款订单（规则见 sweep-rules.ts），同时记下补查时间，
   * 并发的几次补查不会领到同一个单。先下的单先查。
   */
  claimSweepBatch(limit: number): Promise<Order[]>;
  /** 记下（message 为 null 时清空）向支付宝下单失败的原因，方便商户和客服事后查。 */
  setLastError(outTradeNo: string, message: string | null): Promise<void>;
}

// ---------- Postgres ----------


/** orders.status 的先后顺序，和 rules.ts 里的 statusRank() 保持一致。 */
const STATUS_RANK_SQL = "case status when 'WAIT_BUYER_PAY' then 0 when 'TRADE_SUCCESS' then 1 else 2 end";

type Row = {
  out_trade_no: string;
  merchant_order_no: string | null;
  merchant_id: string | null;
  mode: PayMode | null;
  notify_url: string | null;
  notify_format?: NotifyFormat | null;
  channel: PayChannel;
  subject: string;
  amount: string;
  status: TradeStatus;
  trade_no: string | null;
  buyer_logon_id: string | null;
  paid_at: Date | null;
  created_at: Date;
  updated_at: Date;
  refunded_amount?: string;
  last_error?: string | null;
  last_error_at?: Date | null;
};

function fromRow(r: Row): Order {
  return {
    orderNo: r.merchant_order_no ?? r.out_trade_no,
    outTradeNo: r.out_trade_no,
    merchantId: r.merchant_id,
    mode: r.mode ?? "test",
    notifyUrl: r.notify_url ?? null,
    notifyFormat: r.notify_format ?? null,
    channel: r.channel,
    subject: r.subject,
    amount: r.amount,
    status: r.status,
    tradeNo: r.trade_no,
    buyerLogonId: r.buyer_logon_id,
    paidAt: r.paid_at ? r.paid_at.toISOString() : null,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    ...(r.refunded_amount !== undefined ? { refundedAmount: (Number(r.refunded_amount)).toFixed(2) } : {}),
    lastError: r.last_error ?? null,
    lastErrorAt: r.last_error_at ? r.last_error_at.toISOString() : null,
  };
}

/** 支付宝的时间是北京时间 "yyyy-MM-dd HH:mm:ss"，转成带时区的 ISO。 */
function alipayTimeToIso(t?: string): string | null {
  if (!t) return null;
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(t);
  return m ? `${m[1]}T${m[2]}+08:00` : null;
}

function createPgStore(): OrderStore {
  const db = async (): Promise<Sql> => (await getSql())!;

  return {
    kind: "postgres",
    async create(o) {
      const sql = await db();
      // 两个唯一约束（支付宝单号、商户+订单号）任一冲突都不插入，再看是哪一个
      const rows = await sql`
        insert into orders (out_trade_no, merchant_order_no, merchant_id, mode, notify_url, notify_format, channel, subject, amount)
        values (${o.outTradeNo}, ${o.orderNo}, ${o.merchantId}, ${o.mode}, ${o.notifyUrl ?? null}, ${o.notifyFormat ?? null}, ${o.channel}, ${o.subject}, ${o.amount})
        on conflict do nothing
        returning out_trade_no`;
      if (rows.length === 1) return "ok";
      return (await this.getByOrderNo(o.merchantId, o.orderNo)) ? "duplicate_order" : "duplicate_trade";
    },
    async get(outTradeNo) {
      const sql = await db();
      const rows = await sql<Row[]>`select * from orders where out_trade_no = ${outTradeNo}`;
      return rows[0] ? fromRow(rows[0]) : null;
    },
    async getByOrderNo(merchantId, orderNo) {
      const sql = await db();
      const rows = await sql<Row[]>`
        select * from orders where coalesce(merchant_id, '') = ${merchantId ?? ""} and merchant_order_no = ${orderNo}`;
      return rows[0] ? fromRow(rows[0]) : null;
    },
    async listByMerchant(merchantId, limit) {
      const sql = await db();
      const rows = await sql<Row[]>`
        select o.*, (select coalesce(sum(r.amount), 0)::text from refunds r
                     where r.order_trade_no = o.out_trade_no and r.status = 'succeeded') as refunded_amount
        from orders o where o.merchant_id = ${merchantId}
        order by o.created_at desc limit ${limit}`;
      return rows.map(fromRow);
    },
    async applyTradeUpdate(u) {
      const sql = await db();
      // 一条 SQL 完成「比较 + 更新」，并发的重复通知也不会把状态改回去；同时拿到更新前的状态
      const rows = await sql<(Row & { previous_status: TradeStatus })[]>`
        with prev as (select status from orders where out_trade_no = ${u.outTradeNo})
        update orders set
          status = ${u.status},
          trade_no = coalesce(${u.tradeNo ?? null}, trade_no),
          buyer_logon_id = coalesce(${u.buyerLogonId ?? null}, buyer_logon_id),
          paid_at = coalesce(${alipayTimeToIso(u.paidAt)}::timestamptz, paid_at),
          updated_at = now()
        where out_trade_no = ${u.outTradeNo}
          and ${sql.unsafe(STATUS_RANK_SQL.replaceAll("status", "orders.status"))} < ${statusRank(u.status)}
        returning orders.*, (select status from prev) as previous_status`;
      if (rows[0]) return { order: fromRow(rows[0]), changed: true, previousStatus: rows[0].previous_status };
      const current = await this.get(u.outTradeNo);
      return current ? { order: current, changed: false, previousStatus: current.status } : null;
    },
    async recordNotify(notifyId, outTradeNo, raw) {
      const sql = await db();
      const rows = await sql`
        insert into alipay_notifies (notify_id, out_trade_no, raw)
        values (${notifyId}, ${outTradeNo}, ${sql.json(raw)})
        on conflict (notify_id) do nothing
        returning notify_id`;
      return rows.length === 1;
    },
    async claimSweepBatch(limit) {
      const sql = await db();
      const rows = await sql<Row[]>`
        update orders set last_synced_at = now()
        where out_trade_no in (
          select out_trade_no from orders
          where status = 'WAIT_BUYER_PAY'
            and created_at between now() - make_interval(hours => ${SWEEP_MAX_AGE_H})
                               and now() - make_interval(mins => ${SWEEP_MIN_AGE_MIN})
            and (last_synced_at is null or last_synced_at < now() - make_interval(mins => ${SWEEP_RECHECK_MIN}))
          order by created_at
          limit ${limit}
          for update skip locked)
        returning *`;
      return rows.map(fromRow).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async setLastError(outTradeNo, message) {
      const sql = await db();
      await sql`
        update orders set last_error = ${message ? message.slice(0, 500) : null},
          last_error_at = ${message ? sql`now()` : null}
        where out_trade_no = ${outTradeNo}`;
    },
  };
}

// ---------- 内存（本地开发） ----------

function createMemoryStore(): OrderStore {
  // 挂在 globalThis 上，next dev 热更新时不丢
  const g = globalThis as unknown as {
    __bbpayOrders?: Map<string, Order>; __bbpayNotifies?: Set<string>; __bbpaySynced?: Map<string, string>;
  };
  const orders = (g.__bbpayOrders ??= new Map());
  const notifies = (g.__bbpayNotifies ??= new Set());
  const synced = (g.__bbpaySynced ??= new Map());
  return {
    kind: "memory",
    async create(o) {
      if (await this.getByOrderNo(o.merchantId, o.orderNo)) return "duplicate_order";
      if (orders.has(o.outTradeNo)) return "duplicate_trade";
      const now = new Date().toISOString();
      orders.set(o.outTradeNo, {
        ...o, notifyFormat: o.notifyFormat ?? null, status: "WAIT_BUYER_PAY", tradeNo: null, buyerLogonId: null, paidAt: null, createdAt: now, updatedAt: now,
      });
      return "ok";
    },
    async get(outTradeNo) {
      const o = orders.get(outTradeNo);
      return o ? { ...o } : null;
    },
    async getByOrderNo(merchantId, orderNo) {
      for (const o of orders.values()) if (o.merchantId === merchantId && o.orderNo === orderNo) return { ...o };
      return null;
    },
    async listByMerchant(merchantId, limit) {
      return [...orders.values()]
        .filter((o) => o.merchantId === merchantId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit)
        .map((o) => ({ ...o }));
    },
    async applyTradeUpdate(u) {
      const o = orders.get(u.outTradeNo);
      if (!o) return null;
      const previousStatus = o.status;
      const changed = shouldAdvanceStatus(o.status, u.status);
      if (changed) {
        o.status = u.status;
        o.tradeNo = u.tradeNo ?? o.tradeNo;
        o.buyerLogonId = u.buyerLogonId ?? o.buyerLogonId;
        o.paidAt = alipayTimeToIso(u.paidAt) ?? o.paidAt;
        o.updatedAt = new Date().toISOString();
      }
      return { order: { ...o }, changed, previousStatus };
    },
    async recordNotify(notifyId) {
      if (notifies.has(notifyId)) return false;
      notifies.add(notifyId);
      return true;
    },
    async claimSweepBatch(limit) {
      const now = Date.now();
      const due = [...orders.values()]
        .filter((o) => isSweepDue({ ...o, lastSyncedAt: synced.get(o.outTradeNo) }, now))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .slice(0, limit);
      for (const o of due) synced.set(o.outTradeNo, new Date(now).toISOString());
      return due.map((o) => ({ ...o }));
    },
    async setLastError(outTradeNo, message) {
      const o = orders.get(outTradeNo);
      if (!o) return;
      o.lastError = message ? message.slice(0, 500) : null;
      o.lastErrorAt = message ? new Date().toISOString() : null;
    },
  };
}

let store: OrderStore | null = null;

export function getOrderStore(): OrderStore {
  return (store ??= databaseUrl() ? createPgStore() : createMemoryStore());
}
