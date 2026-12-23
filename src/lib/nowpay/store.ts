import "server-only";
import { randomBytes } from "node:crypto";
import { requireSql } from "@/lib/db";
import { platformAlipay } from "@/lib/alipay/client";
import { makeNowpay, type ChargeInfo, type ChargingOption, type Consumption, type Exec, type Nowpay } from "./api";
import type { BillingMode, CapabilityStatus, QuotaUnit } from "./rules";

/**
 * 即刻收平台模式的服务器端：功能开关、SDK 实例、商品和扣减记录的数据库操作。
 *
 * 平台模式用 BBpay 自己的应用调用（不需要商户的 app_auth_token）；创作者在支付宝「即刻收」小程序里
 * 用自己的支付宝设置价格并完成签约，买家的钱直接进创作者账户。
 * 支付宝把 BBpay 加入即刻收合作平台白名单之前，这些接口都会报错，所以默认关闭（NOWPAY_ENABLED）。
 */

export function nowpayEnabled(): boolean {
  const v = process.env.NOWPAY_ENABLED?.toLowerCase();
  return v === "1" || v === "true";
}

let cached: Nowpay | null = null;
export function getNowpay(): Nowpay {
  if (cached) return cached;
  // 即刻收平台接口用 BBpay 正式应用（白名单是按正式应用开的）；没配正式应用时用默认应用（本地模拟网关）
  const { sdk } = platformAlipay();
  const exec: Exec = async (method, params) => (await sdk.exec(method, params)) as unknown as Record<string, unknown>;
  cached = makeNowpay(exec);
  return cached;
}

export interface NowpayProduct {
  id: string;
  merchantId: string;
  key: string;
  name: string;
  iconUrl: string | null;
  productUrl: string | null;
  billingMode: BillingMode;
  quotaUnit: QuotaUnit | null;
  status: CapabilityStatus;
  options: ChargingOption[];
  managementUrl: string | null;
  statusReason: string | null;
  checkedAt: string | null;
  createdAt: string;
}

type ProductRow = {
  id: string; merchant_id: string; product_key: string; name: string; icon_url: string | null; product_url: string | null;
  billing_mode: BillingMode; quota_unit: QuotaUnit | null; capability_status: CapabilityStatus; options: ChargingOption[];
  management_url: string | null; status_reason: string | null; checked_at: Date | null; created_at: Date;
};

const toProduct = (r: ProductRow): NowpayProduct => ({
  id: r.id, merchantId: r.merchant_id, key: r.product_key, name: r.name, iconUrl: r.icon_url, productUrl: r.product_url,
  billingMode: r.billing_mode, quotaUnit: r.quota_unit, status: r.capability_status, options: r.options ?? [],
  managementUrl: r.management_url, statusReason: r.status_reason,
  checkedAt: r.checked_at?.toISOString() ?? null, createdAt: r.created_at.toISOString(),
});

export async function listProducts(merchantId: string): Promise<NowpayProduct[]> {
  const sql = await requireSql();
  const rows = await sql<ProductRow[]>`select * from nowpay_products where merchant_id = ${merchantId} order by created_at`;
  return rows.map(toProduct);
}

export async function productByKey(merchantId: string, key: string): Promise<NowpayProduct | null> {
  const sql = await requireSql();
  const rows = await sql<ProductRow[]>`select * from nowpay_products where merchant_id = ${merchantId} and product_key = ${key}`;
  return rows[0] ? toProduct(rows[0]) : null;
}

export async function productById(merchantId: string, id: string): Promise<NowpayProduct | null> {
  const sql = await requireSql();
  const rows = await sql<ProductRow[]>`select * from nowpay_products where merchant_id = ${merchantId} and id = ${id}`;
  return rows[0] ? toProduct(rows[0]) : null;
}

/** 新建商品（只在 BBpay 记录，设置收费时才告诉支付宝）。key 重复返回 null。 */
export async function createProduct(merchantId: string, input: {
  key: string; name: string; billingMode: BillingMode; quotaUnit?: QuotaUnit; iconUrl?: string; productUrl?: string;
}): Promise<NowpayProduct | null> {
  const sql = await requireSql();
  const id = `np_${randomBytes(12).toString("base64url")}`;
  const rows = await sql<ProductRow[]>`
    insert into nowpay_products (id, merchant_id, product_key, name, billing_mode, quota_unit, icon_url, product_url)
    values (${id}, ${merchantId}, ${input.key}, ${input.name}, ${input.billingMode},
            ${input.billingMode === "QUANTITY" ? input.quotaUnit ?? "COUNT" : null}, ${input.iconUrl ?? null}, ${input.productUrl ?? null})
    on conflict (merchant_id, product_key) do nothing
    returning *`;
  return rows[0] ? toProduct(rows[0]) : null;
}

