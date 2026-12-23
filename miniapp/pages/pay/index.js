import { createTrade, getOrder } from "../../api";

/**
 * 付款页：查订单 → 点付款 → 静默拿授权码（auth_base，不弹框）→ 网站下单拿 trade_no
 * → my.tradePay 拉起收银台 → 回到网站 确认结果。开通 / 续费以支付宝异步通知为准。
 */
Page({
  data: { no: "", loading: true, order: null, error: "", paying: false, done: false },

  onLoad(query) {
    const no = (query && query.no) || getApp().launchQuery.no || "";
    this.setData({ no });
    this.load();
  },

  async load() {
    if (!this.data.no) {
      this.setData({ loading: false, error: "没有订单号，请从网站的付款页扫码进入" });
      return;
    }
    this.setData({ loading: true, error: "" });
    try {
      const order = await getOrder(this.data.no);
      this.setData({ order, done: order.status === "paid" });
    } catch (msg) {
      this.setData({ error: String(msg) });
    }
    this.setData({ loading: false });
  },

  pay() {
    if (this.data.paying) return;
    this.setData({ paying: true, error: "" });
    my.getAuthCode({
      scopes: "auth_base",
      success: async ({ authCode }) => {
        try {
          const { trade_no: tradeNO } = await createTrade(this.data.no, authCode);
          my.tradePay({
            tradeNO,
            success: (r) => this.afterPay(r.resultCode),
            fail: () => this.setData({ paying: false, error: "没能打开收银台，请再试一次" }),
          });
        } catch (msg) {
          this.setData({ paying: false, error: String(msg) });
        }
      },
      fail: () => this.setData({ paying: false, error: "没能获取支付宝账号，请再试一次" }),
    });
  },

  // 9000 成功；8000 / 6004 结果未知，要查；6001 用户取消
  async afterPay(code) {
    if (code === "6001") {
      this.setData({ paying: false });
      return;
    }
    if (code !== "9000" && code !== "8000" && code !== "6004") {
      this.setData({ paying: false, error: `付款没有完成（${code}），可以再试一次` });
      return;
    }
    for (let i = 0; i < 8; i++) {
      try {
        const order = await getOrder(this.data.no);
        if (order.status === "paid") {
          this.setData({ order, done: true, paying: false });
          return;
        }
      } catch (e) { /* 再查一次 */ }
      await new Promise((r) => setTimeout(r, 1500));
    }
    this.setData({ paying: false, error: "付款结果还在确认中，稍后回到网站 刷新一下就好" });
  },

  exit() {
    my.exitMiniProgram();
  },
});
