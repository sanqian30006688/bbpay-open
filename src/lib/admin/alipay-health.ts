import "server-only";
import { getAlipay, type AlipayClient } from "@/lib/alipay/client";
import { readAlipayConfig } from "@/lib/alipay/config";

/**
 * 支付宝接口自检：查一笔不存在的订单。
 * 返回「交易不存在」(ACQ.TRADE_NOT_EXIST) 说明网关能连上、我们的签名和支付宝公钥都对。
 */
export async function pingAlipay(client?: AlipayClient): Promise<{ ok: boolean; ms: number; detail: string }> {
  const t = Date.now();
  if (!client && !readAlipayConfig()) return { ok: false, ms: 0, detail: "没有配置支付宝密钥" };
  try {
    const { sdk } = client ?? getAlipay();
    const res = await Promise.race([
      sdk.exec("alipay.trade.query", { bizContent: { out_trade_no: "BBPAY-HEALTHCHECK" } }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("8 秒没响应")), 8000)),
    ]);
    const ms = Date.now() - t;
    if (res.subCode === "ACQ.TRADE_NOT_EXIST" || res.code === "10000") return { ok: true, ms, detail: "网关可达，签名验证通过" };
    // 第三方应用不带商户授权令牌不能直接调交易接口；能返回这个错误说明 APPID 和签名都已经通过
    if (res.subCode === "isv.self-invoke-forbidden") return { ok: true, ms, detail: "网关可达，签名验证通过（第三方应用，交易需商户授权）" };
    return { ok: false, ms, detail: `${res.code} ${res.subCode ?? ""} ${res.subMsg ?? res.msg ?? ""}`.trim() };
  } catch (e) {
    return { ok: false, ms: Date.now() - t, detail: e instanceof Error ? e.message : String(e) };
  }
}
