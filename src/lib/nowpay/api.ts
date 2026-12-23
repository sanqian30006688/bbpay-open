/**
 * 即刻收平台接口的薄封装。exec 由调用方注入（线上是 alipay-sdk 的 sdk.exec，测试里是假的），
 * 所以这个文件不依赖 server-only，可以直接单测。
 * 所有接口：code=10000 才算调用成功；业务结果还要看各自的状态字段（decision / consume_status）。
 */
import type { BillingMode, CapabilityStatus, QuotaUnit } from "./rules.ts";

export type Exec = (method: string, params: { bizContent: Record<string, unknown> }) => Promise<Record<string, unknown>>;

export class NowpayError extends Error {
  readonly method: string;
  readonly code: string;
  readonly subCode?: string;
  readonly subMsg?: string;
  constructor(method: string, code: string, subCode?: string, subMsg?: string) {
    super(`${method} 失败：${code} ${subCode ?? ""} ${subMsg ?? ""}`.trim());
    this.method = method;
    this.code = code;
    this.subCode = subCode;
    this.subMsg = subMsg;
  }
  /** 结果未知（超时、系统繁忙），应该用原参数重试或查询，不能当失败处理。 */
  get unknown(): boolean {
    return this.subCode === "SYSTEM_ERROR" || this.code === "20000";
  }
}

export interface ChargingOption {
  skuId: string;
  planId: string;
  displayName: string;
  billingMode: BillingMode;
  price: string;
  currency: string;
  entitlementRule: string;
  durationPeriod?: string;
  quotaUnit?: QuotaUnit;
  quotaAmount?: number;
}

export interface ChargeInfo {
  status: CapabilityStatus;
  billingMode?: BillingMode;
  quotaUnit?: QuotaUnit;
  options: ChargingOption[];
  managementUrl?: string;
  reason?: string;
}

export interface Consumption {
  status: "SUCCEEDED" | "FAILED" | "PROCESSING";
  consumed: number;
  remaining?: number;
  consumeOrderId?: string;
  reasonCode?: string;
  quotaUnit?: QuotaUnit;
  /** false = 支付宝没有受理（余额不足直接拒绝），这个请求号没被占用，用户充值后可以用同一个号重试 */
  recorded?: false;
}

const s = (v: unknown) => (typeof v === "string" && v !== "" ? v : undefined);
const n = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && !Number.isNaN(Number(v)) ? Number(v) : undefined);

function option(o: Record<string, unknown>): ChargingOption {
  return {
    skuId: String(o.skuId ?? ""), planId: String(o.planId ?? ""), displayName: String(o.displayName ?? ""),
    billingMode: o.billingMode as BillingMode, price: String(o.price ?? ""), currency: String(o.currency ?? "CNY"),
    entitlementRule: String(o.entitlementRule ?? ""), durationPeriod: s(o.durationPeriod),
    quotaUnit: s(o.quotaUnit) as QuotaUnit | undefined, quotaAmount: n(o.quotaAmount),
  };
}

