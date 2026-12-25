// 在真实 3V3 画面中只改变站防距离，核对投篮浮字、详细卡片和结算值。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port: 0, host: '127.0.0.1', dbFile: ':memory:', staticDir: path.resolve(__dirname, '..'),
    selfApi: true, turnSecret: '', turnHost: '' });
  const origin = 'http://127.0.0.1:' + server.port, errors = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    await page.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem('ph_autofs', 'off');
      let seed = 813;
      Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    });
    await page.goto(origin + '/?menu=t3');
    const step = ms => page.evaluate(ms => window.advanceTime(ms), ms);
    await step(17);
    await page.locator('[data-control3="team"]:visible').click();
    await page.evaluate(() => { document.getElementById('btn-fb').click(); PH.game.seed(27); });
    await page.getByTestId('btn-start').click();
    await page.evaluate(() => { if (PH.game.G.intro) PH.game.introEnd(); });
    await step(1040);
    // 固定攻防能力，确保只改站防距离就能覆盖从空位到 69% 以上的严重干扰。
    await page.evaluate(() => {
      const [sh, , , df] = PH.game.G.players;
      sh.r = { ...sh.r, mid: .35 };
      df.r = { ...df.r, def: .99 };
    });
    const scenarios = [['severe', .76, '严重干扰'], ['medium', 1.49, '中等干扰'], ['light', 2.28, '轻微干扰'], ['open', 3.2, '空位']];
    for (const [name, gap, label] of scenarios) {
      const pct = await page.evaluate(gap => {
        const { G, _qa, _dbg } = PH.game, sh = G.players[0], df = G.players[3];
        Object.assign(G, { phase: 'live', needClear: false, off: 0, fouls: false, shotClock: 19, floats: [], chk: null, banner: null });
        for (const p of G.players) Object.assign(p, { hasBall: p === sh, action: null, stun: 0, z: 0, vx: 0, vy: 0, vz: 0, stance: false });
        Object.assign(G.ball, { state: 'held', dead: false, holder: sh.id, shot: null });
        Object.assign(sh, { x: 3, y: PH.render.HOOP.y - 4, z: .41, opp: df, face: Math.atan2(4, -3), hc: 0, stam: 100 });
        Object.assign(df, { x: sh.x - .6 * gap, y: sh.y + .8 * gap, face: Math.atan2(-4, 3), opp: sh });
        sh.action = { type: 'shot', v: 'set', V: _qa.SV.set, pts: 2, released: false, t: .3, ideal: .3, relT: .3, relAt: .3, btn: 'a1', jumped: true, zmax: .46 };
        _dbg.releaseShot(sh, .32, 'shot');
        return Math.round(G.lastShot.effectiveContest * 100);
      }, gap);
      await step(160);
      const sub = page.locator('.sfb:visible span'), card = page.locator('#shotcard:visible .sc-r').filter({ hasText: /^干扰/ }).locator('b');
      assert.equal(await sub.innerText(), label);
      assert.equal(await card.innerText(), pct + '% · ' + label);
      const [floatColor, cardColor] = await page.evaluate(() => {
        const row = Array.from(document.querySelectorAll('#shotcard .sc-r')).find(el => el.textContent.startsWith('干扰'));
        const sub = Array.from(document.querySelectorAll('.sfb span')).find(el => el.getClientRects().length);
        return [sub, row.querySelector('b')].map(el => getComputedStyle(el).color);
      });
      assert(floatColor && floatColor === cardColor);
      console.log(gap + 'm', pct + '%', label);
      if (process.env.PH_CONTROL_SHOTS) {
        fs.mkdirSync(process.env.PH_CONTROL_SHOTS, { recursive: true });
        await page.screenshot({ path: path.join(process.env.PH_CONTROL_SHOTS, 'contest-' + name + '.png') });
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
