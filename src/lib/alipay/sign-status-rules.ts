/**
 * 商户收款产品的签约状态（alipay.open.agent.signstatus.query）：纯函数部分，方便单测。
 * 产品码见 https://opendocs.alipay.com/isv/04eh3g（获取商家产品开通状态）。
 */

export interface PayProduct {
  code: string;
  name: string;
  /** BBpay 下单时对应的 channel */
  channel: "wap" | "page" | "qr";
}

/** 和 BBpay 三个收银台相关的产品。订单码支付是当面付扫码的新名字，两个签了任一个都能用 channel=qr。 */
export const PAY_PRODUCTS: readonly PayProduct[] = [
  { code: "QUICK_WAP_WAY", name: "手机网站支付", channel: "wap" },
  { code: "FAST_INSTANT_TRADE_PAY", name: "电脑网站支付", channel: "page" },
  { code: "I1080300001000068149", name: "订单码支付", channel: "qr" },
  { code: "I1011000100000000001", name: "当面付", channel: "qr" },
];

export type SignState = "signed" | "none" | "invalid" | "pending" | "confirm" | "rejected" | "unknown";

/**
 * 支付宝返回的 status 归成几类；没见过的值归 unknown，页面上原样显示。
 * 线上实际见过的值（2026-12）：valid、none、auditReject。代开通接口文档里同一套产品状态还有
 * restrictValid（受限生效，能收款但有限额）、audit、waitConfirm（审核过了，等商户在支付宝里确认）、invalid、restrictInvalid。
 */
export function classifySignStatus(status: string | null | undefined): SignState {
  const s = (status ?? "").trim().toLowerCase();
  if (!s) return "unknown";
  // 审核没通过（支付宝返回 auditReject）：要先于「审核中」判断，否则会被 audit 吃掉、一直显示成审核中
  if (/reject|refus|deny|denied|not_?pass|unpass|audit_?fail|驳回|拒绝|未通过|不通过/.test(s)) return "rejected";
  // 先判断 invalid，免得被 valid 吃掉（restrictInvalid 也在这里）
  if (/invalid|expire|stop|close|freeze|frozen|cancel|terminat|失效|到期|冻结|关闭/.test(s)) return "invalid";
  // restrictValid = 资料没补全时的受限生效：能收款，只是有限额（见 signLimited）
  if (/^(restrict_?)?(valid|effect|signed|success|active|normal|open)|已签约|已开通|生效/.test(s)) return "signed";
  if (/^none$|not_?sign|unsign|no_?sign|未签约|未开通/.test(s)) return "none";
  // 审核通过、等商户自己在支付宝里点确认：要商户动手，不能和「等着就行」的审核中混在一起
  if (/wait_?confirm|to_?confirm|待确认/.test(s)) return "confirm";
  if (/audit|wait|process|signing|apply|pending|审核|处理中/.test(s)) return "pending";
  return "unknown";
}

/** 已开通但有限额（支付宝返回 restrictValid）：页面上提醒商户补资料可以提额。 */
export function signLimited(status: string | null | undefined): boolean {
  return /^restrict_?valid/i.test((status ?? "").trim());
}

/** 用支付宝商家平台自己的说法（「立即开通」「已开通」），商户在两边看到的词对得上。 */
export const SIGN_STATE_LABEL: Record<SignState, string> = {
  signed: "已开通",
  none: "未开通",
  invalid: "已到期 / 停用",
  pending: "支付宝审核中",
  confirm: "等你确认",
  rejected: "审核没通过",
  unknown: "状态未知",
};

export interface ProductSignStatus extends PayProduct {
  /** 支付宝原始状态值；支付宝没返回这个产品时为 null */
  status: string | null;
  state: SignState;
}

/** 解析接口返回（SDK 会把 sign_status_list 转成 signStatusList，两种都认），按 PAY_PRODUCTS 的顺序排好。 */
export function parseSignStatusList(res: unknown): ProductSignStatus[] {
  const r = (res ?? {}) as Record<string, unknown>;
  const list = (r.signStatusList ?? r.sign_status_list ?? []) as unknown;
  const byCode = new Map<string, string>();
  if (Array.isArray(list)) {
    for (const item of list) {
      const i = (item ?? {}) as Record<string, unknown>;
      const code = i.productCode ?? i.product_code;
      if (typeof code === "string") byCode.set(code, typeof i.status === "string" ? i.status : "");
    }
  }
  return PAY_PRODUCTS.map((p) => {
    const status = byCode.has(p.code) ? byCode.get(p.code)! : null;
    return { ...p, status, state: status === null ? "unknown" : classifySignStatus(status) };
  });
}

/**
 * 按支付宝原始 status 重新归类。库里存的 state 是查询当时算的；归类规则改了以后（比如新认得 auditReject），
 * 读出来时重算一遍，旧记录不用等下次查询就是对的。
 */
export function reclassify(items: ProductSignStatus[] | null | undefined): ProductSignStatus[] | null {
  if (!items) return null;
  return items.map((i) => ({ ...i, state: i.status === null || i.status === undefined ? "unknown" : classifySignStatus(i.status) }));
}

/**
 * 查到了确定的结果，而且一个能用的产品都没有。
 * 全是「状态未知」（支付宝没返回、还没查到）时不算：那是我们没查到，不能对商户说「你还没开通」。
 */
export function noneSigned(items: ProductSignStatus[] | null | undefined): boolean {
  if (!items || items.length === 0) return false;
  return !items.some((i) => i.state === "signed") && items.some((i) => i.state !== "unknown");
}

/**
 * 某个收银台确定用不了：对应的产品状态都查到了，而且没有一个是已开通。
 * 有查不到的就不下结论（订单码支付和当面付任一个能用，channel=qr 就能用）。
 */
export function channelBlocked(items: ProductSignStatus[], channel: PayProduct["channel"]): boolean {
  const mine = items.filter((i) => i.channel === channel);
  return mine.length > 0 && mine.every((i) => i.state !== "unknown" && i.state !== "signed");
}

/** 某个收银台现在能不能用：任一对应产品已签约就算能用。 */
export function channelUsable(items: ProductSignStatus[], channel: PayProduct["channel"]): boolean {
  return items.some((i) => i.channel === channel && i.state === "signed");
}
