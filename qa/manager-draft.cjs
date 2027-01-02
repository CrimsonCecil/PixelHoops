// 只读本机内存服。确认经理人选秀和赛后补强共用开卡规则、九宫格能力和评分色阶。
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({port:0, host:'127.0.0.1', staticDir:path.resolve(__dirname,'..'),
    selfApi:true, dbFile:':memory:', turnSecret:'', turnHost:''});
  const browser = await chromium.launch({args:['--mute-audio'],executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin = 'http://127.0.0.1:'+server.port, errors = [];
    const page = await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block'});
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
    page.on('pageerror',e=>errors.push(e.stack));
    page.setDefaultTimeout(6500);
    const click = s => page.locator(s).first().click();
    const opened = n => page.waitForFunction(n=>document.querySelectorAll('.mg-card[data-state=open]').length===n,n);
    const state = () => page.evaluate(()=>PH.manager.get());
    const shot = async name => {
      if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'draft-'+name+'.png')});
    };
    async function layout(width,height) {
      await page.setViewportSize({width,height});
      const result = await page.evaluate(()=>{
        const menu = document.querySelector('#menu'), cards = [...menu.querySelectorAll('.mg-card')];
        const overflowing = [...menu.querySelectorAll('.mg-stats>span,.mg-stats,.md-name,.mg-card,.mg-bench,.md-top,.mg-acts,.md-five,.md-market-line,.md-reserves,.mg-bench button>span')]
          .filter(el=>el.clientWidth && el.scrollWidth > el.clientWidth+1).map(el=>el.className);
        return { horizontal:menu.scrollWidth>innerWidth+1, overflowing, count:cards.length,
          bottom:Math.max(...cards.map(el=>el.getBoundingClientRect().bottom)) };
      });
      assert.equal(result.horizontal,false,`${width}×${height} 横向溢出`);
      assert.deepEqual(result.overflowing,[],`${width}×${height} 卡内溢出 ${result.overflowing}`);
      assert.equal(result.count,3);
      if (width>=1000 && height>=720) assert.ok(result.bottom<=height,`${width}×${height} 签约按钮不可见`);
    }
    async function stats() {
      const bad = await page.evaluate(()=>{
        const bad = [], game = PH.game;
        for (const card of document.querySelectorAll('.mg-card[data-state=open]')) {
          const a = game.ARCH[card.querySelector('[data-card]').dataset.card];
          const attrs = [...card.querySelectorAll('[data-attr]')];
          if (new Set(attrs.map(el=>el.dataset.attr)).size!==9 || new Set(attrs.map(el=>el.offsetTop)).size!==3) bad.push(a.key);
          if (!card.querySelector('.md-face').classList.contains(PH.vcl(a.ovr))) bad.push(a.ovr);
          for (const el of attrs) {
            const f = el.dataset.attr, v = Math.round(f==='pac'?game.t5.passTend({arch:a}).accuracy*100:a[f]*99);
            if (+el.querySelector('b').textContent!==v || !el.classList.contains(PH.vcl(v)) ||
                getComputedStyle(el.querySelector('b')).color!==getComputedStyle(el).borderLeftColor) bad.push([a.key,f,v]);
          }
        }
        return bad;
      });
      assert.deepEqual(bad,[]);
    }
    await page.goto(origin+'/?mode=manager&opening=0&form=0',{waitUntil:'domcontentloaded'});
    async function flipFirst() {
      await page.waitForSelector('[data-reveal="0"]');
      assert.equal(await page.locator('.mg-card[data-state=sealed]').count(),3);
      await click('[data-reveal="0"]'); await opened(1);
    }
    async function checkPack(name) {
      await page.waitForSelector('[data-reveal="2"]');
      await page.mouse.move(0,0);
      await page.waitForTimeout(900);
      const sealed = '.mg-card[data-state=sealed]';
      assert.equal(await page.locator(sealed).count(),3,'停留后仍应全部封卡');
      assert.equal(await page.locator(sealed+' .md-face[inert]').count(),3);
      const glow = () => page.locator('.md-back').evaluateAll(bs=>bs.map(b=>+getComputedStyle(b,'::after').opacity>0));
      assert.deepEqual(await glow(),[false,false,false]);
      await shot(name+'-sealed');
      const second = page.locator('[data-reveal="1"]');
      await second.hover();
      await page.waitForTimeout(300);
      assert.deepEqual(await glow(),[false,true,false]);
      assert.ok(await second.evaluate(b=>{
        const style=getComputedStyle(b), face=b.closest('.mg-card').querySelector('.md-face');
        const grade=PH.vcl(PH.game.ARCH[face.querySelector('[data-card]').dataset.card].ovr);
        const tint=grade==='rating-purple'?'--purple-edge':'--rating';
        return style.getPropertyValue('--glint').trim()===getComputedStyle(face).getPropertyValue(tint).trim();
      }));
      await shot(name+'-hover');
      await page.mouse.move(0,0);
      await page.waitForFunction(()=>[...document.querySelectorAll('.mg-card[data-state=sealed] .md-back')]
        .every(b=>Number(getComputedStyle(b,'::after').opacity)===0));
      assert.deepEqual(await glow(),[false,false,false]);
      assert.equal(await page.locator(sealed).count(),3);
    }
    await checkPack('draft');
    await flipFirst();
    const start = await state();
    await layout(1280,720);
    assert.equal(await page.locator('.mg-card[data-state=sealed] [data-card]:disabled').count(),2);
    assert.equal(await page.locator('.mg-card[data-state=sealed] [data-detail]:disabled').count(),2);
    await shot('first');
    await layout(390,844); await shot('first-small'); await layout(1280,720);
    assert.equal(await page.locator('.md-back').evaluateAll(bs=>bs.some(b=>/[?？]/.test(b.textContent))),false);
    await click('.mg-card [data-detail]'); await page.waitForSelector('#pd-dialog[open]');
    await page.keyboard.press('Escape'); await page.waitForSelector('#pd-dialog[open]',{state:'hidden'});
    await opened(1);
    // 在第三张牌的转场中打开第一张详情。翻面完成前不能对比，完成后仅能对比已翻的两张。
    assert.ok(await page.evaluate(()=>{
      document.querySelector('[data-reveal="2"]').click();
      document.querySelector('.mg-card [data-detail]').click();
      return document.querySelector('#pd-dialog[open] [data-compare]').hidden;
    }));
    await opened(2);
    await click('#pd-dialog [data-compare]');
    assert.deepEqual(await page.locator('#pc-compare[open] [data-face]').evaluateAll(cs=>cs.map(c=>c.dataset.face)),
      [start.pack[0],start.pack[2]]);
    await click('#pc-compare [data-exit]');
    await page.keyboard.press('Escape'); await page.waitForSelector('#pd-dialog[open]',{state:'hidden'});
    assert.equal(await page.evaluate(()=>PH.managerDraft.opened(PH.manager.get().pack[1])),false);
    await click('[data-reveal="all"]'); await opened(3);
    assert.equal(await page.locator('#manager-board .pf:disabled').count(),0,'全开后不可停留在已禁用按钮上');
    assert.equal(await page.locator('#manager-board .pf[data-detail]').count(),1,'全开后先查看详情，避免误签');
    await page.keyboard.press('Enter'); await page.waitForSelector('#pd-dialog[open]');
    await page.keyboard.press('Escape'); await page.waitForSelector('#pd-dialog[open]',{state:'hidden'});
    assert.deepEqual(await state(),start,'翻牌不能更换或重抽球员');
    await stats();
    for (const [w,h] of [[1280,720],[1440,900],[1920,1080],[844,390],[740,1024],[390,844],[320,600]]) {
      await layout(w,h); await shot(w);
    }
    await layout(1440,900);
    await click('[data-card]'); await flipFirst();
    assert.deepEqual((await state()).team,[start.pack[0]]);
    await stats();
    await click('[data-card]'); await flipFirst(); await stats();
    await click('[data-card]');
    assert.equal((await state()).pack,null);
    await click('[data-hire]');
    // 本机测试存档造出冠军包，不调用游戏外接口。
    await page.evaluate(()=>{
      const m=PH.manager;
      for (let i=0;i<5;i++) {
        m.begin(); m.finish(0,[21,9]);
        if (i<4) m.choose(null);
      }
      PH.managerView.open();
    });
    await click('[data-act=bonus]');
    await checkPack('reward');
    await flipFirst();
    // 翻牌中选择已有球员，换人界面重建时不应让刚刚点开的卡翻回背面。
    await page.evaluate(()=>{
      document.querySelector('[data-reveal="1"]').click();
      document.querySelector('[data-card]').click();
    });
    await opened(2);
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-out]',{state:'detached'});
    await opened(2);
    await click('[data-reveal=all]'); await opened(3);
    await stats();
    assert.ok(await page.locator('.md-prism').count()>0,'高评分球星应有专属光效');
    await shot('champion'); await click('[data-card]'); await opened(3);
    await click('[data-out="2"]'); await opened(3);
    for (const [w,h] of [[1440,900],[1280,720],[844,390],[390,844],[320,600]]) await layout(w,h);
    await layout(1440,900); await shot('replace');
    await page.emulateMedia({reducedMotion:'reduce'});
    const market = await state(), signing = market.pack[0];
    assert.match(await page.locator('.md-market-line h3').textContent(),/转替补/);
    await click('[data-act=swap]');
    assert.deepEqual((await state()).reserves,[market.team[2]]);
    const filler = await page.evaluate(r=>PH.game.ROSTER.filter(k=>
      ![...r.team,...r.pack,...PH.manager.opponent(r).keys].includes(k))
      .sort((a,b)=>PH.game.ARCH[b].name.length-PH.game.ARCH[a].name.length).slice(0,2),market);
    for (const n of [1,2,0]) {
      const reserves = filler.slice(0,n);
      await page.evaluate(r=>{
        localStorage.setItem(PH.manager.key,JSON.stringify(r));
        PH.managerView.open();
        document.getElementById('menu').scrollTop=0;
      },{...market,reserves});
      await click('[data-act=bonus]');
      await flipFirst();
      assert.equal(await page.locator('.md-reserves button').count(),n);
      assert.equal(await page.locator('[data-act=skip]').count(),+(n===2));
      assert.equal(await page.locator('[data-act=swap]').count(),0);
      const before = await state();
      await click('[data-card]');
      assert.equal(await page.locator('[data-out]').count(),n===2?5:4);
      assert.equal(await page.locator('[data-act=swap]').count(),+(n<2));
      if (n<2) {
        assert.equal(await page.locator('[data-out=reserve][aria-pressed=true]').count(),1);
        await click('[data-out="1"]');
        assert.match(await page.locator('.md-market-line h3').textContent(),/转替补/);
        if (!n) await click('[data-out=reserve]');
      } else {
        await click('[data-out="4"]');
        assert.match(await page.locator('.md-market-line h3').textContent(),/离队/);
        await click('[data-act=reselect]'); await opened(1);
        assert.equal(await page.locator('[data-act=skip]').count(),1);
        await click('[data-card]'); await click('[data-out="4"]');
      }
      assert.deepEqual(await state(),before,'确认前只预览，不修改阵容');
      for (const [w,h] of [[1366,768],[844,390],[320,600],[390,844]]) {
        await layout(w,h);
        await page.locator('.mg-bench').scrollIntoViewIfNeeded();
        if (w===1366 || w===390) await shot('bench-'+n+'-'+w);
      }
      await click('[data-act=swap]');
      const after = await state();
      assert.equal(after.pack,null);
      assert.deepEqual(after.team,n===1?[market.team[0],signing,market.team[2]]:market.team);
      assert.deepEqual(after.reserves,n===1?[filler[0],market.team[1]]:n===2?[filler[0],signing]:[signing]);
    }
    await page.setViewportSize({width:1280,height:800});
    await click('[data-act=ask]'); await click('[data-act=reset]');
    await flipFirst();
    // 低动态会立即移除卡背。双击卡背下方不能穿透到签约按钮。
    const cta = await page.locator('[data-card]').nth(1).boundingBox();
    await page.mouse.dblclick(cta.x+cta.width/2,cta.y+cta.height/2);
    await opened(2);
    assert.deepEqual((await state()).team,[]);
    await click('[data-reveal=all]'); await opened(3);
    await layout(390,844);
    await page.evaluate(()=>{
      PH.manager.reset(); PH.managerView.open();
      document.querySelector('[data-gm-main]').focus({preventScroll:true});
      const buttons=Array.from({length:17},()=>({pressed:false,value:0}));
      Object.defineProperty(navigator,'getGamepads',{value:()=>[
        {index:0,id:'Test',connected:true,mapping:'standard',axes:[0,0,0,0],buttons}
      ]});
    });
    const padA = pressed=>page.evaluate(pressed=>{
      navigator.getGamepads()[0].buttons[0]={pressed,value:pressed?1:0};
    },pressed);
    for (const n of [1,2,3]) {
      await padA(true); await opened(n); await padA(false);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.ok(await page.locator('#manager-board .pf').evaluate(el=>{
        const {top,bottom}=el.getBoundingClientRect();
        return !el.disabled && top>=0 && bottom<=innerHeight;
      }),'窄屏翻牌后手柄焦点应在视口内');
    }
    assert.equal(await page.locator('.mg-card[data-state=opening]').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS 逐张揭晓、九项能力及色阶、签约、冠军补强、替补席签约和满编换人、低动态防误签、窄屏焦点和多尺寸布局。');
  } finally { await browser.close(); await server.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
