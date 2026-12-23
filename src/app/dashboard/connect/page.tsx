import type { Metadata } from "next";
import Link from "next/link";
import { requireMerchant } from "@/lib/merchants/session";
import { alipayFor } from "@/lib/alipay/client";
import { getBinding, getSignStatus } from "@/lib/merchants/alipay-auth";
import { noneSigned } from "@/lib/alipay/sign-status-rules";
import { AI_PROMPT } from "@/app/docs/samples";
import { CopyButton } from "../CopyButton";

export const metadata: Metadata = { title: "怎么接入 · BBpay" };

/**
 * 怎么接入 /dashboard/connect：按「你的网站是怎么来的」分三条路，每条路几步写清楚，再指到对应的页面。
 * 密钥、到账通知、易支付这些页面本身偏技术，商户先到这里选路。
 */
export default async function ConnectPage() {
  const m = await requireMerchant();
  const liveOn = alipayFor("live") !== null;
  const [binding, sign] = await Promise.all([getBinding(m.id), getSignStatus(m.id).catch(() => null)]);
  // 正式收款还差哪几件事
  const missing: { href: string; label: string }[] = [];
  if (!binding) missing.push({ href: "/dashboard/alipay", label: "绑定支付宝" });
  if (binding && noneSigned(sign?.items)) missing.push({ href: "/dashboard/alipay#products", label: "向支付宝开通收款产品" });
  if (m.trial) missing.push({ href: "/dashboard/account", label: "付第一个月月费" });

  return (
    <>
      <div className="topbar">
        <div>
          <h1>怎么接入</h1>
          <div className="sub">让买家在你的网站上点「付款」时，能跳到支付宝付钱。看你的网站是怎么来的，选下面一种。</div>
        </div>
      </div>

      {liveOn && missing.length > 0 && (
        <div className="notice info">
          <b>正式收款还差：</b>
          {missing.map((x, n) => <span key={x.href}>{n > 0 && "、"}<Link href={x.href}>{x.label}</Link></span>)}。
          这些没办完也可以先用<b>测试模式</b>把网站接好：不花钱，也不会真的扣款。
        </div>
      )}

      <div className="g-pick">
        <section className="pick" id="epay">
          <div className="pick-h">
            <span className="pick-n">A</span>
            <div>
              <h3>我的网站用的是现成的系统</h3>
              <p>new-api、sub2api、独角数卡、V2Board 这类自带「易支付」充值的系统。</p>
            </div>
            <span className="chip ok">不用写代码</span>
          </div>
          <ol className="g-steps">
            <li><b>到「易支付」页点「开通」</b><span>会得到 3 个值：网关地址、商户 ID、商户密钥。</span></li>
            <li><b>打开你那个系统的管理后台，找到支付设置里的「易支付」，把 3 个值粘贴进去，保存</b><span>每个值填在哪一格，接入教程里按系统一个个列好了。</span></li>
            <li><b>在你的网站上发起一笔充值</b><span>能跳到支付宝的付款页面，就接好了。</span></li>
          </ol>
          <div className="g-actions">
            <Link className="btn btn-primary btn-sm" href="/dashboard/epay">去拿这 3 个值 →</Link>
            <Link className="btn btn-line btn-sm" href="/guide/epay" target="_blank">每个值填在哪：看接入教程 ↗</Link>
          </div>
        </section>

        <section className="pick" id="ai">
          <div className="pick-h">
            <span className="pick-n">B</span>
            <div>
              <h3>我的网站是用 AI 做的</h3>
              <p>用 Cursor、Claude Code 这类 AI 编程工具做出来的网站。</p>
            </div>
            <span className="chip ok">复制一段话给 AI</span>
          </div>
          <ol className="g-steps">
            <li>
              <b>到「API 密钥」页创建一个密钥，复制下来</b>
              <span>密钥只显示一次。它相当于你网站找 BBpay 收款用的通行证，不要发给别人。</span>
            </li>
            <li>
              <b>把下面这段话原样发给你的 AI</b>
              <div className="pick-prompt">
                <pre className="codeblock">{AI_PROMPT}</pre>
                <span className="copy-inline"><CopyButton text={AI_PROMPT} /></span>
              </div>
            </li>
            <li>
              <b>AI 写完会让你填两个值</b>
              <span>
                <code>BBPAY_KEY</code> 填第 1 步的密钥。<code>BBPAY_WEBHOOK_SECRET</code> 在「到账通知」页拿：
                先把 AI 告诉你的通知地址填进去保存，页面上就会出现这个密钥。
              </span>
            </li>
            <li><b>重新发布网站，自己点一次付款</b><span>能跳到支付宝的付款页面，就接好了。</span></li>
          </ol>
          <div className="g-actions">
            <Link className="btn btn-primary btn-sm" href="/dashboard/keys">去创建密钥 →</Link>
            <Link className="btn btn-line btn-sm" href="/dashboard/webhook">去设置到账通知</Link>
          </div>
        </section>

        <section className="pick" id="code">
          <div className="pick-h">
            <span className="pick-n">C</span>
            <div>
              <h3>我自己会写代码，或者有人帮我写</h3>
              <p>把下面三样交给写代码的人就行。</p>
            </div>
            <span className="chip info">几行代码</span>
          </div>
          <ol className="g-steps">
            <li><b>开发文档</b><span>下单、查单、退款、到账通知的接口说明和示例代码。</span></li>
            <li><b>一个 API 密钥</b><span>先用测试密钥调通，再换成正式密钥。</span></li>
            <li><b>到账通知的地址和签名密钥</b><span>买家付完钱，BBpay 通知你的网站自动发货。</span></li>
          </ol>
          <div className="g-actions">
            <Link className="btn btn-primary btn-sm" href="/docs" target="_blank">打开开发文档 ↗</Link>
            <Link className="btn btn-line btn-sm" href="/dashboard/keys">API 密钥</Link>
            <Link className="btn btn-line btn-sm" href="/dashboard/webhook">到账通知</Link>
          </div>
        </section>

        <section className="pick muted">
          <div className="pick-h">
            <span className="pick-n">?</span>
            <div>
              <h3>我还没有网站</h3>
              <p>BBpay 是给网站收款用的，要先有一个能卖东西的网站。有了网站再回来做这一步；前面的绑定支付宝、开通收款产品可以先办好。</p>
            </div>
          </div>
        </section>
      </div>

      <div className="panel" style={{ marginTop: 16 }} id="modes">
        <div className="panel-h"><h3>测试模式和正式模式，有什么不一样？</h3></div>
        <div className="tbl-wrap">
          <table className="g-table">
            <thead><tr><th></th><th>测试模式</th><th>正式模式</th></tr></thead>
            <tbody>
              <tr><td>里面的钱</td><td>假钱，不会真的扣款</td><td>真钱，直接进你的支付宝</td></tr>
              <tr><td>用来干什么</td><td>检查网站有没有接对</td><td>真正收款</td></tr>
              <tr><td>用哪种密钥</td><td><span className="mono">bbp_test_</span> 开头</td><td><span className="mono">bbp_live_</span> 开头</td></tr>
              <tr><td>要先办什么</td><td>什么都不用，注册了就能用</td><td>绑定支付宝、开通收款产品、付月费</td></tr>
              <tr>
                <td>容易踩的坑</td>
                <td>拿真的支付宝去付测试订单会提示无效，这是正常的。能跳到支付宝的测试收银台，就说明接对了</td>
                <td>自己试付要用另一个支付宝账号，支付宝不允许自己付给自己</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
