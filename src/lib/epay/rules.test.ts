import { test } from "node:test";
import assert from "node:assert/strict";
import {
  epaySign, isEpayAck, isEpayPid, mergeParams, newEpayKey, newEpayPid, parseSubmit, sameSecret, signContent,
  signParams, successFields, verifyEpaySign, withQuery,
} from "./rules.ts";

const submit = {
  pid: "10001001",
  type: "alipay",
  out_trade_no: "ORDER123",
  notify_url: "https://shop.example.com/notify",
  return_url: "",
  name: "VIP",
  money: "1.00",
  sign_type: "MD5",
};

test("签名和易支付协议一致：去掉 sign / sign_type / 空值，按键名排序拼接后接密钥取 MD5", () => {
  assert.equal(
    signContent(submit),
    "money=1.00&name=VIP&notify_url=https://shop.example.com/notify&out_trade_no=ORDER123&pid=10001001&type=alipay",
  );
  // 对照值用 Python hashlib 独立算出：md5(content + "KEY123")
  assert.equal(epaySign(submit, "KEY123"), "a4607198053e48984f175fe55ce66181");
  // 中文不做 URL 编码，按 UTF-8 算
  assert.equal(
    epaySign({ pid: "12345678", trade_no: "A1", out_trade_no: "A1", type: "alipay", name: "测试 商品", money: "9.90", trade_status: "TRADE_SUCCESS" }, "abc"),
    "4901ae361e3e1c96ee3ae3dbd8deefca",
  );
});

test("验签：大小写不敏感；改参数、换密钥、缺签名都失败", () => {
  const signed = { ...submit, sign: epaySign(submit, "KEY123") };
  assert.equal(verifyEpaySign(signed, "KEY123"), true);
  assert.equal(verifyEpaySign({ ...signed, sign: signed.sign.toUpperCase() }, "KEY123"), true);
  assert.equal(verifyEpaySign({ ...signed, money: "0.01" }, "KEY123"), false);
  assert.equal(verifyEpaySign(signed, "KEY124"), false);
  assert.equal(verifyEpaySign(submit, "KEY123"), false);
  assert.equal(verifyEpaySign({ ...signed, sign: "zz" }, "KEY123"), false);
  // 后加一个空参数不影响签名（空值不参与）
  assert.equal(verifyEpaySign({ ...signed, param: "" }, "KEY123"), true);
});

test("signParams 去掉空值并带上 sign / sign_type", () => {
  const p = signParams({ a: "1", b: "", c: "x" }, "k");
  assert.deepEqual(Object.keys(p).sort(), ["a", "c", "sign", "sign_type"]);
  assert.equal(p.sign_type, "MD5");
  assert.equal(verifyEpaySign(p, "k"), true);
});

test("合并参数：同值放行（sub2api 会把查单参数同时放在网址和表单里），不同值拒绝", () => {
  const q = new URLSearchParams("act=order&pid=1&key=k");
  assert.deepEqual(mergeParams(q, new URLSearchParams("act=order&pid=1&out_trade_no=A")), {
    params: { act: "order", pid: "1", key: "k", out_trade_no: "A" },
  });
  assert.ok("error" in mergeParams(q, new URLSearchParams("pid=2")));
  assert.ok("error" in mergeParams(new URLSearchParams("pid=1&pid=2"), null));
  assert.deepEqual(mergeParams(new URLSearchParams("pid=1&pid=1"), null), { params: { pid: "1" } });
});

test("收单参数校验", () => {
  const ok = parseSubmit({ ...submit, device: "mobile", param: "uid=7", clientip: "1.2.3.4" });
  assert.ok("value" in ok);
  if ("value" in ok) {
    assert.equal(ok.value.mobile, true);
    assert.equal(ok.value.returnUrl, null);
    assert.equal(ok.value.param, "uid=7");
    assert.equal(ok.value.type, "alipay");
  }
  // 不传 type 按支付宝
  assert.ok("value" in parseSubmit({ ...submit, type: "" }));
  const bad = (over: Record<string, string>) => "error" in parseSubmit({ ...submit, ...over });
  assert.ok(bad({ type: "wxpay" }));
  assert.ok(bad({ pid: "abc" }));
  assert.ok(bad({ out_trade_no: "A.1" }));
  assert.ok(bad({ money: "0" }));
  assert.ok(bad({ money: "0.00" }));
  assert.ok(bad({ money: "1.234" }));
  assert.ok(bad({ money: "-1" }));
  assert.ok(bad({ name: " " }));
  assert.ok(bad({ notify_url: "" }));
  assert.ok(bad({ return_url: "javascript:alert(1)" }));
  assert.ok(!bad({ money: "0.01" }));
  assert.ok(!bad({ money: "88" }));
});

test("付款成功回调只带协议里的字段，param 为空时不带", () => {
  const f = successFields({ pid: "1", tradeNo: "T", outTradeNo: "O", type: "alipay", name: "n", money: "1.00", param: null });
  assert.deepEqual(Object.keys(f).sort(), ["money", "name", "out_trade_no", "pid", "trade_no", "trade_status", "type"]);
  assert.equal(f.trade_status, "TRADE_SUCCESS");
  assert.equal(successFields({ pid: "1", tradeNo: "T", outTradeNo: "O", type: "alipay", name: "n", money: "1.00", param: "x" }).param, "x");
  assert.equal(successFields({ pid: "1", tradeNo: "T", outTradeNo: "O", type: "alipay", name: "A & B", money: "1.00", param: null }).name, "A ＆ B");
});

test("withQuery 接到已有查询串和锚点上", () => {
  assert.equal(withQuery("https://a.com/r", { x: "1" }), "https://a.com/r?x=1");
  assert.equal(withQuery("https://a.com/r?y=2", { x: "1" }), "https://a.com/r?y=2&x=1");
  assert.equal(withQuery("https://a.com/r?", { x: "1" }), "https://a.com/r?x=1");
  assert.equal(withQuery("https://a.com/r#top", { x: "a b" }), "https://a.com/r?x=a+b#top");
});

test("商户回 success（不分大小写）才算送达", () => {
  assert.equal(isEpayAck(200, "success"), true);
  assert.equal(isEpayAck(200, " SUCCESS\n"), true);
  assert.equal(isEpayAck(200, "fail"), false); // new-api 处理失败时回 200 + fail
  assert.equal(isEpayAck(500, "success"), false);
  assert.equal(isEpayAck(200, "ok"), false);
});

test("pid、密钥格式", () => {
  for (let i = 0; i < 20; i++) assert.match(newEpayPid(), /^[1-9]\d{7}$/);
  assert.match(newEpayKey(), /^[A-Za-z0-9]{32}$/);
  assert.notEqual(newEpayKey(), newEpayKey());
  assert.equal(isEpayPid("10001001"), true);
  assert.equal(isEpayPid("1 or 1=1"), false);
  assert.equal(sameSecret("abc", "abc"), true);
  assert.equal(sameSecret("abc", "abd"), false);
  assert.equal(sameSecret("abc", "abcd"), false);
});
