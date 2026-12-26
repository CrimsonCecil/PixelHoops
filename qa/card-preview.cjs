// 本地浏览器验收选秀人物、3V3 半身卡和详情页。读帧只在测试里做。
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({ port:0, host:'127.0.0.1', staticDir:path.resolve(__dirname,'..'),
    selfApi:true, dbFile:':memory:', turnSecret:'', turnHost:'' });
  const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || undefined });
  try {
    const page = await browser.newPage({ viewport:{ width:1440, height:900 }, serviceWorkers:'block' });
    const origin = 'http://127.0.0.1:' + server.port, errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
    await page.addInitScript(() => localStorage.setItem('ph_autofs','off'));
    const shot = async name => {
      if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'preview-'+name+'.png')});
    };
    await page.goto(origin+'/?mode=manager&form=0&opening=0',{ waitUntil:'domcontentloaded' });
    const opened = n => page.waitForFunction(n => document.querySelectorAll('.mg-card[data-state=open]').length===n,n);
    const paints = () => page.locator('[data-gm-figure]').evaluateAll(cvs => cvs.map(c =>
      c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v>0)));
    // 等滚动和可见性观察器完成，再分别统计每块画布的实际重绘。
    const draws = selector => page.evaluate(async selector => {
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      const canvases = [...document.querySelectorAll(selector)], counts = canvases.map(() => 0);
      const render = PH.render, original = render.playerShow;
      render.playerShow = function (cv, ...args) {
        const i = canvases.indexOf(cv);
        if (i >= 0) counts[i]++;
        return original.call(this, cv, ...args);
      };
      try { await new Promise(done => setTimeout(done, 650)); }
      finally { render.playerShow = original; }
      return counts;
    }, selector);
    await page.waitForSelector('[data-reveal="0"]');
    assert.deepEqual(await paints(),[false,false,false],'封卡不绘制球员');
    await page.locator('[data-reveal="0"]').click();
    await opened(1);
    assert.deepEqual(await paints(),[true,false,false], '只画已揭晓的球员');
    const detail = page.locator('.mg-card[data-state=open] [data-detail]').first();
    await detail.click();
    assert.equal(await page.locator('#pd-dialog [data-compare]').isVisible(), false);
    await page.locator('#pd-dialog [data-motion]').click();
    await page.waitForFunction(() => document.querySelector('#pd-portrait').height>288);
    await shot('detail');
    const attr = page.locator('#pd-dialog .pd-key-stat').first();
    assert.equal(await attr.evaluate(b=>getComputedStyle(b.querySelector('span'),'::after').content.includes('?')),false);
    await attr.click();
    await page.locator('#pd-dialog .pd-tip').waitFor({state:'visible'});
    for (const [width,height] of [[320,568],[390,844],[640,360],[768,1024],[820,1180],[1080,1920]]) {
      await page.setViewportSize({width,height});
      await page.locator('#pd-dialog [data-motion]').click();
      if (width >= 820) {
        await page.waitForFunction(() => document.querySelector('#pd-portrait').height > 400);
        const margins = await page.locator('#pd-portrait').evaluate(c => {
          const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
          const row = c.width*4;
          return [Math.floor(data.findIndex(v=>v>0)/row), c.height-1-Math.floor(data.findLastIndex(v=>v>0)/row)];
        });
        assert(margins.every(n=>n>0 && n<80),'竖屏需显示完整头顶和脚底');
      }
      if (width === 390 || width === 820) await shot('detail-'+width);
    }
    await page.setViewportSize({width:1440,height:900});
    await page.keyboard.press('Escape');
    const compare = page.locator('#pd-dialog [data-compare]');
    const compared = () => page.locator('#pc-compare[open] .pc-star canvas').evaluateAll(cs=>cs.map(c=>c.dataset.face));
    const pack = await page.locator('[data-gm-figure]').evaluateAll(cs=>cs.map(c=>c.dataset.gmFigure));
    await page.evaluate(() => {
      document.querySelector('[data-reveal=all]').click();
      document.querySelector('.mg-card[data-state=open] [data-detail]').click();
    });
    assert.equal(await compare.isVisible(),false,'翻牌进行中不提前开放对比');
    await opened(2);
    await compare.evaluate(b => b.click());
    assert.deepEqual(await compared(),pack.slice(0,2),'只对比已经翻正的两张卡');
    await opened(3);
    await page.locator('#pc-compare [data-exit]').click();
    await compare.click();
    assert.deepEqual(await compared(),pack.slice(0,2),'全开后仍只显示两人');
    await page.locator('#pc-head [data-column="1"]').selectOption(pack[2]);
    assert.deepEqual(await compared(),[pack[0],pack[2]],'不关闭详情即可换入新翻开的球员');
    assert.deepEqual(await draws('#pd-portrait'),[0],'对比遮挡时暂停详情动画');
    await page.locator('#pc-compare [data-exit]').click();
    assert((await draws('#pd-portrait'))[0]>0,'退出对比后恢复详情动画');
    await page.keyboard.press('Escape');
    assert.deepEqual(await paints(),[true,true,true]);
    await shot('draft');
    await page.setViewportSize({width:390,height:844});
    const cards = '[data-gm-figure]';
    await page.locator('#menu').evaluate(menu=>menu.scrollTop=0);
    const top = await draws(cards);
    assert(top[0]>0 && top[2]===0,'视口外的末张卡不重绘');
    await page.locator(cards).last().evaluate(c=>c.scrollIntoView({block:'center'}));
    const bottom = await draws(cards);
    assert(bottom[0]===0 && bottom[2]>0,'滚动后仅播放移入视口的卡');
    await page.setViewportSize({width:1440,height:900});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('.mg-card [data-card]').first().click();
    await page.waitForSelector('[data-reveal="0"]');
    assert.deepEqual(await paints(),[false,false,false],'封卡不绘制球员');
    await page.locator('[data-reveal="0"]').click();
    await opened(1);
    assert.deepEqual(await paints(),[true,false,false],'低动态模式不提前绘制封卡');
    await page.locator('[data-reveal=all]').click();
    await opened(3);
    assert.deepEqual(await paints(),[true,true,true]);
    await detail.click();
    assert.equal(await page.locator('#pd-dialog [data-compare]').isVisible(),true);
    assert.equal(await page.locator('#pd-dialog [data-motion]').isVisible(),false);
    await page.keyboard.press('Escape');
    await page.locator('#manager-board [data-act=back]').click();
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.deepEqual(await draws(cards),[0,0,0],'离开经理人后不再绘制');
    await page.goto(origin+'/?mode=street-circuit&form=0&opening=0',{waitUntil:'domcontentloaded'});
    await page.locator('[data-draft-open]').click();
    await page.locator('#cc-draft-dialog[open]').waitFor();
    assert.equal(await page.locator('[data-draft-face]').count(),3);
    await page.locator('[data-draft-skip]').click();
    assert.deepEqual((await draws('[data-draft-face]')).map(n=>n>0),[true,true,true],'跳过开包后人物均可播放');
    await shot('circuit');
    await page.locator('[data-draft-card]').first().click();
    await page.locator('[data-draft-sign]').click();
    assert.deepEqual(await draws('[data-draft-face]'),[0,0,0],'签约遮挡时停止绘制选秀人物');
    await page.locator('[data-signed-next]').click();
    await page.locator('[data-draft-card]:enabled').first().waitFor();
    assert.deepEqual((await draws('[data-draft-face]')).map(n=>n>0),[true,true,true],'下一席正常翻牌恢复人物动画');
    const result = await page.evaluate(() => {
      const G = PH.game, R = PH.render, failures = [];
      const before = JSON.stringify([R.cam,R.CAMV,R.W,R.H]);
      let frames = 0;
      for (const [w,h,angle,full] of [[128,116,.2,false],[256,288,-.092,false],[256,372,-.06,false],[256,432,-.06,false],[180,208,.12,true]]) {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d',{willReadFrequently:true}), draw = ctx.drawImage.bind(ctx);
        let crop;
        ctx.drawImage = (image,...args) => { crop = args.slice(0,4).join(','); draw(image,...args); };
        for (const key of ['curry','ad','lebron','shaq','wemby','yao','nurkic']) {
          let still;
          for (const move of [null,'clap','point','shrug','shimmy','flex','night','wag','crown','watch','shush','cool','chest']) {
            for (const t of [.24,.46,.83]) {
              R.playerShow(c,G.ARCH[key],0,R.cardPose(move,t,1.48,full),angle,full?1.12:0,!full);
              if (!still) still = crop;
              const pixels = ctx.getImageData(0,0,w,h).data;
              const top = Math.floor(pixels.findIndex(v=>v>0)/(4*w));
              const cutFeet = (full || h===432) && pixels.subarray((h-1)*w*4).some(v=>v>0);
              if (!crop || crop!==still || top<1 || top>h*.22 || cutFeet) failures.push({key,w,h,move,t,top,cutFeet,crop,still});
              frames++;
            }
          }
        }
      }
      return {frames,failures:failures.slice(0,5),camera:before===JSON.stringify([R.cam,R.CAMV,R.W,R.H])};
    });
    assert.deepEqual(result.failures, []);
    assert(result.camera,'预览不改变比赛镜头');
    assert.deepEqual(errors, []);
    console.log('PASS 经理人逐卡对比、竖屏全身、窄屏动作、离屏暂停、低动态和街区选秀。固定取景与脚底检查',result.frames,'帧。');
  } finally { await browser.close(); await server.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
