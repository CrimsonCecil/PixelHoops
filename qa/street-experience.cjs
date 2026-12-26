// 本地真实引擎、独立浏览器和内存存档。
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port:0, host:'127.0.0.1', staticDir:path.resolve(__dirname,'..'),
    selfApi:true, dbFile:':memory:', turnSecret:'', turnHost:'' });
  const origin = 'http://127.0.0.1:' + server.port;
  const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || undefined });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport:{width:1440,height:810}, serviceWorkers:'block' });
    page.setDefaultTimeout(15000);
    await page.route('**/*', route => {
      const req = route.request();
      if (!['GET','HEAD'].includes(req.method()) || new URL(req.url()).origin !== origin) return route.abort();
      return route.continue();
    });
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    await page.addInitScript(() => localStorage.setItem('ph_autofs', 'off'));
    const click = s => page.locator(s).first().click();
    const go = q => page.goto(origin + '/?opening=0&form=0&' + q, { waitUntil:'domcontentloaded' });
    await go('mode=street-circuit');
    await page.waitForFunction(() => document.querySelector('iframe[hidden]')?.contentWindow?.PH?.T3?.T.on);
    const sim = await page.evaluate(() => {
      const state = JSON.stringify(PH.circuit.get()), G = document.querySelector('iframe[hidden]').contentWindow.PH.game.G;
      const off = new Set();
      for (let i = 0; i < 1450; i++) {
        PH.courtside.scene(1 / 24);
        off.add(G.off);
        if (G.stats.some(s => s.fga) && off.size === 2) break;
      }
      return { cpu:G.players.filter(p => p.ctrl === 'cpu').length, shot:G.stats.some(s => s.fga > 0),
        sides:off.size, isolated:!PH.T3.T.on && state === JSON.stringify(PH.circuit.get()) };
    });
    assert.deepEqual(sim, { cpu:6, shot:true, sides:2, isolated:true });
    await click('[data-draft-open]');
    for (let seat = 0; seat < 3; seat++) {
      await page.waitForSelector('#cc-draft-dialog[open]');
      if (await page.locator('[data-draft-skip]').count()) await click('[data-draft-skip]');
      const rect = await page.locator('#cc-draft-dialog').boundingBox();
      assert(rect.width >= 1439 && rect.height >= 809);
      assert.equal(await page.locator('[data-draft-card]').count(), 3);
      const key = await page.locator('[data-draft-card]').first().getAttribute('data-draft-card');
      await click('[data-draft-card]');
      if (!seat) {
        await click('[data-draft-compare]');
        const pack = await page.locator('[data-draft-card]').evaluateAll(ns => ns.map(n => n.dataset.draftCard));
        const compared = () => page.locator('#pc-head canvas').evaluateAll(ns => ns.map(n => n.dataset.face));
        assert.deepEqual(await compared(), pack.slice(0, 2));
        assert.equal(await page.locator('#pc-head [data-count]').count(), 0);
        await click('#pc-head [data-ref="1"]');
        await page.locator('#pc-head [data-column="0"]').selectOption(pack[2]);
        assert.deepEqual(await compared(), [pack[2], pack[1]]);
        assert.equal(await page.locator('#pc-head [data-ref="1"]').getAttribute('aria-pressed'), 'true');
        await click('[data-group="2"]');
        assert.match(await page.locator('#pc-scroll').innerText(), /跑扣/);
        await page.keyboard.press('Escape');
      }
      await click('[data-draft-sign]');
      assert.equal(await page.evaluate(i => PH.circuit.get().picks[i], seat), key);
      assert.equal(await page.locator('.cc-signed h2').innerText(), await page.evaluate(k => PH.game.ARCH[k].full, key));
      await click('[data-signed-next]');
    }
    assert.equal(await page.locator('#cc-draft-dialog[open]').count(), 0);
    await go('menu=train');
    await page.waitForSelector('#ma-list [data-ma-pick]');
    const pool = code => click('#ma-pool [data-pool="' + code + '"]');
    assert.equal(await page.locator('#ma-pool [data-pool="pro"]').getAttribute('aria-pressed'),'true');
    // 分页结果必须无遗漏、无重复。逐页验证所有卡片，不能只量第一屏。
    const inspectPages = active => page.evaluate(active => {
      const list = document.querySelector('#ma-list'), seen = new Set(), defects = [];
      const expected = new Set(PH.game.ROSTER.filter(k => !active || PH.history.active(PH.game.ARCH[k])));
      let pageNumber = 0;
      while (true) {
        if (+list.dataset.page !== pageNumber) return ['wrong page '+pageNumber];
        const tiles = list.querySelectorAll('[data-ma-pick]'), last = new Map();
        if (!tiles.length) return ['empty page '+pageNumber];
        for (const b of tiles) {
          const key = b.dataset.maPick, n = b.querySelector('.ma-tile-name b'), label = b.querySelector('.ma-tile-name');
          const box = b.getBoundingClientRect(), content = label.getBoundingClientRect(), previous = last.get(box.left);
          if (seen.has(key) || !expected.has(key)) return ['duplicate or unexpected '+key];
          seen.add(key);
          last.set(box.left,box.bottom);
          if ((previous != null && previous > box.top) || n.textContent !== PH.game.ARCH[key].full ||
              n.scrollWidth > n.clientWidth + 1 || content.top < box.top || content.bottom > box.bottom ||
              content.right > box.right) defects.push(key);
        }
        const next = list.querySelector('[data-step="1"]:enabled');
        if (!next) break;
        pageNumber++;
        next.click();
      }
      if (seen.size !== expected.size) defects.push('incomplete roster '+seen.size+'/'+expected.size);
      if (!active && seen.size > 550 && !pageNumber) defects.push('expected pagination');
      if (pageNumber) {
        list.querySelector('[data-step="-1"]').click();
        if (+list.dataset.page !== pageNumber-1) defects.push('previous page');
      }
      return defects;
    },active);
    for (const [width,height] of [[1280,720],[1920,1080],[1440,810]]) {
      await page.setViewportSize({ width, height });
      await pool('pro');
      assert.deepEqual(await inspectPages(true), [], 'active roster at width ' + width);
      await pool('all');
      assert.deepEqual(await inspectPages(false), [], 'full names and positions at width ' + width);
    }
    await page.locator('#ma-search').fill('amen');
    await click('[data-ma-pick=amen]');
    await click('[data-ma-side="1"]');
    await page.locator('#ma-search').fill('castle');
    await click('[data-ma-pick=castle]');
    await click('#ma-compare');
    assert.deepEqual(await page.locator('#pc-head canvas').evaluateAll(ns => ns.map(n => n.dataset.face)), ['castle','amen']);
    const era = page.locator('[data-compare-era]'), column = page.locator('#pc-head [data-column="1"]');
    await era.selectOption('1960 年代');
    assert(await column.evaluate(s => [...s.options].some(o => PH.game.ARCH[o.value]?.peakYear === 1965)));
    await page.locator('[data-compare-search]').fill('Reece Beekman');
    await column.selectOption('hbeekmre01');
    assert.equal(await column.inputValue(),'hbeekmre01');
    await page.locator('#pc-compare [data-ref="1"]').click();
    assert.equal(await column.inputValue(),'hbeekmre01');
    await page.locator('[data-compare-search]').fill('amen');
    await column.selectOption('amen');
    await page.keyboard.press('Escape');
    await click('[data-ma-side="0"]');
    await click('#ma-detail');
    const overview = await page.locator('#pd-page').innerText();
    assert.match(overview, /突破冲筐/);
    assert.match(overview, /89/);
    assert(!overview.includes('相对赛季基准'));
    await click('#pd-tab-attributes');
    await click('#pd-page [data-attr]:nth-child(2)');
    const attr = page.locator('#pd-page [data-tip]').first();
    await attr.hover();
    await page.waitForSelector('#pd-dialog .pd-tip:visible');
    await page.mouse.move(1,1);
    await attr.focus();
    assert.equal(await page.locator('#pd-dialog .pd-tip:visible').innerText(), await attr.getAttribute('data-tip'));
    await click('#pd-tab-career');
    assert(!/暂未收录|暂无生涯/.test(await page.locator('#pd-page').innerText()));
    assert(await page.locator('#pd-page tr').count() >= 3);
    await page.keyboard.press('Escape');
    const frames = await page.evaluate(() => {
      const hero = document.getElementById('hero');
      document.body.append(hero);
      hero.className = 'win-cue';
      const word = hero.querySelector('b'), caption = hero.querySelector('span'), spark = hero.querySelector('.hero-sparks i');
      const anim = hero.getAnimations({ subtree:true });
      return [110, 510, 750].map(ms => {
        for (const a of anim) { a.pause(); a.currentTime = ms; }
        return { spark:+getComputedStyle(spark).opacity, opacity:+getComputedStyle(word).opacity,
          scale:new DOMMatrix(getComputedStyle(word).transform).a, caption:+getComputedStyle(caption).opacity };
      });
    });
    assert(frames[0].spark > 0 && !frames[0].opacity);
    assert(frames[1].scale > 1 && !frames[1].caption);
    assert(frames[2].scale === 1 && frames[2].caption === 1);
    assert.deepEqual(errors, []);
    console.log('PASS 试赛攻防、三席选秀、签约、对比、属性提示、生涯和绝杀分段');
  } finally { await browser.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
