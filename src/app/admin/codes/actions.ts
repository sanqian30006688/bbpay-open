"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/session";
import { createCodes, revokeCode } from "@/lib/billing/codes";
import { DEFAULT_PARTNER_DAILY_LIMIT, MAX_CODE_MONTHS, MAX_CODES_PER_BATCH } from "@/lib/billing/codes-rules";
import { createPartner, rotatePartnerKey, setPartnerDisabled, setPartnerLimit } from "@/lib/billing/partners";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export interface CodesState {
  error?: string;
  codes?: string[];
  summary?: string;
}

/** 生成一批兑换码，只在这一次显示原文。 */
export async function createCodesAction(_prev: CodesState, form: FormData): Promise<CodesState> {
  await requireAdmin();
  const source = str(form, "source");
  const plan = str(form, "plan") === "pro" ? "pro" : "basic";
  const months = Number(str(form, "months"));
  const count = Number(str(form, "count"));
  const note = str(form, "note").slice(0, 200);
  if (!source || source.length > 40) return { error: "请填写来源（最多 40 字），比如某合作方、活动奖励" };
  if (!Number.isInteger(months) || months < 1 || months > MAX_CODE_MONTHS) return { error: `月数要在 1 到 ${MAX_CODE_MONTHS} 之间` };
  if (!Number.isInteger(count) || count < 1 || count > MAX_CODES_PER_BATCH) return { error: `数量要在 1 到 ${MAX_CODES_PER_BATCH} 之间` };
  try {
    const codes = await createCodes({ source, plan, months, count, note });
    revalidatePath("/admin/codes");
    return { codes, summary: `${source} · ${plan === "pro" ? "专业版" : "基础版"} · ${months} 个月 · ${count} 个` };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export async function revokeCodeAction(form: FormData): Promise<void> {
  await requireAdmin();
  const id = str(form, "id");
  if (id) await revokeCode(id);
  revalidatePath("/admin/codes");
}

// ---------- 合作方密钥 ----------

export interface PartnerState { error?: string; key?: string; name?: string }

/** 新建合作方，密钥只显示这一次。 */
export async function createPartnerAction(_prev: PartnerState, form: FormData): Promise<PartnerState> {
  await requireAdmin();
  const name = str(form, "name");
  const limit = Number(str(form, "daily_limit") || DEFAULT_PARTNER_DAILY_LIMIT);
  if (!name || name.length > 40) return { error: "请填写合作方名称（最多 40 字），比如「某某建站平台」" };
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000) return { error: "每日上限要在 1 到 10000 之间" };
  try {
    const key = await createPartner(name, limit);
    revalidatePath("/admin/codes");
    return { key, name };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/** 换新密钥：旧密钥立即失效，新密钥只显示这一次。 */
export async function rotatePartnerAction(_prev: PartnerState, form: FormData): Promise<PartnerState> {
  await requireAdmin();
  const key = await rotatePartnerKey(str(form, "id"));
  revalidatePath("/admin/codes");
  return key ? { key, name: str(form, "name") } : { error: "合作方不存在" };
}

export async function togglePartnerAction(form: FormData): Promise<void> {
  await requireAdmin();
  await setPartnerDisabled(str(form, "id"), str(form, "disable") === "1");
  revalidatePath("/admin/codes");
}

export async function partnerLimitAction(form: FormData): Promise<void> {
  await requireAdmin();
  const limit = Number(str(form, "daily_limit"));
  if (Number.isInteger(limit) && limit >= 1 && limit <= 10000) await setPartnerLimit(str(form, "id"), limit);
  revalidatePath("/admin/codes");
}
