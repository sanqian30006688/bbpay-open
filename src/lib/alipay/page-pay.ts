import "server-only";
import { getAlipay, AlipayApiError, type AlipayClient } from "./client";
import { compact, formatAmount, isValidOutTradeNo } from "./rules";

/**
 * vibe pay：电脑网站支付 alipay.trade.page.pay（服务商代调用）。
 *
 * 注意（见调研笔记）：
 * - 商家需要有与支付宝账号主体一致的 ICP 备案，否则只有 30 天试用期。
 * - 个人账户（无营业执照）限额 50 元/笔、1000 元/日。
 */
export interface CreatePagePayInput {
  /**
   * 商家授权给 BBpay 后得到的 app_auth_token。
   * 不传 = 用 BBpay 自己的应用直接收款（仅用于沙箱自测，沙箱里通常没有商家授权）。
   */
  appAuthToken?: string;
  outTradeNo: string;
  amount: string;
  subject: string;
  /** 付款完成后跳回商家网站的地址 */
  returnUrl?: string;
  /** 订单超时，例如 "15m" */
  timeoutExpress?: string;
  /**
   * 收银台类型：page = 电脑网站支付（默认），wap = 手机网站支付 alipay.trade.wap.pay。
   * 手机网站支付是单独的产品，正式环境要商家另外开通；沙箱里两个都能用。
   */
  channel?: "page" | "wap";
  /** 要分账的订单传 true：资金先冻结在商家余额里，分账时带 royalty_finish 解冻（见 royalty.ts） */
  royaltyFreeze?: boolean;
  /** 用哪个应用下单，默认 getAlipay()（月费传 getBillingAlipay()） */
  client?: AlipayClient;
}

/** 生成支付宝收银台跳转链接（GET）。前端直接 302 过去即可。 */
export function createPagePayUrl(input: CreatePagePayInput): string {
  if (!isValidOutTradeNo(input.outTradeNo)) {
    throw new Error("out_trade_no 只能包含字母、数字、下划线、中划线，最长 64 位");
  }
  const { sdk, config } = input.client ?? getAlipay();
  const wap = input.channel === "wap";
  return sdk.pageExecute(wap ? "alipay.trade.wap.pay" : "alipay.trade.page.pay", "GET", compact({
    appAuthToken: input.appAuthToken,
    notifyUrl: config.notifyUrl,
    returnUrl: input.returnUrl,
    bizContent: {
      out_trade_no: input.outTradeNo,
      total_amount: formatAmount(input.amount),
      subject: input.subject.slice(0, 256),
      product_code: wap ? "QUICK_WAP_WAY" : "FAST_INSTANT_TRADE_PAY",
      timeout_express: input.timeoutExpress ?? "15m",
      ...(input.royaltyFreeze ? { extend_params: { royalty_freeze: "true" } } : {}),
    },
  }));
}

export interface CreateQrPayInput {
  /** 同 CreatePagePayInput.appAuthToken */
  appAuthToken?: string;
  outTradeNo: string;
  amount: string;
  subject: string;
  /** 订单超时，例如 "15m"（二维码本身最长 2 小时有效） */
  timeoutExpress?: string;
  royaltyFreeze?: boolean;
  /** 买家 IP，传给支付宝风控（business_params.mc_create_trade_ip）；支付宝报 ACQ.RISK_MERCHANT_IP_NOT_EXIST 时必传 */
  buyerIp?: string;
  client?: AlipayClient;
}

/**
 * 订单码支付 alipay.trade.precreate（product_code=QR_CODE_OFFLINE，原「当面付扫码支付」）。
 * 返回码串 https://qr.alipay.com/xxx：电脑上画成二维码给买家扫；手机浏览器里直接打开会跳到支付宝 App 付款。
 * 付款结果和网站支付一样走异步通知（notify_url）+ alipay.trade.query，不依赖任何手机。
 *
 * 准入（https://opendocs.alipay.com/open/05osux.md）：企业、个人账号都能签，要门店照片、店名、地址；
 * 个人账号要营业执照，资料不全时单笔 ≤2000、单日 ≤20000 元，且 30 天内要补全。不需要 ICP 备案。
 * 同一个单号未付款时重复调用，支付宝会给一个新码串，旧码作废。
 */
