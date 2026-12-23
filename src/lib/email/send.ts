import "server-only";
import type { Email } from "./templates";
import { CONTACT_EMAIL } from "@/lib/legal";

/**
 * 发邮件：走 Resend HTTP API（不引 SDK）。
 * 环境变量：RESEND_API_KEY（Vercel 上装 Resend 集成后自动注入）、EMAIL_FROM（例如 BBpay <noreply@你的域名>，域名要先在 Resend 验证）。
 * 没配置时不报错：只在日志里打出来（本地开发直接看日志里的链接），返回 false。
 */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

/** 支持邮箱（NEXT_PUBLIC_CONTACT_EMAIL）：后台给商户发的人工邮件用它当发件人，商户回信直接进这个邮箱。 */
export const SUPPORT_ADDRESS = CONTACT_EMAIL;
export const SUPPORT_FROM = `BBpay 支持 <${SUPPORT_ADDRESS}>`;

export async function sendEmail(to: string, email: Email, opts: { from?: string; replyTo?: string } = {}): Promise<boolean> {
  const from = opts.from || process.env.EMAIL_FROM || `BBpay <${SUPPORT_ADDRESS}>`;

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email] 未配置 RESEND_API_KEY，没有真正发送。收件人 ${to}，主题「${email.subject}」\n${email.text}`);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
        subject: email.subject,
        html: email.html,
        text: email.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("[email] 发送失败", res.status, (await res.text()).slice(0, 300));
      return false;
    }
    return true;
  } catch (err) {
    console.error("[email] 发送失败", err);
    return false;
  }
}
