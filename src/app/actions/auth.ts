"use server";

import { headers } from "next/headers";
import { siteUrl } from "@/lib/site";
import { sendEmail } from "@/lib/email/send";
import { inviteEmail, resetPasswordEmail } from "@/lib/email/templates";
import { merchantPasswordSet } from "@/lib/admin/queries";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  acceptInvite, changePassword, createApiKey, createInvite, createInvitedMerchant, createPendingMerchant, INVITE_DAYS, listApiKeys,
  merchantByEmail, merchantById, resetRecentlySent, RESET_MINUTES, startTrial, verifyLogin,
} from "@/lib/merchants/accounts";
import { validatePassword, validateSignup } from "@/lib/merchants/crypto";
import { bjToday, isAdminEmail } from "@/lib/admin/access";
import { channelForUserAgent, trialPaidUntil } from "@/lib/billing/rules";
import { stripeBillingEnabled, stripeMode } from "@/lib/billing/stripe";
import { miniBillingFor } from "@/lib/billing/mini-rules";
import { miniBillingEnabled, startBillingPayment, syncBillingOrder } from "@/lib/billing/store";
import { checkCode, redeemCode } from "@/lib/billing/codes";
import { currentCheckout, forgetCheckout, rememberCheckout } from "@/lib/billing/checkout";
import { AlipayNotConfiguredError } from "@/lib/alipay/config";
import { requireMerchant, signIn, signOut } from "@/lib/merchants/session";
import { DatabaseRequiredError } from "@/lib/db";

export interface FormState {
  error?: string;
  email?: string;
  ok?: boolean;
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/**
 * 管理员建自己的账号（/signup/owner）：只接受 ADMIN_EMAILS 里的邮箱，而且要证明邮箱是你的——
 * 这里不收密码，只往这个邮箱发「设置密码」链接（没配发信时链接打在服务器日志里）。
 * 不管邮箱在不在名单里、有没有注册过，都回同一句话，不暴露管理员名单。
 */
export async function ownerSignupAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = str(form, "email").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "邮箱格式不对", email };
  if (isAdminEmail(email, process.env.ADMIN_EMAILS)) {
    try {
      const existing = await merchantByEmail(email);
      // 已经设过密码的管理员走「忘记密码」；没设过的重新发一封。发新链接会作废旧链接，所以 10 分钟内只发一封，
      // 别人知道管理员邮箱也没法靠反复点让管理员一直设不成密码
      const target = existing
        ? (!(await merchantPasswordSet(existing.id)) && !(await resetRecentlySent(existing.id, 600)) ? existing : null)
        : await createInvitedMerchant({ email, name: "平台管理员", plan: "basic", paidUntil: null });
      if (target) {
        const { token } = await createInvite(target.id);
        await sendEmail(target.email, inviteEmail({ name: target.name, url: `${await siteUrl()}/setup/${token}`, days: INVITE_DAYS }));
      }
    } catch (err) {
      return { error: friendly(err), email };
    }
  }
  return { ok: true, email };
}

/** 管理员邮箱不能走普通注册：普通注册不验证邮箱归属，谁先注册谁就成了管理员。 */
function adminEmailBlocked(email: string): FormState | null {
  return isAdminEmail(email, process.env.ADMIN_EMAILS)
    ? { error: "这个邮箱是平台管理员邮箱，请到 /signup/owner 用邮件链接设置密码", email }
    : null;
}

/**
 * 自助注册（免费）：填信息 → 直接开通成「免费体验」并登录 → 进后台绑定支付宝、看签约状态、沙箱测试。
 * 签约好支付宝产品、要正式收款时，再到「账号与续费」页付第一个月（见 renewAction）。
 * 带兑换码的走 signupWithCode（合作平台已经付过费）。
 */
