/**
 * 退款的纯规则（不依赖数据库和 SDK，方便单元测试）。
 * 依据：alipay.trade.refund / alipay.trade.fastpay.refund.query 文档（见 docs 调研）。
 */
import { toCents } from "../alipay/rules.ts";

export type RefundStatus = "pending" | "succeeded" | "failed";

/** 退款单号：和订单号一样，字母、数字、_、-，最长 64 位。 */
export function isValidRefundNo(no: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(no);
}

/** 这次退 amount 之后，累计退款（已成功 + 处理中）会不会超过订单金额。 */
export function exceedsRefundable(orderAmount: string, alreadyRefunding: string, amount: string): boolean {
  return toCents(alreadyRefunding) + toCents(amount) > toCents(orderAmount);
}

/**
 * 退款接口返回 10000 之后怎么判断：fund_change=Y 就是退款成功；
 * N 或没有这个字段要再查一次退款（refund.query 返回 REFUND_SUCCESS 才算成功）。
 */
export function refundResponseOutcome(fundChange: string | undefined): "succeeded" | "check" {
  return fundChange === "Y" ? "succeeded" : "check";
}

/**
 * 退款接口报错时：系统错误 / 网络问题 = 结果未知，保持处理中（用同一个退款单号重试）；
 * 其他业务错误（余额不足、交易已完结……）= 这次没退成。
 */
export function refundErrorOutcome(subCode: string | undefined): "pending" | "failed" {
  if (!subCode || subCode === "ACQ.SYSTEM_ERROR" || subCode === "ACQ.REFUND_CHARGE_ERROR") return "pending";
  return "failed";
}

/** 常见退款错误的中文说明（给商户看）。 */
export const REFUND_ERROR_HINT: Record<string, string> = {
  "ACQ.SELLER_BALANCE_NOT_ENOUGH": "支付宝账户余额不足，充值后用同一个退款单号重试",
  "ACQ.TRADE_HAS_FINISHED": "交易已超过退款期限，支付宝不允许再退，请线下处理",
  "ACQ.TRADE_HAS_CLOSE": "交易已关闭（可能已全额退款），不能再退",
  "ACQ.TRADE_NOT_ALLOW_REFUND": "这笔交易不允许退款",
  "ACQ.REASON_TRADE_REFUND_FEE_ERR": "累计退款金额超过了订单金额",
  "ACQ.REFUND_AMT_NOT_EQUAL_TOTAL": "退款金额超限（沙箱里只能全额退一次）",
  "ACQ.DISCORDANT_REPEAT_REQUEST": "这个退款单号已经退过，金额和这次不一样",
  "ACQ.NOT_ALLOW_PARTIAL_REFUND": "这笔交易用了优惠，只能全额退款",
  "ACQ.BUYER_NOT_EXIST": "买家已注销支付宝账号，请线下处理",
};
