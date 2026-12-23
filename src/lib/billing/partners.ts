import "server-only";
import { createHmac } from "node:crypto";
import { requireSql } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/merchants/crypto";
import type { Plan } from "@/lib/admin/access";
import {
  codePrefix, DEFAULT_PARTNER_DAILY_LIMIT, formatCode, maskEmail, normalizeCode, PARTNER_KEY_PREFIX,
} from "./codes-rules";

/**
 * 合作方（比如建站平台）：拿 bbp_partner_ 密钥调 /api/partner/codes，在店主续费时自动生成兑换码。
 * - 密钥只能生成和查询自己的兑换码，查不到商户、动不了钱；数据库只存哈希。
 * - 幂等：同一个 idempotency_key 重复调用返回同一个码。码不落库，而是用「密钥 + 幂等键」做 HMAC 算出来，
 *   重放时再算一遍、和库里的哈希核对；所以数据库泄露也拿不到码原文。轮换密钥后，旧的幂等键不能再取回原码。
 * - 每把密钥每天（北京时间）最多生成 daily_limit 个，超出返回 429。
 */

export interface Partner {
  id: string;
  name: string;
  prefix: string;
  dailyLimit: number;
  createdAt: string;
  disabledAt: string | null;
  lastUsedAt: string | null;
  /** 今天（北京时间）已生成的码数 */
  todayCount: number;
}

type PartnerRow = {
  id: string; name: string; prefix: string; daily_limit: number; created_at: Date; disabled_at: Date | null;
  last_used_at: Date | null; today_count?: number;
};

const TODAY_START = `(date_trunc('day', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai')`;

function newPartnerKey(): { key: string; prefix: string } {
  const key = `${PARTNER_KEY_PREFIX}${randomToken(24)}`;
  return { key, prefix: key.slice(0, PARTNER_KEY_PREFIX.length + 4) };
}

/** 用密钥和幂等键算出兑换码（同样的输入永远得到同一个码）。 */
function derivedCode(partnerKey: string, idempotencyKey: string): string {
  const mac = createHmac("sha256", partnerKey).update(`bbpay-redeem-code:${idempotencyKey}`).digest();
  return formatCode(new Uint8Array(mac.subarray(0, 12)));
}

// ---------- 总后台 ----------

export async function listPartners(): Promise<Partner[]> {
  const sql = await requireSql();
  const rows = await sql<PartnerRow[]>`
    select p.*, (select count(*)::int from redeem_codes c
                 where c.partner_id = p.id and c.created_at >= ${sql.unsafe(TODAY_START)}) as today_count
    from partners p order by p.created_at`;
  return rows.map((r) => ({
    id: r.id, name: r.name, prefix: r.prefix, dailyLimit: r.daily_limit, createdAt: r.created_at.toISOString(),
    disabledAt: r.disabled_at?.toISOString() ?? null, lastUsedAt: r.last_used_at?.toISOString() ?? null,
    todayCount: r.today_count ?? 0,
  }));
}

/** 新建合作方，返回密钥原文（只显示这一次）。 */
export async function createPartner(name: string, dailyLimit = DEFAULT_PARTNER_DAILY_LIMIT): Promise<string> {
  const sql = await requireSql();
  const { key, prefix } = newPartnerKey();
  await sql`
    insert into partners (id, name, key_hash, prefix, daily_limit)
    values (${`pt_${randomToken(9)}`}, ${name}, ${sha256(key)}, ${prefix}, ${dailyLimit})`;
  return key;
}

/** 换一把新密钥（旧的立即失效），返回新密钥原文。 */
export async function rotatePartnerKey(id: string): Promise<string | null> {
  const sql = await requireSql();
  const { key, prefix } = newPartnerKey();
  const rows = await sql`update partners set key_hash = ${sha256(key)}, prefix = ${prefix} where id = ${id} returning id`;
  return rows[0] ? key : null;
}

export async function setPartnerDisabled(id: string, disabled: boolean): Promise<void> {
  const sql = await requireSql();
  await sql`update partners set disabled_at = ${disabled ? sql`now()` : null} where id = ${id}`;
}

export async function setPartnerLimit(id: string, dailyLimit: number): Promise<void> {
  const sql = await requireSql();
  await sql`update partners set daily_limit = ${dailyLimit} where id = ${id}`;
}

// ---------- 合作方接口 ----------

export interface PartnerAuth { id: string; name: string; dailyLimit: number; key: string }

/** 从 Authorization: Bearer bbp_partner_... 认出合作方；无效或已停用返回 null。 */
export async function partnerFromRequest(req: Request): Promise<PartnerAuth | null> {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  const key = m?.[1];
  if (!key || !key.startsWith(PARTNER_KEY_PREFIX)) return null;
  const sql = await requireSql();
  const rows = await sql<{ id: string; name: string; daily_limit: number }[]>`
    update partners set last_used_at = now()
    where key_hash = ${sha256(key)} and disabled_at is null
    returning id, name, daily_limit`;
  const r = rows[0];
  return r ? { id: r.id, name: r.name, dailyLimit: r.daily_limit, key } : null;
}

