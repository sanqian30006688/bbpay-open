import "server-only";
import { requireSql } from "@/lib/db";
import { LEGAL_VERSION } from "@/lib/legal";
import { hashPassword, newApiKey, PENDING_PASSWORD, randomToken, sha256, verifyPassword } from "./crypto";

/** 商户账号、会话、API Key 的数据库操作。 */

export interface Merchant {
  id: string;
  email: string;
  name: string;
  siteUrl: string | null;
  plan: "basic" | "pro";
  createdAt: string;
  /** 被平台停用的时间；停用后不能登录，会话和 API Key 都失效 */
  disabledAt: string | null;
  /** 开通时间；为空 = 自助注册还没付款，不能登录、不能用 API */
  activatedAt: string | null;
  /** 已付至（北京时间日期 YYYY-MM-DD）；为空 = 没登记（早期账号，不限制） */
  paidUntil: string | null;
  /** 免费体验中：注册了但还没付第一个月（可以绑支付宝、签约、沙箱测试，正式收款要先付费） */
  trial: boolean;
}

export interface ApiKeyInfo {
  id: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

type MerchantRow = {
  id: string; email: string; name: string; site_url: string | null; plan: "basic" | "pro"; created_at: Date;
  disabled_at: Date | null; activated_at: Date | null; paid_until: Date | string | null; trial_at?: Date | null;
};

/** date 列：postgres 库默认解析成 Date（UTC 零点），统一转回 YYYY-MM-DD。 */
const dateOnly = (d: Date | string | null): string | null =>
  d === null ? null : typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10);

const toMerchant = (r: MerchantRow): Merchant => ({
  id: r.id, email: r.email, name: r.name, siteUrl: r.site_url, plan: r.plan, createdAt: r.created_at.toISOString(),
  disabledAt: r.disabled_at?.toISOString() ?? null,
  activatedAt: r.activated_at?.toISOString() ?? null,
  paidUntil: dateOnly(r.paid_until),
  trial: r.trial_at != null,
});

export const SESSION_DAYS = 30;

/**
 * 自助注册：先建一个「待付款」账号（activated_at 为空），付完月费再开通。
 * 同一邮箱之前注册了但没付款的，用这次填的信息覆盖（换个密码重新付款）；已开通的返回 null。
 */
export async function createPendingMerchant(input: {
  email: string; password: string; name: string; siteUrl?: string; plan: "basic" | "pro";
}): Promise<Merchant | null> {
  const sql = await requireSql();
  const rows = await sql<MerchantRow[]>`
    insert into merchants (id, email, password_hash, name, site_url, plan, terms_version, terms_accepted_at)
    values (${`m_${randomToken(9)}`}, ${input.email.trim().toLowerCase()}, ${hashPassword(input.password)},
            ${input.name.trim()}, ${input.siteUrl?.trim() || null}, ${input.plan}, ${LEGAL_VERSION}, now())
    on conflict (email) do update set
      password_hash = excluded.password_hash, name = excluded.name, site_url = excluded.site_url, plan = excluded.plan,
      terms_version = excluded.terms_version, terms_accepted_at = excluded.terms_accepted_at
    where merchants.activated_at is null and merchants.disabled_at is null
    returning *`;
  return rows[0] ? toMerchant(rows[0]) : null;
}

/**
 * 免费开通：还没开通的账号（刚注册，或以前注册了没付款的）直接开通成「免费体验」。
 * 已付至设成已过宽限期的日期（见 trialPaidUntil），正式收款默认被拦住，付第一个月后从当天算。
 * 已开通的账号不动，返回 null。
 */
export async function startTrial(merchantId: string, paidUntil: string): Promise<Merchant | null> {
  const sql = await requireSql();
  const rows = await sql<MerchantRow[]>`
    update merchants set activated_at = now(), trial_at = now(), paid_until = ${paidUntil}
    where id = ${merchantId} and activated_at is null and disabled_at is null
    returning *`;
  return rows[0] ? toMerchant(rows[0]) : null;
}

/** 改密码：先核对旧密码。旧密码不对返回 false。 */
export async function changePassword(merchantId: string, oldPassword: string, newPassword: string): Promise<boolean> {
  const sql = await requireSql();
  const rows = await sql<{ password_hash: string }[]>`select password_hash from merchants where id = ${merchantId}`;
  if (!rows[0] || !verifyPassword(oldPassword, rows[0].password_hash)) return false;
  await sql`update merchants set password_hash = ${hashPassword(newPassword)} where id = ${merchantId}`;
  return true;
}

