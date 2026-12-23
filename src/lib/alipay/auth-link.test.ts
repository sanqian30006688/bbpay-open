import { test } from "node:test";
import assert from "node:assert/strict";
import { authUrl, encodeState, normalizeState, maskAlipayUserId } from "./auth-link.ts";

test("authUrl: sandbox / production hosts and encoded params", () => {
  const state = "ab+/cdEFghIJklMNopQRstUV";
  const sb = new URL(authUrl({ env: "sandbox", isvAppId: "2021000000000001", redirectUri: "https://bbpay.example/api/alipay/auth/callback", state }));
  assert.equal(sb.origin, "https://openauth-sandbox.dl.alipaydev.com");
  assert.equal(sb.pathname, "/oauth2/appToAppAuth.htm");
  assert.equal(sb.searchParams.get("app_id"), "2021000000000001");
  assert.equal(sb.searchParams.get("redirect_uri"), "https://bbpay.example/api/alipay/auth/callback");
  assert.equal(sb.searchParams.get("state"), state); // + 和 / 编码后能原样取回
  const prod = new URL(authUrl({ env: "production", isvAppId: "x", redirectUri: "https://bbpay.example/cb", state }));
  assert.equal(prod.origin, "https://openauth.alipay.com");
});

test("encodeState: 24 base64 chars, round-trips through normalizeState", () => {
  const s = encodeState(new Uint8Array(18).fill(251));
  assert.equal(s.length, 24);
  assert.equal(normalizeState(s), s);
  assert.equal(normalizeState(s.replace(/\+/g, " ")), s); // + 被解码成空格
  assert.throws(() => encodeState(new Uint8Array(8)));
});

test("normalizeState rejects junk", () => {
  assert.equal(normalizeState(null), null);
  assert.equal(normalizeState(""), null);
  assert.equal(normalizeState("short"), null);
  assert.equal(normalizeState("<script>alert(1)</script>xx"), null);
});

test("maskAlipayUserId", () => {
  assert.equal(maskAlipayUserId("2088123456781234"), "2088****1234");
  assert.equal(maskAlipayUserId(null), "—");
});
