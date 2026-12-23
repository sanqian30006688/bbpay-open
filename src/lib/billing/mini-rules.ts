/**
 * 月费小程序付款（纯函数，方便测试）。
 * 网站上建好 SUB 订单后，电脑上显示二维码、手机上显示按钮，内容都是同一个链接：
 * https://ds.alipay.com/?scheme=<alipays://platformapi/startapp?appId=小程序&page=付款页?no=订单号>
 * 支付宝扫一扫能直接打开它；手机浏览器打开会跳转支付宝 App。
 */
import { isBillingTradeNo } from "./rules.ts";
import { isAdminEmail } from "../admin/access.ts";

/** 小程序里的付款页（miniapp/pages/pay）。 */
export const MINI_PAY_PAGE = "pages/pay/index";
/** 月费订单多久内可以在小程序里付（和支付宝的 timeout_express 一致）。 */
export const MINI_ORDER_MINUTES = 30;

/** 订单号只能是 BBpay 的月费单号（只含字母数字），防止拼进链接后被改成别的参数。 */
export function isMiniOrderNo(no: unknown): no is string {
  return typeof no === "string" && /^[A-Za-z0-9]{1,64}$/.test(no) && isBillingTradeNo(no);
}

/** 打开小程序付款页的 scheme。页面参数和全局 query 都带上订单号，小程序两边都读。 */
export function miniSchemeUrl(appId: string, outTradeNo: string): string {
  const page = `${MINI_PAY_PAGE}?no=${outTradeNo}`;
  return `alipays://platformapi/startapp?appId=${appId}&page=${encodeURIComponent(page)}&query=${encodeURIComponent(`no=${outTradeNo}`)}`;
}

/** 给二维码和手机按钮用的 https 链接（浏览器不认 alipays://，要经支付宝的跳转页）。 */
export function miniLaunchUrl(appId: string, outTradeNo: string): string {
  return `https://ds.alipay.com/?scheme=${encodeURIComponent(miniSchemeUrl(appId, outTradeNo))}`;
}

/** 订单还剩几分钟能付（没有了返回 0）。 */
export function minutesLeft(createdAt: string, now: number): number {
  const left = MINI_ORDER_MINUTES - (now - Date.parse(createdAt)) / 60000;
  return left > 0 ? Math.floor(left) : 0;
}

/** 还能不能在小程序里下单：没付、没过期（至少留 1 分钟给买家付）。 */
export function isMiniPayable(order: { status: string; createdAt: string }, now: number): boolean {
  return order.status === "WAIT_BUYER_PAY" && minutesLeft(order.createdAt, now) >= 1;
}

/** 付完回到哪里：开通 → 开通结果页（自动登录、送 Key）；续费 → 账号页。 */
export function returnPath(kind: "signup" | "renew"): string {
  return kind === "signup" ? "/signup/done" : "/dashboard/account";
}

/**
 * 这个账号的月费走不走小程序（前提是配了 BILLING_MINI_* 密钥）：
 * BILLING_MINI_DEFAULT=1 → 所有人；否则只有管理员（ADMIN_EMAILS）和 BILLING_MINI_TESTERS（逗号分隔）里的邮箱。
 * 小程序还没审核上线时，普通商户扫码打不开，所以默认不对外。
 */
export function miniBillingFor(email: string, env: Record<string, string | undefined>): boolean {
  if (env.BILLING_MINI_DEFAULT === "1") return true;
  if (isAdminEmail(email, env.ADMIN_EMAILS)) return true;
  const testers = (env.BILLING_MINI_TESTERS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return testers.includes(email.trim().toLowerCase());
}
