"use server";

import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { requireMerchant } from "@/lib/merchants/session";
import { siteUrl } from "@/lib/site";
import { NowpayError } from "@/lib/nowpay/api";
import { isBillingMode, isValidProductKey, nextStep, pricingHint, type QuotaUnit } from "@/lib/nowpay/rules";
import {
  createProduct, deleteUnconfiguredProduct, getNowpay, nowpayEnabled, productById, refreshProduct, saveStatus,
} from "@/lib/nowpay/store";

export interface CreateProductState {
  error?: string;
  ok?: string;
}

const httpsOrEmpty = (v: string): string | undefined | false => {
  if (!v) return undefined;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : false;
  } catch {
    return false;
  }
};

function explain(err: unknown): string {
  if (err instanceof NowpayError) {
    if (err.unknown) return "支付宝暂时繁忙，请稍后再试";
    return `支付宝返回：${err.subMsg || err.subCode || err.code}`;
  }
  console.error("[nowpay]", err);
  return "暂时连不上支付宝，请稍后再试";
}

export async function createProductAction(_prev: CreateProductState, form: FormData): Promise<CreateProductState> {
  const m = await requireMerchant();
  if (!nowpayEnabled()) return { error: "即刻收还没有开放" };
  const name = String(form.get("name") ?? "").trim();
  const key = String(form.get("key") ?? "").trim();
  const mode = String(form.get("billing_mode") ?? "");
  const unit = String(form.get("quota_unit") ?? "COUNT") as QuotaUnit;
  const productUrl = httpsOrEmpty(String(form.get("product_url") ?? "").trim());
  const iconUrl = httpsOrEmpty(String(form.get("icon_url") ?? "").trim());
  if (!name || name.length > 32) return { error: "商品名称必填，最多 32 个字（会显示在支付宝购买页）" };
  if (!isValidProductKey(key)) return { error: "商品 key 只能用字母、数字、_ 和 -，最长 48 位" };
  if (!isBillingMode(mode)) return { error: "请选择收费方式" };
  if (unit !== "COUNT" && unit !== "POINT") return { error: "额度单位只能是次数或积分" };
  if (productUrl === false || iconUrl === false) return { error: "链接必须以 http:// 或 https:// 开头" };
  const p = await createProduct(m.id, { key, name, billingMode: mode, quotaUnit: unit, productUrl, iconUrl });
  if (!p) return { error: `key「${key}」已经用过了，换一个` };
  revalidatePath("/dashboard/nowpay");
  return { ok: `已创建「${name}」。下一步点「设置收费」，用支付宝扫码设置价格。` };
}

export interface SetupState {
  qr?: string;
  url?: string;
  error?: string;
  /** 已经设置过：引导去管理页 */
  configured?: boolean;
}

/** 设置收费：拿支付宝托管配置页的入口，生成二维码给创作者扫。 */
export async function setupChargeAction(_prev: SetupState, form: FormData): Promise<SetupState> {
  const m = await requireMerchant();
  if (!nowpayEnabled()) return { error: "即刻收还没有开放" };
  const p = await productById(m.id, String(form.get("id") ?? ""));
  if (!p) return { error: "商品不存在" };
  try {
    const np = getNowpay();
    const info = await refreshProduct(p);
    if (nextStep(info.status) !== "initialize") {
      revalidatePath("/dashboard/nowpay");
      return { configured: true };
    }
    const r = await np.chargeInitialize({
      productId: p.id, ownerId: m.id, name: p.name, iconUrl: p.iconUrl ?? undefined, productUrl: p.productUrl ?? undefined,
      callbackUrl: `${await siteUrl()}/dashboard/nowpay`,
      pricing: pricingHint(p.billingMode, p.quotaUnit ?? undefined),
    });
    if (!r) {
      await refreshProduct(p);
      revalidatePath("/dashboard/nowpay");
      return { configured: true };
    }
    await saveStatus(p.id, "CONFIGURING");
    revalidatePath("/dashboard/nowpay");
    // 优先用支付宝给的二维码内容（https 链接）；没有就把 alipays:// 入口做成二维码，支付宝扫码同样能打开
    const content = r.qrCode ?? r.configurationUrl;
    if (!content) return { error: "支付宝没有返回设置入口，请稍后再试" };
    const qr = await QRCode.toDataURL(content, { margin: 1, width: 440, errorCorrectionLevel: "M" });
    return { qr, url: r.configurationUrl ?? r.qrCode };
  } catch (err) {
    return { error: explain(err) };
  }
}

export async function refreshProductAction(form: FormData): Promise<void> {
  const m = await requireMerchant();
  if (!nowpayEnabled()) return;
  const p = await productById(m.id, String(form.get("id") ?? ""));
  if (!p) return;
  try {
    await refreshProduct(p);
  } catch (err) {
    console.error("[nowpay] refresh", explain(err));
  }
  revalidatePath("/dashboard/nowpay");
}

export interface ToggleState {
  error?: string;
}

export async function toggleProductAction(_prev: ToggleState, form: FormData): Promise<ToggleState> {
  const m = await requireMerchant();
  if (!nowpayEnabled()) return { error: "即刻收还没有开放" };
  const p = await productById(m.id, String(form.get("id") ?? ""));
  const action = String(form.get("action") ?? "");
  if (!p || (action !== "ENABLE" && action !== "DISABLE")) return { error: "参数不对" };
  try {
    const r = await getNowpay().chargeModify(p.id, m.id, action);
    await saveStatus(p.id, r.status);
    revalidatePath("/dashboard/nowpay");
    return {};
  } catch (err) {
    return { error: explain(err) };
  }
}

export async function deleteProductAction(form: FormData): Promise<void> {
  const m = await requireMerchant();
  await deleteUnconfiguredProduct(m.id, String(form.get("id") ?? ""));
  revalidatePath("/dashboard/nowpay");
}

