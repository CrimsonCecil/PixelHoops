// 结算表里的姓名、头像和统计格都应打开该场的球员卡，返回时保留表格状态。
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port: 0, host: '127.0.0.1', staticDir: path.resolve(__dirname, '..'),
    selfApi: true, dbFile: ':memory:', turnSecret: '', turnHost: '' });
  const origin = 'http://127.0.0.1:' + server.port;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
    for (const mode of ['cpu', '2p', 'king', 't3', 't5', 'manager']) {
      const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
      const errors = [];
      page.on('pageerror', e => { errors.push(e.message); console.error(e.stack); });
      page.setDefaultTimeout(7500);
      await page.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
      await page.addInitScript(() => {
        localStorage.setItem('ph_autofs', 'off');
        localStorage.setItem('ph_manager_v1', JSON.stringify({ team: ['curry','giannis','sengun'], reserves: ['naw','yao'],
          pack: null, coachId: 6, wins: [], losses: 0, plan: { core: -1, attack: 'auto', defense: 'auto' }, last: null, exhibitions: 0 }));
      });
      await page.goto(origin + '/?opening=0&form=0' + (mode === 'manager' ? '&mode=manager' : ''), { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#pc-compare', { state: 'attached' });
      await page.evaluate(() => { PH.game.seed(27); advanceTime(0); });
      if (mode === 'manager') await page.click('[data-act=start]');
      else {
        await page.getByTestId('home-solo').click();
        await page.getByTestId('solo-' + (['cpu', '2p'].includes(mode) ? '1v1' : mode)).click();
        if (mode === '2p') await page.getByTestId('mode-2p').click();
        if (mode === 't3') {
          await page.click('#ma-pool [data-pool=classic]');
          await page.click('[data-ma-pick=y1996CHI_jordan]');
        } else if (mode === 't5') {
          await page.click('button[data-conf=classic]');
          await page.click('[data-ma-pick="1996CHI"]');
          await page.click('[data-ma-side="1"]');
          await page.click('[data-ma-pick="2001LAL"]');
        }
        await page.getByTestId('btn-start').click();
        if (mode === 'king') await page.getByTestId('king-go').click();
      }
      await page.evaluate(() => { if (PH.game.G.intro) PH.game.introEnd(); advanceTime(4100); });
      const table = page.locator(mode === 't5' ? '#o5-box' : '#over-stats');
      const players = table.locator('[data-bx-player]');
      if (mode === 'manager') {
        await page.click('#gm-stats');
        assert.equal(await players.count(), 0);
        await page.click('#gm-stats-close');
        await page.click('#gm-change');
        await page.click('#gm-break [data-mb-slot="1"]');
        await page.click('#gm-break [data-mb-reserve=yao]');
        await page.click('#gm-break [data-act=resume]');
        await page.evaluate(() => {
          for (let i = 0; i < 100 && PH.T3.T.manager.rotation.pending; i++) {
            PH.managerCutin.skip();
            advanceTime(1000);
          }
          PH.managerCutin.skip();
        });
        assert.equal(await page.evaluate(() => PH.game.G.players[1].arch.key), 'yao');
      }
      if (mode === 't5') {
        await page.evaluate(() => PH.box5.open('box0'));
        assert.equal(await page.locator('#b5-body [data-bx-player]').count(), 0);
        await page.evaluate(() => PH.box5.close());
      }
      await page.evaluate(mode => {
        const g = PH.game.G;
        if (mode === 't3') { g.stats[2].pts = 17; g.score[0] = 17; }
        Object.assign(mode === 't5' ? PH.T5.T : g, { phase:'over', phaseT:3, winner:0 });
        advanceTime(20);
      }, mode);
      await players.first().waitFor();
      if (process.env.PH_SHOTS) await page.screenshot({ path: path.join(process.env.PH_SHOTS, mode + '-table.png') });
      const dialog = page.locator('#pd-dialog');
      const verify = async (key, side) => {
        await dialog.waitFor();
        assert.equal(await dialog.getAttribute('data-side'), String(side));
        assert.equal(await page.innerText('#pd-name'), await page.evaluate(k => PH.game.ARCH[k].full, key));
        assert.equal(await page.innerText('#pd-back-label'), '返回赛后数据');
        if (process.env.PH_SHOTS) await page.screenshot({ path: path.join(process.env.PH_SHOTS, mode + '-' + key + '.png') });
      };
      const back = async (key, esc = false) => {
        if (esc) await page.keyboard.press('Escape');
        else await dialog.locator('.pd-back').click();
        await dialog.waitFor({ state: 'hidden' });
        await page.waitForFunction(k => document.activeElement?.dataset.bxPlayer === k, key);
      };
      if (['cpu', '2p', 'king'].includes(mode)) {
        assert.equal(await players.count(), 2);
        const key = await page.evaluate(() => PH.game.G.players[1].arch.key);
        await players.nth(1).click();
        await verify(key, 1);
        await back(key, true);
        for (const activation of ['Enter', 'Space']) {
          await page.keyboard.press(activation);
          await page.evaluate(() => advanceTime(20));
          await verify(key, 1);
          await back(key);
        }
      } else if (mode === 't5') {
        const bench = table.locator('tr.bn').first();
        const key = await bench.locator('button').getAttribute('data-bx-player');
        assert.ok(await page.evaluate(k => PH.T5.T.tm[0].ros.some(r => r.key === k && r.slot < 0), key));
        await bench.locator('.b5n').click();
        await verify(key, 0);
        await back(key);
        await table.locator('tr.tot td').first().click();
        assert.ok(await dialog.isHidden());
        await page.click('[data-o5=pass1]');
        await table.locator('tr.on').filter({ has: page.locator('[data-bx-player=y2001LAL_shaq]') }).locator('td').nth(2).click();
        await verify('y2001LAL_shaq', 1);
        await dialog.locator('[data-compare]').click();
        await page.locator('#pc-compare').waitFor();
        const pair = await page.locator('#pc-head canvas').evaluateAll(list => list.map(c => c.dataset.face));
        assert.equal(pair.length, 2);
        assert.equal(pair[0], 'y2001LAL_shaq');
        assert.ok(pair[1].startsWith('y1996CHI_'));
        await page.keyboard.press('Escape');
        await page.locator('#pc-compare').waitFor({ state: 'hidden' });
        assert.ok(await dialog.isVisible());
        await back('y2001LAL_shaq', true);
        assert.ok(await page.getByTestId('b5-pass-1').isVisible());
        await page.click('[data-o5=cmp]');
        assert.equal(await players.count(), 0);
      } else {
        assert.equal(await players.count(), mode === 'manager' ? 7 : 6);
        if (mode === 't3') {
          const key = await page.evaluate(() => PH.game.G.players[2].arch.key);
          await table.locator('.b3f').first().click();
          await verify(key, 0);
          await back(key);
          await page.click('[data-bv="11cat"]');
          await page.click('[data-bo=adv]');
          await page.setViewportSize({width:390, height:844});
          const wrap = page.locator('#over .bx-wrap');
          const offset = await wrap.evaluate(el => { el.scrollLeft = 120; return el.scrollLeft; });
          assert.ok(offset > 0);
          if (process.env.PH_SHOTS) await page.screenshot({ path: path.join(process.env.PH_SHOTS, mode + '-mobile.png') });
          const jordan = 'y1996CHI_jordan';
          await table.locator('[data-bx-player="' + jordan + '"] .b3f').tap();
          await verify(jordan, 0);
          assert.match(await page.innerText('#pd-bio'), /1995–96/);
          await back(jordan);
          assert.equal(await wrap.evaluate(el => el.scrollLeft), offset);
          assert.equal(await table.getAttribute('data-b3-view'), '11cat');
          await page.setViewportSize({width:1366, height:768});
        } else {
          // 换下的球员和新上场的人不能串卡。
          for (const [id, key] of [[1, 'yao'], [6, 'giannis']]) {
            await page.getByTestId('b3-row-' + id).locator('[data-stat=PTS]').click();
            await verify(key, 0);
            await back(key);
          }
        }
        await table.locator('.b3s td').first().click();
        assert.ok(await dialog.isHidden());
        await page.click('[data-bv=totals]');
        assert.equal(await players.count(), 0);
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log('PASS', mode);
    }
  } finally { await browser?.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
