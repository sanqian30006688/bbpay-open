import { NextResponse } from "next/server";
import { DatabaseRequiredError } from "@/lib/db";
import { merchantFromRequest } from "@/lib/merchants/session";
import { graceUntil, isExpired, isSuspended } from "@/lib/billing/rules";
import { bjToday } from "@/lib/admin/access";

/**
 * GET /api/vibe/account   用 API Key 查自己的套餐和有效期（店铺后台显示有效期、做到期提醒用）
 * 200 { name, plan, expires_at, grace_until, status: trial|active|grace|suspended, livemode }
 * expires_at 为 null = 长期有效（平台手动开通的账号）。
 * trial = 免费体验、还没付第一个月：沙箱 Key 能用，正式收款要先付月费（expires_at 是一个已过去的日期）。
 */
export async function GET(req: Request) {
  try {
    const who = await merchantFromRequest(req);
    if (who === "none" || who === "invalid") return NextResponse.json({ error: "API Key 无效或已作废" }, { status: 401 });
    const today = bjToday();
    const status = who.trial ? "trial" : isSuspended(who.paidUntil, today) ? "suspended" : isExpired(who.paidUntil, today) ? "grace" : "active";
    return NextResponse.json({
      name: who.name,
      plan: who.plan,
      expires_at: who.paidUntil,
      grace_until: who.paidUntil ? graceUntil(who.paidUntil) : null,
      status,
      livemode: who.keyMode === "live",
    });
  } catch (err) {
    if (err instanceof DatabaseRequiredError) return NextResponse.json({ error: err.message }, { status: 503 });
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
