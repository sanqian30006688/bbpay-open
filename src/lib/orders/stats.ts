/**
 * 后台概览统计（纯函数，方便测试）。日期一律按北京时间算「哪一天」。
 */

export interface StatOrder {
  amount: string;
  status: string;
  createdAt: string;
  paidAt: string | null;
}

export interface Summary {
  /** 最近 30 天每天的收款额（元），下标 0 是 29 天前，29 是今天 */
  daily: number[];
  /** 再往前 30 天，用来画「上期」 */
  prevDaily: number[];
  /** daily[0] 对应的日期（北京时间，YYYY-MM-DD） */
  startDate: string;
  /** 最近 30 天收款总额、成功笔数，最近 30 天下单数（算转化率） */
  total30: number;
  paid30: number;
  created30: number;
  prevTotal30: number;
  /** 今天收到的付款笔数 */
  paidToday: number;
}

const DAY = 86400_000;
const BJ = 8 * 3600_000;

/** 北京时间的「第几天」（自 1970-01-01 起）。 */
export function bjDay(iso: string | Date): number {
  const t = typeof iso === "string" ? Date.parse(iso) : iso.getTime();
  return Math.floor((t + BJ) / DAY);
}

const isPaid = (s: string) => s === "TRADE_SUCCESS" || s === "TRADE_FINISHED";
const cents = (a: string) => Math.round(Number(a) * 100);

export function summarize(orders: StatOrder[], now: Date = new Date()): Summary {
  const today = bjDay(now);
  const dailyC = new Array(60).fill(0); // 0..29 上期，30..59 本期
  let paid30 = 0, created30 = 0, paidToday = 0;
  for (const o of orders) {
    const created = today - bjDay(o.createdAt);
    if (created >= 0 && created < 30) created30++;
    if (!isPaid(o.status)) continue;
    const d = today - bjDay(o.paidAt ?? o.createdAt);
    if (d < 0 || d >= 60) continue;
    dailyC[59 - d] += cents(o.amount);
    if (d < 30) paid30++;
    if (d === 0) paidToday++;
  }
  const daily = dailyC.slice(30).map((c) => c / 100);
  const prevDaily = dailyC.slice(0, 30).map((c) => c / 100);
  const sum = (a: number[]) => Math.round(a.reduce((s, v) => s + v * 100, 0)) / 100;
  return {
    daily,
    prevDaily,
    startDate: new Date((today - 29) * DAY).toISOString().slice(0, 10),
    total30: sum(daily),
    paid30,
    created30,
    prevTotal30: sum(prevDaily),
    paidToday,
  };
}

/** 图表纵轴刻度：取 1/2/5×10^n 里能让最大值落在 4~5 格内的步长。 */
export function niceStep(max: number): number {
  if (!(max > 0)) return 1;
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (raw <= m * pow) return m * pow;
  return 10 * pow;
}
