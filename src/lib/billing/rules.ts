/**
 * BBpay 月费（纯函数，方便测试）。
 * 月费订单号以 SUB 开头，异步通知靠这个前缀和商户的收款订单区分开。
 */
import { PLAN_LABEL, type Plan } from "../admin/access.ts";
import { planPrice } from "./promo.ts";

export const BILLING_PREFIX = "SUB";

export function isBillingTradeNo(outTradeNo: string): boolean {
  return outTradeNo.startsWith(BILLING_PREFIX);
}

/**
 * 月费订单的通知必须是 BBpay 自己收的钱：
 * - 配了单独的月费应用：app_id 必须是那个应用（或月费小程序）；
 * - 月费小程序（miniAppId）付的钱也是 BBpay 自己收的；
 * - 没配：app_id 是 BBpay 应用，并且不是代商户收的（没有 auth_app_id，或 auth_app_id 就是自己）。
 * 否则商户可以用自己的授权下一笔 SUB 开头的单、付给自己，冒充付了月费。
 */
export function isOwnBillingPayment(
  n: { appId: string; authAppId?: string },
  apps: { mainAppId: string; billingAppId?: string; miniAppId?: string },
): boolean {
  if (apps.miniAppId && n.appId === apps.miniAppId) return true;
  if (apps.billingAppId) return n.appId === apps.billingAppId;
  return n.appId === apps.mainAppId && (!n.authAppId || n.authAppId === n.appId);
}

/** SUB + 时间戳 + 随机串，≤ 64 位，只含字母数字。 */
export function billingTradeNo(now: number, rand: string): string {
  return `${BILLING_PREFIX}${now}${rand.replace(/[^A-Za-z0-9]/g, "").slice(0, 12)}`;
}

/** 下单金额：按下单那一刻的价格（活动期间是折后价）。 */
export function planAmount(plan: Plan, months: number, now: Date = new Date()): string {
  return (Math.round(planPrice(plan, now) * months * 100) / 100).toFixed(2);
}

export function billingSubject(plan: Plan, months: number, kind: "signup" | "renew"): string {
  return `BBpay ${PLAN_LABEL[plan]} ${months} 个月${kind === "renew" ? "（续费）" : ""}`;
}

/** 手机浏览器走手机网站支付（H5 收银台），电脑走电脑网站支付。 */
export function channelForUserAgent(ua: string | null): "page" | "wap" {
  return /Mobile|Android|iPhone|iPad|MicroMessenger|AlipayClient/i.test(ua ?? "") ? "wap" : "page";
}

/** 套餐是否已到期（paidUntil 是北京时间日期，当天仍有效）。没登记到期日的老账号不限制。 */
export function isExpired(paidUntil: string | null, today: string): boolean {
  return paidUntil !== null && paidUntil < today;
}

/** 到期后的宽限天数：这几天只提醒、不停服，免得商户忘了续费、网站突然收不了款。 */
export const GRACE_DAYS = 3;
/** 提前几天发续费提醒。 */
export const REMIND_DAYS_BEFORE = 3;

/** YYYY-MM-DD 加减天数。 */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 宽限期最后一天（这天仍可用）。 */
export function graceUntil(paidUntil: string): string {
  return addDays(paidUntil, GRACE_DAYS);
}

/** 接口是否暂停：过了宽限期才停。 */
export function isSuspended(paidUntil: string | null, today: string): boolean {
  return paidUntil !== null && graceUntil(paidUntil) < today;
}

export type ReminderKind = "before" | "due";

/**
 * 今天该发哪封续费提醒（每个到期日每种只发一次，由调用方去重）。
 * - before：到期前 3 天起（定时任务漏跑一天也能补上）
 * - due：到期当天到宽限期结束
 */
export function reminderDue(paidUntil: string | null, today: string): ReminderKind | null {
  if (!paidUntil) return null;
  if (today >= paidUntil && today <= graceUntil(paidUntil)) return "due";
  if (today >= addDays(paidUntil, -REMIND_DAYS_BEFORE) && today < paidUntil) return "before";
  return null;
}

/**
 * 免费体验账号的「已付至」：设成已过宽限期的日期，凡是按到期判断的地方默认都拦住正式收款。
 * 付第一个月时 markBillingPaid 会从今天开始算一个月。
 */
export function trialPaidUntil(today: string): string {
  return addDays(today, -(GRACE_DAYS + 1));
}

/**
 * 下单前检查套餐：返回拦截原因，null = 可以下单。
 * - 免费体验（还没付第一个月）：沙箱随便用，正式收款要先付月费；
 * - 付过费的：过了宽限期，沙箱和正式都暂停。
 */
export function orderBlock(
  m: { paidUntil: string | null; trial: boolean },
  mode: "test" | "live",
  today: string,
): "trial" | "suspended" | null {
  if (m.trial) return mode === "live" ? "trial" : null;
  return isSuspended(m.paidUntil, today) ? "suspended" : null;
}

/** 拦截原因 → 给接口调用方看的话。 */
export function orderBlockMessage(reason: "trial" | "suspended", paidUntil: string | null): string {
  return reason === "trial"
    ? "还在免费体验：沙箱 Key 可以随便测；正式收款请先在 BBpay 后台「账号与续费」页付第一个月月费，付完立即生效"
    : `套餐已于 ${paidUntil} 到期、宽限期已过，请在后台「账号与续费」页续费，付完立即恢复`;
}
