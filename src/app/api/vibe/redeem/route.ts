import { NextResponse } from "next/server";
import { DatabaseRequiredError } from "@/lib/db";
import { merchantFromRequest } from "@/lib/merchants/session";
import { redeemCodeForApi } from "@/lib/billing/codes";
import { graceUntil } from "@/lib/billing/rules";

/**
 * POST /api/vibe/redeem   用商户自己的 API Key 兑换兑换码（测试 Key、正式 Key 都可以，兑换的是 BBpay 月费）
 * body: { code: "BBP-XXXX-XXXX-XXXX" }（大小写、空格、少写横杠都能认）
 * 200 { plan, months, expires_at, grace_until, previous_plan, plan_changed, redeemed_at, replayed }
 * 同一商户重复兑换同一个码：不再加时间，原样返回 replayed: true。
 * 400 格式不对；401 Key 无效；404 码不存在；409 已被别人用 / 已作废 / 长期有效账号（reason: lifetime_account，码不占用）；429 失败次数太多。
 * 套餐到期、过了宽限期的商户也能用（这正是续期的场景）。
 */
export async function POST(req: Request) {
  try {
    const who = await merchantFromRequest(req);
    if (who === "none" || who === "invalid") return NextResponse.json({ error: "API Key 无效或已作废" }, { status: 401 });
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
    }
    if (typeof body.code !== "string") return NextResponse.json({ error: "缺少 code" }, { status: 400 });

    const r = await redeemCodeForApi(who.id, body.code);
    if (!r.ok) return NextResponse.json({ error: r.error, ...(r.reason ? { reason: r.reason } : {}) }, { status: r.status });
    return NextResponse.json({
      plan: r.plan,
      months: r.months,
      // 有效期到这一天（北京时间，含当天）；之后还有宽限期
      expires_at: r.paidUntil,
      grace_until: r.paidUntil ? graceUntil(r.paidUntil) : null,
      previous_plan: r.previousPlan,
      plan_changed: !r.replayed && r.plan !== r.previousPlan,
      redeemed_at: r.redeemedAt,
      replayed: r.replayed,
    });
  } catch (err) {
    if (err instanceof DatabaseRequiredError) return NextResponse.json({ error: err.message }, { status: 503 });
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
