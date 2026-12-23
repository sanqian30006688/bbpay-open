import "server-only";
import { notFound } from "next/navigation";
import { currentMerchant } from "@/lib/merchants/session";
import type { Merchant } from "@/lib/merchants/accounts";
import { isAdminEmail } from "./access";

/** 当前登录的商户是不是平台管理员（邮箱在 ADMIN_EMAILS 里）。 */
export function isAdmin(m: Merchant | null): boolean {
  return isAdminEmail(m?.email, process.env.ADMIN_EMAILS);
}

/** 总后台页面用：不是管理员（包括没登录）一律 404，不暴露总后台的存在。 */
export async function requireAdmin(): Promise<Merchant> {
  const m = await currentMerchant();
  if (!m || !isAdmin(m)) notFound();
  return m;
}
