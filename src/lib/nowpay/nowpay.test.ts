import { test } from "node:test";
import assert from "node:assert/strict";
import { makeNowpay, NowpayError, type Exec } from "./api.ts";
import { externalBuyerId, isValidBuyerId, isValidProductKey, isValidRequestId, nextStep, outRequestNo, pricingHint } from "./rules.ts";

/** 假的 sdk.exec：记录调用，按方法名返回预设响应（已经是 SDK 转好的 camelCase）。 */
function fakeExec(responses: Record<string, Record<string, unknown> | Error>) {
  const calls: { method: string; biz: Record<string, unknown> }[] = [];
  const exec: Exec = async (method, { bizContent }) => {
    calls.push({ method, biz: bizContent });
    const r = responses[method];
    if (r instanceof Error) throw r;
    return r ?? { code: "40004", subCode: "UNMOCKED" };
  };
  return { exec, calls };
}

test("rules: product key, buyer id, request id", () => {
  assert.ok(isValidProductKey("writer-pro_1"));
  assert.ok(!isValidProductKey("中文"));
  assert.ok(!isValidProductKey(""));
  assert.ok(!isValidProductKey("a".repeat(49)));
  assert.ok(isValidBuyerId("user@example.com"));
  assert.ok(!isValidBuyerId("has space"));
  assert.ok(!isValidBuyerId("x".repeat(101)));
  assert.equal(externalBuyerId("m_abc", "u1"), "m_abc.u1");
  assert.ok(isValidRequestId("req-2026:1.a"));
  assert.ok(!isValidRequestId("a b"));
  assert.equal(outRequestNo("m_abc", "c", "r1"), "c_m_abc_r1");
  assert.equal(outRequestNo("m_abc", "c", "r1"), outRequestNo("m_abc", "c", "r1"), "same request id must map to same out_request_no");
  assert.ok(outRequestNo("m", "c", "x".repeat(200)).length <= 128);
});

test("rules: pricing hint and next step", () => {
  assert.deepEqual(pricingHint("QUANTITY"), [{ billing_mode: "QUANTITY", quota_unit: "COUNT" }]);
  assert.deepEqual(pricingHint("QUANTITY", "POINT"), [{ billing_mode: "QUANTITY", quota_unit: "POINT" }]);
  assert.deepEqual(pricingHint("ONE_TIME"), [{ billing_mode: "ONE_TIME" }]);
  assert.equal(nextStep("NOT_CONFIGURED"), "initialize");
  assert.equal(nextStep("CONFIGURING"), "initialize");
  assert.equal(nextStep("ENABLED"), "manage");
});

test("chargeQuery maps options (doc example)", async () => {
  const { exec, calls } = fakeExec({
    "alipay.aipay.nowpay.charge.query": {
      code: "10000", msg: "Success", capabilityStatus: "ENABLED", billingMode: "QUANTITY", quotaUnit: "COUNT",
      chargingOptions: [{ skuId: "S0806000200863003", planId: "PI0806000200864210", displayName: "20次包", billingMode: "QUANTITY",
        price: "1.00", currency: "CNY", priceVersion: 1, entitlementRule: "QUOTA", quotaUnit: "COUNT", quotaAmount: 20 }],
      managementUrl: "alipays://platformapi/startapp?appId=2021000000000077",
    },
  });
  const np = makeNowpay(exec);
  const info = await np.chargeQuery("np_1", "m_1");
  assert.deepEqual(calls[0], { method: "alipay.aipay.nowpay.charge.query", biz: { out_product_id: "np_1", external_owner_id: "m_1" } });
  assert.equal(info.status, "ENABLED");
  assert.equal(info.options.length, 1);
  assert.equal(info.options[0].skuId, "S0806000200863003");
  assert.equal(info.options[0].quotaAmount, 20);
  assert.ok(info.managementUrl?.startsWith("alipays://"));
});

test("chargeInitialize sends pricing hint, returns null when already configured", async () => {
  const ok = fakeExec({
    "alipay.aipay.nowpay.charge.initialize": { code: "10000", configurationUrl: "alipays://x", configurationQrCode: "https://mobilecodec.alipay.com/show.htm?code=Q" },
  });
  const r = await makeNowpay(ok.exec).chargeInitialize({
    productId: "np_1", ownerId: "m_1", name: "一个很长很长很长很长很长很长很长很长很长很长很长很长的商品名称", pricing: pricingHint("QUANTITY"),
  });
  assert.equal(r?.configurationUrl, "alipays://x");
  const biz = ok.calls[0].biz;
  assert.deepEqual(biz.pricing_mode_list, [{ billing_mode: "QUANTITY", quota_unit: "COUNT" }]);
  assert.ok(String(biz.product_name).length <= 32);
  assert.ok(!("callback_url" in biz), "optional fields omitted when not given (SDK rejects undefined)");

  const done = fakeExec({ "alipay.aipay.nowpay.charge.initialize": { code: "40004", subCode: "NOW_PAY_ALREADY_CONFIGURED" } });
  assert.equal(await makeNowpay(done.exec).chargeInitialize({ productId: "np_1", ownerId: "m_1", name: "x", pricing: pricingHint("ONE_TIME") }), null);
});

