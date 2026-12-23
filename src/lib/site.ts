import "server-only";
import { headers } from "next/headers";

/** 站点地址（邮件链接、支付宝跳回地址用）：优先 NEXT_PUBLIC_SITE_URL，没有就用当前请求的域名。 */
export async function siteUrl(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  if (env) return env;
  try {
    const h = await headers();
    const host = h.get("host");
    if (host) return `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
  } catch {
    // 不在请求里（比如定时任务）
  }
  return process.env.NODE_ENV === "production" ? "https://your-domain.example" : "http://localhost:3000";
}
