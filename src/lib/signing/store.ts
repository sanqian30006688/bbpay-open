import "server-only";
import { AlipayFormData } from "alipay-sdk";
import { requireSql } from "@/lib/db";
import { platformAlipay, AlipayApiError, type AlipayClient } from "@/lib/alipay/client";
import { compact } from "@/lib/alipay/rules";
import { randomToken } from "@/lib/merchants/crypto";
import { sendEmail } from "@/lib/email/send";
import { signProgressEmail } from "@/lib/email/templates";
import { siteUrl } from "@/lib/site";
import { ORDER_CODE_PRODUCT, isFinalStatus, signErrorHint, type SignInput } from "./rules";

/**
 * BBpay 代商户开通「订单码支付」：用 BBpay 第三方应用调支付宝代开通接口（不需要商户的 app_auth_token），
 * 商户只要填资料、传照片，审核通过后在支付宝 App 里点一下确认。照片直接转给支付宝，不落库。
 * 流程和接口见 rules.ts 顶部注释。
 */

export interface Photo {
  name: string;
  type: string;
  content: Buffer;
}

export interface SignPhotos {
  signBoard: Photo;
  scene: Photo;
  license?: Photo;
}

export interface SignApplication {
  id: string;
  productCode: string;
  account: string;
  shopName: string;
  mccCode: string;
  regionCodes: string;
  address: string;
  hasLicense: boolean;
  batchNo: string;
  orderNo: string | null;
  status: string;
  productStatus: string | null;
  confirmUrl: string | null;
  rejectReason: string | null;
  createdAt: string;
  updatedAt: string;
  checkedAt: string | null;
}

/** 代开通失败：message 给商户看；selfSign = 建议改去商家平台自助签约。 */
export class SignSubmitError extends Error {
  constructor(message: string, public readonly selfSign = false, public readonly ops = false) {
    super(message);
  }
}

type Row = {
  id: string; product_code: string; account: string; shop_name: string; mcc_code: string; region_codes: string; address: string;
  has_license: boolean; batch_no: string; order_no: string | null; status: string; product_status: string | null;
  confirm_url: string | null; reject_reason: string | null; notified_status: string | null; merchant_id: string;
  created_at: Date; updated_at: Date; checked_at: Date | null;
};

function toApp(r: Row): SignApplication {
  return {
    id: r.id, productCode: r.product_code, account: r.account, shopName: r.shop_name, mccCode: r.mcc_code,
    regionCodes: r.region_codes, address: r.address, hasLicense: r.has_license, batchNo: r.batch_no, orderNo: r.order_no,
    status: r.status, productStatus: r.product_status, confirmUrl: r.confirm_url, rejectReason: r.reject_reason,
    createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString(), checkedAt: r.checked_at?.toISOString() ?? null,
  };
}

type Res = { code?: string; msg?: string; subCode?: string; subMsg?: string } & Record<string, unknown>;

function fail(method: string, res: Res): never {
  const hint = signErrorHint(res.code ?? "", res.subCode, res.subMsg);
  console.error(`[signing] ${method}`, res.code, res.subCode, res.subMsg);
  throw new SignSubmitError(hint.message, hint.selfSign, hint.ops);
}

/** 商户最近一次申请（没有返回 null）。 */
export async function latestApplication(merchantId: string): Promise<SignApplication | null> {
  const sql = await requireSql();
  const rows = await sql<Row[]>`
    select * from alipay_sign_applications where merchant_id = ${merchantId} order by created_at desc limit 1`;
  return rows[0] ? toApp(rows[0]) : null;
}

/**
 * 提交申请：开启事务 → 传资料和照片 → 提交事务。中途失败会取消事务，不留半截申请。
 * 同一商户有审核中 / 待确认的申请时不允许重复提交。
 */
