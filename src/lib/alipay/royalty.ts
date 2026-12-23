import "server-only";
import { getAlipay, AlipayApiError } from "./client";
import { compact, royaltyAmount } from "./rules";

/**
 * 商家分账（BBpay 作为分账收入方，单笔不超过订单金额 30%）。
 * 文档：项目文件 alipay-docs/raw/fz-009yja.txt（接入指南）、api-bind.txt、api-settle.txt、api-settlequery.txt
 *
 * 流程：
 * 1. bindRoyaltyReceiver：把收入方加进商家的分账关系集（一次即可，重复绑定支付宝会报已存在，这里当成功）。
 *    绑定后约 30 秒才生效。
 * 2. 下单时传 extend_params.royalty_freeze=true（见 page-pay.ts），钱先冻结在商家余额里，防止被挪走。
 * 3. 付款成功后约 30 秒，settleRoyalty 发起分账，带 royalty_finish=true：分完自动解冻剩余资金。
 * 4. querySettle 查分账结果（SUCCESS / FAIL / PROCESSING）。
 *
 * appAuthToken 不传 = 用 BBpay 自己的应用（沙箱自测）；正式环境代商家调用时必传。
 */

export interface RoyaltyReceiver {
  /** 2088 开头的支付宝用户号 */
  userId: string;
  memo?: string;
}

/** 绑定分账接收方。已绑定过也算成功。 */
export async function bindRoyaltyReceiver(receiver: RoyaltyReceiver, outRequestNo: string, appAuthToken?: string) {
  const { sdk } = getAlipay();
  const res = await sdk.exec("alipay.trade.royalty.relation.bind", compact({
    appAuthToken,
    bizContent: {
      out_request_no: outRequestNo,
      receiver_list: [{ type: "userId", account: receiver.userId, memo: receiver.memo ?? "BBpay 服务费" }],
    },
  }));
  // 重复绑定时支付宝返回「分账关系已存在」，不影响后续分账
  const alreadyBound = /EXIST/i.test(res.subCode ?? "") || /已存在/.test(res.subMsg ?? "");
  if (res.code !== "10000" && !alreadyBound) {
    throw new AlipayApiError("alipay.trade.royalty.relation.bind", res.code, res.subCode, res.subMsg);
  }
  return { alreadyBound };
}

export interface SettleRoyaltyInput {
  /** 支付宝交易号 trade_no */
  tradeNo: string;
  /** 订单实收金额 */
  orderAmount: string;
  /** 分账比例，0 ~ 0.3 */
  ratio: number;
  receiver: RoyaltyReceiver;
  /** 分账请求号：同一个号重复请求支付宝只会处理一次，用订单号派生，天然幂等 */
  outRequestNo: string;
  /** 分完后解冻剩余资金（下单时冻结了才有意义），默认 true */
  finish?: boolean;
  appAuthToken?: string;
}

export async function settleRoyalty(input: SettleRoyaltyInput) {
  const { sdk } = getAlipay();
  const amount = royaltyAmount(input.orderAmount, input.ratio);
  const res = await sdk.exec("alipay.trade.order.settle", compact({
    appAuthToken: input.appAuthToken,
    bizContent: {
      out_request_no: input.outRequestNo,
      trade_no: input.tradeNo,
      royalty_parameters: [{
        royalty_type: "transfer",
        trans_in_type: "userId",
        trans_in: input.receiver.userId,
        amount,
        desc: "BBpay 服务费",
        royalty_scene: "平台服务费",
      }],
      extend_params: { royalty_finish: String(input.finish ?? true) },
    },
  }));
  if (res.code !== "10000") {
    throw new AlipayApiError("alipay.trade.order.settle", res.code, res.subCode, res.subMsg);
  }
  return { settleNo: (res as { settleNo?: string }).settleNo, royaltyAmount: amount };
}

export interface SettleDetail {
  operationType: string;
  amount: string;
  state: "SUCCESS" | "FAIL" | "PROCESSING" | string;
  transIn?: string;
  errorCode?: string;
  errorDesc?: string;
}

/** 查分账结果。 */
export async function querySettle(tradeNo: string, outRequestNo: string, appAuthToken?: string) {
  const { sdk } = getAlipay();
  const res = await sdk.exec("alipay.trade.order.settle.query", compact({
    appAuthToken,
    bizContent: { trade_no: tradeNo, out_request_no: outRequestNo },
  }));
  if (res.code !== "10000") {
    throw new AlipayApiError("alipay.trade.order.settle.query", res.code, res.subCode, res.subMsg);
  }
  const list = ((res as { royaltyDetailList?: SettleDetail[] }).royaltyDetailList ?? []);
  return { operationDt: (res as { operationDt?: string }).operationDt, details: list };
}
