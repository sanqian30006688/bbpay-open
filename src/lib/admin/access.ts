/**
 * 平台总后台的权限和套餐价格（纯函数，方便测试）。
 * 管理员 = 邮箱在环境变量 ADMIN_EMAILS 里（逗号分隔，不分大小写）。没配就没有人能进。
 */

export function parseAdminEmails(raw: string | undefined): string[] {
  return (raw ?? "").split(/[,\s]+/).map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@"));
}

export function isAdminEmail(email: string | null | undefined, raw: string | undefined): boolean {
  if (!email) return false;
  return parseAdminEmails(raw).includes(email.trim().toLowerCase());
}

/** 月费（元），和官网、注册页一致。 */
export const PLAN_PRICE = { basic: 68, pro: 118 } as const;
export const PLAN_LABEL = { basic: "基础版", pro: "专业版" } as const;
export type Plan = keyof typeof PLAN_PRICE;

/** 按套餐估算的月订阅收入：只算没停用的商户。还没接扣费，所以只是估算。 */
export function estimateMrr(merchants: { plan: string; disabledAt: string | null }[]): number {
  return merchants.reduce(
    (s, m) => s + (m.disabledAt ? 0 : PLAN_PRICE[m.plan as Plan] ?? 0),
    0,
  );
}

/**
 * 「已付至」日期加 n 个月（YYYY-MM-DD）。月底顺延到下月最后一天，比如 1-31 加 1 个月是 2-28/29。
 * 如果已经过期，从 today 开始算。
 */
export function addMonths(from: string | null, months: number, today: string): string {
  const base = from && from > today ? from : today;
  const [y, m, d] = base.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

/** 北京时间的今天（YYYY-MM-DD）。 */
export function bjToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}
