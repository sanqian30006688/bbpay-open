import test from "node:test";
import assert from "node:assert/strict";
import { activePromo, planPrice, priceView, yuan } from "./promo.ts";

const bj = (s: string) => new Date(`${s}+08:00`);

test("黑五活动：北京时间 11-09 00:00 开始，12-10 23:59:59 还在，12-11 00:00 恢复原价", () => {
  assert.equal(activePromo(bj("2026-11-08T23:59:59")), null);
  assert.ok(activePromo(bj("2026-11-09T00:00:00")));
  assert.ok(activePromo(bj("2026-12-10T23:59:59")));
  assert.equal(activePromo(bj("2026-12-11T00:00:00")), null);
});

test("活动价 8 折：基础版 54.4、专业版 94.4；活动外原价", () => {
  const during = bj("2026-11-28T10:00:00");
  assert.equal(planPrice("basic", during), 54.4);
  assert.equal(planPrice("pro", during), 94.4);
  assert.equal(planPrice("basic", bj("2026-12-11T00:00:00")), 68);
  assert.equal(planPrice("pro", bj("2026-12-11T00:00:00")), 118);
});

test("priceView 给页面：原价、现价、活动信息", () => {
  const v = priceView(bj("2026-11-28T10:00:00"));
  assert.deepEqual(v.list, { basic: 68, pro: 118 });
  assert.deepEqual(v.now, { basic: 54.4, pro: 94.4 });
  assert.equal(v.promo?.off, "8 折");
  const after = priceView(bj("2026-12-11T00:00:01"));
  assert.deepEqual(after.now, after.list);
  assert.equal(after.promo, null);
});

test("yuan：去掉多余的 0", () => {
  assert.equal(yuan(68), "68");
  assert.equal(yuan(54.4), "54.4");
  assert.equal(yuan(54.45), "54.45");
});
