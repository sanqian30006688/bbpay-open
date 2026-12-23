import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin/session";
import { listMerchants, recentAdminEmails } from "@/lib/admin/queries";
import { fmtDateTime } from "../format";
import { EmailForm } from "./EmailForm";
import { CONTACT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = { title: "给商户发邮件 · 平台总后台" };

/**
 * 给商户发邮件 /admin/email：开通协助、续费沟通这类人工邮件，以支持邮箱发出，回信进支持邮箱。
 * 可以用 ?merchant=<商户ID>&subject=…&body=… 预填。
 */
export default async function AdminEmailPage({ searchParams }: { searchParams: Promise<{ merchant?: string; subject?: string; body?: string }> }) {
  await requireAdmin();
  const [all, q, sent] = await Promise.all([listMerchants(), searchParams, recentAdminEmails()]);
  const merchants = all.filter((m) => !m.disabledAt).map((m) => ({ id: m.id, label: `${m.name} · ${m.email}` }));
  return (
    <>
      <div className="topbar">
        <div>
          <h1>给商户发邮件</h1>
          <div className="sub">以 {CONTACT_EMAIL} 发出，商户回信会进支持邮箱。只能发给商户自己注册的邮箱。</div>
        </div>
      </div>
      <div className="panel" style={{ maxWidth: 720 }}>
        <EmailForm merchants={merchants} defaults={{ merchant: q.merchant, subject: q.subject, body: q.body }} />
      </div>
      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>发送记录</h3><span className="prodtype">只记谁、何时、发给谁、主题，不存正文</span></div>
        {sent.length === 0 ? <div className="empty">还没有发过。</div> : (
          <div className="tbl-wrap">
            <table>
              <thead><tr><th>时间</th><th>商户</th><th>主题</th><th>发件人</th></tr></thead>
              <tbody>
                {sent.map((e) => (
                  <tr key={e.sentAt + e.toEmail}>
                    <td className="num">{fmtDateTime.format(new Date(e.sentAt))}</td>
                    <td>{e.merchantName}<br /><span className="prodtype">{e.toEmail}</span></td>
                    <td>{e.subject}</td>
                    <td><span className="prodtype">{e.sentBy}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
