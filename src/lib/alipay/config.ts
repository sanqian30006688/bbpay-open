import "server-only";
import { isValidAppId } from "./rules.ts";

export type AlipayEnv = "sandbox" | "production";

const GATEWAYS: Record<AlipayEnv, string> = {
  sandbox: "https://openapi-sandbox.dl.alipaydev.com/gateway.do",
  production: "https://openapi.alipay.com/gateway.do",
};

export interface AlipayConfig {
  env: AlipayEnv;
  appId: string;
  privateKey: string;
  keyType: "PKCS1" | "PKCS8";
  alipayPublicKey: string;
  gateway: string;
  notifyUrl: string;
  royaltyUserId?: string;
}

/** 从环境变量读取支付宝配置。缺少必填项时返回 null，由调用方决定如何提示。 */
export function readAlipayConfig(): AlipayConfig | null {
  const env = (process.env.ALIPAY_ENV ?? "sandbox") as AlipayEnv;
  const appId = appIdFrom("ALIPAY_APP_ID");
  const privateKey = process.env.ALIPAY_PRIVATE_KEY;
  const alipayPublicKey = process.env.ALIPAY_PUBLIC_KEY;
  const notifyUrl = process.env.ALIPAY_NOTIFY_URL;
  if (!appId || !privateKey || !alipayPublicKey || !notifyUrl) return null;
  return {
    env,
    appId,
    privateKey,
    keyType: detectKeyType(privateKey, process.env.ALIPAY_KEY_TYPE),
    alipayPublicKey,
    // 本地开发可以指向模拟网关（即刻收没有沙箱）；正式构建里忽略
    gateway: (process.env.NODE_ENV !== "production" && process.env.ALIPAY_GATEWAY_URL) || (GATEWAYS[env] ?? GATEWAYS.sandbox),
    notifyUrl,
    royaltyUserId: process.env.BBPAY_ROYALTY_USER_ID || undefined,
  };
}

/** 收款模式：test = 沙箱（bbp_test_ Key），live = 正式（bbp_live_ Key）。 */
export type PayMode = "test" | "live";

/**
 * 正式收款用的 BBpay 第三方应用。
 * - 配了 ALIPAY_LIVE_APP_ID / ALIPAY_LIVE_PRIVATE_KEY / ALIPAY_LIVE_PUBLIC_KEY：用它（正式网关），ALIPAY_* 继续当沙箱，两套并存；
 * - 没配但 ALIPAY_ENV=production：ALIPAY_* 就是正式应用；
 * - 都没有：返回 null（还没开通正式收款）。
 */
export function readLiveAlipayConfig(): AlipayConfig | null {
  const main = readAlipayConfig();
  const appId = appIdFrom("ALIPAY_LIVE_APP_ID");
  const privateKey = process.env.ALIPAY_LIVE_PRIVATE_KEY;
  const alipayPublicKey = process.env.ALIPAY_LIVE_PUBLIC_KEY;
  const notifyUrl = process.env.ALIPAY_NOTIFY_URL;
  if (appId && privateKey && alipayPublicKey && notifyUrl) {
    return {
      env: "production",
      appId,
      privateKey,
      keyType: detectKeyType(privateKey, process.env.ALIPAY_LIVE_KEY_TYPE),
      alipayPublicKey,
      gateway: (process.env.NODE_ENV !== "production" && process.env.ALIPAY_LIVE_GATEWAY_URL) || GATEWAYS.production,
      notifyUrl,
      royaltyUserId: process.env.BBPAY_LIVE_ROYALTY_USER_ID || undefined,
    };
  }
  return main?.env === "production" ? main : null;
}

/** 沙箱应用：ALIPAY_ENV 不是 production 时的 ALIPAY_*。 */
export function readTestAlipayConfig(): AlipayConfig | null {
  const main = readAlipayConfig();
  return main && main.env !== "production" ? main : null;
}

/**
 * 月费收款用的「平台自收」应用（可选）。
 * 正式环境 ALIPAY_* 是 BBpay 第三方应用，只能带商户的 app_auth_token 代商户收款；
 * BBpay 自己收月费要用公司自己的网页应用（已签电脑网站支付 / 手机网站支付），钱才进公司账户。
 * 这是正式应用，总是走正式网关：ALIPAY_* 是沙箱（测试、正式并存）时也不能跟着去沙箱，
 * 否则月费会用沙箱付款开通账号。没配时月费沿用 ALIPAY_*（纯沙箱部署就是这样）。
 */
