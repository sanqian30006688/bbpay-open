/**
 * Webhook 签名和重试规则（纯函数，只依赖 node:crypto，方便测试；商户验签逻辑和这里一一对应）。
 *
 * 请求头 BBpay-Signature: t=<unix 秒>,v1=<hex>
 * v1 = HMAC-SHA256(key = 商户的 whsec_ 密钥, message = `${t}.${原始请求体}`)
 * 商户要：用原始请求体（不要先 JSON.parse 再 stringify）算一遍对比，并拒绝 t 超过 5 分钟的请求（防重放）。
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "BBpay-Signature";
export const TOLERANCE_SECONDS = 300;

export function newWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

export function computeSignature(secret: string, timestamp: number, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export function signatureHeader(secret: string, timestamp: number, body: string): string {
  return `t=${timestamp},v1=${computeSignature(secret, timestamp, body)}`;
}

/** 商户侧验签（也给测试和文档示例用）。 */
export function verifySignature(
  header: string | null, body: string, secret: string, nowSeconds: number, tolerance = TOLERANCE_SECONDS,
): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.trim().split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1) return false;
  if (Math.abs(nowSeconds - t) > tolerance) return false;
  const expected = Buffer.from(computeSignature(secret, t, body), "hex");
  const got = Buffer.from(parts.v1, "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** 失败后多久重试：1 分钟、5 分钟、30 分钟、2 小时、6 小时、12 小时、24 小时，共 8 次。 */
export const RETRY_DELAYS_SECONDS = [60, 300, 1800, 7200, 21600, 43200, 86400];
export const MAX_ATTEMPTS = RETRY_DELAYS_SECONDS.length + 1;

/** 第 attempts 次失败后，下次重试要等多少秒；用完了返回 null（不再重试）。 */
export function retryDelay(attempts: number): number | null {
  return attempts >= 1 && attempts <= RETRY_DELAYS_SECONDS.length ? RETRY_DELAYS_SECONDS[attempts - 1] : null;
}

export type WebhookEvent = "payment.succeeded" | "order.closed" | "refund.succeeded" | "webhook.test";

/** 订单状态变化对应推什么事件。TRADE_FINISHED（交易结束、不可退款）在 SUCCESS 之后到，不重复推。 */
export function eventForStatus(prev: string | null, next: string): WebhookEvent | null {
  if (next === "TRADE_SUCCESS" || (next === "TRADE_FINISHED" && prev !== "TRADE_SUCCESS")) return "payment.succeeded";
  if (next === "TRADE_CLOSED") return "order.closed";
  return null;
}

/**
 * Webhook 地址校验，返回错误文案或 null。
 * 正式环境只收 https；不允许指向本机和内网地址（防止被拿来探测内网）。
 */
export function validateWebhookUrl(raw: string, allowInsecure: boolean): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "地址格式不对，要以 https:// 开头";
  }
  if (u.protocol !== "https:" && !(allowInsecure && u.protocol === "http:")) return "只支持 https:// 地址";
  if (u.username || u.password) return "地址里不能带账号密码";
  if (raw.length > 500) return "地址太长了";
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!allowInsecure) {
    const internal =
      host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") ||
      /^(127|10|0)\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === "::1" || /^f[cd]/.test(host) || /^fe80:/.test(host) ||
      host === "metadata.google.internal";
    if (internal) return "不能用本机或内网地址";
  }
  return null;
}

/**
 * 按单回调（下单时带 notify_url）用的表单签名，适合只认表单回调的老式商城系统：
 * 除 sign 外的字段按字段名升序拼成 `k=v&k=v`（不做 URL 编码、跳过空值），
 * sign = HMAC-SHA256(key = 商户的 whsec_ 密钥, message = 拼好的字符串) 的小写 hex。
 */
export function formSignContent(params: Record<string, string>): string {
  return Object.keys(params)
    .filter((k) => k !== "sign" && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
}

export function formSign(secret: string, params: Record<string, string>): string {
  return createHmac("sha256", secret).update(formSignContent(params)).digest("hex");
}

/** 商户侧验表单签名（也给测试和文档示例用）：签名对、timestamp 在 5 分钟内。 */
export function verifyFormSign(params: Record<string, string>, secret: string, nowSeconds: number, tolerance = TOLERANCE_SECONDS): boolean {
  const t = Number(params.timestamp);
  if (!params.sign || !Number.isInteger(t) || Math.abs(nowSeconds - t) > tolerance) return false;
  const expected = Buffer.from(formSign(secret, params), "hex");
  const got = Buffer.from(params.sign, "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}
