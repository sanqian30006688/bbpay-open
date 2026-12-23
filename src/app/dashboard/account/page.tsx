import type { Metadata } from "next";
import Link from "next/link";
import { requireMerchant } from "@/lib/merchants/session";
import { getBinding, getSignStatus } from "@/lib/merchants/alipay-auth";
import { noneSigned } from "@/lib/alipay/sign-status-rules";
import { listBillingOrders } from "@/lib/billing/store";
import { confirmPendingRenewal } from "@/lib/billing/checkout";
import { GRACE_DAYS, graceUntil, isExpired, isSuspended } from "@/lib/billing/rules";
import { bjToday, PLAN_LABEL, PLAN_PRICE } from "@/lib/admin/access";
import { merchantById } from "@/lib/merchants/accounts";
import { priceView, yuan } from "@/lib/billing/promo";
import { stripeMode } from "@/lib/billing/stripe";
import { PasswordForm, RedeemForm, RenewForm } from "./AccountForms";

export const metadata: Metadata = { title: "账号与续费 · BBpay" };

const fmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

/**
 * 账号与续费 /dashboard/account：套餐和到期日、续费、付款记录、改密码。
 * 还没付过月费的账号，先告诉他现在该不该付：支付宝那边还收不了款的时候付月费，等于白付。
 */
export default async function AccountPage() {
  const me = await requireMerchant();
  const renewal = await confirmPendingRenewal(me.id);
  // 续费刚确认的话，到期日已经变了，重新读一次
  const m = renewal === "paid" ? (await merchantById(me.id)) ?? me : me;
  const bills = await listBillingOrders(m.id);
  const today = bjToday();
  const expired = isExpired(m.paidUntil, today);
  const suspended = isSuspended(m.paidUntil, today);
  const prices = priceView();
  // 只有还没付过月费的账号需要「现在该不该付」的提示
  const [binding, sign] = m.trial
    ? await Promise.all([getBinding(m.id).catch(() => null), getSignStatus(m.id).catch(() => null)])
    : [null, null];
  const signedNames = [...new Set((sign?.items ?? []).filter((i) => i.state === "signed").map((i) => i.name))];

  return (
    <>
      <div className="topbar">
        <div>
          <h1>账号与续费</h1>
          <div className="sub">{m.name} · {m.email}</div>
        </div>
      </div>

      {renewal === "paid" && <div className="notice ok">付款成功，有效期已经更新。</div>}
      {renewal === "waiting" && <div className="notice">还没收到这次续费的付款确认，付完后刷新一下页面即可。</div>}
      {m.trial && (
        signedNames.length > 0 ? (
          <div className="notice ok">
            <b>可以付第一个月了。</b>你的支付宝已经开通了「{signedNames.join("」「")}」。付完马上就能正式收款，有效期从付款当天算一个月。
          </div>
        ) : !binding ? (
          <div className="notice">
            <b>现在先不用付钱。</b>你还没绑定支付宝，现在付了月费也收不了款。先去 <Link href="/dashboard/alipay">绑定支付宝</Link>，等支付宝那边能收款了，再回来付第一个月。
          </div>
        ) : noneSigned(sign?.items) ? (
          <div className="notice">
            <b>先别急着付。</b>你的支付宝还没有开通成功的收款产品，现在付了月费也收不了款。先去 <Link href="/dashboard/alipay#products">收款账户</Link> 向支付宝申请开通，
            等那边显示「已开通」，再回来付第一个月。
          </div>
        ) : (
          <div className="notice">
            <b>付之前先确认一下。</b>还没查到你的支付宝开通了哪些收款产品。先去 <Link href="/dashboard/alipay#products">收款账户</Link> 点「重新向支付宝查询」，
            看到至少一个「已开通」再回来付，免得付了月费却收不了款。
          </div>
        )
      )}
      {prices.promo && m.paidUntil && (
        <div className="notice ok">{prices.promo.name} {prices.promo.off}：{prices.promo.endsLabel}（北京时间）前{m.trial ? "付第一个月或续费" : "续费"}，每个月按折后价付{m.trial ? "" : "，有效期照常顺延"}。</div>
      )}

      <div className="grid2">
        <div className="panel">
          <div className="panel-h"><h3>月费</h3></div>
          <div className="auth" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
            <div><span>当前套餐</span><b>{PLAN_LABEL[m.plan]} · ¥{PLAN_PRICE[m.plan]} / 月{prices.promo && m.paidUntil ? `（活动价 ¥${yuan(prices.now[m.plan])}）` : ""}</b></div>
            <div>
              <span>有效期至</span>
              {m.trial ? <span className="chip info">免费体验中 · 还没付过月费</span>
                : m.paidUntil
                ? <span className={`chip ${expired ? "bad" : "ok"}`}>{m.paidUntil}{suspended ? " · 已暂停" : expired ? ` · 已到期，宽限至 ${graceUntil(m.paidUntil)}` : ""}</span>
                : <span className="chip info">长期有效</span>}
            </div>
            {m.trial
              ? <div><span>付了以后</span><span className="prodtype">就能正式收款（真钱）。一个月付一次，不会自动扣款，到期前 3 天和到期当天发邮件提醒你</span></div>
              : m.paidUntil
              ? <div><span>到期以后</span><span className="prodtype">还能再用 {GRACE_DAYS} 天，之后暂停收款（买家下不了单）；续费后马上恢复，有效期从原到期日往后加一个月。不会自动扣款，到期前 3 天和到期当天发邮件提醒你</span></div>
              : <div><span>续费</span><span className="prodtype">长期有效的账号不用续费，也不需要兑换码</span></div>}
          </div>
          {m.paidUntil && <RenewForm plan={m.plan} prices={prices} stripe={stripeMode()} first={m.trial} />}
          {m.paidUntil && <RedeemForm />}
          <p className="prodtype" style={{ marginTop: 14, lineHeight: 1.7 }}>
            月费是付给 BBpay 的软件服务费，BBpay 只收这一项，不从你的收款里抽成。你卖东西收到的钱直接进你自己的支付宝，和月费是两回事。
          </p>
        </div>
        <div className="panel">
          <div className="panel-h"><h3>修改密码</h3></div>
          <PasswordForm />
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>月费付款记录</h3></div>
        {bills.length === 0 ? <div className="empty">还没有付过月费。</div> : (
          <div className="tbl-wrap">
            <table>
              <thead><tr><th>付款时间</th><th>内容</th><th>订单号</th><th className="amt">金额</th></tr></thead>
              <tbody>
                {bills.map((b) => (
                  <tr key={b.outTradeNo}>
                    <td className="num">{b.paidAt ? fmt.format(new Date(b.paidAt)) : "—"}</td>
                    <td>{PLAN_LABEL[b.plan]} {b.months} 个月{b.kind === "signup" ? "（开通）" : "（续费）"}</td>
                    <td><span className="mono">{b.outTradeNo}</span></td>
                    <td className="amt">¥{b.amount}</td>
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
