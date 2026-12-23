# 部署教程

这份教程带你从零把 BBpay 部署成你自己的支付宝服务商平台。按顺序做，大约需要：

- 半天：沙箱跑通（不需要任何资质）
- 几个工作日：正式上线（等支付宝审核第三方应用）

## 0. 先确认你具备这些条件

| 需要 | 说明 |
| --- | --- |
| **支付宝企业账号** | 第三方应用只能用企业账号创建，个人账号不行。账号对应的公司就是「签约主体」，商家授权时看到的是它。 |
| **自己的域名** | 大陆访问不了 `*.vercel.app`，收银台和异步通知必须用自有域名，而且要 https。 |
| **托管** | 本教程用 Vercel + Neon。任何能跑 Node 20 + Postgres 的地方都可以。Vercel 免费版（Hobby）只允许非商业用途，向真实客户收费前要升级 Pro。 |
| **邮件服务**（建议） | Resend。不配也能跑，但注册确认、找回密码的邮件不会真的发出去（内容打在日志里）。 |
| **合规** | 你要自己承担作为支付宝服务商的义务。不要把商家的钱收进平台账户再转出（二清）。`/terms`、`/privacy` 是模板，上线前请改成你自己的并请律师看一遍。 |

## 1. 本地跑起来

```bash
git clone <你 fork 的仓库地址> bbpay && cd bbpay
npm install
cp .env.example .env.local
npm run dev    # http://localhost:3000
```

什么都不填也能打开所有页面，数据存在内存里。

## 2. 支付宝沙箱