/**
 * 登录校验。邮箱不存在和密码错误返回同样的 null，不暴露哪个邮箱注册过。
 * 密码对但账号被停用时照常返回商户（disabledAt 有值），由调用方提示「已停用」。
 */
export async function verifyLogin(email: string, password: string): Promise<Merchant | null> {
  const sql = await requireSql();
  const rows = await sql<(MerchantRow & { password_hash: string })[]>`
    select * from merchants where email = ${email.trim().toLowerCase()}`;
  const row = rows[0];
  if (!row) {
    hashPassword(password); // 让「邮箱不存在」和「密码错误」耗时接近
    return null;
  }
  return verifyPassword(password, row.password_hash) ? toMerchant(row) : null;
}

// ---------- 平台开通（邀请链接） ----------

export const INVITE_DAYS = 7;

/** 平台在总后台手动开通（线下收款时用）：直接算开通，先不设密码，等商户用邀请链接自己设。邮箱已存在返回 null。 */
export async function createInvitedMerchant(input: {
  email: string; name: string; siteUrl?: string; plan: "basic" | "pro"; paidUntil: string | null;
}): Promise<Merchant | null> {
  const sql = await requireSql();
  const rows = await sql<MerchantRow[]>`
    insert into merchants (id, email, password_hash, name, site_url, plan, paid_until, activated_at)
    values (${`m_${randomToken(9)}`}, ${input.email.trim().toLowerCase()}, ${PENDING_PASSWORD},
            ${input.name.trim()}, ${input.siteUrl?.trim() || null}, ${input.plan}, ${input.paidUntil}, now())
    on conflict (email) do nothing
    returning *`;
  return rows[0] ? toMerchant(rows[0]) : null;
}

export const RESET_MINUTES = 60;
export type InviteKind = "invite" | "reset";

/**
 * 生成设置密码链接令牌（库里只存哈希）：invite = 平台手动开通，7 天有效；reset = 忘记密码，60 分钟有效。
 * 同一商户之前没用过的链接作废。
 */
export async function createInvite(merchantId: string, kind: InviteKind = "invite"): Promise<{ token: string; expiresAt: Date }> {
  const sql = await requireSql();
  const token = randomToken();
  const ms = kind === "reset" ? RESET_MINUTES * 60_000 : INVITE_DAYS * 86400_000;
  const expiresAt = new Date(Date.now() + ms);
  await sql.begin(async (tx) => {
    await tx`delete from merchant_invites where merchant_id = ${merchantId} and used_at is null`;
    await tx`insert into merchant_invites (token_hash, merchant_id, expires_at, kind) values (${sha256(token)}, ${merchantId}, ${expiresAt}, ${kind})`;
  });
  return { token, expiresAt };
}

/** 最近 60 秒内有没有发过找回密码链接（防止被拿来刷邮件）。 */
export async function resetRecentlySent(merchantId: string, seconds = 60): Promise<boolean> {
  const sql = await requireSql();
  // 不分 invite / reset：发新链接会作废旧链接，两种都要限频，免得别人反复点让真正的主人一直设不成密码
  const rows = await sql`
    select 1 from merchant_invites where merchant_id = ${merchantId} and created_at > now() - make_interval(secs => ${seconds})`;
  return rows.length > 0;
}

export async function merchantByEmail(email: string): Promise<Merchant | null> {
  const sql = await requireSql();
  const rows = await sql<MerchantRow[]>`select * from merchants where email = ${email.trim().toLowerCase()}`;
  return rows[0] ? toMerchant(rows[0]) : null;
}

/** 查链接对应的商户和用途；无效、过期、用过、商户停用都返回 null。 */
export async function merchantByInvite(token: string): Promise<{ merchant: Merchant; kind: InviteKind } | null> {
  const sql = await requireSql();
  const rows = await sql<(MerchantRow & { invite_kind: InviteKind })[]>`
    select m.*, i.kind as invite_kind from merchant_invites i join merchants m on m.id = i.merchant_id
    where i.token_hash = ${sha256(token)} and i.used_at is null and i.expires_at > now() and m.disabled_at is null`;
  return rows[0] ? { merchant: toMerchant(rows[0]), kind: rows[0].invite_kind } : null;
}

