import "server-only";
import { randomBytes } from "node:crypto";
import { requireSql } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/merchants/crypto";
import { bjToday, type Plan } from "@/lib/admin/access";
import { codePrefix, formatCode, isLifetime, MAX_CODE_MONTHS, MAX_CODES_PER_BATCH, normalizeCode } from "./codes-rules";
import { GRACE_DAYS } from "./rules";

/**
 * 兑换码：合作平台（比如建站平台）已经向店主收过钱，给店主发码，店主凭码免付款开通或延期。
 * 数据库只存码的哈希和前 8 位；码只在生成时显示一次。每个码只能用一次。
 */

export interface RedeemCode {
  id: string;
  prefix: string;
  source: string;
  plan: Plan;
  months: number;
  note: string | null;
  createdAt: string;
  revokedAt: string | null;
  redeemedBy: string | null;
  redeemedByName: string | null;
  redeemedAt: string | null;
}

export async function createCodes(input: { source: string; plan: Plan; months: number; count: number; note?: string }): Promise<string[]> {
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > MAX_CODES_PER_BATCH) throw new Error(`数量要在 1 到 ${MAX_CODES_PER_BATCH} 之间`);
  if (!Number.isInteger(input.months) || input.months < 1 || input.months > MAX_CODE_MONTHS) throw new Error(`月数要在 1 到 ${MAX_CODE_MONTHS} 之间`);
  const sql = await requireSql();
  const codes: string[] = [];
  for (let i = 0; i < input.count; i++) codes.push(formatCode(randomBytes(12)));
  const rows = codes.map((c) => ({
    id: `rc_${randomToken(9)}`, code_hash: sha256(c), prefix: codePrefix(c),
    source: input.source, plan: input.plan, months: input.months, note: input.note || null,
  }));
  await sql`insert into redeem_codes ${sql(rows, "id", "code_hash", "prefix", "source", "plan", "months", "note")}`;
  return codes;
}

export type CodeCheck =
  | { ok: true; plan: Plan; months: number; source: string }
  | { ok: false; error: string };

/** 先看一眼码能不能用（注册前给出明确的报错）；真正占用在 redeemCode 里。 */
export async function checkCode(input: string): Promise<CodeCheck> {
  const code = normalizeCode(input);
  if (!code) return { ok: false, error: "兑换码格式不对，应该像 BBP-XXXX-XXXX-XXXX" };
  const sql = await requireSql();
  const rows = await sql<{ plan: Plan; months: number; source: string; revoked_at: Date | null; redeemed_at: Date | null }[]>`
    select plan, months, source, revoked_at, redeemed_at from redeem_codes where code_hash = ${sha256(code)}`;
  const r = rows[0];
  if (!r) return { ok: false, error: "兑换码不存在，请核对一下" };
  if (r.revoked_at) return { ok: false, error: "这个兑换码已作废" };
  if (r.redeemed_at) return { ok: false, error: "这个兑换码已经用过了" };
  return { ok: true, plan: r.plan, months: r.months, source: r.source };
}

export type RedeemResult =
  | { ok: true; plan: Plan; months: number; paidUntil: string }
  | { ok: false; error: string; lifetime?: true };

export const LIFETIME_REDEEM_ERROR = "这个账号是长期有效的，不需要兑换；兑换码没有被使用，可以留着给别的账号";

/**
 * 兑换：占用码 + 开通商户（第一次）+ 套餐改成码上的 + 到期日顺延 N 个月（规则同付费续费：
 * 没过宽限期从原到期日顺延，过了从今天算）。一个事务里做完，同一个码并发兑换只有一次成功。
 * 长期有效的账号（已开通、没有到期日）不能兑换：否则会被改成按月、套餐也被码上的覆盖。直接拒绝，码不占用。
 */
