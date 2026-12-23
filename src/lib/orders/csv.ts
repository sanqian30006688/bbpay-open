import type { Order } from "./store";

const STATUS_CN: Record<string, string> = {
  WAIT_BUYER_PAY: "待付款", TRADE_SUCCESS: "已付款", TRADE_FINISHED: "已完成", TRADE_CLOSED: "已关闭",
};

function cell(v: string | null | undefined): string {
  const s = v ?? "";
  // 防止 Excel 把 = + - @ 开头的内容当公式执行
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** 商户订单导出成 CSV（带 BOM，Excel 直接打开不乱码）。 */
export function ordersCsv(orders: Order[]): string {
  const head = ["订单号", "支付宝交易号", "模式", "付款方式", "商品", "金额", "状态", "已退款", "买家支付宝", "下单时间", "付款时间"];
  const lines = orders.map((o) => [
    o.orderNo, o.tradeNo, o.mode === "test" ? "测试" : "正式", o.channel, o.subject, o.amount,
    STATUS_CN[o.status] ?? o.status, o.refundedAmount ?? "0", o.buyerLogonId, o.createdAt, o.paidAt,
  ].map(cell).join(","));
  return "\uFEFF" + [head.join(","), ...lines].join("\r\n") + "\r\n";
}
