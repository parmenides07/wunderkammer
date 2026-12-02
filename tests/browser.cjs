// Professional regression checks. The independently tested personal viewer lives
// in zibaldone/tests/browser.cjs; the retired receipt-based personal UI is gone.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs/promises'), http = require('node:http');
const root = path.resolve(__dirname, '..');
const manifest = require('../manifest.json'), config = require('../site.config.json');
const model = require('../js/content').createContentModel(manifest, 'professional', config);
(async () => {
  let browser, server;
  const errors = [];
  try {
    // Branch Pages excludes authoring source with _config.yml. This server serves
    // only the same public tree and never imports the development server.
    assert.match(await fs.readFile(path.join(root, '_config.yml'), 'utf8'), /^  - zibaldone$/m);
    server = http.createServer(async (req, res) => {
      try {
        const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        if (/^\/(?:zibaldone|node_modules|tools|tests|_zibaldone)(?:\/|$)/.test(pathname) || pathname.split('/').some(p => p.startsWith('.'))) throw new Error();
        const file = path.join(root, pathname + (pathname.endsWith('/') ? 'index.html' : ''));
        const bytes = await fs.readFile(file);
        res.writeHead(200, { 'Content-Type': ({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.md':'text/plain','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf','.pdf':'application/pdf'})[path.extname(file)] || 'application/octet-stream' }); res.end(bytes);
      } catch { res.writeHead(404); res.end(); }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 900, hasTouch: width < 900 });
      const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
      const open = async slug => { await page.goto(base + '/#/' + slug); await page.waitForFunction(id => document.querySelector('.content')?.dataset.pageId === id, model.resolve(slug).id); };
      await page.goto(base + '/');
      assert.equal(await page.locator('main p').first().textContent(), 'The website is undergoing major changes and is severely outdated.');
      assert.equal(await page.locator('a').count(), 2);
      assert.equal(await page.locator('.content,#viewport,#editor-tools').count(), 0);
      const notice = await page.locator('main').boundingBox();
      assert.ok(Math.abs(notice.x + notice.width / 2 - width / 2) < 1);
      assert.ok(Math.abs(notice.y + notice.height / 2 - 450) < 1);
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)');
      assert.match(await page.evaluate(() => getComputedStyle(document.body).fontFamily), /^Baskerville/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.screenshot({ path: `/tmp/wunderkammer-entry-${width}.png` });
      await page.getByRole('link', { name: 'Enter anyway', exact: true }).focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('.content')?.dataset.pageId === 'home-professional');
      assert.equal(new URL(page.url()).pathname, '/work/');
      await page.reload(); await page.waitForFunction(() => document.querySelector('.content')?.dataset.pageId === 'home-professional');
      await page.goBack(); await page.waitForSelector('a[href="personal/"]');
      await page.getByRole('link', { name: 'visit personal site', exact: true }).click();
      await page.waitForFunction(() => document.documentElement.dataset.slug === 'home');
      assert.equal(new URL(page.url()).pathname, '/personal/');
      await page.goto(base + '/?from=cv#/projects/zion');
      await page.waitForFunction(id => document.querySelector('.content')?.dataset.pageId === id, model.resolve('projects/zion').id);
      assert.equal(new URL(page.url()).pathname, '/work/');
      assert.equal(new URL(page.url()).search, '?from=cv');
      assert.equal(new URL(page.url()).hash, '#/projects/zion');
      for (const entry of model.pages) {
        await open(entry.slug);
        assert.equal(await page.locator('.doc-header h2').textContent(), entry.title);
        assert.equal(await page.locator('#viewport,#editor-tools,#breadcrumbs').count(), 0);
        assert.equal(await page.locator('[data-group="archive"]').count(), 0);
      }
      await open('home'); await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.screenshot({ path: `/tmp/wunderkammer-professional-${width}.png` });
      if (width < 900) { await page.locator('#index-toggle').click(); await page.locator('#index-close').click(); assert.equal(await page.locator('#index-toggle').getAttribute('aria-expanded'), 'false'); }
      await open('about'); await page.goBack(); await page.waitForFunction(() => document.querySelector('.content')?.dataset.pageId === 'home-professional');
      await page.goForward(); await page.waitForFunction(() => document.querySelector('.content')?.dataset.pageId === 'about-professional');
      await page.goto(base + '/work/index.html#/home'); await page.waitForFunction(() => document.querySelector('.content')?.dataset.pageId === 'home-professional');
      // Old archive URL gets an explanation, never invented canvas content.
      await page.goto(base + '/personal/#/notes/philosophy/maximalist-soul-driver'); await page.waitForSelector('#notice:not([hidden])');
      assert.match(await page.locator('#notice').textContent(), /not been migrated/);
      await page.getByRole('link', { name: 'Open home', exact: true }).click(); await page.waitForFunction(() => document.documentElement.dataset.slug === 'home');
      assert.equal(new URL(page.url()).hash, '#/home');
      assert.equal(await page.locator('.content-text,.card-panel').count(), 0);
      await page.goto(base + '/personal/?edit5500#/home/art'); await page.waitForSelector('[data-id]');
      assert.deepEqual(await page.locator('#breadcrumbs li > :last-child').allTextContents(), ['home', 'art']);
      await page.reload(); await page.waitForSelector('.object');
      assert.equal(await page.locator('#editor-tools').count(), 0);
      const images = await page.locator('#world img').evaluateAll(nodes => Promise.all(nodes.map(n => n.decode().then(() => n.naturalWidth > 0)))); assert.ok(images.every(Boolean));
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await page.evaluate(() => [...document.fonts].some(font => font.family.replaceAll(/["']/g, '') === 'Xanh Mono' && font.status === 'loaded')));
      await page.screenshot({ path: `/tmp/wunderkammer-personal-${width}.png` });
      await context.close();
    }
    const noScript = await browser.newContext({ javaScriptEnabled: false });
    const notice = await noScript.newPage(); await notice.goto(base + '/');
    assert.equal(await notice.getByRole('link', { name: 'Enter anyway', exact: true }).getAttribute('href'), 'work/#/home');
    assert.equal(await notice.getByRole('link', { name: 'visit personal site', exact: true }).getAttribute('href'), 'personal/');
    await noScript.close();
    for (const url of ['/personal/client/editor.js','/personal/client/editor.css','/zibaldone/client/editor.js','/_zibaldone/api/publish','/_zibaldone/api/pages']) assert.equal((await fetch(base + url)).status,404);
    assert.deepEqual(errors, []);
    console.log(`Professional regression passed: minimal entry and both links, ${model.pages.length} pages at desktop/mobile, navigation/history, legacy redirects, isolated personal hash routes, fallback, assets and production exclusion.`);
  } finally { await browser?.close(); if (server) await new Promise(r => server.close(r)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
