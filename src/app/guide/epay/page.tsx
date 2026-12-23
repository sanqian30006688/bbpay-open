import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/site/SiteNav";
import { DocSpy } from "@/components/site/DocSpy";
import { SiteFooter } from "@/components/SiteFooter";
import { PUBLIC_SITE_URL } from "@/lib/public-url";

export const metadata: Metadata = {
  title: "new-api、sub2api 接入支付宝收款 · BBpay",
  description:
    "站点用的是 new-api、sub2api、独角数卡？BBpay 兼容易支付接口格式，在原来的支付设置里填网关地址、商户 ID、密钥三个值就能收支付宝，钱直接进你自己的支付宝，不用改代码。",
};

const LINKS = [
  { href: "/", label: "首页" },
  { href: "/guide", label: "开通指南" },
  { href: "/docs#epay", label: "接口说明" },
];

const TOC = [
  { id: "before", label: "开始之前" },
  { id: "values", label: "拿到三个值" },
  { id: "new-api", label: "new-api 怎么填" },
  { id: "sub2api", label: "sub2api 怎么填" },
  { id: "others", label: "独角数卡等其他系统" },
  { id: "test", label: "测试和上线" },
  { id: "faq", label: "常见问题" },
];

const GATEWAY = `${PUBLIC_SITE_URL}/epay`;

