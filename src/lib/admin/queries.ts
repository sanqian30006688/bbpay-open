import "server-only";
import { requireSql } from "@/lib/db";
import type { Order } from "@/lib/orders/store";
import type { PayChannel, TradeStatus } from "@/lib/alipay/rules";
import type { StatOrder } from "@/lib/orders/stats";
import type { Plan } from "@/lib/admin/access";

/** 平台总后台的查询：跨所有商户。只在 requireAdmin() 之后调用。 */

export interface MerchantRow {
  id: string;
  email: string;
  name: string;
  siteUrl: string | null;
  plan: "basic" | "pro";
  createdAt: string;
  disabledAt: string | null;
  /** 已付至（北京时间日期 YYYY-MM-DD），没登记为 null */
  paidUntil: string | null;
  /** 已设登录密码（手动开通的商户要用邀请链接自己设） */
  passwordSet: boolean;
  /** 已开通（付过月费或平台手动开通）；没开通 = 自助注册了但还没付款 */
  activatedAt: string | null;
  /** 免费体验：自助免费注册、还没付过月费 */
  trial: boolean;
  /** 近 30 天（按付款时间）收款额、成功笔数 */
  paid30Amount: string;
  paid30Count: number;
  orderCount: number;
  lastOrderAt: string | null;
  activeKeys: number;
  /** 已绑定支付宝收款账户 */
  alipayBound: boolean;
}

export async function listMerchants(): Promise<MerchantRow[]> {
  const sql = await requireSql();
  const rows = await sql<{
    id: string; email: string; name: string; site_url: string | null; plan: "basic" | "pro";
    created_at: Date; disabled_at: Date | null; paid_until: string | null; password_set: boolean; activated_at: Date | null; trial: boolean;
    paid30_amount: string; paid30_count: number; order_count: number; last_order_at: Date | null; active_keys: number; alipay_bound: boolean;
  }[]>`
    select m.id, m.email, m.name, m.site_url, m.plan, m.created_at, m.disabled_at,
      to_char(m.paid_until, 'YYYY-MM-DD') as paid_until,
      (m.password_hash like 'scrypt$%') as password_set, m.activated_at, (m.trial_at is not null) as trial,
      coalesce(o.paid30_amount, 0)::text as paid30_amount,
      coalesce(o.paid30_count, 0)::int as paid30_count,
      coalesce(o.order_count, 0)::int as order_count,
      o.last_order_at,
      coalesce(k.active_keys, 0)::int as active_keys,
      exists (select 1 from merchant_alipay_auths a where a.merchant_id = m.id) as alipay_bound
    from merchants m
    left join (
      select merchant_id,
        sum(amount) filter (where status in ('TRADE_SUCCESS','TRADE_FINISHED')
                              and coalesce(paid_at, created_at) > now() - interval '30 days') as paid30_amount,
        count(*) filter (where status in ('TRADE_SUCCESS','TRADE_FINISHED')
                           and coalesce(paid_at, created_at) > now() - interval '30 days') as paid30_count,
        count(*) as order_count,
        max(created_at) as last_order_at
      from orders where merchant_id is not null group by merchant_id
    ) o on o.merchant_id = m.id
    left join (
      select merchant_id, count(*) as active_keys from api_keys where revoked_at is null group by merchant_id
    ) k on k.merchant_id = m.id
    order by m.created_at desc`;
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    siteUrl: r.site_url,
    plan: r.plan,
    createdAt: r.created_at.toISOString(),
    disabledAt: r.disabled_at?.toISOString() ?? null,
    paidUntil: r.paid_until,
    passwordSet: r.password_set,
    activatedAt: r.activated_at?.toISOString() ?? null,
    trial: r.trial,
    paid30Amount: Number(r.paid30_amount).toFixed(2),
    paid30Count: r.paid30_count,
    orderCount: r.order_count,
    lastOrderAt: r.last_order_at?.toISOString() ?? null,
    activeKeys: r.active_keys,
    alipayBound: r.alipay_bound,
  }));
}

