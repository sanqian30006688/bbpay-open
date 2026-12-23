# BBpay 合作方接口：自动生成兑换码

给合作平台（比如建站平台）用：店主在合作平台续费后，平台自动向 BBpay 要一个兑换码发给店主，店主在 BBpay 输码即可开通或续期。

## 密钥

- 在 BBpay 总后台「兑换码 → 合作方密钥」创建，前缀 `bbp_partner_`，只显示一次。
- 只能生成、查询**本合作方**的兑换码；查不到商户资料，也动不了钱。
- 可以停用、换新密钥（旧的立即失效）。每把密钥每天（北京时间）有生成上限，默认 100 个，后台可改。
- 请求头：`Authorization: Bearer bbp_partner_...`

## POST https://your-domain.example/api/partner/codes

请求体（JSON）：

| 字段 | 必填 | 说明 |
|---|---|---|
| plan | 是 | `basic` 或 `pro` |
| months | 是 | 1–24 的整数 |
| note | 否 | ≤200 字，原样保存，BBpay 后台对账时能看到，建议 `qzhan:<店铺编号>:<续费记录号>` |
| idempotency_key | 是 | 1–128 位，字母、数字和 `_ - : .`。**同一笔续费固定用同一个**；重复调用返回同一个码 |

成功：`201`（新生成）或 `200`（同一个 idempotency_key 的重放，`replayed: true`）

```json
{
  "code": "BBP-23WF-X9BP-J58X",
  "prefix": "BBP-23WF",
  "plan": "pro",
  "months": 1,
  "note": "qzhan:shop42:renew-1001",
  "idempotency_key": "qzhan-renew-1001",
  "created_at": "2026-11-02T16:15:06.868Z",
  "expires_at": null,
  "replayed": false
}
```

- 兑换码不过期（`expires_at` 恒为 null），只能用一次；兑换后店主有效期顺延 `months` 个月（没过宽限期从原到期日顺延，否则从兑换当天算），套餐改成码上的套餐。
- BBpay 不保存码原文：重放时用密钥和 idempotency_key 重新算出同一个码。**换新密钥后，旧的 idempotency_key 不能再取回原码**（返回 409），所以请在拿到码后自己保存或尽快发给店主。

## GET https://your-domain.example/api/partner/codes/{ref}

`ref` 可以是 idempotency_key、完整兑换码，或前缀 `BBP-XXXX`（前缀可能对应多个，最多返回 20 个，新的在前）。

```json
{
  "codes": [{
    "prefix": "BBP-23WF", "plan": "pro", "months": 1, "note": "qzhan:shop42:renew-1001",
    "idempotency_key": "qzhan-renew-1001", "created_at": "2026-11-02T16:15:06.868Z",
    "status": "redeemed", "redeemed_at": "2026-11-02T16:15:23.959Z", "merchant": "co***@example.com"
  }]
}
```

`status`：`unused` 未使用 / `redeemed` 已兑换 / `revoked` 已被 BBpay 作废。`merchant` 是脱敏后的店主邮箱。

## 错误

响应体统一是 `{ "error": "中文说明", ... }`。

| HTTP | 什么时候 |
|---|---|
| 400 | 参数缺失或格式不对（plan / months / note / idempotency_key） |
| 401 | 密钥无效、已停用或已换新 |
| 404 | GET 时没找到 |
| 409 | idempotency_key 已用过但 plan / months / note 不同，或密钥换新后无法取回原码；附 `existing: { prefix, plan, months, note }` |
| 429 | 今天已达每日上限（北京时间零点重置） |
| 500 / 503 | BBpay 临时故障，用同一个 idempotency_key 重试即可 |

## 店主怎么用

- 新店主：https://your-domain.example/signup →「有兑换码？」→ 填码，不用付款直接开通。
- 老店主：登录后「账号」页 → 兑换。
- 兑换码只管 BBpay 月费；店主仍要自己在「收款账户」绑定支付宝、创建正式 Key。

## 续期时自动兑换（用店主自己的 BBpay Key）

合作平台如果保存了店主的 BBpay API Key（测试或正式都行），可以在拿到兑换码后直接替店主兑换，店主不用再操作：

`POST https://your-domain.example/api/vibe/redeem`，`Authorization: Bearer <店主的 bbp_live_ 或 bbp_test_ Key>`，body `{ "code": "BBP-XXXX-XXXX-XXXX" }`

```json
{
  "plan": "pro",
  "months": 2,
  "expires_at": "2027-01-03",
  "grace_until": "2027-01-06",
  "previous_plan": "basic",
  "plan_changed": true,
  "redeemed_at": "2026-11-02T16:47:03.663Z",
  "replayed": false
}
```

- `expires_at` 是北京时间日期（含当天），之后还有 3 天宽限期（`grace_until`）。没过宽限期从原到期日顺延，过了从兑换当天算。
- 套餐改成码上的套餐（`plan_changed` 告诉你有没有变）。
- 同一个店主重复兑换同一个码：不会重复加时间，返回 200 和 `replayed: true`，可以放心重试。
- 已暂停（过了宽限期）的店主也能兑换，兑换后立即恢复下单。
- 错误：400 格式不对；401 Key 无效；404 码不存在；409 码已被别的店主用过或已作废；429 一小时内失败太多次（每个店主 20 次）。
- 长期有效的店主（`expires_at` 为 null）不能兑换：返回 409 `{ "error": "...", "reason": "lifetime_account" }`，有效期和套餐都不变，码不会被占用（状态仍是 `unused`，可以留给别的店主）。建议兑换前先调 `GET /api/vibe/account`，`expires_at` 为 null 就不要给这个店主发码。

`GET https://your-domain.example/api/vibe/account`（同样用店主的 Key）→ `{ name, plan, expires_at, grace_until, status: "trial"|"active"|"grace"|"suspended", livemode }`，用来在店铺后台显示有效期、做到期提醒。`expires_at` 为 null 表示长期有效。`trial` = 店主自己免费注册、还没付过月费也没兑换：沙箱能用，正式收款会返回 402，兑换一个码就变成 `active`。
