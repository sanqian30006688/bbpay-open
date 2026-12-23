import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatAmount,
  isValidOutTradeNo,
  isValidAppId,
  fallbackTradeNo,
  royaltyAmount,
  exceedsPersonalPerOrder,
  compact,
  shouldAdvanceStatus,
  isTradeStatus,
  isPaid,
  sameAmount,
  parsePayChannel,
  isIpLiteral,
  qrPayErrorHint,
  alipayErrorSummary,
} from "./rules.ts";

test("formatAmount 规范金额", () => {
  assert.equal(formatAmount("29.9"), "29.90");
  assert.equal(formatAmount(19), "19.00");
  assert.equal(formatAmount("0.01"), "0.01");
  assert.throws(() => formatAmount("0"));
  assert.throws(() => formatAmount("1.234"));
  assert.throws(() => formatAmount("-5"));
  assert.throws(() => formatAmount("abc"));
});

test("isValidOutTradeNo", () => {
  assert.ok(isValidOutTradeNo("LF-20261101-0042"));
  assert.ok(!isValidOutTradeNo(""));
  assert.ok(!isValidOutTradeNo("有中文"));
  assert.ok(!isValidOutTradeNo("x".repeat(65)));
});

test("royaltyAmount 不超过 30%，向下取整到分", () => {
  assert.equal(royaltyAmount("29.90", 0.3), "8.97");
  assert.equal(royaltyAmount("10.00", 0.05), "0.50");
  assert.equal(royaltyAmount("0.99", 0.1), "0.09");
  assert.throws(() => royaltyAmount("100.00", 0.31));
  assert.throws(() => royaltyAmount("100.00", 0));
  assert.throws(() => royaltyAmount("0.01", 0.1));
});

test("个人账户单笔 50 元限额", () => {
  assert.ok(!exceedsPersonalPerOrder("50.00"));
  assert.ok(exceedsPersonalPerOrder("50.01"));
});

test("compact 去掉 undefined，保留其他假值", () => {
  assert.deepEqual(compact({ a: 1, b: undefined, c: "", d: 0 }), { a: 1, c: "", d: 0 });
});

test("交易状态只前进不回退", () => {
  assert.equal(shouldAdvanceStatus("WAIT_BUYER_PAY", "TRADE_SUCCESS"), true);
  assert.equal(shouldAdvanceStatus("TRADE_SUCCESS", "TRADE_FINISHED"), true);
  assert.equal(shouldAdvanceStatus("TRADE_SUCCESS", "TRADE_CLOSED"), true); // 全额退款
  assert.equal(shouldAdvanceStatus("TRADE_SUCCESS", "WAIT_BUYER_PAY"), false); // 迟到的旧通知
  assert.equal(shouldAdvanceStatus("TRADE_SUCCESS", "TRADE_SUCCESS"), false); // 重复通知
  assert.equal(shouldAdvanceStatus("TRADE_CLOSED", "TRADE_SUCCESS"), false);
  assert.equal(isTradeStatus("TRADE_SUCCESS"), true);
  assert.equal(isTradeStatus("WHATEVER"), false);
  assert.equal(isPaid("TRADE_FINISHED"), true);
  assert.equal(isPaid("TRADE_CLOSED"), false);
});

test("sameAmount 忽略小数位写法", () => {
  assert.equal(sameAmount("1", "1.00"), true);
  assert.equal(sameAmount("0.01", "0.01"), true);
  assert.equal(sameAmount("0.01", "0.02"), false);
});

test("apiKeyMode：按前缀区分测试和正式 Key", async () => {
  const { apiKeyMode } = await import("./rules.ts");
  assert.equal(apiKeyMode("bbp_test_abcDEF123_-"), "test");
  assert.equal(apiKeyMode("bbp_live_abcDEF123"), "live");
  assert.equal(apiKeyMode("bbp_prod_abc"), null);
  assert.equal(apiKeyMode("bbp_live_"), null);
  assert.equal(apiKeyMode("xbbp_live_abc"), null);
  assert.equal(apiKeyMode("bbp_live_abc def"), null);
});