export async function setMerchantDisabled(merchantId: string, disabled: boolean): Promise<void> {
  const sql = await requireSql();
  await sql`update merchants set disabled_at = ${disabled ? sql`now()` : null} where id = ${merchantId}`;
  // 停用时顺手清掉登录会话（查会话时也会过滤停用商户，这里只是不留垃圾）
  if (disabled) await sql`delete from sessions where merchant_id = ${merchantId}`;
}

/** 读、改商户的「已付至」日期。 */
export async function getPaidUntil(merchantId: string): Promise<string | null> {
  const sql = await requireSql();
  const rows = await sql<{ d: string | null }[]>`select to_char(paid_until, 'YYYY-MM-DD') as d from merchants where id = ${merchantId}`;
  return rows[0]?.d ?? null;
}

export async function setPaidUntil(merchantId: string, date: string): Promise<void> {
  const sql = await requireSql();
  await sql`update merchants set paid_until = ${date}::date where id = ${merchantId}`;
}

/** 设为长期有效：清空到期日（已开通的账号才行，待付款的不能这样绕过付款）。 */
export async function setLifetime(merchantId: string): Promise<boolean> {
  const sql = await requireSql();
  const rows = await sql`update merchants set paid_until = null where id = ${merchantId} and activated_at is not null returning id`;
  return rows.length > 0;
}

export async function setPlan(merchantId: string, plan: Plan): Promise<void> {
  const sql = await requireSql();
  await sql`update merchants set plan = ${plan} where id = ${merchantId}`;
}

export async function merchantPasswordSet(merchantId: string): Promise<boolean | null> {
  const sql = await requireSql();
  const rows = await sql<{ a: boolean }[]>`select (password_hash like 'scrypt$%') as a from merchants where id = ${merchantId}`;
  return rows[0] ? rows[0].a : null;
}

/** 近 61 天有下单或付款的订单，喂给 summarize() 画全平台统计。 */
export async function ordersForStats(): Promise<StatOrder[]> {
  const sql = await requireSql();
  const rows = await sql<{ amount: string; status: string; created_at: Date; paid_at: Date | null }[]>`
    select amount, status, created_at, paid_at from orders
    where created_at > now() - interval '61 days' or paid_at > now() - interval '61 days'`;
  return rows.map((r) => ({
    amount: r.amount,
    status: r.status,
    createdAt: r.created_at.toISOString(),
    paidAt: r.paid_at?.toISOString() ?? null,
  }));
}

export type AdminOrder = Order & { merchantName: string | null };

export const ORDER_STATUSES: TradeStatus[] = ["WAIT_BUYER_PAY", "TRADE_SUCCESS", "TRADE_FINISHED", "TRADE_CLOSED"];

/**
 * 全平台订单。merchantId 传 "none" 只看没带 API Key 下的单（沙箱自测）。
 */
export async function listAllOrders(filter: { merchantId?: string; status?: string; limit: number }): Promise<AdminOrder[]> {
  const sql = await requireSql();
  const byMerchant = filter.merchantId === "none"
    ? sql`o.merchant_id is null`
    : filter.merchantId ? sql`o.merchant_id = ${filter.merchantId}` : sql`true`;
  const byStatus = filter.status && (ORDER_STATUSES as string[]).includes(filter.status)
    ? sql`o.status = ${filter.status}` : sql`true`;
  const rows = await sql<{
    out_trade_no: string; merchant_order_no: string | null; merchant_id: string | null; merchant_name: string | null; mode: "test" | "live" | null; channel: PayChannel;
    subject: string; amount: string; status: TradeStatus; trade_no: string | null; buyer_logon_id: string | null;
    paid_at: Date | null; created_at: Date; updated_at: Date; last_error: string | null; last_error_at: Date | null;
  }[]>`
    select o.*, m.name as merchant_name from orders o left join merchants m on m.id = o.merchant_id
    where ${byMerchant} and ${byStatus}
    order by o.created_at desc limit ${filter.limit}`;
  return rows.map((r) => ({
    orderNo: r.merchant_order_no ?? r.out_trade_no,
    outTradeNo: r.out_trade_no,
    merchantId: r.merchant_id,
    merchantName: r.merchant_name,
    mode: r.mode ?? "test",
    channel: r.channel,
    subject: r.subject,
    amount: r.amount,
    status: r.status,
    tradeNo: r.trade_no,
    buyerLogonId: r.buyer_logon_id,
    paidAt: r.paid_at?.toISOString() ?? null,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    lastError: r.last_error ?? null,
    lastErrorAt: r.last_error_at?.toISOString() ?? null,
  }));
}

