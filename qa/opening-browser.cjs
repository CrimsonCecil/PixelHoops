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
    await ctx.addInitScript(() => {
      localStorage.setItem('ph_autofs', 'off');
      // 隔离本机正在使用的手柄，后面的用例单独注入跳过按键。
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [] });
      const play = HTMLMediaElement.prototype.play;
      window.starts = [];
      HTMLMediaElement.prototype.play = function () {
        if (this.closest('#opening')) {
          starts.push(this.muted);
          if (location.search.includes('blockStart') && starts.length === 1) return Promise.reject(new DOMException('', 'NotAllowedError'));
        }
        return play.call(this);
      };
    });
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
    const sound = page.locator('#opening-sound'), start = page.locator('#opening-start');
    const ready = async () => {
      await page.waitForFunction(() => !document.querySelector('#opening-start').hidden || document.querySelector('#opening video').currentTime > .12);
      const blocked = await start.isVisible();
      if (blocked) await start.tap();
      return blocked;
    };
    const waitPlay = async (savedMute = false, volume = 0.5) => {
      await opening.waitFor();
      const blocked = await ready();
      await page.waitForFunction(() => document.querySelector('#opening video').currentTime > 0.12);
      const [width, height, duration, muted] = await video.evaluate(v => [v.videoWidth, v.videoHeight, v.duration, v.muted]);
      assert.equal(width, 960);
      assert.equal(height, 540);
      assert(Math.abs(duration - 48) < 0.1);
      assert.equal(await sound.textContent(), muted ? '开启声音' : '静音');
      assert.deepEqual(await page.evaluate(() => starts), blocked ? [savedMute, savedMute] : [savedMute]);
      assert.equal(muted, savedMute);
      assert(Math.abs(await video.evaluate(v => v.volume) - volume) < 1e-6);
      assert.equal(await page.evaluate(() => localStorage.getItem('ph_opening_muted')), savedMute ? '1' : null);
    };
    const done = async () => {
      await opening.waitFor({ state: 'hidden' });
      assert(await video.evaluate(v => v.paused && !v.hasAttribute('src') && !v.hasAttribute('poster')));
    };
    await visit(); await waitPlay();
    assert(await video.evaluate(v => !v.muted && !v.paused));
    await sound.tap();
    assert(await video.evaluate(v => v.muted && !v.paused));
    assert.equal(await page.evaluate(() => PH.audio.MIX.master), 0.8);
    await page.keyboard.press('Escape'); await done();
    const count = files;
    assert(count > 0);
    await visit(); await done();
    assert.equal(files, count, '同一标签页不重复加载');
    await page.locator('#btn-qvol').click();
    await page.locator('#qv-range').fill('20');
    await visit('?opening=1'); await waitPlay(true, 0.2);
    await sound.focus(); await page.keyboard.press('Enter');
    assert(await video.evaluate(v => !v.muted && !v.paused));
    await page.locator('#opening-skip').tap(); await done();
    assert.equal(await page.locator('#qv-range').inputValue(), '20');
    await page.locator('#btn-qvol').click();
    await page.locator('#qv-mute').click();
    await visit('?opening=1'); await ready(); await page.waitForFunction(() => document.querySelector('#opening video').currentTime > 0.12);
    assert(await page.evaluate(() => starts.length && starts.every(Boolean)));
    assert.equal(await sound.textContent(), '仅本次片头开声');
    await sound.tap(); assert(await video.evaluate(v => !v.muted && !v.paused));
    await page.locator('#opening-skip').tap(); await done();
    assert.equal(await page.locator('#qv-range').inputValue(), '0');
    await page.locator('#btn-qvol').click(); await page.locator('#qv-mute').click();
    assert.equal(await page.locator('#qv-range').inputValue(), '20');
    await page.locator('#qv-range').fill('50');
    // 拦截有声首播时不再偷偷改为静音。超过首访超时时间仍应停在第一帧。
    await page.evaluate(() => sessionStorage.removeItem('ph_opening'));
    await visit('?blockStart'); await start.waitFor();
    assert.equal(await start.textContent(), '有声播放片头');
    await page.waitForTimeout(5200);
    assert(await video.evaluate(v => v.paused && !v.muted && v.currentTime === 0));
    assert.deepEqual(await page.evaluate(() => starts), [false]);
    assert.equal(await page.evaluate(() => localStorage.getItem('ph_opening_muted')), null);
    await page.touchscreen.tap(40, 60);
    await page.waitForFunction(() => document.querySelector('#opening video').currentTime > .15);
    assert.deepEqual(await page.evaluate(() => starts), [false, false]);
    assert(await video.evaluate(v => !v.muted && !v.paused));
    await page.locator('#opening-skip').tap(); await done();
    await visit('?opening=1&blockStart'); await start.waitFor();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#opening video').currentTime > .15);
    assert(await video.evaluate(v => !v.muted));
    await page.keyboard.press('Escape'); await done();
    await visit('?opening=1&blockStart'); await start.waitFor();
    await sound.tap();
    await page.waitForFunction(() => document.querySelector('#opening video').currentTime > .15);
    assert.deepEqual(await page.evaluate(() => starts), [false, true]);
    assert.equal(await page.evaluate(() => localStorage.getItem('ph_opening_muted')), '1');
    await page.locator('#opening-skip').tap(); await done();
    await visit('?opening=1&blockStart'); await start.waitFor();
    assert.equal(await start.textContent(), '静音播放片头');
    await sound.tap();
    await page.waitForFunction(() => document.querySelector('#opening video').currentTime > .15);
    assert.deepEqual(await page.evaluate(() => starts), [true, false]);
    assert.equal(await page.evaluate(() => localStorage.getItem('ph_opening_muted')), null);
    await page.locator('#opening-skip').tap(); await done();
    await visit('?opening=1&blockStart'); await start.waitFor();
    await page.locator('#opening-skip').tap(); await done();
    assert.deepEqual(await page.evaluate(() => starts), [false]);
    await page.locator('#front-solo').click();
    await visit('?opening=1'); await waitPlay();
    // 跨过章节切换点，逐段确认转场后仍能解码、推进并更新进度。
    for (const t of [2.9, 4.5, 6, 9.4, 10.6, 11.5, 12.9, 15.5, 21, 25, 28, 32.5, 36.2, 40, 43, 44.8, 46.2]) {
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
    await page.waitForFunction(() => !document.querySelector('#opening-start').hidden || sessionStorage.getItem('ph_opening') === '1');
    if (await start.isVisible()) await start.tap();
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
    await page.waitForFunction(() => !document.querySelector('#opening-start').hidden || !document.querySelector('#opening-buffer').hidden);
    const resumed = await start.isVisible();
    if (resumed) await start.tap();
    await buffer.waitFor(); await page.waitForFunction(() => document.querySelector('#opening video').currentTime > .12);
    assert.deepEqual(await page.evaluate(() => starts), resumed ? [false, false] : [false]); await buffer.waitFor({state:'hidden'});
    await page.locator('#opening-skip').tap(); await done();
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.addInitScript(() => { sessionStorage.removeItem('ph_opening'); HTMLMediaElement.prototype.play = () => new Promise(() => {}); });
    await visit(); await opening.waitFor(); await done();
    await page.locator('#front-solo').click();
    assert.deepEqual(errors, []);
    console.log('PASS 48 秒片头分段解码、声音、键盘、触屏、手柄、自然片尾、重播、直达、减少动态、断网和卡住后返回首页');
  } finally { await browser?.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
