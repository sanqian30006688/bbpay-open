/**
 * 支付宝相关的纯规则函数（不依赖 SDK，方便单元测试）。
 * 依据：支付宝开放平台公开文档（摘要见 docs/alipay/README.md）。
 */

/** 商家分账单笔最高比例：订单金额的 30%。 */
export const MAX_ROYALTY_RATIO = 0.3;

/** 个人账户（无营业执照）电脑网站支付限额。 */
export const PERSONAL_LIMITS = { perOrder: 50, perDay: 1000 } as const;

/**
 * 把金额规范成支付宝要求的字符串：单位元，最多两位小数，范围 0.01 ~ 100000000。
 * 不合法时抛错。
 */
export function formatAmount(input: string | number): string {
  const s = typeof input === "number" ? String(input) : input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) {
    throw new Error(`金额格式不对：${input}（单位元，最多两位小数）`);
  }
  const cents = toCents(s);
  if (cents < 1 || cents > 100_000_000_00) {
    throw new Error(`金额超出范围：${input}（0.01 ~ 100000000 元）`);
  }
  return (cents / 100).toFixed(2);
}

/** 元（字符串）转分（整数），避免浮点误差。 */
export function toCents(amount: string): number {
  const [yuan, fen = ""] = amount.split(".");
  return Number(yuan) * 100 + Number((fen + "00").slice(0, 2));
}

/**
 * 商户订单号：64 位以内，只能是字母、数字、下划线、中划线。
 */
export function isValidOutTradeNo(no: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(no);
}

/**
 * 商户订单号和别的商户撞号时，发给支付宝的替代单号：BB + 时间戳 + 随机串，≤ 64 位，只含字母数字。
 * 不以 SUB 开头（那是 BBpay 月费订单的前缀）。
 */
export function fallbackTradeNo(now: number, rand: string): string {
  return `BB${now}${rand.replace(/[^A-Za-z0-9]/g, "").slice(0, 12)}`;
}

/**
 * 计算分账金额（向下取整到分），并确保不超过订单金额的 30%。
 * @param orderAmount 订单实收金额，例如 "29.90"
 * @param ratio 分账比例，0 ~ 0.3
 */
export function royaltyAmount(orderAmount: string, ratio: number): string {
  if (!(ratio > 0 && ratio <= MAX_ROYALTY_RATIO)) {
    throw new Error(`分账比例必须在 0 到 ${MAX_ROYALTY_RATIO * 100}% 之间，当前 ${ratio}`);
  }
  const cents = Math.floor(toCents(formatAmount(orderAmount)) * ratio);
  if (cents < 1) throw new Error("分账金额不足 0.01 元");
  return (cents / 100).toFixed(2);
}

/** 个人账户是否超出单笔限额。 */
export function exceedsPersonalPerOrder(amount: string): boolean {
  return toCents(formatAmount(amount)) > PERSONAL_LIMITS.perOrder * 100;
}

/**
 * 去掉值为 undefined 的字段。alipay-sdk 签名时遇到 undefined 会直接抛
 * 「Cannot convert undefined or null to object」，所以可选参数必须先过一遍这个。
 */
/** 支付宝 APPID：16 位数字。环境变量里粘错（比如混进了公钥）时用它拦下来。 */
export function isValidAppId(id: string): boolean {
  return /^\d{16}$/.test(id);
}

export function compact<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

/** 支付宝交易状态。 */
export type TradeStatus = "WAIT_BUYER_PAY" | "TRADE_SUCCESS" | "TRADE_FINISHED" | "TRADE_CLOSED";

/**
 * 状态先后顺序。通知会乱序、会重复，所以只允许往后走：
 * 待付款 → 付款成功 → 交易结束（不可退款）/ 交易关闭（超时未付或全额退款）。
 */
const STATUS_RANK: Record<TradeStatus, number> = {
  WAIT_BUYER_PAY: 0,
  TRADE_SUCCESS: 1,
  TRADE_FINISHED: 2,
  TRADE_CLOSED: 2,
};

export function isTradeStatus(s: unknown): s is TradeStatus {
  return typeof s === "string" && s in STATUS_RANK;
}

export function statusRank(s: TradeStatus): number {
  return STATUS_RANK[s];
}

/** 新状态是否应该覆盖旧状态（只前进，不回退，同级不覆盖）。 */
export function shouldAdvanceStatus(from: TradeStatus, to: TradeStatus): boolean {
  return STATUS_RANK[to] > STATUS_RANK[from];
}

/** 是否已经收到钱。 */
export function isPaid(s: TradeStatus): boolean {
  return s === "TRADE_SUCCESS" || s === "TRADE_FINISHED";
}

