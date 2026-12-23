import type { Metadata } from "next";
import { requireMerchant } from "@/lib/merchants/session";
import { getEndpoint, listDeliveries, retryDue } from "@/lib/webhooks/deliver";
import { deleteWebhookAction, resendAction, rotateSecretAction } from "./actions";
import { EndpointForm, SecretBox, TestButton } from "./WebhookForms";
import { CopyButton } from "../CopyButton";
import { More } from "../guide";

export const metadata: Metadata = { title: "到账通知 · BBpay" };

const fmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});

const EVENT_LABEL: Record<string, string> = {
  "payment.succeeded": "付款成功", "order.closed": "订单关闭", "refund.succeeded": "退款成功", "webhook.test": "测试",
};

const SAMPLE = `{
  "id": "evt_9Qm3x…",
  "type": "payment.succeeded",
  "created": "2026-11-02T08:30:12.000Z",
  "livemode": false,
  "data": {
    "out_trade_no": "ORDER-1001",
    "trade_no": "2026010122001400000000000001",
    "trade_status": "TRADE_SUCCESS",
    "amount": "9.90",
    "subject": "AI 简历润色 · 单次",
    "channel": "wap",
    "buyer_logon_id": "kve***@sandbox.com",
    "paid_at": "2026-11-02T08:30:10.000Z",
    "created_at": "2026-11-02T08:29:40.000Z"
  }
}`;

const VERIFY = `// Next.js：app/api/bbpay-webhook/route.ts
import crypto from "node:crypto";

export async function POST(req: Request) {
  const body = await req.text();                       // 一定要用原始请求体验签
  const header = req.headers.get("bbpay-signature") ?? "";
  const { t, v1 } = Object.fromEntries(header.split(",").map((kv) => kv.split("=")));
  const expected = crypto.createHmac("sha256", process.env.BBPAY_WEBHOOK_SECRET!)
    .update(\`\${t}.\${body}\`).digest("hex");
  const fresh = Math.abs(Date.now() / 1000 - Number(t)) < 300;   // 拒绝 5 分钟前的请求，防重放
  const ok = fresh && v1?.length === expected.length
    && crypto.timingSafeEqual(Buffer.from(v1, "hex"), Buffer.from(expected, "hex"));
  if (!ok) {
    return new Response("bad signature", { status: 400 });
  }
  const event = JSON.parse(body);
  if (event.type === "payment.succeeded") {
    // 按 out_trade_no 去重：同一事件可能送达多次
    await markOrderPaid(event.data.out_trade_no, event.data.amount);
  }
  return new Response("ok");                           // 8 秒内返回 2xx，否则会重试
}`;

