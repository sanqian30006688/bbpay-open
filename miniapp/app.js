// 从网站的二维码 / 按钮打开时，订单号在启动参数 query.no 里（付款页的页面参数里也有一份）
App({
  launchQuery: {},
  onLaunch(options) {
    this.launchQuery = (options && options.query) || {};
  },
  onShow(options) {
    if (options && options.query) this.launchQuery = options.query;
  },
});
