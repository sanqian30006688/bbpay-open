import { test } from "node:test";
import assert from "node:assert/strict";
import { billingSubject, billingTradeNo, channelForUserAgent, isBillingTradeNo, isExpired, isOwnBillingPayment, isSuspended, graceUntil, addDays, reminderDue, planAmount, trialPaidUntil, orderBlock } from "./rules.ts";

test("月费订单号：SUB 前缀、只含字母数字、不超过 64 位", () => {
  const no = billingTradeNo(1793552254878, "a-b_c+D/e=f9xyzQWERTY");
  assert.match(no, /^SUB1793552254878[A-Za-z0-9]{1,12}$/);
  assert.ok(no.length <= 64);
  assert.equal(isBillingTradeNo(no), true);
  assert.equal(isBillingTradeNo("SBX-123"), false);
});

test("月费金额和标题", () => {
  const after = new Date("2026-12-11T00:00:00+08:00");
  assert.equal(planAmount("basic", 1, after), "68.00");
  assert.equal(planAmount("pro", 3, after), "354.00");
  const during = new Date("2026-11-20T12:00:00+08:00");
  assert.equal(planAmount("basic", 1, during), "54.40");
  assert.equal(planAmount("pro", 1, during), "94.40");
  assert.equal(planAmount("pro", 3, during), "283.20");
  assert.equal(billingSubject("pro", 1, "signup"), "BBpay 专业版 1 个月");
  assert.equal(billingSubject("basic", 1, "renew"), "BBpay 基础版 1 个月（续费）");
});

test("手机走 wap，电脑走 page", () => {
  assert.equal(channelForUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148"), "wap");
  assert.equal(channelForUserAgent("Mozilla/5.0 (Linux; Android 14) Mobile Safari"), "wap");
  assert.equal(channelForUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605"), "page");
  assert.equal(channelForUserAgent(null), "page");
});

test("到期判断：当天仍有效，没登记不限制", () => {
  assert.equal(isExpired("2026-11-02", "2026-11-02"), false);
  assert.equal(isExpired("2026-11-01", "2026-11-02"), true);
  assert.equal(isExpired(null, "2026-11-02"), false);
});

test("billing notify must be BBpay's own payment, not a merchant's proxied trade", () => {
  const main = { mainAppId: "2021000000000099" };
  assert.equal(isOwnBillingPayment({ appId: "2021000000000099" }, main), true);
  assert.equal(isOwnBillingPayment({ appId: "2021000000000099", authAppId: "2021000000000099" }, main), true);
  assert.equal(isOwnBillingPayment({ appId: "2021000000000099", authAppId: "2021000000000001" }, main), false, "merchant's own SUB… order");
  const sep = { ...main, billingAppId: "2021000000000088" };
  assert.equal(isOwnBillingPayment({ appId: "2021000000000088" }, sep), true);
  assert.equal(isOwnBillingPayment({ appId: "2021000000000099" }, sep), false);
  assert.equal(isOwnBillingPayment({ appId: "2021000000000099", authAppId: "2021000000000001" }, sep), false);
  const mini = { ...sep, miniAppId: "2021009999999999" };
  assert.equal(isOwnBillingPayment({ appId: "2021009999999999" }, mini), true, "monthly-fee mini program");
  assert.equal(isOwnBillingPayment({ appId: "2021000000000088" }, mini), true);
  assert.equal(isOwnBillingPayment({ appId: "2021009999999999" }, sep), false, "mini program not configured");
});

test("grace period: 3 days after paid_until the API still works", () => {
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(addDays("2026-03-02", -3), "2026-02-27");
  assert.equal(graceUntil("2026-11-10"), "2026-11-13");
  assert.equal(isSuspended("2026-11-10", "2026-11-10"), false);
  assert.equal(isSuspended("2026-11-10", "2026-11-13"), false);
  assert.equal(isSuspended("2026-11-10", "2026-11-14"), true);
  assert.equal(isSuspended(null, "2026-11-14"), false);
});

test("renewal reminders: 3 days before, then on the due day through the grace period", () => {
  assert.equal(reminderDue("2026-11-10", "2026-11-06"), null);
  assert.equal(reminderDue("2026-11-10", "2026-11-07"), "before");
  assert.equal(reminderDue("2026-11-10", "2026-11-09"), "before");
  assert.equal(reminderDue("2026-11-10", "2026-11-10"), "due");
  assert.equal(reminderDue("2026-11-10", "2026-11-13"), "due");
  assert.equal(reminderDue("2026-11-10", "2026-11-14"), null);
  assert.equal(reminderDue(null, "2026-11-14"), null);
});

test("免费体验：已付至设在宽限期之前，按到期判断的地方默认拦住，也不会发续费提醒", () => {
  const today = "2026-11-20";
  const pu = trialPaidUntil(today);
  assert.equal(pu, "2026-11-16");
  assert.equal(isSuspended(pu, today), true);
  assert.equal(reminderDue(pu, today), null);
});

test("免费体验只能沙箱下单；付过费的过了宽限期全部暂停", () => {
  const today = "2026-11-20";
  const trial = { paidUntil: trialPaidUntil(today), trial: true };
  assert.equal(orderBlock(trial, "test", today), null);
  assert.equal(orderBlock(trial, "live", today), "trial");
  assert.equal(orderBlock({ paidUntil: "2026-12-01", trial: false }, "live", today), null);
  assert.equal(orderBlock({ paidUntil: "2026-11-10", trial: false }, "test", today), "suspended");
  assert.equal(orderBlock({ paidUntil: null, trial: false }, "live", today), null);
});
