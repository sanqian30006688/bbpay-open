import {
  BASE_URL, CREATE_CURL, EPAY_NOTIFY, EPAY_SIGN, EPAY_SUBMIT, CREATE_NODE, CREATE_PY, CREATE_QR_RESPONSE, CREATE_RESPONSE,
  QUERY_CURL, QUERY_RESPONSE, REFUND_CURL, REFUND_RESPONSE, VERIFY_NODE, VERIFY_PY, WEBHOOK_SAMPLE,
} from "../docs/samples";

/**
 * GET /llms.txt：给 Cursor、Claude Code 等 AI 编程工具读的接入文档（Markdown 纯文本）。
 * 和 /docs 页面内容一致，示例代码共用 docs/samples.ts。
 */
export const dynamic = "force-static";

const fence = (lang: string, code: string) => "```" + lang + "\n" + code + "\n```";

const TEXT = `# BBpay

> BBpay 帮网站和 AI 应用接入支付宝收款（人民币）。商户用一个 API Key 调 REST 接口创建订单，拿到支付宝收银台链接让买家付款，付款结果通过 Webhook 推送。BBpay 处理支付宝应用、签名验签和异步通知。

- Base URL: ${BASE_URL}
- 人看的文档: ${BASE_URL}/docs
- 两种 Key：bbp_test_ 走支付宝沙箱，不扣真钱，不用绑定；bbp_live_ 真实收款，商户必须先在后台「收款账户」绑定自己的支付宝（没绑定返回 403）。接口完全一样，订单和 Webhook 的 livemode 字段区分正式（true）和测试（false），只在 livemode=true 时给买家真实发货。

## 接入步骤（给 AI 的建议做法）

1. API Key 放服务器端环境变量 \`BBPAY_KEY\`，Webhook 密钥放 \`BBPAY_WEBHOOK_SECRET\`。绝不能出现在前端代码里。
2. 后端写一个下单接口：调 \`POST /api/vibe/orders\`，把返回的 \`pay_url\` 给前端，前端 \`location.href = pay_url\`。
3. 后端写一个 Webhook 接口：用原始请求体验签，\`payment.succeeded\` 时按 \`out_trade_no\` 幂等地把订单标为已付款。
4. 买家跳回 \`return_url\` 时，调 \`GET /api/vibe/orders/:out_trade_no\` 确认状态再展示结果（跳回不等于付款成功）。

## 鉴权

所有请求带请求头 \`Authorization: Bearer <BBPAY_KEY>\`（Key 形如 bbp_test_xxx）。Key 无效返回 401；商户套餐到期返回 402。

## POST /api/vibe/orders — 创建订单

请求体 JSON：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| out_trade_no | 是 | 商户订单号，在你自己的订单里唯一即可（不同商户之间不冲突），只能用字母、数字、_、-，最长 64 位，不能以 SUB 开头 |
| amount | 是 | 金额字符串，单位元，最多两位小数，0.01 ~ 100000000 |
| subject | 是 | 商品名称，最长 256 字 |
| return_url | 否 | 付款后跳回的地址 |
| channel | 否 | page（电脑网页，默认）、wap（手机网页，唤起支付宝 App）或 qr（订单码支付，返回 qr_code 码串） |
| buyer_ip | 否 | 买家 IP，只对 channel=qr 生效（支付宝风控用；报缺少 IP 时必传） |
| notify_url | 否 | 这一单的回调地址：结果改为以表单格式推到这里，不再推后台的 Webhook 地址（见「按单回调」） |

${fence("bash", CREATE_CURL)}

${fence("ts", CREATE_NODE)}

${fence("python", CREATE_PY)}

返回：

${fence("json", CREATE_RESPONSE)}

channel=qr 时：

${fence("json", CREATE_QR_RESPONSE)}

- qr_code（和 pay_url 相同）是 https://qr.alipay.com/… 码串，一单一码、金额锁定：电脑上画成二维码让买家用支付宝扫，手机浏览器里直接打开会跳到支付宝 App 付款。付款结果照样用 Webhook / 查询接口确认。
- channel=qr 下单失败返回 502，error 写明原因（例如未签约订单码支付 ACQ.ACCESS_FORBIDDEN、超出单笔 / 单日限额）。

- 订单 15 分钟内未付自动关闭。
- 同一 out_trade_no 未付款、金额相同时重复调用，返回新的收银台链接。
- 订单号已付款、已关闭或金额不同时返回 409，需要换新订单号。
- alipay_out_trade_no 是发给支付宝的单号，一般和 out_trade_no 相同；若和其他商户撞号，BBpay 会另生成一个。去支付宝账单里对账时用它，其余接口、Webhook、查单都只认你的 out_trade_no。

## GET /api/vibe/orders/:out_trade_no — 查询订单

未付款的订单会实时向支付宝补查。只能查自己 Key 创建的订单，否则 404。

${fence("bash", QUERY_CURL)}

${fence("json", QUERY_RESPONSE)}

trade_status：WAIT_BUYER_PAY 等待付款；TRADE_SUCCESS 付款成功；TRADE_FINISHED 交易完结（也算已付款）；TRADE_CLOSED 超时未付或已关闭。

refunded_amount 是已退成功的总额，refunds 是退款记录（字段同下方退款接口的返回）。

## POST /api/vibe/refunds — 退款

必须带 API Key。钱从商户自己的支付宝账户原路退给买家；bbp_test_ 订单在沙箱里退。

| 参数 | 必填 | 说明 |
|---|---|---|
| out_trade_no | 是 | 要退款的订单号（下单时传的） |
| out_refund_no | 是 | 退款单号，同一笔订单里唯一，字母、数字、_、-，最长 64 位 |
| refund_amount | 是 | 这次退款金额，单位元，最多两位小数 |
| reason | 否 | 退款原因 |

${fence("bash", REFUND_CURL)}

${fence("json", REFUND_RESPONSE)}

- status：succeeded 成功；pending 处理中或结果未知；failed 没退成（HTTP 422，原因在 error）。
- pending、超时或网络错误时，用同一个 out_refund_no 和金额再调一次，不会重复退；或稍后查询订单看 refunds。
- 可以多次部分退款，累计不超过订单金额。全额退完后支付宝关闭交易，会再收到 order.closed。
- 退款成功推 refund.succeeded。TRADE_FINISHED（超过退款期限）不能退；沙箱只能全额退一次。
- 409：订单未付款 / 已关闭 / 已完结、累计超过订单金额，或同一退款单号金额不同。

## 账号：GET /api/vibe/account 和 POST /api/vibe/redeem

测试 Key、正式 Key 都可以用，管的是 BBpay 月费，不涉及收款。

- GET /api/vibe/account → { name, plan: "basic"|"pro", expires_at: "YYYY-MM-DD"|null, grace_until, status: "trial"|"active"|"grace"|"suspended", livemode }。expires_at 是北京时间日期（含当天），之后有 3 天宽限期；null = 长期有效。status=suspended 时下单返回 402；status=trial（免费体验、还没付第一个月）时沙箱照常、正式下单返回 402。
- POST /api/vibe/redeem，body { "code": "BBP-XXXX-XXXX-XXXX" }（大小写、空格都能认）→ 200 { plan, months, expires_at, grace_until, previous_plan, plan_changed, redeemed_at, replayed }。兑换后套餐改成码上的套餐；有效期没过宽限期就从原到期日顺延，否则从今天算。已暂停的账号也能兑换。
- 同一账号重复兑换同一个码：不再加时间，原样返回 replayed: true。
- 长期有效的账号（expires_at 为 null）不能兑换：返回 409 { error, reason: "lifetime_account" }，有效期和套餐都不变，码不会被占用，可以留给别的账号。
- 错误：400 格式不对；401 Key 无效；404 码不存在；409 已被别的账号用过、已作废，或账号是长期有效；429 一小时内失败太多次。

## Webhook

商户在 ${BASE_URL}/dashboard/webhook 填 https 接收地址并获取 whsec_ 开头的密钥。

事件：payment.succeeded（付款成功）、order.closed（超时未付或关闭，全额退款后也会关闭）、refund.succeeded（一笔退款成功；data.refund = { refund_no, amount, reason }，data.refunded_amount = 累计已退）、webhook.test（后台发送的测试事件）。

按单回调：下单带 notify_url 时，这一单改为向 notify_url POST application/x-www-form-urlencoded 表单（重试规则相同；需先在后台「到账通知」（Webhook）页保存过一次地址以获得密钥）。字段 event、out_trade_no、trade_no、trade_status、amount、livemode（"true"/"false"）、paid_at、notify_id、timestamp（秒）、sign；event=refund.succeeded 时另有 refund_no、refund_amount、refunded_amount。验签：去掉 sign 和空值字段，按字段名升序拼成 k=v&k=v（不做 URL 编码），HMAC-SHA256(whsec_ 密钥) 的小写 hex 与 sign 比对，拒绝 timestamp 超过 5 分钟的请求。返回 2xx 即算送达。

${fence("http", WEBHOOK_SAMPLE)}

验签：\`BBpay-Signature: t=<unix 秒>,v1=<hex>\`，v1 = HMAC-SHA256(密钥, "\${t}.\${原始请求体}") 的十六进制。必须用原始请求体；拒绝 t 与当前时间相差超过 300 秒的请求；按 data.out_trade_no 去重。

${fence("ts", VERIFY_NODE)}

${fence("python", VERIFY_PY)}

送达：8 秒内返回 2xx 算成功，不跟随重定向。失败后按 1 分钟、5 分钟、30 分钟、2 小时、6 小时、12 小时、24 小时重试，共 8 次，事件 id 不变。支付宝通知丢失时，BBpay 会补查下单超过 20 分钟、48 小时内仍待付款的订单，查到结果照常推送（可能晚于付款时间到达）。

## 易支付兼容（new-api、sub2api、独角数卡等）

站点已经内置「易支付」充值时不用调上面的接口：商户在 ${BASE_URL}/dashboard/epay 开通，拿到网关地址 ${BASE_URL}/epay、商户 ID（pid，8 位数字）和商户密钥（32 位），填进原有的易支付配置即可。沙箱、正式各一套 pid 和密钥。钱直接进商户自己的支付宝。new-api、sub2api 每个字段填哪里：${BASE_URL}/guide/epay

- POST/GET /epay/submit.php：表单收单，302 跳到支付宝收银台（网站支付）或 BBpay 收银页 /epay/pay/<令牌>（订单码支付，电脑显示二维码）。
- POST/GET /epay/mapi.php：同样参数，返回 JSON { code: 1, msg, trade_no, payurl, qrcode?, payurl2? }；失败 { code: -1, msg }（HTTP 200）。
- /epay/api.php?act=order&pid=&key=&out_trade_no=（或 trade_no=）：查单，{ code: 1, trade_no, out_trade_no, api_trade_no（支付宝交易号）, type, pid, addtime, endtime, name, money, status: 1 已付款 / 0 未付款, trade_status, param, buyer }。act=query 查商户。不支持 act=refund（用 POST /api/vibe/refunds）。参数可以放查询串、表单体或两处同值。
- 收单参数：pid、type（只能是 alipay 或不传）、out_trade_no（字母数字 _ -，≤64）、money（元，最多两位小数）、name、notify_url（必须 https）、return_url?、param?（≤512，原样带回）、device?（mobile = 手机）、clientip?、sign、sign_type=MD5。
- 收款产品由商户在后台选：订单码支付（qr）或电脑 / 手机网站支付（web，按 device 或浏览器 UA 选）。
- 签名：去掉 sign、sign_type 和空值，按参数名 ASCII 升序拼 k=v&k=v（值不做 URL 编码），末尾接商户密钥，MD5 小写 hex。
- 付款成功通知：GET notify_url，参数 pid、trade_no（BBpay 单号）、out_trade_no、type、name（& 换成全角 ＆）、money、trade_status=TRADE_SUCCESS、param?、sign、sign_type。返回纯文本 success（不分大小写）才算送达，否则按 Webhook 节奏重试；return_url 跳回带同一套参数。
- 重复提交同一 out_trade_no：未付款且金额一致返回新链接；否则 code=-1。

${fence("http", EPAY_SUBMIT)}

${fence("http", EPAY_NOTIFY)}

${fence("ts", EPAY_SIGN)}

## 错误

响应体 \`{ "error": "说明" }\`，支付宝报错时另带 sub_code。

- 400 参数缺失或格式不对
- 401 API Key 无效或已作废
- 402 套餐已到期且过了 3 天宽限期
- 403 用正式 Key 下单但商户还没绑定支付宝
- 404 订单不存在
- 409 订单号已存在（金额不同或已付款 / 已关闭）；退款时：订单不可退或累计超额
- 422 退款没退成（看 error，例如支付宝余额不足）
- 502 支付宝返回错误（看 sub_code，可稍后重试）
- 503 服务暂时不可用

收银台显示 insufficient-user-permissions（用户权限不足）：商户绑定的支付宝没签约对应产品。channel=page 需要「电脑网站支付」，channel=wap 需要「手机网站支付」，在 b.alipay.com 产品中心签约后重新下单。

## 开通正式收款

钱直接从买家进商户自己的支付宝，BBpay 不经手资金，所以商户的支付宝要自己具备收款产品：

- 企业 / 个体户（有营业执照，账号名称和执照一致）：在 b.alipay.com 产品中心签约「手机网站支付」（channel=wap）和「电脑网站支付」（channel=page），再在后台「收款账户」扫码绑定，新建 bbp_live_ Key。电脑网站支付通常要求有和账号主体一致的 ICP 备案，没有时可能只有试用期或限额。
- 个体户 / 小微商户没有 ICP 备案：签约「订单码支付」（原当面付扫码），用 channel=qr。要门店招牌照、内景照、店名和地址，不看 ICP。没有营业执照时单笔 2000 元、单日 20000 元，长期有效；门店资料不全时同样限额，且 30 天内要补全，否则停用。也可以在后台 /dashboard/alipay/open 填资料、传照片，由 BBpay 调支付宝代开通接口代为提交，商户在支付宝 App 里确认即可（个人没有营业执照时支付宝可能退回，退回后改为自助签约）。
- 个人（没有营业执照）：网站有 ICP 备案（主体是本人）时可以签网站支付，但单笔 ≤ 50 元、单日 ≤ 1000 元；有真实门店可以签订单码支付，单笔 ≤ 2000 元、单日 ≤ 20000 元，长期有效。都没有时，网站支付只有 30 天试用，到期停用。BBpay 正在接入支付宝「即刻收」，开通后个人实名认证即可收款；在此之前先用 bbp_test_ Key 完成接入。
- 完整的开通条件、额度表和自查工具：${BASE_URL}/guide
- 只签了一种产品就只用对应的 channel。小程序 JSAPI 支付网站用不了，暂不支持。
`;

export function GET() {
  return new Response(TEXT, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