export function readBillingAlipayConfig(): AlipayConfig | null {
  const main = readAlipayConfig();
  const appId = appIdFrom("BILLING_ALIPAY_APP_ID");
  const privateKey = process.env.BILLING_ALIPAY_PRIVATE_KEY;
  const alipayPublicKey = process.env.BILLING_ALIPAY_PUBLIC_KEY;
  if (!main || !appId || !privateKey || !alipayPublicKey) return null;
  return {
    env: "production",
    appId,
    privateKey,
    keyType: detectKeyType(privateKey, process.env.BILLING_ALIPAY_KEY_TYPE),
    alipayPublicKey,
    // 本地开发可以指向模拟网关；正式构建里忽略
    gateway: (process.env.NODE_ENV !== "production" && process.env.BILLING_ALIPAY_GATEWAY_URL) || GATEWAYS.production,
    notifyUrl: main.notifyUrl,
    royaltyUserId: undefined,
  };
}

/**
 * 月费小程序（可选）：公司自己的支付宝小程序，签了 JSAPI 支付。
 * 配了它，开通 / 续费就先到 BBpay 的付款页，用支付宝扫码（手机上直接跳转）进小程序付款；
 * 电脑网站支付留作备用。小程序的授权码只能用小程序自己的 APPID 换 openid，所以要单独一套密钥。
 * 只走正式网关（本地开发可以用 BILLING_MINI_GATEWAY_URL 指向模拟网关）。
 */
export function readBillingMiniConfig(): AlipayConfig | null {
  const main = readAlipayConfig();
  const appId = appIdFrom("BILLING_MINI_APP_ID");
  const privateKey = process.env.BILLING_MINI_PRIVATE_KEY;
  const alipayPublicKey = process.env.BILLING_MINI_PUBLIC_KEY;
  if (!main || !appId || !privateKey || !alipayPublicKey) return null;
  return {
    env: "production",
    appId,
    privateKey,
    keyType: detectKeyType(privateKey, process.env.BILLING_MINI_KEY_TYPE),
    alipayPublicKey,
    gateway: (process.env.NODE_ENV !== "production" && process.env.BILLING_MINI_GATEWAY_URL) || GATEWAYS.production,
    notifyUrl: main.notifyUrl,
    royaltyUserId: undefined,
  };
}

// PKCS8 的 DER 里带 rsaEncryption 算法标识（OID 1.2.840.113549.1.1.1），PKCS1 没有
const RSA_ENCRYPTION_OID = "2a864886f70d010101";

/**
 * 私钥格式：带 PEM 头的按头判断；只有一行 base64 的，有 ALIPAY_KEY_TYPE 就听它的，
 * 否则解码后自动识别（支付宝密钥工具「非 Java 语言」生成 PKCS1，「Java」生成 PKCS8）。
 */
export function detectKeyType(key: string, override?: string): "PKCS1" | "PKCS8" {
  if (key.includes("BEGIN RSA PRIVATE KEY")) return "PKCS1";
  if (key.includes("BEGIN PRIVATE KEY")) return "PKCS8";
  if (override === "PKCS8" || override === "PKCS1") return override;
  const der = Buffer.from(key.replace(/\s/g, ""), "base64").toString("hex");
  return der.includes(RSA_ENCRYPTION_OID) ? "PKCS8" : "PKCS1";
}

/**
 * 读 APPID 环境变量：去掉首尾空白；不是 16 位数字就当没配并记错误日志。
 * 2026-11-03 正式应用的 APPID 被粘成了「公钥中间夹着 APPID」，支付宝只回 invalid-app-id，很难查；
 * 当成没配置后，下单直接提示「正式收款还没有开通」，/api/health 也会列出来。
 */
function appIdFrom(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  if (!raw) return undefined;
  if (!isValidAppId(raw)) {
    console.error(`[alipay] 环境变量 ${name} 格式不对：应为 16 位数字，现在是 ${raw.length} 个字符，按未配置处理`);
    return undefined;
  }
  return raw;
}

/** 填了但格式不对的 APPID 环境变量名（给 /api/health 看，不返回值）。 */
export function invalidAppIdEnvs(): string[] {
  return ["ALIPAY_APP_ID", "ALIPAY_LIVE_APP_ID", "BILLING_ALIPAY_APP_ID", "BILLING_MINI_APP_ID"].filter((name) => {
    const raw = process.env[name]?.trim();
    return !!raw && !isValidAppId(raw);
  });
}

export class AlipayNotConfiguredError extends Error {
  constructor() {
    super("支付宝尚未配置：请按 .env.example 填写 ALIPAY_APP_ID / ALIPAY_PRIVATE_KEY / ALIPAY_PUBLIC_KEY / ALIPAY_NOTIFY_URL");
  }
}
