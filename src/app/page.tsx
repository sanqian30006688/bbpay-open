import Link from "next/link";
import { CodeTabs } from "@/components/CodeTabs";
import { SiteFooter } from "@/components/SiteFooter";
import { Faq } from "@/components/site/Faq";
import { HeroDemo } from "@/components/site/HeroDemo";
import { MoneyFlow } from "@/components/site/MoneyFlow";
import { Motion } from "@/components/site/Motion";
import { SiteNav } from "@/components/site/SiteNav";
import { priceView, yuan } from "@/lib/billing/promo";
import { CONTACT_EMAIL } from "@/lib/legal";
import { PUBLIC_SITE_URL } from "@/lib/public-url";

// 价格随限时活动变化：最多 10 分钟重新生成一次，活动到点后官网自动恢复原价
export const revalidate = 600;

const d = (ms: number) => ({ ["--d" as string]: `${ms}ms` });

const MARQUEE = [
  "订单码支付", "当面付扫码", "手机网站支付 H5", "电脑网站支付", "跳转支付宝 App", "易支付兼容",
  "new-api", "sub2api", "独角数卡", "部分退款", "Webhook 签名推送", "沙箱测试 Key",
];

const FAQ = [
  { q: "没有公司，个人可以开通吗？", a: "可以先开通 BBpay 并用测试 Key 跑通全流程。正式收款需要一个实名的中国大陆支付宝账户完成授权，个人签约电脑网站支付的具体条件以支付宝审核为准，开通时我们会逐项告诉你。" },
  { q: "钱会经过 BBpay 吗？", a: "不会。BBpay 以支付宝第三方应用的身份，在你授权后代你调用支付接口。买家付的钱由支付宝直接结算到你自己的支付宝账户，BBpay 只能看到订单数据。" },
  { q: "现在能用哪些收款方式？", a: "订单码支付（原当面付扫码）、手机网站支付（H5）、电脑网站支付三种都已上线，下单时用 channel 参数选：qr、wap 或 page。用 new-api、sub2api、独角数卡这类支持易支付的系统，不写代码也能接。当面付里商家用扫码枪扫顾客付款码的「付款码支付」暂不支持。" },
  { q: "网站没有 ICP 备案能收款吗？", a: "可以签约订单码支付，它看的是实体门店资料（招牌照、内景照、店名和地址），不看 ICP 备案；没有营业执照时单笔 2000 元、单日 2 万元。手机网站支付和电脑网站支付没有备案只能试用 30 天。详细条件见开通指南。" },
  { q: "买家要退款怎么办？", a: "调用退款接口即可原路退回买家支付宝，支持部分退款，重复调用不会多退；退款成功会推送 refund.succeeded 通知。后台的一键退款按钮即将开放。" },
  { q: "多久能到账？", a: "按支付宝的结算规则执行，资金直接进入你的支付宝账户。每笔订单的状态都可以在后台和查询接口里看到，付款成功会实时推送 Webhook。" },
  { q: "可以先试用再付费吗？", a: "可以，注册免费。注册后就能建 bbp_test_ 测试 Key，走支付宝沙箱把下单、付款、通知、退款整套跑一遍；授权支付宝、签约产品也不花钱。后台会显示你的支付宝产品签约状态，签好了、确定能正式收款了，再付第一个月月费。" },
];