export async function createQrPay(input: CreateQrPayInput): Promise<string> {
  if (!isValidOutTradeNo(input.outTradeNo)) {
    throw new Error("out_trade_no 只能包含字母、数字、下划线、中划线，最长 64 位");
  }
  const { sdk, config } = input.client ?? getAlipay();
  const res = await sdk.exec("alipay.trade.precreate", compact({
    appAuthToken: input.appAuthToken,
    notifyUrl: config.notifyUrl,
    bizContent: {
      out_trade_no: input.outTradeNo,
      total_amount: formatAmount(input.amount),
      subject: input.subject.slice(0, 256),
      product_code: "QR_CODE_OFFLINE",
      timeout_express: input.timeoutExpress ?? "15m",
      ...(input.royaltyFreeze ? { extend_params: { royalty_freeze: "true" } } : {}),
      ...(input.buyerIp ? { business_params: { mc_create_trade_ip: input.buyerIp } } : {}),
    },
  }));
  const qrCode = (res as { qrCode?: string }).qrCode;
  if (res.code !== "10000" || !qrCode) {
    throw new AlipayApiError("alipay.trade.precreate", res.code, res.subCode, res.subMsg);
  }
  return qrCode;
}

/** 查询订单状态 alipay.trade.query。appAuthToken 不传 = 查 BBpay 自己应用下的订单。 */
export async function queryTrade(outTradeNo: string, appAuthToken?: string, client?: AlipayClient) {
  const { sdk } = client ?? getAlipay();
  const res = await sdk.exec("alipay.trade.query", compact({
    appAuthToken,
    bizContent: { out_trade_no: outTradeNo },
  }));
  if (res.code !== "10000") {
    throw new AlipayApiError("alipay.trade.query", res.code, res.subCode, res.subMsg);
  }
  return res as typeof res & { tradeStatus: string; tradeNo: string; totalAmount: string; buyerUserId?: string };
}

/**
 * 退款 alipay.trade.refund。outRequestNo 在同一笔交易里唯一；结果不明时用同样的单号和金额重试，不会重复退。
 * 返回 code=10000 只代表请求被受理：fundChange=Y 才是退成功，否则要用 queryRefund 确认。
 */
export async function refundTrade(
  input: { outTradeNo: string; amount: string; outRequestNo: string; reason?: string },
  appAuthToken?: string,
  client?: AlipayClient,
) {
  const { sdk } = client ?? getAlipay();
  const res = await sdk.exec("alipay.trade.refund", compact({
    appAuthToken,
    bizContent: compact({
      out_trade_no: input.outTradeNo,
      refund_amount: formatAmount(input.amount),
      out_request_no: input.outRequestNo,
      refund_reason: input.reason?.slice(0, 256),
    }),
  }));
  if (res.code !== "10000") {
    throw new AlipayApiError("alipay.trade.refund", res.code, res.subCode, res.subMsg);
  }
  return res as typeof res & { fundChange?: string; refundFee?: string; gmtRefundPay?: string };
}

/** 退款查询 alipay.trade.fastpay.refund.query。refundStatus=REFUND_SUCCESS 才算退成功。 */
export async function queryRefund(outTradeNo: string, outRequestNo: string, appAuthToken?: string, client?: AlipayClient) {
  const { sdk } = client ?? getAlipay();
  const res = await sdk.exec("alipay.trade.fastpay.refund.query", compact({
    appAuthToken,
    bizContent: { out_trade_no: outTradeNo, out_request_no: outRequestNo, query_options: ["gmt_refund_pay"] },
  }));
  if (res.code !== "10000") {
    throw new AlipayApiError("alipay.trade.fastpay.refund.query", res.code, res.subCode, res.subMsg);
  }
  return res as typeof res & { refundStatus?: string; refundAmount?: string; gmtRefundPay?: string };
}
