const { chromium } = require('playwright');
(async () => {
  const pairs = process.argv.slice(2);
  const b = await chromium.launch();
  for (const pr of pairs) {
    const [url, out] = pr.split('@@');
    const p = await b.newPage();
    try {
      try { await p.goto(url, { waitUntil: 'networkidle', timeout: 60000 }); } catch(e) {}
      try { await p.getByText('业务请求参数').first().waitFor({timeout:30000}); } catch(e) { console.log('nowait', url); }
      await p.waitForTimeout(2000);
      for (let i=0;i<3;i++){ const ex = await p.getByText('展开所有属性').all(); for (const e of ex) { try { await e.click({timeout:2000}); await p.waitForTimeout(500);} catch(e){} } }
      const t = await p.evaluate(() => document.body.innerText);
      require('fs').writeFileSync(out, t);
      console.log(out, t.length);
    } catch (e) { console.log('ERR', url, e.message.slice(0,100)); }
    await p.close();
  }
  await b.close();
})();