/** 一个设置项：左边是对方系统里的字段名，右边是要填的值。 */
function Field({ label, value, hint, mono = true }: { label: string; value: string; hint?: string; mono?: boolean }) {
  return (
    <div className="ep-row">
      <span className="ep-label">{label}</span>
      <span className={mono ? "ep-val mono" : "ep-val"}>{value}</span>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}

/** 接入教程 /guide/epay：给 new-api、sub2api、独角数卡的站长，三步换成 BBpay 收支付宝。 */
export default function EpayGuidePage() {
  return (
    <>
      <SiteNav tone="light" tag="接入教程" links={LINKS} />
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
          <h1>new-api、sub2api 接入支付宝：填三个值就能收款</h1>
          <p className="doc-lede">
            new-api、sub2api、独角数卡这些系统的充值模块都内置了「易支付」接口。BBpay 兼容易支付接口格式，
            你只要在原来的支付设置里填上 BBpay 给的<b>网关地址、商户 ID、密钥</b>，用户充值就走支付宝，
            钱直接进你自己的支付宝。不用改代码，也不用装插件。
          </p>

          <ol className="gd-flow" aria-label="接入步骤">
            <li><span>1</span><b>拿三个值</b><small>BBpay 后台「易支付兼容」页开通，复制网关地址、商户 ID、密钥</small></li>
            <li><span>2</span><b>填进你的系统</b><small>new-api 的支付设置、sub2api 的易支付服务商，原来填易支付的地方</small></li>
            <li><span>3</span><b>付一笔试试</b><small>先用沙箱的值看能不能出收银台，再换正式的值付一笔小额</small></li>
          </ol>

          <section id="before">
            <h2>开始之前</h2>
            <p>正式收款要先准备好这三件事。只想先试试配置对不对，用沙箱就行，三件事都可以以后再办。</p>
            <ol className="doc-steps">
              <li><Link href="/signup">开通 BBpay</Link>，进入后台。</li>
              <li>
                你的支付宝签约了一种收款产品：订单码支付（不需要 ICP 备案），或者电脑网站支付 / 手机网站支付。
                不确定能签哪个，看 <Link href="/guide">开通指南</Link>，一分钟自查。
              </li>
              <li>在后台 <Link href="/dashboard/alipay">收款账户</Link> 用收款的支付宝扫码，授权 BBpay 代你下单。</li>
            </ol>
            <div className="gd-two">
              <div className="gd-can">
                <h3>和原来的易支付一样</h3>
                <ul>
                  <li>同一套接口和 MD5 签名，原来的充值模块直接能用</li>
                  <li>付款成功后回调你的站点，自动给用户加余额</li>
                  <li>电脑上显示二维码，手机上直接跳支付宝</li>
                </ul>
              </div>
              <div className="gd-can">
                <h3>不一样的地方</h3>
                <ul>
                  <li>钱由支付宝直接结算到你自己的账户，BBpay 不经手、不代收</li>
                  <li>不用等平台结算、提现</li>
                  <li>BBpay 只收月费，不抽交易手续费（支付宝按费率收）</li>
                </ul>
              </div>
            </div>
          </section>

          <section id="values">
            <h2>第 1 步：拿到三个值</h2>
            <p>
              登录 BBpay 后台，左侧点 <Link href="/dashboard/epay">易支付兼容</Link>，在「正式收款」点「开通，生成商户 ID 和密钥」
              （想先试试，就在「沙箱测试」里开通）。页面上会显示：
            </p>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>值</th><th>长什么样</th><th>说明</th></tr></thead>
                <tbody>
                  <tr><td>网关地址</td><td><code>{GATEWAY}</code></td><td>所有商户都一样</td></tr>
                  <tr><td>商户 ID</td><td><code>10234567</code></td><td>8 位数字，沙箱和正式各一个</td></tr>
                  <tr><td>商户密钥</td><td><code>Kx7…（32 位）</code></td><td>签名用，别发给别人；泄露了在后台点「重置密钥」</td></tr>
                </tbody>
              </table>
            </div>
            <p>
              同一页还要选<b>收款方式</b>，选你在支付宝签约了的那一种：签了订单码支付就选「订单码支付」（默认），
              签了电脑网站支付和手机网站支付就选「电脑网站支付 + 手机网站支付」。选错了，买家付款时支付宝会提示没有权限。
            </p>
          </section>

          <section id="new-api">
            <h2>第 2 步：new-api 怎么填</h2>
            <p>
              用管理员账号登录 new-api，打开「系统设置」，找到「支付设置」（不同版本的菜单名可能略有差别，
              找填「易支付」的那一组）。按下表填，保存。
            </p>
            <figure className="ep-form" aria-label="new-api 支付设置填写示意">
              <figcaption>new-api · 支付设置（示意）</figcaption>
              <Field label="支付地址" value={GATEWAY} hint="不要带 submit.php，new-api 会自己补" />
              <Field label="易支付商户 ID" value="后台显示的 8 位商户 ID" mono={false} />
              <Field label="易支付商户密钥" value="后台显示的 32 位密钥" mono={false} />
              <Field label="回调地址" value="留空" mono={false} hint="留空就用「服务器地址」拼回调地址" />
            </figure>
            <ul className="doc-list">
              <li>
                <b>「系统设置」里的「服务器地址」要是 https 的公网地址</b>，比如 <code>https://api.你的域名.com</code>。
                付款通知会发到这个地址，填 localhost 或 http 收不到。
              </li>
              <li>
                <b>充值方式只留支付宝。</b>new-api 默认还有微信，BBpay 只支持支付宝，
                在「充值方式」里把 <code>wxpay</code> 那一项删掉，不然用户点微信会提示下单失败。
              </li>
                          </ul>
          </section>

          <section id="sub2api">
            <h2>第 2 步：sub2api 怎么填</h2>
            <p>
              用管理员账号登录 sub2api，进入「设置」里的支付配置，添加一个服务商，类型选「易支付（EasyPay）」：
            </p>
            <figure className="ep-form" aria-label="sub2api 易支付服务商填写示意">
              <figcaption>sub2api · 添加支付服务商：易支付（示意）</figcaption>
              <Field label="商户 ID（PID）" value="后台显示的 8 位商户 ID" mono={false} />
              <Field label="商户密钥（PKey）" value="后台显示的 32 位密钥" mono={false} />
              <Field label="API 基础地址" value={GATEWAY} />
              <Field label="支付宝渠道 ID" value="留空" mono={false} />
              <Field label="微信渠道 ID" value="留空" mono={false} />
            </figure>
            <ul className="doc-list">
              <li>保存后，把前台的「支付宝」按钮指向这个易支付服务商（易支付支付宝）。</li>
              <li><b>不要把「微信支付」指向它</b>：BBpay 只支持支付宝。</li>
              <li>「回调基础地址」填你站点的 https 公网地址，付款通知会发到这里。</li>
            </ul>
          </section>

          <section id="others">
            <h2>独角数卡、V2Board 等其他系统</h2>
            <p>凡是支持「易支付」的系统都可以，填法相同：</p>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>对方系统里的叫法</th><th>填什么</th></tr></thead>
                <tbody>
                  <tr>
                    <td>支付网关 / 接口地址 / API 地址</td>
                    <td>
                      一般填 <code>{GATEWAY}/</code>（带结尾的 <code>/</code>）；
                      要求填完整下单地址的，填 <code>{GATEWAY}/submit.php</code>
                    </td>
                  </tr>
                  <tr><td>商户 ID / PID / 商户号</td><td>后台的 8 位商户 ID</td></tr>
                  <tr><td>商户密钥 / KEY</td><td>后台的 32 位密钥</td></tr>
                  <tr><td>支付方式 / 通道</td><td>只开支付宝（<code>alipay</code>）</td></tr>
                </tbody>
              </table>
            </div>
            <p>
              BBpay 支持 <code>submit.php</code>（页面跳转）、<code>mapi.php</code>（接口下单）、<code>api.php</code>（查单）。
              自己写代码对接的，参数和签名见 <Link href="/docs#epay">接口说明</Link>。
            </p>
          </section>

          <section id="test">
            <h2>第 3 步：测试和上线</h2>
            <ol className="doc-steps">
              <li>
                <b>先用沙箱的三个值。</b>在你的站点点充值，能跳到支付宝收银台（或出现付款二维码），就说明地址、商户 ID、密钥都填对了。
                沙箱收银台只能用支付宝沙箱买家账号付款，普通支付宝扫码会提示无效，这是正常的。
              </li>
              <li>
                <b>换成正式的三个值，自己付一笔小额。</b>付完看站点余额有没有加上；
                BBpay 后台 <Link href="/dashboard/webhook">Webhook</Link> 页的推送记录里，这笔通知应该显示「已送达」。
              </li>
              <li>测试的钱在支付宝商家平台 b.alipay.com 的交易记录里退回给自己即可。</li>
            </ol>
            <div className="doc-note">
              <b>回调没到账？</b>先看后台「到账通知」页推送记录里的错误。最常见的原因是站点的「服务器地址」或「回调基础地址」不是 https 公网地址。
              改好后在推送记录里点「重发」。另外，BBpay 每天会自动向支付宝补查还没有结果的订单，付了款的会补发通知。
            </div>
          </section>

          <section id="faq">
            <h2>常见问题</h2>
            <dl className="gd-faq">
              <dt>能收微信吗？</dt>
              <dd>不能。BBpay 是支付宝服务商，只支持支付宝。在你的系统里把微信那一项关掉或删掉。</dd>
              <dt>钱什么时候到？</dt>
              <dd>
                钱由支付宝直接结算到你自己的支付宝账户，到账时间按你和支付宝的签约规则，BBpay 不经手。
                原来用的易支付平台大多是平台先代收、再给你结算提现，换成 BBpay 后不再有这一步。
              </dd>
              <dt>提示「签名错误」？</dt>
              <dd>商户密钥填错了，或者在后台重置过密钥没有同步更新。注意沙箱和正式是两套商户 ID 和密钥，不能混用。</dd>
              <dt>付款时支付宝提示没有权限或「用户权限不足」？</dt>
              <dd>
                你的支付宝没签约后台选的那种收款方式。到「易支付兼容」页换成你签了的那一种，或者去支付宝签约。
                还没在「收款账户」扫码授权的，正式下单会提示「站长还没有在 BBpay 后台绑定支付宝收款账户」。
              </dd>
              <dt>能退款吗？</dt>
              <dd>
                易支付的 <code>api.php</code> 退款接口暂不支持。可以在支付宝商家平台直接退，
                或者调 BBpay 的 <Link href="/docs#refund">退款接口</Link>。
              </dd>
              <dt>没有营业执照、没有 ICP 备案能用吗？</dt>
              <dd>
                能不能收款由支付宝决定，BBpay 不能替你签约。订单码支付不需要 ICP 备案，但需要真实门店资料；
                详细条件和额度见 <Link href="/guide">开通指南</Link>。
              </dd>
            </dl>
          </section>

          <p className="doc-small">
            new-api、sub2api 的菜单名称按 2026 年 11 月的版本整理，不同版本可能略有不同。
            BBpay 只兼容易支付的接口格式，和任何易支付平台没有关系。
          </p>
        </article>
      </div>
      <SiteFooter />
    </>
  );
}
