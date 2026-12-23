# BBpay — notes for AI coding agents

支付宝服务商平台：商家授权平台的第三方应用代调用支付宝接口，钱直接进商家账户。部署方式见 `docs/deploy.md`。

## Commands
- `npm run typecheck` · `npm test` (node --test, `src/**/*.test.ts`) · `npm run build` — run typecheck + test before pushing.
- `npm run sandbox:pay` — real 0.01 sandbox payment via Playwright (wap channel; needs ALIPAY_SANDBOX_* env).
- No `DATABASE_URL` → in-memory store. Local Postgres: set `DATABASE_URL`.
- Next.js 16 has breaking changes: check `node_modules/next/dist/docs/` before using unfamiliar APIs (see AGENTS.md).

## Map
- `src/lib/db.ts` — schema; tables auto-created/altered on first use (`if not exists`), no migration step.
- `src/lib/alipay/` — SDK client, config (test vs live vs billing apps, APPID validation), page/wap/qr(precreate) pay in `page-pay.ts`, notify verify, auth links, royalty.
- `src/lib/orders/` (place, sync + sweep: 补查待付款订单 see docs/webhooks.md), `refunds/`, `webhooks/` (HMAC `BBpay-Signature`), `merchants/` (accounts, API-key hashing, Alipay auth tokens), `billing/` (monthly fee, redeem codes, partners, mini-program, Stripe), `nowpay/` (即刻收, off unless `NOWPAY_ENABLED`), `signing/` (代商户开通订单码支付: alipay.open.agent.*, page `/dashboard/alipay/open`, upload route `api/dashboard/alipay-sign`, region data `public/data/regions.json`), `epay/` (易支付协议兼容: `/epay/{submit,mapi,api}.php`, cashier `/epay/pay/[token]`, dashboard `/dashboard/epay`, see `docs/epay.md`), `admin/`, `email/` (Resend).
- Operator branding comes from env: `src/lib/legal.ts` (operator, contracting entity, contact email), `src/lib/public-url.ts` (public site URL for docs/samples), `src/lib/site.ts` (request-based URL on the server).
- Merchant dashboard copy is written for non-technical merchants: `/dashboard` shows one「现在做这一步」card (`src/lib/billing/onboarding.ts` `journey()`: 绑定 → 开通产品 → 付月费 → 接到网站 → 收到第一笔钱, UI in `src/app/dashboard/Journey.tsx`); all step-by-step guide text, Alipay links and the common-failure table live in `src/lib/alipay/setup-guide.ts` (shared by `/dashboard/alipay`, `/dashboard/alipay/open`, `/dashboard/connect`, `/dashboard/help`, and `/guide`). Edit copy there, not per page. Dashboard wording: 绑定 (= 授权), 开通 (= 签约, matches Alipay's own buttons), 到账通知 (= Webhook), 免费体验 (= trial).
- Merchant API `src/app/api/vibe/` (orders, refunds, redeem, account); partner API `api/partner/codes`; Alipay callbacks `api/alipay/{notify,auth/callback}`; billing `api/billing/mini`; cron `api/cron/*`; `api/health`.
- Pages: `/` (site.css + `src/components/site/`), `/docs` + `/llms.txt`, `/guide` (+ `/guide/epay`), `/dashboard/*`, `/admin/*`, `/signup`, `/billing/pay/[no]`, `/checkout/[id]`.
- `miniapp/` — Alipay mini-program for the monthly fee (optional). `docs/` — deploy, webhooks, epay, partner API, `docs/alipay/README.md` API reference (read before calling a new Alipay API).

## Conventions
- API keys: `bbp_test_` → sandbox app (`ALIPAY_*`), `bbp_live_` → live third-party app (`ALIPAY_LIVE_*`); monthly fee uses `BILLING_ALIPAY_*` / `BILLING_MINI_*`. See `.env.example`.
- When the public API changes, update both `src/app/docs/samples.ts` (feeds /docs and /llms.txt) and `docs/*.md`.
- Fonts: no Google Fonts link (blocked in China).
- Never put keys, real merchant data or real Alipay IDs in the repo; never 二清 (collect into the platform's account and pay out).
