#!/usr/bin/env node
/**
 * 沙箱端到端付款：下单 → 用沙箱买家账号在支付宝收银台付款 → alipay.trade.query 确认。
 *
 * 用法：
 *   1. 配好 ALIPAY_* 环境变量（见 .env.example），启动应用：npm run dev
 *   2. 另开终端：npm run sandbox:pay
 *
 * 需要的环境变量（不会打印出来）：
 *   ALIPAY_SANDBOX_BUYER            沙箱买家账号
 *   ALIPAY_SANDBOX_BUYER_PAY_PASSWORD 支付密码（6 位数字；沙箱收银台登录用的也是它）
 * 可选：BBPAY_API_KEY（商户后台创建的 Key，带上后订单归到该商户）、
 *       ROYALTY=1（付款后测分账，默认金额改为 1 元）、RATIO（分账比例，默认 0.3）、
 *       CHANNEL（wap = 手机网站收银台，默认；page = 电脑网站收银台，云端无头浏览器里登录不了）、
 *       BASE_URL（默认 http://localhost:3000）、AMOUNT（默认 0.01）、
 *       APP_AUTH_TOKEN（服务商代调用时填，不填 = 用自己的沙箱应用收款）、
 *       SHOTS_DIR（截图目录，默认 ./sandbox-shots）、HEADED=1（显示浏览器）
 *
 * 浏览器用 Playwright。没装的话：npm i -D playwright && npx playwright install chromium
 */
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
// ROYALTY=1：顺便测分账。0.01 元按 30% 分不出 1 分钱，所以分账模式默认 1 元
const ROYALTY = process.env.ROYALTY === "1";
const AMOUNT = process.env.AMOUNT || (ROYALTY ? "1.00" : "0.01");
const CHANNEL = process.env.CHANNEL === "page" ? "page" : "wap";
const SHOTS = process.env.SHOTS_DIR || path.resolve("sandbox-shots");
const buyer = process.env.ALIPAY_SANDBOX_BUYER;
const payPwd = process.env.ALIPAY_SANDBOX_BUYER_PAY_PASSWORD;

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

async function api(method, url, body) {
  const headers = {};
  if (body) headers["content-type"] = "application/json";
  // 带上商户 API Key，订单会出现在该商户的后台里
  if (process.env.BBPAY_API_KEY) headers.authorization = `Bearer ${process.env.BBPAY_API_KEY}`;
  const res = await fetch(BASE_URL + url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

/** 在页面和所有 iframe 里找第一个可见的元素。 */
async function findVisible(page, selectors, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      for (const sel of selectors) {
        const loc = frame.locator(sel).first();
        if (await loc.isVisible().catch(() => false)) return loc;
      }
    }
    await page.waitForTimeout(300);
  }
  return null;
}

async function shot(page, name) {
  const file = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => {});
  console.log(`  截图：${file}`);
}

/** 点击：手机收银台有「加载中」遮罩挡住指针，直接派发 click 事件。 */
async function tap(page, locator) {
  await locator.dispatchEvent("click");
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2500);
}

/**
 * 手机网站收银台（alipay.trade.wap.pay）。
 * 继续浏览器付款 → 支付密码登录 → 账号 + 支付密码 → 确认付款 → 再输一次支付密码。
 */
