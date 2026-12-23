import Link from "next/link";
import { Logo } from "./Logo";
import { CONTACT_EMAIL, CONTRACTING_ENTITY, OPERATOR } from "@/lib/legal";

const COLS: { h: string; links: [string, string][] }[] = [
  {
    h: "产品",
    links: [
      ["订单码支付", "/#products"],
      ["手机网站支付 H5", "/#products"],
      ["电脑网站支付", "/#products"],
      ["易支付兼容", "/guide/epay"],
      ["价格", "/#pricing"],
    ],
  },
  {
    h: "开发者",
    links: [
      ["API 文档", "/docs"],
      ["Webhook", "/docs#webhook"],
      ["测试环境", "/docs#sandbox"],
      ["llms.txt", "/llms.txt"],
    ],
  },
  {
    h: "帮助",
    links: [
      ["开通指南", "/guide"],
      ["new-api / sub2api 接入", "/guide/epay"],
      ["常见问题", "/#faq"],
      ["商户登录", "/login"],
    ],
  },
  {
    h: "公司",
    links: [
      ["服务协议", "/terms"],
      ["隐私政策", "/privacy"],
      ["联系我们", `mailto:${CONTACT_EMAIL}`],
    ],
  },
];

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="sf">
      <div className="wrap">
        <div className="sf-top">
          <div className="sf-brand">
            <Logo />
            <p>给你的网站接上支付宝，扫码、手机、电脑都能收。</p>
            <ul className="sf-facts">
              <li><Dot />支付宝第三方应用，商户授权后代调用接口</li>
              <li><Dot />买家付款由支付宝直接结算到商户账户，BBpay 不经手资金</li>
            </ul>
          </div>
          <div className="sf-contact">
            <h5>联系我们</h5>
            <a className="sf-mail" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
            <p>开通、接入、账单和投诉都可以写信，真人回复，通常当天。</p>
            <Link className="sf-start" href="/signup">开通收款<span aria-hidden="true">→</span></Link>
          </div>
        </div>
        <nav className="sf-cols" aria-label="网站导航">
          {COLS.map((c) => (
            <div key={c.h}>
              <h5>{c.h}</h5>
              <ul>
                {c.links.map(([t, href]) =>
                  <li key={t}>{href.startsWith("/") && !href.endsWith(".txt") ? <Link href={href}>{t}</Link> : <a href={href}>{t}</a>}</li>,
                )}
              </ul>
            </div>
          ))}
        </nav>
        <div className="sf-legal">
          <div>
            <p>© {year} BBpay · 由 {OPERATOR} 运营</p>
            {CONTRACTING_ENTITY !== OPERATOR && <p>中国境内签约主体：{CONTRACTING_ENTITY}</p>}
          </div>
          <div>
            <p>支付服务由支付宝（中国）网络技术有限公司提供</p>
            <p><Link href="/terms">服务协议</Link><i aria-hidden="true">·</i><Link href="/privacy">隐私政策</Link><i aria-hidden="true">·</i><a href={`mailto:${CONTACT_EMAIL}`}>投诉与反馈</a></p>
          </div>
        </div>
      </div>
    </footer>
  );
}

function Dot() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