export default function HomePage() {
  const prices = priceView();
  const promo = prices.promo;
  return (
    <main className="mk">
      <Motion smooth />
      <SiteNav tone="dark" />

      {/* ---------- 首屏 ---------- */}
      <section className="mk-hero" data-hero>
        <div className="mk-aurora" aria-hidden="true"><i /><i /><i /><i /></div>
        <div className="mk-grid-bg" aria-hidden="true" />
        <div className="wrap mk-hero-in">
          <div className="mk-hero-copy">
            {promo ? (
              <Link href="#pricing" className="mk-pill mk-in" style={d(0)}>
                <b>{promo.name}</b>月费 {promo.off}，开通和续费都适用，{promo.endsLabel} 截止<span aria-hidden="true">→</span>
              </Link>
            ) : (
              <Link href="/docs#refund" className="mk-pill mk-in" style={d(0)}>
                <b>新</b>退款接口已上线，支持部分退款<span aria-hidden="true">→</span>
              </Link>
            )}
            <h1 className="mk-in" style={d(80)}>
              给你的网站<span className="nw">接上支付宝，</span><br />
              <span className="mk-grad">扫码、手机、电脑都能收</span>
            </h1>
            <p className="mk-lede mk-in" style={d(180)}>
              订单码、手机网站支付（H5）、电脑网站支付都已上线。自己写网站的复制几行代码，用 new-api、sub2api 的在后台填三个值就能收款。钱由支付宝直接结算到你自己的账户，BBpay 不经手。
            </p>
            <div className="mk-cta mk-in" style={d(260)}>
              <Link className="btn btn-primary btn-lg btn-shine" href="/signup">
                开通收款<span className="arr" aria-hidden="true">→</span>
              </Link>
              <Link className="btn btn-glass btn-lg" href="/docs">阅读文档</Link>
            </div>
            <ul className="mk-trust mk-in" style={d(340)}>
              <li><Check />资金直达你的支付宝</li>
              <li><Check />没有备案可用订单码</li>
              <li><Check />沙箱免费测试</li>
            </ul>
          </div>
          <div className="mk-hero-stage mk-in" style={d(200)}>
            <HeroDemo />
          </div>
        </div>
        <div className="mk-marquee" aria-hidden="true">
          <div className="mk-marquee-track">
            {[...MARQUEE, ...MARQUEE].map((m, i) => (
              <span key={i}><i />{m}</span>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- 数字 ---------- */}
      <section className="mk-stats">
        <div className="wrap mk-stats-in">
          {[
            { v: "5", u: "分钟", l: "从开通到跑通第一笔测试订单" },
            { v: "0", u: "", l: "BBpay 经手的资金，钱直达你的账户" },
            { v: "24", u: "小时", l: "Webhook 失败自动重试窗口" },
            { v: "3", u: "种", l: "支付宝收款方式已上线：扫码、手机、电脑" },
          ].map((s, i) => (
            <div key={s.l} data-reveal style={d(i * 90)}>
              <strong className="num"><span data-count={s.v}>{s.v}</span><small>{s.u}</small></strong>
              <p>{s.l}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- 收款方式 ---------- */}
      <section className="mk-sec" id="products">
        <div className="wrap">
          <header className="mk-head" data-reveal>
            <span className="mk-eyebrow">收款方式</span>
            <h2>扫码、手机、电脑，买家怎么付都行。</h2>
            <p>下面四种都已上线，可以只用一种，也可以组合使用。签约哪种支付宝产品，就用哪种方式收款。</p>
          </header>
          <div className="mk-chs">
            {CHANNELS.map((c, i) => (
              <article key={c.t} className="mk-card mk-ch" data-reveal style={d((i % 2) * 110)} data-spot>
                <div className="mk-card-top">
                  <span className="mk-badge live"><i />已上线</span>
                  <code>{c.code}</code>
                </div>
                <h3>{c.t}{c.sub && <span>{c.sub}</span>}</h3>
                <p>{c.p}</p>
                <p className="mk-ch-fit"><b>适合</b>{c.fit}</p>
                <div className="mk-ch-vis" aria-hidden="true">{c.vis}</div>
              </article>
            ))}
          </div>

          <div className="mk-pick" data-reveal>
            <h3>不知道选哪个？</h3>
            <ul>
              {[
                ["网站有 ICP 备案", "手机网站支付 + 电脑网站支付"],
                ["没有备案，但有实体门店", "订单码支付，不看 ICP 备案"],
                ["在用 new-api、sub2api、独角数卡", "易支付兼容，填三个值"],
              ].map(([a, b]) => (
                <li key={a}><span>{a}</span><i aria-hidden="true">→</i><b>{b}</b></li>
              ))}
            </ul>
            <p>
              对照自己的情况逐项检查，看 <Link href="/guide">开通指南</Link>。当面付里的「付款码支付」（商家用扫码枪扫顾客付款码）暂不支持。
            </p>
          </div>

          <p className="mk-later" data-reveal>
            <span className="mk-badge soon"><i />即将上线</span>即刻收：卖会员、次卡不用写后端
            <span className="mk-badge plan"><i />规划中</span>machine pay：AI 接口按次付费
          </p>
        </div>
      </section>

      {/* ---------- 资金流向 ---------- */}
      <section className="mk-sec" id="flow">
        <div className="wrap">
          <header className="mk-head" data-reveal>
            <span className="mk-eyebrow">资金安全</span>
            <h2>钱从不经过 BBpay。</h2>
            <p>BBpay 只负责「说话」：替你向支付宝下单、验签、转发通知。买家付的每一分钱，都由支付宝直接结算到你自己的账户。</p>
          </header>
          <div className="mk-flow-card" data-reveal style={d(120)} data-spot>
            <MoneyFlow />
          </div>
        </div>
      </section>

      {/* ---------- 三步上线 ---------- */}
      <section className="mk-sec mk-sec-tight">
        <div className="wrap">
          <header className="mk-head" data-reveal>
            <span className="mk-eyebrow">三步上线</span>
            <h2>从开通到第一笔收款，全程线上完成。</h2>
          </header>
          <ol className="mk-steps" data-progress>
            <span className="mk-steps-line" aria-hidden="true"><i /></span>
            {[
              { t: "免费注册", p: "填邮箱就能进后台，拿到测试 API Key。授权支付宝、签约产品都不花钱，能正式收款了再付月费。", tag: "约 1 分钟" },
              { t: "授权支付宝", p: "用支付宝扫一次码，授权 BBpay 代你调用收款接口。钱进你自己的账户，随时可以解除授权。", tag: "扫码即可" },
              { t: "接入网站", p: "自己写的网站，复制一段代码到后端，或者把 llms.txt 丢给 AI 编程工具；用 new-api、sub2api 的，在支付设置里填三个值。", tag: "几行代码或免代码" },
            ].map((s, i) => (
              <li key={s.t} data-reveal style={d(i * 140)}>
                <span className="mk-step-n">{String(i + 1).padStart(2, "0")}</span>
                <h3>{s.t}</h3>
                <p>{s.p}</p>
                <span className="mk-step-tag">{s.tag}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- 开发者 ---------- */}
      <section className="mk-dev" id="developers">
        <div className="mk-dev-glow" aria-hidden="true" />
        <div className="wrap mk-dev-in">
          <div data-reveal>
            <span className="mk-eyebrow">开发者</span>
            <h2>签名、证书、回调，<br />都交给我们。</h2>
            <p className="mk-dev-sub">你只面对一个干净的 REST API。所有接口都有沙箱环境，测试不花真钱。</p>
            <div className="mk-dev-list">
              {[
                { t: "一个 API Key 搞定", p: "不用自己申请应用、上传 RSA 公钥、配置网关。" },
                { t: "Webhook 自动重试", p: "付款、关单、退款都推送到你的网站，失败按 1 分钟到 24 小时阶梯重试。" },
                { t: "写给 AI 编程工具的文档", p: "提供 llms.txt，Cursor、Claude Code 读完就知道怎么接。" },
                { t: "兼容易支付接口格式", p: "new-api、sub2api、独角数卡在支付设置里填三个值就能接，不用写代码。" },
              ].map((x, i) => (
                <div key={x.t} data-reveal style={d(120 + i * 100)}>
                  <span className="mk-dev-ic">{String(i + 1).padStart(2, "0")}</span>
                  <div><h4>{x.t}</h4><p>{x.p}</p></div>
                </div>
              ))}
            </div>
            <div className="mk-dev-cta">
              <Link className="btn btn-primary btn-shine" href="/docs">看接入文档<span className="arr" aria-hidden="true">→</span></Link>
              <a className="btn btn-glass" href="/llms.txt">llms.txt</a>
              <Link className="btn btn-glass" href="/guide/epay">new-api / sub2api 接入</Link>
            </div>
          </div>
          <div className="mk-dev-code" data-reveal style={d(150)}>
            <CodeTabs />
          </div>
        </div>
      </section>

      {/* ---------- 细节 ---------- */}
      <section className="mk-sec">
        <div className="wrap">
          <header className="mk-head" data-reveal>
            <span className="mk-eyebrow">为什么是 BBpay</span>
            <h2>为独立站和开发者打磨的每个细节。</h2>
          </header>
          <div className="mk-feats">
            {FEATS.map((f, i) => (
              <div key={f.t} className="mk-feat" data-reveal style={d((i % 3) * 90)} data-spot>
                <span className="mk-feat-ic" dangerouslySetInnerHTML={{ __html: f.ic }} />
                <h4>{f.t}</h4>
                <p>{f.p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- 价格 ---------- */}
      <section className="mk-sec mk-sec-tight" id="pricing">
        <div className="wrap">
          <header className="mk-head mk-head-c" data-reveal>
            <span className="mk-eyebrow">价格</span>
            <h2>两档月费，流水不限。</h2>
            <p>支付宝交易手续费按你的签约费率由支付宝直接收取，BBpay 不加价、不抽成。</p>
          </header>
          <div className="mk-plans">
            <div className="mk-plan" data-reveal data-spot>
              <h3>基础版</h3>
              <p className="mk-plan-for">一个产品，快速开始收款</p>
              <div className="mk-price num">¥<span data-count={yuan(prices.now.basic)}>{yuan(prices.now.basic)}</span><small>/ 月</small></div>
              {promo && <p className="mk-price-was">原价 <s>¥{yuan(prices.list.basic)}</s><b>{promo.name} {promo.off}</b></p>}
              <Link className="btn btn-line btn-lg" href="/signup?plan=basic">开通基础版</Link>
              <ul className="mk-ticks">
                <li><Check />订单码、手机网站、电脑网站支付</li>
                <li><Check />易支付兼容（new-api / sub2api）</li>
                <li><Check />流水不限</li>
                <li><Check />1 个站点</li>
                <li><Check />工单支持</li>
              </ul>
            </div>
            <div className="mk-plan hot" data-reveal style={d(120)} data-spot>
              <span className="mk-plan-flag">最受欢迎</span>
              <h3>专业版</h3>
              <p className="mk-plan-for">多个产品，或者要做平台</p>
              <div className="mk-price num">¥<span data-count={yuan(prices.now.pro)}>{yuan(prices.now.pro)}</span><small>/ 月</small></div>
              {promo && <p className="mk-price-was">原价 <s>¥{yuan(prices.list.pro)}</s><b>{promo.name} {promo.off}</b></p>}
              <Link className="btn btn-primary btn-lg btn-shine" href="/signup?plan=pro">开通专业版<span className="arr" aria-hidden="true">→</span></Link>
              <ul className="mk-ticks">
                <li><Check />基础版全部功能</li>
                <li><Check />5 个站点，自定义收款域名</li>
                <li><Check />多创作者分账报表</li>
                <li><Check />1 对 1 接入支持</li>
              </ul>
            </div>
          </div>
          <p className="mk-plan-note" data-reveal>
            {promo && <>活动价截至 {promo.endsLabel}（北京时间），期间开通、续费都按折后价，之后恢复原价。</>}
            免费注册，签约好支付宝产品、能正式收款了再付第一个月。按月付费，不自动扣款，到期前邮件提醒续费。
          </p>
        </div>
      </section>

      {/* ---------- 常见问题 ---------- */}
      <section className="mk-sec mk-sec-tight" id="faq">
        <div className="wrap mk-faq-wrap">
          <header className="mk-head" data-reveal>
            <span className="mk-eyebrow">常见问题</span>
            <h2>开通前你可能想问的。</h2>
            <p>没找到答案？写信到 <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>，通常当天回复。</p>
          </header>
          <div data-reveal style={d(100)}>
            <Faq items={FAQ} />
          </div>
        </div>
      </section>

      {/* ---------- 收尾：开通 ---------- */}
      <section className="mk-end" id="start">
        <div className="wrap">
          <div className="mk-end-card" data-reveal>
            <div className="mk-aurora mk-aurora-sm" aria-hidden="true"><i /><i /><i /></div>
            <div className="mk-end-copy">
              {promo && (
                <Link href="#pricing" className="mk-end-promo">
                  <b>{promo.name} {promo.off}</b>基础版 ¥{yuan(prices.now.basic)}/月起，{promo.endsLabel} 截止
                </Link>
              )}
              <h2>把收款交给 BBpay，<br />你专心做产品。</h2>
              <p>先用测试 Key 免费跑通下单、付款、通知、退款；授权支付宝后切成正式 Key，钱直接进你自己的账户。</p>
              <div className="mk-cta">
                <Link className="btn btn-white btn-lg btn-shine" href="/signup">免费注册<span className="arr" aria-hidden="true">→</span></Link>
                <Link className="btn btn-glass btn-lg" href="/guide">先看开通指南</Link>
              </div>
              <ul className="mk-end-assure">
                <li><Check />免费注册，能收款再付费</li>
                <li><Check />BBpay 不经手资金</li>
                <li><Check />随时解除授权</li>
              </ul>
            </div>
            <ol className="mk-end-steps" aria-label="开通后会发生什么">
              {[
                { t: "免费拿到测试 Key", p: "注册完立即进后台，bbp_test_ 开头，走支付宝沙箱。", tag: "约 1 分钟" },
                { t: "扫码授权支付宝", p: "用自己的支付宝扫一次码，授权 BBpay 代你调用收款接口。", tag: "扫码即可" },
                { t: "签约好再付费", p: "后台实时显示支付宝产品签约状态，签好了付第一个月，换成 bbp_live_ Key 就能收真钱。", tag: "能收款才付钱" },
              ].map((s, i) => (
                <li key={s.t}>
                  <span className="mk-end-n">{i + 1}</span>
                  <div><h3>{s.t}<small>{s.tag}</small></h3><p>{s.p}</p></div>
                </li>
              ))}
              <li className="mk-end-help">
                接入卡住了？写信到 <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>，真人工程师通常当天回复。
              </li>
            </ol>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}

function Check() {
  return (
    <svg className="ck" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const icon = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const FEATS = [
  { t: "收人民币", p: "买家用国内支付宝付款，没有汇率损耗，也不需要对方有外币卡。", ic: icon('<path d="M7 4l5 7 5-7M7 12h10M7 16h10M12 11v9"/>') },
  { t: "资金不经手", p: "第三方应用代调用模式，钱由支付宝直接结算到你的账户，随时可以解除授权。", ic: icon('<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/>') },
  { t: "测试与正式双环境", p: "bbp_test_ 走沙箱，bbp_live_ 真实收款，同一套代码切一个 Key 就上线。", ic: icon('<path d="M9 3v6l-5 9a2 2 0 002 3h12a2 2 0 002-3l-5-9V3"/><path d="M8 3h8M7 15h10"/>') },
  { t: "退款不怕重复", p: "支持部分退款，同一个退款号重复调用不会多退，退款成功实时通知。", ic: icon('<path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8"/><path d="M3 3v5h5"/>') },
  { t: "AI 编程友好", p: "llms.txt 和完整示例代码，把文档丢给 Cursor、Claude Code，一句话完成接入。", ic: icon('<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/>') },
  { t: "中文技术支持", p: "接入遇到问题直接写信，真人工程师回复，常见问题当天解决。", ic: icon('<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>') },
];

// 示意用的固定二维码图案（确定性生成，服务端和浏览器一致）
const QR_CELLS = (() => {
  const n = 17;
  const cells: [number, number][] = [];
  let seed = 11;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const finder = (x: number, y: number) => (x < 5 && y < 5) || (x >= n - 5 && y < 5) || (x < 5 && y >= n - 5);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!finder(x, y) && rnd() > 0.5) cells.push([x, y]);
  return cells;
})();

function MiniQr() {
  return (
    <svg className="ch-qr" viewBox="0 0 17 17">
      {[[0, 0], [12, 0], [0, 12]].map(([x, y]) => (
        <g key={`${x}${y}`}>
          <rect x={x + 0.5} y={y + 0.5} width="4" height="4" rx=".9" fill="none" stroke="currentColor" strokeWidth="1" />
          <rect x={x + 1.75} y={y + 1.75} width="1.5" height="1.5" rx=".3" fill="currentColor" />
        </g>
      ))}
      {QR_CELLS.map(([x, y]) => <rect key={`${x}-${y}`} x={x + 0.1} y={y + 0.1} width=".8" height=".8" rx=".2" fill="currentColor" />)}
    </svg>
  );
}

const CHANNELS = [
  {
    t: "订单码支付", sub: "原当面付扫码", code: "channel=qr",
    p: "每笔订单生成一个支付宝二维码。电脑上顾客用手机扫码，手机上点链接直接跳支付宝 App 付款。",
    fit: "没有 ICP 备案、有实体门店的个体户和小商家。也可以在后台填资料，由 BBpay 代为提交签约申请。",
    vis: (
      <div className="ch-vis-qr">
        <MiniQr />
        <div><b className="num">¥29.90</b><small>打开支付宝扫一扫</small></div>
      </div>
    ),
  },
  {
    t: "手机网站支付", sub: "H5", code: "channel=wap",
    p: "买家在手机浏览器或 H5 页面下单，自动唤起支付宝 App 付款，付完回到你的页面。",
    fit: "手机访问为主的网站、H5 活动页和落地页。",
    vis: (
      <div className="ch-vis-phone">
        <div className="ch-phone">
          <span className="ch-notch" />
          <small>LingoFix · 会员月卡</small>
          <b className="num">¥29.90</b>
          <span className="ch-alibtn"><span className="mc-ali">支</span>打开支付宝付款</span>
        </div>
      </div>
    ),
  },
  {
    t: "电脑网站支付", sub: "网页收银台", code: "channel=page",
    p: "电脑上下单后跳到支付宝收银台，扫码或登录支付宝账户付款，付完自动跳回你的网站。",
    fit: "有 ICP 备案的网站，电脑端用户多的工具和服务。",
    vis: (
      <div className="ch-vis-web">
        <div className="ch-win">
          <div className="ch-win-bar"><i /><i /><i /><span>支付宝收银台</span></div>
          <div className="ch-win-body">
            <MiniQr />
            <div><small>应付金额</small><b className="num">¥29.90</b><span className="ch-line" /><span className="ch-line s" /></div>
          </div>
        </div>
      </div>
    ),
  },
  {
    t: "易支付兼容", sub: "免代码", code: "/epay",
    p: "new-api、sub2api、独角数卡等支持「易支付」的系统，在支付设置里填三个值就能收支付宝，不用写代码。",
    fit: "AI 中转站、发卡站，已经在用易支付插件的网站。",
    vis: (
      <div className="ch-vis-form">
        {[["支付地址", `${PUBLIC_SITE_URL}/epay`], ["商户 ID", "后台显示的 8 位 ID"], ["商户密钥", "后台显示的 32 位密钥"]].map(([a, b]) => (
          <div key={a}><small>{a}</small><span>{b}</span></div>
        ))}
      </div>
    ),
  },
];
