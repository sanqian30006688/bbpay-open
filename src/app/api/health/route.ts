import { NextResponse } from "next/server";
import { invalidAppIdEnvs, readAlipayConfig, readBillingAlipayConfig, readBillingMiniConfig, readLiveAlipayConfig } from "@/lib/alipay/config";
import { getOrderStore } from "@/lib/orders/store";

/**
 * GET /api/health：检查服务是否启动、支付宝各个应用是否已配置（不返回任何密钥）。
 * live / billing / mini 只给 APPID 后 4 位，方便核对 Vercel 里填的是不是对的应用。
 * bad_env 列出填了但格式不对的 APPID 变量。
 */
export function GET() {
  const cfg = readAlipayConfig();
  const tail = (c: { appId: string } | null) => (c ? { configured: true, app_id_tail: c.appId.slice(-4) } : { configured: false });
  const badEnv = invalidAppIdEnvs();
  return NextResponse.json({
    ok: badEnv.length === 0,
    alipay: cfg ? { configured: true, env: cfg.env } : { configured: false },
    live: tail(readLiveAlipayConfig()),
    billing: tail(readBillingAlipayConfig()),
    mini: tail(readBillingMiniConfig()),
    ...(badEnv.length ? { bad_env: badEnv } : {}),
    orders: getOrderStore().kind,
  });
}
