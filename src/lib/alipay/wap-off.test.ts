import { test } from "node:test";
import assert from "node:assert/strict";
import { effectiveChannel, wapOffList } from "./wap-off.ts";

test("ALIPAY_WAP_OFF 解析：逗号分隔、去空格、空值", () => {
  assert.deepEqual([...wapOffList({ ALIPAY_WAP_OFF: " billing, m_abc ,," })], ["billing", "m_abc"]);
  assert.equal(wapOffList({}).size, 0);
});

test("只把列表里的 wap 换成 page", () => {
  const env = { ALIPAY_WAP_OFF: "billing,m_abc" };
  assert.equal(effectiveChannel("wap", "billing", env), "page");
  assert.equal(effectiveChannel("wap", "m_abc", env), "page");
  assert.equal(effectiveChannel("wap", "m_other", env), "wap");
  assert.equal(effectiveChannel("page", "m_abc", env), "page");
  assert.equal(effectiveChannel("qr", "m_abc", env), "qr");
  assert.equal(effectiveChannel("mini", "billing", env), "mini");
  assert.equal(effectiveChannel("wap", null, env), "wap");
  assert.equal(effectiveChannel("wap", "billing", {}), "wap");
});
