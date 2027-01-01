// 球员详情的倾向页按比赛引擎原有分组与权重逐项核对，覆盖鼠标、键盘和触屏。
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async () => {
  const online = process.env.PH_GUANGZHOU === '1';
  const { startServer } = await import('../tencent/server.mjs');
  const server = online ? null : await startServer({ port:0, host:'127.0.0.1', staticDir:path.resolve(__dirname,'..'),
    selfApi:true, dbFile:':memory:', turnSecret:'', turnHost:'' });
  const origin = online ? 'https://106.52.182.254' : 'http://127.0.0.1:' + server.port;
  const errors = [];
  let browser;
  try {
    browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || undefined });
    for (const hasTouch of [false, true]) {
      const sizes = hasTouch ? [[390,844],[320,568],[844,390]] : [[1440,810],[2560,1080]];
      const page = await browser.newPage({ hasTouch, viewport:{width:sizes[0][0],height:sizes[0][1]}, serviceWorkers:'block', reducedMotion:'reduce' });
      page.setDefaultTimeout(online ? 60000 : 10000);
      page.on('pageerror', e => errors.push(e.message));
      await page.routeWebSocket('**/*', s => s.close());
      await page.route('**/*', r => new URL(r.request().url()).origin === origin && ['GET','HEAD'].includes(r.request().method()) ? r.continue() : r.abort());
      await page.addInitScript(touch => {
        localStorage.setItem('ph_autofs','off');
        if (touch) return;
        const pad = { index:0, connected:true, id:'Test controller', mapping:'standard', axes:[0,0,0,0],
          buttons:Array.from({length:17}, () => ({pressed:false,value:0})) };
        Object.defineProperty(navigator, 'getGamepads', {value:() => [pad]});
      }, hasTouch);
      const click = selector => hasTouch ? page.locator(selector).tap() : page.locator(selector).click();
      await page.goto(origin + '/?form=0&opening=0', {waitUntil:'domcontentloaded'});
      await click('[data-testid=home-train]');
      const panel = page.locator('#pd-page');
      let previous;
      for (const key of ['curry','harden','peterson','jokic','y1996CHI_jordan']) {
        await page.locator('#ma-search').fill(key === 'y1996CHI_jordan' ? '' : key);
        if (key === 'y1996CHI_jordan') await click('#ma-pool [data-pool=classic]');
        await click('[data-ma-pick="' + key + '"]');
        await click('#ma-detail');
        await click('#pd-tab-attributes');
        if (hasTouch) await click('#pd-tab-tendencies');
        else await page.keyboard.press('ArrowRight');
        assert.equal(await panel.getAttribute('aria-labelledby'), 'pd-tab-tendencies');
        assert.equal(await page.locator('#pd-tab-tendencies').getAttribute('aria-selected'), 'true');
        const { name, groups, skill } = await page.evaluate(k => {
          const g = PH.game, a = g.ARCH[k], p = g.playProfile(a);
          return {name:a.full, skill:Math.round(100*g.stripSkill({arch:a,r:a})), groups:g.playGroups.map(([group,rows]) => [group,rows.map(([id,label]) => [id,label,Math.round(p[id]*100)])])};
        }, key);
        assert.equal(await page.locator('#pd-name').innerText(), name);
        assert.match(await panel.innerText(), /权重.*不代表命中率/);
        assert.doesNotMatch(await panel.innerText(), /%|NaN|undefined/);
        const shown = await panel.locator('.pd-tendencies section').evaluateAll(sections => sections.map(s =>
          [s.querySelector('h4').textContent, [...s.querySelectorAll('dd')].map(d => [d.dataset.tendency,d.previousElementSibling.textContent,Number(d.textContent)])]));
        assert.ok(shown.length && shown.every(([,rows]) => rows.length && rows.every(([,,v]) => v>=0 && v<=100)));
        assert.deepEqual(shown, groups);
        assert.match(await panel.innerText(), /造进攻犯规/);
        if (key==='y1996CHI_jordan') assert.match(await panel.innerText(), /无样本，默认 50/);
        assert.equal(Number(await panel.locator('[data-strip-skill]').textContent()),skill);
        if(key==='harden'||key==='peterson')assert.equal(skill,key==='harden'?96:88);
        assert.notDeepEqual(shown, previous, '换人后倾向应更新');
        previous = shown;
        if (key === 'curry') for (const [width,height] of sizes) {
          await page.setViewportSize({width,height});
          await page.evaluate(() => document.fonts.ready);
          const bad = await page.locator('.pd-tabs,.pd-tabs button,#pd-page,.pd-tendencies section,.pd-tendencies dd').evaluateAll(nodes =>
            nodes.filter(n => n.scrollWidth > n.clientWidth+1 || n.tagName==='DD' && !n.querySelector('i').clientWidth).map(n => n.outerHTML.slice(0,90)));
          assert.deepEqual(bad, [], '横向溢出或权重条不可见，窗口宽度 ' + width);
          if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'tendencies-'+width+'.png')});
        }
        await panel.locator('[data-strip-skill]').scrollIntoViewIfNeeded();
        if (key==='harden' && process.env.PH_SHOTS) {
          await page.screenshot({path:path.join(process.env.PH_SHOTS,'swipe-harden-'+(hasTouch?'touch':'desktop')+'.png')});
        }
        if (hasTouch) await click('#pd-tab-badges');
        else await page.evaluate(async () => {
          const rb = navigator.getGamepads()[0].buttons[5];
          rb.pressed = true; await new Promise(requestAnimationFrame);
          rb.pressed = false; await new Promise(requestAnimationFrame);
        });
        assert.equal(await panel.getAttribute('aria-labelledby'), 'pd-tab-badges');
        assert.equal(await panel.evaluate(n => n.scrollTop), 0);
        await click('.pd-back');
      }
      if (!hasTouch) {
        await page.setViewportSize({width:1440,height:900});
        await page.evaluate(()=>{
          PH.history.season('2019TOR');
          PH.playerDetail.show(PH.game.ARCH.y2019TOR_hlowryky01,0,'球员详情',null);
        });
        await click('#pd-tab-tendencies');
        assert.equal(await panel.locator('[data-tendency=takeCharge]').innerText(),'97');
        assert.match(await panel.innerText(),/累计 193 次 .*16923 分钟/);
        await panel.locator('.pd-note').last().scrollIntoViewIfNeeded();
        if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'lowry.png')});
      }
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('PASS 球员倾向分组、权重、换人、键盘及手柄切页、桌面和触屏横竖屏布局');
  } finally { await browser?.close(); await server?.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
