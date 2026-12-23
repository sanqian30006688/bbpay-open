import { test } from "node:test";
import assert from "node:assert/strict";
import { codePrefix, formatCode, isLifetime, isValidIdempotencyKey, maskEmail, normalizeCode } from "./codes-rules.ts";

test("formatCode：BBP- 加三组四位，只用安全字母表", () => {
  const code = formatCode(new Uint8Array([0, 1, 2, 3, 31, 30, 29, 28, 32, 33, 255, 64]));
  assert.equal(code, "BBP-2345-ZYXW-23Z2");
  assert.match(formatCode(crypto.getRandomValues(new Uint8Array(12))), /^BBP-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  assert.throws(() => formatCode(new Uint8Array(5)));
});

test("normalizeCode：容忍大小写、空格、少了连字符或 BBP 前缀", () => {
  assert.equal(normalizeCode("bbp-2345-zyxw-2349"), "BBP-2345-ZYXW-2349");
  assert.equal(normalizeCode(" BBP 2345 ZYXW 2349 "), "BBP-2345-ZYXW-2349");
  assert.equal(normalizeCode("2345ZYXW2349"), "BBP-2345-ZYXW-2349");
  assert.equal(normalizeCode("BBP-2345-ZYXW-234"), null);
  assert.equal(normalizeCode("BBP-2345-ZYXW-23O9"), null); // O 不在字母表里
  assert.equal(normalizeCode(""), null);
  assert.equal(codePrefix("BBP-2345-ZYXW-2349"), "BBP-2345");
});

test("isValidIdempotencyKey", () => {
  assert.ok(isValidIdempotencyKey("qzhan:shop42:renew-1001"));
  assert.ok(!isValidIdempotencyKey(""));
  assert.ok(!isValidIdempotencyKey("有中文"));
  assert.ok(!isValidIdempotencyKey("a b"));
  assert.ok(!isValidIdempotencyKey(42));
  assert.ok(!isValidIdempotencyKey("x".repeat(129)));
});

test("maskEmail", () => {
  assert.equal(maskEmail("shopowner@example.com"), "sh***@example.com");
  assert.equal(maskEmail("a@b.co"), "a***@b.co");
  assert.equal(maskEmail("bad"), "***");
});

test("isLifetime：已开通且没有到期日才算长期有效", () => {
  assert.equal(isLifetime(new Date(), null), true);
  assert.equal(isLifetime("2026-10-01T00:00:00Z", null), true);
  assert.equal(isLifetime(new Date(), "2026-12-03"), false);
  // 自助注册还没付款 / 刚建的待开通账号：要能用兑换码开通
  assert.equal(isLifetime(null, null), false);
  assert.equal(isLifetime(null, "2026-12-03"), false);
});
