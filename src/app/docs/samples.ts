import { PUBLIC_SITE_URL } from "@/lib/public-url";
// 文档页和 /llms.txt 共用的示例代码，保证两边一致。内容是静态文本，不含用户输入。

export const BASE_URL = PUBLIC_SITE_URL;

export const CREATE_CURL = `curl -X POST ${BASE_URL}/api/vibe/orders \\
  -H "Authorization: Bearer $BBPAY_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "out_trade_no": "ORDER-1001",
    "amount": "9.90",
    "subject": "AI 简历润色 · 单次",
    "return_url": "https://your.site/thanks",
    "channel": "page"
  }'`;

export const CREATE_NODE = `// Next.js：app/api/checkout/route.ts
export async function POST(req: Request) {
  const { orderId } = await req.json();          // 你自己系统里的订单号

  const res = await fetch("${BASE_URL}/api/vibe/orders", {
    method: "POST",
    headers: {
      Authorization: \`Bearer \${process.env.BBPAY_KEY}\`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      out_trade_no: orderId,
      amount: "9.90",                              // 单位：元，字符串
      subject: "AI 简历润色 · 单次",
      return_url: "https://your.site/thanks",      // 付完跳回这里
      channel: /Mobile/i.test(req.headers.get("user-agent") ?? "") ? "wap" : "page",
    }),
  });
  const order = await res.json();
  if (!res.ok) return Response.json({ error: order.error }, { status: res.status });

  return Response.json({ pay_url: order.pay_url }); // 前端 location.href = pay_url
}`;

export const CREATE_PY = `import os, requests

res = requests.post(
    "${BASE_URL}/api/vibe/orders",
    headers={"Authorization": f"Bearer {os.environ['BBPAY_KEY']}"},
    json={
        "out_trade_no": "ORDER-1001",
        "amount": "9.90",
        "subject": "AI 简历润色 · 单次",
        "return_url": "https://your.site/thanks",
        "channel": "page",
    },
    timeout=10,
)
order = res.json()
res.raise_for_status()
print(order["pay_url"])   # 把买家重定向到这个地址`;

export const CREATE_RESPONSE = `{
  "out_trade_no": "ORDER-1001",
  "alipay_out_trade_no": "ORDER-1001",
  "livemode": false,
  "channel": "page",
  "pay_url": "https://openapi-sandbox.dl.alipaydev.com/gateway.do?..."
}`;

export const CREATE_QR_RESPONSE = `{
  "out_trade_no": "ORDER-1002",
  "alipay_out_trade_no": "ORDER-1002",
  "livemode": true,
  "channel": "qr",
  "pay_url": "https://qr.alipay.com/bax00870vif4snczy6pb002a",
  "qr_code": "https://qr.alipay.com/bax00870vif4snczy6pb002a"
}`;

export const QUERY_CURL = `curl ${BASE_URL}/api/vibe/orders/ORDER-1001 \\
  -H "Authorization: Bearer $BBPAY_KEY"`;

export const QUERY_RESPONSE = `{
  "out_trade_no": "ORDER-1001",
  "trade_no": "2026010122001400000000000001",
  "trade_status": "TRADE_SUCCESS",
  "total_amount": "9.90",
  "buyer_logon_id": "kve***@sandbox.com",
  "paid_at": "2026-11-02T08:30:10.000Z",
  "channel": "page",
  "livemode": false,
  "source": "notify_or_cache",
  "refunded_amount": "0.00",
  "refunds": []
}`;

export const REFUND_CURL = `curl -X POST ${BASE_URL}/api/vibe/refunds \\
  -H "Authorization: Bearer $BBPAY_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"out_trade_no":"ORDER-1001","out_refund_no":"ORDER-1001-R1","refund_amount":"9.90","reason":"买家申请退款"}'`;

export const REFUND_RESPONSE = `{
  "out_trade_no": "ORDER-1001",
  "out_refund_no": "ORDER-1001-R1",
  "refund_amount": "9.90",
  "status": "succeeded",
  "reason": "买家申请退款",
  "error": null,
  "created_at": "2026-11-02T09:00:00.000Z",
  "succeeded_at": "2026-11-02T09:00:01.000Z",
  "refunded_amount": "9.90",
  "livemode": false
}`;

