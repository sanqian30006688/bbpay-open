import "server-only";
import { requireSql } from "@/lib/db";
import { randomToken } from "@/lib/merchants/crypto";
import { createPagePayUrl, queryTrade } from "@/lib/alipay/page-pay";
import { effectiveChannel } from "@/lib/alipay/wap-off";
import { getBillingAlipay, getBillingMiniAlipay } from "@/lib/alipay/client";
import { createJsapiTrade, exchangeAuthCode } from "@/lib/alipay/jsapi";
import { isMiniPayable, minutesLeft } from "./mini-rules";
import { isPaid, sameAmount, type TradeStatus } from "@/lib/alipay/rules";
import { bjToday, type Plan } from "@/lib/admin/access";
import { billingSubject, billingTradeNo, GRACE_DAYS, graceUntil, planAmount, reminderDue } from "./rules";
import { PLAN_LABEL } from "@/lib/admin/access";
import { planPrice } from "./promo";
import { merchantById } from "@/lib/merchants/accounts";
import { sendEmail } from "@/lib/email/send";
import { paidEmail, renewalReminderEmail } from "@/lib/email/templates";
import { siteUrl } from "@/lib/site";
import { createStripeCheckout, retrievePaidSession } from "./stripe";

/**
 * BBpay 月费：注册开通、续费。用 BBpay 自己的支付宝应用收款（不带 app_auth_token）。
 * 付款确认有两条路，谁先到都行，处理是幂等的：
 * 1. 支付宝异步通知（/api/alipay/notify 看到 SUB 开头的订单号转到这里）
 * 2. 付完跳回来时主动查单（syncBillingOrder）
 */

export interface BillingOrder {
  outTradeNo: string;
  merchantId: string;
  kind: "signup" | "renew";
  plan: Plan;
  months: number;
  amount: string;
  status: string;
  /** page / wap = 支付宝网页收银台，mini = 月费小程序，stripe = Stripe 收银台（支付宝付人民币） */
  channel: BillingChannel;
  tradeNo: string | null;
  paidAt: string | null;
  createdAt: string;
}

export type BillingChannel = "page" | "wap" | "mini" | "stripe";

type Row = {
  out_trade_no: string; merchant_id: string; kind: "signup" | "renew"; plan: Plan; months: number; amount: string;
  status: string; channel: BillingChannel; trade_no: string | null; mini_buyer: string | null;
  paid_at: Date | null; created_at: Date;
};

const fromRow = (r: Row): BillingOrder => ({
  outTradeNo: r.out_trade_no, merchantId: r.merchant_id, kind: r.kind, plan: r.plan, months: r.months,
  amount: Number(r.amount).toFixed(2), status: r.status, channel: r.channel ?? "page", tradeNo: r.trade_no, paidAt: r.paid_at?.toISOString() ?? null,
  createdAt: r.created_at.toISOString(),
});

/** 小程序付款开了没有（配了 BILLING_MINI_*）。没开时月费只走网页收银台。 */
export function miniBillingEnabled(): boolean {
  return getBillingMiniAlipay() !== null;
}

/**
 * 建月费订单，返回付款地址：
 * - page / wap：支付宝网页收银台链接；
 * - mini：BBpay 自己的付款页 /billing/pay/<单号>（二维码 / 打开支付宝按钮，进小程序付）。
 */
export async function startBillingPayment(input: {
  merchantId: string; kind: "signup" | "renew"; plan: Plan; months: number;
  channel: BillingChannel; returnUrl: string;
}): Promise<{ outTradeNo: string; payUrl: string }> {
  // 公司账号的手机网站支付被支付宝停用（ALIPAY_WAP_OFF=billing）时，手机上也走电脑网站支付收银台
  input = { ...input, channel: effectiveChannel(input.channel, "billing", process.env) };
  const sql = await requireSql();
  const outTradeNo = billingTradeNo(Date.now(), randomToken(9));
  const amount = planAmount(input.plan, input.months);
  await sql`
    insert into billing_orders (out_trade_no, merchant_id, kind, plan, months, amount, channel)
    values (${outTradeNo}, ${input.merchantId}, ${input.kind}, ${input.plan}, ${input.months}, ${amount}, ${input.channel})`;
  if (input.channel === "mini") return { outTradeNo, payUrl: `/billing/pay/${outTradeNo}` };
  if (input.channel === "stripe") {
    const m = await merchantById(input.merchantId);
    const session = await createStripeCheckout({
      outTradeNo,
      amount,
      subject: billingSubject(input.plan, input.months, input.kind),
      successUrl: input.returnUrl,
      cancelUrl: input.returnUrl,
      email: m?.email,
    });
    // 先记下 session id，付完跳回来时用它查单；付款成功后 trade_no 换成 payment_intent
    await sql`update billing_orders set trade_no = ${session.sessionId} where out_trade_no = ${outTradeNo}`;
    return { outTradeNo, payUrl: session.url };
  }
  const payUrl = createPagePayUrl({
    outTradeNo,
    amount,
    subject: billingSubject(input.plan, input.months, input.kind),
    returnUrl: input.returnUrl,
    channel: input.channel,
    timeoutExpress: "30m",
    client: getBillingAlipay(),
  });
  return { outTradeNo, payUrl };
}

