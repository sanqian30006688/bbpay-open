import "server-only";
import postgres from "postgres";

/**
 * Postgres 连接和建表。
 * Vercel 上接 Neon 后注入 DATABASE_URL；老的 Vercel Postgres 叫 POSTGRES_URL，两个都认。
 * 第一次用到数据库时自动建表（都是 if not exists，可以反复执行），不用单独跑迁移。
 */

const SCHEMA = `
create table if not exists orders (
  out_trade_no   text primary key,
  channel        text not null,
  subject        text not null,
  amount         numeric(12, 2) not null,
  status         text not null default 'WAIT_BUYER_PAY',
  trade_no       text,
  buyer_logon_id text,
  paid_at        timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
alter table orders add column if not exists merchant_id text;
-- test = 沙箱订单（bbp_test_ Key），live = 正式订单（bbp_live_ Key）；加这列之前的订单都是沙箱
alter table orders add column if not exists mode text not null default 'test';
-- 按单回调：下单时带的 notify_url；推送记录可以指向它（表单格式），不走商户的 Webhook 地址
alter table orders add column if not exists notify_url text;

create index if not exists orders_merchant_created on orders (merchant_id, created_at desc);
-- 商户自己的订单号，只要在同一个商户里唯一；out_trade_no 是发给支付宝的单号（一般就等于它，撞号时 BBpay 另生成）
alter table orders add column if not exists merchant_order_no text;
update orders set merchant_order_no = out_trade_no where merchant_order_no is null;
create unique index if not exists orders_merchant_order_no on orders ((coalesce(merchant_id, '')), merchant_order_no);

create table if not exists alipay_notifies (
  notify_id    text primary key,
  out_trade_no text not null,
  raw          jsonb not null,
  received_at  timestamptz not null default now()
);

create table if not exists merchants (
  id            text primary key,
  email         text not null unique,
  password_hash text not null,
  name          text not null,
  site_url      text,
  plan          text not null default 'basic',
  created_at    timestamptz not null default now()
);
alter table merchants add column if not exists disabled_at timestamptz;
-- 付费开通：已付至哪天（北京时间日期）；付月费或平台手动登记后更新
alter table merchants add column if not exists paid_until date;
-- 开通时间：自助注册付完款、或平台手动开通时写入；为空 = 还没付款，不能登录、不能用 API
alter table merchants add column if not exists activated_at timestamptz;
-- 开通时同意的服务协议 / 隐私政策版本（lib/legal.ts 的 LEGAL_VERSION）和时间
alter table merchants add column if not exists terms_version text;
alter table merchants add column if not exists terms_accepted_at timestamptz;
-- 免费体验：自助注册不用先付费，注册时写入；付第一个月月费或兑换后清空。
-- 体验期间 paid_until 设成已过宽限期的日期（正式收款按已到期处理，默认拦住），沙箱下单照常可用
alter table merchants add column if not exists trial_at timestamptz;
-- 总后台以支持邮箱手写发给商户的邮件记录（不存正文）
create table if not exists admin_emails (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  to_email    text not null,
  subject     text not null,
  sent_by     text not null,
  sent_at     timestamptz not null default now()
);

-- BBpay 自己收的月费订单（注册开通、续费），订单号以 SUB 开头，和商户的收款订单分开存
create table if not exists billing_orders (
  out_trade_no text primary key,
  merchant_id  text not null references merchants(id) on delete cascade,
  kind         text not null,
  plan         text not null,
  months       int  not null,
  amount       numeric(12, 2) not null,
  status       text not null default 'WAIT_BUYER_PAY',
  trade_no     text,
  paid_at      timestamptz,
  created_at   timestamptz not null default now()
);
-- 商户的 Webhook 地址和签名密钥（密钥要拿来签名，所以存原文；只有商户自己在后台能看到）
create table if not exists webhook_endpoints (
  merchant_id text primary key references merchants(id) on delete cascade,
  url         text not null,
  secret      text not null,
  updated_at  timestamptz not null default now()
);

-- 每一次要推给商户的事件；失败按 sign.ts 的间隔重试
create table if not exists webhook_deliveries (
  id               text primary key,
  merchant_id      text not null references merchants(id) on delete cascade,
  event_type       text not null,
  out_trade_no     text,
  payload          text not null,
  status           text not null default 'pending',
  attempts         int  not null default 0,
  last_status_code int,
  last_error       text,
  next_attempt_at  timestamptz not null default now(),
  delivered_at     timestamptz,
  created_at       timestamptz not null default now()
);
create index if not exists webhook_deliveries_merchant on webhook_deliveries (merchant_id, created_at desc);
create index if not exists webhook_deliveries_due on webhook_deliveries (status, next_attempt_at);
alter table webhook_deliveries add column if not exists target_url text;
alter table webhook_deliveries add column if not exists format text not null default 'json';

create index if not exists billing_orders_merchant on billing_orders (merchant_id, created_at desc);
-- 付款方式：page / wap = 网页收银台（平台自己的网页应用），mini = 月费小程序（JSAPI 支付）
alter table billing_orders add column if not exists channel text not null default 'page';
-- 小程序下单时的买家（openid 或 2088 用户 ID）：同一笔单只能由同一个支付宝账号付
alter table billing_orders add column if not exists mini_buyer text;
-- 加 activated_at 之前就存在、已设密码的老账号视为已开通（自助注册没付款的有 billing_orders，不算）
update merchants m set activated_at = m.created_at
where m.activated_at is null and m.password_hash like 'scrypt$%'
  and not exists (select 1 from billing_orders b where b.merchant_id = m.id);

-- 平台建商户后发给商户的设置密码链接（只存哈希）
create table if not exists merchant_invites (
  token_hash  text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
-- invite = 首次设置密码；reset = 忘记密码
alter table merchant_invites add column if not exists kind text not null default 'invite';

-- 商户授权 BBpay 代调用支付宝：生成授权链接时的一次性 state（防止别人把他的支付宝绑到你的账号上）
create table if not exists alipay_auth_states (
  state       text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

-- 商户绑定的支付宝（app_auth_token 只在服务器内部使用，不展示、不返回给接口）。
-- 一个支付宝应用只能绑一个 BBpay 商户：同一应用重新授权后旧 token 失效，记录按 auth_app_id 归新商户。
create table if not exists merchant_alipay_auths (
  merchant_id       text primary key references merchants(id) on delete cascade,
  auth_app_id       text not null unique,
  alipay_user_id    text,
  app_auth_token    text not null,
  app_refresh_token text,
  authorized_at     timestamptz not null default now()
);

create table if not exists sessions (
  token_hash  text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

create table if not exists api_keys (
  id           text primary key,
  merchant_id  text not null references merchants(id) on delete cascade,
  key_hash     text not null unique,
  prefix       text not null,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);

-- 即刻收（平台模式）：商户的商品。id 就是给支付宝的 out_product_id；商户自己用 product_key 引用。
-- 价格、档位由创作者在支付宝托管页设置，这里只缓存最近一次查询的结果用于展示。
create table if not exists nowpay_products (
  id                text primary key,
  merchant_id       text not null references merchants(id) on delete cascade,
  product_key       text not null,
  name              text not null,
  icon_url          text,
  product_url       text,
  billing_mode      text not null,
  quota_unit        text,
  capability_status text not null default 'NOT_CONFIGURED',
  options           jsonb not null default '[]',
  management_url    text,
  status_reason     text,
  checked_at        timestamptz,
  created_at        timestamptz not null default now(),
  unique (merchant_id, product_key)
);

-- 即刻收扣次数 / 积分的记录。request_id 由商户传，同一个 request_id 重试不会重复扣。
create table if not exists nowpay_consumptions (
  out_request_no   text primary key,
  merchant_id      text not null references merchants(id) on delete cascade,
  product_id       text not null references nowpay_products(id) on delete cascade,
  request_id       text not null,
  buyer_id         text not null,
  amount           int  not null,
  reason           text not null,
  status           text not null default 'PROCESSING',
  consumed         int,
  remaining        int,
  consume_order_id text,
  reason_code      text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (merchant_id, request_id)
);

-- 续费提醒发送记录：每个到期日每种提醒只发一次（续费后到期日变了，下个周期重新提醒）
create table if not exists billing_reminders (
  merchant_id text not null references merchants(id) on delete cascade,
  paid_until  date not null,
  kind        text not null,
  sent_at     timestamptz not null default now(),
  primary key (merchant_id, paid_until, kind)
);

-- 兑换码：合作平台（比如建站平台）已经替店主付过钱，店主凭码免付款开通或延期。只存哈希。
create table if not exists redeem_codes (
  id           text primary key,
  code_hash    text not null unique,
  prefix       text not null,
  source       text not null,
  plan         text not null,
  months       int  not null,
  note         text,
  created_at   timestamptz not null default now(),
  revoked_at   timestamptz,
  redeemed_by  text references merchants(id) on delete set null,
  redeemed_at  timestamptz
);
create index if not exists redeem_codes_created on redeem_codes (created_at desc);

-- 合作方（比如建站平台）：用 bbp_partner_ 密钥调 /api/partner/codes 自动生成兑换码；只存密钥哈希
create table if not exists partners (
  id           text primary key,
  name         text not null,
  key_hash     text not null unique,
  prefix       text not null,
  daily_limit  int  not null default 100,
  created_at   timestamptz not null default now(),
  disabled_at  timestamptz,
  last_used_at timestamptz
);
-- 合作方接口生成的码：记下是哪个合作方、对方传的幂等键（同一个键重复调用返回同一个码）
alter table redeem_codes add column if not exists partner_id text references partners(id) on delete set null;
alter table redeem_codes add column if not exists idempotency_key text;
create unique index if not exists redeem_codes_partner_idem on redeem_codes (partner_id, idempotency_key);
-- 用 API 兑换失败的记录（码不存在 / 已被用）：防止暴力试码，每个商户每小时失败太多次返回 429
create table if not exists redeem_failures (
  merchant_id text not null references merchants(id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index if not exists redeem_failures_merchant on redeem_failures (merchant_id, created_at desc);

-- 退款：一笔订单可以退多次，累计不超过订单金额。refund_no 是商户的退款单号（发给支付宝的 out_request_no），
-- 同一笔订单里唯一；status：pending = 处理中（结果未知，可用同一单号重试），succeeded，failed
create table if not exists refunds (
  id             text primary key,
  merchant_id    text not null references merchants(id) on delete cascade,
  order_trade_no text not null references orders(out_trade_no) on delete cascade,
  refund_no      text not null,
  amount         numeric(12, 2) not null,
  reason         text,
  status         text not null default 'pending',
  error          text,
  created_at     timestamptz not null default now(),
  succeeded_at   timestamptz,
  unique (order_trade_no, refund_no)
);

-- BBpay 代商户开通收款产品（目前只有订单码支付）的申请。照片直接转给支付宝，不在这里保存。
-- status 是支付宝申请单状态（alipay.open.agent.order.query 的 order_status），初始 MERCHANT_AUDITING；
-- product_status 是产品签约状态（valid / restrictValid …）；notified_status = 已经发过邮件的状态，避免重复发
create table if not exists alipay_sign_applications (
  id              text primary key,
  merchant_id     text not null references merchants(id) on delete cascade,
  product_code    text not null,
  account         text not null,
  shop_name       text not null,
  mcc_code        text not null,
  region_codes    text not null,
  address         text not null,
  has_license     boolean not null default false,
  batch_no        text not null unique,
  order_no        text,
  status          text not null,
  product_status  text,
  confirm_url     text,
  reject_reason   text,
  notified_status text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  checked_at      timestamptz
);
create index if not exists alipay_sign_applications_merchant on alipay_sign_applications (merchant_id, created_at desc);

-- 易支付协议兼容（/epay/submit.php 等）：商户 ID（pid）+ MD5 密钥，每个商户沙箱、正式各一套。
-- 协议签名要用明文密钥，所以和 Webhook 密钥一样存明文；channel = qr（订单码支付）或 web（电脑 / 手机网站支付）
create table if not exists epay_accounts (
  pid          text primary key,
  merchant_id  text not null references merchants(id) on delete cascade,
  mode         text not null,
  secret       text not null,
  channel      text not null default 'qr',
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  unique (merchant_id, mode)
);
-- 走易支付协议下的单：回调要原样带回的字段、收银页要用的支付链接
create table if not exists epay_orders (
  out_trade_no  text primary key references orders(out_trade_no) on delete cascade,
  pid           text not null,
  pay_type      text not null default 'alipay',
  name          text not null,
  return_url    text,
  param         text,
  pay_url       text,
  qr_code       text,
  cashier_token text not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index if not exists epay_orders_cashier_token on epay_orders (cashier_token);
-- 按单回调的格式：空 = BBpay 表单（HMAC），epay = 易支付格式（GET + MD5，回 success 才算送达）
alter table orders add column if not exists notify_format text;
-- 补查待付款订单（lib/orders/sweep-rules.ts）：上次向支付宝补查的时间
alter table orders add column if not exists last_synced_at timestamptz;
create index if not exists orders_pending_created on orders (created_at) where status = 'WAIT_BUYER_PAY';
-- 下单时支付宝返回的错误（订单码预下单失败等），商户后台和平台后台的订单列表里显示；下单成功后清空
alter table orders add column if not exists last_error text;
alter table orders add column if not exists last_error_at timestamptz;
-- 商户收款产品的签约状态（alipay.open.agent.signstatus.query 的结果），收款账户页和每日定时任务刷新
alter table merchant_alipay_auths add column if not exists sign_status jsonb;
alter table merchant_alipay_auths add column if not exists sign_status_error text;
alter table merchant_alipay_auths add column if not exists sign_checked_at timestamptz;
-- 正在付月费的那个浏览器的凭证（只存哈希）：付完自动登录时核对，单号本身不能当凭证
alter table billing_orders add column if not exists checkout_hash text;
-- 定时任务上次运行的时间：地址是公开的，一小时内只跑一次
create table if not exists cron_runs (
  job     text primary key,
  ran_at  timestamptz not null
);
`;

export type Sql = postgres.Sql;

export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
}

let client: Sql | null = null;
let ready: Promise<unknown> | null = null;

/** 拿到已建好表的连接；没配数据库返回 null。 */
export async function getSql(): Promise<Sql | null> {
  const url = databaseUrl();
  if (!url) return null;
  // prepare: false 兼容 Neon / PgBouncer 连接池；Serverless 下每个实例只开 1 个连接；建表的 NOTICE 不打日志
  client ??= postgres(url, { max: 1, prepare: false, idle_timeout: 20, onnotice: () => {} });
  const sql = client;
  ready ??= sql.unsafe(SCHEMA).catch((e) => { ready = null; throw e; });
  await ready;
  return sql;
}

export class DatabaseRequiredError extends Error {
  constructor() {
    super("商户功能需要数据库：请配置 DATABASE_URL（见 docs/deploy.md）");
  }
}

/** 商户、登录、API Key 这些功能必须有数据库。 */
export async function requireSql(): Promise<Sql> {
  const sql = await getSql();
  if (!sql) throw new DatabaseRequiredError();
  return sql;
}
