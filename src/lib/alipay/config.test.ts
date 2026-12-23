import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

// config.ts 带 import "server-only"，要在 react-server 条件下单独起一个进程读
function readBilling(env: Record<string, string>) {
  const url = new URL("./config.ts", import.meta.url).href;
  const script = `import(${JSON.stringify(url)}).then((m) => console.log(JSON.stringify(m.readBillingAlipayConfig())))`;
  const out = execFileSync(process.execPath, ["--conditions=react-server", "--experimental-strip-types", "--no-warnings", "-e", script], {
    env: { PATH: process.env.PATH ?? "", NODE_ENV: "production", ...env },
  });
  return JSON.parse(out.toString());
}

const SANDBOX_MAIN = {
  ALIPAY_ENV: "sandbox", ALIPAY_APP_ID: "9021000000000000", ALIPAY_PRIVATE_KEY: "MIIEvQIBADANBgkqhkiG9w0BAQEFAASC",
  ALIPAY_PUBLIC_KEY: "pub", ALIPAY_NOTIFY_URL: "https://bbpay.example/api/alipay/notify",
};
const BILLING = { BILLING_ALIPAY_APP_ID: "2021000000000001", BILLING_ALIPAY_PRIVATE_KEY: "MIIEvQIBADANBgkqhkiG9w0BAQEFAASC", BILLING_ALIPAY_PUBLIC_KEY: "billpub" };

test("月费应用总是走正式网关，即使 ALIPAY_* 是沙箱", () => {
  const c = readBilling({ ...SANDBOX_MAIN, ...BILLING, BILLING_ALIPAY_GATEWAY_URL: "http://localhost:1/gateway.do" });
  assert.equal(c.env, "production");
  assert.equal(c.gateway, "https://openapi.alipay.com/gateway.do");
  assert.equal(c.appId, "2021000000000001");
  assert.equal(c.alipayPublicKey, "billpub");
  assert.equal(c.notifyUrl, "https://bbpay.example/api/alipay/notify");
});

test("没配月费应用时返回 null（沿用 ALIPAY_*）", () => {
  assert.equal(readBilling(SANDBOX_MAIN), null);
});

function readLive(env: Record<string, string>) {
  const url = new URL("./config.ts", import.meta.url).href;
  const script = `import(${JSON.stringify(url)}).then((m) => console.log(JSON.stringify({ live: m.readLiveAlipayConfig(), bad: m.invalidAppIdEnvs() })))`;
  const out = execFileSync(process.execPath, ["--conditions=react-server", "--experimental-strip-types", "--no-warnings", "-e", script], {
    env: { PATH: process.env.PATH ?? "", NODE_ENV: "production", ...env },
    stdio: ["ignore", "pipe", "ignore"],
  });
  return JSON.parse(out.toString());
}

test("正式应用 APPID 粘错（混进公钥）时按未配置处理，health 能列出来", () => {
  const live = { ALIPAY_LIVE_PRIVATE_KEY: "MIIEvQIBADANBgkqhkiG9w0BAQEFAASC", ALIPAY_LIVE_PUBLIC_KEY: "livepub" };
  const bad = readLive({ ...SANDBOX_MAIN, ...live, ALIPAY_LIVE_APP_ID: "MIIBIjANBgkqhkiG2021000000000099w0BAQEFAAOCAQ8AMIIBCgKCAQEA" });
  assert.equal(bad.live, null);
  assert.deepEqual(bad.bad, ["ALIPAY_LIVE_APP_ID"]);
  const ok = readLive({ ...SANDBOX_MAIN, ...live, ALIPAY_LIVE_APP_ID: " 2021000000000099\n" });
  assert.equal(ok.live.appId, "2021000000000099");
  assert.deepEqual(ok.bad, []);
});
