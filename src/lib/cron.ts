import "server-only";
import { NextResponse } from "next/server";
import { getSql } from "@/lib/db";

/**
 * 定时任务的公共检查：
 * - 生产环境必须设 CRON_SECRET，请求要带 Authorization: Bearer <CRON_SECRET>（Vercel 定时任务会自动带上）；没设就一律拒绝。
 * - 同一个任务一小时内只跑一次：每跑一次都要逐个商户调支付宝，被反复触发会让支付宝限流，影响真实下单。
 * 通过返回 null；不通过返回要直接回给请求方的响应。
 */
export async function cronGuard(req: Request, job: string): Promise<NextResponse | null> {
  const secret = process.env.CRON_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    console.error(`[cron] ${job}: 没有设 CRON_SECRET，拒绝运行`);
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!(await claimRun(job))) return NextResponse.json({ skipped: true });
  return null;
}

async function claimRun(job: string): Promise<boolean> {
  const sql = await getSql();
  if (!sql) return true;
  const rows = await sql`
    insert into cron_runs (job, ran_at) values (${job}, now())
    on conflict (job) do update set ran_at = now() where cron_runs.ran_at < now() - interval '1 hour'
    returning job`;
  return rows.length > 0;
}
