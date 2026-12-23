import { test } from "node:test";
import assert from "node:assert/strict";
import { isSweepDue } from "./sweep-rules.ts";

const now = Date.parse("2026-11-08T03:00:00Z");
const ago = (min: number) => new Date(now - min * 60_000).toISOString();

test("只补查下单 20 分钟到 48 小时之间、还在待付款的单", () => {
  assert.equal(isSweepDue({ status: "WAIT_BUYER_PAY", createdAt: ago(30) }, now), true);
  assert.equal(isSweepDue({ status: "WAIT_BUYER_PAY", createdAt: ago(10) }, now), false); // 买家可能还在付
  assert.equal(isSweepDue({ status: "WAIT_BUYER_PAY", createdAt: ago(48 * 60 + 1) }, now), false); // 太老
  assert.equal(isSweepDue({ status: "WAIT_BUYER_PAY", createdAt: ago(47 * 60) }, now), true);
  assert.equal(isSweepDue({ status: "TRADE_SUCCESS", createdAt: ago(30) }, now), false);
  assert.equal(isSweepDue({ status: "TRADE_CLOSED", createdAt: ago(30) }, now), false);
});

test("同一个单 1 小时内不重复补查", () => {
  assert.equal(isSweepDue({ status: "WAIT_BUYER_PAY", createdAt: ago(300), lastSyncedAt: ago(30) }, now), false);
  assert.equal(isSweepDue({ status: "WAIT_BUYER_PAY", createdAt: ago(300), lastSyncedAt: ago(61) }, now), true);
  assert.equal(isSweepDue({ status: "WAIT_BUYER_PAY", createdAt: ago(300), lastSyncedAt: null }, now), true);
});