export async function submitApplication(merchantId: string, input: SignInput, photos: SignPhotos): Promise<SignApplication> {
  const sql = await requireSql();
  const pending = await sql<{ id: string }[]>`
    select id from alipay_sign_applications
    where merchant_id = ${merchantId} and status in ('MERCHANT_AUDITING', 'MERCHANT_CONFIRM') limit 1`;
  if (pending.length) throw new SignSubmitError("你已经有一份申请在处理中，请等支付宝审核结果。");

  const client = platformAlipay();
  const { sdk } = client;
  const account = input.account.trim();

  const created = await sdk.exec("alipay.open.agent.create", {
    bizContent: {
      account,
      contact_info: compact({
        contact_name: input.contactName.trim(),
        contact_mobile: input.contactMobile.trim(),
        contact_email: input.contactEmail?.trim() || undefined,
      }),
    },
  }) as Res;
  if (created.code !== "10000" || typeof created.batchNo !== "string") fail("alipay.open.agent.create", created);
  const batchNo = created.batchNo as string;

  try {
    const form = new AlipayFormData();
    const fields = compact({
      batch_no: batchNo,
      mcc_code: input.mccCode,
      product_code: ORDER_CODE_PRODUCT,
      shop_name: input.shopName.trim(),
      shop_province_code: input.provinceCode,
      shop_city_code: input.cityCode,
      shop_district_code: input.districtCode,
      shop_detail_address: input.address.trim(),
      business_license_no: input.licenseNo?.trim() || undefined,
      long_term: input.licenseNo?.trim() ? "true" : undefined,
    });
    for (const [k, v] of Object.entries(fields)) form.addField(k, v);
    form.addFile("shop_sign_board_pic", photos.signBoard.name, photos.signBoard.content);
    form.addFile("shop_scene_pic", photos.scene.name, photos.scene.content);
    if (photos.license) form.addFile("business_license_pic", photos.license.name, photos.license.content);
    const signed = await sdk.exec("alipay.open.agent.common.sign", {}, { formData: form }) as Res;
    if (signed.code !== "10000") fail("alipay.open.agent.common.sign", signed);

    const confirmed = await sdk.exec("alipay.open.agent.commonsign.confirm", { bizContent: { batch_no: batchNo } }) as Res;
    if (confirmed.code !== "10000") fail("alipay.open.agent.commonsign.confirm", confirmed);

    const id = `sa_${randomToken(12)}`;
    const rows = await sql<Row[]>`
      insert into alipay_sign_applications
        (id, merchant_id, product_code, account, shop_name, mcc_code, region_codes, address, has_license, batch_no, order_no, status)
      values (${id}, ${merchantId}, ${ORDER_CODE_PRODUCT}, ${account}, ${input.shopName.trim()}, ${input.mccCode},
        ${[input.provinceCode, input.cityCode, input.districtCode].join(",")}, ${input.address.trim()}, ${Boolean(photos.license)},
        ${batchNo}, ${typeof confirmed.orderNo === "string" ? confirmed.orderNo : null}, 'MERCHANT_AUDITING')
      returning *`;
    return toApp(rows[0]);
  } catch (err) {
    await cancelBatch(client, batchNo);
    if (err instanceof SignSubmitError) throw err;
    console.error("[signing] submit", err);
    throw new SignSubmitError("提交到支付宝时出错了，请稍后再试。");
  }
}

/** 取消还没提交的事务（失败时清理；已是终态的会报错，忽略）。 */
async function cancelBatch({ sdk }: AlipayClient, batchNo: string): Promise<void> {
  try {
    await sdk.exec("alipay.open.agent.cancel", { bizContent: { batch_no: batchNo } });
  } catch {
    // 事务 1 小时后也会自动超时
  }
}

type QueryResult = {
  orderStatus?: string; confirmUrl?: string; rejectReason?: string;
  productAgentStatusInfos?: { productCode?: string; status?: string; rejectReason?: string }[];
};

