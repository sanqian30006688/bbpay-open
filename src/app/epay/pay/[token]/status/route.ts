import { NextResponse } from "next/server";
import { cashierState } from "@/lib/epay/cashier";

/** GET /epay/pay/<令牌>/status：收银页轮询用。 */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  try {
    const s = await cashierState(token);
    return NextResponse.json(
      { status: s.kind, next: s.kind === "paid" ? s.next : null },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    console.error("[epay cashier status]", err);
    return NextResponse.json({ status: "error" }, { status: 500 });
  }
}
