import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize, niceStep, bjDay } from "./stats.ts";

const now = new Date("2026-11-01T15:00:00Z"); // 北京时间 11-01 23:00

test("按北京时间分天", () => {
  // UTC 10-31 17:00 = 北京 11-01 01:00，算今天
  assert.equal(bjDay("2026-10-31T17:00:00Z"), bjDay(now));
  assert.equal(bjDay("2026-10-31T15:59:00Z"), bjDay(now) - 1);
});

test("summarize 统计收款、笔数、今天、上期", () => {
  const s = summarize([
    { amount: "0.01", status: "TRADE_SUCCESS", createdAt: "2026-11-01T14:00:00Z", paidAt: "2026-11-01T14:01:00Z" },
    { amount: "29.90", status: "TRADE_FINISHED", createdAt: "2026-10-30T02:00:00Z", paidAt: "2026-10-30T02:00:00Z" },
    { amount: "5.00", status: "WAIT_BUYER_PAY", createdAt: "2026-11-01T10:00:00Z", paidAt: null },
    { amount: "10.00", status: "TRADE_SUCCESS", createdAt: "2026-09-20T02:00:00Z", paidAt: "2026-09-20T02:00:00Z" },
    { amount: "99.00", status: "TRADE_CLOSED", createdAt: "2026-11-01T02:00:00Z", paidAt: null },
  ], now);
  assert.equal(s.daily.length, 30);
  assert.equal(s.daily[29], 0.01);
  assert.equal(s.daily[27], 29.9);
  assert.equal(s.total30, 29.91);
  assert.equal(s.paid30, 2);
  assert.equal(s.created30, 4);
  assert.equal(s.paidToday, 1);
  assert.equal(s.prevTotal30, 10);
  assert.equal(s.startDate, "2026-10-03");
});

test("niceStep", () => {
  assert.equal(niceStep(0), 1);
  assert.equal(niceStep(0.01), 0.005);
  assert.equal(niceStep(1000), 500);
  assert.equal(niceStep(30), 10);
});