/** 只能删还没在支付宝设置过收费的商品（设置过的在支付宝那边已存在，改用停售）。 */
export async function deleteUnconfiguredProduct(merchantId: string, id: string): Promise<boolean> {
  const sql = await requireSql();
  const rows = await sql`delete from nowpay_products
    where merchant_id = ${merchantId} and id = ${id} and capability_status = 'NOT_CONFIGURED' and checked_at is null returning id`;
  return rows.length > 0;
}

/** 保存 charge.query 的结果。 */
export async function saveChargeInfo(productId: string, info: ChargeInfo): Promise<void> {
  const sql = await requireSql();
  await sql`update nowpay_products set
      capability_status = ${info.status},
      billing_mode = coalesce(${info.billingMode ?? null}, billing_mode),
      quota_unit = coalesce(${info.quotaUnit ?? null}, quota_unit),
      options = ${sql.json(info.options as unknown as Parameters<typeof sql.json>[0])},
      management_url = ${info.managementUrl ?? null},
      status_reason = ${info.reason ?? null},
      checked_at = now()
    where id = ${productId}`;
}

export async function saveStatus(productId: string, status: CapabilityStatus): Promise<void> {
  const sql = await requireSql();
  await sql`update nowpay_products set capability_status = ${status}, checked_at = now() where id = ${productId}`;
}

/** 从支付宝拉最新状态并保存。 */
export async function refreshProduct(p: NowpayProduct): Promise<ChargeInfo> {
  const info = await getNowpay().chargeQuery(p.id, p.merchantId);
  await saveChargeInfo(p.id, info);
  return info;
}

// ---------- 扣次数 / 积分 ----------

export interface ConsumptionRecord extends Partial<Consumption> {
  outRequestNo: string;
  requestId: string;
  productId: string;
  buyerId: string;
  amount: number;
  reason: string;
  status: Consumption["status"];
  createdAt: string;
}

type ConsumptionRow = {
  out_request_no: string; request_id: string; product_id: string; buyer_id: string; amount: number; reason: string;
  status: Consumption["status"]; consumed: number | null; remaining: number | null; consume_order_id: string | null;
  reason_code: string | null; created_at: Date;
};

const toConsumption = (r: ConsumptionRow): ConsumptionRecord => ({
  outRequestNo: r.out_request_no, requestId: r.request_id, productId: r.product_id, buyerId: r.buyer_id,
  amount: r.amount, reason: r.reason, status: r.status,
  consumed: r.consumed ?? undefined, remaining: r.remaining ?? undefined,
  consumeOrderId: r.consume_order_id ?? undefined, reasonCode: r.reason_code ?? undefined,
  createdAt: r.created_at.toISOString(),
});

export async function getConsumption(merchantId: string, requestId: string): Promise<ConsumptionRecord | null> {
  const sql = await requireSql();
  const rows = await sql<ConsumptionRow[]>`select * from nowpay_consumptions where merchant_id = ${merchantId} and request_id = ${requestId}`;
  return rows[0] ? toConsumption(rows[0]) : null;
}

/** 先落一条 PROCESSING 记录再调支付宝。已存在（并发或重试）返回 null，调用方改走已有记录。 */
export async function insertConsumption(merchantId: string, c: {
  outRequestNo: string; requestId: string; productId: string; buyerId: string; amount: number; reason: string;
}): Promise<ConsumptionRecord | null> {
  const sql = await requireSql();
  const rows = await sql<ConsumptionRow[]>`
    insert into nowpay_consumptions (out_request_no, merchant_id, product_id, request_id, buyer_id, amount, reason)
    values (${c.outRequestNo}, ${merchantId}, ${c.productId}, ${c.requestId}, ${c.buyerId}, ${c.amount}, ${c.reason})
    on conflict do nothing
    returning *`;
  return rows[0] ? toConsumption(rows[0]) : null;
}

export async function saveConsumption(outRequestNo: string, c: Consumption): Promise<void> {
  const sql = await requireSql();
  await sql`update nowpay_consumptions set status = ${c.status}, consumed = ${c.consumed}, remaining = ${c.remaining ?? null},
      consume_order_id = ${c.consumeOrderId ?? null}, reason_code = ${c.reasonCode ?? null}, updated_at = now()
    where out_request_no = ${outRequestNo}`;
}

/** 支付宝明确拒绝（没有受理）时删掉记录，商户修好问题后可以用同一个 request_id 重试。 */
export async function dropConsumption(outRequestNo: string): Promise<void> {
  const sql = await requireSql();
  await sql`delete from nowpay_consumptions where out_request_no = ${outRequestNo} and status = 'PROCESSING'`;
}
