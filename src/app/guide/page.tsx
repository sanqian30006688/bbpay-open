import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/site/SiteNav";
import { DocSpy } from "@/components/site/DocSpy";
import { SiteFooter } from "@/components/SiteFooter";
import { Checker } from "./Checker";
import { ALIPAY_LINKS } from "@/lib/alipay/setup-guide";
import { PUBLIC_SITE_HOST } from "@/lib/public-url";

export const metadata: Metadata = {
  title: "开通支付宝收款指南 · BBpay",
  description:
    "用 BBpay 收款前，你的支付宝需要先签约收款产品。手机网站支付、电脑网站支付、订单码支付各要什么条件，没有营业执照或 ICP 备案怎么办，一分钟自查。",
};

const GUIDE_LINKS = [
  { href: "/", label: "首页" },
  { href: "/#pricing", label: "价格" },
  { href: "/docs", label: "文档" },
];

const TOC = [
  { id: "why", label: "BBpay 做什么" },
  { id: "check", label: "一分钟自查" },
  { id: "products", label: "收款产品对照" },
  { id: "limits", label: "额度和期限" },
  { id: "prepare", label: "怎么准备资料" },
  { id: "connect", label: "签约后接入 BBpay" },
  { id: "faq", label: "常见误区" },
];

// 支付宝那边的链接和商户后台的操作指引共用一份，免得两边对不上
const SIGN = ALIPAY_LINKS;
const RULES_URL = ALIPAY_LINKS.rules;

