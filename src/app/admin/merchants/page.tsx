import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/session";
import { listMerchants } from "@/lib/admin/queries";
import { addMonths, bjToday, PLAN_LABEL } from "@/lib/admin/access";
import { fmtDate, fmtDateTime, yuan } from "../format";
import { extendPaidAction, setLifetimeAction, setPlanAction, toggleMerchantAction } from "./actions";
import { CreateMerchant, RegenerateInvite } from "./InviteTools";

export const metadata: Metadata = { title: "商户 · 平台总后台" };

/** 商户 /admin/merchants：商户列表（到期日、续费登记、停用），以及线下收款时的手动开通。 */
export default async function MerchantsPage() {
  const admin = await requireAdmin();
  const merchants = await listMerchants();
  const today = bjToday();

  return (
    <>
      <div className="topbar">
        <div>
          <h1>商户</h1>
          <div className="sub">商户在官网付月费后自动开通、自动续期，不用你操作。停用后商户不能登录、API Key 立即失效。</div>
        </div>
      </div>
      <CreateMerchant defaultPaidUntil={addMonths(null, 1, today)} />

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>全部商户（{merchants.length}）</h3></div>
        {merchants.length === 0 ? <div className="empty">还没有商户。</div> : (
          <div className="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th>商户</th><th>套餐</th><th>已付至</th><th>Key / 订单</th>
                  <th>最近下单</th><th className="amt">30 天交易额</th><th>状态</th><th />
                </tr>
              </thead>
              <tbody>
                {merchants.map((m) => {
                  const self = m.id === admin.id;
                  const expired = m.paidUntil !== null && m.paidUntil < today;
                  return (
                    <tr key={m.id}>
                      <td>
                        <Link className="plain" href={`/admin/orders?merchant=${m.id}`}>{m.name}</Link>
                        <small className="sub-mail">{m.email} · {fmtDate.format(new Date(m.createdAt))} 注册 · {m.alipayBound ? "支付宝已绑定" : "支付宝未绑定"}</small>
                      </td>
                      <td>
                        <div className="row-actions">
                          <span className={`chip ${m.plan === "pro" ? "info" : "ok"}`}>{PLAN_LABEL[m.plan]}</span>
                          <form action={setPlanAction}>
                            <input type="hidden" name="id" value={m.id} />
                            <input type="hidden" name="plan" value={m.plan === "pro" ? "basic" : "pro"} />
                            <button className="btn-quiet" type="submit" title="只改套餐，不动有效期">
                              改成{PLAN_LABEL[m.plan === "pro" ? "basic" : "pro"]}
                            </button>
                          </form>
                        </div>
                      </td>
                      <td>
                        {self && !m.paidUntil ? <span className="prodtype">—</span> : (
                          <div className="row-actions">
                            {m.trial ? <span className="chip info">免费体验</span>
                              : m.paidUntil
                              ? <span className={`num ${expired ? "expired" : ""}`}>{m.paidUntil}{expired ? " 已到期" : ""}</span>
                              : m.activatedAt ? <span className="chip ok">长期有效</span>
                              : <span className="prodtype">未登记</span>}
                            {(m.paidUntil || !m.activatedAt) && (
                              <form action={extendPaidAction}>
                                <input type="hidden" name="id" value={m.id} />
                                <input type="hidden" name="months" value="1" />
                                <button className="btn-quiet" type="submit" title="线下收到一个月的续费时手动登记">+1 月</button>
                              </form>
                            )}
                            {m.paidUntil && m.activatedAt && (
                              <form action={setLifetimeAction}>
                                <input type="hidden" name="id" value={m.id} />
                                <button className="btn-quiet" type="submit" title="清空到期日：不再按月到期，兑换码也不能再改它">设为长期</button>
                              </form>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="num">{m.activeKeys} / {m.orderCount}</td>
                      <td className="num">{m.lastOrderAt ? fmtDateTime.format(new Date(m.lastOrderAt)) : "—"}</td>
                      <td className="amt">¥{yuan(m.paid30Amount)}</td>
                      <td>
                        {m.disabledAt ? <span className="chip bad">已停用</span>
                          : !m.activatedAt ? <span className="chip info">待付款</span>
                          : m.trial ? <span className="chip info">免费体验</span>
                          : !m.passwordSet ? <span className="chip warn">待设密码</span>
                          : expired ? <span className="chip bad">已到期</span>
                          : <span className="chip ok">正常</span>}
                      </td>
                      <td className="amt">
                        {self ? <span className="prodtype">你自己</span> : (
                          <div className="row-actions">
                            {m.activatedAt && !m.passwordSet && !m.disabledAt && <RegenerateInvite id={m.id} name={m.name} email={m.email} />}
                            <form action={toggleMerchantAction}>
                              <input type="hidden" name="id" value={m.id} />
                              <input type="hidden" name="disable" value={m.disabledAt ? "0" : "1"} />
                              <button className={m.disabledAt ? "btn-quiet" : "btn-danger"} type="submit">
                                {m.disabledAt ? "恢复" : "停用"}
                              </button>
                            </form>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