export class MiniPayError extends Error {}

/**
 * 小程序里点「付款」：用授权码换买家 openid，再 JSAPI 下单，返回 trade_no 给 my.tradePay。
 * 同一个支付宝账号再点一次（比如关掉了收银台）返回同一个 trade_no；换了账号就不让付（支付宝那边单号已经占了）。
 */
export async function createMiniTrade(outTradeNo: string, authCode: string): Promise<string> {
  const client = getBillingMiniAlipay();
  if (!client) throw new MiniPayError("小程序付款还没有开通");
  const sql = await requireSql();
  const rows = await sql<Row[]>`select * from billing_orders where out_trade_no = ${outTradeNo}`;
  const row = rows[0];
  if (!row || row.channel !== "mini") throw new MiniPayError("没找到这笔订单，请回到网站重新发起付款");
  const order = fromRow(row);
  if (order.status !== "WAIT_BUYER_PAY") throw new MiniPayError("这笔订单已经付过了");
  if (!isMiniPayable(order, Date.now())) throw new MiniPayError("订单已过期，请回到网站重新发起付款");
  const buyer = await exchangeAuthCode(authCode, client);
  const buyerKey = buyer.openId ?? buyer.userId ?? "";
  if (row.trade_no) {
    if (row.mini_buyer === buyerKey) return row.trade_no;
    throw new MiniPayError("这笔订单已经用另一个支付宝账号下过单，请回到网站重新发起付款");
  }
  const tradeNo = await createJsapiTrade({
    outTradeNo,
    amount: order.amount,
    subject: billingSubject(order.plan, order.months, order.kind),
    buyer,
    timeoutExpress: `${minutesLeft(order.createdAt, Date.now())}m`,
  }, client);
  await sql`update billing_orders set trade_no = ${tradeNo}, mini_buyer = ${buyerKey}
    where out_trade_no = ${outTradeNo} and trade_no is null`;
  return tradeNo;
}