1. 打开 [沙箱应用](https://open.alipay.com/develop/sandbox/app)（用任意支付宝账号登录）。
2. 「开发信息」里选「自定义密钥 → 公钥模式」。用支付宝开放平台的「密钥工具」生成一对 RSA2 密钥，把**应用公钥**填进去，保存后页面会给你**支付宝公钥**。
3. 填进 `.env.local`：

   ```
   ALIPAY_ENV=sandbox
   ALIPAY_APP_ID=沙箱 APPID（16 位数字）
   ALIPAY_PRIVATE_KEY=应用私钥（单行或多行都行）
   ALIPAY_PUBLIC_KEY=支付宝公钥（不是应用公钥）
   ALIPAY_NOTIFY_URL=https://<公网地址>/api/alipay/notify
   ```

4. 重启 `npm run dev`，打开 `/api/health`，应该看到 `"alipay":{"configured":true,"env":"sandbox"}`。
5. 注册一个商户账号，到后台「API 密钥」页拿测试 Key（`bbp_test_` 开头），按 `/docs` 的示例下一单。沙箱下单不需要商家授权。
6. 想真实付一笔：在沙箱页面「沙箱账号」拿买家账号，填 `ALIPAY_SANDBOX_BUYER*` 后运行 `npm run sandbox:pay`。

本地收不到异步通知（支付宝访问不到 localhost），没关系：订单会被主动查单补上。要测通知，先做第 3 步部署到公网。

## 3. 部署到 Vercel + Neon

1. **导入项目**：登录 [vercel.com](https://vercel.com)，Add New → Project → 选你 fork 的仓库 → Import。框架自动识别为 Next.js，构建设置不用改。
2. **数据库**：项目里打开 Storage → Create Database → **Neon**（Postgres），连接到这个项目。Vercel 会自动加上 `DATABASE_URL`。表在第一次访问时自动建，不用跑 SQL。
3. **域名**：Settings → Domains 加上你的域名，按提示在 DNS 服务商加记录。用 Cloudflare 的话记录要设成「仅 DNS」（灰色云朵）。
4. **环境变量**：Settings → Environment Variables，把 `.env.example` 里需要的填进去。最少：

   | 变量 | 值 |
   | --- | --- |
   | `NEXT_PUBLIC_SITE_URL` | `https://你的域名` |
   | `NEXT_PUBLIC_OPERATOR_NAME` | 你的公司全称 |
   | `NEXT_PUBLIC_CONTACT_EMAIL` | 对外联系邮箱 |
   | `ADMIN_EMAILS` | 你自己的邮箱（总后台管理员） |
   | `ALIPAY_ENV` / `ALIPAY_APP_ID` / `ALIPAY_PRIVATE_KEY` / `ALIPAY_PUBLIC_KEY` | 沙箱应用 |
   | `ALIPAY_NOTIFY_URL` | `https://你的域名/api/alipay/notify` |
   | `CRON_SECRET` | 随机串（必填：生产环境没设时定时任务一律拒绝运行） |

   沙箱买家账号密码**不要**放到线上。`NEXT_PUBLIC_*` 会在构建时写进页面，改了要重新部署。
5. **重新部署**：Deployments → 最新一次 → Redeploy（环境变量只对之后的部署生效）。
6. **检查**：打开 `https://你的域名/api/health`，`ok` 应该是 `true`。`bad_env` 里列出的是格式不对的 APPID 变量（比如把公钥错填进了 APPID）。

`vercel.json` 把服务器放在美东（`iad1`），因为从香港机房连不上支付宝沙箱网关；还配了每天一次的定时任务 `/api/cron/daily`（续费提醒、补查待付款订单、同步签约状态等）。定时任务要带 `CRON_SECRET`，同一个任务一小时内最多跑一次。

## 4. 开总后台

1. 确认 `ADMIN_EMAILS` 里有你的邮箱，并且配好了邮件（第 7 节）。没配发信时，链接会打在 Vercel 的 Logs 里。
2. 打开 `https://你的域名/signup/owner`，填这个邮箱。系统会往邮箱发一个设置密码的链接（7 天有效），打开链接设好密码就登录了。
   管理员邮箱不能走普通注册，这样别人抢先用你的邮箱注册也当不了管理员。
3. 登录后商户后台侧边栏会出现「平台总后台」，或者直接打开 `/admin`。不在名单里的人访问 `/admin` 一律看到 404。

总后台「系统状态」页可以做支付宝接口自检（查一笔不存在的订单，返回「交易不存在」就说明签名和网关都正常）。

## 5. 正式上线：创建第三方应用

1. 用**支付宝企业账号**登录 [开放平台控制台](https://open.alipay.com/develop/manage)，创建「第三方应用」，绑定服务商账号（绑定后不能改）。
2. **开发设置**
   - 接口加签方式：RSA2，公钥模式（同沙箱，重新生成一对正式密钥）。
   - 授权回调地址：`https://你的域名/api/alipay/auth/callback`
   - 应用网关：`https://你的域名/api/alipay/notify`（收授权取消等消息）
3. **授权范围**：一次性勾好要代商家调用的产品，之后再加需要商家重新授权。BBpay 用到的有：电脑网站支付、手机网站支付、订单码支付 / 当面付、商家分账（可选）、代开发核心 API 包（平台代商家开通订单码支付要用）。
4. 提交审核，**上线后**商家才能授权。
5. 把正式应用填进环境变量，重新部署：

   ```
   ALIPAY_LIVE_APP_ID=
   ALIPAY_LIVE_PRIVATE_KEY=
   ALIPAY_LIVE_PUBLIC_KEY=
   ```

   `ALIPAY_*` 继续当沙箱，两套并存：`bbp_test_` Key 走沙箱，`bbp_live_` Key 走正式应用。
6. 自己用一个商家账号走一遍：后台「收款账户」扫码绑定 → 在支付宝开通一个收款产品 → 建正式 Key → 下一单 0.01 元。

## 6. 月费（可选）

不想向商家收月费，可以跳过这一节，在总后台把商户设成长期有效即可。

- 价格在 `src/lib/admin/access.ts` 的 `PLAN_PRICE`，限时折扣在 `src/lib/billing/promo.ts`。官网和后台文案里的价格也要一起改。
- **支付宝网页收银台**：配 `BILLING_ALIPAY_*`（平台公司自己的网页应用，签了电脑网站支付 / 手机网站支付），钱进平台公司账户。不配时沿用 `ALIPAY_*`。
- **支付宝小程序**：网站没有 ICP 备案时网页支付可能被限额，可以改用小程序 JSAPI 支付，见 [miniapp/README.md](../miniapp/README.md)。
- **Stripe**：境外 Stripe 账号也能收支付宝 / 微信，配 `STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`，设 `BILLING_STRIPE=1`。Webhook 指向 `https://你的域名/api/stripe/webhook`。

商户开通流程：`/signup` 免费注册（免费体验：沙箱能用，正式收款要先付月费）→ 后台「账号与续费」付第一个月 → 有效期 = 今天 + 1 个月。到期后有几天宽限，之后正式下单返回 402，续费立即恢复。也可以在总后台生成兑换码，或让合作平台通过 [合作方接口](partner-api.md) 自动发码。

## 7. 邮件

1. 在 [Resend](https://resend.com) 验证你的域名。
2. 配 `RESEND_API_KEY`（Vercel 有 Resend 集成，会自动注入）和 `EMAIL_FROM`，比如 `BBpay <noreply@你的域名>`。
3. 支持邮箱 `NEXT_PUBLIC_CONTACT_EMAIL` 要能收信：总后台「给商户发邮件」以它为发件人，商户回信会进这里。

## 8. 上线前检查

- [ ] `/api/health` 的 `ok` 是 `true`
- [ ] 页脚、`/terms`、`/privacy` 显示的是你的公司名和邮箱
- [ ] `/docs` 和 `/guide/epay` 里的地址是你的域名
- [ ] 用自己的商家账号付过一笔正式 0.01 元，异步通知到了（后台订单显示已支付）
- [ ] 到账通知（Webhook）发到了你的测试地址
- [ ] 设了 `CRON_SECRET`，打开 `/api/cron/daily` 不带密钥时返回 401

## 常见问题

**商家授权后下单报「商户合作协议已到期」/ insufficient-user-permissions / ACQ.ACCESS_FORBIDDEN**
授权不等于开通。商家要在支付宝自己签约对应的收款产品。后台「收款账户」页会显示每个产品的签约状态，并给出开通步骤。

**手机网站支付签约显示「已生效」，但付款失败**
资料不全时支付宝只给 30 天试用，到期后额度为 0，签约页面看不出来，要到商家平台的产品中心看。补全网站信息（通常需要 ICP 备案）提额，或者临时用 `ALIPAY_WAP_OFF` 让手机订单改走电脑网站收银台。

**异步通知一直不到**
通知地址不能用 `*.vercel.app`，必须是自己的域名；`ALIPAY_NOTIFY_URL` 要和实际域名一致。通知丢了也不怕，每日定时任务和查单接口会补查待付款订单。

**个人商家能用吗**
个人支付宝账户单笔限额 50 元，开不了电脑网站支付。订单码支付对个人和小微商家最友好。
