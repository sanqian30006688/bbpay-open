import { NextResponse } from "next/server";
import { DatabaseRequiredError } from "@/lib/db";
import { MAX_CODE_MONTHS, isValidIdempotencyKey } from "@/lib/billing/codes-rules";
import { issuePartnerCode, partnerFromRequest, type PartnerCode } from "@/lib/billing/partners";

/**
 * POST /api/partner/codes   合作方自动生成兑换码（Authorization: Bearer bbp_partner_...）
 * body: { plan: "basic"|"pro", months: 1–24, note?: string(≤200), idempotency_key: string }
 * 201 新生成；200 同一个 idempotency_key 的重放（返回同一个码，replayed: true）。
 * 400 参数错误；401 密钥无效或已停用；409 idempotency_key 已用过但参数不同（或密钥轮换过）；429 超过每日上限。
 */
export async function POST(req: Request) {
  try {
    const partner = await partnerFromRequest(req);
    if (!partner) return NextResponse.json({ error: "合作方密钥无效或已停用" }, { status: 401 });

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
    }
    const { plan, months, note, idempotency_key } = body;
    if (plan !== "basic" && plan !== "pro") return NextResponse.json({ error: "plan 只能是 basic 或 pro" }, { status: 400 });
    if (typeof months !== "number" || !Number.isInteger(months) || months < 1 || months > MAX_CODE_MONTHS) {
      return NextResponse.json({ error: `months 要是 1 到 ${MAX_CODE_MONTHS} 的整数` }, { status: 400 });
    }
    if (note !== undefined && note !== null && (typeof note !== "string" || note.length > 200)) {
      return NextResponse.json({ error: "note 要是字符串，最长 200 字" }, { status: 400 });
    }
    if (!isValidIdempotencyKey(idempotency_key)) {
      return NextResponse.json({ error: "idempotency_key 必填：1–128 位，只能用字母、数字和 _ - : ." }, { status: 400 });
    }

    const result = await issuePartnerCode(partner, {
      plan, months, note: typeof note === "string" && note.trim() ? note.trim() : null, idempotencyKey: idempotency_key,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error, ...(result.existing ? { existing: result.existing } : {}) }, { status: result.status });
    }
    return NextResponse.json(codeJson(result.code), { status: result.status });
  } catch (err) {
    if (err instanceof DatabaseRequiredError) return NextResponse.json({ error: err.message }, { status: 503 });
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

function codeJson(c: PartnerCode) {
  return {
    code: c.code,
    prefix: c.prefix,
    plan: c.plan,
    months: c.months,
    note: c.note,
    idempotency_key: c.idempotencyKey,
    created_at: c.createdAt,
    // 兑换码本身不过期；兑换后按 months 顺延店主的有效期
    expires_at: null,
    replayed: c.replayed === true,
  };
}
