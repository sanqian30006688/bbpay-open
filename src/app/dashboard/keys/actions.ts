"use server";

import { revalidatePath } from "next/cache";
import { createApiKey, revokeApiKey } from "@/lib/merchants/accounts";
import { requireMerchant } from "@/lib/merchants/session";
import { alipayFor } from "@/lib/alipay/client";

export interface CreateKeyState {
  key?: string;
  error?: string;
}

/** 创建 Key：form 里 mode=live 是正式 Key（真实收款），否则是测试 Key（沙箱）。 */
export async function createKeyAction(_prev: CreateKeyState, form: FormData): Promise<CreateKeyState> {
  const m = await requireMerchant();
  const live = form.get("mode") === "live";
  if (live && !alipayFor("live")) return { error: "正式收款还没有开通，先用测试 Key 接入" };
  if (!live && !alipayFor("test")) return { error: "沙箱测试环境没有开启" };
  try {
    const { key } = await createApiKey(m.id, live);
    revalidatePath("/dashboard/keys");
    return { key };
  } catch (err) {
    console.error("[keys]", err);
    return { error: "创建失败，请稍后再试" };
  }
}

export async function revokeKeyAction(form: FormData): Promise<void> {
  const m = await requireMerchant();
  await revokeApiKey(m.id, String(form.get("id") ?? ""));
  revalidatePath("/dashboard/keys");
}
