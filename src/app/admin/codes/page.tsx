import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin/session";
import { listCodes, redeemedByMonth } from "@/lib/billing/codes";
import { PLAN_LABEL } from "@/lib/admin/access";
import { fmtDateTime } from "../format";
import { listPartners } from "@/lib/billing/partners";
import { partnerLimitAction, revokeCodeAction, togglePartnerAction } from "./actions";
import { CreateCodes } from "./CreateCodes";
import { NewPartner, RotatePartner } from "./Partners";

export const metadata: Metadata = { title: "兑换码 · 平台总后台" };

/**
 * 兑换码 /admin/codes：给合作平台（建站平台等）已付费的店主、合作方或活动奖励发码。
 * 店主在开通页或「账号与续费」页输入，按码上的月数开通 / 延期。月度统计用来和合作平台对账。
 */
export default async function CodesPage() {
  await requireAdmin();
  const [codes, months, partners] = await Promise.all([listCodes(200), redeemedByMonth(), listPartners()]);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>兑换码</h1>
          <div className="sub">店主凭码免付款开通或续期，按月数计，用完要正常续费。数据库只存码的哈希，原文只在生成时显示一次。</div>
        </div>
      </div>

      <div className="grid2">
        <CreateCodes />
        <div className="panel">
          <div className="panel-h"><h3>每月兑换统计</h3><span className="prodtype">北京时间，对账用</span></div>
          {months.length === 0 ? <div className="empty">还没有兑换记录。</div> : (
            <div className="tbl-wrap">
              <table style={{ minWidth: 0 }}>
                <thead><tr><th>月份</th><th>来源</th><th>套餐</th><th className="amt">码数</th><th className="amt">月数</th></tr></thead>
                <tbody>
                  {months.map((r) => (
                    <tr key={`${r.month}-${r.source}-${r.plan}`}>
                      <td className="num">{r.month}</td><td>{r.source}</td><td>{PLAN_LABEL[r.plan]}</td>
                      <td className="amt num">{r.codes}</td><td className="amt num">{r.months}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-h">
          <h3>合作方密钥</h3>
          <span className="prodtype">合作平台用它调 <code>POST /api/partner/codes</code> 自动生成兑换码；只能生成和查询自己的码</span>
        </div>
        {partners.length > 0 && (
          <div className="tbl-wrap">
            <table>
              <thead><tr><th>合作方</th><th>密钥</th><th className="amt">今天已生成</th><th>每日上限</th><th>最近调用</th><th>状态</th><th /></tr></thead>
              <tbody>
                {partners.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td className="mono">{p.prefix}••••</td>
                    <td className="amt num">{p.todayCount}</td>
                    <td>
                      <form action={partnerLimitAction} className="renew" style={{ margin: 0 }}>
                        <input type="hidden" name="id" value={p.id} />
                        <input name="daily_limit" type="number" min={1} max={10000} defaultValue={p.dailyLimit} aria-label="每日上限" style={{ flex: "0 0 90px", minWidth: 0 }} />
                        <button className="btn-quiet" type="submit">保存</button>
                      </form>
                    </td>
                    <td className="num">{p.lastUsedAt ? fmtDateTime.format(new Date(p.lastUsedAt)) : "—"}</td>
                    <td>{p.disabledAt ? <span className="chip bad">已停用</span> : <span className="chip ok">启用中</span>}</td>
                    <td>
                      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
                        <form action={togglePartnerAction}>
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="disable" value={p.disabledAt ? "0" : "1"} />
                          <button className="btn-quiet" type="submit">{p.disabledAt ? "恢复" : "停用"}</button>
                        </form>
                        <RotatePartner id={p.id} name={p.name} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <NewPartner />
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>最近的兑换码</h3><span className="prodtype">最近 200 个</span></div>
        {codes.length === 0 ? <div className="empty">还没有生成过兑换码。</div> : (
          <div className="tbl-wrap">
            <table>
              <thead><tr><th>兑换码</th><th>来源</th><th>内容</th><th>生成时间</th><th>状态</th><th /></tr></thead>
              <tbody>
                {codes.map((c) => (
                  <tr key={c.id}>
                    <td className="mono">{c.prefix}-••••-••••</td>
                    <td>{c.source}{c.note && <div className="prodtype">{c.note}</div>}</td>
                    <td>{PLAN_LABEL[c.plan]} · {c.months} 个月</td>
                    <td className="num">{fmtDateTime.format(new Date(c.createdAt))}</td>
                    <td>
                      {c.redeemedAt
                        ? <span className="chip ok">已兑换 · {c.redeemedByName ?? "已删除的商户"} · {fmtDateTime.format(new Date(c.redeemedAt))}</span>
                        : c.revokedAt ? <span className="chip bad">已作废</span> : <span className="chip info">未使用</span>}
                    </td>
                    <td>
                      {!c.redeemedAt && !c.revokedAt && (
                        <form action={revokeCodeAction}>
                          <input type="hidden" name="id" value={c.id} />
                          <button className="btn-quiet" type="submit">作废</button>
                        </form>
                      )}
                    </td>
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