export async function signupFreeAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = str(form, "email").trim();
  const password = str(form, "password");
  const name = str(form, "name");
  const plan = str(form, "plan") === "pro" ? "pro" : "basic";
  if (str(form, "agree") !== "yes") return { error: "请先阅读并勾选同意服务协议和隐私政策", email };
  const blocked = adminEmailBlocked(email);
  if (blocked) return blocked;
  const invalid = validateSignup({ email, password, name });
  if (invalid) return { error: invalid, email };
  const code = str(form, "code").trim();
  if (code) return signupWithCode({ email, password, name, site: str(form, "site"), code });
  try {
    const pending = await createPendingMerchant({ email, password, name, siteUrl: str(form, "site"), plan });
    if (!pending) return { error: "这个邮箱已经注册过了，直接登录吧", email };
    const m = await startTrial(pending.id, trialPaidUntil(bjToday()));
    if (!m) return { error: "这个邮箱已经注册过了，直接登录吧", email };
    await signIn(m.id);
  } catch (err) {
    return { error: friendly(err), email };
  }
  redirect("/dashboard");
}

/** 用兑换码开通：合作平台已经替店主付过钱，不跳支付宝，开通后直接进后台建 Key。 */
async function signupWithCode(input: { email: string; password: string; name: string; site: string; code: string }): Promise<FormState> {
  const { email } = input;
  try {
    const check = await checkCode(input.code);
    if (!check.ok) return { error: check.error, email };
    const m = await createPendingMerchant({ email, password: input.password, name: input.name, siteUrl: input.site, plan: check.plan });
    if (!m) return { error: "这个邮箱已经开通过了，登录后在「账号与续费」页兑换", email };
    const r = await redeemCode(m.id, input.code);
    if (!r.ok) return { error: r.error, email };
    await signIn(m.id);
  } catch (err) {
    return { error: friendly(err), email };
  }
  redirect("/dashboard/keys");
}

/** 已开通的商户在账号页兑换，延长有效期。 */
export async function redeemAction(_prev: FormState, form: FormData): Promise<FormState> {
  const m = await requireMerchant();
  try {
    const r = await redeemCode(m.id, str(form, "code"));
    if (!r.ok) return { error: r.error };
  } catch (err) {
    return { error: friendly(err) };
  }
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

export interface FinishState {
  status?: "paid" | "waiting" | "missing";
  name?: string;
  /** 自动送的第一个 API Key，只在这里显示一次 */
  key?: string;
}

/**
 * 付完跳回来：确认收到月费（异步通知没到就主动查单）→ 登录 → 没有 Key 就送一个。
 * 还没确认到付款返回 waiting，页面会隔几秒再试。
 */
export async function finishSignupAction(_prev: FinishState): Promise<FinishState> {
  const outTradeNo = await currentCheckout();
  if (!outTradeNo) return { status: "missing" };
  const order = await syncBillingOrder(outTradeNo);
  if (!order) return { status: "missing" };
  if (order.status === "WAIT_BUYER_PAY") return { status: "waiting" };
  const m = await merchantById(order.merchantId);
  if (!m || !m.activatedAt || m.disabledAt) return { status: "missing" };
  await signIn(m.id);
  await forgetCheckout(outTradeNo);
  let key: string | undefined;
  if ((await listApiKeys(m.id)).length === 0) key = (await createApiKey(m.id, false)).key;
  return { status: "paid", name: m.name, key };
}

/** 商户后台改密码。 */
export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const m = await requireMerchant();
  const next = str(form, "password");
  const invalid = validatePassword(next);
  if (invalid) return { error: invalid };
  if (next !== str(form, "password2")) return { error: "两次输入的新密码不一样" };
  try {
    if (!(await changePassword(m.id, str(form, "old"), next))) return { error: "当前密码不对" };
  } catch (err) {
    return { error: friendly(err) };
  }
  return { ok: true };
}

