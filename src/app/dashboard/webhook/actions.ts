"use server";

import { revalidatePath } from "next/cache";
import { requireMerchant } from "@/lib/merchants/session";
import { deleteEndpoint, getEndpoint, resend, rotateSecret, saveEndpoint, sendTestEvent } from "@/lib/webhooks/deliver";
import { validateWebhookUrl } from "@/lib/webhooks/sign";

export interface WebhookFormState {
  error?: string;
  ok?: string;
}

const allowInsecure = () => process.env.NODE_ENV !== "production";

export async function saveWebhookAction(_prev: WebhookFormState, form: FormData): Promise<WebhookFormState> {
  const m = await requireMerchant();
  const url = String(form.get("url") ?? "").trim();
  const invalid = validateWebhookUrl(url, allowInsecure());
  if (invalid) return { error: invalid };
  await saveEndpoint(m.id, url);
  revalidatePath("/dashboard/webhook");
  return { ok: "已保存。可以点「发送测试通知」试一下。" };
}

export async function deleteWebhookAction(): Promise<void> {
  const m = await requireMerchant();
  await deleteEndpoint(m.id);
  revalidatePath("/dashboard/webhook");
}

export async function rotateSecretAction(): Promise<void> {
  const m = await requireMerchant();
  await rotateSecret(m.id);
  revalidatePath("/dashboard/webhook");
}

export interface TestState {
  result?: string;
  ok?: boolean;
}

export async function sendTestAction(_prev: TestState): Promise<TestState> {
  const m = await requireMerchant();
  if (!(await getEndpoint(m.id))) return { ok: false, result: "先保存 Webhook 地址" };
  const d = await sendTestEvent(m.id);
  revalidatePath("/dashboard/webhook");
  if (!d) return { ok: false, result: "发送失败" };
  return d.status === "succeeded"
    ? { ok: true, result: `送达，你的服务器返回 ${d.lastStatusCode}` }
    : { ok: false, result: `没送达：${d.lastError ?? "未知错误"}` };
}

export async function resendAction(form: FormData): Promise<void> {
  const m = await requireMerchant();
  const id = String(form.get("id") ?? "");
  if (id) await resend(m.id, id);
  revalidatePath("/dashboard/webhook");
}
