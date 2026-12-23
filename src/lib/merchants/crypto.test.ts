import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, newApiKey, sha256, validateSignup, validatePassword, PENDING_PASSWORD } from "./crypto.ts";

test("密码哈希可验证，错误密码不通过，每次盐不同", () => {
  const h = hashPassword("correct horse");
  assert.equal(verifyPassword("correct horse", h), true);
  assert.equal(verifyPassword("wrong horse", h), false);
  assert.notEqual(hashPassword("correct horse"), h);
  assert.equal(verifyPassword("x", "garbage"), false);
});

test("API Key 格式和前缀", () => {
  const t = newApiKey(false);
  assert.match(t.key, /^bbp_test_[A-Za-z0-9_-]{32}$/);
  assert.equal(t.prefix, t.key.slice(0, 13));
  assert.match(newApiKey(true).key, /^bbp_live_/);
  assert.equal(sha256("a").length, 64);
});

test("注册校验", () => {
  assert.equal(validateSignup({ email: "a@b.co", password: "12345678", name: "店" }), null);
  assert.equal(validateSignup({ email: "nope", password: "12345678", name: "店" }), "邮箱格式不对");
  assert.equal(validateSignup({ email: "a@b.co", password: "123", name: "店" }), "密码至少 8 位");
  assert.equal(validateSignup({ email: "a@b.co", password: "12345678", name: " " }), "请填写店铺或网站名称");
});

test("validatePassword / 邀请占位密码永远登录不了", () => {
  assert.equal(validatePassword("12345678"), null);
  assert.match(validatePassword("1234567") ?? "", /8/);
  assert.equal(verifyPassword("pending-invite", PENDING_PASSWORD), false);
  assert.equal(verifyPassword("", PENDING_PASSWORD), false);
});
