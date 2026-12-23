import { test } from "node:test";
import assert from "node:assert/strict";
import { addMonths, bjToday, estimateMrr, isAdminEmail, parseAdminEmails } from "./access.ts";

test("parseAdminEmails: 逗号或空格分隔、去空、转小写", () => {
  assert.deepEqual(parseAdminEmails(" A@x.com, b@y.com\nnot-an-email ,,"), ["a@x.com", "b@y.com"]);
  assert.deepEqual(parseAdminEmails(undefined), []);
  assert.deepEqual(parseAdminEmails(""), []);
});

test("isAdminEmail: 不分大小写，没配就都不是", () => {
  assert.equal(isAdminEmail("Boss@X.com", "boss@x.com"), true);
  assert.equal(isAdminEmail("other@x.com", "boss@x.com"), false);
  assert.equal(isAdminEmail("boss@x.com", undefined), false);
  assert.equal(isAdminEmail(null, "boss@x.com"), false);
  // 防止子串误判
  assert.equal(isAdminEmail("oss@x.com", "boss@x.com"), false);
});

test("estimateMrr: 按套餐累加，停用的不算", () => {
  assert.equal(estimateMrr([
    { plan: "basic", disabledAt: null },
    { plan: "pro", disabledAt: null },
    { plan: "pro", disabledAt: "2026-11-01T00:00:00Z" },
    { plan: "weird", disabledAt: null },
  ]), 68 + 118);
  assert.equal(estimateMrr([]), 0);
});

test("addMonths: 正常加月、月底顺延、过期从今天算", () => {
  assert.equal(addMonths("2026-11-15", 1, "2026-11-02"), "2026-12-15");
  assert.equal(addMonths("2026-01-31", 1, "2026-01-01"), "2026-02-28");
  assert.equal(addMonths("2028-01-31", 1, "2028-01-01"), "2028-02-29");
  assert.equal(addMonths("2026-12-10", 1, "2026-12-01"), "2027-01-10");
  assert.equal(addMonths("2026-10-01", 1, "2026-11-02"), "2026-12-02"); // 已过期
  assert.equal(addMonths(null, 1, "2026-11-02"), "2026-12-02");
  assert.equal(addMonths("2026-11-02", 3, "2026-11-02"), "2027-02-02");
});

test("bjToday: 按北京时间换日", () => {
  assert.equal(bjToday(new Date("2026-11-01T15:59:00Z")), "2026-11-01");
  assert.equal(bjToday(new Date("2026-11-01T16:00:00Z")), "2026-11-02");
});
