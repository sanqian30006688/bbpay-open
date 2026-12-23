/**
 * 即刻收（智能收款套件）平台模式：纯规则，不碰网络和数据库，方便单测。
 *
 * BBpay 作为「即刻收合作平台」：
 * - external_owner_id = BBpay 商户 id（创作者）
 * - out_product_id    = BBpay 生成的商品 id（np_ 开头，全平台唯一）；商户自己用 product_key 引用
 * - external_buyer_id = 商户 id + "." + 商户系统里的用户 id（不同商户的用户不会串）
 * 文档：https://aipay.alipay.com/docs/vibe-pay/nowpay/platform/platfrom-guide.md
 */

export type CapabilityStatus =
  | "NOT_CONFIGURED" | "CONFIGURING" | "PENDING" | "ACTION_REQUIRED" | "ENABLED" | "DISABLED" | "TERMINATED";
export type BillingMode = "ONE_TIME" | "ONE_TIME_DURATION" | "QUANTITY";
export type QuotaUnit = "COUNT" | "POINT";

export const CAPABILITY_LABEL: Record<CapabilityStatus, string> = {
  NOT_CONFIGURED: "未设置收费",
  CONFIGURING: "设置中",
  PENDING: "审核中",
  ACTION_REQUIRED: "需要处理",
  ENABLED: "售卖中",
  DISABLED: "已停售",
  TERMINATED: "已归档",
};

export const BILLING_LABEL: Record<BillingMode, string> = {
  ONE_TIME: "永久买断",
  ONE_TIME_DURATION: "时长包",
  QUANTITY: "次数 / 积分包",
};

/** 商户给商品起的 key：字母数字下划线中划线，1–48 位。 */
export function isValidProductKey(key: string): boolean {
  return /^[A-Za-z0-9_-]{1,48}$/.test(key);
}

/** 商户系统里的用户 id：可见 ASCII，不含空白，1–100 位（拼上商户 id 后不超过 128）。 */
export function isValidBuyerId(id: string): boolean {
  return /^[\x21-\x7e]{1,100}$/.test(id);
}

export function externalBuyerId(merchantId: string, buyerId: string): string {
  return `${merchantId}.${buyerId}`;
}

/** 商户的幂等请求号，和 buyer id 同样的规则，最长 64。 */
export function isValidRequestId(id: string): boolean {
  return /^[A-Za-z0-9_.:-]{1,64}$/.test(id);
}

/** 给支付宝的 out_request_no：商户 id + 商户请求号，同一商户同一请求号永远映射到同一个值（可以安全重试）。 */
export function outRequestNo(merchantId: string, kind: "c" | "p", requestId: string): string {
  return `${kind}_${merchantId}_${requestId}`.slice(0, 128);
}

/** 初始化收费时给支付宝的收费模式提示（价格由创作者在支付宝托管页设置）。 */
export function pricingHint(mode: BillingMode, unit?: QuotaUnit): { billing_mode: BillingMode; quota_unit?: QuotaUnit }[] {
  return mode === "QUANTITY" ? [{ billing_mode: mode, quota_unit: unit ?? "COUNT" }] : [{ billing_mode: mode }];
}

export function isCapabilityStatus(s: unknown): s is CapabilityStatus {
  return typeof s === "string" && s in CAPABILITY_LABEL;
}

export function isBillingMode(s: unknown): s is BillingMode {
  return typeof s === "string" && s in BILLING_LABEL;
}

/** 状态决定后台显示哪个按钮。 */
export function nextStep(status: CapabilityStatus): "initialize" | "manage" | "none" {
  if (status === "NOT_CONFIGURED" || status === "CONFIGURING") return "initialize";
  return "manage";
}
