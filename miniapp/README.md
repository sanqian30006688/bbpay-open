# BBpay 月费小程序

平台自己收套餐月费用的支付宝小程序（JSAPI 支付），钱进平台运营公司的支付宝账户。
**只给平台自己收月费，不给商户用。** 不收月费，或者用网页收银台 / Stripe 收月费的话，可以完全不管这个目录。

## 为什么用小程序

电脑网站支付要求网站有和公司一致的 ICP 备案；网站在海外、备不了案时，网页收银台可能开不了或被限额。
小程序在支付宝后台做「小程序备案」就行，不需要国内服务器。公司账号没有 50 元/笔的限制。
自动续费仍然做不了（要签「商家扣款」），还是到期前手动续费。

## 付款流程

1. 商户在网站上点「开通」或「续费」，网站建一笔 `SUB…` 订单，跳到 `/billing/pay/<单号>`。
2. 电脑上显示二维码，手机上显示「打开支付宝付款」按钮。两者都是
   `https://ds.alipay.com/?scheme=alipays://platformapi/startapp?appId=<小程序>&page=pages/pay/index?no=<单号>`。
3. 小程序付款页：`GET /api/billing/mini/order` 显示金额 → 点付款 → `my.getAuthCode({ scopes: "auth_base" })`（静默，不弹框）
   → `POST /api/billing/mini/pay` 服务端换 openid、调 `alipay.trade.create`（JSAPI_PAY）→ `my.tradePay` 拉起收银台。
4. 支付宝异步通知到 `https://<你的域名>/api/alipay/notify`，自动开通 / 续期；网页那边每 3 秒查一次，付完自动跳走。
5. 网页上有「改用支付宝网页收银台」备用入口（原来的电脑网站支付 / 手机网站支付，另建一笔单）。

## 开放平台要做的事（用公司企业账号）

1. **创建小程序**：开放平台控制台 → 小程序 → 创建，绑定公司账号。
2. **开发设置**
   - 接口加签方式：RSA2 密钥。私钥只放在你自己的电脑上，再填进部署平台的环境变量，不要提交到仓库。
   - openid 配置管理：用 openid（代码也兼容 2088 用户 ID）。
   - 服务器域名白名单：你的网站地址（和 `config.js` 里的 `API_BASE` 一致）。
   - 应用网关可以不填（支付结果通知走下单时带的 notify_url）。
3. **绑定 JSAPI 支付**：商家平台 → 产品中心 → JSAPI 支付，把这个小程序的 APPID 绑上（没绑下单会失败）。
4. **类目**：选和「软件服务 / SaaS」相近的类目；**隐私政策**：提审前要配好（会用到支付宝用户标识）。
5. **小程序备案**：营业执照 + 负责人身份证，负责人用支付宝刷脸。
6. **上传、体验、提审**：见下面「上传」。提审时给审核员留一个测试说明：
   在你网站的开通页走一遍，或在小程序首页输入付款页上的订单号。

## 环境变量

| 变量 | 内容 |
| --- | --- |
| `BILLING_MINI_APP_ID` | 小程序 APPID |
| `BILLING_MINI_PRIVATE_KEY` | 小程序的应用私钥 |
| `BILLING_MINI_PUBLIC_KEY` | 小程序的**支付宝公钥**（不是应用公钥） |

| `BILLING_MINI_TESTERS` | 可选，逗号分隔的邮箱：上线前也走小程序（管理员邮箱总是走） |
| `BILLING_MINI_DEFAULT` | 小程序审核上线后设 `1`，所有商户都走小程序 |

三个密钥都配上才会启用小程序付款；没配时开通 / 续费照旧直接跳网页收银台。
配了密钥但没设 `BILLING_MINI_DEFAULT=1` 时，只有管理员和测试邮箱走小程序，普通商户不受影响（小程序没上线前扫码打不开）。
异步通知地址沿用 `ALIPAY_NOTIFY_URL`。

## 上传

用官方命令行工具 minidev（Node 16+）：

```bash
npm i -g minidev
minidev login            # 用支付宝扫码授权
cd miniapp
minidev preview -a <小程序APPID>   # 真机预览（扫码）
minidev upload  -a <小程序APPID> -v 1.0.0
```

或者用「支付宝小程序开发者工具」打开 `miniapp/` 目录上传。上传后在控制台设体验版、提交审核。

## 代码

- `app.js` 记下启动参数里的 `no`。
- `pages/pay` 付款页，`pages/index` 首页（手动输入订单号，主要给审核员用）。
- `api.js` 调网站的两个接口；`config.js` 里是域名和客服邮箱，**上传前改成你自己的**。
- 服务端：`src/lib/alipay/jsapi.ts`、`src/lib/billing/store.ts`（`createMiniTrade`）、`src/app/api/billing/mini/*`、`src/app/billing/pay/[no]`。
