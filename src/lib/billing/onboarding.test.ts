import { test } from "node:test";
import assert from "node:assert/strict";
import { journey, type JourneyInput } from "./onboarding.ts";

const base: JourneyInput = { trial: true, bound: false, signItems: null, connected: false, livePaid: 0 };
const none = [{ name: "手机网站支付", state: "none" }, { name: "订单码支付", state: "pending" }];

test("开通进度：没绑定 → 绑定；绑了没签 → 开通产品；签了任一产品 → 付费", () => {
  assert.equal(journey(base).current, "bind");
  const v = journey({ ...base, bound: true, signItems: none });
  assert.equal(v.current, "sign");
  assert.deepEqual(v.pending, ["订单码支付"]);
  assert.equal(journey({ ...base, bound: true }).current, "sign");
  const ok = journey({ ...base, bound: true, signItems: [...none, { name: "电脑网站支付", state: "signed" }] });
  assert.equal(ok.current, "pay");
  assert.deepEqual(ok.signed, ["电脑网站支付"]);
});

test("开通进度：免费体验 5 步，付过费的没有「付月费」这一步", () => {
  assert.deepEqual(journey(base).steps.map((s) => s.key), ["bind", "sign", "pay", "connect", "first"]);
  assert.deepEqual(journey({ ...base, trial: false }).steps.map((s) => s.key), ["bind", "sign", "connect", "first"]);
});

test("开通进度：付完费 → 接到网站 → 收到第一笔钱 → 全部完成", () => {
  const signed = [{ name: "订单码支付", state: "signed" }];
  const paid: JourneyInput = { trial: false, bound: true, signItems: signed, connected: false, livePaid: 0 };
  assert.equal(journey(paid).current, "connect");
  assert.equal(journey({ ...paid, connected: true }).current, "first");
  const all = journey({ ...paid, connected: true, livePaid: 3 });
  assert.equal(all.current, null);
  assert.ok(all.steps.every((s) => s.state === "done"));
});

test("开通进度：严格按顺序，前面没做完时后面的都算还没轮到", () => {
  // 已经建了正式 Key，但支付宝产品还没开通
  const v = journey({ trial: false, bound: true, signItems: none, connected: true, livePaid: 0 });
  assert.equal(v.current, "sign");
  assert.deepEqual(v.steps.map((s) => s.state), ["done", "now", "todo", "todo"]);
});

test("开通进度：审核没通过、等确认、已到期分别列出来", () => {
  const v = journey({
    ...base, bound: true,
    signItems: [
      { name: "订单码支付", state: "rejected" }, { name: "手机网站支付", state: "invalid" },
      { name: "电脑网站支付", state: "confirm" }, { name: "当面付", state: "none" },
    ],
  });
  assert.equal(v.current, "sign");
  assert.deepEqual(v.rejected, ["订单码支付"]);
  assert.deepEqual(v.invalid, ["手机网站支付"]);
  assert.deepEqual(v.confirm, ["电脑网站支付"]);
  assert.deepEqual(v.pending, []);
});

test("开通进度：已经真收到过钱的老商户，签约状态查不到也不拦在开通产品这一步；解绑了要重新绑定", () => {
  assert.equal(journey({ trial: false, bound: true, signItems: null, connected: true, livePaid: 5 }).current, null);
  assert.equal(journey({ trial: false, bound: false, signItems: null, connected: true, livePaid: 5 }).current, "bind");
  // 查到了、而且全都到期了：要回去续签
  const expired = journey({ trial: false, bound: true, signItems: [{ name: "手机网站支付", state: "invalid" }], connected: true, livePaid: 5 });
  assert.equal(expired.current, "sign");
});

test("开通进度：一个产品的状态都没查到时标记 unknown，不当成「没开通」", () => {
  const bound: JourneyInput = { ...base, trial: false, bound: true };
  // 还没查过 / 支付宝不让查（signItems 为 null）、返回空、全是不认识的值：都算没查到
  assert.equal(journey(bound).unknown, true);
  assert.equal(journey({ ...bound, signItems: [] }).unknown, true);
  assert.equal(journey({ ...bound, signItems: [{ name: "手机网站支付", state: "unknown" }] }).unknown, true);
  assert.equal(journey(bound).current, "sign");
  // 只要有一个产品查到了确定的结果（哪怕是没开通），就不算
  assert.equal(journey({ ...bound, signItems: [{ name: "手机网站支付", state: "unknown" }, { name: "订单码支付", state: "none" }] }).unknown, false);
  assert.equal(journey({ ...bound, signItems: [{ name: "订单码支付", state: "rejected" }] }).unknown, false);
  // 没绑定时谈不上查没查到
  assert.equal(journey(base).unknown, false);
});
