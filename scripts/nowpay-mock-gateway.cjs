// 本地开发用：即刻收模拟网关（即刻收没有沙箱）。
// 用法：node scripts/nowpay-mock-gateway.cjs，然后 NOWPAY_ENABLED=1 ALIPAY_GATEWAY_URL=http://127.0.0.1:3999/gateway.do npm run dev
// /__set?id=np_xxx&status=ENABLED 模拟创作者在支付宝里设置完价格；/__log 看收到的调用。purchase.create 会直接给买家加 20 次。
const http = require("http");
const state = { products: {}, quota: {}, consumes: {}, busyOnce: new Set() };
const log = [];
function handle(method, biz) {
  const P = state.products[biz.out_product_id] ??= { status: "NOT_CONFIGURED" };
  switch (method) {
    case "alipay.aipay.nowpay.charge.query":
      return { code: "10000", msg: "Success", capability_status: P.status, billing_mode: P.mode, quota_unit: P.unit,
        charging_options: P.status === "NOT_CONFIGURED" ? [] : [
          { sku_id: "S1", plan_id: "PI1", display_name: "20次包", billing_mode: "QUANTITY", price: "9.90", currency: "CNY", price_version: 1, entitlement_rule: "QUOTA", quota_unit: "COUNT", quota_amount: 20 },
          { sku_id: "S2", plan_id: "PI2", display_name: "100次包", billing_mode: "QUANTITY", price: "39.00", currency: "CNY", price_version: 1, entitlement_rule: "QUOTA", quota_unit: "COUNT", quota_amount: 100 }],
        ...(P.status !== "NOT_CONFIGURED" && P.status !== "CONFIGURING" ? { management_url: "alipays://platformapi/startapp?appId=2021000000000077&page=manage" } : {}) };
    case "alipay.aipay.nowpay.charge.initialize":
      if (P.status !== "NOT_CONFIGURED" && P.status !== "CONFIGURING") return { code: "40004", msg: "Business Failed", sub_code: "NOW_PAY_ALREADY_CONFIGURED", sub_msg: "已配置" };
      P.status = "CONFIGURING"; P.mode = biz.pricing_mode_list[0].billing_mode; P.unit = biz.pricing_mode_list[0].quota_unit;
      return { code: "10000", msg: "Success", configuration_url: "alipays://platformapi/startapp?appId=2021000000000077&page=config", configuration_qr_code: "https://mobilecodec.alipay.com/show.htm?code=MOCK" };
    case "alipay.aipay.nowpay.charge.modify":
      { const to = biz.action === "ENABLE" ? "ENABLED" : "DISABLED"; const changed = P.status !== to; P.status = to;
        return { code: "10000", msg: "Success", capability_status: to, changed }; }
    case "alipay.aipay.nowpay.quota.query":
      { const q = state.quota[biz.external_buyer_id] ?? { total: 0, used: 0 };
        return { code: "10000", msg: "Success", quota_unit: "COUNT", total: q.total, used: q.used, remaining: q.total - q.used, as_of_time: "2026-11-01 22:00:00" }; }
    case "alipay.aipay.nowpay.purchase.create":
      // 模拟「买了 20 次」
      { const q = state.quota[biz.external_buyer_id] ??= { total: 0, used: 0 }; q.total += 20;
        return { code: "10000", msg: "Success", purchase_url: "alipays://platformapi/startapp?appId=2021000000000066&page=order", purchase_qr_code: "https://mobilecodec.alipay.com/show.htm?code=BUY", expire_time: "2026-11-01 23:00:00" }; }
    case "alipay.aipay.nowpay.purchase.consult":
      return { code: "10000", msg: "Success", decision: "PURCHASE_REQUIRED", capability_status: P.status, purchase_url: "alipays://x", purchase_qr_code: "https://mobilecodec.alipay.com/show.htm?code=C", charging_options: [] };
    case "alipay.aipay.nowpay.quota.verify":
      { if (biz.consume_reason === "BUSY" && !state.busyOnce.has(biz.out_request_no)) { state.busyOnce.add(biz.out_request_no); return { code: "20000", msg: "Service Currently Unavailable", sub_code: "isp.unknow-error" }; }
        if (state.consumes[biz.out_request_no]) return state.consumes[biz.out_request_no];
        const q = state.quota[biz.external_buyer_id] ?? { total: 0, used: 0 };
        if (q.total - q.used < biz.amount) return { code: "40004", msg: "Business Failed", sub_code: "NOW_PAY_QUOTA_INSUFFICIENT", sub_msg: "额度不足" };
        q.used += biz.amount;
        const r = { code: "10000", msg: "Success", consume_status: "SUCCEEDED", consume_order_id: "CO" + Object.keys(state.consumes).length, consume_reason: biz.consume_reason, quota_unit: "COUNT", consumed: biz.amount, remaining: q.total - q.used, update_time: "2026-11-01 22:00:00" };
        state.consumes[biz.out_request_no] = r; return r; }
    case "alipay.aipay.nowpay.quota.refresh":
      return state.consumes[biz.out_request_no] ?? { code: "40004", msg: "Business Failed", sub_code: "CONSUME_REQUEST_NOT_FOUND", sub_msg: "not found" };
  }
  return { code: "40004", sub_code: "UNKNOWN_METHOD" };
}
http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/__log") { res.end(JSON.stringify(log, null, 1)); return; }
    if (u.pathname === "/__set") { const id = u.searchParams.get("id"); state.products[id] = { ...(state.products[id] ?? {}), status: u.searchParams.get("status") }; res.end("ok"); return; }
    const params = Object.fromEntries(new URLSearchParams(body));
    const method = u.searchParams.get("method") || params.method;
    const biz = JSON.parse(params.biz_content || u.searchParams.get("biz_content") || "{}");
    const out = handle(method, biz);
    log.push({ method, biz, out: out.code + " " + (out.sub_code ?? out.consume_status ?? out.capability_status ?? "") });
    res.setHeader("content-type", "application/json;charset=utf-8");
    res.end(JSON.stringify({ [method.replaceAll(".", "_") + "_response"]: out, sign: "MOCK" }));
  });
}).listen(3999, () => console.log("mock gateway :3999"));