/** 开通指南 /guide：给商户讲清楚「先在支付宝签约收款产品，再授权 BBpay」，以及各产品的门槛。 */
export default function GuidePage() {
  return (
    <>
      <SiteNav tone="light" tag="开通指南" links={GUIDE_LINKS} />
      <DocSpy />

      <div className="wrap doc-shell">
        <nav className="doc-toc" aria-label="目录">
          <ul>
            {TOC.map((t) => (
              <li key={t.id}><a href={`#${t.id}`}>{t.label}</a></li>
            ))}
          </ul>
        </nav>

        <article className="doc gd">
          <h1>先开通支付宝收款，再接入 BBpay</h1>
          <p className="doc-lede">
            BBpay 不能替你开通收款功能。收款能力是支付宝直接签给你的，钱也直接进你自己的支付宝。
            你在支付宝签约好收款产品、授权给 BBpay 之后，BBpay 负责下单、验签、通知这些接口工作。
          </p>

          <section id="why">
            <h2>BBpay 做什么，不做什么</h2>
            <ol className="gd-flow" aria-label="开通流程">
              <li><span>1</span><b>你签约</b><small>在支付宝商家平台签约收款产品，提交营业执照、网站或门店资料</small></li>
              <li><span>2</span><b>你授权</b><small>在 BBpay 后台用支付宝扫码，授权 BBpay 代你调用接口</small></li>
              <li><span>3</span><b>BBpay 接入</b><small>你的网站调 BBpay 的 API 下单，买家付的钱直接进你的支付宝</small></li>
            </ol>
            <div className="gd-two">
              <div className="gd-can">
                <h3>BBpay 帮你做</h3>
                <ul>
                  <li>收银台下单、二维码生成</li>
                  <li>签名、验签、支付宝异步通知</li>
                  <li>Webhook 通知你的网站、订单查询、退款</li>
                  <li>告诉你缺哪项资料，怎么补</li>
                </ul>
              </div>
              <div className="gd-cant">
                <h3>BBpay 做不了</h3>
                <ul>
                  <li>替你签约支付宝产品、替你过审核</li>
                  <li>替你办营业执照、ICP 备案</li>
                  <li>用 BBpay 的账户替你代收再转给你（这属于违规「二清」）</li>
                  <li>提高支付宝给你的额度</li>
                </ul>
              </div>
            </div>
          </section>

          <section id="check">
            <h2>一分钟自查</h2>
            <p>回答三个问题，看看你现在能签哪些产品、能收多少钱、下一步做什么。</p>
            <Checker />
            <p className="doc-small">结果按支付宝公开规则推算，实际以支付宝签约页面和审核结果为准。</p>
          </section>

          <section id="products">
            <h2>收款产品对照</h2>
            <p>
              BBpay 目前支持下面三种支付宝产品，签约其中任意一种就能接入。手机上付款的买家最多，
              <b>条件允许时优先签手机网站支付</b>。
            </p>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead>
                  <tr><th>产品</th><th>买家怎么付</th><th>谁能签</th><th>主要条件</th><th>BBpay 下单</th></tr>
                </thead>
                <tbody>
                  <tr>
                    <td><a href={SIGN.wap} target="_blank" rel="noopener noreferrer">手机网站支付</a></td>
                    <td>手机浏览器里跳转支付宝 App 付款</td>
                    <td>企业、个体户、个人</td>
                    <td>网站能访问、有完整商品和价格；ICP 备案且主体与支付宝账号一致</td>
                    <td><code>channel=wap</code></td>
                  </tr>
                  <tr>
                    <td><a href={SIGN.page} target="_blank" rel="noopener noreferrer">电脑网站支付</a></td>
                    <td>电脑上扫码或登录支付宝付款</td>
                    <td>企业、个体户、个人</td>
                    <td>同上</td>
                    <td><code>channel=page</code></td>
                  </tr>
                  <tr>
                    <td><a href={SIGN.qr} target="_blank" rel="noopener noreferrer">订单码支付</a></td>
                    <td>一单一码，手机打开链接跳支付宝，电脑上扫码</td>
                    <td>企业、个体户、个人</td>
                    <td>真实线下门店：招牌照、内景照、店名、经营地址；<b>不需要 ICP 备案</b></td>
                    <td><code>channel=qr</code></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ul className="doc-list">
              <li>
                <b>当面付</b>：现在主要是商家扫顾客付款码（付款码支付），网站上用不了。部分商家的当面付合约包含扫码支付，
                也可以直接试 <code>channel=qr</code>；提示未签约时，再签「订单码支付」，两者要的资料一样。
              </li>
              <li><b>即刻收</b>：支付宝给个人创作者的收款方式，实名支付宝即可。BBpay 正在接入，暂未开放。</li>
              <li><b>小程序 JSAPI 支付、APP 支付</b>：只能在支付宝小程序或你自己的 App 里拉起，网站用不了，BBpay 暂不支持。</li>
              <li>费率由支付宝收取：网站支付和订单码支付一般 0.6%，游戏等特殊行业 1%，以签约页面为准。BBpay 只收月费，不抽交易手续费。</li>
            </ul>
          </section>

          <section id="limits">
            <h2>额度和期限</h2>
            <p>资料不全时支付宝也能让你先签约，但会限额，有的只给 30 天。下表摘自支付宝《支付产品额度规则》。</p>
            <h3>手机网站支付、电脑网站支付</h3>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>你的情况</th><th>额度</th><th>期限</th></tr></thead>
                <tbody>
                  <tr><td>网站已上线（有 ICP 备案）+ 营业执照</td><td>不限额</td><td>长期</td></tr>
                  <tr><td>网站已上线（有 ICP 备案），没有营业执照</td><td>单笔 ≤ 50 元，单日 ≤ 1000 元</td><td>长期</td></tr>
                  <tr><td>没有 ICP 备案（用 demo 截图申请）+ 营业执照</td><td>单笔 ≤ 2000 元，单日 ≤ 20000 元</td><td className="gd-warn">30 天，到期不补全就停用</td></tr>
                  <tr><td>没有 ICP 备案，也没有营业执照</td><td>单笔 ≤ 50 元，单日 ≤ 1000 元</td><td className="gd-warn">30 天，到期不补全就停用</td></tr>
                </tbody>
              </table>
            </div>
            <h3>订单码支付、当面付</h3>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>你的情况</th><th>额度</th><th>期限</th></tr></thead>
                <tbody>
                  <tr><td>店铺信息 + 营业执照都通过</td><td>不限额</td><td>长期</td></tr>
                  <tr><td>店铺信息通过，没有营业执照</td><td>单笔 ≤ 2000 元，单日 ≤ 20000 元</td><td>长期</td></tr>
                  <tr><td>店铺信息不完整</td><td>单笔 ≤ 2000 元，单日 ≤ 20000 元</td><td className="gd-warn">30 天，到期不补全就停用</td></tr>
                </tbody>
              </table>
            </div>
            <div className="doc-note">
              <b>30 天试用只适合先把接入跑通。</b>没有 ICP 备案的网站支付到期会停用，买家会付不了款。
              正式上线前，请把备案或营业执照补齐。
            </div>
          </section>

          <section id="prepare">
            <h2>怎么准备资料</h2>
            <h3>支付宝账号</h3>
            <p>
              用于收款的支付宝账号必须实名认证。企业用企业支付宝账号；个体户的支付宝账号名称要和营业执照一致；
              个人账号办好个体工商户营业执照后，可以在支付宝里升级为个体工商户。
            </p>
            <h3>营业执照</h3>
            <p>
              有营业执照才能拿到不限额度。个人最容易的是办<b>个体工商户</b>营业执照：在经营地的市场监督管理部门办理，
              多数地区可以在当地政务服务网上申请，需要填写经营场所地址。具体材料和时长以当地要求为准。
            </p>
            <h3>ICP 备案</h3>
            <ul className="doc-list">
              <li>网站支付要求网站有 ICP 备案，且<b>备案主体和支付宝账号主体一致</b>（不一致要上传授权函）。</li>
              <li>备案通过云服务商（阿里云、腾讯云等）的备案系统提交，网站需要部署在中国大陆的服务器上，海外服务器无法备案。通常 1 至 3 周。</li>
              <li>个人备案的网站一般不允许做经营性内容，卖东西建议用个体户或企业主体备案，以云服务商的审核要求为准。</li>
              <li>可以在 <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">工信部备案查询</a> 输入域名，查看备案主体（主办单位名称）。</li>
            </ul>
            <h3>门店资料（订单码支付、当面付）</h3>
            <p>
              需要店铺名称、实际经营地址、店铺招牌照片和店内照片。请提交真实的经营资料，支付宝会审核，
              虚假资料可能导致收款被冻结或合约被清退。
            </p>
            <h3>去哪里签约</h3>
            <p>
              登录 <a href="https://b.alipay.com" target="_blank" rel="noopener noreferrer">支付宝商家平台 b.alipay.com</a> →「产品中心」，
              找到对应产品点「立即开通」。直达链接：
              <a href={SIGN.wap} target="_blank" rel="noopener noreferrer">手机网站支付</a>、
              <a href={SIGN.page} target="_blank" rel="noopener noreferrer">电脑网站支付</a>、
              <a href={SIGN.qr} target="_blank" rel="noopener noreferrer">订单码支付</a>。
              审核进度在 <a href={SIGN.status} target="_blank" rel="noopener noreferrer">产品开通情况</a> 查看。
            </p>
            <p>
              <b>订单码支付可以让 BBpay 代你开通：</b>登录后台，进入「收款账户」→「让 BBpay 帮你开通订单码支付」，
              填店铺资料、传门头照和店内照，BBpay 替你提交给支付宝；审核通过后在支付宝 App 里确认一下就开通了，不用自己操作商家平台。
            </p>
          </section>

          <section id="connect">
            <h2>签约后接入 BBpay</h2>
            <ol className="doc-steps">
              <li>在 <Link href="/signup">{PUBLIC_SITE_HOST}</Link> 免费注册。后台首页会一步步告诉你现在该做什么；想先试试，可以用测试 Key 把下单和 Webhook 跑通（测试环境不需要签约）。</li>
              <li>到后台 <Link href="/dashboard/alipay">收款账户</Link> 生成二维码，用收款的支付宝扫码授权。授权后，后台会显示每个收款产品在支付宝那边的开通状态，没通过的会告诉你怎么改。</li>
              <li>产品签约通过后，付第一个月月费，新建正式 Key，按你签约的产品选 <code>channel</code>：手机网站支付用 <code>wap</code>，电脑网站支付用 <code>page</code>，订单码支付用 <code>qr</code>。</li>
            </ol>
            <p>
              没签约也能授权，但买家打开收银台会看到「用户权限不足」。之后再签约新产品，签完重新下单即可，不用重新授权。
              接口细节见 <Link href="/docs">开发者文档</Link>。
            </p>
            <p>
              站点用的是 new-api、sub2api、独角数卡？不用写代码，在原来的易支付设置里填三个值就行，
              见 <Link href="/guide/epay">new-api / sub2api 接入教程</Link>。
            </p>
          </section>

          <section id="faq">
            <h2>常见误区</h2>
            <dl className="gd-faq">
              <dt>付了 BBpay 月费，就能直接收款了吗？</dt>
              <dd>不能。月费买的是 BBpay 的接口服务。能不能收款、收多少，取决于你在支付宝签约的产品和提交的资料。所以注册是免费的：先授权支付宝、把产品签约好，确定能收款了再付第一个月。</dd>
              <dt>BBpay 能帮我开通支付宝收款吗？</dt>
              <dd>
                订单码支付可以：在后台填店铺资料、上传真实的门头照和店内照，BBpay 替你提交给支付宝，审核通过后由你本人在支付宝 App 里确认。
                手机网站支付和电脑网站支付要你自己在支付宝商家平台申请。不管哪种，通不通过都由支付宝审核决定，BBpay 不能保证，也不能代替你本人确认。
              </dd>
              <dt>没有 ICP 备案，30 天试用到期后怎么办？</dt>
              <dd>到期不补全备案，支付宝会停用这个产品。可以改签不需要备案的订单码支付（需真实门店），或尽快完成备案。</dd>
              <dt>能不能先用 BBpay 的账户收款，再转给我？</dt>
              <dd>不能。替别人代收再转账属于「二清」，不合规。BBpay 只代你调用接口，钱始终由支付宝直接结算到你的账户。</dd>
              <dt>在海外，没有中国大陆的营业执照和备案，怎么办？</dt>
              <dd>支付宝这几款产品都面向中国大陆主体。可以先用测试 Key 完成接入，同时关注即刻收的上线进度。</dd>
            </dl>
          </section>

          <p className="doc-small">
            规则来源：支付宝 <a href={RULES_URL} target="_blank" rel="noopener noreferrer">《支付产品额度规则》</a>
            和各产品介绍页，核对于 2026-11-06。支付宝随时可能调整，以签约页面为准。
          </p>
        </article>
      </div>
      <SiteFooter />
    </>
  );
}