export async function redeemCode(merchantId: string, input: string, today = bjToday()): Promise<RedeemResult> {
  const code = normalizeCode(input);
  if (!code) return { ok: false, error: "兑换码格式不对，应该像 BBP-XXXX-XXXX-XXXX" };
  const sql = await requireSql();
  const result = await sql.begin(async (tx) => {
    // 先锁住商户行再判断，避免和后台「设为长期有效」等改动交错
    const [m] = await tx<{ activated_at: Date | null; paid_until: string | null }[]>`
      select activated_at, to_char(paid_until, 'YYYY-MM-DD') as paid_until from merchants where id = ${merchantId} for update`;
    if (m && isLifetime(m.activated_at, m.paid_until)) return "lifetime" as const;
    const claimed = await tx<{ plan: Plan; months: number }[]>`
      update redeem_codes set redeemed_by = ${merchantId}, redeemed_at = now()
      where code_hash = ${sha256(code)} and redeemed_at is null and revoked_at is null
      returning plan, months`;
    const c = claimed[0];
    if (!c) return null;
    const rows = await tx<{ paid_until: string }[]>`
      update merchants set
        activated_at = coalesce(activated_at, now()),
        trial_at = null,
        plan = ${c.plan},
        paid_until = ((case when paid_until is not null and paid_until >= ${today}::date - ${GRACE_DAYS}::int
                            then paid_until else ${today}::date end)
                      + make_interval(months => ${c.months}))::date
      where id = ${merchantId} and disabled_at is null
      returning to_char(paid_until, 'YYYY-MM-DD') as paid_until`;
    if (!rows[0]) throw new Error("账号已停用，不能兑换");
    return { plan: c.plan, months: c.months, paidUntil: rows[0].paid_until };
  });
  if (result === "lifetime") return { ok: false, error: LIFETIME_REDEEM_ERROR, lifetime: true };
  if (!result) return (await checkCode(code)) as RedeemResult;
  console.info("[codes] 已兑换", codePrefix(code), merchantId, result.plan, result.months);
  return { ok: true, ...result };
}

export async function revokeCode(id: string): Promise<void> {
  const sql = await requireSql();
  await sql`update redeem_codes set revoked_at = now() where id = ${id} and redeemed_at is null`;
}

export async function listCodes(limit = 200): Promise<RedeemCode[]> {
  const sql = await requireSql();
  const rows = await sql<{
    id: string; prefix: string; source: string; plan: Plan; months: number; note: string | null; created_at: Date;
    revoked_at: Date | null; redeemed_by: string | null; redeemed_by_name: string | null; redeemed_at: Date | null;
  }[]>`
    select c.*, m.name as redeemed_by_name from redeem_codes c left join merchants m on m.id = c.redeemed_by
    order by c.created_at desc limit ${limit}`;
  return rows.map((r) => ({
    id: r.id, prefix: r.prefix, source: r.source, plan: r.plan, months: r.months, note: r.note,
    createdAt: r.created_at.toISOString(), revokedAt: r.revoked_at?.toISOString() ?? null,
    redeemedBy: r.redeemed_by, redeemedByName: r.redeemed_by_name, redeemedAt: r.redeemed_at?.toISOString() ?? null,
  }));
}

export interface CodeMonth { month: string; source: string; plan: Plan; codes: number; months: number }

/** 按月（北京时间）、来源、套餐统计兑换量，月底和合作平台对账用。 */
export async function redeemedByMonth(): Promise<CodeMonth[]> {
  const sql = await requireSql();
  const rows = await sql<{ month: string; source: string; plan: Plan; codes: number; months: number }[]>`
    select to_char(redeemed_at at time zone 'Asia/Shanghai', 'YYYY-MM') as month, source, plan,
      count(*)::int as codes, sum(months)::int as months
    from redeem_codes where redeemed_at is not null
    group by 1, 2, 3 order by 1 desc, 2, 3 limit 60`;
  return rows;
}

// ---------- API 兑换（合作平台用店主的 Key 自动兑换） ----------

