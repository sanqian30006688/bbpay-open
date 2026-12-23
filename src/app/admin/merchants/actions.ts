"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/session";
import { getPaidUntil, merchantPasswordSet, setLifetime, setMerchantDisabled, setPaidUntil, setPlan } from "@/lib/admin/queries";
import { addMonths, bjToday } from "@/lib/admin/access";
import { createInvite, createInvitedMerchant, INVITE_DAYS, merchantById } from "@/lib/merchants/accounts";
import { siteUrl } from "@/lib/site";
import { sendEmail } from "@/lib/email/send";
import { inviteEmail } from "@/lib/email/templates";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function refresh() {
  revalidatePath("/admin/merchants");
  revalidatePath("/admin");
}

const inviteUrl = async (token: string) => `${await siteUrl()}/setup/${token}`;

/** 把开通链接直接发到商户邮箱；邮件没配置或发送失败返回 false，后台照样显示链接让你手动发。 */
async function emailInvite(email: string, name: string, link: string): Promise<boolean> {
  return sendEmail(email, inviteEmail({ name, url: link, days: INVITE_DAYS }));
}

/** 停用 / 恢复商户。不能停用自己。 */
export async function toggleMerchantAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(form, "id");
  const disable = form.get("disable") === "1";
  if (!id || id === admin.id) return;
  await setMerchantDisabled(id, disable);
  refresh();
}

export interface InviteState {
  error?: string;
  link?: string;
  name?: string;
  email?: string;
  expiresDays?: number;
  /** 已经自动发到商户邮箱 */
  emailed?: boolean;
}

/** 线下收款后手动开通商户：建账号（先不设密码）+ 生成设置密码链接。 */
export async function createMerchantAction(_prev: InviteState, form: FormData): Promise<InviteState> {
  await requireAdmin();
  const email = str(form, "email").toLowerCase();
  const name = str(form, "name");
  const paidUntil = str(form, "paidUntil") || null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "邮箱格式不对" };
  if (!name || name.length > 60) return { error: "请填写店铺名称（最多 60 字）" };
  if (paidUntil && !/^\d{4}-\d{2}-\d{2}$/.test(paidUntil)) return { error: "「已付至」日期格式不对" };
  const m = await createInvitedMerchant({
    email, name, siteUrl: str(form, "site"), plan: str(form, "plan") === "pro" ? "pro" : "basic", paidUntil,
  });
  if (!m) return { error: "这个邮箱已经有账号了，在下面的列表里找到它，点「新链接」重新发即可" };
  const { token } = await createInvite(m.id);
  const link = await inviteUrl(token);
  const emailed = await emailInvite(m.email, m.name, link);
  refresh();
  return { link, name: m.name, email: m.email, expiresDays: INVITE_DAYS, emailed };
}

/** 给还没设密码的商户重新生成链接（旧链接作废）。 */
export async function regenerateInviteAction(_prev: InviteState, form: FormData): Promise<InviteState> {
  await requireAdmin();
  const id = str(form, "id");
  const passwordSet = await merchantPasswordSet(id);
  if (passwordSet === null) return { error: "商户不存在" };
  if (passwordSet) return { error: "这个商户已经设过密码了" };
  const { token } = await createInvite(id);
  const link = await inviteUrl(token);
  const m = await merchantById(id);
  const emailed = m ? await emailInvite(m.email, m.name, link) : false;
  return { link, expiresDays: INVITE_DAYS, emailed };
}

/** 收到续费：「已付至」往后加 N 个月（已过期则从今天算）。 */
export async function extendPaidAction(form: FormData): Promise<void> {
  await requireAdmin();
  const id = str(form, "id");
  const months = Math.min(12, Math.max(1, Number(str(form, "months")) || 1));
  if (!id) return;
  await setPaidUntil(id, addMonths(await getPaidUntil(id), months, bjToday()));
  refresh();
}

/** 设为长期有效（不再按月到期，比如自己的店、合作伙伴）。 */
export async function setLifetimeAction(form: FormData): Promise<void> {
  await requireAdmin();
  const id = str(form, "id");
  if (!id) return;
  await setLifetime(id);
  refresh();
}

/** 改套餐（不动有效期）。 */
export async function setPlanAction(form: FormData): Promise<void> {
  await requireAdmin();
  const id = str(form, "id");
  const plan = str(form, "plan");
  if (!id || (plan !== "basic" && plan !== "pro")) return;
  await setPlan(id, plan);
  refresh();
}
