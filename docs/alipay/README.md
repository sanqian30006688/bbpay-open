# 支付宝开放平台 API 参考（BBpay 开发用）

整理日期：2026-11-01。来源均为 opendocs.alipay.com 公开文档（以支付宝官方最新文档为准）。下文提到的 `栏目-文档ID` 对应 `https://opendocs.alipay.com/<栏目>/<ID>`；想存一份原文到本地，可以用 `scripts/alipay-docs/` 里的抓取脚本。

> 标注「⚠️待确认」的地方，文档之间有出入或没写清楚，上线前要找支付宝核实。

---

## 0. 基础信息

| 项 | 值 |
| --- | --- |
| 生产网关 | `https://openapi.alipay.com/gateway.do` |
| 沙箱网关 | `https://openapi-sandbox.dl.alipaydev.com/gateway.do` |
| 签名算法 | RSA2（推荐）。密钥方式或公钥证书方式；资金支出类接口（如 `alipay.fund.trans.uni.transfer`）必须用证书方式 |
| 编码 / 格式 | `charset=utf-8`，`format=JSON`，`version=1.0` |
| Node SDK | npm `alipay-sdk`（官方，Node ≥ 8）。官方示例：`new AlipaySdk({ appId, privateKey, alipayPublicKey, gateway, appAuthToken })`，页面跳转类用 `pageExec()`，普通接口用 `exec()`，验通知签名用 `checkNotifySign()`。GET/POST、单次调用传 token 等细节以 SDK README 为准 |
| 官方 MCP | `npx -y @alipay/mcp-server-alipay`（见 §6） |
| 公共错误码 | https://opendocs.alipay.com/common/02km9f |

**私钥安全**：官方要求不要把私钥写进源码或普通配置文件，放在专用的私钥文件/密钥服务里（Vercel/服务器上用环境变量 + secret 管理）。

**文档抓取技巧**：大部分页面可直接 `curl https://opendocs.alipay.com/<栏目>/<ID>.md` 拿 Markdown；栏目索引在 `/<栏目>/llms.txt`（栏目：`isv` `open` `common` `mini`）。新版 API 页（如分账接口）和部分接入指南没有 .md，要用 Playwright 渲染，脚本在 [`scripts/alipay-docs/`](../../scripts/alipay-docs)。

---

## 1. 第三方应用（BBpay 作为服务商）

来源：`isv-03kvcj` `isv-03kq01` `isv-0hah1x` `isv-03l4kh`

1. 用**支付宝企业账号**登录开放平台控制台 → 创建「第三方应用」（每个服务商最多 10 个），绑定服务商账号（绑定后不能改）。
2. 开发设置必填：**接口加签方式**、**授权回调地址**（redirectUri 必须和这里一致）。选填但 BBpay 需要：**应用网关**（收授权通知、消息）、服务器 IP 白名单、接口内容加密（AES）。
3. 在「授权范围选择」里**一次性勾好所有产品**：电脑网站支付、商家分账、代开发核心 API 包等。授权后再加产品需要商家重新授权。
4. 提交审核，**上线后**商家才能授权。

代开发网页应用的整体流程（`isv-03l4kh`）：商家自己创建网页/移动应用 → 服务商获取商家授权 → （可选）代申请隐私信息 → 代调用接口。

---

## 2. 商家授权：拿到 app_auth_token

来源：`isv-04h3ue`（接入指南）`isv-0ie70v` `isv-0hamo9`（FAQ）`isv-08pi64`（全权委托）

### 2.1 授权链接

**指定应用授权（推荐，支持全权委托）**

```text
PC：
https://b.alipay.com/page/message/tasksDetail?bizData=UrlEncode({"platformCode":"O","taskType":"INTERFACE_AUTH","agentOpParam":{"redirectUri":"{redirectUri}","appTypes":["WEBAPP"],"isvAppId":"{第三方应用APPID}","state":"{base64}"}})

移动端二维码（startapp 的 appId 固定，不要改）：
alipays://platformapi/startapp?appId=2021003130652097&page=pages%2Fauthorize%2Findex%3FbizData%3DUrlEncode({同上 JSON})
```