test("notifyMatchesOrderMode：正式订单不认沙箱通知，测试订单不认正式通知", async () => {
  const { notifyMatchesOrderMode } = await import("./rules.ts");
  assert.equal(notifyMatchesOrderMode("live", "production"), true);
  assert.equal(notifyMatchesOrderMode("test", "sandbox"), true);
  assert.equal(notifyMatchesOrderMode("live", "sandbox"), false);
  assert.equal(notifyMatchesOrderMode("test", "production"), false);
});

test("fallbackTradeNo", () => {
  const no = fallbackTradeNo(1793552254878, "a-b_c+D/e=f9xyzQWERTY");
  assert.equal(no, "BB1793552254878abcDef9xyzQW");
  assert.ok(isValidOutTradeNo(no));
  assert.ok(!no.startsWith("SUB"));
});

test("APPID 必须是 16 位数字（拦住粘错的值）", () => {
  assert.equal(isValidAppId("2021000000000099"), true);
  assert.equal(isValidAppId("9021000000000001"), true);
  assert.equal(isValidAppId("MIIBIjANBgkq2021000000000099IDAQAB"), false);
  assert.equal(isValidAppId("2021000000000099\n"), false);
  assert.equal(isValidAppId(""), false);
});

test("parsePayChannel：默认 page，认识 page / wap / qr", () => {
  assert.equal(parsePayChannel(undefined), "page");
  assert.equal(parsePayChannel(""), "page");
  assert.equal(parsePayChannel("page"), "page");
  assert.equal(parsePayChannel("wap"), "wap");
  assert.equal(parsePayChannel("qr"), "qr");
  assert.equal(parsePayChannel("QR"), null);
  assert.equal(parsePayChannel("jsapi"), null);
  assert.equal(parsePayChannel(1), null);
});

test("isIpLiteral", () => {
  assert.ok(isIpLiteral("203.0.113.7"));
  assert.ok(isIpLiteral("2001:db8::1"));
  assert.ok(!isIpLiteral("256.1.1.1"));
  assert.ok(!isIpLiteral("example.com"));
  assert.ok(!isIpLiteral("1.2.3"));
  assert.ok(!isIpLiteral(""));
});

test("qrPayErrorHint：未签约、限额、暂停收款有说明，其余返回 null", () => {
  assert.match(qrPayErrorHint("ACQ.ACCESS_FORBIDDEN")!, /订单码支付/);
  assert.match(qrPayErrorHint("ACQ.BEYOND_PER_RECEIPT_SINGLE_RESTRICTION")!, /单笔/);
  assert.match(qrPayErrorHint("ACQ.MERCHANT_PERM_RECEIPT_DAY_LIMIT")!, /当日/);
  assert.match(qrPayErrorHint("ACQ.RISK_MERCHANT_IP_NOT_EXIST")!, /buyer_ip/);
  assert.equal(qrPayErrorHint("ACQ.SYSTEM_ERROR"), null);
  assert.equal(qrPayErrorHint(undefined), null);
});

test("alipayErrorSummary：错误码 + 支付宝原话 + 说明，缺字段也不出错", () => {
  const s = alipayErrorSummary("ACQ.ACCESS_FORBIDDEN", "无权限使用接口", "40004");
  assert.match(s, /^ACQ\.ACCESS_FORBIDDEN 无权限使用接口。/);
  assert.match(s, /订单码支付/);
  assert.equal(alipayErrorSummary(undefined, undefined, "40004"), "40004");
  assert.equal(alipayErrorSummary(undefined, undefined), "支付宝下单失败");
  assert.equal(alipayErrorSummary("ACQ.SYSTEM_ERROR", "系统错误"), "ACQ.SYSTEM_ERROR 系统错误");
  assert.ok(alipayErrorSummary("X", "y".repeat(800)).length <= 500);
});
