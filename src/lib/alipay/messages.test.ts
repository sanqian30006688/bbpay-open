import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyMessage, AUTH_CANCELLED } from "./messages.ts";

test("auth cancelled message (example from Alipay docs)", () => {
  const m = classifyMessage({
    app_id: "2021000000000001",
    msg_method: AUTH_CANCELLED,
    notify_id: "0000notifyid0000example",
    biz_content: JSON.stringify({ app_auth_token: "197002BB1bcb", auth_app_id: "2021000000000123", user_id: "2088000000000001" }),
  });
  assert.deepEqual(m, { kind: "auth_cancelled", notifyId: "0000notifyid0000example", authAppId: "2021000000000123", appAuthToken: "197002BB1bcb" });
});

test("auth changed notify carries new token in biz_content.detail", () => {
  const m = classifyMessage({
    notify_type: "open_app_auth_notify",
    status: "execute_auth",
    notify_id: "n1",
    biz_content: JSON.stringify({ detail: { app_auth_token: "tok", app_refresh_token: "rt", auth_app_id: "2021x", user_id: "2088y" } }),
  });
  assert.deepEqual(m, { kind: "auth_changed", notifyId: "n1", authAppId: "2021x", appAuthToken: "tok", appRefreshToken: "rt", userId: "2088y" });
});

test("trade notify is passed through", () => {
  assert.deepEqual(classifyMessage({ notify_type: "trade_status_sync", out_trade_no: "VB1" }), { kind: "trade" });
  assert.deepEqual(classifyMessage({ out_trade_no: "VB1" }), { kind: "trade" });
});

test("broken or unknown messages become other, never throw", () => {
  assert.deepEqual(classifyMessage({ msg_method: AUTH_CANCELLED, biz_content: "{not json" }), { kind: "other", method: AUTH_CANCELLED });
  assert.deepEqual(classifyMessage({ msg_method: "alipay.trade.refund.depositback.completed" }), { kind: "other", method: "alipay.trade.refund.depositback.completed" });
  assert.deepEqual(classifyMessage({}), { kind: "other", method: "unknown" });
});
