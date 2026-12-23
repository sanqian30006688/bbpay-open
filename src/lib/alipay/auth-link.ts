/**
 * 商户授权（第三方应用授权）的纯函数：拼授权链接、生成和解析 state。不依赖运行环境，方便测试。
 *
 * 流程：商户在后台生成链接 / 二维码 → 用自己的支付宝确认授权 → 支付宝跳回
 * /api/alipay/auth/callback?app_id=..&app_auth_code=..&state=.. → BBpay 用 code 换 app_auth_token。
 *
 * 用「单个应用授权」appToAppAuth.htm：商户不需要自己先建应用，学生商户也能走；沙箱有对应地址。
 * 链接 / 二维码授权不会推授权通知，只能靠回调拿 code（见 docs 调研笔记 §2）。
 */

export const AUTH_CALLBACK_PATH = "/api/alipay/auth/callback";

/** 授权链接有效期：state 过期后回调会被拒绝，商户重新生成即可。 */
export const AUTH_STATE_MINUTES = 30;

const AUTH_HOSTS = {
  sandbox: "https://openauth-sandbox.dl.alipaydev.com",
  production: "https://openauth.alipay.com",
} as const;

export function authUrl(input: {
  env: "sandbox" | "production";
  isvAppId: string;
  redirectUri: string;
  state: string;
}): string {
  const host = AUTH_HOSTS[input.env] ?? AUTH_HOSTS.sandbox;
  const q = new URLSearchParams({ app_id: input.isvAppId, redirect_uri: input.redirectUri, state: input.state });
  return `${host}/oauth2/appToAppAuth.htm?${q.toString()}`;
}

/** state 必须是 base64（支付宝要求，≤100 字符）。用 18 个随机字节 → 24 个字符，无 padding。 */
export function encodeState(random: Uint8Array): string {
  if (random.length !== 18) throw new Error("state 需要 18 个随机字节");
  return Buffer.from(random).toString("base64");
}

/** 回调里的 state：有的环境会把 + 解码成空格，这里还原。 */
export function normalizeState(raw: string | null): string | null {
  if (!raw) return null;
  const s = raw.replace(/ /g, "+").trim();
  return /^[A-Za-z0-9+/]{24}$/.test(s) ? s : null;
}

/** 2088 开头的支付宝用户号只显示首尾，用于后台展示。 */
export function maskAlipayUserId(id: string | null | undefined): string {
  if (!id) return "—";
  return id.length > 8 ? `${id.slice(0, 4)}****${id.slice(-4)}` : id;
}