export interface NotifyRow {
  notifyId: string;
  outTradeNo: string;
  tradeStatus: string | null;
  totalAmount: string | null;
  receivedAt: string;
}

export async function recentNotifies(limit: number): Promise<NotifyRow[]> {
  const sql = await requireSql();
  const rows = await sql<{ notify_id: string; out_trade_no: string; trade_status: string | null; total_amount: string | null; received_at: Date }[]>`
    select notify_id, out_trade_no, raw->>'trade_status' as trade_status, raw->>'total_amount' as total_amount, received_at
    from alipay_notifies order by received_at desc limit ${limit}`;
  return rows.map((r) => ({
    notifyId: r.notify_id,
    outTradeNo: r.out_trade_no,
    tradeStatus: r.trade_status,
    totalAmount: r.total_amount,
    receivedAt: r.received_at.toISOString(),
  }));
}

/** 数据库连通性和延迟。 */
export async function pingDatabase(): Promise<{ ok: boolean; ms: number; error?: string }> {
  const t = Date.now();
  try {
    const sql = await requireSql();
    await sql`select 1`;
    return { ok: true, ms: Date.now() - t };
  } catch (e) {
    return { ok: false, ms: Date.now() - t, error: e instanceof Error ? e.message : String(e) };
  }
}

/** 开通漏斗的一步：多少商户走到了这一步。 */
export interface FunnelStep { label: string; count: number }

/**
 * 开通漏斗（不含被停用和管理员自己）：注册 → 授权支付宝 → 签约至少一个收款产品 → 付过费（月费或兑换码）→ 有正式收款。
 * 「付过费」= 有成功的月费订单、兑换过码，或平台手动开通（长期 / 线下登记）。
 */
export async function onboardingFunnel(adminEmails: string[]): Promise<FunnelStep[]> {
  const sql = await requireSql();
  const [r] = await sql<{ signup: number; bound: number; signed: number; paid: number; live: number }[]>`
    with m as (
      select id, activated_at, trial_at from merchants
      where disabled_at is null and lower(email) <> all(${adminEmails}::text[])
    )
    select
      count(*)::int as signup,
      count(*) filter (where exists (select 1 from merchant_alipay_auths a where a.merchant_id = m.id))::int as bound,
      count(*) filter (where exists (
        select 1 from merchant_alipay_auths a, jsonb_array_elements(coalesce(a.sign_status, '[]'::jsonb)) p
        where a.merchant_id = m.id and p->>'state' = 'signed'))::int as signed,
      count(*) filter (where m.activated_at is not null and m.trial_at is null)::int as paid,
      count(*) filter (where exists (
        select 1 from orders o where o.merchant_id = m.id and o.mode = 'live' and o.status in ('TRADE_SUCCESS','TRADE_FINISHED')))::int as live
    from m`;
  return [
    { label: "注册", count: r.signup },
    { label: "授权支付宝", count: r.bound },
    { label: "签约收款产品", count: r.signed },
    { label: "付过费", count: r.paid },
    { label: "有正式收款", count: r.live },
  ];
}

export interface AdminEmailRow { merchantName: string; toEmail: string; subject: string; sentBy: string; sentAt: string }

/** 最近手写发给商户的邮件（总后台「给商户发邮件」页下方显示）。 */
export async function recentAdminEmails(limit = 30): Promise<AdminEmailRow[]> {
  const sql = await requireSql();
  const rows = await sql<{ name: string; to_email: string; subject: string; sent_by: string; sent_at: Date }[]>`
    select m.name, e.to_email, e.subject, e.sent_by, e.sent_at from admin_emails e join merchants m on m.id = e.merchant_id
    order by e.sent_at desc limit ${limit}`;
  return rows.map((r) => ({ merchantName: r.name, toEmail: r.to_email, subject: r.subject, sentBy: r.sent_by, sentAt: r.sent_at.toISOString() }));
}
