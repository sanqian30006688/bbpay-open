import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { checkoutSessionForm, fromMinorUnits, paidSession, toMinorUnits, verifyStripeSignature } from "./stripe-rules.ts";

test("人民币金额和分互转", () => {
  assert.equal(toMinorUnits("54.40"), 5440);
  assert.equal(toMinorUnits("0.29"), 29);
  assert.equal(toMinorUnits("283.20"), 28320);
  assert.equal(fromMinorUnits(5440), "54.40");
});

test("Checkout Session 参数：只开支付宝、人民币、带上月费单号", () => {
  const f = checkoutSessionForm({ outTradeNo: "SUB1x", amount: "54.40", subject: "BBpay 基础版 1 个月", successUrl: "https://bbpay.example/signup/done", cancelUrl: "https://bbpay.example/signup", email: "a@b.c" });
  assert.equal(f.get("mode"), "payment");
  assert.deepEqual(f.getAll("payment_method_types[]"), []);
  assert.equal(f.get("payment_method_options[wechat_pay][client]"), "web");
  assert.equal(f.get("line_items[0][price_data][currency]"), "cny");
  assert.equal(f.get("line_items[0][price_data][unit_amount]"), "5440");
  assert.equal(f.get("client_reference_id"), "SUB1x");
  assert.equal(f.get("metadata[out_trade_no]"), "SUB1x");
  assert.equal(f.get("customer_email"), "a@b.c");
  assert.equal(f.get("expires_at"), null);
});

test("Stripe-Signature 校验", () => {
  const secret = "whsec_test";
  const body = '{"id":"evt_1"}';
  const t = 1_800_000_000;
  const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  assert.equal(verifyStripeSignature(body, `t=${t},v1=${sig}`, secret, t + 10), true);
  assert.equal(verifyStripeSignature(body, `t=${t},v1=deadbeef,v1=${sig}`, secret, t), true, "多个 v1 任一匹配即可");
  assert.equal(verifyStripeSignature(body + " ", `t=${t},v1=${sig}`, secret, t), false, "正文被改");
  assert.equal(verifyStripeSignature(body, `t=${t},v1=${sig}`, "whsec_other", t), false, "密钥不对");
  assert.equal(verifyStripeSignature(body, `t=${t},v1=${sig}`, secret, t + 301), false, "超过 5 分钟");
  assert.equal(verifyStripeSignature(body, null, secret, t), false);
  assert.equal(verifyStripeSignature(body, `v1=${sig}`, secret, t), false);
});

test("已付款的 Session 才认，币种必须是人民币", () => {
  const base = { object: "checkout.session", payment_status: "paid", currency: "cny", amount_total: 5440, metadata: { out_trade_no: "SUB1x" }, payment_intent: "pi_1" };
  assert.deepEqual(paidSession(base), { outTradeNo: "SUB1x", amount: "54.40", paymentIntent: "pi_1" });
  assert.deepEqual(paidSession({ ...base, metadata: {}, client_reference_id: "SUB2y", payment_intent: { id: "pi_2" } }), { outTradeNo: "SUB2y", amount: "54.40", paymentIntent: "pi_2" });
  assert.equal(paidSession({ ...base, payment_status: "unpaid" }), null);
  assert.equal(paidSession({ ...base, currency: "gbp" }), null);
  assert.equal(paidSession({ ...base, object: "payment_intent" }), null);
  assert.equal(paidSession(null), null);
});
