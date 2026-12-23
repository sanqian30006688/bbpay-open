import { test } from "node:test";
import assert from "node:assert/strict";
import { isMiniOrderNo, miniBillingFor, isMiniPayable, miniLaunchUrl, miniSchemeUrl, minutesLeft, returnPath } from "./mini-rules.ts";

test("小程序付款链接：scheme 带付款页和订单号，外层是支付宝跳转页", () => {
  const scheme = miniSchemeUrl("2021000000000001", "SUB1793552254878abc");
  assert.equal(
    scheme,
    "alipays://platformapi/startapp?appId=2021000000000001&page=pages%2Fpay%2Findex%3Fno%3DSUB1793552254878abc&query=no%3DSUB1793552254878abc",
  );
  const url = new URL(miniLaunchUrl("2021000000000001", "SUB1793552254878abc"));
  assert.equal(url.origin, "https://ds.alipay.com");
  assert.equal(url.searchParams.get("scheme"), scheme);
});

test("只接受月费单号", () => {
  assert.equal(isMiniOrderNo("SUB1793552254878abc"), true);
  assert.equal(isMiniOrderNo("SUB1&page=x"), false);
  assert.equal(isMiniOrderNo("BB123"), false);
  assert.equal(isMiniOrderNo(undefined), false);
  assert.equal(isMiniOrderNo("SUB" + "a".repeat(70)), false);
});

test("订单 30 分钟内可以付，最后不到 1 分钟不再下单", () => {
  const created = "2026-11-03T10:00:00.000Z";
  const t = (min: number) => Date.parse(created) + min * 60000;
  assert.equal(minutesLeft(created, t(0)), 30);
  assert.equal(minutesLeft(created, t(10.5)), 19);
  assert.equal(minutesLeft(created, t(31)), 0);
  assert.equal(isMiniPayable({ status: "WAIT_BUYER_PAY", createdAt: created }, t(28)), true);
  assert.equal(isMiniPayable({ status: "WAIT_BUYER_PAY", createdAt: created }, t(29.5)), false);
  assert.equal(isMiniPayable({ status: "TRADE_SUCCESS", createdAt: created }, t(1)), false);
});

test("付完回到的页面", () => {
  assert.equal(returnPath("signup"), "/signup/done");
  assert.equal(returnPath("renew"), "/dashboard/account");
});

test("上线前只有管理员和测试邮箱走小程序，BILLING_MINI_DEFAULT=1 后所有人", () => {
  const env = { ADMIN_EMAILS: "boss@example.com", BILLING_MINI_TESTERS: "a@x.com, B@x.com" };
  assert.equal(miniBillingFor("boss@example.com", env), true);
  assert.equal(miniBillingFor("b@x.com", env), true);
  assert.equal(miniBillingFor("shop@y.com", env), false);
  assert.equal(miniBillingFor("shop@y.com", {}), false);
  assert.equal(miniBillingFor("shop@y.com", { ...env, BILLING_MINI_DEFAULT: "1" }), true);
});
