import { test } from "node:test";
import assert from "node:assert/strict";
import { PAY_PRODUCTS, SIGN_STATE_LABEL } from "./sign-status-rules.ts";
import {
  AGENT_SIGN_PREPARE, AGENT_SIGN_RAIL, AGENT_SIGN_STEPS, ALIPAY_LINKS, BIND_FAQ, BIND_PREPARE, BIND_STEPS,
  FAILURES, PHOTO_DONT, PHOTO_TIPS, PRODUCT_GUIDES, STATE_ADVICE, TRUST_POINTS, WHICH_PRODUCT,
} from "./setup-guide.ts";

test("操作指引：每个收银台都有指引，产品码和名字跟签约状态用的是同一套", () => {
  for (const channel of ["wap", "page", "qr"] as const) {
    const g = PRODUCT_GUIDES[channel];
    assert.equal(g.channel, channel);
    const product = PAY_PRODUCTS.find((p) => p.code === g.code);
    assert.ok(product, `${g.code} 不在 PAY_PRODUCTS 里`);
    assert.equal(product.channel, channel);
    assert.equal(product.name, g.name);
    assert.equal(g.url, ALIPAY_LINKS[channel]);
    // 订单码支付的开通页地址里带的就是它的产品码
    if (channel === "qr") assert.ok(g.url.endsWith(g.code));
    for (const list of [g.prepare, g.steps, g.limits, g.rejects]) assert.ok(list.length > 0);
  }
});

test("操作指引：外部链接都是 https", () => {
  for (const url of Object.values(ALIPAY_LINKS)) assert.match(url, /^https:\/\/[a-z0-9.-]+(\/|$)/);
});

test("操作指引：每种开通状态都有一句该怎么办", () => {
  for (const state of Object.keys(SIGN_STATE_LABEL)) {
    const advice = STATE_ADVICE[state as keyof typeof STATE_ADVICE];
    assert.ok(advice?.title && advice.body, `缺 ${state} 的说明`);
  }
});

test("操作指引：步骤、清单、常见报错都不留空，标题不重复", () => {
  assert.equal(AGENT_SIGN_RAIL.length, AGENT_SIGN_STEPS.length);
  for (const steps of [BIND_STEPS, AGENT_SIGN_STEPS]) {
    assert.ok(steps.length >= 3);
    for (const s of steps) assert.ok(s.t.trim());
  }
  for (const list of [BIND_PREPARE, AGENT_SIGN_PREPARE, PHOTO_TIPS]) {
    assert.ok(list.length > 0);
    for (const t of list) assert.ok(t.trim());
  }
  for (const f of FAILURES) assert.ok(f.see.trim() && f.means.trim() && f.fix.trim());
  assert.equal(new Set(FAILURES.map((f) => f.see)).size, FAILURES.length);
  assert.equal(new Set(BIND_FAQ.map((f) => f.q)).size, BIND_FAQ.length);
  assert.equal(WHICH_PRODUCT.length, 3);
  assert.equal(TRUST_POINTS.length, 4);
});

test("操作指引：不承诺「一定能通过」，也不教人用假照片", () => {
  const all = JSON.stringify([
    PRODUCT_GUIDES, BIND_STEPS, BIND_FAQ, AGENT_SIGN_STEPS, AGENT_SIGN_PREPARE, PHOTO_TIPS, STATE_ADVICE, WHICH_PRODUCT, FAILURES, TRUST_POINTS,
  ]);
  assert.doesNotMatch(all, /包过|保证通过|一定能?通过|百分百/);
  // 钱不经过 BBpay：指引里不能出现代收、提现这类说法
  assert.doesNotMatch(all, /代收|提现到|由 BBpay 结算|打款给你/);
  assert.match(PHOTO_DONT, /不要用网上找的图/);
});