- `platformCode` 是大写字母 **O**，不是数字 0；`taskType` 固定 `INTERFACE_AUTH`。
- `appTypes` 可选 `MOBILEAPP` `WEBAPP` `PUBLICAPP` `TINYAPP`。**商家账号下必须已经有对应类型的应用**，否则授权页没有可选应用。BBpay 用 `["WEBAPP"]`。
- `state` ≤100 字符，**必须 base64**，用来带 BBpay 自己的商户 ID。

```js
// Node 拼接示例
const bizData = encodeURIComponent(JSON.stringify({
  platformCode: 'O', taskType: 'INTERFACE_AUTH',
  agentOpParam: { redirectUri, appTypes: ['WEBAPP'], isvAppId, state: Buffer.from(merchantId).toString('base64') },
}));
const pcLink = `https://b.alipay.com/page/message/tasksDetail?bizData=${bizData}`;
const qrcode = `alipays://platformapi/startapp?appId=2021003130652097&page=pages%2Fauthorize%2Findex%3FbizData%3D${bizData}`;
```

**单个应用授权**（商家只有一个应用；不支持小程序；不支持全权委托）

```text
https://openauth.alipay.com/oauth2/appToAppAuth.htm?app_id={第三方应用APPID}&redirect_uri={UrlEncode(redirect_uri)}&state={base64}
```

也可以在控制台「商家授权 → 邀请商家授权」直接生成链接/二维码，或按商家账号单独邀请。

### 2.2 回调

商家确认后跳到 redirectUri：

```text
https://bbpay.example/api/alipay/auth/callback?app_id=2021000000000318&source=alipay_app_auth&application_type=WEBAPP&app_auth_code=P1798b...&state=...
```

- 带 `source=alipay_app_auth` 可以和用户授权区分。
- `app_auth_code` 一次性；单个授权 **24 小时**有效，批量授权 **10 分钟**有效。

### 2.3 换 token：`alipay.open.auth.token.app`

用 BBpay 第三方应用自己的 APPID/私钥调用（不带 app_auth_token）。

| 请求 biz_content | 说明 |
| --- | --- |
| `grant_type` | `authorization_code`（用 code 换）或 `refresh_token`（刷新） |
| `code` | grant_type=authorization_code 时必填 |
| `refresh_token` | grant_type=refresh_token 时必填 |

响应：`user_id`（商家 2088 号）、`auth_app_id`（商家应用 APPID）、`app_auth_token`、`app_refresh_token`、`re_expires_in`。`expires_in` 已作废。商家一次授权多个应用时返回 `tokens[]` 数组。

**token 规则**
- `app_auth_token` 在没有重新授权、取消授权、刷新的情况下**永久有效**。
- 商家**重复授权会让旧 token 失效**（落库时按 `auth_app_id` 覆盖，别按 user_id）。
- 授权记录不能删除；只有商家能解除授权，服务商不能。
- 查询授权信息：`alipay.open.auth.token.app.query`（返回 `is_by_app_auth` 表示是否全权委托）。
- 给未全权委托的商家再发邀约：`alipay.open.auth.appauth.invite.create`（同一 APPID 每天限 2 次）。

### 2.4 通知

- 商家**通过链接/二维码授权不会触发授权通知**，只能靠回调拿 code。服务市场订购、代创建小程序、「签约即授权」才会推 `open_app_auth_notify` 到应用网关（`isv-03kqzi`，POST，biz_content.detail 里直接有 app_auth_token；按 `auth_time` 做幂等）。
- 订阅 `alipay.open.auth.appauth.cancelled`（开发设置 → 消息服务 → From 平台）得知商家取消授权。

### 2.5 全权委托

商家在授权页勾选「全权委托开发授权」后，服务商以后新增的产品无需商家再确认；但「少量涉及资金和数据风险的产品」不覆盖，仍需单独授权。⚠️待确认：电脑网站支付、商家分账是否在覆盖范围内。

---

## 3. 代商家调用（所有业务接口通用）

来源：`isv-01jg7a`

- `app_id` = **BBpay 第三方应用 APPID**；私钥、支付宝公钥都用**第三方应用的**。
- 额外公共参数 `app_auth_token` = 该商家的 token。不传则支付宝认为是 BBpay 自己在交易。
- biz_content 里如需 app_id，填商家应用的 APPID。
- 前提：商家应用已授权给 BBpay，且商家**已开通**对应产品。查开通状态：`alipay.open.agent.signstatus.query`（产品码见 §5.5）。

```js
// 官方示例的写法：每个商家一个实例，构造时传 appAuthToken
const sdk = new AlipaySdk({ appId: ISV_APP_ID, privateKey: ISV_PRIVATE_KEY, alipayPublicKey: ISV_ALIPAY_PUBLIC_KEY,
  gateway: 'https://openapi.alipay.com/gateway.do', appAuthToken: merchant.appAuthToken });
