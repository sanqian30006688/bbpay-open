# BBpay

开源的支付宝服务商（ISV）平台：帮 AI 独立站和开发者用支付宝收人民币。

商家在你的平台上注册，扫码把自己的支付宝授权给你的「第三方应用」，然后用一个 API Key 下单。钱由支付宝**直接结算到商家自己的支付宝账户**，平台不经手资金（不做「二清」）。平台的收入来自商家月费（可选）。

> 这份代码原本运行在一个已经停止服务的商业站点上，现在以 MIT 许可证开源。它不是一个托管服务：你需要自己的支付宝企业账号、自己申请第三方应用、自己部署网站。

## 能做什么

**给商家（你的客户）**
- 注册、登录、找回密码；后台首页一步一步告诉商家「现在做哪一步」（绑定支付宝 → 开通收款产品 → 付月费 → 接到网站 → 收到第一笔钱）
- 扫码绑定支付宝（服务商代调用授权 `app_auth_token`），查看每个收款产品的签约状态
- 平台代商家申请开通「订单码支付」（`alipay.open.agent.*`，上传营业执照、门头照等）
- API Key：`bbp_test_` 走沙箱，`bbp_live_` 走正式应用
- 收款渠道：电脑网站支付（page）、手机网站支付（wap）、订单码 / 扫码（qr，precreate）
- 订单、退款、订单导出 CSV
- 到账通知（Webhook，HMAC 签名 `BBpay-Signature`，失败自动重试）
- 自动补查待付款订单（异步通知丢了也能对上账）
- **易支付协议兼容**：`/epay/submit.php`、`/epay/mapi.php`、`/epay/api.php`，new-api、sub2api、独角数卡等系统填三个值就能用，见 [docs/epay.md](docs/epay.md)
- 给零基础商家写的操作指引、常见失败原因对照表（`src/lib/alipay/setup-guide.ts`）

**给平台运营者（你）**
- 总后台 `/admin`：商户、全部订单、兑换码、合作方、系统自检、给商户发邮件
- 月费：两档套餐、免费体验、手动续费、到期宽限、续费提醒邮件、限时折扣
- 月费收款方式三选一：支付宝网页收银台、支付宝小程序（JSAPI，`miniapp/`）、Stripe
- 兑换码和合作方 API（让别的平台替商家付月费），见 [docs/partner-api.md](docs/partner-api.md)
- 商家分账（≤30%）接口

**开发者文档**：站内 `/docs` 和 `/llms.txt`（给 AI 编程工具读），接入教程 `/guide`、`/guide/epay`。

## 技术栈

- Next.js 16（App Router）+ React 19 + TypeScript
- 支付宝官方 Node SDK [`alipay-sdk`](https://github.com/alipay/alipay-sdk-nodejs-all) v4
- Postgres（推荐 Neon）；表在第一次用到时自动建，没有迁移步骤。不配数据库时存内存，方便本地开发
- 邮件：Resend（可选）
- 部署：Vercel（也可以是任何能跑 Node 20 的地方）

## 本地运行

```bash
npm install
cp .env.example .env.local   # 至少填 ALIPAY_* 沙箱应用；不填也能打开所有页面
npm run dev                  # http://localhost:3000
```

没有数据库时数据存在内存里，重启就没了。想用本地 Postgres：

```bash
createdb bbpay
echo 'DATABASE_URL=postgres://localhost/bbpay' >> .env.local
```

其他命令：

```bash
npm run typecheck   # 类型检查
npm test            # 单元测试（node --test）
npm run build       # 生产构建
npm run sandbox:pay # 用沙箱买家账号真实付一笔 0.01 元（Playwright，需要 ALIPAY_SANDBOX_* 变量）
```

## 部署上线

完整的中文步骤（支付宝开放平台怎么配、Vercel + Neon、域名、环境变量、上线自检）见 **[docs/deploy.md](docs/deploy.md)**。

## 改成你自己的品牌

- 运营主体、签约主体、联系邮箱、网站地址：环境变量 `NEXT_PUBLIC_*`（见 `.env.example`）
- 服务协议 `/terms`、隐私政策 `/privacy`：只是模板，上线前按你的实际情况改，最好请律师看一遍
- 套餐价格：`src/lib/admin/access.ts` 的 `PLAN_PRICE`；限时活动：`src/lib/billing/promo.ts`
- 官网首页文案：`src/app/page.tsx` 和 `src/components/site/`；后台操作指引：`src/lib/alipay/setup-guide.ts`
- 名字「BBpay」写在页面文案、邮件模板和 API Key 前缀（`bbp_`）里，想改名需要全局替换
- Logo：`public/brand/`

## 目录

```
src/app/                页面和接口（官网、/docs、/guide、/dashboard、/admin、/epay、/api/*）
src/lib/alipay/         SDK 客户端、应用配置、下单（page/wap/qr）、异步通知验签、授权链接、分账、操作指引文案
src/lib/orders/         下单、查单同步、补查待付款
src/lib/refunds/        退款
src/lib/webhooks/       到账通知投递和签名
src/lib/merchants/      商户账号、会话、API Key（只存哈希）、支付宝授权令牌
src/lib/signing/        代商户开通订单码支付
src/lib/epay/           易支付协议兼容
src/lib/billing/        月费、兑换码、合作方、小程序、Stripe
src/lib/nowpay/         即刻收（实验功能，默认关闭）
src/lib/admin/          总后台
src/lib/email/          邮件模板和发送
src/lib/db.ts           数据库表结构（自动建表）
miniapp/                收月费用的支付宝小程序（可选）
docs/                   部署、Webhook、易支付、合作方接口、支付宝接口参考
```

## 踩过的坑（来自真实运营）

- **授权 ≠ 开通**。商家扫码授权只是允许平台代调用；电脑网站支付、手机网站支付、订单码支付要商家**自己在支付宝签约开通**，否则下单会报「商户合作协议已到期」「insufficient-user-permissions」「ACQ.ACCESS_FORBIDDEN」。后台的签约状态表和操作指引就是为这个做的。
- **电脑网站支付 / 手机网站支付要 ICP 备案**。资料不全时支付宝只给 30 天试用，到期后额度变成 0（签约页面仍显示「已生效」，只有商家平台的产品中心能看到额度）。没有备案的商家更适合订单码支付。
- **个人支付宝账户**单笔 50 元限额，而且开不了电脑网站支付。
- **大陆访问不了 `*.vercel.app`**：收银台和异步通知地址都要用自己的域名。
- 沙箱网关从香港机房连不上，所以 `vercel.json` 把服务器放在美东（`iad1`）。
- APP ID 是 16 位数字。把公钥错填进 APP ID 会报 invalid-app-id，`/api/health` 会提示这类配置错误。
- 平台**不要**把商家的钱收进自己账户再转出（二清），这是支付宝和监管明令禁止的。本项目所有收款都走服务商代调用，钱直接进商家账户。

## 许可证

[MIT](LICENSE)。支付宝、Alipay 是蚂蚁集团的商标，本项目与支付宝官方无关。
