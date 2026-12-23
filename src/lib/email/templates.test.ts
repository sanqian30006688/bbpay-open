import { test } from "node:test";
import assert from "node:assert/strict";
import { inviteEmail, paidEmail, renewalReminderEmail, resetPasswordEmail, signProgressEmail, supportEmail } from "./templates.ts";

test("重设密码邮件：带链接、有效期，商户名会被转义", () => {
  const e = resetPasswordEmail({ name: "<b>小店</b>", url: "https://bbpay.example/setup/abc", minutes: 60 });
  assert.equal(e.subject, "重设你的 BBpay 登录密码");
  assert.ok(e.html.includes("https://bbpay.example/setup/abc"));
  assert.ok(e.html.includes("&lt;b&gt;小店&lt;/b&gt;"));
  assert.ok(!e.html.includes("<b>小店</b>"));
  assert.ok(e.text.includes("60 分钟"));
});

test("开通邀请邮件和付款邮件", () => {
  assert.ok(inviteEmail({ name: "A", url: "https://x/setup/t", days: 7 }).text.includes("7 天"));
  const s = paidEmail({ name: "A", kind: "signup", planLabel: "基础版", amount: "68.00", paidUntil: "2026-12-02", dashboardUrl: "https://bbpay.example/dashboard" });
  assert.equal(s.subject, "BBpay 开通成功");
  assert.ok(s.text.includes("2026-12-02") && s.text.includes("¥68.00"));
  assert.equal(paidEmail({ name: "A", kind: "renew", planLabel: "专业版", amount: "118.00", paidUntil: "2027-01-02", dashboardUrl: "x" }).subject, "BBpay 续费成功");
});

test("renewal reminder emails", () => {
  const base = { name: "<A>", planLabel: "基础版", amount: "68.00", paidUntil: "2026-11-10", graceUntil: "2026-11-13", renewUrl: "https://bbpay.example/dashboard/account" };
  const b = renewalReminderEmail({ ...base, kind: "before" });
  assert.ok(b.subject.includes("2026-11-10"));
  assert.ok(b.html.includes("https://bbpay.example/dashboard/account") && b.html.includes("&lt;A&gt;"));
  const d = renewalReminderEmail({ ...base, kind: "due" });
  assert.ok(d.subject.includes("2026-11-13"));
  assert.ok(d.text.includes("2026-11-13") && !d.text.includes("<b>"));
});

test("代开通进度邮件：确认链接、驳回原因转义", () => {
  const c = signProgressEmail({ name: "A", kind: "confirm", shopName: "小店", url: "https://openhome.alipay.com/isv/settling/confirm.htm?orderNo=1" });
  assert.ok(c.html.includes("confirm.htm?orderNo=1"));
  assert.match(c.subject, /确认/);
  const r = signProgressEmail({ name: "A", kind: "rejected", shopName: "<i>店</i>", url: "https://bbpay.example/dashboard/alipay/open", reason: "门头照<不清晰>" });
  assert.ok(r.html.includes("&lt;不清晰&gt;"));
  assert.ok(!r.html.includes("<i>店</i>"));
  assert.ok(signProgressEmail({ name: "A", kind: "success", shopName: "店", url: "https://bbpay.example/dashboard/alipay" }).text.includes("channel=qr"));
});

test("后台手写邮件：纯文本原样，HTML 按空行分段、转义", () => {
  const e = supportEmail({ subject: " 帮你开通 ", body: "你好，\r\n\r\n第一行\n第二行 <b>\n\nBBpay" });
  assert.equal(e.subject, "帮你开通");
  assert.equal(e.text, "你好，\n\n第一行\n第二行 <b>\n\nBBpay");
  assert.match(e.html, /<p>第一行<br>第二行 &lt;b&gt;<\/p>/);
  assert.match(e.html, /support@example\.com/);
});