/** 每个商户每小时最多失败多少次（码不存在、已被别人用、已作废），超出返回 429。 */
export const REDEEM_FAILURES_PER_HOUR = 20;

export type ApiRedeemResult =
  | { ok: true; replayed: boolean; plan: Plan; months: number; paidUntil: string | null; previousPlan: Plan; redeemedAt: string }
  | { ok: false; status: 400 | 404 | 409 | 429; error: string; reason?: "lifetime_account" };

/**
 * 给 POST /api/vibe/redeem 用：和后台兑换同一套规则（redeemCode），另外
 * - 同一商户重复兑换同一个码：不再加时间，原样返回（replayed: true）；
 * - 失败次数限流，防止拿 Key 暴力试码；
 * - 长期有效的账号返回 409 reason=lifetime_account，有效期和套餐都不动、码不占用，也不算失败次数。
 */
export async function redeemCodeForApi(merchantId: string, input: string): Promise<ApiRedeemResult> {
  const code = normalizeCode(input);
  if (!code) return { ok: false, status: 400, error: "兑换码格式不对，应该像 BBP-XXXX-XXXX-XXXX" };
  const sql = await requireSql();
  const [{ n }] = await sql<{ n: number }[]>`
    select count(*)::int as n from redeem_failures
    where merchant_id = ${merchantId} and created_at > now() - interval '1 hour'`;
  if (n >= REDEEM_FAILURES_PER_HOUR) return { ok: false, status: 429, error: "兑换失败次数太多，请一小时后再试" };

  const fail = async (status: 404 | 409, error: string): Promise<ApiRedeemResult> => {
    await sql`insert into redeem_failures (merchant_id) values (${merchantId})`;
    return { ok: false, status, error };
  };
  const current = async () => (await sql<{ plan: Plan; paid_until: string | null; activated_at: Date | null }[]>`
    select plan, to_char(paid_until, 'YYYY-MM-DD') as paid_until, activated_at from merchants where id = ${merchantId}`)[0];
  const lifetime: ApiRedeemResult = { ok: false, status: 409, error: LIFETIME_REDEEM_ERROR, reason: "lifetime_account" };
  const lookup = async () => (await sql<{ plan: Plan; months: number; redeemed_by: string | null; redeemed_at: Date | null; revoked_at: Date | null }[]>`
    select plan, months, redeemed_by, redeemed_at, revoked_at from redeem_codes where code_hash = ${sha256(code)}`)[0];

  const before = await current();
  if (!before) return { ok: false, status: 404, error: "商户不存在" };
  const row = await lookup();
  if (!row) return fail(404, "兑换码不存在");
  if (row.redeemed_at) {
    if (row.redeemed_by === merchantId) {
      return {
        ok: true, replayed: true, plan: before.plan, months: row.months, paidUntil: before.paid_until,
        previousPlan: before.plan, redeemedAt: row.redeemed_at.toISOString(),
      };
    }
    if (isLifetime(before.activated_at, before.paid_until)) return lifetime;
    return fail(409, "这个兑换码已经被其他账号用过了");
  }
  if (isLifetime(before.activated_at, before.paid_until)) return lifetime;
  if (row.revoked_at) return fail(409, "这个兑换码已作废");

  const r = await redeemCode(merchantId, code);
  if (!r.ok && r.lifetime) return lifetime;
  if (!r.ok) {
    // 并发：刚好被占用了，再看一眼是不是自己
    const again = await lookup();
    if (again?.redeemed_by === merchantId && again.redeemed_at) {
      const now = await current();
      return { ok: true, replayed: true, plan: now?.plan ?? again.plan, months: again.months, paidUntil: now?.paid_until ?? null,
        previousPlan: before.plan, redeemedAt: again.redeemed_at.toISOString() };
    }
    return fail(409, r.error);
  }
  return { ok: true, replayed: false, plan: r.plan, months: r.months, paidUntil: r.paidUntil, previousPlan: before.plan, redeemedAt: new Date().toISOString() };
}
