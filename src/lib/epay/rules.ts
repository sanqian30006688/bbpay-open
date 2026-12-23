/**
 * 易支付（彩虹易支付类）协议兼容层的纯函数：签名、参数校验、回调参数。只依赖 node:crypto，方便单元测试。
 *
 * 为什么要兼容：new-api、sub2api、独角数卡、V2Board 这类 AI 中转站 / 发卡站的充值模块内置的就是这套协议，
 * 站长只要填「网关地址 + 商户 ID + 密钥」三个值就能换成 BBpay，不用改代码。
 * 这里只借用协议格式：钱仍由支付宝直接进商户自己的账户（BBpay 用商户授权的 app_auth_token 代下单），不经过 BBpay。
 *
 * 签名（协议规定，只能用 MD5）：去掉 sign、sign_type 和空值，按参数名 ASCII 升序拼成 `k=v&k=v`（值不做 URL 编码），
 * 末尾直接接上商户密钥，取 MD5 小写 hex。
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export type EpayParams = Record<string, string>;

/** 商户在易支付页选的收款方式：qr = 订单码支付（电脑扫码、手机跳支付宝）；web = 电脑网站支付 / 手机网站支付。 */
export type EpayChannel = "qr" | "web";

export function isEpayChannel(v: unknown): v is EpayChannel {
  return v === "qr" || v === "web";
}

export function signContent(params: EpayParams): string {
  return Object.keys(params)
    .filter((k) => k !== "sign" && k !== "sign_type" && params[k] !== "" && params[k] !== undefined)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
}

export function epaySign(params: EpayParams, key: string): string {
  return createHash("md5").update(signContent(params) + key, "utf8").digest("hex");
}

/** 验签（大小写不敏感，定长比较）。 */
export function verifyEpaySign(params: EpayParams, key: string): boolean {
  const got = (params.sign ?? "").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(got)) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(epaySign(params, key)));
}

/** 签好名的参数（加上 sign、sign_type=MD5）。 */
export function signParams(params: EpayParams, key: string): EpayParams {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== "" && v !== undefined));
  return { ...clean, sign: epaySign(clean, key), sign_type: "MD5" };
}

/** 两个字符串定长比较（api.php 用明文 key 鉴权）。 */
export function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** 新的商户密钥：32 位字母数字（不少插件只认字母数字）。 */
export function newEpayKey(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = randomBytes(32);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

/** 新的商户 ID（pid）：8 位数字，首位不为 0（有的插件把 pid 当整数存）。 */
export function newEpayPid(): string {
  return String(randomInt(10_000_000, 100_000_000));
}

export function isEpayPid(v: string): boolean {
  return /^\d{1,16}$/.test(v);
}

/**
 * 合并查询串和表单体的参数。不少面板会把同一组参数同时放在两处（sub2api 查单就是），同值放行；
 * 同一个参数两处的值不一样就拒绝（防止签名验的是一份、实际用的是另一份）。
 */
export function mergeParams(query: URLSearchParams, form: URLSearchParams | null): { params: EpayParams } | { error: string } {
  const params: EpayParams = {};
  for (const source of form ? [query, form] : [query]) {
    for (const k of new Set(source.keys())) {
      const values = source.getAll(k);
      if (new Set(values).size > 1) return { error: `参数 ${k} 出现了多个不同的值` };
      if (k in params && params[k] !== values[0]) return { error: `参数 ${k} 在网址和表单里的值不一致` };
      params[k] = values[0];
    }
  }
  return { params };
}

/** 收单请求（submit.php / mapi.php）校验后的结果。 */
export interface EpaySubmit {
  pid: string;
  /** 只支持支付宝；回调里原样带回（new-api 会核对它和下单时一致） */
  type: "alipay";
  outTradeNo: string;
  money: string;
  name: string;
  notifyUrl: string;
  returnUrl: string | null;
  param: string | null;
  /** 插件带的设备类型：mobile = 手机（用手机网站支付 / 直接跳支付宝），其余按电脑处理 */
  mobile: boolean;
  clientIp: string | null;
}

const MONEY = /^\d{1,9}(\.\d{1,2})?$/;

/**
 * 校验收单参数（签名另外验）。返回错误文案时，handler 按协议格式回给插件。
 * notify_url 的 https / 内网限制由调用方用 validateWebhookUrl 再查一遍。
 */
export function parseSubmit(p: EpayParams): { value: EpaySubmit } | { error: string } {
  const pid = p.pid ?? "";
  if (!isEpayPid(pid)) return { error: "商户 ID（pid）不对" };
  const type = (p.type ?? "").trim() || "alipay";
  if (type !== "alipay") return { error: `BBpay 只支持支付宝（type=alipay），不支持 ${type}` };
  const outTradeNo = p.out_trade_no ?? "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(outTradeNo)) return { error: "out_trade_no 只能包含字母、数字、下划线、中划线，最长 64 位" };
  const money = (p.money ?? "").trim();
  if (!MONEY.test(money) || !/[1-9]/.test(money)) return { error: "money 金额不对（单位元，最多两位小数，至少 0.01）" };
  const name = (p.name ?? "").trim();
  if (!name) return { error: "缺少商品名称 name" };
  if (name.length > 256) return { error: "商品名称 name 最多 256 个字" };
  const notifyUrl = (p.notify_url ?? "").trim();
  if (!notifyUrl) return { error: "缺少异步通知地址 notify_url" };
  const returnUrl = (p.return_url ?? "").trim();
  if (returnUrl && !isHttpUrl(returnUrl)) return { error: "return_url 必须是 http(s) 地址" };
  const param = p.param ?? "";
  if (param.length > 512) return { error: "param 最长 512 个字符" };
  const ip = (p.clientip ?? "").trim();
  return {
    value: {
      pid, type: "alipay", outTradeNo, money, name, notifyUrl,
      returnUrl: returnUrl || null,
      param: param || null,
      mobile: (p.device ?? "").toLowerCase() === "mobile",
      clientIp: ip || null,
    },
  };
}

export function isHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password && raw.length <= 500;
  } catch {
    return false;
  }
}

/**
 * 付款成功后发给商户的参数（未签名）。只有这几个字段：sub2api 会拒绝带了别的字段的回调。
 * 商品名里的 & 换成全角 ＆：签名串不做 URL 编码，go-epay（new-api 用的）会拒绝值里带 & 的回调。
 */
export function successFields(o: {
  pid: string; tradeNo: string; outTradeNo: string; type: string; name: string; money: string; param: string | null;
}): EpayParams {
  const f: EpayParams = {
    pid: o.pid,
    trade_no: o.tradeNo,
    out_trade_no: o.outTradeNo,
    type: o.type,
    name: o.name.replaceAll("&", "＆"),
    money: o.money,
    trade_status: "TRADE_SUCCESS",
  };
  if (o.param) f.param = o.param;
  return f;
}

/** 把参数接到地址后面（地址已有查询串时用 & 接）。 */
export function withQuery(url: string, params: EpayParams): string {
  const qs = new URLSearchParams(params).toString();
  if (!qs) return url;
  const [base, hash] = url.split("#", 2);
  return `${base}${base.includes("?") ? (base.endsWith("?") || base.endsWith("&") ? "" : "&") : "?"}${qs}${hash !== undefined ? `#${hash}` : ""}`;
}

/** 商户回 success（大小写不敏感，允许前后空白）才算送达。new-api 失败时会回 200 + "fail"，所以不能只看状态码。 */
export function isEpayAck(status: number, body: string): boolean {
  return status >= 200 && status < 300 && body.trim().toLowerCase() === "success";
}