export interface PartnerCode {
  code?: string;
  prefix: string;
  plan: Plan;
  months: number;
  note: string | null;
  idempotencyKey: string | null;
  createdAt: string;
  replayed?: boolean;
}

export type IssueResult =
  | { ok: true; status: 200 | 201; code: PartnerCode }
  | { ok: false; status: 409 | 429; error: string; existing?: Pick<PartnerCode, "prefix" | "plan" | "months" | "note"> };

type CodeRow = {
  prefix: string; plan: Plan; months: number; note: string | null; idempotency_key: string | null; created_at: Date;
  code_hash: string; redeemed_at: Date | null; revoked_at: Date | null; redeemed_by: string | null;
};

const toPartnerCode = (r: CodeRow): PartnerCode => ({
  prefix: r.prefix, plan: r.plan, months: r.months, note: r.note, idempotencyKey: r.idempotency_key,
  createdAt: r.created_at.toISOString(),
});

/** 生成（或按幂等键取回）一个兑换码。 */
export async function issuePartnerCode(
  partner: PartnerAuth,
  input: { plan: Plan; months: number; note: string | null; idempotencyKey: string },
): Promise<IssueResult> {
  const sql = await requireSql();
  const code = derivedCode(partner.key, input.idempotencyKey);
  return sql.begin(async (tx) => {
    // 同一个合作方的请求排队：幂等检查和每日计数不会被并发请求绕过
    await tx`select pg_advisory_xact_lock(hashtext(${`partner-codes:${partner.id}`}))`;
    const [existing] = await tx<CodeRow[]>`
      select * from redeem_codes where partner_id = ${partner.id} and idempotency_key = ${input.idempotencyKey}`;
    if (existing) {
      const same = existing.plan === input.plan && existing.months === input.months && (existing.note ?? null) === input.note;
      const summary = { prefix: existing.prefix, plan: existing.plan, months: existing.months, note: existing.note };
      if (!same) return { ok: false, status: 409, error: "这个 idempotency_key 已经用过，但 plan / months / note 和上次不一样", existing: summary };
      if (existing.code_hash !== sha256(code)) {
        return { ok: false, status: 409, error: "密钥轮换过，无法再取回这个 idempotency_key 当时的兑换码原文", existing: summary };
      }
      return { ok: true, status: 200, code: { ...toPartnerCode(existing), code, replayed: true } };
    }
    const [{ n }] = await tx<{ n: number }[]>`
      select count(*)::int as n from redeem_codes
      where partner_id = ${partner.id} and created_at >= ${tx.unsafe(TODAY_START)}`;
    if (n >= partner.dailyLimit) {
      return { ok: false, status: 429, error: `今天已生成 ${n} 个，达到每日上限 ${partner.dailyLimit}，明天（北京时间）再试或联系 BBpay 提高上限` };
    }
    const [row] = await tx<CodeRow[]>`
      insert into redeem_codes (id, code_hash, prefix, source, plan, months, note, partner_id, idempotency_key)
      values (${`rc_${randomToken(9)}`}, ${sha256(code)}, ${codePrefix(code)}, ${partner.name}, ${input.plan}, ${input.months},
        ${input.note}, ${partner.id}, ${input.idempotencyKey})
      returning *`;
    return { ok: true, status: 201, code: { ...toPartnerCode(row), code } };
  });
}

export interface PartnerCodeStatus extends PartnerCode {
  status: "unused" | "redeemed" | "revoked";
  redeemedAt: string | null;
  merchant: string | null;
}

/** 查合作方自己生成的码：按 idempotency_key、完整兑换码或前缀（BBP-XXXX，可能对应多个，返回最近的）。 */
export async function findPartnerCodes(partnerId: string, ref: string): Promise<PartnerCodeStatus[]> {
  const sql = await requireSql();
  const full = normalizeCode(ref);
  const prefix = /^BBP-[A-Z0-9]{4}$/i.test(ref) ? ref.toUpperCase() : null;
  const where = full
    ? sql`c.code_hash = ${sha256(full)}`
    : prefix ? sql`c.prefix = ${prefix}` : sql`c.idempotency_key = ${ref}`;
  const rows = await sql<(CodeRow & { email: string | null })[]>`
    select c.*, m.email from redeem_codes c left join merchants m on m.id = c.redeemed_by
    where c.partner_id = ${partnerId} and ${where}
    order by c.created_at desc limit 20`;
  return rows.map((r) => ({
    ...toPartnerCode(r),
    status: r.redeemed_at ? "redeemed" : r.revoked_at ? "revoked" : "unused",
    redeemedAt: r.redeemed_at?.toISOString() ?? null,
    merchant: r.redeemed_at ? (r.email ? maskEmail(r.email) : "已删除的商户") : null,
  }));
}
