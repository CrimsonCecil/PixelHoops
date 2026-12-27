// 只测战术板本身。与选秀、存档、实战的串联由 manager-browser 覆盖。
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async()=>{
  const {startServer} = await import('../tencent/server.mjs');
  const server = await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,
    dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin = 'http://127.0.0.1:'+server.port, errors=[];
    const page = await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block'});
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      Object.defineProperty(navigator,'getGamepads',{value:()=>[]});
    });
    await page.goto(origin+'/?opening=0&form=0',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>!!window.advanceTime && !!document.querySelector('#manager-board'));
    const seed = {team:['curry','giannis','sengun'],plan:{core:1,attack:'pick',defense:'auto'}};
    const mount = (live,fixture=seed) => page.evaluate(({live,seed})=>{
      const wrap = document.querySelector(live?'#gm-break':'#manager-board');
      document.querySelector('#menu').dataset.view = 'manager'; document.querySelector('#menu').classList.toggle('hidden',live);
      wrap.classList.toggle('mg-planning',!live);
      document.querySelector('#gm-break').classList.toggle('hidden',!live);
      const options = {live,opponent:PH.manager.stages[0],onChange(team,plan){
        if (window.conflict) return false;
        window.changes.push({team,plan});
      }};
      window.changes=[]; window.conflict=false;
      const panel = '<div class="mg-tactic-host">'+PH.managerTactics.html(seed.team,seed.plan,options)+'</div>';
      wrap.innerHTML=live ? '<div class="mg-desk">'+panel+'</div>' : panel;
      PH.managerTactics.mount(wrap.querySelector('.mg-tactic-host'),seed.team,seed.plan,options);
      window.source = seed;
    },{live,seed:fixture});
    const ui = sel=>page.locator('.mt-board:visible '+sel);
    const record = ()=>page.evaluate(()=>window.changes);
    const scheme = ()=>ui('.mt-preview').getAttribute('data-scheme');
    const checkSize = async(width,height,tag)=>{
      await page.setViewportSize({width,height});
      await page.mouse.move(0,0);
      const result = await ui('.mt-preview').evaluate(p=>{
        const board=p.closest('.mt-board'), rect=board.getBoundingClientRect();
        const {width,height}=p.querySelector('.mt-pitch').getBoundingClientRect();
        return {x:rect.left,right:rect.right,w:rect.width,h:rect.height,width,height,overflow:board.scrollWidth-board.clientWidth};
      });
      assert.ok(result.x>=-1 && result.right<=width+1 && result.overflow<=1,JSON.stringify(result));
      assert.ok(result.width>210 && result.height>140,JSON.stringify(result));
      if (width>=1000) assert.ok(result.h<=height-(tag==='live'?235:130),JSON.stringify(result));
      if (process.env.PH_SHOTS) {
        fs.mkdirSync(process.env.PH_SHOTS,{recursive:true});
        await page.locator('.mt-board:visible').screenshot({animations:'disabled',path:path.join(process.env.PH_SHOTS,'mt-'+tag+'-'+width+'.png')});
      }
    };
    // 先测外肩和时序。以球场坐标采样，避免截图中两条线看似正确但动画同时启动。
    const hart={team:['hart','siakam','duren'],plan:{core:0,attack:'pick',defense:'auto'}};
    await mount(false,hart);
    const pick=ui('[data-scheme=pick] .mt-traces svg');
    assert.equal(await ui('.mt-screener canvas').getAttribute('data-gm-face'),'duren');
    assert.match(await ui('.mt-caption p').textContent(),/外肩.*篮筐.*顺下.*外弹/);
    const motion=await pick.evaluate(svg=>{
      svg.pauseAnimations();
      return [.2,1.25,2.3,2.53,3.88].map(t=>{
        svg.setCurrentTime(t);
        return [...svg.querySelectorAll('.mt-shuttle')].map(e=>{
          const {e:x,f:y}=svg.getCTM().inverse().multiply(e.getCTM());
          return {x,y};
        });
      });
    });
    const [[lift,start],[set,waiting],[hold,around],[roll,turn],[rim,drive]]=motion;
    const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const [inside,outside]=await pick.locator('path[stroke="#fff9dc"]').evaluate(e=>
      [0,e.getTotalLength()].map(z=>{const {x,y}=e.getPointAtLength(z);return {x,y}}));
    const center={x:(inside.x+outside.x)/2,y:(inside.y+outside.y)/2};
    assert(lift.y<set.y-90 && gap(set,center)<4 && gap(start,waiting)<1,'掩护人先上提到白杠，持球人等他站定');
    assert(gap(hold,set)<1 && around.x>outside.x && around.y<outside.y && turn.x>around.x,
      '掩护站稳，持球人从右肩外侧借挡');
    assert(roll.x<hold.x && rim.x<inside.x && rim.y<inside.y && drive.x<turn.x && drive.y<turn.y,
      '持球人转向篮筐，掩护人沿内侧顺下');
    assert(inside.x<outside.x && gap(around,outside)<50,'绕肩不能离掩护过远');
    assert.equal(await ui('.mt-lead canvas').getAttribute('data-gm-face'),'hart');
    await page.emulateMedia({reducedMotion:'reduce'});
    for (const [w,h] of [[1366,768],[844,390],[390,844],[320,680]]) {
      await checkSize(w,h,'pick');
      assert.equal(await ui('.mt-shuttle:visible').count(),0);
      assert(await ui('.mt-legend').isVisible());
      assert.equal(await pick.locator('path[marker-end]').count(),3);
      assert.deepEqual(await pick.locator('text').allTextContents(),['1','2','3']);
      assert(await ui('.mt-legend').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'步骤图例不能溢出');
    }
    await mount(true,{...hart,team:['hart','duren','siakam']});
    assert.equal(await ui('.mt-screener canvas').getAttribute('data-gm-face'),'duren');
    await checkSize(1280,720,'pick-live');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await mount(false);
    assert.equal(await ui('[data-slot],[data-mb-reserve],button[data-token]').count(),0);
    assert.equal(await ui('[data-token] canvas').count(),3);
    assert.equal(await scheme(),'pick');
    assert.equal(await ui('.mt-head em').textContent(),'战术预演');
    assert.equal(await ui('.mt-controls [data-plan=defense]').count(),0);
    const tab=name=>ui('[data-mt-tab='+name+']');
    assert.equal(await ui('.mt-defense [data-plan=defense]:visible').count(),0);
    assert.equal((await tab('tactics').boundingBox()).width,(await tab('matchups').boundingBox()).width);
    await tab('matchups').click();
    await tab('matchups').click();
    assert.equal(await ui('.mt-defense [data-plan=defense]:visible').count(),3);
    assert.equal(await ui('[data-plan=attack]:visible').count(),0);
    await ui('[data-choice="rim"]').hover();
    assert.equal(await scheme(),'rim');
    assert.equal(await ui('.mt-opp').count(),3);
    assert.deepEqual(await record(),[]);
    await page.mouse.move(0,0);
    await tab('tactics').click();
    assert.equal(await scheme(),'pick');
    // 只验证战术板如何使用引擎结果，不在 UI 中另算低位能力。
    await page.evaluate(()=>{ window.savedTarget=PH.manager.paintTarget; PH.manager.paintTarget=(keys,core)=>core===1?0:2; });
    await ui('[data-choice="paint"]').hover();
    assert.match(await ui('[data-paint-target]').textContent(),/优先接应 · 库里/);
    assert.match(await ui('.mt-caption p').textContent(),/绕前换角度/);
    await page.mouse.move(0,0);
    await page.evaluate(()=>{PH.manager.paintTarget=window.savedTarget;});
    await ui('[data-choice="cut"]').dispatchEvent('focusin');
    assert.equal(await scheme(),'cut');
    assert.deepEqual(await record(),[]);
    await ui('[data-token="0"]').click();
    assert.deepEqual(await record(),[]);
    assert.deepEqual(await page.evaluate(()=>window.source),seed);
    assert.equal(await ui('[data-plan=core][aria-pressed=true] canvas').getAttribute('data-gm-face'),'giannis');
    for (const [width,height] of [[1920,1080],[1440,900],[1280,720],[844,390],[390,844],[320,680]]) {
      await checkSize(width,height,'draft');
    }
    await page.setViewportSize({width:1280,height:720});
    await page.evaluate(()=>{window.conflict=true;});
    await ui('[data-choice="paint"]').click();await page.mouse.move(0,0);
    assert.equal(await scheme(),'pick');
    assert.deepEqual(await record(),[]);
    await mount(true);
    assert.equal(await ui('[data-slot]').count(),0);
    for (const [group,options] of Object.entries({core:[0,1,2,-1],attack:['iso','paint','auto','pick','cut'],defense:['auto','arc','rim']})) {
      if (group==='defense') await tab('matchups').click();
      for (const choice of options) {
        const b=ui('[data-plan="'+group+'"][data-choice="'+choice+'"]');
        const n = (await record()).length; await b.focus(); await page.keyboard.press('Enter'); await page.waitForFunction(n=>window.changes.length>n,n);
        assert.equal(await b.getAttribute('aria-pressed'),'true');
        assert.equal(await ui('.mt-preview').getAttribute('data-preview'),group);
        if (group!=='core') assert.equal(await scheme(),choice);
        if (group==='attack') {
          const expected=await page.evaluate(({team,choice})=>choice==='paint'?
            '优先接应 · '+PH.game.ARCH[team[PH.manager.paintTarget(team,-1)]].name:'',{team:seed.team,choice});
          assert.equal(await ui('[data-paint-target]').textContent(),expected);
        }
        assert.equal((await record()).at(-1).plan[group],choice);
      }
    }
    for (const [width,height] of [[1366,768],[1280,720],[390,844]]) await checkSize(width,height,'live');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await ui('.mt-shuttle:visible').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS: 独立战术预演、跨窗口拒绝、键盘、十二项策略、临场限制、减弱动效和六档屏幕。');
  } finally { await browser.close();await server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
