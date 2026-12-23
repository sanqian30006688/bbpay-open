import "server-only";
import { randomBytes } from "node:crypto";
import { requireSql } from "@/lib/db";
import { platformAlipay, alipayFor, AlipayApiError } from "@/lib/alipay/client";
import { parseSignStatusList, PAY_PRODUCTS, reclassify, type ProductSignStatus } from "@/lib/alipay/sign-status-rules";
import { AUTH_CALLBACK_PATH, AUTH_STATE_MINUTES, authUrl, encodeState } from "@/lib/alipay/auth-link";
import { compact } from "@/lib/alipay/rules";

/**
 * 商户绑定支付宝（第三方应用授权）：生成授权链接、回调换 token、保存和解绑。
 * 授权后 BBpay 代商户调用支付宝，买家的钱直接进商户自己的账户。
 */

export interface AlipayBinding {
  authAppId: string;
  alipayUserId: string | null;
  authorizedAt: string;
}

/** 生成一次性授权链接（30 分钟内有效）。 */
export async function startAuthorization(merchantId: string, siteUrl: string): Promise<{ url: string; expiresAt: string }> {
  const { config } = platformAlipay();
  const sql = await requireSql();
  const state = encodeState(randomBytes(18));
  const expiresAt = new Date(Date.now() + AUTH_STATE_MINUTES * 60_000);
  await sql`delete from alipay_auth_states where expires_at < now() - interval '1 day'`;
  await sql`insert into alipay_auth_states (state, merchant_id, expires_at) values (${state}, ${merchantId}, ${expiresAt})`;
  const url = authUrl({ env: config.env, isvAppId: config.appId, redirectUri: `${siteUrl}${AUTH_CALLBACK_PATH}`, state });
  return { url, expiresAt: expiresAt.toISOString() };
}

/** 回调用：state 只能用一次，过期无效。返回发起授权的商户。 */
export async function consumeAuthState(state: string): Promise<string | null> {
  const sql = await requireSql();
  const rows = await sql<{ merchant_id: string }[]>`
    update alipay_auth_states set used_at = now()
    where state = ${state} and used_at is null and expires_at > now()
    returning merchant_id`;
  return rows[0]?.merchant_id ?? null;
}

type TokenResult = { userId?: string; authAppId?: string; appAuthToken?: string; appRefreshToken?: string };

/** 用回调里的 app_auth_code 换 app_auth_token（alipay.open.auth.token.app，用 BBpay 自己的应用调用）。 */
export async function exchangeAuthCode(code: string): Promise<Required<Pick<TokenResult, "authAppId" | "appAuthToken">> & TokenResult> {
  const { sdk } = platformAlipay();
  const res = await sdk.exec("alipay.open.auth.token.app", compact({
    bizContent: { grant_type: "authorization_code", code },
  }));
  if (res.code !== "10000") {
    throw new AlipayApiError("alipay.open.auth.token.app", res.code, res.subCode, res.subMsg);
  }
  // 一次授权多个应用时返回 tokens[]；单个应用授权直接在顶层
  const r = res as unknown as TokenResult & { tokens?: TokenResult[] };
  const t = r.appAuthToken ? r : r.tokens?.[0];
  if (!t?.appAuthToken || !t.authAppId) throw new Error("支付宝没有返回授权令牌");
  return { ...t, authAppId: t.authAppId, appAuthToken: t.appAuthToken };
}

/** 保存绑定。同一个支付宝应用如果之前绑在别的商户上，旧绑定作废（支付宝那边旧 token 也已失效）。 */
export async function saveBinding(merchantId: string, t: TokenResult & { authAppId: string; appAuthToken: string }): Promise<void> {
  const sql = await requireSql();
  await sql.begin(async (tx) => {
    await tx`delete from merchant_alipay_auths where auth_app_id = ${t.authAppId} and merchant_id <> ${merchantId}`;
    await tx`
      insert into merchant_alipay_auths (merchant_id, auth_app_id, alipay_user_id, app_auth_token, app_refresh_token, authorized_at)
      values (${merchantId}, ${t.authAppId}, ${t.userId ?? null}, ${t.appAuthToken}, ${t.appRefreshToken ?? null}, now())
      on conflict (merchant_id) do update set
        auth_app_id = excluded.auth_app_id, alipay_user_id = excluded.alipay_user_id,
        app_auth_token = excluded.app_auth_token, app_refresh_token = excluded.app_refresh_token,
        authorized_at = now()`;
  });
}

/** 后台展示用，不含 token。 */
export async function getBinding(merchantId: string): Promise<AlipayBinding | null> {
  const sql = await requireSql();
  const rows = await sql<{ auth_app_id: string; alipay_user_id: string | null; authorized_at: Date }[]>`
    select auth_app_id, alipay_user_id, authorized_at from merchant_alipay_auths where merchant_id = ${merchantId}`;
  const r = rows[0];
  return r ? { authAppId: r.auth_app_id, alipayUserId: r.alipay_user_id, authorizedAt: r.authorized_at.toISOString() } : null;
}

/** 代调用用：商户的 app_auth_token，没绑定返回 null。 */
export async function getAuthToken(merchantId: string): Promise<string | null> {
  const sql = await requireSql();
  const rows = await sql<{ app_auth_token: string }[]>`
    select app_auth_token from merchant_alipay_auths where merchant_id = ${merchantId}`;
  return rows[0]?.app_auth_token ?? null;
}

/**
 * 解除绑定：BBpay 删掉 token、不再代调用。
 * 支付宝规定授权只能由商户自己在支付宝里取消，所以页面上会提示商户去支付宝再取消一次。
 */