/** 向支付宝查一次申请单状态并保存；状态变了就给商户发邮件。 */
export async function refreshApplication(app: SignApplication, merchant?: { email: string; name: string }): Promise<SignApplication> {
  if (isFinalStatus(app.status)) return app;
  const sql = await requireSql();
  const { sdk } = platformAlipay();
  const res = await sdk.exec("alipay.open.agent.order.query", { bizContent: { batch_no: app.batchNo } }) as Res & QueryResult;
  if (res.code !== "10000" || !res.orderStatus) {
    console.error("[signing] order.query", app.batchNo, res.code, res.subCode, res.subMsg);
    await sql`update alipay_sign_applications set checked_at = now() where id = ${app.id}`;
    if (res.code && res.code !== "10000" && res.code !== "20000") {
      throw new AlipayApiError("alipay.open.agent.order.query", res.code, res.subCode, res.subMsg);
    }
    return app;
  }
  const product = res.productAgentStatusInfos?.find((p) => p.productCode === app.productCode) ?? res.productAgentStatusInfos?.[0];
  const rows = await sql<Row[]>`
    update alipay_sign_applications set
      status = ${res.orderStatus},
      product_status = ${product?.status ?? null},
      confirm_url = ${res.confirmUrl ?? (res.orderStatus === "MERCHANT_CONFIRM" ? app.confirmUrl : null)},
      reject_reason = ${res.rejectReason ?? product?.rejectReason ?? null},
      updated_at = case when status is distinct from ${res.orderStatus} then now() else updated_at end,
      checked_at = now()
    where id = ${app.id}
    returning *`;
  const row = rows[0];
  await notify(row, merchant);
  return toApp(row);
}

/** 只在状态第一次变成「待确认 / 已开通 / 未通过」时各发一封邮件。 */
async function notify(row: Row, merchant?: { email: string; name: string }): Promise<void> {
  const kind = row.status === "MERCHANT_CONFIRM" && row.confirm_url ? "confirm"
    : row.status === "MERCHANT_CONFIRM_SUCCESS" ? "success"
    : row.status === "MERCHANT_APPLY_ORDER_CANCELED" ? "rejected"
    : null;
  if (!kind || row.notified_status === row.status) return;
  const sql = await requireSql();
  // 先占位再发，并发刷新时只有一个能发
  const claimed = await sql`
    update alipay_sign_applications set notified_status = ${row.status}
    where id = ${row.id} and notified_status is distinct from ${row.status} returning id`;
  if (!claimed.length) return;
  const m = merchant ?? (await sql<{ email: string; name: string }[]>`select email, name from merchants where id = ${row.merchant_id}`)[0];
  if (!m) return;
  const base = await siteUrl();
  const url = kind === "confirm" ? row.confirm_url! : kind === "success" ? `${base}/dashboard/alipay` : `${base}/dashboard/alipay/open`;
  await sendEmail(m.email, signProgressEmail({ name: m.name, kind, shopName: row.shop_name, url, reason: row.reject_reason }));
}

/** 打开页面时顺手刷新：没到终态、且超过 1 分钟没查过才查（避免频繁调支付宝）。 */
export async function latestApplicationFresh(merchant: { id: string; email: string; name: string }): Promise<SignApplication | null> {
  const app = await latestApplication(merchant.id);
  if (!app || isFinalStatus(app.status)) return app;
  if (app.checkedAt && Date.now() - new Date(app.checkedAt).getTime() < 60_000) return app;
  try {
    return await refreshApplication(app, merchant);
  } catch (err) {
    console.error("[signing] refresh", err);
    return app;
  }
}

/** 定时任务：刷新 30 天内还没到终态的申请。 */
export async function refreshPendingApplications(limit = 50): Promise<number> {
  const sql = await requireSql();
  const rows = await sql<Row[]>`
    select * from alipay_sign_applications
    where status not in ('MERCHANT_CONFIRM_SUCCESS', 'MERCHANT_CONFIRM_TIME_OUT', 'MERCHANT_APPLY_ORDER_CANCELED')
      and created_at > now() - interval '30 days'
    order by checked_at asc nulls first limit ${limit}`;
  let n = 0;
  for (const r of rows) {
    try {
      await refreshApplication(toApp(r));
      n++;
    } catch (err) {
      console.error("[signing] cron refresh", r.id, err);
    }
  }
  return n;
}
