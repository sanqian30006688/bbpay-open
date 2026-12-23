import { test } from "node:test";
import assert from "node:assert/strict";
import {
  channelBlocked, channelUsable, classifySignStatus, noneSigned, parseSignStatusList, PAY_PRODUCTS, reclassify, signLimited, type ProductSignStatus,
} from "./sign-status-rules.ts";

test("classifySignStatus：已签约、未签约、失效、审核中、没见过的值", () => {
  assert.equal(classifySignStatus("valid"), "signed");
  assert.equal(classifySignStatus("VALID"), "signed");
  assert.equal(classifySignStatus("invalid"), "invalid");
  assert.equal(classifySignStatus("expired"), "invalid");
  assert.equal(classifySignStatus("none"), "none");
  assert.equal(classifySignStatus("NOT_SIGN"), "none");
  assert.equal(classifySignStatus("audit"), "pending");
  assert.equal(classifySignStatus("auditing"), "pending");
  assert.equal(classifySignStatus("something_new"), "unknown");
  assert.equal(classifySignStatus(""), "unknown");
  assert.equal(classifySignStatus(undefined), "unknown");
});

test("parseSignStatusList：按固定顺序返回，支付宝没给的产品是 unknown，两种字段名都认", () => {
  const items = parseSignStatusList({
    code: "10000",
    signStatusList: [
      { productCode: "QUICK_WAP_WAY", productName: "手机网站支付", status: "invalid" },
      { productCode: "I1080300001000068149", productName: "订单码支付", status: "valid" },
    ],
  });
  assert.deepEqual(items.map((i) => i.code), PAY_PRODUCTS.map((p) => p.code));
  assert.equal(items[0].state, "invalid");
  assert.equal(items[1].status, null);
  assert.equal(items[1].state, "unknown");
  assert.equal(items[2].state, "signed");
  assert.equal(channelUsable(items, "qr"), true);
  assert.equal(channelUsable(items, "wap"), false);

  const snake = parseSignStatusList({ sign_status_list: [{ product_code: "FAST_INSTANT_TRADE_PAY", status: "none" }] });
  assert.equal(snake[1].state, "none");
  assert.equal(parseSignStatusList(null).length, PAY_PRODUCTS.length);
});

test("classifySignStatus：审核没通过不能算成审核中（线上实际返回 auditReject）", () => {
  assert.equal(classifySignStatus("auditReject"), "rejected");
  assert.equal(classifySignStatus("AUDIT_REJECT"), "rejected");
  assert.equal(classifySignStatus("audit_fail"), "rejected");
  assert.equal(classifySignStatus("审核驳回"), "rejected");
  // 已签约、失效这些不受影响
  assert.equal(classifySignStatus("valid"), "signed");
  assert.equal(classifySignStatus("invalid"), "invalid");
});

test("reclassify：库里旧记录的 state 按 status 重算", () => {
  const old = [
    { code: "I1080300001000068149", name: "订单码支付", channel: "qr", status: "auditReject", state: "pending" },
    { code: "QUICK_WAP_WAY", name: "手机网站支付", channel: "wap", status: "valid", state: "signed" },
    { code: "FAST_INSTANT_TRADE_PAY", name: "电脑网站支付", channel: "page", status: null, state: "none" },
  ] as ProductSignStatus[];
  assert.deepEqual(reclassify(old)!.map((i) => i.state), ["rejected", "signed", "unknown"]);
  assert.equal(reclassify(null), null);
});

test("classifySignStatus：受限生效算已开通，待确认单独一类", () => {
  assert.equal(classifySignStatus("restrictValid"), "signed");
  assert.equal(signLimited("restrictValid"), true);
  assert.equal(signLimited("valid"), false);
  assert.equal(signLimited(null), false);
  assert.equal(classifySignStatus("restrictInvalid"), "invalid");
  assert.equal(classifySignStatus("waitConfirm"), "confirm");
  assert.equal(classifySignStatus("audit"), "pending");
});

test("noneSigned / channelBlocked：查不到状态时不下「没开通」的结论", () => {
  const list = (statuses: (string | null)[]): ProductSignStatus[] =>
    parseSignStatusList({ sign_status_list: PAY_PRODUCTS.flatMap((p, n) => (statuses[n] === null ? [] : [{ product_code: p.code, status: statuses[n] }])) });
  // 顺序：手机网站、电脑网站、订单码、当面付
  assert.equal(noneSigned(null), false);
  assert.equal(noneSigned(list([null, null, null, null])), false, "全都没查到，不能说没开通");
  assert.equal(noneSigned(list(["none", "none", "auditReject", "none"])), true);
  assert.equal(noneSigned(list(["none", "valid", "none", "none"])), false);
  assert.equal(noneSigned(list(["none", null, null, null])), true, "查到一个确定没开通、其余没查到：按没开通提醒");

  assert.equal(channelBlocked(list(["none", "valid", "none", "none"]), "wap"), true);
  assert.equal(channelBlocked(list(["none", "valid", "none", "none"]), "page"), false);
  assert.equal(channelBlocked(list(["none", "none", "auditReject", "none"]), "qr"), true);
  assert.equal(channelBlocked(list(["none", "none", "none", "valid"]), "qr"), false, "当面付能用，channel=qr 就能用");
  assert.equal(channelBlocked(list(["none", "none", "none", null]), "qr"), false, "当面付没查到，不下结论");
  assert.equal(channelBlocked(list([null, "none", "none", "none"]), "wap"), false);
});