/** 到账通知（Webhook）/dashboard/webhook：三步设置（地址、密钥、测试）、推送记录，开发者的规则和示例收在最下面。 */
export default async function WebhookPage() {
  const m = await requireMerchant();
  await retryDue(5).catch(() => 0); // 顺手补发到期的重试
  const [ep, deliveries] = await Promise.all([getEndpoint(m.id), listDeliveries(m.id, 50)]);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>到账通知</h1>
          <div className="sub">
            买家付完钱，BBpay 马上通知你的网站，你的网站才能自动发货、开通会员。技术上叫 Webhook。
            用易支付接入的不用管这一页。
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-h"><h3>三步设置好</h3></div>
        <ol className="g-steps">
          <li>
            <b>让你的网站准备一个接收通知的地址</b>
            <span>一般长这样：https://你的网站/api/bbpay-webhook。AI 做的网站，AI 会告诉你地址是什么；自己写代码的，照本页最下面的示例写。</span>
          </li>
          <li>
            <b>把地址填在这里，点保存</b>
            <EndpointForm url={ep?.url ?? null} />
            {ep && (
              <>
                <div className="hook-row">
                  <span className="prodtype">保存后得到的签名密钥：填到你网站服务器的 BBPAY_WEBHOOK_SECRET 里，用来确认通知真的是 BBpay 发的</span>
                  <SecretBox secret={ep.secret} />
                </div>
                {/* 这两个按钮点一下就生效，收起来放，免得手滑让网站收不到通知 */}
                <div style={{ marginTop: 12 }}>
                  <More title="换密钥，或者删除到账通知">
                    <p className="g-note">
                      这两个操作点了<b>马上生效</b>。换密钥后，要把新密钥填到你网站的 BBPAY_WEBHOOK_SECRET 里，不然网站会不认 BBpay 发的通知；
                      删除后，BBpay 不再往这个地址发通知，靠它自动发货的网站就收不到了。不确定就不要点。
                    </p>
                    <div className="row-actions" style={{ marginTop: 10, justifyContent: "flex-start" }}>
                      <form action={rotateSecretAction}><button className="btn-quiet" type="submit">换一个新密钥（旧的立即失效）</button></form>
                      <form action={deleteWebhookAction}><button className="btn-danger" type="submit">删除到账通知</button></form>
                    </div>
                  </More>
                </div>
              </>
            )}
          </li>
          <li>
            <b>发一条测试通知，看你的网站收不收得到</b>
            {ep ? <TestButton /> : <span>先做完第 2 步，这里会出现「发送测试通知」按钮。</span>}
            <span>下面的推送记录里显示「已送达」，就设置好了。显示失败的话，把「详情」里的报错发给帮你做网站的人或 AI。</span>
          </li>
        </ol>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>推送记录</h3><span className="prodtype">最近 50 条</span></div>
        {deliveries.length === 0 ? <div className="empty">还没有推送记录。{ep ? "点上面第 3 步的「发送测试通知」试一下。" : "先在上面填一个接收地址。"}</div> : (
          <div className="tbl-wrap">
            <table>
              <thead><tr><th>时间</th><th>事件</th><th>订单号</th><th>结果</th><th>尝试</th><th>详情</th><th /></tr></thead>
              <tbody>
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="num">{fmt.format(new Date(d.createdAt))}</td>
                    <td>{EVENT_LABEL[d.eventType] ?? d.eventType}</td>
                    <td><span className="mono">{d.outTradeNo ?? "—"}</span></td>
                    <td>
                      {d.status === "succeeded" ? <span className="chip ok">已送达 {d.lastStatusCode}</span>
                        : d.status === "failed" ? <span className="chip bad">失败</span>
                        : <span className="chip warn">{d.attempts === 0 ? "发送中" : `等待重试 · ${fmt.format(new Date(d.nextAttemptAt))}`}</span>}
                    </td>
                    <td className="num">{d.attempts}</td>
                    <td className="wrap-cell">
                      {d.lastError && <div>{d.lastError}</div>}
                      <details><summary>请求内容</summary><pre className="codeblock">{prettyJson(d.payload)}</pre></details>
                    </td>
                    <td className="amt">
                      <form action={resendAction}>
                        <input type="hidden" name="id" value={d.id} />
                        <button className="btn-quiet" type="submit">重发</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <More title="给开发者：通知规则、内容和验签示例">
          <div className="auth" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
            <div><span>事件</span><span>payment.succeeded · order.closed · refund.succeeded</span></div>
            <div><span>签名</span><span className="mono">BBpay-Signature: t=…,v1=…</span></div>
            <div><span>成功</span><span>8 秒内返回 2xx</span></div>
            <div><span>失败重试</span><span>1分 · 5分 · 30分 · 2时 · 6时 · 12时 · 24时</span></div>
            <div><span>去重</span><span>同一事件可能送达多次，按 out_trade_no 去重</span></div>
          </div>
          <div>
            <div className="panel-h"><h3>请求内容示例</h3><span className="prodtype">POST · application/json</span></div>
            <pre className="codeblock">{SAMPLE}</pre>
          </div>
          <div>
            <div className="panel-h"><h3>验签示例</h3><span className="copy-inline"><CopyButton text={VERIFY} /></span></div>
            <pre className="codeblock">{VERIFY}</pre>
          </div>
        </More>
      </div>
    </>
  );
}

function prettyJson(s?: string): string {
  if (!s) return "";
  try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; }
}
