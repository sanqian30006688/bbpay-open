import type { Metadata } from "next";
import Link from "next/link";
import { requireMerchant } from "@/lib/merchants/session";
import { BIND_FAQ, BIND_PREPARE, BIND_STEPS, FAILURES, PRODUCT_GUIDES, WHICH_PRODUCT } from "@/lib/alipay/setup-guide";
import { PLAN_LABEL, PLAN_PRICE } from "@/lib/admin/access";
import { GRACE_DAYS } from "@/lib/billing/rules";
import { CONTACT_EMAIL, CONTRACTING_ENTITY, OPERATOR } from "@/lib/legal";
import { ProductManual } from "../alipay/ProductCard";
import { HashOpen } from "../alipay/Refresh";
import { Checklist, FailureList, More, Steps, Trust } from "../guide";

export const metadata: Metadata = { title: "操作指引 · BBpay" };

const TOC = [
  ["#steps", "一共几步"],
  ["#bind", "绑定支付宝"],
  ["#sign", "开通收款产品"],
  ["#pay", "月费"],
  ["#connect", "接到网站"],
  ["#failures", "常见报错"],
  ["#trust", "放心用"],
] as const;

/** 操作指引 /dashboard/help：从注册到收到第一笔钱，每一步怎么做；常见报错对照；怎么找到真人。 */
export default async function HelpPage() {
  await requireMerchant();
  return (
    <>
      <HashOpen />
      <div className="topbar">
        <div>
          <h1>操作指引</h1>
          <div className="sub">从注册到收到第一笔钱，每一步怎么做。卡在哪一步，就看哪一步。</div>
        </div>
      </div>

      <nav className="g-toc" aria-label="本页目录">
        {TOC.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
      </nav>

      <div className="panel" id="steps">
        <div className="panel-h"><h3>从头到尾一共 5 步</h3></div>
        <ol className="g-steps">
          <li><b>绑定你的支付宝</b><span>用手机支付宝扫一次码，约 1 分钟。在「收款账户」页做。</span></li>
          <li><b>向支付宝开通一种收款产品</b><span>向支付宝提交申请，支付宝审核，一般 1 个工作日。这一步最容易卡住，下面有详细说明。</span></li>
          <li><b>付第一个月月费</b><span>支付宝那边开通好了再付，不会白付。用兑换码开通的账号没有这一步。</span></li>
          <li><b>把收款接到你的网站</b><span>现成系统填 3 个值；AI 做的网站复制一段话给 AI；也可以自己写代码。</span></li>
          <li><b>试付一笔</b><span>用另一个支付宝账号在你的网站上真的付一次钱，确认钱进了你的支付宝。</span></li>
        </ol>
        <div className="g-actions">
          <Link className="btn btn-primary btn-sm" href="/dashboard">看我做到哪一步了 →</Link>
        </div>
      </div>

      <div className="panel" id="bind" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>第 1 步：绑定支付宝</h3><Link className="btn btn-line btn-sm" href="/dashboard/alipay">去绑定</Link></div>
        <div className="g-cols">
          <div>
            <h5>照着做，共 {BIND_STEPS.length} 步</h5>
            <Steps items={BIND_STEPS} />
          </div>
          <div>
            <h5>要准备什么</h5>
            <Checklist items={BIND_PREPARE} />
          </div>
        </div>
        <div className="g-faq" style={{ marginTop: 16 }}>
          {BIND_FAQ.map((f) => <More key={f.q} title={f.q}><p>{f.a}</p></More>)}
        </div>
      </div>

      <div className="panel" id="sign" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>第 2 步：开通收款产品</h3><Link className="btn btn-line btn-sm" href="/dashboard/alipay#products">看我的开通状态</Link></div>
        <div className="bind-body">
          <p className="lede">
            绑定只是让 BBpay 认得你的支付宝。能不能收钱、能收多少，由支付宝决定：你要向支付宝申请开通一种「收款产品」，支付宝审核通过才行。
            BBpay 不能替你过审核，但会告诉你要准备什么、被驳回了怎么改。
          </p>
          <div className="g-which">
            <b>我该开通哪个？</b>
            <ul>
              {WHICH_PRODUCT.map((w, n) => (
                <li key={w.when}>
                  <span>{w.when}</span>
                  {n === 0 ? <a href="#sign-wap">{w.pick} ↓</a> : n === 1 ? <a href="#sign-qr">{w.pick} ↓</a> : <span>{w.pick}，办法见 <Link href="/guide#prepare">开通指南</Link></span>}
                </li>
              ))}
            </ul>
          </div>
          <div className="g-faq">
            <ProductManual guide={PRODUCT_GUIDES.wap} />
            <ProductManual guide={PRODUCT_GUIDES.page} />
            <ProductManual guide={PRODUCT_GUIDES.qr} />
          </div>
          <p className="g-note">
            开通用的支付宝账号，必须和绑定到 BBpay 的是同一个。开通以后回到「收款账户」页，点「重新向支付宝查询」，状态就会更新。
          </p>
        </div>
      </div>

      <div className="panel" id="pay" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>第 3 步：月费</h3><Link className="btn btn-line btn-sm" href="/dashboard/account">账号与续费</Link></div>
        <dl className="g-qa">
          <div><dt>什么时候付</dt><dd>支付宝那边至少开通了一种收款产品以后再付。没开通就付，钱付了也收不了款，所以后台会提醒你先别付。</dd></div>
          <div><dt>多少钱</dt><dd>{PLAN_LABEL.basic} ¥{PLAN_PRICE.basic} / 月，{PLAN_LABEL.pro} ¥{PLAN_PRICE.pro} / 月。有活动时以「账号与续费」页显示的为准。</dd></div>
          <div><dt>怎么付</dt><dd>在「账号与续费」页点付款按钮。按月付，不会自动扣款。</dd></div>
          <div><dt>不续费会怎样</dt><dd>到期后有 {GRACE_DAYS} 天宽限期，之后暂停下单。已经收到的钱都在你自己的支付宝里，不受影响。续费后立即恢复。</dd></div>
          <div><dt>BBpay 还收别的钱吗</dt><dd>不收。不抽成，不收开通费。交易手续费是支付宝收的，和 BBpay 无关。</dd></div>
        </dl>
      </div>

      <div className="panel" id="connect" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>第 4、5 步：接到网站，试付一笔</h3><Link className="btn btn-line btn-sm" href="/dashboard/connect">怎么接入</Link></div>
        <ol className="g-steps">
          <li><b>到「怎么接入」页，按你的网站是怎么来的选一种接法</b><span>现成系统（new-api、sub2api、独角数卡等）填 3 个值，不用写代码；AI 做的网站复制一段话给 AI。</span></li>
          <li><b>接好以后，用另一个支付宝账号在你的网站上真的付一笔小额</b><span>支付宝不允许自己付给自己，所以要用家人或朋友的支付宝。</span></li>
          <li><b>回到「订单」页，看到这一笔是「已付款」，你的支付宝也收到了钱</b><span>到这里就全部完成了。</span></li>
        </ol>
      </div>

      <div className="panel" id="failures" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>常见报错：看到了什么，该怎么办</h3></div>
        <FailureList items={FAILURES} />
      </div>

      <div className="panel" id="trust" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>放心用</h3></div>
        <Trust />
        <dl className="g-qa" style={{ marginTop: 16 }}>
          <div><dt>BBpay 是谁</dt><dd>BBpay 是支付宝的服务商，由 {OPERATOR} 运营，中国境内的签约主体是{CONTRACTING_ENTITY}。详见 <Link href="/terms" target="_blank">服务协议</Link>。</dd></div>
          <div><dt>为什么还要支付宝审核</dt><dd>收款能力是支付宝直接给你的，钱也直接进你自己的支付宝，所以由支付宝审核你的资料。BBpay 负责下单、对账、到账通知这些技术活。</dd></div>
          <div><dt>怎么找到真人</dt><dd>把卡住的那一页截图，发到 <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>，写上你注册用的邮箱。我们会回邮件帮你看。</dd></div>
        </dl>
      </div>
    </>
  );
}
