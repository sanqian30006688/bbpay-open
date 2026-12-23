import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/site/SiteNav";
import { DocSpy } from "@/components/site/DocSpy";
import { SiteFooter } from "@/components/SiteFooter";
import { CodeBlock } from "./CodeBlock";
import {
  AI_PROMPT, BASE_URL, CREATE_CURL, EPAY_NOTIFY, EPAY_SIGN, EPAY_SUBMIT, CREATE_NODE, CREATE_PY, CREATE_QR_RESPONSE, CREATE_RESPONSE,
  QUERY_CURL, QUERY_RESPONSE, REFUND_CURL, REFUND_RESPONSE, VERIFY_NODE, VERIFY_PY, WEBHOOK_SAMPLE,
} from "./samples";
import { PUBLIC_SITE_HOST } from "@/lib/public-url";

export const metadata: Metadata = {
  title: "开发者文档 · BBpay",
  description: "用 BBpay 接入支付宝收款：创建订单、查询订单、Webhook 通知和验签，附 Node.js / Python / cURL 示例。",
};

const DOC_LINKS = [
  { href: "/", label: "首页" },
  { href: "/#products", label: "产品" },
  { href: "/#pricing", label: "价格" },
  { href: "/guide", label: "开通指南" },
  { href: "/llms.txt", label: "llms.txt" },
];

const TOC = [
  { id: "start", label: "快速开始" },
  { id: "ai", label: "让 AI 帮你接" },
  { id: "auth", label: "鉴权" },
  { id: "create", label: "创建订单" },
  { id: "query", label: "查询订单" },
  { id: "refund", label: "退款" },
  { id: "webhook", label: "Webhook 通知" },
  { id: "epay", label: "易支付兼容" },
  { id: "errors", label: "错误码" },
  { id: "sandbox", label: "测试和正式" },
  { id: "onboard", label: "开通正式收款" },
];