async function payOnWap(page) {
  const cont = await findVisible(page, ["text=继续浏览器付款"], 20000);
  if (!cont) { await shot(page, "x-no-continue"); fail("没找到「继续浏览器付款」，请看截图 1-cashier"); }
  await tap(page, cont);
  const pwdLogin = await findVisible(page, ["text=支付密码登录"], 15000);
  if (pwdLogin) await tap(page, pwdLogin);
  const account = await findVisible(page, ["#logon_id", "input[placeholder*='手机号码']"]);
  if (!account) { await shot(page, "x-no-login-form"); fail("没找到账号输入框"); }
  await account.fill(buyer);
  const spwd = await findVisible(page, ["#spwd", "input.J-pwd"]);
  if (!spwd) fail("没找到支付密码框");
  await spwd.click().catch(() => {});
  await page.keyboard.type(payPwd, { delay: 120 });
  await shot(page, "2-login-filled");
  await tap(page, page.locator("button[type=submit]").first());
  await shot(page, "3-after-login");
  const confirm = await findVisible(page, ["button:has-text('确认付款')", "text=确认付款"], 20000);
  if (!confirm) fail("登录后没找到「确认付款」，可能账号或支付密码不对，请看截图 3-after-login");
  await tap(page, confirm);
  const payBox = await findVisible(page, ["#spwd", "input.J-pwd"], 10000);
  if (payBox) {
    await payBox.click().catch(() => {});
    await page.keyboard.type(payPwd, { delay: 120 });
    await page.waitForTimeout(1500);
    const submit = page.locator("button[type=submit]").first();
    if (await submit.isVisible().catch(() => false)) await tap(page, submit);
  }
  await page.waitForTimeout(6000);
  await shot(page, "4-after-pay");
}

/**
 * 电脑网站收银台（alipay.trade.page.pay）。
 * 注意：沙箱电脑收银台点「下一步」要加载 *.stable.alipay.net 的风控脚本，这些域名外网解析不了，
 * 所以在云端/无头浏览器里基本卡在登录页。默认用手机收银台，要试电脑版设 CHANNEL=page。
 */
async function payOnPc(page) {
  const account = await findVisible(page, ["#J_tLoginId", "input[name=loginId]"]);
  if (!account) { await shot(page, "x-no-login-form"); fail("没找到登录框，请看截图 1-cashier"); }
  await account.fill(buyer);
  // 沙箱电脑收银台这一步要的是「支付密码」，不是登录密码
  const pwd = await findVisible(page, ["#payPasswd_rsainput", "input[type=password]"]);
  if (!pwd) fail("没找到密码框");
  await pwd.click();
  await page.keyboard.type(payPwd, { delay: 60 });
  await shot(page, "2-login-filled");
  const next = await findVisible(page, ["#J_newBtn", "text=下一步"]);
  if (!next) fail("没找到「下一步」按钮");
  await next.click();
  await page.waitForTimeout(8000);
  await shot(page, "3-after-login");
  const payBox = await findVisible(page, ["#payPassword_rsainput", ".sixDigitPassword"], 20000);
  if (!payBox) fail("电脑收银台卡在登录页（沙箱风控脚本加载不了），请改用默认的手机收银台：去掉 CHANNEL=page");
  await payBox.click();
  await page.keyboard.type(payPwd, { delay: 80 });
  const confirm = await findVisible(page, ["#J_authSubmit", "text=确认付款"], 8000);
  if (confirm) await confirm.click();
  await page.waitForTimeout(4000);
  await shot(page, "4-after-pay");
}

/** 分账：支付宝建议付款成功 30 秒后再发起。 */
async function royalty(outTradeNo) {
  const ratio = Number(process.env.RATIO || "0.3");
  console.log(`  等 30 秒后发起分账（${ratio * 100}%）…`);
  await new Promise((r) => setTimeout(r, 30000));
  let res = await api("POST", `/api/vibe/orders/${encodeURIComponent(outTradeNo)}/royalty`, { ratio });
  if (res.status !== 200) fail(`分账失败（${res.status}）：${JSON.stringify(res.json)}`);
  console.log(`✓ 已发起分账：${res.json.royalty_amount} 元 → ${res.json.receiver}`);
  for (let i = 0; i < 10; i++) {
    const d = (res.json.details || []).find((x) => x.operationType === "transfer");
    if (d && d.state === "SUCCESS") return console.log(`✓ 分账成功：${d.amount} 元`);
    if (d && d.state === "FAIL") fail(`分账失败：${d.errorCode || ""} ${d.errorDesc || ""}`);
    console.log(`  分账处理中…（${d ? d.state : "暂无明细"}）`);
    await new Promise((r) => setTimeout(r, 3000));
    res = await api("GET", `/api/vibe/orders/${encodeURIComponent(outTradeNo)}/royalty`);
  }
  fail("30 秒内没查到分账成功");
}

