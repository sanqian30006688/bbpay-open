"use server";

import { revalidatePath } from "next/cache";
import { requireMerchant } from "@/lib/merchants/session";
import { latestApplication, refreshApplication } from "@/lib/signing/store";

/** 「刷新状态」按钮：立刻向支付宝查一次。 */
export async function refreshSignAction(): Promise<void> {
  const m = await requireMerchant();
  const app = await latestApplication(m.id);
  if (app) {
    try {
      await refreshApplication(app, m);
    } catch (err) {
      console.error("[signing] manual refresh", err);
    }
  }
  revalidatePath("/dashboard/alipay/open");
}
