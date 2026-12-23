const { chromium } = require('playwright');
(async () => {
  const [,, url, ...labels] = process.argv;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 3000 } });
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(2000);
  for (const l of labels) {
    const els = await p.getByText(l, { exact: true }).all();
    for (const e of els) { try { await e.scrollIntoViewIfNeeded(); await e.click({timeout:3000}); await p.waitForTimeout(1500);
      const t = await p.evaluate(() => [...document.querySelectorAll('ne-card[data-card-name="codeblock"]')].map(x=>x.innerText.replace(/^\d+$/gm,'').replace(/\n{2,}/g,'\n')).filter(s=>s.trim().length>5));
      console.log('### '+l+'\n'+t.join('\n=====\n')); } catch(err){ console.log('ERR',l,err.message.slice(0,80)); } }
  }
  await b.close();
})();