test("business errors become NowpayError with sub code", async () => {
  const { exec } = fakeExec({ "alipay.aipay.nowpay.purchase.create": { code: "40004", subCode: "NOW_PAY_PRODUCT_NOT_PURCHASABLE", subMsg: "不可购买" } });
  await assert.rejects(
    makeNowpay(exec).purchaseCreate({ requestNo: "p_m_1_r", productId: "np_1", ownerId: "m_1", buyerId: "m_1.u" }),
    (e: unknown) => e instanceof NowpayError && e.subCode === "NOW_PAY_PRODUCT_NOT_PURCHASABLE" && !e.unknown,
  );
  const busy = fakeExec({ "alipay.aipay.nowpay.quota.verify": { code: "20000", subCode: "isp.unknow-error" } });
  await assert.rejects(
    makeNowpay(busy.exec).quotaVerify({ requestNo: "c", productId: "np_1", ownerId: "m_1", buyerId: "b", amount: 1, reason: "r" }),
    (e: unknown) => e instanceof NowpayError && e.unknown,
  );
});

test("purchaseConsult ALLOW with duration", async () => {
  const { exec, calls } = fakeExec({
    "alipay.aipay.nowpay.purchase.consult": {
      code: "10000", decision: "ALLOW", validFrom: "2026-09-07 10:00:00", validUntil: "2026-10-07 10:00:00",
      capabilityStatus: "ENABLED", chargingOptions: [],
    },
  });
  const r = await makeNowpay(exec).purchaseConsult("np_1", "m_1", "m_1.u", "https://shop.example/return");
  assert.equal(r.decision, "ALLOW");
  assert.equal(r.validUntil, "2026-10-07 10:00:00");
  assert.equal(calls[0].biz.callback_url, "https://shop.example/return");
});

test("quotaVerify: success, insufficient, refresh not found", async () => {
  const ok = fakeExec({
    "alipay.aipay.nowpay.quota.verify": { code: "10000", consumeStatus: "SUCCEEDED", consumed: 1, remaining: 19, consumeOrderId: "CO1", quotaUnit: "COUNT" },
  });
  const c = await makeNowpay(ok.exec).quotaVerify({ requestNo: "c_m_1_r1", productId: "np_1", ownerId: "m_1", buyerId: "m_1.u", amount: 1, reason: "生成一篇文章" });
  assert.deepEqual(c, { status: "SUCCEEDED", consumed: 1, remaining: 19, consumeOrderId: "CO1", reasonCode: undefined, quotaUnit: "COUNT" });
  assert.equal(ok.calls[0].biz.consume_reason, "生成一篇文章");

  const failed = fakeExec({ "alipay.aipay.nowpay.quota.verify": { code: "10000", consumeStatus: "FAILED", consumed: 0, reasonCode: "QUOTA_NOT_ENOUGH" } });
  const f = await makeNowpay(failed.exec).quotaVerify({ requestNo: "c", productId: "np_1", ownerId: "m_1", buyerId: "b", amount: 5, reason: "r" });
  assert.equal(f.status, "FAILED");
  assert.equal(f.remaining, undefined, "failed consumption has no reliable remaining");

  const short = fakeExec({ "alipay.aipay.nowpay.quota.verify": { code: "40004", subCode: "NOW_PAY_QUOTA_INSUFFICIENT" } });
  const s = await makeNowpay(short.exec).quotaVerify({ requestNo: "c", productId: "np_1", ownerId: "m_1", buyerId: "b", amount: 5, reason: "r" });
  assert.equal(s.status, "FAILED");
  assert.equal(s.reasonCode, "QUOTA_INSUFFICIENT");
  assert.equal(s.recorded, false, "rejected before Alipay recorded it, so the request id can be reused");

  const nf = fakeExec({ "alipay.aipay.nowpay.quota.refresh": { code: "40004", subCode: "CONSUME_REQUEST_NOT_FOUND" } });
  assert.equal(await makeNowpay(nf.exec).quotaRefresh({ requestNo: "c", productId: "np_1", ownerId: "m_1", buyerId: "b" }), null);
});

test("chargeModify treats changed=false as success", async () => {
  const { exec } = fakeExec({ "alipay.aipay.nowpay.charge.modify": { code: "10000", capabilityStatus: "DISABLED", changed: false } });
  assert.deepEqual(await makeNowpay(exec).chargeModify("np_1", "m_1", "DISABLE"), { status: "DISABLED", changed: false });
});
