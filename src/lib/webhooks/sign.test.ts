import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  computeSignature, eventForStatus, MAX_ATTEMPTS, newWebhookSecret, retryDelay, signatureHeader, validateWebhookUrl, verifySignature,
} from "./sign.ts";

const secret = "whsec_test";
const body = JSON.stringify({ id: "evt_1", type: "payment.succeeded" });

test("签名可以被验证；改了请求体、密钥或时间就失败", () => {
  const h = signatureHeader(secret, 1793550000, body);
  assert.match(h, /^t=1793550000,v1=[0-9a-f]{64}$/);
  assert.equal(verifySignature(h, body, secret, 1793550010), true);
  assert.equal(verifySignature(h, body + " ", secret, 1793550010), false);
  assert.equal(verifySignature(h, body, "whsec_other", 1793550010), false);
  assert.equal(verifySignature(h, body, secret, 1793550000 + 301), false); // 超过 5 分钟，防重放
  assert.equal(verifySignature(null, body, secret, 1793550000), false);
  assert.equal(verifySignature("t=abc,v1=00", body, secret, 1793550000), false);
});

test("签名和公开算法一致：HMAC-SHA256(secret, `${t}.${body}`)", () => {
  assert.equal(computeSignature(secret, 1, "x"), createHmac("sha256", secret).update("1.x").digest("hex"));
  assert.match(newWebhookSecret(), /^whsec_[A-Za-z0-9_-]{32}$/);
});

test("重试间隔：1m 5m 30m 2h 6h 12h 24h，之后不再重试", () => {
  assert.equal(retryDelay(1), 60);
  assert.equal(retryDelay(7), 86400);
  assert.equal(retryDelay(8), null);
  assert.equal(retryDelay(0), null);
  assert.equal(MAX_ATTEMPTS, 8);
});

test("订单状态 → 事件", () => {
  assert.equal(eventForStatus("WAIT_BUYER_PAY", "TRADE_SUCCESS"), "payment.succeeded");
  assert.equal(eventForStatus("WAIT_BUYER_PAY", "TRADE_FINISHED"), "payment.succeeded");
  assert.equal(eventForStatus("TRADE_SUCCESS", "TRADE_FINISHED"), null);
  assert.equal(eventForStatus("WAIT_BUYER_PAY", "TRADE_CLOSED"), "order.closed");
  assert.equal(eventForStatus(null, "WAIT_BUYER_PAY"), null);
});

test("Webhook 地址校验", () => {
  assert.equal(validateWebhookUrl("https://shop.example.com/hooks/bbpay", false), null);
  assert.match(validateWebhookUrl("http://shop.example.com/x", false) ?? "", /https/);
  assert.match(validateWebhookUrl("not a url", false) ?? "", /格式/);
  assert.match(validateWebhookUrl("https://user:pw@shop.com/x", false) ?? "", /账号密码/);
  for (const bad of ["https://localhost/x", "https://127.0.0.1/x", "https://10.1.2.3/x", "https://192.168.1.1/x",
    "https://172.20.0.1/x", "https://169.254.169.254/latest", "https://[::1]/x", "https://api.internal/x"]) {
    assert.match(validateWebhookUrl(bad, false) ?? "", /内网/, bad);
  }
  assert.equal(validateWebhookUrl("http://localhost:4000/hook", true), null); // 本地开发
  assert.equal(validateWebhookUrl("https://172.32.0.1/x", false), null); // 公网段
});

test("按单回调表单签名：字段升序、跳过空值和 sign，5 分钟内有效", async () => {
  const { formSign, formSignContent, verifyFormSign } = await import("./sign.ts");
  const p: Record<string, string> = { out_trade_no: "A1", amount: "0.01", trade_no: "", event: "payment.succeeded", timestamp: "1000" };
  assert.equal(formSignContent(p), "amount=0.01&event=payment.succeeded&out_trade_no=A1&timestamp=1000");
  const signed = { ...p, sign: formSign("whsec_x", p) };
  assert.equal(formSignContent(signed), formSignContent(p));
  assert.equal(verifyFormSign(signed, "whsec_x", 1100), true);
  assert.equal(verifyFormSign(signed, "whsec_y", 1100), false);
  assert.equal(verifyFormSign({ ...signed, amount: "100.00" }, "whsec_x", 1100), false);
  assert.equal(verifyFormSign(signed, "whsec_x", 1000 + 301), false);
  assert.equal(verifyFormSign({ ...p }, "whsec_x", 1000), false);
});