export async function deleteBinding(merchantId: string): Promise<void> {
  const sql = await requireSql();
  await sql`delete from merchant_alipay_auths where merchant_id = ${merchantId}`;
}

/** 平台后台：哪些商户已绑定。 */
export async function boundMerchantIds(): Promise<Set<string>> {
  const sql = await requireSql();
  const rows = await sql<{ merchant_id: string }[]>`select merchant_id from merchant_alipay_auths`;
  return new Set(rows.map((r) => r.merchant_id));
}

/**
 * 商户在支付宝里取消了授权（应用网关收到 alipay.open.auth.appauth.cancelled）：删掉对应绑定。
 * 带了 token 就只删 token 对得上的那条，免得取消消息晚到、误删商户刚重新授权的新绑定。
 * 返回被解绑的商户 id。
 */
export async function revokeByAuthApp(authAppId: string, appAuthToken?: string): Promise<string[]> {
  const sql = await requireSql();
  const rows = appAuthToken
    ? await sql<{ merchant_id: string }[]>`
        delete from merchant_alipay_auths where auth_app_id = ${authAppId} and app_auth_token = ${appAuthToken} returning merchant_id`
    : await sql<{ merchant_id: string }[]>`
        delete from merchant_alipay_auths where auth_app_id = ${authAppId} returning merchant_id`;
  return rows.map((r) => r.merchant_id);
}

/** 授权变更通知带来新 token：只更新已经绑定过的商户，不凭通知新建绑定（不知道是哪个商户）。 */
export async function refreshByAuthApp(authAppId: string, t: { appAuthToken: string; appRefreshToken?: string; userId?: string }): Promise<string[]> {
  const sql = await requireSql();
  const rows = await sql<{ merchant_id: string }[]>`
    update merchant_alipay_auths set
      app_auth_token = ${t.appAuthToken},
      app_refresh_token = coalesce(${t.appRefreshToken ?? null}, app_refresh_token),
      alipay_user_id = coalesce(${t.userId ?? null}, alipay_user_id)
    where auth_app_id = ${authAppId}
    returning merchant_id`;
  return rows.map((r) => r.merchant_id);
}

export interface SignStatusSnapshot {
  items: ProductSignStatus[] | null;
  /** 查询失败时的原因（错误码 + 支付宝原话） */
  error: string | null;
  checkedAt: string | null;
}

/** 上次查到的签约状态（不调支付宝）。没绑定返回 null。 */
export async function getSignStatus(merchantId: string): Promise<SignStatusSnapshot | null> {
  const sql = await requireSql();
  const rows = await sql<{ sign_status: ProductSignStatus[] | null; sign_status_error: string | null; sign_checked_at: Date | null }[]>`
    select sign_status, sign_status_error, sign_checked_at from merchant_alipay_auths where merchant_id = ${merchantId}`;
  const r = rows[0];
  return r ? { items: reclassify(r.sign_status), error: r.sign_status_error, checkedAt: r.sign_checked_at?.toISOString() ?? null } : null;
}

/**
 * 用商户的授权令牌向支付宝查收款产品的签约状态（alipay.open.agent.signstatus.query），结果存库。
 * 必须带 app_auth_token：BBpay 应用自己调用时，支付宝不允许查别的商户（QUERY_SIGN_STATUS_NOT_AUTH）。
 * 没绑定、没配正式应用或没有支付宝 PID 时返回 null。只读，不改支付宝那边任何东西。
 */
export async function refreshSignStatus(merchantId: string): Promise<SignStatusSnapshot | null> {
  const client = alipayFor("live");
  if (!client) return null;
  const sql = await requireSql();
  const rows = await sql<{ app_auth_token: string; alipay_user_id: string | null }[]>`
    select app_auth_token, alipay_user_id from merchant_alipay_auths where merchant_id = ${merchantId}`;
  const b = rows[0];
  if (!b?.alipay_user_id) return null;
  let items: ProductSignStatus[] | null = null;
  let error: string | null = null;
  try {
    const res = await client.sdk.exec("alipay.open.agent.signstatus.query", compact({
      appAuthToken: b.app_auth_token,
      bizContent: { pid: b.alipay_user_id, product_codes: PAY_PRODUCTS.map((p) => p.code) },
    }));
    if (res.code === "10000") items = parseSignStatusList(res);
    else error = [res.subCode || res.code, res.subMsg || res.msg].filter(Boolean).join(" ");
  } catch (err) {
    error = (err as Error).message;
  }
  // 查询失败时保留上次成功的结果，只记下这次的错误
  const saved = await sql<{ sign_status: ProductSignStatus[] | null; sign_checked_at: Date }[]>`
    update merchant_alipay_auths set
      sign_status = coalesce(${items ? sql.json(items as unknown as Parameters<typeof sql.json>[0]) : null}, sign_status),
      sign_status_error = ${error ? error.slice(0, 500) : null},
      sign_checked_at = now()
    where merchant_id = ${merchantId} and app_auth_token = ${b.app_auth_token}
    returning sign_status, sign_checked_at`;
  const r = saved[0];
  return r ? { items: reclassify(r.sign_status), error, checkedAt: r.sign_checked_at.toISOString() } : null;
}

/** 每日定时任务：刷新所有已绑定商户的签约状态。返回刷新了几个。 */
export async function refreshAllSignStatus(): Promise<number> {
  if (!alipayFor("live")) return 0;
  const sql = await requireSql();
  const rows = await sql<{ merchant_id: string }[]>`
    select merchant_id from merchant_alipay_auths where alipay_user_id is not null`;
  let n = 0;
  for (const { merchant_id } of rows) {
    if (await refreshSignStatus(merchant_id).catch(() => null)) n++;
  }
  return n;
}
