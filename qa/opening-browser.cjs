// 本机浏览器实际解码片头。所有网络请求限于临时测试服务器。
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port: 0, host: '127.0.0.1', dbFile: ':memory:', staticDir: path.resolve(__dirname, '..'),
    selfApi: true, turnSecret: '', turnHost: '' });
  const origin = 'http://127.0.0.1:' + server.port, errors = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, hasTouch: true });
    await ctx.addInitScript(() => { localStorage.setItem('ph_autofs', 'off'); });
    await ctx.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    const page = await ctx.newPage(), opening = page.locator('#opening'), video = opening.locator('video');
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(8500);
    let files = 0;
    page.on('request', r => { if (r.url().includes('/assets/opening')) files++; });
    const visit = async (q = '') => {
      await page.goto(origin + '/' + q + (q ? '&' : '?') + 'form=0');
      await page.waitForFunction(() => !!window.advanceTime && document.querySelector('#front-solo'));
    };
    const waitPlay = async () => {
      await opening.waitFor();
      await page.waitForFunction(() => document.querySelector('#opening video').currentTime > 0.12);
      const [width, height, duration, muted] = await video.evaluate(v => [v.videoWidth, v.videoHeight, v.duration, v.muted]);
      assert.equal(width, 960);
      assert.equal(height, 540);
      assert(Math.abs(duration - 60) < 0.1 && muted);
    };
    const done = async () => {
      await opening.waitFor({ state: 'hidden' });
      assert(await video.evaluate(v => v.paused && !v.hasAttribute('src') && !v.hasAttribute('poster')));
    };
    await visit(); await waitPlay();
    await page.locator('#opening-sound').tap();
    assert(await video.evaluate(v => !v.muted && !v.paused));
    await page.keyboard.press('Escape'); await done();
    const count = files;
    assert(count > 0);
    await visit(); await done();
    assert.equal(files, count, '同一标签页不重复加载');
    await page.locator('#front-solo').click();
    await visit('?opening=1'); await waitPlay();
    // 跨过章节切换点，逐段确认转场后仍能解码、推进并更新进度。
    for (const t of [6.4, 8.4, 18.9, 21.4, 28, 31, 34, 36, 43, 48, 55, 56.6, 58.6]) {
      await video.evaluate((v, t) => { v.currentTime = t; }, t);
      await page.waitForFunction(t => {
        const dialog = document.querySelector('#opening'), v = dialog.querySelector('video');
        const played = Number(dialog.style.getPropertyValue('--played'));
        return dialog.open && !v.seeking && !v.paused && v.readyState >= 2 && v.currentTime > t + 0.1 && played >= t / v.duration;
      }, t);
    }
    await video.evaluate(v => { v.currentTime = v.duration - 0.4; });
    await done();
    await page.setViewportSize({ width: 390, height: 844 });
    await visit('?opening=1'); await waitPlay();
    await page.locator('#opening-skip').tap(); await done();
    await page.setViewportSize({ width: 960, height: 540 });
    await visit('?opening=1'); await waitPlay(); await page.keyboard.press('Space'); await done();
    await visit('?opening=1'); await waitPlay();
    await page.evaluate(() => {
      const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: i === 0, value: i === 0 ? 1 : 0 }));
      Object.defineProperty(navigator, 'getGamepads', { value: () => [{ id: 'Test', index: 0, connected: true, mapping: 'standard', axes: [0,0,0,0], buttons }] });
    });
    await done();
    await page.evaluate(() => sessionStorage.removeItem('ph_opening'));
    const before = files;
    for (const q of ['?menu=t3&opening=1', '?debug', '?opening=0']) { await visit(q); await done(); }
    await page.emulateMedia({ reducedMotion: 'reduce' }); await visit(); await done();
    assert.equal(files, before, '直达、调试、关闭、减少动态效果均不取片头');
    await page.route('**/opening.mp4*', r => r.abort());
    await visit('?opening=1');
    await page.waitForFunction(() => sessionStorage.getItem('ph_opening') === '1');
    await done();
    await page.unroute('**/opening.mp4*');
    // 主动重播的首包延迟超过普通首访超时时间，仍应解码并收起加载提示。
    await page.route('**/opening.mp4*', async route => {
      await new Promise(resolve => setTimeout(resolve, 5500));
      await route.continue();
    }, {times:1});
    await page.goto(origin + '/?opening=1', {waitUntil:'domcontentloaded'});
    const buffer = page.locator('#opening-buffer');
    await buffer.waitFor(); await waitPlay(); await buffer.waitFor({state:'hidden'});
    await page.locator('#opening-skip').tap(); await done();
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.addInitScript(() => { sessionStorage.removeItem('ph_opening'); HTMLMediaElement.prototype.play = () => new Promise(() => {}); });
    await visit(); await opening.waitFor(); await done();
    await page.locator('#front-solo').click();
    assert.deepEqual(errors, []);
    console.log('PASS 60 秒片头分段解码、声音、键盘、触屏、手柄、自然片尾、重播、直达、减少动态、断网和卡住后返回首页');
  } finally { await browser?.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