/** 商户后台续费（免费体验的账号 = 付第一个月开通正式收款）：跳收银台付一个月，付完回到账号页。 */
export async function renewAction(_prev: FormState, form: FormData): Promise<FormState> {
  const m = await requireMerchant();
  const plan = str(form, "plan") === "pro" ? "pro" : str(form, "plan") === "basic" ? "basic" : m.plan;
  let payUrl: string;
  try {
    const pay = await startBillingPayment({
      merchantId: m.id, kind: m.trial ? "signup" : "renew", plan, months: 1,
      channel: await billingChannel(m.email, str(form, "pay")),
      returnUrl: `${await siteUrl()}/dashboard/account`,
    });
    await rememberCheckout(pay.outTradeNo);
    payUrl = pay.payUrl;
  } catch (err) {
    return { error: friendly(err) };
  }
  redirect(payUrl);
}

/**
 * 忘记密码：不管邮箱存不存在都回同一句话（不暴露哪些邮箱注册过）。
 * 只给已开通、没停用的账号发；同一账号 60 秒内只发一封。
 */
export async function forgotPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = str(form, "email").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "邮箱格式不对", email };
  try {
    const m = await merchantByEmail(email);
    if (m && m.activatedAt && !m.disabledAt && !(await resetRecentlySent(m.id))) {
      const { token } = await createInvite(m.id, "reset");
      await sendEmail(m.email, resetPasswordEmail({ name: m.name, url: `${await siteUrl()}/setup/${token}`, minutes: RESET_MINUTES }));
    }
  } catch (err) {
    return { error: friendly(err), email };
  }
  return { ok: true, email };
}

/** 商户用平台发的链接设置密码，设好直接登录。 */
export async function setupPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const token = str(form, "token");
  const password = str(form, "password");
  const invalid = validatePassword(password);
  if (invalid) return { error: invalid };
  if (password !== str(form, "password2")) return { error: "两次输入的密码不一样" };
  try {
    const m = await acceptInvite(token, password);
    if (!m) return { error: "链接已失效（用过或过期了），请联系 BBpay 重新发一个" };
    await signIn(m.id);
  } catch (err) {
    return { error: friendly(err) };
  }
  redirect("/dashboard");
}

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = str(form, "email").trim();
  try {
    const m = await verifyLogin(email, str(form, "password"));
    if (!m) return { error: "邮箱或密码不对", email };
    if (m.disabledAt) return { error: "这个账号已被停用，有疑问请联系 BBpay", email };
    // 以前「先付费」时注册了没付款的账号：现在直接转成免费体验
    if (!m.activatedAt && !(await startTrial(m.id, trialPaidUntil(bjToday())))) return { error: "这个账号暂时不能登录，请联系 BBpay", email };
    await signIn(m.id);
  } catch (err) {
    return { error: friendly(err), email };
  }
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await signOut();
  redirect("/login");
}

/**
 * 月费付款方式：小程序开了就走小程序（扫码 / 跳转支付宝），否则按设备选网页收银台。
 * 小程序审核通过之前，只给管理员和 BILLING_MINI_TESTERS 里的邮箱走小程序（自己测、给审核员造单）；
 * 上线后配 BILLING_MINI_DEFAULT=1 才对所有商户生效。
 */
async function billingChannel(email: string, pay = "") {
  // 用户点了「微信付款」：走 Stripe 收银台（境外 Stripe 账号收微信 / 支付宝，人民币计价）
  if (pay === "wechat" && stripeMode() !== "off") return "stripe" as const;
  if (miniBillingEnabled() && miniBillingFor(email, process.env)) return "mini" as const;
  // 公司支付宝网站支付受 ICP 备案限制时，月费改走 Stripe（境外账号收支付宝，BILLING_STRIPE=1 打开）
  if (stripeBillingEnabled()) return "stripe" as const;
  return channelForUserAgent((await headers()).get("user-agent"));
}

function friendly(err: unknown): string {
  if (err instanceof DatabaseRequiredError) return err.message;
  if (err instanceof AlipayNotConfiguredError) return "支付暂时不可用，请稍后再试";
  console.error("[auth]", err);
  return "服务器出错了，请稍后再试";
}
