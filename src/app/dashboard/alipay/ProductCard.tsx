import Link from "next/link";
import { SIGN_STATE_LABEL, signLimited, type ProductSignStatus, type SignState } from "@/lib/alipay/sign-status-rules";
import { ALIPAY_HOTLINE, ALIPAY_LINKS, STATE_ADVICE, type ProductGuide } from "@/lib/alipay/setup-guide";
import { CONTACT_EMAIL } from "@/lib/legal";
import { Checklist, More, Steps } from "../guide";

export const STATE_CHIP: Record<SignState, string> = {
  signed: "ok", none: "warn", invalid: "bad", pending: "info", confirm: "info", rejected: "bad", unknown: "info",
};

const OPEN_PAGE = "/dashboard/alipay/open";

function Ext({ href, children, primary = false }: { href: string; children: React.ReactNode; primary?: boolean }) {
  return (
    <a className={`btn ${primary ? "btn-primary" : "btn-line"} btn-sm`} href={href} target="_blank" rel="noopener noreferrer">
      {children} ↗
    </a>
  );
}

function Limits({ guide }: { guide: ProductGuide }) {
  return (
    <div className="tbl-wrap">
      <table className="g-table">
        <thead><tr><th>你的情况</th><th>能收多少钱</th></tr></thead>
        <tbody>
          {guide.limits.map((l) => <tr key={l.when}><td>{l.when}</td><td>{l.limit}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

/** 让 BBpay 代提交（只有订单码支付有）。 */
function AgentCallout({ again = false }: { again?: boolean }) {
  return (
    <div className="g-callout">
      <div>
        <b>最省事的办法：让 BBpay 帮你提交</b>
        <p>不用登录支付宝商家平台。在 BBpay 填店铺资料、传两张照片，我们替你交给支付宝审核。不收费。</p>
      </div>
      <Link className="btn btn-primary btn-sm" href={OPEN_PAGE}>{again ? "让 BBpay 帮我重新提交" : "让 BBpay 帮我提交"} →</Link>
    </div>
  );
}

/** 没开通：要准备什么、怎么开通、能收多少钱。 */
function HowToOpen({ guide }: { guide: ProductGuide }) {
  const qr = guide.channel === "qr";
  return (
    <More title="怎么开通？一步步照着做">
      <h5>要准备什么</h5>
      <Checklist items={guide.prepare} />
      {qr && (
        <p className="g-warn">
          没有真实的经营场所，就不要申请这个产品。不要用网上的图或别人的照片，支付宝查出来会拒绝，还可能影响你的支付宝账号。
        </p>
      )}
      {qr && <AgentCallout />}
      <h5>{qr ? "也可以自己到支付宝开通" : `到支付宝开通，共 ${guide.steps.length} 步`}</h5>
      <Steps items={guide.steps} />
      <div className="g-actions">
        <Ext href={guide.url} primary={!qr}>打开支付宝「{guide.name}」开通页面</Ext>
        <Ext href={ALIPAY_LINKS.status}>看审核进度</Ext>
      </div>
      <h5>开通以后能收多少钱</h5>
      <Limits guide={guide} />
    </More>
  );
}

/** 审核没通过：看原因 → 改 → 重新提交。 */
function HowToFix({ guide }: { guide: ProductGuide }) {
  const qr = guide.channel === "qr";
  return (
    <>
      <ol className="g-steps">
        <li>
          <b>先看支付宝说的原因</b>
          <span>支付宝会发短信和邮件告诉你为什么没通过。也可以到支付宝商家平台的「产品开通情况」页面看。</span>
          <div className="g-actions"><Ext href={ALIPAY_LINKS.status}>打开「产品开通情况」</Ext></div>
        </li>
        <li>
          <b>对照下面几条，把资料改好</b>
          <ul className="g-fix">
            {guide.rejects.map((r) => <li key={r.why}><b>{r.why}</b>{r.fix}</li>)}
          </ul>
        </li>
        <li>
          <b>重新提交</b>
          <span>可以提交很多次，不收费。</span>
          <div className="g-actions">
            {qr && <Link className="btn btn-primary btn-sm" href={OPEN_PAGE}>让 BBpay 帮我重新提交 →</Link>}
            <Ext href={guide.url} primary={!qr}>{qr ? "自己到支付宝重新提交" : "到支付宝重新提交"}</Ext>
          </div>
        </li>
        <li>
          <b>提交后回到这一页，点上面的「重新向支付宝查询」</b>
          <span>状态会先变成「支付宝审核中」，通过后变成「已开通」。</span>
        </li>
      </ol>
      <p className="g-note">
        改了还是不通过？打支付宝客服电话 <b>{ALIPAY_HOTLINE}</b> 问清楚原因，这是支付宝官方给商家的咨询电话。
        或者把支付宝给的原因截图发到 <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>，我们帮你看怎么改。
        {qr ? " 如果你的网站有 ICP 备案，也可以改开通上面的「手机网站支付」。" : " 网站没有 ICP 备案的话，可以改开通下面的「订单码支付」，它不需要备案。"}
      </p>
      <More title="重新对一遍：要准备什么">
        <Checklist items={guide.prepare} />
      </More>
    </>
  );
}

/**
 * 一个收款产品的卡片：是什么、现在什么状态、该做什么。
 * preview = 还没绑定支付宝，查不到状态：只介绍产品，让商户先看看要准备什么。
 */
export function ProductCard({ item, guide, preview = false }: { item: ProductSignStatus; guide: ProductGuide; preview?: boolean }) {
  const advice = STATE_ADVICE[item.state];
  const qr = guide.channel === "qr";
  const facts = (
    <dl className="prod-facts">
      <div><dt>买家怎么付</dt><dd>{guide.buyer}</dd></div>
      <div><dt>适合谁</dt><dd>{guide.fit}</dd></div>
    </dl>
  );
  if (preview) {
    return (
      <section className="prod" id={guide.channel}>
        <div className="prod-h">
          <h4>{guide.name}</h4>
          <span className="chip info">绑定后显示状态</span>
        </div>
        {facts}
        <HowToOpen guide={guide} />
      </section>
    );
  }
  return (
    <section className={`prod ${item.state}`} id={guide.channel}>
      <div className="prod-h">
        <h4>{guide.name}</h4>
        <span className={`chip ${STATE_CHIP[item.state]}`}>{SIGN_STATE_LABEL[item.state]}</span>
      </div>
      {facts}

      <div className={`prod-state ${item.state}`}>
        <b>{advice.title}</b>
        <p>{advice.body}</p>
      </div>

      {item.state === "signed" && (
        <>
          {signLimited(item.status) && (
            <p className="g-note">
              {/* restrictValid 是订单码支付「没传营业执照」时的状态，额度是确定的；别的产品出现这个状态时不猜额度 */}
              现在是有限额的{qr ? `：${guide.limits[1].limit}` : "，具体额度以支付宝商家平台显示的为准"}。到支付宝商家平台把资料补全，额度就会放开。
              {" "}<a href={guide.url} target="_blank" rel="noopener noreferrer">去支付宝补资料 ↗</a>
            </p>
          )}
          <p className="prod-dev">给开发者：下单时传 <code>channel={guide.channel}</code>。用易支付的，在「易支付」页选这个产品。</p>
        </>
      )}
      {item.state === "none" && <HowToOpen guide={guide} />}
      {item.state === "pending" && (
        <div className="g-actions">
          <Ext href={ALIPAY_LINKS.status}>去支付宝看审核进度</Ext>
          <span className="prodtype">支付宝客服电话 {ALIPAY_HOTLINE}</span>
        </div>
      )}
      {item.state === "confirm" && (
        <div className="g-actions">
          {qr && <Link className="btn btn-primary btn-sm" href={OPEN_PAGE}>去扫确认二维码 →</Link>}
          <Ext href={ALIPAY_LINKS.status}>在支付宝商家平台查看</Ext>
        </div>
      )}
      {item.state === "rejected" && <HowToFix guide={guide} />}
      {item.state === "invalid" && (
        <>
          <div className="g-actions"><Ext href={guide.url} primary>到支付宝补全资料</Ext></div>
          <More title="补全以后能收多少钱"><Limits guide={guide} /></More>
        </>
      )}
      {item.state === "unknown" && item.status && (
        <p className="prodtype">支付宝返回的状态是 <span className="mono">{item.status}</span>，我们还不认识这个状态。请把这一页截图发到 {CONTACT_EMAIL}。</p>
      )}
    </section>
  );
}

/** 操作指引页用的完整说明：不看当前状态，把这个产品从准备到被驳回怎么改都列出来。 */
export function ProductManual({ guide }: { guide: ProductGuide }) {
  const qr = guide.channel === "qr";
  return (
    <More title={`${guide.name}：怎么开通`} id={`sign-${guide.channel}`}>
      <dl className="prod-facts">
        <div><dt>买家怎么付</dt><dd>{guide.buyer}</dd></div>
        <div><dt>适合谁</dt><dd>{guide.fit}</dd></div>
      </dl>
      <h5>要准备什么</h5>
      <Checklist items={guide.prepare} />
      {qr && (
        <p className="g-warn">
          没有真实的经营场所，就不要申请这个产品。不要用网上的图或别人的照片，支付宝查出来会拒绝，还可能影响你的支付宝账号。
        </p>
      )}
      {qr && <AgentCallout />}
      <h5>{qr ? "也可以自己到支付宝开通" : `到支付宝开通，共 ${guide.steps.length} 步`}</h5>
      <Steps items={guide.steps} />
      <div className="g-actions">
        <Ext href={guide.url}>打开支付宝「{guide.name}」开通页面</Ext>
        <Ext href={ALIPAY_LINKS.status}>看审核进度</Ext>
      </div>
      <h5>开通以后能收多少钱</h5>
      <Limits guide={guide} />
      <h5>审核没通过，对照这几条改</h5>
      <ul className="g-fix">
        {guide.rejects.map((r) => <li key={r.why}><b>{r.why}</b>{r.fix}</li>)}
      </ul>
      <p className="g-note" style={{ marginTop: 10 }}>
        支付宝给的原因以它发的短信、邮件和商家平台上显示的为准。改了还是不通过，打支付宝客服电话 <b>{ALIPAY_HOTLINE}</b>。
      </p>
    </More>
  );
}
