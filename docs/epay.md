# 易支付协议兼容（new-api、sub2api、独角数卡）

很多 AI 中转站和发卡站（new-api、sub2api、独角数卡、V2Board……）的充值模块内置「易支付」协议。BBpay 提供这套协议的兼容入口，站长只要把三个值填进原有配置就能用 BBpay 收支付宝，不用改代码。

**只借用协议格式，不改资金路径**：BBpay 用商户授权的 `app_auth_token` 代商户向支付宝下单，钱直接进商户自己的支付宝，BBpay 不经手。对外请写「兼容易支付接口格式」，不要把 BBpay 说成「易支付平台」。

## 商户怎么用

面向站长的图文教程（new-api、sub2api 每个字段填哪里）：`/guide/epay`（`src/app/guide/epay/page.tsx`）。

1. 后台 `/dashboard/epay` 开通（沙箱、正式各一套），拿到：
   - 网关地址：`https://your-domain.example/epay`（要求以 `/` 结尾的系统填 `https://your-domain.example/epay/`，要完整地址的填 `…/epay/submit.php`）
   - 商户 ID（pid）：8 位数字
   - 商户密钥：32 位字母数字（MD5 签名用，可在后台重置，pid 不变）
2. 选收款产品：订单码支付（默认，不用 ICP）或电脑 / 手机网站支付。要和商户在支付宝签约的产品一致。
3. 正式收款前先在「收款账户」绑定支付宝。

| 系统 | 网关 | 商户 ID | 密钥 |
| --- | --- | --- | --- |
| new-api | 支付地址 | 易支付商户 ID | 易支付商户密钥 |
| sub2api | apiBase | pid | pkey |
| 独角数卡等 | 支付网关 | 商户 ID | 商户密钥 |

new-api 的「服务器地址」必须是 https 公网地址（拼 notify_url 用）。

## 接口

| 接口 | 说明 |
| --- | --- |
| `GET/POST /epay/submit.php` | 表单收单。网站支付：302 到支付宝收银台；订单码：302 到 BBpay 收银页 `/epay/pay/<令牌>`（电脑显示二维码，手机跳支付宝） |
| `GET/POST /epay/mapi.php` | 程序化收单，返回 `{ code: 1, msg, trade_no, payurl, qrcode?, payurl2? }`，失败 `{ code: -1, msg }`（HTTP 200） |
| `GET/POST /epay/api.php` | `act=order`（pid + key + out_trade_no 或 trade_no）查单，`status` 1 = 已付款；`act=query` 查商户。不支持 `act=refund` |

参数可以放查询串、表单体，或两处放同一个值（sub2api 查单就是这样）；同一参数两处值不同会被拒绝。

收单参数：`pid`、`type`（`alipay` 或不传）、`out_trade_no`（字母数字 `_` `-`，≤64）、`money`、`name`、`notify_url`（https）、`return_url`、`param`（≤512，原样带回）、`device`（`mobile` = 手机）、`clientip`、`sign`、`sign_type`。

## 签名

去掉 `sign`、`sign_type` 和空值，按参数名 ASCII 升序拼 `k=v&k=v`（值不做 URL 编码），末尾直接接商户密钥，取 MD5 小写 hex。实现：`src/lib/epay/rules.ts`，单测里的对照值由 Python hashlib 独立算出。

## 付款通知

付款成功（支付宝异步通知，或收银页 / 查单补查到）后，BBpay 用 GET 请求 `notify_url`：

```
pid, trade_no (BBpay 单号), out_trade_no, type, name, money, trade_status=TRADE_SUCCESS, param?, sign, sign_type=MD5
```

- 只发这几个字段：sub2api 会拒绝带额外字段的回调。`name` 里的 `&` 换成全角 `＆`（go-epay 拒绝值里带 `&`）。
- 商户返回纯文本 `success`（不分大小写）才算送达；new-api 处理失败会回 `200 fail`，所以不能只看状态码。
- 失败按 Webhook 的节奏重试（1 分、5 分、30 分、2 时、6 时、12 时、24 时），记录在 `webhook_deliveries`（`format = 'epay'`），商户在后台「到账通知」（Webhook）页能看到、能重发。签名用发送时该 pid 的密钥。
- `return_url`：网站支付付完先回 BBpay 收银页，确认到账后带同一套参数和签名跳到商户的 `return_url`。跳回不代表到账。
- 这类订单的关闭、退款事件没有易支付格式；商户配了 Webhook 地址就照常推 JSON。

## 代码位置

- `src/lib/epay/rules.ts` 签名、参数校验（纯函数，有单测）
- `src/lib/epay/handlers.ts` 三个接口；`src/app/epay/*.php/route.ts` 路由
- `src/lib/epay/store.ts` 表 `epay_accounts`（pid、密钥、收款产品）、`epay_orders`（回调要带回的字段、收银页令牌）
- `src/lib/epay/cashier.ts` + `src/app/epay/pay/[token]` 收银页
- `src/lib/orders/place.ts` 下单公共逻辑（和 `/api/vibe/orders` 共用）；`orders.notify_format = 'epay'`
- `src/lib/webhooks/deliver.ts` 通知发送（`format = 'epay'` 分支）