/** alipay-sdk v4 把响应字段转成 camelCase。 */
export function makeNowpay(exec: Exec) {
  async function call(method: string, biz: Record<string, unknown>) {
    const res = await exec(method, { bizContent: biz });
    if (res.code !== "10000") throw new NowpayError(method, String(res.code ?? ""), s(res.subCode), s(res.subMsg));
    return res;
  }

  return {
    async chargeQuery(productId: string, ownerId: string): Promise<ChargeInfo> {
      const r = await call("alipay.aipay.nowpay.charge.query", { out_product_id: productId, external_owner_id: ownerId });
      return {
        status: r.capabilityStatus as CapabilityStatus,
        billingMode: s(r.billingMode) as BillingMode | undefined,
        quotaUnit: s(r.quotaUnit) as QuotaUnit | undefined,
        options: Array.isArray(r.chargingOptions) ? (r.chargingOptions as Record<string, unknown>[]).map(option) : [],
        managementUrl: s(r.managementUrl),
        reason: s(r.reasonMessage),
      };
    },

    /** 返回创作者去支付宝设置价格的入口；已经配置过时返回 null（改用 chargeQuery 的 managementUrl）。 */
    async chargeInitialize(input: {
      productId: string; ownerId: string; name: string; iconUrl?: string; productUrl?: string; callbackUrl?: string;
      pricing: { billing_mode: BillingMode; quota_unit?: QuotaUnit }[];
    }): Promise<{ configurationUrl?: string; qrCode?: string; managementUrl?: string } | null> {
      try {
        const r = await call("alipay.aipay.nowpay.charge.initialize", {
          out_product_id: input.productId, external_owner_id: input.ownerId, product_name: input.name.slice(0, 32),
          ...(input.iconUrl ? { product_icon_url: input.iconUrl } : {}),
          ...(input.productUrl ? { product_url: input.productUrl } : {}),
          ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
          pricing_mode_list: input.pricing,
        });
        return { configurationUrl: s(r.configurationUrl), qrCode: s(r.configurationQrCode), managementUrl: s(r.managementUrl) };
      } catch (err) {
        if (err instanceof NowpayError && err.subCode === "NOW_PAY_ALREADY_CONFIGURED") return null;
        throw err;
      }
    },

    async chargeModify(productId: string, ownerId: string, action: "ENABLE" | "DISABLE"): Promise<{ status: CapabilityStatus; changed: boolean }> {
      const r = await call("alipay.aipay.nowpay.charge.modify", { out_product_id: productId, external_owner_id: ownerId, action });
      return { status: r.capabilityStatus as CapabilityStatus, changed: r.changed === true || r.changed === "true" };
    },

    /** 买断 / 时长包：用户能不能用。 */
    async purchaseConsult(productId: string, ownerId: string, buyerId: string, callbackUrl?: string) {
      const r = await call("alipay.aipay.nowpay.purchase.consult", {
        out_product_id: productId, external_owner_id: ownerId, external_buyer_id: buyerId,
        ...(callbackUrl ? { callback_url: callbackUrl } : {}),
      });
      return {
        decision: String(r.decision) as "ALLOW" | "PURCHASE_REQUIRED" | "DENY",
        reasonCode: s(r.reasonCode),
        validFrom: s(r.validFrom), validUntil: s(r.validUntil),
        purchaseUrl: s(r.purchaseUrl), purchaseQrCode: s(r.purchaseQrCode),
        capabilityStatus: r.capabilityStatus as CapabilityStatus,
        options: Array.isArray(r.chargingOptions) ? (r.chargingOptions as Record<string, unknown>[]).map(option) : [],
      };
    },

    async purchaseCreate(input: { requestNo: string; productId: string; ownerId: string; buyerId: string; skuId?: string; callbackUrl?: string }) {
      const r = await call("alipay.aipay.nowpay.purchase.create", {
        out_request_no: input.requestNo, out_product_id: input.productId, external_owner_id: input.ownerId,
        external_buyer_id: input.buyerId,
        ...(input.skuId ? { sku_id: input.skuId } : {}),
        ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
      });
      return { purchaseUrl: String(r.purchaseUrl), purchaseQrCode: s(r.purchaseQrCode), expireTime: s(r.expireTime) };
    },

    /** 次数 / 积分包余额。 */
    async quotaQuery(productId: string, ownerId: string, buyerId: string) {
      const r = await call("alipay.aipay.nowpay.quota.query", { out_product_id: productId, external_owner_id: ownerId, external_buyer_id: buyerId });
      return { quotaUnit: r.quotaUnit as QuotaUnit, total: n(r.total) ?? 0, used: n(r.used) ?? 0, remaining: n(r.remaining) ?? 0, asOf: s(r.asOfTime) };
    },

    /**
     * 核销。余额不足（NOW_PAY_QUOTA_INSUFFICIENT）归为 FAILED，其它业务错误抛出；
     * 系统繁忙 / 超时抛 NowpayError(unknown=true)，调用方用同一个 requestNo 再试或查询。
     */
    async quotaVerify(input: { requestNo: string; productId: string; ownerId: string; buyerId: string; amount: number; reason: string }): Promise<Consumption> {
      try {
        const r = await call("alipay.aipay.nowpay.quota.verify", {
          out_request_no: input.requestNo, out_product_id: input.productId, external_owner_id: input.ownerId,
          external_buyer_id: input.buyerId, amount: input.amount, consume_reason: input.reason.slice(0, 256),
        });
        return consumption(r);
      } catch (err) {
        if (err instanceof NowpayError && err.subCode === "NOW_PAY_QUOTA_INSUFFICIENT") {
          return { status: "FAILED", consumed: 0, reasonCode: "QUOTA_INSUFFICIENT", recorded: false };
        }
        throw err;
      }
    },

    async quotaRefresh(input: { requestNo: string; productId: string; ownerId: string; buyerId: string }): Promise<Consumption | null> {
      try {
        const r = await call("alipay.aipay.nowpay.quota.refresh", {
          out_request_no: input.requestNo, out_product_id: input.productId, external_owner_id: input.ownerId, external_buyer_id: input.buyerId,
        });
        return consumption(r);
      } catch (err) {
        if (err instanceof NowpayError && err.subCode === "CONSUME_REQUEST_NOT_FOUND") return null;
        throw err;
      }
    },
  };
}

function consumption(r: Record<string, unknown>): Consumption {
  const status = String(r.consumeStatus) as Consumption["status"];
  return {
    status,
    consumed: status === "SUCCEEDED" ? n(r.consumed) ?? 0 : 0,
    remaining: status === "SUCCEEDED" ? n(r.remaining) : undefined,
    consumeOrderId: s(r.consumeOrderId),
    reasonCode: s(r.reasonCode),
    quotaUnit: s(r.quotaUnit) as QuotaUnit | undefined,
  };
}

export type Nowpay = ReturnType<typeof makeNowpay>;
