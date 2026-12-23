import "server-only";
import type { PayMode } from "@/lib/alipay/config";
import { apiKeyMode } from "@/lib/alipay/rules";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, deleteSession, merchantBySession, merchantByApiKey, type Merchant } from "./accounts";

/** 登录态（cookie）和 API Key 鉴权。 */

const COOKIE = "bbpay_session";

export async function signIn(merchantId: string): Promise<void> {
  const { token, expiresAt } = await createSession(merchantId);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await deleteSession(token);
  jar.delete(COOKIE);
}

export async function currentMerchant(): Promise<Merchant | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? merchantBySession(token) : null;
}

/** 后台页面用：没登录就跳去登录页。 */
export async function requireMerchant(): Promise<Merchant> {
  const m = await currentMerchant();
  if (!m) redirect("/login");
  return m;
}

/**
 * 接口用：从 Authorization: Bearer bbp_xxx 解析商户。
 * 没带返回 "none"，带了但无效返回 "invalid"。
 */
export async function merchantFromRequest(req: Request): Promise<ApiMerchant | "none" | "invalid"> {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth) return "none";
  const key = /^Bearer\s+(\S+)$/.exec(auth.trim())?.[1] ?? "";
  const mode = apiKeyMode(key);
  if (!mode) return "invalid";
  const merchant = await merchantByApiKey(key);
  return merchant ? { ...merchant, keyMode: mode } : "invalid";
}

/** 用 API Key 调接口的商户，带上 Key 的模式：bbp_test_ = 沙箱，bbp_live_ = 正式收款。 */
export type ApiMerchant = Merchant & { keyMode: PayMode };
