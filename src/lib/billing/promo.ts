/**
 * 月费限时活动（纯函数，方便测试）。
 * 活动期间开通和续费都按折后价下单；金额在建单时写进 billing_orders，
 * 付款通知按订单里的金额核对，所以已经付过的订单、活动前后建的订单互不影响。
 * 到点自动恢复原价，不用改配置；下次活动改这里的时间和折扣即可。
 */
import { PLAN_PRICE, type Plan } from "../admin/access.ts";

export interface Promo {
  /** 活动名，显示在官网横幅、价格卡和开通页。 */
  name: string;
  /** 折扣，0.8 = 8 折。 */
  rate: number;
  /** 「8 折」这样的短文案。 */
  off: string;
  /** 开始（含），ISO 时间。 */
  startsAt: string;
  /** 结束（不含），ISO 时间。 */
  endsAt: string;
  /** 给人看的截止时间（北京时间）。 */
  endsLabel: string;
}

/** 黑色星期五：即日起到 2026-12-10 23:59（北京时间），新开通和续费都 8 折。 */
export const BLACK_FRIDAY_2026: Promo = {
  name: "黑五限时",
  rate: 0.8,
  off: "8 折",
  startsAt: "2026-11-09T00:00:00+08:00",
  endsAt: "2026-12-11T00:00:00+08:00",
  endsLabel: "12 月 10 日 23:59",
};

export function activePromo(now: Date = new Date(), promo: Promo = BLACK_FRIDAY_2026): Promo | null {
  const t = now.getTime();
  return t >= Date.parse(promo.startsAt) && t < Date.parse(promo.endsAt) ? promo : null;
}

/** 某个时刻的月费单价（元，最多两位小数）。 */
export function planPrice(plan: Plan, now: Date = new Date(), promo: Promo = BLACK_FRIDAY_2026): number {
  const p = activePromo(now, promo);
  const list = PLAN_PRICE[plan];
  return p ? Math.round(list * p.rate * 100) / 100 : list;
}

/** 两档套餐此刻的价格，传给页面显示（原价 + 现价 + 活动信息）。 */
export interface PriceView {
  list: Record<Plan, number>;
  now: Record<Plan, number>;
  promo: Pick<Promo, "name" | "off" | "endsLabel"> | null;
}

export function priceView(now: Date = new Date(), promo: Promo = BLACK_FRIDAY_2026): PriceView {
  const p = activePromo(now, promo);
  return {
    list: { basic: PLAN_PRICE.basic, pro: PLAN_PRICE.pro },
    now: { basic: planPrice("basic", now, promo), pro: planPrice("pro", now, promo) },
    promo: p ? { name: p.name, off: p.off, endsLabel: p.endsLabel } : null,
  };
}

/** 54.4 → "54.4"，68 → "68"：页面上不显示多余的 .00。 */
export function yuan(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, "");
}
