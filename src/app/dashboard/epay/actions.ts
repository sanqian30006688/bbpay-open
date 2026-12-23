"use server";

import { revalidatePath } from "next/cache";
import { alipayFor } from "@/lib/alipay/client";
import type { PayMode } from "@/lib/alipay/config";
import { isEpayChannel } from "@/lib/epay/rules";
import { disableEpay, enableEpay, resetEpaySecret, setEpayChannel } from "@/lib/epay/store";
import { requireMerchant } from "@/lib/merchants/session";

const PATH = "/dashboard/epay";

function modeOf(form: FormData): PayMode {
  return form.get("mode") === "live" ? "live" : "test";
}

/** 开通：生成商户 ID（pid）和密钥。 */
export async function enableEpayAction(form: FormData): Promise<void> {
  const m = await requireMerchant();
  const mode = modeOf(form);
  if (!alipayFor(mode)) return;
  await enableEpay(m.id, mode);
  revalidatePath(PATH);
}

/** 重置密钥：旧密钥立即失效，商户 ID 不变；站点里的密钥要同步换掉。 */
export async function resetEpaySecretAction(form: FormData): Promise<void> {
  const m = await requireMerchant();
  await resetEpaySecret(m.id, modeOf(form));
  revalidatePath(PATH);
}

export async function setEpayChannelAction(form: FormData): Promise<void> {
  const m = await requireMerchant();
  const channel = form.get("channel");
  if (isEpayChannel(channel)) await setEpayChannel(m.id, modeOf(form), channel);
  revalidatePath(PATH);
}

/** 关闭：商户 ID 和密钥作废，之后用它下单、查单都会失败。 */
export async function disableEpayAction(form: FormData): Promise<void> {
  const m = await requireMerchant();
  await disableEpay(m.id, modeOf(form));
  revalidatePath(PATH);
}
