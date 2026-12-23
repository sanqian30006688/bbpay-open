/**
 * 商户的开通进度（纯函数，方便测试）：
 * 绑定支付宝 → 开通至少一个收款产品 → 付第一个月（只有免费体验账号有这步）→ 接到网站 → 收到第一笔钱。
 *
 * 目的：后台任何时候只告诉商户「现在该做哪一步」，并且先确认能收款再付钱，
 * 不再出现「付了月费才发现签不下来」。
 */
export type JourneyStepKey = "bind" | "sign" | "pay" | "connect" | "first";

export interface JourneyInput {
  /** 免费体验中：还没付过月费 */
  trial: boolean;
  bound: boolean;
  /** 支付宝产品签约状态（null = 还没查到） */
  signItems: { name: string; state: string }[] | null;
  /** 已经动手接入了：建过正式 Key、开过正式的易支付，或者下过正式订单 */
  connected: boolean;
  /** 正式收款成功的笔数 */
  livePaid: number;
}

export interface JourneyStep {
  key: JourneyStepKey;
  state: "done" | "now" | "todo";
}

export interface Journey {
  steps: JourneyStep[];
  /** 现在该做的那一步；null = 全部走完，已经在正常收款 */
  current: JourneyStepKey | null;
  /** 已开通可用的产品名 */
  signed: string[];
  /** 支付宝审核中的产品名（商户只需要等） */
  pending: string[];
  /** 审核通过、等商户自己在支付宝里确认的产品名 */
  confirm: string[];
  /** 审核没通过的产品名（要改资料重新提交） */
  rejected: string[];
  /** 已到期或被停用的产品名 */
  invalid: string[];
  /**
   * 绑定了，但一个产品的状态都没查到（还没查过、支付宝不让查、或者返回了不认识的值）。
   * 这时不能对商户说「你还没开通」：他可能早就开通了，只是我们看不到。
   */
  unknown: boolean;
}

export const JOURNEY_LABEL: Record<JourneyStepKey, string> = {
  bind: "绑定支付宝",
  sign: "开通收款产品",
  pay: "付月费",
  connect: "接到网站",
  first: "收到第一笔钱",
};

export function journey(i: JourneyInput): Journey {
  const items = i.signItems ?? [];
  const names = (state: string) => items.filter((p) => p.state === state).map((p) => p.name);
  const signed = names("signed");
  const order: JourneyStepKey[] = i.trial ? ["bind", "sign", "pay", "connect", "first"] : ["bind", "sign", "connect", "first"];
  const done: Record<JourneyStepKey, boolean> = {
    bind: i.bound,
    // 签约状态还没查到、但已经真收到过钱：说明产品是开通了的，不拦在这一步
    sign: signed.length > 0 || (i.signItems === null && i.livePaid > 0),
    pay: !i.trial,
    connect: i.connected || i.livePaid > 0,
    first: i.livePaid > 0,
  };
  // 严格按顺序：第一个没完成的就是「现在该做的」，它后面的一律算还没轮到，免得商户跳着做
  const at = order.findIndex((k) => !done[k]);
  const steps = order.map((key, n): JourneyStep => ({ key, state: at === -1 || n < at ? "done" : n === at ? "now" : "todo" }));
  return {
    steps,
    current: at === -1 ? null : order[at],
    signed,
    pending: names("pending"),
    confirm: names("confirm"),
    rejected: names("rejected"),
    invalid: names("invalid"),
    unknown: i.bound && !items.some((p) => p.state !== "unknown"),
  };
}