export default function DocsPage() {
  return (
    <>
      <SiteNav tone="light" tag="开发者文档" links={DOC_LINKS} />
      <DocSpy />

      <div className="wrap doc-shell">
        <nav className="doc-toc" aria-label="目录">
          <ul>
            {TOC.map((t) => (
              <li key={t.id}><a href={`#${t.id}`}>{t.label}</a></li>
            ))}
          </ul>
        </nav>

        <article className="doc">
          <h1>接入支付宝收款</h1>
          <p className="doc-lede">
            BBpay 替你处理支付宝的应用申请、签名验签和异步通知。你只需要一个 API Key：后端调一次接口拿到收银台链接，
            买家付完款，BBpay 用 Webhook 通知你的网站。
          </p>
          <div className="doc-note">
            <b>测试和正式两种 Key。</b><code>bbp_test_</code> 开头的 Key 走支付宝沙箱，不扣真钱，不用绑定就能跑通流程；
            <code>bbp_live_</code> 开头的 Key 真实收款，需要先在后台「收款账户」绑定你自己的支付宝。两种 Key 的接口完全一样。
          </div>

          <section id="start">
            <h2>快速开始</h2>
            <ol className="doc-steps">
              <li>
                <b>开通并拿到 API Key。</b>在 <Link href="/signup">{PUBLIC_SITE_HOST}/signup</Link> 免费注册，到后台「API 密钥」页建一个
                <code>bbp_test_</code> 开头的 Key 先在沙箱跑通（Key 只显示一次，可以随时新建或作废）。正式收款（<code>bbp_live_</code>）要先付第一个月月费，没付时正式下单返回 402。
              </li>
              <li>
                <b>后端创建订单。</b>用 Key 调 <code>POST /api/vibe/orders</code>，拿到 <code>pay_url</code>，把买家带过去付款。
              </li>
              <li>
                <b>确认付款。</b>在后台「到账通知」（Webhook）页填你的接收地址，付款成功时 BBpay 会 POST 通知你；也可以随时调查询接口确认。
              </li>
            </ol>
            <CodeBlock items={[{ label: "cURL", code: CREATE_CURL }, { label: "Node.js", code: CREATE_NODE }, { label: "Python", code: CREATE_PY }]} />
          </section>

          <section id="ai">
            <h2>让 AI 帮你接</h2>
            <p>
              我们把这份文档整理成了一份给 AI 读的纯文本：<a href="/llms.txt">{BASE_URL}/llms.txt</a>。在 Cursor、Claude Code、
              Windsurf 里把下面这段话发给 AI，它会自己读文档并写好代码。
            </p>
            <CodeBlock items={[{ label: "发给 AI 的提示词", code: AI_PROMPT }]} />
          </section>

          <section id="auth">
            <h2>鉴权</h2>
            <p>所有接口都用请求头带 API Key：</p>
            <CodeBlock items={[{ label: "请求头", code: "Authorization: Bearer bbp_test_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" }]} />
            <ul className="doc-list">
              <li>Key 只能放在你的服务器端（环境变量），不要写进前端代码或提交到 Git。</li>
              <li>泄露了就到后台「API 密钥」页作废，再建一个新的，旧 Key 立即失效。</li>
              <li>套餐到期后有 3 天宽限期，之后接口返回 <code>402</code>；在后台「账号与续费」续费后立刻恢复，Key 不用换。</li>
            </ul>
          </section>

          <section id="create">
            <h2>创建订单</h2>
            <p className="doc-endpoint"><span className="m post">POST</span><code>/api/vibe/orders</code></p>
            <p>创建一笔支付宝订单，返回收银台链接。买家打开链接后用支付宝扫码或登录付款，订单 15 分钟内未付自动关闭。</p>
            <h3>请求参数（JSON）</h3>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>参数</th><th>必填</th><th>说明</th></tr></thead>
                <tbody>
                  <tr><td><code>out_trade_no</code></td><td>是</td><td>你的订单号，在你自己的订单里唯一即可，和其他商户重复也没关系。只能用字母、数字、<code>_</code>、<code>-</code>，最长 64 位，不能以 <code>SUB</code> 开头（BBpay 内部保留）。建议带上你的前缀，例如 <code>LF-20261101-0042</code>。</td></tr>
                  <tr><td><code>amount</code></td><td>是</td><td>金额，单位元，最多两位小数，例如 <code>&quot;9.90&quot;</code>。范围 0.01 ~ 100000000。</td></tr>
                  <tr><td><code>subject</code></td><td>是</td><td>商品名称，会显示在支付宝收银台和买家账单里，最长 256 字。</td></tr>
                  <tr><td><code>return_url</code></td><td>否</td><td>买家付完款后跳回的地址。跳回只代表买家离开了收银台，<b>是否付款以 Webhook 或查询结果为准</b>。</td></tr>
                  <tr><td><code>channel</code></td><td>否</td><td><code>page</code>（电脑网页，默认，显示二维码）、<code>wap</code>（手机网页，唤起支付宝 App）或 <code>qr</code>（订单码支付，适合个体户，见下方说明）。</td></tr>
                  <tr><td><code>buyer_ip</code></td><td>否</td><td>买家的 IP，只对 <code>channel=qr</code> 生效，传给支付宝做风控。支付宝提示缺少 IP 时必传。</td></tr>
                  <tr><td><code>notify_url</code></td><td>否</td><td>这一单的回调地址。带了它，这一单的结果改为以<b>表单</b>格式推到这里，不再推你在后台填的 Webhook 地址。适合只认表单回调的商城系统，见 <a href="#notify-url">按单回调</a>。</td></tr>
                </tbody>
              </table>
            </div>
            <h3>返回</h3>
            <CodeBlock items={[{ label: "200 OK", code: CREATE_RESPONSE }, { label: "channel=qr", code: CREATE_QR_RESPONSE }]} />
            <ul className="doc-list">
              <li>同一个 <code>out_trade_no</code> 在未付款时重复调用（金额相同），会返回新的收银台链接，方便买家重新付款。</li>
              <li>订单号已付款、已关闭，或金额不同，返回 <code>409</code>，请换一个新订单号。</li>
              <li><code>channel=qr</code>（订单码支付）返回的 <code>qr_code</code> 是 <code>https://qr.alipay.com/…</code> 码串，一单一码、金额锁定。电脑上把它画成二维码让买家用支付宝扫；手机浏览器里直接打开这个链接，会跳到支付宝 App 付款。付款结果和其他方式一样，用 Webhook 和查询接口确认。重复下单会拿到新码，旧码作废。</li>
              <li>返回里的 <code>alipay_out_trade_no</code> 是发给支付宝的单号，一般和你的 <code>out_trade_no</code> 一样；万一和其他商户撞号，BBpay 会另生成一个。只有去支付宝账单里对账时才用得到它，查单和 Webhook 都用你自己的订单号。</li>
            </ul>
          </section>

          <section id="query">
            <h2>查询订单</h2>
            <p className="doc-endpoint"><span className="m get">GET</span><code>/api/vibe/orders/:out_trade_no</code></p>
            <p>
              查一笔订单的最新状态。还没付款的订单，BBpay 会实时向支付宝补查一次，所以即使 Webhook 还没到，也能马上知道买家是否付了款。
              适合在买家跳回 <code>return_url</code> 时调用。
            </p>
            <CodeBlock items={[{ label: "cURL", code: QUERY_CURL }, { label: "返回", code: QUERY_RESPONSE }]} />
            <h3>trade_status</h3>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>值</th><th>含义</th></tr></thead>
                <tbody>
                  <tr><td><code>WAIT_BUYER_PAY</code></td><td>等待付款</td></tr>
                  <tr><td><code>TRADE_SUCCESS</code></td><td>付款成功，可以发货</td></tr>
                  <tr><td><code>TRADE_FINISHED</code></td><td>交易完结（付款成功且不可退款），同样可以发货</td></tr>
                  <tr><td><code>TRADE_CLOSED</code></td><td>超时未付或已关闭</td></tr>
                </tbody>
              </table>
            </div>
            <p className="doc-small">
              只能查到用自己 Key 创建的订单，别人的订单一律返回 <code>404</code>。返回里的 <code>refunded_amount</code> 是已退成功的总额，
              <code>refunds</code> 是这笔订单的退款记录。
            </p>
          </section>

          <section id="refund">
            <h2>退款</h2>
            <p className="doc-endpoint"><span className="m post">POST</span><code>/api/vibe/refunds</code></p>
            <p>
              把一笔已付款订单的钱原路退给买家。钱从你自己的支付宝账户退出，BBpay 不经手资金；用 <code>bbp_test_</code> Key 下的单在沙箱里退。
            </p>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>参数</th><th>必填</th><th>说明</th></tr></thead>
                <tbody>
                  <tr><td><code>out_trade_no</code></td><td>是</td><td>要退款的订单号（下单时你传的那个）</td></tr>
                  <tr><td><code>out_refund_no</code></td><td>是</td><td>你的退款单号，同一笔订单里唯一。字母、数字、<code>_</code>、<code>-</code>，最长 64 位。</td></tr>
                  <tr><td><code>refund_amount</code></td><td>是</td><td>这次退多少，单位元，最多两位小数</td></tr>
                  <tr><td><code>reason</code></td><td>否</td><td>退款原因，买家在支付宝账单里能看到</td></tr>
                </tbody>
              </table>
            </div>
            <CodeBlock items={[{ label: "cURL", code: REFUND_CURL }, { label: "返回", code: REFUND_RESPONSE }]} />
            <ul className="doc-list">
              <li><code>status</code>：<code>succeeded</code> 退款成功；<code>pending</code> 支付宝还在处理或结果未知；
                <code>failed</code> 没退成（HTTP <code>422</code>，原因在 <code>error</code>，例如支付宝账户余额不足）。</li>
              <li>遇到 <code>pending</code>、超时或网络错误，用<b>同一个</b> <code>out_refund_no</code> 和金额再调一次即可，不会重复退款；
                也可以过十几秒调查询订单接口，看 <code>refunds</code> 里的状态。</li>
              <li>可以分多次部分退款，累计不能超过订单金额。全额退完后支付宝会关闭这笔交易，你还会收到 <code>order.closed</code>。</li>
              <li>退款成功会推 <code>refund.succeeded</code> 事件（下单带了 <code>notify_url</code> 的推表单）。</li>
              <li>交易完结（<code>TRADE_FINISHED</code>，超过退款期限）后支付宝不允许再退。沙箱里只能全额退一次。</li>
            </ul>
          </section>

          <section id="webhook">
            <h2>Webhook 通知</h2>
            <p>
              在后台「到账通知」（Webhook）页填一个 https 地址，订单状态变化时 BBpay 会向它发 POST。页面上还能发测试通知、看每次推送的结果、手动重发。
            </p>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>事件</th><th>什么时候</th></tr></thead>
                <tbody>
                  <tr><td><code>payment.succeeded</code></td><td>买家付款成功</td></tr>
                  <tr><td><code>order.closed</code></td><td>订单超时未付或被关闭（全额退款后也会关闭）</td></tr>
                  <tr><td><code>refund.succeeded</code></td><td>一笔退款成功。<code>data.refund</code> 是这次的退款，<code>data.refunded_amount</code> 是累计已退</td></tr>
                  <tr><td><code>webhook.test</code></td><td>你在后台点「发送测试通知」</td></tr>
                </tbody>
              </table>
            </div>
            <h3>请求内容</h3>
            <CodeBlock items={[{ label: "示例", code: WEBHOOK_SAMPLE }]} />
            <h3>验证签名</h3>
            <p>
              每个请求都带 <code>BBpay-Signature: t=时间戳,v1=签名</code>。签名是用你的 Webhook 密钥（<code>whsec_</code> 开头，在后台查看）
              对 <code>{"${t}.${原始请求体}"}</code> 做 HMAC-SHA256 得到的十六进制串。请务必：
            </p>
            <ul className="doc-list">
              <li>用<b>原始请求体</b>验签，不要先解析成 JSON 再序列化；</li>
              <li>拒绝 <code>t</code> 与当前时间相差超过 5 分钟的请求，防止重放；</li>
              <li>按 <code>data.out_trade_no</code> 去重，同一事件可能送达多次。</li>
            </ul>
            <CodeBlock items={[{ label: "Node.js", code: VERIFY_NODE }, { label: "Python", code: VERIFY_PY }]} />
            <h3>送达与重试</h3>
            <p>
              8 秒内返回 2xx 算送达（不跟随重定向）。失败后按 1 分钟、5 分钟、30 分钟、2 小时、6 小时、12 小时、24 小时重试，共 8 次，
              重试时事件 <code>id</code> 不变。测试事件不重试。
            </p>
            <p>
              支付宝的付款通知偶尔会丢。BBpay 会定期向支付宝补查下单超过 20 分钟、48 小时内还没有结果的订单，
              查到已付款或已关闭就照常推送，所以极少数 <code>payment.succeeded</code> 会比付款时间晚到。
            </p>
            <h3 id="notify-url">按单回调（notify_url）</h3>
            <p>
              下单时带 <code>notify_url</code>，这一单付款成功或关闭时，BBpay 向它 POST <code>application/x-www-form-urlencoded</code> 表单，
              重试规则同上。要先在后台「到账通知」（Webhook）页保存过一次地址，签名用的是那里的 <code>whsec_</code> 密钥。
            </p>
            <ul className="doc-list">
              <li>字段：<code>event</code>、<code>out_trade_no</code>、<code>trade_no</code>、<code>trade_status</code>、<code>amount</code>、
                <code>livemode</code>（<code>true</code> / <code>false</code>）、<code>paid_at</code>、<code>notify_id</code>、<code>timestamp</code>（秒）、<code>sign</code>。
                退款成功（<code>event=refund.succeeded</code>）时另有 <code>refund_no</code>、<code>refund_amount</code>、<code>refunded_amount</code>。</li>
              <li>验签：去掉 <code>sign</code> 和值为空的字段，按字段名升序拼成 <code>k=v&amp;k=v</code>（不做 URL 编码），
                用 <code>whsec_</code> 密钥做 HMAC-SHA256，得到的小写十六进制和 <code>sign</code> 比对；并拒绝 <code>timestamp</code> 超过 5 分钟的请求。</li>
              <li>返回任意 2xx（例如 <code>success</code>）算送达。按 <code>out_trade_no</code> 去重，核对 <code>amount</code> 后再发货。</li>
            </ul>
          </section>

          <section id="epay">
            <h2>易支付兼容（new-api、sub2api、独角数卡）</h2>
            <p>
              系统里已经有「易支付」充值的，不用调上面的接口：在后台「易支付兼容」页开通，拿到<b>网关地址</b>（<code>{BASE_URL}/epay</code>）、
              <b>商户 ID</b> 和<b>商户密钥</b>，填进系统原有的易支付配置即可，不用改代码。钱照样直接进你自己的支付宝。
              new-api、sub2api 每个字段填哪里，见 <Link href="/guide/epay">接入教程</Link>。
            </p>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>接口</th><th>用途</th></tr></thead>
                <tbody>
                  <tr><td><code>/epay/submit.php</code></td><td>表单收单（GET / POST），302 跳到支付宝收银台或 BBpay 收银页</td></tr>
                  <tr><td><code>/epay/mapi.php</code></td><td>程序化收单，返回 JSON：<code>code=1</code>、<code>trade_no</code>、<code>payurl</code>，订单码支付另有 <code>qrcode</code></td></tr>
                  <tr><td><code>/epay/api.php</code></td><td><code>act=order</code> 查单（<code>pid</code> + <code>key</code> + <code>out_trade_no</code> 或 <code>trade_no</code>，<code>status=1</code> 已付款）；<code>act=query</code> 查商户</td></tr>
                </tbody>
              </table>
            </div>
            <CodeBlock items={[{ label: "收单", code: EPAY_SUBMIT }, { label: "付款通知", code: EPAY_NOTIFY }, { label: "签名算法", code: EPAY_SIGN }]} />
            <ul className="doc-list">
              <li>只支持支付宝：<code>type</code> 不传或传 <code>alipay</code>；传 <code>wxpay</code>、<code>qqpay</code> 会被拒绝。</li>
              <li>用哪个支付宝产品收款在后台选：订单码支付（电脑上显示二维码、手机跳支付宝，不用 ICP 备案）或电脑 / 手机网站支付（按 <code>device</code> 或浏览器判断）。要和你签约的产品一致。</li>
              <li><code>notify_url</code> 必须是 https 公网地址。付款成功后 BBpay 用 GET 请求它，参数只有 <code>pid</code>、<code>trade_no</code>、<code>out_trade_no</code>、<code>type</code>、<code>name</code>、<code>money</code>、<code>trade_status</code>、<code>param</code>（下单时传了才有）和签名；
                返回纯文本 <code>success</code> 算送达，否则按 Webhook 的节奏重试。推送记录在后台「到账通知」页，可以手动重发。</li>
              <li>买家付完会回到 <code>return_url</code>，带同一套参数和签名。跳回只代表买家回来了，到账以通知或查单为准。</li>
              <li>同一个 <code>out_trade_no</code> 重复提交：没付款且金额一致就返回原订单的新链接；金额不同、已付款或已关闭会被拒绝。</li>
              <li>这些订单关闭、退款时，配了 Webhook 地址的照常收到 JSON 事件。<code>api.php</code> 暂不支持退款，请用上面的退款接口。</li>
              <li>先用沙箱的商户 ID 和密钥走一遍（沙箱付款不扣真钱），再换成正式的。</li>
            </ul>
          </section>

          <section id="errors">
            <h2>错误码</h2>
            <p>出错时返回对应的 HTTP 状态码，响应体是 <code>{"{ \"error\": \"说明\" }"}</code>，支付宝报错时还会带 <code>sub_code</code>。</p>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>状态码</th><th>原因</th><th>怎么办</th></tr></thead>
                <tbody>
                  <tr><td><code>400</code></td><td>参数缺失或格式不对</td><td>按 <code>error</code> 的说明修正参数</td></tr>
                  <tr><td><code>401</code></td><td>API Key 无效或已作废</td><td>检查请求头，或在后台新建 Key</td></tr>
                  <tr><td><code>402</code></td><td>套餐已到期且过了 3 天宽限期</td><td>在后台「账号与续费」续费</td></tr>
                  <tr><td><code>403</code></td><td>用正式 Key 下单，但还没绑定支付宝收款账户</td><td>在后台「收款账户」扫码绑定</td></tr>
                  <tr><td><code>404</code></td><td>订单不存在</td><td>确认订单号，以及是不是用同一个账号的 Key 创建的</td></tr>
                  <tr><td><code>409</code></td><td>订单号已存在（金额不同或已付款 / 已关闭）</td><td>换一个新的订单号</td></tr>
                  <tr><td><code>409</code></td><td>退款：订单未付款 / 已关闭 / 已完结，或累计退款超过订单金额</td><td>查一下订单状态和已退金额</td></tr>
                  <tr><td><code>422</code></td><td>退款没退成（原因在 <code>error</code>，例如支付宝账户余额不足）</td><td>处理后用同一个退款单号重试</td></tr>
                  <tr><td><code>502</code></td><td>支付宝返回错误</td><td>看 <code>sub_code</code>；稍后重试</td></tr>
                  <tr><td><code>503</code></td><td>服务暂时不可用</td><td>稍后重试</td></tr>
                </tbody>
              </table>
            </div>
            <p>
              打开 <code>pay_url</code> 后，支付宝收银台如果显示 <code>insufficient-user-permissions</code>（用户权限不足），
              说明你绑定的支付宝还没签约对应的产品：<code>channel=page</code> 要签「电脑网站支付」，<code>channel=wap</code> 要签「手机网站支付」。
              在支付宝商家平台 b.alipay.com →「产品中心」签约后，重新下单即可，不用重新绑定。
            </p>
            <p>
              <code>channel=qr</code> 下单返回 <code>502</code> 时，<code>error</code> 里会写明原因：常见的是还没签约「订单码支付」（<code>ACQ.ACCESS_FORBIDDEN</code>），
              或资料没补全被限额（单笔 2000 元、单日 20000 元）。
            </p>
          </section>

          <section id="sandbox">
            <h2>测试和正式</h2>
            <ul className="doc-list">
              <li>用 <code>bbp_test_</code> Key 下的单走支付宝沙箱，<code>pay_url</code> 打开的是沙箱收银台，不会扣真钱，也收不到真钱。</li>
              <li>沙箱收银台只能用支付宝沙箱买家账号付款，普通支付宝 App 扫码会提示无效。</li>
              <li>用 <code>bbp_live_</code> Key 下的单是真实收款，钱直接进你绑定的支付宝。没绑定会返回 403，先去后台「收款账户」扫码绑定。</li>
              <li>接口地址和参数两种 Key 完全一样。订单和 Webhook 里的 <code>livemode</code> 字段告诉你这笔是正式（true）还是测试（false），
                你的网站只在 <code>livemode</code> 为 true 时给买家真实发货。</li>
              <li>在后台「API 密钥」页可以分别新建测试 Key 和正式 Key，开发时用测试 Key，上线时换成正式 Key 即可。</li>
            </ul>
          </section>

          <section id="onboard">
            <h2>开通正式收款</h2>
            <p>
              正式收款时，钱直接从买家进到你自己的支付宝，BBpay 只代你调用支付宝接口，不经手资金。
              所以你的支付宝需要自己具备收款产品。按你的情况选一条路，或者用 <Link href="/guide">开通指南</Link> 一分钟自查。
            </p>
            <h3>企业</h3>
            <p>
              准备企业支付宝账号。在支付宝商家平台 b.alipay.com →「产品中心」签约「手机网站支付」和「电脑网站支付」，
              然后在后台「收款账户」扫码绑定，新建正式 Key。
            </p>
            <h3>个体户 / 小微商户</h3>
            <p>准备营业执照，支付宝账号名称要和执照一致。可以像企业一样签约手机网站支付 / 电脑网站支付，再扫码绑定。</p>
            <p>
              网站还没有 ICP 备案的，推荐签约<b>「订单码支付」</b>（原当面付扫码），下单时用 <code>channel=qr</code>。
              它不需要 ICP 备案，按支付宝要求提交门店招牌照、内景照、店名和经营地址（个人账号建议补营业执照）即可。
              没有营业执照时单笔限 2000 元、单日限 20000 元，长期有效；门店资料不全或没审过时同样限额，而且要在 30 天内补全，否则停用。
              费率 0.6%～1%，以签约页面为准。请提交真实的经营资料。
              不想自己操作商家平台，可以在后台「收款账户」→「让 BBpay 帮你开通订单码支付」填资料、传照片，由 BBpay 代你提交，审核通过后在支付宝 App 里确认即可。
            </p>
            <h3>个人（没有营业执照）</h3>
            <p>
              个人账号能签网站支付，但网站要有本人主体的 ICP 备案，而且单笔 ≤ 50 元、单日 ≤ 1000 元；没有备案只有 30 天试用。
              有真实门店或经营场所的，不用营业执照也能签<b>「订单码支付」</b>：单笔 ≤ 2000 元、单日 ≤ 20000 元，长期有效，下单用 <code>channel=qr</code>。
              我们正在接入支付宝「即刻收」：开通后，个人用实名认证的支付宝、设置好价格就能收款，
              钱同样直接进你的支付宝。在此之前，可以先用测试 Key 把接入做完，开通后换成正式 Key 即可。
            </p>
            <ul className="doc-list">
              <li>手机上付款用 <code>channel=wap</code>（需要「手机网站支付」），电脑上用 <code>channel=page</code>（需要「电脑网站支付」）。只签了其中一个，就只用对应的 <code>channel</code>。</li>
              <li>只签了「订单码支付」的，电脑和手机都用 <code>channel=qr</code>。</li>
              <li>电脑网站支付通常要求网站能正常访问，并有和支付宝账号主体一致的 ICP 备案；没有备案时，支付宝可能只给试用期或单笔、单日限额，以签约页面为准。</li>
              <li>没签约也能绑定，但买家打开收银台会看到「用户权限不足」（<code>insufficient-user-permissions</code>）。签约后重新下单即可，不用重新绑定。</li>
              <li>小程序里的 JSAPI 支付只能在支付宝小程序内拉起，网站和手机网页用不了，BBpay 暂不支持。</li>
              <li>BBpay 不会用自己的账户替你代收再转账给你。资金始终由支付宝直接结算到你的账户。</li>
            </ul>
          </section>
        </article>
      </div>
      <SiteFooter />
    </>
  );
}
