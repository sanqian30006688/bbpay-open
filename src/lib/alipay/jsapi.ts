import "server-only";
import { AlipayApiError, type AlipayClient } from "./client";
import { compact, formatAmount, isValidOutTradeNo } from "./rules";

/**
 * 小程序支付（JSAPI 支付）：BBpay 自己的月费小程序用。
 * 流程：小程序 my.getAuthCode（静默授权 auth_base）→ 服务端用授权码换 openid →
 * alipay.trade.create（JSAPI_PAY）拿 trade_no → 小程序 my.tradePay 拉起收银台。
 * 两个接口都要用小程序自己的 APPID 和密钥调用（授权码是发给这个小程序的）。
 */

export interface MiniBuyer {
  /** 应用配置成 openid 时返回 */
  openId?: string;
  /** 老应用（uid 模式）返回 2088 开头的用户 ID */
  userId?: string;
}

/** alipay.system.oauth.token：小程序授权码换买家标识。授权码一次性、几分钟内有效。 */
export async function exchangeAuthCode(code: string, client: AlipayClient): Promise<MiniBuyer> {
  const res = await client.sdk.exec("alipay.system.oauth.token", { grantType: "authorization_code", code }) as
    Record<string, string | undefined>;
  const openId = res.openId || undefined;
  const userId = res.userId || undefined;
  if (!openId && !userId) {
    throw new AlipayApiError("alipay.system.oauth.token", res.code ?? "UNKNOWN", res.subCode, res.subMsg);
  }
  return { openId, userId };
}

export interface CreateJsapiTradeInput {
  outTradeNo: string;
  amount: string;
  subject: string;
  buyer: MiniBuyer;
  /** 例如 "30m" */
  timeoutExpress?: string;
}

/** alipay.trade.create（JSAPI_PAY）：返回支付宝交易号，交给小程序的 my.tradePay。 */
export async function createJsapiTrade(input: CreateJsapiTradeInput, client: AlipayClient): Promise<string> {
  if (!isValidOutTradeNo(input.outTradeNo)) {
    throw new Error("out_trade_no 只能包含字母、数字、下划线、中划线，最长 64 位");
  }
  const { sdk, config } = client;
  const res = await sdk.exec("alipay.trade.create", {
    notifyUrl: config.notifyUrl,
    bizContent: compact({
      out_trade_no: input.outTradeNo,
      total_amount: formatAmount(input.amount),
      subject: input.subject.slice(0, 256),
      product_code: "JSAPI_PAY",
      // 付款所在的小程序。用小程序自己的 APPID 下单时就是它自己
      op_app_id: config.appId,
      buyer_open_id: input.buyer.openId,
      buyer_id: input.buyer.openId ? undefined : input.buyer.userId,
      timeout_express: input.timeoutExpress ?? "30m",
    }),
  }) as Record<string, string | undefined>;
  if (res.code !== "10000" || !res.tradeNo) {
    throw new AlipayApiError("alipay.trade.create", res.code ?? "UNKNOWN", res.subCode, res.subMsg);
  }
  return res.tradeNo;
}
