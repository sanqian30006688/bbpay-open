import assert from "node:assert/strict";
import { test } from "node:test";
import { newCheckoutCookie, readCheckoutCookie } from "./checkout-rules.ts";

const NO = "SUB1793552254878abcDEF123456";

test("付款浏览器的 cookie 读回来，单号和哈希都对得上", () => {
  const { value, hash } = newCheckoutCookie(NO);
  assert.deepEqual(readCheckoutCookie(value), { outTradeNo: NO, hash });
  assert.ok(!value.includes(hash));
});

test("只知道单号不算凭证", () => {
  for (const v of [NO, `${NO}.`, `.${NO}`, "", undefined, `${NO}.a.b`]) assert.equal(readCheckoutCookie(v), null);
});

test("同一个单号每次的凭证都不同，猜的随机串对不上哈希", () => {
  const a = newCheckoutCookie(NO);
  const b = newCheckoutCookie(NO);
  assert.notEqual(a.hash, b.hash);
  assert.notEqual(readCheckoutCookie(`${NO}.guess`)?.hash, a.hash);
});
