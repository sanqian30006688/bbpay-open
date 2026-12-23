import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, summary, type Answers } from "./rules.ts";

const level = (a: Answers, key: string) => evaluate(a).find((v) => v.key === key)!.level;

test("有营业执照 + ICP：网站支付推荐", () => {
  const a: Answers = { subject: "company", icp: true, store: false };
  assert.equal(level(a, "wap"), "best");
  assert.equal(level(a, "page"), "best");
  assert.equal(level(a, "qr"), "no");
  assert.match(summary(a).title, /手机网站支付/);
});

test("个人 + ICP：网站支付能用但限 50/1000", () => {
  const a: Answers = { subject: "person", icp: true, store: false };
  assert.equal(level(a, "wap"), "ok");
  assert.match(evaluate(a)[0].text, /50 元/);
});

test("没有 ICP：网站支付只有 30 天试用", () => {
  for (const subject of ["company", "individual", "person"] as const) {
    const a: Answers = { subject, icp: false, store: false };
    assert.equal(level(a, "wap"), "trial");
    assert.match(evaluate(a)[0].text, /30 天/);
  }
});

test("有门店：订单码支付不看 ICP", () => {
  assert.equal(level({ subject: "individual", icp: false, store: true }, "qr"), "best");
  assert.equal(level({ subject: "person", icp: false, store: true }, "qr"), "ok");
  assert.match(summary({ subject: "person", icp: false, store: true }).title, /订单码/);
});

test("个人、没备案、没门店：没有长期方案", () => {
  const a: Answers = { subject: "person", icp: false, store: false };
  assert.match(summary(a).title, /没有能长期用/);
  assert.equal(level(a, "nowpay"), "ok");
});