/** 两个金额字符串是否相等（"1" 和 "1.00" 视为相等）。 */
export function sameAmount(a: string, b: string): boolean {
  return toCents(formatAmount(a)) === toCents(formatAmount(b));
}

/** API Key 的模式：bbp_test_ = 沙箱，bbp_live_ = 正式收款；格式不对返回 null。 */
export function apiKeyMode(key: string): "test" | "live" | null {
  const m = /^bbp_(test|live)_[A-Za-z0-9_-]+$/.exec(key);
  return m ? (m[1] as "test" | "live") : null;
}

/** 异步通知来自的环境要和订单的模式一致：正式订单只认正式网关的通知，测试订单只认沙箱的。 */
export function notifyMatchesOrderMode(orderMode: "test" | "live", notifyEnv: "sandbox" | "production"): boolean {
  return (orderMode === "live") === (notifyEnv === "production");
}

/**
 * 下单方式：
 * - page = 电脑网站支付（FAST_INSTANT_TRADE_PAY）
 * - wap  = 手机网站支付（QUICK_WAP_WAY）
 * - qr   = 订单码支付（alipay.trade.precreate，QR_CODE_OFFLINE；原「当面付扫码支付」）。
 *          一单一码、金额锁定、2 小时内有效；电脑上展示成二维码，手机上打开链接会跳支付宝 App。
 *          个体户 / 小微商户不用 ICP 备案就能签约，适合没有网站支付的商户。
 */
export type PayChannel = "page" | "wap" | "qr";

/** 解析请求里的 channel：没传 = page；不认识返回 null。 */
export function parsePayChannel(v: unknown): PayChannel | null {
  if (v === undefined || v === null || v === "") return "page";
  return v === "page" || v === "wap" || v === "qr" ? v : null;
}

/** 买家 IP（传给支付宝风控，订单码支付可选）：只接受 IPv4 / IPv6 字面量。 */
export function isIpLiteral(v: string): boolean {
  if (/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(v)) {
    return v.split(".").every((p) => Number(p) <= 255);
  }
  return v.length <= 45 && v.includes(":") && /^[0-9a-fA-F:.]+$/.test(v);
}

/**
 * 订单码支付下单失败时给商户看的说明（按支付宝 sub_code）。没有对应说明返回 null。
 * 错误码见 https://opendocs.alipay.com/open/05osv9.md
 */
export function qrPayErrorHint(subCode: string | undefined): string | null {
  switch (subCode) {
    case "ACQ.ACCESS_FORBIDDEN":
    case "isv.insufficient-user-permissions":
      return "你绑定的支付宝没有签约「订单码支付」（原当面付扫码），或合约已到期，请在 b.alipay.com 产品中心签约 / 续签后重试";
    case "isv.insufficient-isv-permissions":
      return "BBpay 的支付宝应用还没开通订单码支付权限，请联系 BBpay";
    case "ACQ.BEYOND_PER_RECEIPT_SINGLE_RESTRICTION":
    case "ACQ.MERCHANT_PERM_RECEIPT_SINGLE_LIMIT":
      return "超过单笔收款限额（资料没补全时单笔最多 2000 元），请在支付宝补全签约资料";
    case "ACQ.BEYOND_PER_RECEIPT_DAY_RESTRICTION":
    case "ACQ.MERCHANT_PERM_RECEIPT_DAY_LIMIT":
      return "超过当日累计收款限额（资料没补全时每天最多 20000 元），请在支付宝补全签约资料";
    case "ACQ.MERCHANT_PERM_RECEIPT_SUSPEND_LIMIT":
    case "ACQ.MERCHANT_STATUS_NOT_NORMAL":
      return "支付宝暂停了这个账户的收款（常见于签约资料 30 天内没补全，或三个月没有交易），请到支付宝商家中心处理";
    case "ACQ.RISK_MERCHANT_IP_NOT_EXIST":
      return "支付宝要求带上买家 IP：下单时传 buyer_ip";
    default:
      return null;
  }
}

/**
 * 存到订单上的支付宝报错：错误码 + 支付宝原话 + BBpay 的说明（有的话），最长 500 字。
 * 例：「ACQ.ACCESS_FORBIDDEN 无权限使用接口。你绑定的支付宝没有签约…」
 */
export function alipayErrorSummary(subCode: string | undefined, subMsg: string | undefined, code?: string): string {
  const head = [subCode || code, subMsg].filter(Boolean).join(" ") || "支付宝下单失败";
  const hint = qrPayErrorHint(subCode);
  return (hint ? `${head}。${hint}` : head).slice(0, 500);
}