/** 用链接设密码。一个链接只能用一次（同一条 SQL 里标记已用）。重设密码时顺带让其他设备上的登录全部失效。 */
export async function acceptInvite(token: string, password: string): Promise<Merchant | null> {
  const sql = await requireSql();
  return sql.begin(async (tx) => {
    const used = await tx<{ merchant_id: string; kind: InviteKind }[]>`
      update merchant_invites set used_at = now()
      where token_hash = ${sha256(token)} and used_at is null and expires_at > now()
      returning merchant_id, kind`;
    if (!used[0]) return null;
    if (used[0].kind === "reset") await tx`delete from sessions where merchant_id = ${used[0].merchant_id}`;
    const rows = await tx<MerchantRow[]>`
      update merchants set password_hash = ${hashPassword(password)}
      where id = ${used[0].merchant_id} and disabled_at is null
      returning *`;
    return rows[0] ? toMerchant(rows[0]) : null;
  });
}

// ---------- 会话 ----------

/** 新建会话，返回要放进 cookie 的原始令牌（库里只存哈希）。 */
export async function createSession(merchantId: string): Promise<{ token: string; expiresAt: Date }> {
  const sql = await requireSql();
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await sql`insert into sessions (token_hash, merchant_id, expires_at) values (${sha256(token)}, ${merchantId}, ${expiresAt})`;
  return { token, expiresAt };
}

export async function merchantById(id: string): Promise<Merchant | null> {
  const sql = await requireSql();
  const rows = await sql<MerchantRow[]>`select * from merchants where id = ${id}`;
  return rows[0] ? toMerchant(rows[0]) : null;
}

export async function merchantBySession(token: string): Promise<Merchant | null> {
  const sql = await requireSql();
  const rows = await sql<MerchantRow[]>`
    select m.* from sessions s join merchants m on m.id = s.merchant_id
    where s.token_hash = ${sha256(token)} and s.expires_at > now()
      and m.disabled_at is null and m.activated_at is not null`;
  return rows[0] ? toMerchant(rows[0]) : null;
}

export async function deleteSession(token: string): Promise<void> {
  const sql = await requireSql();
  await sql`delete from sessions where token_hash = ${sha256(token)}`;
}

// ---------- API Key ----------

/** 新建 API Key，原始 key 只在这里返回一次。 */
export async function createApiKey(merchantId: string, live: boolean): Promise<{ key: string; info: ApiKeyInfo }> {
  const sql = await requireSql();
  const { key, prefix } = newApiKey(live);
  const id = `key_${randomToken(9)}`;
  const rows = await sql<{ created_at: Date }[]>`
    insert into api_keys (id, merchant_id, key_hash, prefix)
    values (${id}, ${merchantId}, ${sha256(key)}, ${prefix})
    returning created_at`;
  return { key, info: { id, prefix, createdAt: rows[0].created_at.toISOString(), lastUsedAt: null, revokedAt: null } };
}

export async function listApiKeys(merchantId: string): Promise<ApiKeyInfo[]> {
  const sql = await requireSql();
  const rows = await sql<{ id: string; prefix: string; created_at: Date; last_used_at: Date | null; revoked_at: Date | null }[]>`
    select id, prefix, created_at, last_used_at, revoked_at from api_keys
    where merchant_id = ${merchantId} order by created_at desc`;
  return rows.map((r) => ({
    id: r.id,
    prefix: r.prefix,
    createdAt: r.created_at.toISOString(),
    lastUsedAt: r.last_used_at?.toISOString() ?? null,
    revokedAt: r.revoked_at?.toISOString() ?? null,
  }));
}

export async function revokeApiKey(merchantId: string, keyId: string): Promise<void> {
  const sql = await requireSql();
  await sql`update api_keys set revoked_at = now() where id = ${keyId} and merchant_id = ${merchantId} and revoked_at is null`;
}

/** 用 API Key 找商户（作废的 Key、停用的商户都不算），顺便记录最后使用时间。 */
export async function merchantByApiKey(key: string): Promise<Merchant | null> {
  const sql = await requireSql();
  const rows = await sql<MerchantRow[]>`
    update api_keys k set last_used_at = now()
    from merchants m
    where k.key_hash = ${sha256(key)} and k.revoked_at is null and m.id = k.merchant_id
      and m.disabled_at is null and m.activated_at is not null
    returning m.*`;
  return rows[0] ? toMerchant(rows[0]) : null;
}
