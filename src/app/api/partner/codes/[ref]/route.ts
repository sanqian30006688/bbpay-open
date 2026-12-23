import { NextResponse } from "next/server";
import { DatabaseRequiredError } from "@/lib/db";
import { findPartnerCodes, partnerFromRequest } from "@/lib/billing/partners";

/**
 * GET /api/partner/codes/:ref   查自己生成的兑换码有没有被兑换（Authorization: Bearer bbp_partner_...）
 * ref 可以是 idempotency_key、完整兑换码，或前缀 BBP-XXXX（前缀可能对应多个，按时间倒序最多 20 个）。
 * 返回 { codes: [{ prefix, plan, months, note, idempotency_key, created_at, status, redeemed_at, merchant }] }，
 * merchant 是脱敏后的店主邮箱；找不到返回 404。
 */
export async function GET(req: Request, ctx: { params: Promise<{ ref: string }> }) {
  try {
    const partner = await partnerFromRequest(req);
    if (!partner) return NextResponse.json({ error: "合作方密钥无效或已停用" }, { status: 401 });
    const ref = decodeURIComponent((await ctx.params).ref).trim();
    if (!ref || ref.length > 128) return NextResponse.json({ error: "查询参数不对" }, { status: 400 });
    const codes = await findPartnerCodes(partner.id, ref);
    if (codes.length === 0) return NextResponse.json({ error: "没有找到这个兑换码" }, { status: 404 });
    return NextResponse.json({
      codes: codes.map((c) => ({
        prefix: c.prefix, plan: c.plan, months: c.months, note: c.note, idempotency_key: c.idempotencyKey,
        created_at: c.createdAt, status: c.status, redeemed_at: c.redeemedAt, merchant: c.merchant,
      })),
    });
  } catch (err) {
    if (err instanceof DatabaseRequiredError) return NextResponse.json({ error: err.message }, { status: 503 });
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
