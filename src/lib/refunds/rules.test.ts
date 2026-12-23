import { test } from "node:test";
import assert from "node:assert/strict";
import { exceedsRefundable, isValidRefundNo, refundErrorOutcome, refundResponseOutcome } from "./rules.ts";

test("isValidRefundNo", () => {
  assert.ok(isValidRefundNo("RF-1001-1"));
  assert.ok(!isValidRefundNo(""));
  assert.ok(!isValidRefundNo("退款1"));
  assert.ok(!isValidRefundNo("x".repeat(65)));
});

test("exceedsRefundable", () => {
  assert.equal(exceedsRefundable("10.00", "0", "10.00"), false);
  assert.equal(exceedsRefundable("10.00", "3.30", "6.70"), false);
  assert.equal(exceedsRefundable("10.00", "3.30", "6.71"), true);
  assert.equal(exceedsRefundable("0.01", "0.01", "0.01"), true);
});

test("refund outcomes", () => {
  assert.equal(refundResponseOutcome("Y"), "succeeded");
  assert.equal(refundResponseOutcome("N"), "check");
  assert.equal(refundResponseOutcome(undefined), "check");
  assert.equal(refundErrorOutcome("ACQ.SYSTEM_ERROR"), "pending");
  assert.equal(refundErrorOutcome(undefined), "pending");
  assert.equal(refundErrorOutcome("ACQ.SELLER_BALANCE_NOT_ENOUGH"), "failed");
});
