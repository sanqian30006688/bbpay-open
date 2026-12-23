# Webhook（付款通知商户）

商户在后台「到账通知」（Webhook）页填一个 https 地址。订单状态往前走时，BBpay 向这个地址发 POST：

| 事件 | 什么时候 |
| --- | --- |
| `payment.succeeded` | 买家付款成功（TRADE_SUCCESS，或直接 TRADE_FINISHED） |
| `order.closed` | 订单超时未付或被关闭（TRADE_CLOSED） |
| `webhook.test` | 后台点「发送测试通知」 |

触发来源：支付宝异步通知，或者商户调 `GET /api/vibe/orders/:no` 时查单补到了新状态。两者都只在状态真的变化时推一次。

## 请求

- 请求体：`{ id, type, created, livemode, data: { out_trade_no, trade_no, trade_status, amount, subject, channel, buyer_logon_id, paid_at, created_at } }`
- 请求头：`BBpay-Signature: t=<unix 秒>,v1=<hex>`、`BBpay-Event`、`BBpay-Delivery`
- 签名：`v1 = HMAC-SHA256(whsec_ 密钥, "${t}.${原始请求体}")`。商户必须用原始请求体验签，并拒绝 `t` 与当前时间相差超过 5 分钟的请求。
  验签示例在后台「到账通知」页，规则实现见 `src/lib/webhooks/sign.ts`。

## 送达和重试

- 8 秒内返回 2xx 算送达，不跟随重定向。
- 失败按 1 分钟、5 分钟、30 分钟、2 小时、6 小时、12 小时、24 小时重试，共 8 次；测试事件不重试。
- 重试由三处触发：每条支付宝通知进来时、商户打开「到账通知」页时、每天一次的定时任务 `/api/cron/webhooks`
  （Vercel Hobby 套餐定时任务只能每天一次；升级 Pro 后可以改成每几分钟）。
- 同一事件重试时 `id` 不变；商户应按 `data.out_trade_no` 做幂等。
- 后台可以对任意一条点「重发」。
- 易支付兼容入口下的单，付款成功改为按易支付格式 GET 商户的 notify_url（回 `success` 才算送达），同一张表、同样的重试，见 [epay.md](epay.md)。

## 补查待付款订单（兜住丢了的支付宝通知）

支付宝的异步通知偶尔会丢，订单就一直「待付款」，商户也收不到 `payment.succeeded`。`sweepPendingOrders`（`src/lib/orders/sync.ts`）
向支付宝 `trade.query` 补查，状态变了就照常写库、推通知（BBpay 格式或易支付格式都走 `onOrderUpdated`）。

- 补查范围（`src/lib/orders/sweep-rules.ts`，有单测）：还在 `WAIT_BUYER_PAY`、下单超过 20 分钟、48 小时以内；同一单 1 小时内不重复查（`orders.last_synced_at`）。
- 触发：每天的 `/api/cron/daily` 查最多 300 单；每条支付宝通知、每次下单（`/api/vibe/orders`、易支付收单）响应后顺手查 3 单。
- `claimSweepBatch` 用 `for update skip locked` 领单并同时写 `last_synced_at`，并发的几次补查不会查同一单。
- 正式单要商户还绑着收款账户（`app_auth_token`）才查；支付宝查不到（买家没打开收银台）就跳过。

## 安全

- 正式环境只允许 https，拒绝本机和内网地址。
- 密钥只有商户自己在后台能看到，可以随时换新密钥（旧密钥立即失效）。
- 可选环境变量 `CRON_SECRET`：设了之后 `/api/cron/webhooks` 只接受 Vercel 定时任务的调用。
