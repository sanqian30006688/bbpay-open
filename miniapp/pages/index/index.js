import { SUPPORT_EMAIL } from "../../config";

// 首页：介绍 + 手动输入订单号（一般用户从网站扫码直接进付款页，不经过这里）
Page({
  data: { no: "", error: "", supportEmail: SUPPORT_EMAIL },
  onInput(e) {
    this.setData({ no: (e.detail.value || "").trim(), error: "" });
  },
  goPay() {
    const no = this.data.no;
    if (!/^SUB[A-Za-z0-9]{1,61}$/.test(no)) {
      this.setData({ error: "订单号以 SUB 开头，在网站付款页上可以看到" });
      return;
    }
    my.navigateTo({ url: `/pages/pay/index?no=${no}` });
  },
});
