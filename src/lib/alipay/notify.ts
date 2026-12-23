import "server-only";
import { allAlipayClients, type AlipayClient } from "./client";

/** 支付宝异步通知里我们关心的字段。 */
export interface TradeNotify {
  /** 发通知的应用是沙箱还是正式 */
  env: "sandbox" | "production";
  notifyId: string;
  notifyType: string;
  appId: string;
  authAppId?: string;
  outTradeNo: string;
  tradeNo: string;
  tradeStatus: "WAIT_BUYER_PAY" | "TRADE_CLOSED" | "TRADE_SUCCESS" | "TRADE_FINISHED" | string;
  totalAmount: string;
  buyerLogonId?: string;
  gmtPayment?: string;
}

/**
 * 用支付宝公钥验签，并核对 app_id 是 BBpay 自己的某个应用（沙箱、正式、月费）。
 * 返回发通知的那个应用，验签失败返回 null。交易通知和应用网关消息都用它。
 */
export function notifyClient(form: Record<string, string>): AlipayClient | null {
  for (const c of allAlipayClients()) {
    if (form.app_id === c.config.appId && c.sdk.checkNotifySignV2(form)) return c;
  }
  return null;
}

export function verifyNotify(form: Record<string, string>): boolean {
  return notifyClient(form) !== null;
}

/**
 * 校验并解析支付宝异步通知（application/x-www-form-urlencoded）。
 * 验签失败或 app_id 不是 BBpay 的任何一个应用时返回 null。
 */
export function parseTradeNotify(form: Record<string, string>): TradeNotify | null {
  const client = notifyClient(form);
  if (!client) return null;
  return {
    env: client.config.env,
    notifyId: form.notify_id,
    notifyType: form.notify_type,
    appId: form.app_id,
    authAppId: form.auth_app_id,
    outTradeNo: form.out_trade_no,
    tradeNo: form.trade_no,
    tradeStatus: form.trade_status,
    totalAmount: form.total_amount,
    buyerLogonId: form.buyer_logon_id,
    gmtPayment: form.gmt_payment,
  };
}
