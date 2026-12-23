import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { requireMerchant } from "@/lib/merchants/session";
import { getBinding } from "@/lib/merchants/alipay-auth";
import { maskAlipayUserId } from "@/lib/alipay/auth-link";
import { latestApplicationFresh } from "@/lib/signing/store";
import { SELF_SIGN_URL, categoryName, isFinalStatus, productStatusLabel, statusLabel } from "@/lib/signing/rules";
import { AGENT_SIGN_PREPARE, AGENT_SIGN_RAIL, AGENT_SIGN_STEPS } from "@/lib/alipay/setup-guide";
import { Checklist, More, Rail, Steps } from "../../guide";
import { SignForm } from "./SignForm";
import { refreshSignAction } from "./actions";

export const metadata: Metadata = { title: "开通订单码支付 · BBpay" };

const fmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

const qr = (text: string, width: number) => QRCode.toDataURL(text, { margin: 1, width, errorCorrectionLevel: "M" });

/**
 * /dashboard/alipay/open：BBpay 代商户开通支付宝「订单码支付」。
 * 商户填店铺资料、传照片 → BBpay 提交给支付宝 → 审核通过后商户在支付宝 App 里确认 → 扫码绑定就能收款。
 * 页面顶部的进度条告诉商户现在在四步里的哪一步、这一步要不要他动手。
 */
