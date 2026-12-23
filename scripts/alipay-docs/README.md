# 支付宝文档抓取脚本

依赖 Playwright（`require('playwright')`）。opendocs 页面是 JS 渲染的。

- 先试 `curl https://opendocs.alipay.com/<栏目>/<ID>.md`，有就直接用。
- `node render.js <url> <out.txt>`：渲染一页，存正文 innerText。
- `node multi.js "<url>@@<out>" ...`：并发渲染多页（会滚动触发代码块渲染）。
- `node api.js "<url>@@<out>" ...`：新版 API 页，点开「展开所有属性」后存全文。
- `node tabs.js <url> <标签文字>...`：点击页面里的标签页（如「PC 端授权链接」），打印代码块。
- `node links.js <url> <out>`：存正文并附带页面上所有 opendocs 链接（找目录用）。