(async () => {
  if (!buyer || !payPwd) {
    fail("缺少 ALIPAY_SANDBOX_BUYER / ALIPAY_SANDBOX_BUYER_PAY_PASSWORD");
  }
  fs.mkdirSync(SHOTS, { recursive: true });

  // 0. 应用是否起来、支付宝是否配好
  const health = await api("GET", "/api/health").catch(() => null);
  if (!health) fail(`连不上 ${BASE_URL}，先 npm run dev`);
  if (!health.json.alipay?.configured) fail("应用里支付宝未配置（/api/health 显示 configured=false）");
  console.log(`✓ 应用已启动，支付宝环境：${health.json.alipay.env}`);

  // 1. 下单
  const outTradeNo = `SBX-${Date.now()}`;
  const order = await api("POST", "/api/vibe/orders", {
    out_trade_no: outTradeNo,
    amount: AMOUNT,
    subject: "BBpay 沙箱测试订单",
    channel: CHANNEL,
    royalty_freeze: ROYALTY || undefined,
    app_auth_token: process.env.APP_AUTH_TOKEN || undefined,
  });
  if (order.status !== 200) fail(`下单失败（${order.status}）：${JSON.stringify(order.json)}`);
  console.log(`✓ 已下单 ${outTradeNo}，金额 ${AMOUNT} 元，收银台：${CHANNEL === "wap" ? "手机网站" : "电脑网站"}`);

  // 2. 打开收银台
  const browser = await chromium.launch({ headless: !process.env.HEADED });
  const context = CHANNEL === "wap"
    ? await browser.newContext({ ...devices["iPhone 13"], locale: "zh-CN" })
    : await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "zh-CN" });
  const page = await context.newPage();
  try {
    await page.goto(order.json.pay_url, { waitUntil: "commit", timeout: 90000 });
    await page.waitForLoadState("domcontentloaded", { timeout: 60000 }).catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
    await shot(page, "1-cashier");
    const bodyText = await page.locator("body").innerText().catch(() => "");
    // 网关报错页（如 invalid-app-id、验签失败）顶部也有「登录」链接，所以优先认「错误代码」
    if (/调试错误|错误代码|错误原因/.test(bodyText) ||
        (/错误|ERROR|invalid|无效/i.test(bodyText) && !/登录|付款/.test(bodyText))) {
      const code = bodyText.match(/错误代码[^\n]*/);
      fail(`收银台报错：${code ? code[0] : bodyText.slice(0, 300)}`);
    }
    if (CHANNEL === "wap") await payOnWap(page);
    else await payOnPc(page);
  } finally {
    await browser.close();
  }

  // 5. 用 alipay.trade.query 确认
  // 部署在公网时先等一会儿，让支付宝异步通知先到，这样能看出通知是否通了
  if (!/localhost|127\.0\.0\.1/.test(BASE_URL)) {
    console.log("  等 15 秒，看支付宝异步通知能否先到…");
    await new Promise((r) => setTimeout(r, 15000));
  }
  for (let i = 0; i < 20; i++) {
    const q = await api("GET", `/api/vibe/orders/${encodeURIComponent(outTradeNo)}`);
    if (q.status === 200 && ["TRADE_SUCCESS", "TRADE_FINISHED"].includes(q.json.trade_status)) {
      console.log(`✓ 付款成功：${q.json.trade_status}，支付宝交易号 ${q.json.trade_no}，金额 ${q.json.total_amount} 元`);
      // notify_or_cache = 查单前订单就已经是终态，说明支付宝异步通知已经到了
      if (q.json.source === "notify_or_cache") console.log("✓ 支付宝异步通知已到达并更新了订单");
      else if (q.json.source) console.log(`  状态来自 ${q.json.source}（主动查单）；部署到公网后应能收到异步通知`);
      if (ROYALTY) await royalty(outTradeNo);
      return;
    }
    console.log(`  查询中…（${q.status} ${q.json.trade_status || q.json.sub_code || q.json.error || ""}）`);
    await new Promise((r) => setTimeout(r, 3000));
  }
  fail("60 秒内没查到支付成功，请看截图");
})().catch((err) => fail(err.stack || String(err)));