export default async function OpenOrderCodePage() {
  const m = await requireMerchant();
  const [binding, app] = await Promise.all([getBinding(m.id), latestApplicationFresh(m)]);
  const inProgress = app && !isFinalStatus(app.status) && app.status !== "MERCHANT_INFO_HOLD";
  const canSubmit = !app || (!inProgress && app.status !== "MERCHANT_CONFIRM_SUCCESS");
  const label = app ? statusLabel(app.status) : null;
  const productLabel = productStatusLabel(app?.productStatus);
  const confirmQr = app?.status === "MERCHANT_CONFIRM" && app.confirmUrl ? await qr(app.confirmUrl, 440) : null;
  const selfSignQr = await qr(SELF_SIGN_URL, 320);
  const retry = app && (app.status === "MERCHANT_APPLY_ORDER_CANCELED" || app.status === "MERCHANT_CONFIRM_TIME_OUT" || app.status === "MERCHANT_INFO_HOLD");
  // 进度条：0 填资料 · 1 支付宝审核 · 2 扫码确认 · 4 全部完成
  const stage = !app || retry ? 0 : app.status === "MERCHANT_CONFIRM_SUCCESS" ? AGENT_SIGN_RAIL.length : app.status === "MERCHANT_CONFIRM" ? 2 : 1;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>开通订单码支付</h1>
          <div className="sub">
            不会操作支付宝商家平台也没关系：在这里填店铺资料、传两张照片，BBpay 替你向支付宝提交申请。审核通过后你在支付宝 App 里点一下「确认」就开通了，钱直接进你的支付宝。
          </div>
        </div>
        <Link className="btn btn-line btn-sm" href="/dashboard/alipay#products">← 回收款账户</Link>
      </div>

      <div className="panel">
        <Rail items={AGENT_SIGN_RAIL} at={stage} label="开通进度" />
        <p className="lede">
          {stage === 0 && !retry && <><b>现在做第 1 步：</b>在下面填店铺资料，上传门头照和店内照，大约 5 分钟。提交以后的事 BBpay 替你办。</>}
          {stage === 0 && retry && <><b>申请被退回了，回到第 1 步：</b>按下面写的原因改好资料，重新提交一次。重新提交不收费，也不限次数。</>}
          {stage === 1 && <><b>第 2 步，支付宝正在审核：</b>你现在什么都不用做。一般 1 个工作日出结果，通过后我们会发邮件到 {m.email}。</>}
          {stage === 2 && <><b>第 3 步，轮到你了：</b>审核通过了。用手机支付宝扫下面的二维码，点「确认」，就开通了。</>}
          {stage >= AGENT_SIGN_RAIL.length && <><b>全部完成：</b>订单码支付已经开通，这一页不用再做任何事。</>}
        </p>
        {stage === 0 && !retry && (
          <More title="整个流程是怎样的？要多久？">
            <Steps items={AGENT_SIGN_STEPS} compact />
            <p className="g-note">BBpay 不收开通费。通不通过由支付宝决定，BBpay 没法保证一定能通过。</p>
          </More>
        )}
      </div>

      {app && label && (
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-h">
            <h3>{app.shopName}</h3>
            <span className={`chip ${label.tone === "ok" ? "ok" : label.tone === "err" ? "bad" : label.tone === "info" ? "info" : "warn"}`}>{label.text}</span>
          </div>
          <div className="bind-body">
            <dl className="bind-info">
              <div><dt>开通产品</dt><dd>订单码支付{productLabel ? ` · ${productLabel}` : ""}</dd></div>
              <div><dt>经营类目</dt><dd>{categoryName(app.mccCode) ?? app.mccCode}</dd></div>
              <div><dt>支付宝账号</dt><dd className="mono">{/^2088\d{12}$/.test(app.account) ? maskAlipayUserId(app.account) : app.account}</dd></div>
              <div><dt>提交时间</dt><dd className="num">{fmt.format(new Date(app.createdAt))}</dd></div>
              {app.checkedAt && <div><dt>上次查询</dt><dd className="num">{fmt.format(new Date(app.checkedAt))}</dd></div>}
            </dl>

            {app.status === "MERCHANT_AUDITING" && (
              <p className="bind-lede">支付宝通常 1 个工作日内审核完。审核通过后我们会发邮件到 {m.email}，你也可以随时回来看。</p>
            )}
            {confirmQr && (
              <div className="bind-qr">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={confirmQr} width={220} height={220} alt="确认开通二维码" />
                <div className="bind-qr-text">
                  <h4>审核通过，用支付宝扫码确认</h4>
                  <ol>
                    <li>打开手机支付宝，扫这个二维码；</li>
                    <li>勾选协议，点「确认」；</li>
                    <li>回到这里点「刷新状态」，显示「已开通」就完成了。</li>
                  </ol>
                  <p className="bind-meta">
                    也可以在支付宝 App 首页搜「商家平台消息中心」找到待办。支付宝要求 15 天内确认。
                    在手机上看这个页面：<a href={app.confirmUrl!} target="_blank" rel="noopener noreferrer">直接打开确认页</a>
                  </p>
                </div>
              </div>
            )}
            {app.status === "MERCHANT_CONFIRM_SUCCESS" && (
              <div className="notice info">
                <b>已开通。</b>
                {binding
                  ? <>你已经绑定了收款账户，用正式 Key 下单时传 <code>channel=qr</code> 就能收款。</>
                  : <>还差一步：到 <Link href="/dashboard/alipay">收款账户</Link> 用支付宝扫码绑定，然后用正式 Key 下单（<code>channel=qr</code>）。</>}
                {app.productStatus === "restrictValid" && " 目前没有营业执照，额度是单笔 ≤ 2000 元、单日 ≤ 20000 元；以后有执照可以在支付宝商家平台补充提额。"}
              </div>
            )}
            {retry && (
              <div className="notice warn">
                {app.status === "MERCHANT_CONFIRM_TIME_OUT"
                  ? "15 天内没有在支付宝确认，申请已失效，请重新提交。"
                  : <>支付宝没有通过这次申请{app.rejectReason ? `：${app.rejectReason.replace(/[。.]$/, "")}。` : "。"}请按原因修改后在下面重新提交。</>}
                {" "}也可以 <a href={SELF_SIGN_URL} target="_blank" rel="noopener noreferrer">到商家平台自己签约</a>（营业执照选填）。
              </div>
            )}
            {inProgress && (
              <form action={refreshSignAction}>
                <button className="btn btn-line btn-sm" type="submit">刷新状态</button>
              </form>
            )}
          </div>
        </div>
      )}

      {canSubmit && (
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-h"><h3>{retry ? "重新提交" : "填写开通资料"}</h3></div>
          <div className="bind-body">
            <div className="g-cols">
              <div className="g-which sm">
                <b>先看看适不适合你</b>
                <ul>
                  <li><span>适合</span><span>网站没有 ICP 备案，但有真实的门店、工作室或办公室，拍得出门头照和店内照。</span></li>
                  <li><span>不适合</span><span>没有任何线下经营场所。照片拍不出来，支付宝的人工审核通不过，提交了也是白等。</span></li>
                  <li><span>网站已有 ICP 备案</span><span>开通「手机网站支付」和「电脑网站支付」更合适，到 <Link href="/dashboard/alipay#products">收款账户</Link> 看怎么开通。</span></li>
                </ul>
              </div>
              <div>
                <h5>提交前先准备好</h5>
                <Checklist items={AGENT_SIGN_PREPARE} />
              </div>
            </div>
            <div className="notice info" style={{ margin: 0 }}>
              订单码支付不需要网站 ICP 备案，费率 0.6%～1%（支付宝收取）。有营业执照不限额；个人没有执照时单笔 ≤ 2000 元、单日 ≤ 20000 元，长期有效。
              BBpay 不收开通费，也不经手你的钱。
            </div>
            <SignForm
              boundAccount={binding?.alipayUserId ? maskAlipayUserId(binding.alipayUserId) : null}
              defaultEmail={m.email}
              selfSignUrl={SELF_SIGN_URL}
              selfSignQr={selfSignQr}
              previous={retry ? app : null}
            />
          </div>
        </div>
      )}
    </>
  );
}
