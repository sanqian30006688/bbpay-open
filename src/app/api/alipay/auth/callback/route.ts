import { NextResponse } from "next/server";
import { normalizeState } from "@/lib/alipay/auth-link";
import { AlipayApiError, platformAlipay } from "@/lib/alipay/client";
import { consumeAuthState, exchangeAuthCode, saveBinding } from "@/lib/merchants/alipay-auth";
import { siteUrl } from "@/lib/site";

/**
 * GET /api/alipay/auth/callback?app_id=..&source=alipay_app_auth&app_auth_code=..&state=..
 * 商户在支付宝确认授权后跳到这里（地址要和开放平台「授权回调地址」一致）。
 * state 是 BBpay 生成的一次性随机串，对应发起授权的商户；code 一次性，用来换 app_auth_token。
 * 商户多半是在手机上扫码授权的，手机浏览器没登录 BBpay，所以结果页是公开页面，不显示敏感信息。
 */
export async function GET(req: Request) {
  const base = await siteUrl();
  const done = (status: "ok" | "error", reason?: string) => {
    const u = new URL("/alipay/authorized", base);
    u.searchParams.set("status", status);
    if (reason) u.searchParams.set("reason", reason);
    return NextResponse.redirect(u, 303);
  };

  const q = new URL(req.url).searchParams;
  // 商户授权走正式的 BBpay 第三方应用（配了的话），见 platformAlipay()
  let cfg;
  try {
    cfg = platformAlipay().config;
  } catch {
    return done("error", "not_configured");
  }
  const code = q.get("app_auth_code");
  const state = normalizeState(q.get("state"));
  if (!code || !state) return done("error", "bad_request");
  if (q.get("app_id") && q.get("app_id") !== cfg.appId) return done("error", "bad_request");

  const merchantId = await consumeAuthState(state);
  if (!merchantId) return done("error", "expired");

  try {
    const token = await exchangeAuthCode(code);
    await saveBinding(merchantId, token);
    console.log(`[alipay-auth] 商户 ${merchantId} 已绑定支付宝应用 ${token.authAppId}`);
    return done("ok");
  } catch (err) {
    console.error("[alipay-auth] 换 token 失败", err instanceof AlipayApiError ? err.message : err);
    return done("error", "exchange_failed");
  }
}
