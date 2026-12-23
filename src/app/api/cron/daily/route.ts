import { NextResponse } from "next/server";
import { cronGuard } from "@/lib/cron";
import { retryDue } from "@/lib/webhooks/deliver";
import { sendRenewalReminders } from "@/lib/billing/store";
import { refreshPendingApplications } from "@/lib/signing/store";
import { sweepPendingOrders } from "@/lib/orders/sync";
import { refreshAllSignStatus } from "@/lib/merchants/alipay-auth";

// 补查订单要逐个调支付宝，给足时间
export const maxDuration = 300;

/**
 * GET /api/cron/daily：每天一次的定时任务（vercel.json；Hobby 套餐只能每天一次）。
 * - 补查下单超过 20 分钟、48 小时内还在待付款的订单（支付宝通知丢了时，补上到账状态和给商户的通知）
 * - 补发到期要重试的 Webhook
 * - 发续费提醒邮件（到期前 3 天、到期当天）
 * - 刷新代开通订单码支付的申请状态（审核通过 / 驳回时给商户发邮件）
 * - 刷新已绑定商户的收款产品签约状态（收款账户页显示）
 * 生产环境必须设 CRON_SECRET（Vercel 定时任务会自动带上）；一小时内只跑一次，见 lib/cron.ts。
 */
export async function GET(req: Request) {
  const blocked = await cronGuard(req, "daily");
  if (blocked) return blocked;
  const swept = await sweepPendingOrders(300);
  const retried = await retryDue(50);
  const reminders = await sendRenewalReminders();
  const signing = await refreshPendingApplications().catch((err) => {
    console.error("[cron] signing", err);
    return -1;
  });
  const signStatus = await refreshAllSignStatus().catch((err) => {
    console.error("[cron] sign status", err);
    return -1;
  });
  return NextResponse.json({ swept, retried, reminders, signing, signStatus });
}
