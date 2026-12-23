import "server-only";
import { AlipaySdk } from "alipay-sdk";
import {
  readAlipayConfig, readBillingAlipayConfig, readBillingMiniConfig, readLiveAlipayConfig, readTestAlipayConfig,
  AlipayNotConfiguredError, type AlipayConfig, type PayMode,
} from "./config";

let cached: { sdk: AlipaySdk; config: AlipayConfig } | null = null;

/**
 * BBpay 服务商应用的 SDK 实例。
 * 代调用模式下，所有商家共用这一个应用，靠每个商家授权得到的 app_auth_token 区分。
 */
export type AlipayClient = { sdk: AlipaySdk; config: AlipayConfig };

export function getAlipay(): AlipayClient {
  if (cached) return cached;
  const config = readAlipayConfig();
  if (!config) throw new AlipayNotConfiguredError();
  cached = { sdk: makeSdk(config), config };
  return cached;
}

const modeCached: Partial<Record<PayMode, AlipayClient | null>> = {};

/** 某个收款模式的客户端；没配置返回 null。 */
export function alipayFor(mode: PayMode): AlipayClient | null {
  if (!(mode in modeCached)) {
    const config = mode === "live" ? readLiveAlipayConfig() : readTestAlipayConfig();
    const main = readAlipayConfig();
    // 和默认应用是同一套配置时复用同一个实例
    modeCached[mode] = !config ? null
      : main && main.appId === config.appId && main.env === config.env ? getAlipay()
      : { sdk: makeSdk(config), config };
  }
  return modeCached[mode] ?? null;
}

export class PayModeUnavailableError extends Error {
  constructor(public readonly mode: PayMode) {
    super(mode === "live" ? "正式收款还没有开通，请先用 bbp_test_ Key 在沙箱里测试" : "沙箱测试环境没有开启");
  }
}

export function requireAlipayFor(mode: PayMode): AlipayClient {
  const c = alipayFor(mode);
  if (!c) throw new PayModeUnavailableError(mode);
  return c;
}

/**
 * 商户授权（第三方应用授权）、应用网关消息、即刻收用的应用：有正式应用就用正式的，否则用默认应用。
 * 沙箱里没法真正做商户授权，所以授权只走正式应用。
 */
export function platformAlipay(): AlipayClient {
  return alipayFor("live") ?? getAlipay();
}

/** 所有配置了的应用（通知验签按 app_id 挑一个）。 */
export function allAlipayClients(): AlipayClient[] {
  const list = [alipayFor("test"), alipayFor("live"), separateBillingAlipay(), getBillingMiniAlipay(), readAlipayConfig() ? getAlipay() : null];
  const seen = new Set<string>();
  return list.filter((c): c is AlipayClient => {
    if (!c || seen.has(`${c.config.env}:${c.config.appId}`)) return false;
    seen.add(`${c.config.env}:${c.config.appId}`);
    return true;
  });
}

let billingCached: AlipayClient | null | undefined;

/** 月费收款用的客户端：配了 BILLING_ALIPAY_* 就用公司自己的网页应用，否则和 getAlipay() 相同。 */
export function getBillingAlipay(): AlipayClient {
  if (billingCached === undefined) {
    const config = readBillingAlipayConfig();
    billingCached = config ? { sdk: makeSdk(config), config } : null;
  }
  return billingCached ?? getAlipay();
}

/** 配了单独的月费应用时返回它（通知验签要用），否则 null。 */
export function separateBillingAlipay(): AlipayClient | null {
  getBillingAlipay();
  return billingCached ?? null;
}

let miniCached: AlipayClient | null | undefined;

/** 月费小程序的客户端（BILLING_MINI_*）；没配返回 null，月费就只走网页收银台。 */
export function getBillingMiniAlipay(): AlipayClient | null {
  if (miniCached === undefined) {
    const config = readBillingMiniConfig();
    miniCached = config ? { sdk: makeSdk(config), config } : null;
  }
  return miniCached;
}

function makeSdk(config: AlipayConfig): AlipaySdk {
  return new AlipaySdk({
    appId: config.appId,
    privateKey: config.privateKey,
    keyType: config.keyType,
    alipayPublicKey: config.alipayPublicKey,
    gateway: config.gateway,
    signType: "RSA2",
  });
}

/** 支付宝接口统一错误。 */
export class AlipayApiError extends Error {
  constructor(
    public readonly method: string,
    public readonly code: string,
    public readonly subCode?: string,
    public readonly subMsg?: string,
  ) {
    super(`${method} 失败：${code} ${subCode ?? ""} ${subMsg ?? ""}`.trim());
  }
}
