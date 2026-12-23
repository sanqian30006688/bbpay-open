import test from "node:test";
import assert from "node:assert/strict";
import { ordersCsv } from "./csv.ts";

const base = {
  orderNo: "A1", outTradeNo: "A1", merchantId: "m", mode: "live", channel: "wap", subject: "会员, 月卡", amount: "9.90",
  status: "TRADE_SUCCESS", tradeNo: "2026", buyerLogonId: "abc***@qq.com", paidAt: "2026-12-17T01:00:00Z",
  createdAt: "2026-12-17T00:59:00Z", updatedAt: "2026-12-17T01:00:00Z", refundedAmount: "0",
} as const;

test("导出 CSV：表头、BOM、逗号转义、状态中文", () => {
  const csv = ordersCsv([{ ...base }] as never);
  assert.ok(csv.startsWith("\uFEFF订单号,"));
  assert.match(csv, /"会员, 月卡"/);
  assert.match(csv, /已付款/);
});

test("导出 CSV：公式开头的内容加单引号", () => {
  const csv = ordersCsv([{ ...base, subject: "=HYPERLINK(1)" }] as never);
  assert.match(csv, /'=HYPERLINK\(1\)/);
});
