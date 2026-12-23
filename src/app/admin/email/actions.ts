"use server";

import { requireAdmin } from "@/lib/admin/session";
import { merchantById } from "@/lib/merchants/accounts";
import { sendEmail, SUPPORT_ADDRESS, SUPPORT_FROM } from "@/lib/email/send";
import { supportEmail } from "@/lib/email/templates";
import { requireSql } from "@/lib/db";
import { randomToken } from "@/lib/merchants/crypto";

export interface SendState {
  error?: string;
  sentTo?: string;
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/**
 * 以支持邮箱（NEXT_PUBLIC_CONTACT_EMAIL）的名义给一个商户发邮件，回信进支持邮箱。
 * 收件人只能是商户自己注册的邮箱（按商户 ID 查），不能随便填地址。
 */
export async function sendMerchantEmailAction(_prev: SendState, form: FormData): Promise<SendState> {
  const admin = await requireAdmin();
  const m = await merchantById(str(form, "merchant"));
  if (!m) return { error: "没找到这个商户" };
  const subject = str(form, "subject").trim();
  const body = str(form, "body").trim();
  if (!subject || subject.length > 120) return { error: "主题要填，最多 120 字" };
  if (!body || body.length > 5000) return { error: "正文要填，最多 5000 字" };
  const ok = await sendEmail(m.email, supportEmail({ subject, body }), { from: SUPPORT_FROM, replyTo: SUPPORT_ADDRESS });
  if (!ok) return { error: "发送失败（邮件服务没配置或 Resend 报错），看服务器日志" };
  console.info("[admin-email] 已发送", m.id, subject);
  // 留记录：谁、什么时候、发给哪家、主题（不存正文）。记录失败不影响已发出的邮件
  try {
    const sql = await requireSql();
    await sql`insert into admin_emails (id, merchant_id, to_email, subject, sent_by)
      values (${`ae_${randomToken(9)}`}, ${m.id}, ${m.email}, ${subject}, ${admin.email})`;
  } catch (err) {
    console.error("[admin-email] 记录失败", err);
  }
  return { sentTo: `${m.name}（${m.email}）` };
}