export async function getBillingOrder(outTradeNo: string): Promise<BillingOrder | null> {
  const sql = await requireSql();
  const rows = await sql<Row[]>`select * from billing_orders where out_trade_no = ${outTradeNo}`;
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function listBillingOrders(merchantId: string, limit = 20): Promise<BillingOrder[]> {
  const sql = await requireSql();
  const rows = await sql<Row[]>`
    select * from billing_orders where merchant_id = ${merchantId} and status <> 'WAIT_BUYER_PAY'
    order by created_at desc limit ${limit}`;
  return rows.map(fromRow);
}

/**
 * 确认收到月费：订单标记已付，商户开通（第一次）、套餐更新、到期日往后加 N 个月（已过期从今天算）。
 * 同一笔只生效一次（订单状态从 WAIT_BUYER_PAY 改掉的那一下才加时间）。返回这次是否生效。
 */
export async function markBillingPaid(outTradeNo: string, paid: { tradeNo?: string; amount: string; paidAt?: string }): Promise<boolean> {
  const sql = await requireSql();
  const order = await getBillingOrder(outTradeNo);
  if (!order) return false;
  if (!sameAmount(order.amount, paid.amount)) {
    console.error("[billing] 金额不一致，忽略", outTradeNo, order.amount, paid.amount);
    return false;
  }
  const today = bjToday();
  const applied = await sql.begin(async (tx) => {
    const updated = await tx`
      update billing_orders set status = 'TRADE_SUCCESS', trade_no = coalesce(${paid.tradeNo ?? null}, trade_no),
        paid_at = coalesce(${paid.paidAt ? `${paid.paidAt.replace(" ", "T")}+08:00` : null}::timestamptz, now())
      where out_trade_no = ${outTradeNo} and status = 'WAIT_BUYER_PAY'
      returning out_trade_no`;
    if (updated.length === 0) return false;
    await tx`
      update merchants set
        activated_at = coalesce(activated_at, now()),
        trial_at = null,
        plan = ${order.plan},
        -- 还没到期或在宽限期内：从原到期日顺延（宽限期不白送）；过了宽限期：从今天算
        paid_until = ((case when paid_until is not null and paid_until >= ${today}::date - ${GRACE_DAYS}::int
                            then paid_until else ${today}::date end)
                      + make_interval(months => ${order.months}))::date
      where id = ${order.merchantId}`;
    console.info("[billing] 已开通/续费", outTradeNo, order.merchantId, order.plan, order.months);
    return true;
  });
  if (applied) await notifyPaid(order);
  return applied;
}

/** 开通 / 续费成功发一封邮件（失败不影响开通）。 */
async function notifyPaid(order: BillingOrder): Promise<void> {
  try {
    const m = await merchantById(order.merchantId);
    if (!m) return;
    await sendEmail(m.email, paidEmail({
      name: m.name, kind: order.kind, planLabel: PLAN_LABEL[order.plan], amount: order.amount,
      paidUntil: m.paidUntil ?? "—", dashboardUrl: `${await siteUrl()}/dashboard`,
    }));
  } catch (err) {
    console.error("[billing] 发邮件失败", order.outTradeNo, err);
  }
}

/** 付完跳回来时主动查一次单（异步通知可能还没到）。返回订单最新状态。 */
export async function syncBillingOrder(outTradeNo: string): Promise<BillingOrder | null> {
  const order = await getBillingOrder(outTradeNo);
  if (!order || order.status !== "WAIT_BUYER_PAY") return order;
  try {
    if (order.channel === "stripe") {
      const paid = order.tradeNo ? await retrievePaidSession(order.tradeNo) : null;
      if (paid && paid.outTradeNo === outTradeNo) {
        await markBillingPaid(outTradeNo, { tradeNo: paid.paymentIntent ?? undefined, amount: paid.amount });
      }
      return getBillingOrder(outTradeNo);
    }
    const client = order.channel === "mini" ? getBillingMiniAlipay() : getBillingAlipay();
    if (!client) return order;
    const t = await queryTrade(outTradeNo, undefined, client);
    if (isPaid(t.tradeStatus as TradeStatus)) {
      await markBillingPaid(outTradeNo, { tradeNo: t.tradeNo, amount: t.totalAmount, paidAt: (t as { sendPayDate?: string }).sendPayDate });
    }
  } catch (err) {
    // 买家还没付款时支付宝返回「交易不存在」，属于正常情况
    console.info("[billing] 查单未完成", outTradeNo, err instanceof Error ? err.message : err);
  }
  return getBillingOrder(outTradeNo);
}

/**
 * 发续费提醒（每天定时任务调用）：到期前 3 天一封，到期当天（或宽限期内补发）一封。
 * 先占位再发信，同一个到期日同一种提醒只发一次；发送失败会删掉占位，第二天重试。
 */
export async function sendRenewalReminders(today = bjToday()): Promise<{ sent: number; failed: number }> {
  const sql = await requireSql();
  const rows = await sql<{ id: string; email: string; name: string; plan: Plan; paid_until: string }[]>`
    select id, email, name, plan, to_char(paid_until, 'YYYY-MM-DD') as paid_until from merchants
    where activated_at is not null and disabled_at is null and paid_until is not null
      and paid_until between ${today}::date - ${GRACE_DAYS}::int and ${today}::date + 3`;
  const renewUrl = `${await siteUrl()}/dashboard/account`;
  let sent = 0;
  let failed = 0;
  for (const m of rows) {
    const kind = reminderDue(m.paid_until, today);
    if (!kind) continue;
    const claimed = await sql`insert into billing_reminders (merchant_id, paid_until, kind)
      values (${m.id}, ${m.paid_until}, ${kind}) on conflict do nothing returning kind`;
    if (claimed.length === 0) continue;
    const ok = await sendEmail(m.email, renewalReminderEmail({
      name: m.name, kind, planLabel: PLAN_LABEL[m.plan], amount: planPrice(m.plan).toFixed(2),
      paidUntil: m.paid_until, graceUntil: graceUntil(m.paid_until), renewUrl,
    }));
    if (ok) {
      sent++;
    } else {
      failed++;
      await sql`delete from billing_reminders where merchant_id = ${m.id} and paid_until = ${m.paid_until} and kind = ${kind}`;
    }
  }
  return { sent, failed };
}
