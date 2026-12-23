import { NextResponse } from "next/server";
import { cronGuard } from "@/lib/cron";
import { retryDue } from "@/lib/webhooks/deliver";

/**
 * GET /api/cron/webhooks：补发到期要重试的 Webhook（vercel.json 里的定时任务调用；Hobby 套餐只能每天一次）。
 * 平时每来一条支付宝通知也会顺手补发，这里兜底。生产环境必须设 CRON_SECRET（Vercel 定时任务会自动带上），见 lib/cron.ts。
 */
export async function GET(req: Request) {
  const blocked = await cronGuard(req, "webhooks");
  if (blocked) return blocked;
  const sent = await retryDue(50);
  return NextResponse.json({ retried: sent });
}
