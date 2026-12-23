"use server";

import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { AlipayNotConfiguredError } from "@/lib/alipay/config";
import { deleteBinding, getSignStatus, refreshSignStatus, startAuthorization } from "@/lib/merchants/alipay-auth";
import { requireMerchant } from "@/lib/merchants/session";
import { siteUrl } from "@/lib/site";

export interface StartAuthState {
  url?: string;
  /** 二维码图片（data:image/png） */
  qr?: string;
  expiresAt?: string;
  error?: string;
}

export async function startAuthAction(_prev: StartAuthState): Promise<StartAuthState> {
  const m = await requireMerchant();
  try {
    const { url, expiresAt } = await startAuthorization(m.id, await siteUrl());
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 440, errorCorrectionLevel: "M" });
    return { url, qr, expiresAt };
  } catch (err) {
    if (err instanceof AlipayNotConfiguredError) return { error: "支付宝服务暂时不可用，请稍后再试" };
    console.error("[alipay-auth]", err);
    return { error: "生成授权二维码失败，请稍后再试" };
  }
}

export async function unbindAction(): Promise<void> {
  const m = await requireMerchant();
  await deleteBinding(m.id);
  revalidatePath("/dashboard/alipay");
  revalidatePath("/dashboard");
}

/** 两次手动查询至少隔这么久，免得连点把支付宝接口打爆。 */
const REFRESH_GAP_MS = 20_000;

/**
 * 「重新向支付宝查询」：商户在支付宝那边刚开通完，不用等页面自己的 10 分钟缓存。
 * 只读查询（alipay.open.agent.signstatus.query），不改支付宝那边任何东西。
 */
export async function refreshSignStatusAction(): Promise<void> {
  const m = await requireMerchant();
  const last = await getSignStatus(m.id).catch(() => null);
  if (!last?.checkedAt || Date.now() - Date.parse(last.checkedAt) > REFRESH_GAP_MS) {
    await refreshSignStatus(m.id).catch((err) => console.error("[sign-status]", err));
  }
  revalidatePath("/dashboard/alipay");
  revalidatePath("/dashboard");
}
