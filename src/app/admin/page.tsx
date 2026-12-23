import Link from "next/link";
import { requireAdmin } from "@/lib/admin/session";
import { listMerchants, onboardingFunnel, ordersForStats } from "@/lib/admin/queries";
import { estimateMrr, parseAdminEmails, PLAN_LABEL } from "@/lib/admin/access";
import { summarize } from "@/lib/orders/stats";
import { AdminOverview } from "./AdminOverview";
import { fmtDate, yuan } from "./format";

/** 平台总览 /admin */
export default async function AdminPage() {
  await requireAdmin();
  const [all, stats, funnel] = await Promise.all([listMerchants(), ordersForStats(), onboardingFunnel(parseAdminEmails(process.env.ADMIN_EMAILS))]);
  // 只算付过费（或平台开通）的；免费体验和以前注册了没付款的单独数
  const merchants = all.filter((m) => m.activatedAt && !m.trial);
  const unpaid = all.length - merchants.length;
  const s = summarize(stats);
  const monthAgo = Date.now() - 30 * 86400_000;
  const live = merchants.filter((m) => !m.disabledAt);
  const kpis = {
    merchants: merchants.length,
    newMerchants30: merchants.filter((m) => Date.parse(m.createdAt) > monthAgo).length,
    activeMerchants30: merchants.filter((m) => m.paid30Count > 0).length,
    disabled: merchants.length - live.length,
    unpaid,
    mrr: estimateMrr(merchants),
    basic: live.filter((m) => m.plan === "basic").length,
    pro: live.filter((m) => m.plan === "pro").length,
  };
  const top = merchants
    .filter((m) => m.paid30Count > 0)
    .sort((a, b) => Number(b.paid30Amount) - Number(a.paid30Amount))
    .slice(0, 5);
  const newest = merchants.slice(0, 5); // 按开通（注册）时间倒序

  return (
    <>
      <AdminOverview s={s} k={kpis} />
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-h"><h3>开通漏斗</h3><span className="prodtype">不含停用账号和管理员；测试账号也算在内</span></div>
        <ol className="funnel">
          {funnel.map((f, i) => (
            <li key={f.label}>
              <span>{f.label}</span>
              <i style={{ width: `${funnel[0].count ? Math.max(2, (f.count / funnel[0].count) * 100) : 0}%` }} />
              <b className="num">{f.count}</b>
              <small>{i > 0 && funnel[i - 1].count ? `${Math.round((f.count / funnel[i - 1].count) * 100)}%` : ""}</small>
            </li>
          ))}
        </ol>
      </div>
      <div className="grid2">
        <div className="panel">
          <div className="panel-h">
            <h3>交易额最高的商户（30 天）</h3>
            <Link className="btn btn-line btn-sm" href="/admin/merchants">全部商户</Link>
          </div>
          {top.length === 0 ? <div className="empty">近 30 天还没有商户收到付款。</div> : (
            <div className="tbl-wrap">
              <table style={{ minWidth: 420 }}>
                <thead><tr><th>商户</th><th>套餐</th><th>成功订单</th><th className="amt">交易额</th></tr></thead>
                <tbody>
                  {top.map((m) => (
                    <tr key={m.id}>
                      <td><Link className="plain" href={`/admin/orders?merchant=${m.id}`}>{m.name}</Link></td>
                      <td><span className="prodtype">{PLAN_LABEL[m.plan]}</span></td>
                      <td className="num">{m.paid30Count}</td>
                      <td className="amt">¥{yuan(m.paid30Amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="panel">
          <div className="panel-h"><h3>最新注册</h3></div>
          {newest.length === 0 ? <div className="empty">还没有商户。</div> : (
            <div className="auth" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
              {newest.map((m) => (
                <div key={m.id}>
                  <span>{m.name}<small className="sub-mail">{m.email}</small></span>
                  <span className="num prodtype">{fmtDate.format(new Date(m.createdAt))}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
