import { API_BASE } from "./config";

/** 调网站的接口。成功 resolve data，失败 reject 一句给人看的话。 */
export function call(path, { method = "GET", data } = {}) {
  return new Promise((resolve, reject) => {
    my.request({
      url: `${API_BASE}${path}`,
      method,
      data: data ? JSON.stringify(data) : undefined,
      headers: { "content-type": "application/json" },
      dataType: "json",
      timeout: 15000,
      success(res) {
        if (res.status >= 200 && res.status < 300) resolve(res.data);
        else reject((res.data && res.data.error) || "服务器出错了，请稍后再试");
      },
      fail() {
        reject("网络不太好，请稍后再试");
      },
    });
  });
}

export function getOrder(no) {
  return call(`/api/billing/mini/order?no=${encodeURIComponent(no)}`);
}

export function createTrade(no, authCode) {
  return call("/api/billing/mini/pay", { method: "POST", data: { no, auth_code: authCode } });
}
