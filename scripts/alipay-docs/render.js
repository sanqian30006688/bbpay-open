const { chromium } = require('playwright');
(async () => {
  const [,, url, out] = process.argv;
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(3000);
  const t = await p.evaluate(() => (document.querySelector('.markdown-body, article, main') || document.body).innerText);
  require('fs').writeFileSync(out, t);
  console.log(out, t.length);
  await b.close();
})();