export const WEBHOOK_SAMPLE = `POST https://your.site/api/bbpay-webhook
BBpay-Signature: t=1793608212,v1=5f3c…e81a
BBpay-Event: payment.succeeded
BBpay-Delivery: evt_9Qm3xK2pLw8r

{
  "id": "evt_9Qm3xK2pLw8r",
  "type": "payment.succeeded",
  "created": "2026-11-02T08:30:12.000Z",
  "livemode": false,
  "data": {
    "out_trade_no": "ORDER-1001",
    "trade_no": "2026010122001400000000000001",
    "trade_status": "TRADE_SUCCESS",
    "amount": "9.90",
    "subject": "AI 简历润色 · 单次",
    "channel": "page",
    "buyer_logon_id": "kve***@sandbox.com",
    "paid_at": "2026-11-02T08:30:10.000Z",
    "created_at": "2026-11-02T08:29:40.000Z"
  }
}`;

export const VERIFY_NODE = `// Next.js：app/api/bbpay-webhook/route.ts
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
  if (!ok) return new Response("bad signature", { status: 400 });

  const event = JSON.parse(body);
  if (event.type === "payment.succeeded") {
    // 按 out_trade_no 去重：同一事件可能送达多次
    await markOrderPaid(event.data.out_trade_no, event.data.amount);
  }
  return new Response("ok");                           // 8 秒内返回 2xx，否则会重试
}`;

export const VERIFY_PY = `# Flask
import hashlib, hmac, json, os, time
from flask import Flask, request

app = Flask(__name__)
SECRET = os.environ["BBPAY_WEBHOOK_SECRET"].encode()

@app.post("/api/bbpay-webhook")
def bbpay_webhook():
    body = request.get_data()                            # 原始请求体（bytes）
    header = request.headers.get("BBpay-Signature", "")
    parts = dict(kv.split("=", 1) for kv in header.split(",") if "=" in kv)
    t, v1 = parts.get("t", ""), parts.get("v1", "")
    expected = hmac.new(SECRET, t.encode() + b"." + body, hashlib.sha256).hexdigest()
    if not t.isdigit() or abs(time.time() - int(t)) > 300 or not hmac.compare_digest(v1, expected):
        return "bad signature", 400

    event = json.loads(body)
    if event["type"] == "payment.succeeded":
        mark_order_paid(event["data"]["out_trade_no"], event["data"]["amount"])  # 按订单号去重
    return "ok"`;

export const AI_PROMPT = `读一下 ${BASE_URL}/llms.txt ，用 BBpay 给我的网站接入支付宝付款：
1. 后端加一个下单接口，调 BBpay 创建订单，返回 pay_url，前端跳过去付款；
2. 加一个 Webhook 接口，验签后把订单标记为已付款；
3. API Key 和 Webhook 密钥从环境变量 BBPAY_KEY、BBPAY_WEBHOOK_SECRET 读。`;

/** 易支付兼容：插件发给 BBpay 的收单参数（submit.php / mapi.php）。 */
export const EPAY_SUBMIT = `POST ${BASE_URL}/epay/mapi.php
Content-Type: application/x-www-form-urlencoded

pid=12345678&type=alipay&out_trade_no=USR7NO1001&name=充值 100 元&money=100.00
&notify_url=https://your.site/api/user/epay/notify&return_url=https://your.site/topup
&device=pc&sign=<MD5>&sign_type=MD5

# 返回（订单码支付；网站支付时 payurl 是支付宝收银台、没有 qrcode）
{ "code": 1, "msg": "success", "trade_no": "USR7NO1001",
  "payurl": "${BASE_URL}/epay/pay/<令牌>", "qrcode": "https://qr.alipay.com/bax…", "payurl2": "https://qr.alipay.com/bax…" }`;

/** 易支付兼容：付款成功后 BBpay 发给 notify_url 的通知。 */
export const EPAY_NOTIFY = `GET https://your.site/api/user/epay/notify?pid=12345678&trade_no=USR7NO1001
  &out_trade_no=USR7NO1001&type=alipay&name=充值 100 元&money=100.00
  &trade_status=TRADE_SUCCESS&sign=<MD5>&sign_type=MD5

# 你的系统验签后返回纯文本 success；返回别的（包括 200 + fail）都会重试`;

/** 易支付签名算法（和插件里的一致，BBpay 收单、通知、跳回都用它）。 */
export const EPAY_SIGN = `// 去掉 sign、sign_type 和空值，按参数名升序拼 k=v&k=v（不做 URL 编码），接上商户密钥取 MD5
import crypto from "node:crypto";
export function epaySign(params: Record<string, string>, key: string) {
  const s = Object.keys(params)
    .filter((k) => k !== "sign" && k !== "sign_type" && params[k] !== "")
    .sort()
    .map((k) => \`\${k}=\${params[k]}\`)
    .join("&");
  return crypto.createHash("md5").update(s + key, "utf8").digest("hex");
}`;
