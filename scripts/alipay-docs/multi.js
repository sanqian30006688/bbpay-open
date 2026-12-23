const { chromium } = require('playwright');
(async () => {
  const pairs = process.argv.slice(2);
  const b = await chromium.launch();
  await Promise.all(pairs.map(async pr => {
    const [url, out] = pr.split('@@');
    const p = await b.newPage();
    try {
      await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
      await p.waitForTimeout(2500);
      const cards = await p.$$('ne-card[data-card-name="codeblock"]');
      for (const c of cards) { try { await c.scrollIntoViewIfNeeded({timeout:2000}); await p.waitForTimeout(200);} catch(e){} }
      const t = await p.evaluate(() => (document.querySelector('.markdown-body, article') || document.body).innerText);
      require('fs').writeFileSync(out, t);
      console.log(out, t.length);
    } catch (e) { console.log('ERR', url, e.message.slice(0,100)); }
    await p.close();
  }));
  await b.close();
})();