const res = await sdk.exec('alipay.trade.query', { bizContent: { out_trade_no } });
// 也可单次调用传 app_auth_token（各语言 SDK 都支持，Node 的具体写法查 alipay-sdk README）
```

---

## 4. 电脑网站支付（vibe pay）

来源：`open-00dn7j` `open-01didh` `open-00dn7k` `open-028r8t` `open-00dn7l` `open-00dn7o` `open-03axlu`

### 4.1 准入与限额

- 商家**自助开通**：企业、个人、个体户都可以（个人无营业执照：单笔 ≤50 元、单日 ≤1000 元）。网站需 ICP 备案且主体一致，否则 30 天试用。
- **服务商用接口代开通**（`alipay.open.agent.common.sign`，产品码 `FAST_INSTANT_TRADE_PAY`）：只支持**企业账号或个体工商户**，必须有营业执照，网站必须 ICP 备案且备案主体与支付宝账户主体一致（`isv-04ekhb`）。
- 资料部分不合格时额度受限：单笔 ≤2000 元、单日 ≤20000 元（`open-03axlu`）。
- 费率 0.6%。

### 4.2 下单：`alipay.trade.page.pay`

页面跳转接口，服务端用 SDK 生成表单/URL 返回给浏览器。

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `out_trade_no` | 是 | ≤64，字母数字下划线，商户端唯一 |
| `total_amount` | 是 | 元，两位小数，[0.01, 100000000] |
| `subject` | 是 | ≤256 |
| `product_code` | 是 | 固定 `FAST_INSTANT_TRADE_PAY` |
| `qr_pay_mode` | 否 | `0/1/3` 订单码前置模式（在自己页面用 iframe 嵌二维码，不跳转；iframe 有最小尺寸要求），`4` 配 `qrcode_width` 自定义宽度 |
| `time_expire` | 否 | 绝对超时 `yyyy-MM-dd HH:mm:ss`；沙箱不能超过当前 +15h |
| `extend_params.royalty_freeze` | 否 | `"true"` 冻结资金以便分账（§5） |
| `extend_params.sys_service_provider_id` | 否 | 系统商 PID，「系统商返佣数据提取的依据」（⚠️待确认线上产品是否有返佣） |
| `business_params` | 否 | 如 `{"mc_create_trade_ip":"用户IP"}`；不传 IP 可能报 `ACQ.RISK_MERCHANT_IP_NOT_EXIST` |
| `passback_params` | 否 | 原样回传，需 UrlEncode |
| 公共参数 `return_url` / `notify_url` | 否 | 同步跳回 / 异步通知地址 |

```js
// 官方 Node 示例（open-028r8t）；默认返回自动提交的 form 表单 HTML，返回 URL 的写法见 SDK README
// 公共参数 notify_url / return_url 的传法见 SDK README
const result = await sdk.pageExec('alipay.trade.page.pay', {
  bizContent: { out_trade_no, total_amount: '9.90', subject, product_code: 'FAST_INSTANT_TRADE_PAY' },
});
```

### 4.3 异步通知（notify_url）

- POST 表单；只有 `TRADE_SUCCESS` 默认触发（`TRADE_FINISHED`/`WAIT_BUYER_PAY`/`TRADE_CLOSED` 默认不推）。
- 必须返回纯文本 `success`，否则按 **4m、10m、10m、1h、2h、6h、15h** 重试；同一通知重试时 `notify_id` 不变（用它去重）。notify_url 不能重定向。
- 验签：去掉 `sign`、`sign_type`，其余参数 url_decode 后按 key 排序拼接，用支付宝公钥 RSA2 验签（SDK：`sdk.checkNotifySign(params)`）。
- 验签后还要校验：`out_trade_no` 是本系统订单、`total_amount` 一致、`seller_id` 对应该商家、`app_id` 正确。
- 只有 `TRADE_SUCCESS` / `TRADE_FINISHED` 算付款成功。
- **必须同时接主动查询**：没收到通知时调 `alipay.trade.query`；仍是 `WAIT_BUYER_PAY` 就先 `alipay.trade.close` 再重新下单，防重复支付。
- ⚠️待确认：代调用场景下通知用哪套公钥验签（应为第三方应用对应的支付宝公钥），以及 `auth_app_id` 的取值（文档写「暂不开放第三方应用授权，因此 auth_app_id=app_id」，与代开发说明矛盾）。

### 4.4 其他接口

| 接口 | 用途 | 原文 |
| --- | --- | --- |
| `alipay.trade.query` | 查单；`query_options:["trade_settle_info"]` 查**分账结果**（电脑网站支付只能用这个查分账，不能用 settle.query） | `open-028woa` |
| `alipay.trade.close` | 关闭未付款订单 | `open-028wob` |
| `alipay.trade.refund` | 退款，可多次，累计不超过实付；也用于退分账 | `open-028sm9` |
| `alipay.trade.fastpay.refund.query` | 退款查询（返回 10000 只代表查询成功） | `open-028sma` |
| `alipay.data.dataservice.bill.downloadurl.query` | 对账单下载地址 | `open-028woc` |

### 4.5 沙箱

- 控制台 → 沙箱，拿沙箱 APPID/密钥，网关用沙箱地址。page.pay、query、refund、refund.query、close、账单都支持。
- 只能用沙箱账号余额支付；扫码要用「沙箱版支付宝」App。
- 沙箱退款金额必须等于支付金额，每笔只能退一次。
- 商家分账也支持沙箱。⚠️ 第三方应用授权在沙箱里的可用性没查到明确说明（支持社区有「沙箱测试第三方应用授权失败」的问题）。

---

## 5. 商家分账（BBpay 抽佣）

来源：`open-009yj8` `fz-02c7hn` `fz-009yja` `fz-06n8jf` `api-bind` `api-settle` `api-settlequery`

### 5.1 前提

- 商家须先签约**电脑网站支付 / APP 支付 / 手机网站支付至少一款**（线上场景）。也就是说，**分账依赖 vibe pay**，被 ICP 卡住的商家也用不了分账。
- 准入：产品介绍写「企业、个人、个体户」；但服务商协助开通的表格写「企业账号；个体户仅支持服务商代申请」。⚠️待确认：个人账号能否开通分账。
- 免费。分账收入方（BBpay）必须是已实名的支付宝账户。

### 5.2 流程

1. **绑定关系** `alipay.trade.royalty.relation.bind`：把 BBpay 的支付宝账户加为商家的分账收入方。无需收入方确认；单次 ≤20 个，每个商家最多 2 万个。**绑定后等 30 秒**再分账。解绑 `...relation.unbind`，查询 `...relation.batchquery`。
2. **下单**时（可选）传 `extend_params.royalty_freeze=true`，资金冻结在商家余额里防挪用；30 天后自动解冻。
3. 交易 `TRADE_SUCCESS` 后（建议 **30 秒后**）调 **`alipay.trade.order.settle`** 分账。
4. 冻结模式下最后一次传 `extend_params.royalty_finish=true` 解冻剩余资金。
5. 查询：电脑网站支付用 `alipay.trade.query` + `trade_settle_info`；其他用 `alipay.trade.order.settle.query`。剩余可分金额：`alipay.trade.order.onsettle.query`。最高比例：`alipay.trade.royalty.rate.query`。
6. 异步分账结果 / 超期自动解冻通知：`alipay.trade.order.settle.notify`（`msg_type=ASYNC_SETTLE_RESULT` / `AUTO_SETTLE_FINISH`）。
7. 退分账：`alipay.trade.refund`（需要收入方在商家平台开启「分账回退授权」，收入方是个人时不支持）。

### 5.3 `relation.bind` 参数

```json
{
  "out_request_no": "bind_20261101_001",
  "receiver_list": [
    { "type": "userId", "account": "2088xxxxxxxxxxxx", "name": "BBpay 收款户实名", "memo": "BBpay 平台服务费" }
  ]
}
```
`type` 可选 `userId` / `loginName` / `openId`；loginName 方式必须传 `name`。

### 5.4 `order.settle` 参数

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `out_request_no` | 是 | ≤64，商户端唯一 |
| `trade_no` | 是 | 支付宝交易号 |
| `royalty_parameters[]` | 是（单独完结时可不传） | 分账明细 |
| └ `trans_in_type` / `trans_in` | | `userId` + 2088 号（商家分账只支持支付宝账户） |
| └ `amount` | | 元。**必须传具体金额，不支持按比例自动算** |
| └ `royalty_scene` | 否 | 达人佣金 / **平台服务费** / 技术服务费 / 其他 |
| └ `trans_in_name` | 否 | 传了就校验姓名 |
| └ `desc` | 否 | |
| `extend_params.royalty_finish` | 否 | `"true"` 冻结模式下完结并解冻剩余 |
| `royalty_mode` | 否 | `sync`（默认）/ `async` |

响应：`trade_no`、`settle_no`。

### 5.5 规则与限制

- 总分账 ≤ 订单金额 × **30%**（默认比例）。超出报 `ACQ.ALLOC_AMOUNT_VALIDATE_ERROR`。
- 一笔订单最多分 50 次；同步每次 ≤3 个收入方（全成全败），异步 ≤50 个（可部分成功）。同一交易不能混用同步/异步。
- 单商家 ≤30 QPS；同一订单多次分账间隔 3 秒。
- 全额退款后不能分账（`ACQ.ALLOC_REFUSE_AFTER_REFUND`）；资金未结算不能分账（`ACQ.ALLOC_REFUSE_BEFORE_SETTLE`）。
- 产品码：商家分账 `DOMESTIC_ALLOC`（代开通用），旧文档写 `I1140300001000001870`（signstatus 查询用）。⚠️ 两个码以实际调用为准。

---

## 6. AI 相关产品

### 6.1 AI收（machine pay / HTTP 402）

来源：`open-0ix1m4` `open-0ix1mb` `open-0ix1mc` `open-0j3wq1` `open-0j3wq2` `open-0ix1me`

- **不支持服务商代商家接入，暂不支持沙箱**。只能商家用自研应用接入；BBpay 只能提供 SDK/模板帮学生自己接。
- 开通与 service_id：商家在「一站式开通服务」https://b.alipay.com/page/home/open-ai-pay 填服务信息，审核通过后拿 `service_id`。
- 流程（**没有 precreate 接口**，账单由商家自己签）：
  1. 未付费请求 → 返回 `402`，头 `Payment-Needed: base64url(JSON)`。JSON 包含 `protocol{out_trade_no, amount, currency:"CNY", resource_id, pay_before(ISO8601), seller_signature, seller_sign_type:"RSA2", seller_unique_id}` 和 `method{seller_name, seller_id, seller_app_id, goods_name, seller_unique_id_key:"seller_id", service_id}`。
  2. `seller_signature`：对 `amount, currency, goods_name, out_trade_no, pay_before, resource_id, seller_id, service_id` 按 key 字典序拼 `k=v&k=v`，用应用私钥 RSA2 签（SDK 内置 util，不发请求）。
  3. 买家 Agent 付款后带 `Payment-Proof: base64(JSON{protocol{payment_proof, trade_no}, method{client_session}})` 重试。
  4. 商家调 **`alipay.aipay.agent.payment.verify`**（`trade_no`、`payment_proof`、`client_session`）→ 返回 `active`、`amount`、`resource_id`、`out_trade_no`，商家据此防重、核对资源。
  5. `active=true` 返回 200 内容，再异步调 **`alipay.aipay.agent.fulfillment.confirm`**（`trade_no`）发履约回执。
- 费率 1%，个人开发者 2026-04-15 至 2026-12-31 零费率；无营业执照单笔 ≤50、单日 ≤1000 元。

### 6.2 支付 MCP Server / 支付插件

来源：`mcp-0h3irn` `mcp-0hjbv0` `mcp-0hw0vj`

- `npx -y @alipay/mcp-server-alipay`，可接 Claude、Cursor、Cline、通义灵码等；Coze 有对应插件。
- 环境变量：`AP_APP_ID`、`AP_APP_KEY`（**受限密钥**私钥）、`AP_PUB_KEY`、`AP_RETURN_URL`、`AP_NOTIFY_URL`、`AP_CURRENT_ENV`（`prod`/`sandbox`）、`AP_SELECT_TOOLS`、**`AP_INVOKE_AUTH_TOKEN`（服务商代调用 token）**、`AP_LOG_ENABLED`。
- 工具：`create-web-page-alipay-payment`（网页支付，底层即电脑网站支付）、`create-mobile-alipay-payment`、`query-alipay-payment`、`refund-alipay-payment`、`query-alipay-refund`。
- 对 BBpay：MCP 支持服务商 token，意味着 BBpay 可以给学生一个「在 AI 编程工具里一键接支付宝」的卖点，但底层仍是电脑网站/手机网站支付，ICP 限制照旧。

### 6.3 受限密钥

来源：`common-0herhy`。开发设置 → 受限密钥：给 Agent 单独一对 RSA2 密钥（只支持密钥方式），只能调用勾选的工具；适用网页应用、移动应用、第三方应用。BBpay 若在后端跑 Agent/MCP，应使用受限密钥而不是主密钥。

---

## 7. 代商家开通产品（代开发核心 API 包）

来源：`isv-04ejah` `isv-04ekhb` `isv-04f525`

- 准入：服务商须为**支付宝企业账号**；第三方应用授权范围里要加「代开发核心 API 包」。
- 流程（不需要 app_auth_token）：
  1. `alipay.open.agent.create` → `batch_no`（一个事务只能开一个产品）
  2. `alipay.open.agent.common.sign`（传 `product_code` 和资料：经营类目、资质照片、网站信息、营业执照）
  3. `alipay.open.agent.commonsign.confirm` 提交
  4. `alipay.open.agent.order.query` 查审核（约 1 个工作日；建议 5 分钟后首查，之后每 4 小时）；状态 `MERCHANT_CONFIRM` 时用返回的 `confirm_url` 生成二维码让商家确认
- 产品码：电脑网站支付 `FAST_INSTANT_TRADE_PAY`、手机网站支付 `QUICK_WAP_WAY`、商家分账 `DOMESTIC_ALLOC`、订单码支付 `I1080300001000068149`。
- 当面付用专门的 `alipay.open.agent.facetoface.sign`，可同时拿到授权（会推授权通知）。

---

## 8. 对 BBpay 架构的直接影响

1. **数据表**：`merchants`（BBpay 用户）↔ `alipay_auths`（`user_id`、`auth_app_id`、`app_auth_token`、`app_refresh_token`、`is_full_delegation`、`status`、`authorized_at`），按 `auth_app_id` upsert。
2. **路由**：`/api/alipay/auth/link`（生成授权链接，state=base64(merchantId)）、`/api/alipay/auth/callback`（换 token）、`/api/alipay/notify`（支付通知，回 `success`）、`/api/alipay/gateway`（应用网关：授权取消、分账通知等消息）。
3. **订单状态机**：`created → paying → paid(TRADE_SUCCESS) → settled(分账完成) / refunded / closed`；通知和主动查询双通道，`notify_id` 去重。
4. **分账任务**：支付成功后延迟 ≥30 秒的队列任务调 `order.settle`，金额 = 订单 × BBpay 费率（≤30%），失败重试，记录 `settle_no`。
5. **两个前置门槛**：学生要有已备案（ICP）的网站，且服务商代开通要营业执照；没有的只能自己去商家平台用个人身份开通（限额 50/1000），BBpay 引导即可。
6. **BBpay 自己收订阅费（¥68/¥118）**：可以用 BBpay 自己的应用直接接电脑网站支付；连续包月可看「商家扣款」产品（`open-06de8c`，`alipay.user.agreement.page.sign` + `alipay.trade.pay`），本轮未深抓。
