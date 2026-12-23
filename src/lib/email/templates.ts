/**
 * 邮件模板（纯函数，方便测试）。每封都有 HTML 和纯文本两个版本。
 */

import { CONTACT_EMAIL } from "../legal.ts";

export interface Email {
  subject: string;
  html: string;
  text: string;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function layout(title: string, body: string, button?: { label: string; url: string }, foot?: string): string {
  const btn = button
    ? `<p style="margin:28px 0"><a href="${esc(button.url)}" style="background:#2F5BFF;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">${esc(button.label)}</a></p>
       <p style="font-size:12px;color:#6B7280;word-break:break-all">按钮打不开的话，复制这个链接到浏览器：<br>${esc(button.url)}</p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#F5F6FA;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#0B1530">
<div style="max-width:520px;margin:0 auto;padding:32px 16px">
  <div style="font-weight:700;font-size:18px;margin-bottom:20px"><span style="display:inline-block;background:#2F5BFF;color:#fff;border-radius:8px;padding:2px 7px;margin-right:6px">BB</span>BBpay</div>
  <div style="background:#fff;border:1px solid #E5E7EB;border-radius:16px;padding:28px">
    <h1 style="font-size:20px;margin:0 0 14px">${esc(title)}</h1>
    <div style="font-size:15px;line-height:1.7">${body}</div>
    ${btn}
  </div>
  <p style="font-size:12px;color:#9CA3AF;margin-top:18px">${foot ? esc(foot) : "这封邮件由 BBpay 自动发送，请不要直接回复。"}</p>
</div></body></html>`;
}

export function resetPasswordEmail(input: { name: string; url: string; minutes: number }): Email {
  return {
    subject: "重设你的 BBpay 登录密码",
    html: layout(
      "重设登录密码",
      `<p>${esc(input.name)}，你好：</p><p>我们收到了重设 BBpay 登录密码的请求。点下面的按钮设置新密码，链接 ${input.minutes} 分钟内有效，只能用一次。</p>`,
      { label: "设置新密码", url: input.url },
      "如果不是你本人操作，忽略这封邮件即可，你的密码不会改变。",
    ),
    text: `${input.name}，你好：\n\n打开下面的链接设置新的 BBpay 登录密码（${input.minutes} 分钟内有效，只能用一次）：\n${input.url}\n\n如果不是你本人操作，忽略这封邮件即可。`,
  };
}

export function inviteEmail(input: { name: string; url: string; days: number }): Email {
  return {
    subject: "你的 BBpay 账号已开通",
    html: layout(
      `欢迎，${input.name}`,
      `<p>你的 BBpay 收款账号已经开通。点下面的按钮设置登录密码，然后就能进后台创建 API Key、接入收款。</p><p>链接 ${input.days} 天内有效，只能用一次。</p>`,
      { label: "设置密码", url: input.url },
    ),
    text: `欢迎，${input.name}！\n\n你的 BBpay 收款账号已经开通。打开下面的链接设置登录密码（${input.days} 天内有效，只能用一次）：\n${input.url}`,
  };
}

export function paidEmail(input: {
  name: string; kind: "signup" | "renew"; planLabel: string; amount: string; paidUntil: string; dashboardUrl: string;
}): Email {
  const signup = input.kind === "signup";
  const title = signup ? "开通成功" : "续费成功";
  const lead = signup
    ? "你的 BBpay 账号已经开通，可以在后台查看 API Key 和接入示例。"
    : "续费已到账，API 会一直可用到下面的日期。";
  return {
    subject: signup ? "BBpay 开通成功" : "BBpay 续费成功",
    html: layout(
      title,
      `<p>${esc(input.name)}，你好：</p><p>${lead}</p>
       <table style="font-size:14px;border-collapse:collapse;margin-top:8px">
         <tr><td style="color:#6B7280;padding:4px 16px 4px 0">套餐</td><td>${esc(input.planLabel)}</td></tr>
         <tr><td style="color:#6B7280;padding:4px 16px 4px 0">金额</td><td>¥${esc(input.amount)}</td></tr>
         <tr><td style="color:#6B7280;padding:4px 16px 4px 0">有效期至</td><td>${esc(input.paidUntil)}</td></tr>
       </table>`,
      { label: "进入后台", url: input.dashboardUrl },
    ),
    text: `${input.name}，你好：\n\n${lead}\n套餐：${input.planLabel}\n金额：¥${input.amount}\n有效期至：${input.paidUntil}\n\n后台：${input.dashboardUrl}`,
  };
}

export function renewalReminderEmail(input: {
  name: string; kind: "before" | "due"; planLabel: string; amount: string; paidUntil: string; graceUntil: string; renewUrl: string;
}): Email {
  const before = input.kind === "before";
  const subject = before ? `BBpay 将于 ${input.paidUntil} 到期，记得续费` : `BBpay 已到期，${input.graceUntil} 后暂停收款`;
  const lead = before
    ? `你的 BBpay ${input.planLabel}将于 <b>${esc(input.paidUntil)}</b> 到期。续费后有效期从原到期日往后顺延，不会浪费天数。`
    : `你的 BBpay ${input.planLabel}已于 <b>${esc(input.paidUntil)}</b> 到期。为了不影响你的网站收款，接口会继续保留到 <b>${esc(input.graceUntil)}</b>，之后暂停下单。现在续费，有效期从原到期日顺延。`;
  const leadText = lead.replace(/<\/?b>/g, "");
  return {
    subject,
    html: layout(
      before ? "套餐即将到期" : "套餐已到期",
      `<p>${esc(input.name)}，你好：</p><p>${lead}</p><p>续费金额：¥${esc(input.amount)} / 月，用支付宝付款，付完立即生效。</p>`,
      { label: "去续费", url: input.renewUrl },
      "已经续费的话，忽略这封邮件即可。",
    ),
    text: `${input.name}，你好：\n\n${leadText}\n续费金额：¥${input.amount} / 月。\n\n去续费：${input.renewUrl}\n\n已经续费的话，忽略这封邮件即可。`,
  };
}

/** 代开通订单码支付的进度通知：审核通过待确认 / 已开通 / 未通过。 */
export function signProgressEmail(input: {
  name: string; kind: "confirm" | "success" | "rejected"; shopName: string; url: string; reason?: string | null;
}): Email {
  const shop = esc(input.shopName);
  if (input.kind === "confirm") {
    return {
      subject: "支付宝审核通过，请确认开通订单码支付",
      html: layout(
        "还差最后一步：在支付宝里确认",
        `<p>${esc(input.name)}，你好：</p><p>「${shop}」的订单码支付申请已经通过支付宝审核。请用<b>手机支付宝</b>打开下面的链接（或在后台扫码），勾选协议后点「确认」，开通就完成了。</p><p>支付宝要求 15 天内确认，超时需要重新申请。</p>`,
        { label: "去确认开通", url: input.url },
      ),
      text: `${input.name}，你好：\n\n「${input.shopName}」的订单码支付申请已经通过支付宝审核。请用手机支付宝打开下面的链接，确认开通（15 天内有效）：\n${input.url}`,
    };
  }
  if (input.kind === "success") {
    return {
      subject: "订单码支付已开通",
      html: layout(
        "订单码支付已开通",
        `<p>${esc(input.name)}，你好：</p><p>「${shop}」已经开通支付宝订单码支付。如果还没在 BBpay 后台「收款账户」扫码绑定，请先绑定，然后用正式 Key 下单（<code>channel=qr</code>），买家付的钱直接进你的支付宝。</p>`,
        { label: "去绑定收款账户", url: input.url },
      ),
      text: `${input.name}，你好：\n\n「${input.shopName}」已经开通支付宝订单码支付。请在 BBpay 后台「收款账户」扫码绑定，然后用正式 Key 下单（channel=qr）。\n${input.url}`,
    };
  }
  const reason = input.reason ? `支付宝给出的原因：${input.reason}` : "支付宝没有给出具体原因。";
  return {
    subject: "订单码支付申请没有通过",
    html: layout(
      "申请没有通过",
      `<p>${esc(input.name)}，你好：</p><p>「${shop}」的订单码支付申请没有通过支付宝审核。${esc(reason)}</p><p>可以在后台修改资料后重新提交，也可以到支付宝商家平台自己签约。</p>`,
      { label: "查看并重新提交", url: input.url },
    ),
    text: `${input.name}，你好：\n\n「${input.shopName}」的订单码支付申请没有通过支付宝审核。${reason}\n\n修改资料后重新提交：${input.url}`,
  };
}

/**
 * 平台在总后台手写给商户的邮件（开通协助等）：纯文本原样发，HTML 版按空行分段、保留换行。
 * 页脚提示直接回复，回信进支持邮箱。
 */
export function supportEmail(input: { subject: string; body: string }): Email {
  const text = input.body.replace(/\r\n/g, "\n").trim();
  const paras = text.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  return {
    subject: input.subject.trim(),
    html: layout(input.subject.trim(), paras, undefined, `有问题直接回复这封邮件，会发到 ${CONTACT_EMAIL}。`),
    text,
  };
}
