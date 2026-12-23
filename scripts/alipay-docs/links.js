const { chromium } = require('playwright');
(async () => {
  const [,, url, out] = process.argv;
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(3000);
  const t = await p.evaluate(() => document.body.innerText);
  const l = await p.evaluate(() => [...document.querySelectorAll('a')].map(a => a.innerText.trim().slice(0,40)+' | '+a.href).filter(s=>s.includes('opendocs')));
  require('fs').writeFileSync(out, t + '\n\n#LINKS\n' + [...new Set(l)].join('\n'));
  console.log(out, t.length);
  await b.close();
})();
