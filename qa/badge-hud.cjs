// node qa/badge-hud.cjs，设 PH_GUANGZHOU=1 可对正式服执行只读检查。
const { chromium } = require('playwright'),
  assert = require('node:assert/strict'),
  path = require('node:path');
(async () => {
  const online = process.env.PH_GUANGZHOU === '1',
    server = online
      ? null
      : await (
          await import(path.resolve(__dirname, '..') + '/tencent/server.mjs')
        ).startServer({
          host: '127.0.0.1',
          port: 0,
          selfApi: true,
          staticDir: path.resolve(__dirname, '..'),
          dbFile: ':memory:',
        });
  const origin = online ? 'https://106.52.182.254' : 'http://127.0.0.1:' + server.port;
  const browser = await chromium.launch({ args: ['--mute-audio'], executablePath: process.env.CHROME_PATH });
  try {
    for (const mode of ['manager', 'touch', 'duel', 't3', 't5']) {
      const page = await browser.newPage({
        viewport: { width: 1366, height: 768 },
        hasTouch: mode === 'touch',
        serviceWorkers: 'block',
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.setDefaultTimeout(online ? 60000 : 10000);
      await page.routeWebSocket('**/*', (ws) => ws.close());
      await page.route('**/*', (r) =>
        new URL(r.request().url()).origin === origin && ['GET', 'HEAD'].includes(r.request().method())
          ? r.continue()
          : r.abort()
      );
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'getGamepads', { value: () => [] });
        localStorage.setItem('ph_autofs', 'off');
        localStorage.setItem(
          'ph_manager_v1',
          JSON.stringify({
            team: ['curry', 'giannis', 'sengun'],
            reserves: [],
            pack: null,
            wins: [],
            losses: 0,
            last: null,
            coachId: 6,
            exhibitions: 0,
            plan: { attack: 'auto', defense: 'auto', core: -1 },
          })
        );
      });
      const mgr = ['manager', 'touch'].includes(mode);
      await page.goto(origin + '/?' + (mgr ? 'mode=manager' : 'menu=' + mode) + '&form=0&opening=0', {
        waitUntil: 'domcontentloaded',
      });
      await page
        .locator(mgr ? '[data-act=start]' : '#btn-start')
        .first()
        .click();
      await page.waitForFunction(
        () => PH.game.G.players?.length >= 2 && document.querySelector('#stage :is(#hud,#hud5):not(.hidden)')
      );
      const api = await page.evaluate(async () => {
        const { G } = PH.game;
        if (G.intro) PH.game.introEnd();
        window.advanceTime(17);
        await document.fonts.ready;
        // 固定比赛，仅推进 HUD 帧。直接写入提示事件，避免其他球员随机触发。
        PH.game.tick = PH.T3.tick = PH.T5.tick = () => {};
        return [G.mode, window.__API_BASE__, (await (await fetch('/api/health')).json()).ok];
      });
      assert.deepEqual(api, [mgr ? 't3' : mode === 'duel' ? 'cpu' : mode, origin, true]);
      for (const [width, height] of [
        [1366, 768],
        [844, 390],
        [568, 320],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        for (const n of [3, 6]) {
          await page.evaluate((n) => {
            const { G } = PH.game,
              opponent = G.players.findIndex((p) => p.tm === 1);
            G.time += 3;
            G.bpops = ['clamps', 'cs', 'dimer', 'bully', 'limitless', 'pick'].map((key, i) => ({
              pid: i < n ? 0 : Math.max(1, opponent),
              key,
              name: ['外线铁锁', '接球投篮', '十美分', '霸凌者', '无限射程', '铜墙铁壁'][i],
              tier: (i % 4) + 1,
              t0: G.time,
            }));
            G.spops =
              n === 6
                ? [
                    { pid: 0, k: 'pts', n: 2, t0: G.time },
                    { pid: 0, k: 'ast', n: 1, t0: G.time },
                  ]
                : [];
            for (let i = 0; i < 11; i++) window.advanceTime(17);
          }, n);
          await page.waitForTimeout(270);
          if (mode === 'manager' && process.env.PH_BADGE_SHOTS) {
            await page.screenshot({ path: path.join(process.env.PH_BADGE_SHOTS, 'manager-' + width + '-' + n + '.png') });
          }
          const result = await page.evaluate(() => {
            const box = (e) => e.getBoundingClientRect(),
              stage = box(document.querySelector('#stage'));
            const chips = [...document.querySelectorAll('.bchip')],
              issues = [];
            const obstacles = [...document.querySelectorAll('.pcard,.scoreboard,.spop,#topbtns,#topbtns5,#gm-live')];
            const overlaps = (a, b) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
            for (const chip of chips) {
              const parts = [chip, ...chip.querySelectorAll('.btab')];
              for (const el of parts) {
                const r = box(el);
                if (!r.width || !r.height) continue;
                if (
                  r.left < stage.left - 1 ||
                  r.top < stage.top - 1 ||
                  r.right > stage.right + 1 ||
                  r.bottom > stage.bottom + 1
                )
                  issues.push('outside ' + el.textContent);
                for (const other of obstacles)
                  if (overlaps(r, box(other))) issues.push(el.textContent + ' vs ' + (other.id || other.textContent));
              }
              obstacles.push(...parts);
            }
            return { issues, widths: chips.map((c) => box(c.querySelector('.bhex')).width) };
          });
          const label = [mode, width, n].join('/');
          assert.equal(result.widths.length, 6, label);
          assert.ok(
            result.widths.every((w) => w > 0),
            label
          );
          if (width === 1366)
            assert.ok(
              result.widths.every((w) => w > 56 && w < 58),
              label
            );
          assert.deepEqual(result.issues, [], label + ' ' + result.issues);
        }
      }
      const fade = await page.evaluate(() =>
        [1.95, 2.25, 2.45].map((age) => {
          const { G } = PH.game;
          G.time = G.bpops[0].t0 + age;
          window.advanceTime(17);
          const el = document.querySelector('.bchip');
          return el ? +getComputedStyle(el).opacity : null;
        })
      );
      assert.ok(fade[0] === 1 && Math.abs(fade[1] - 0.5) < 0.01 && fade[2] === null, mode + ' ' + JSON.stringify(fade));
      assert.deepEqual(errors, []);
      console.log('PASS', mode, origin, '4 sizes, 3+3 and 6 badges, fade', fade);
      await page.close();
    }
  } finally {
    await browser.close();
    await server?.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
