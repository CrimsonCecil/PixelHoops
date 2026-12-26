// 经理人变阵演出。开本机测试局，核对分镜、结束时序、跳过与静默清理。
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async()=>{
  const {startServer}=await import('../tencent/server.mjs');
  const server=await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,
    dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin='http://127.0.0.1:'+server.port, errors=[];
    const page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block',hasTouch:true});
    page.setDefaultTimeout(6500);
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      localStorage.setItem('ph_manager_v1',JSON.stringify({team:['curry','giannis','sengun'],pack:null,coachId:6,wins:[],losses:0,
        plan:{core:0,attack:'pick',defense:'auto'},last:null,exhibitions:0}));
    });
    await page.goto(origin+'/?mode=manager&opening=0&form=0',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-act=start]');
    await page.evaluate(()=>{PH.game.seed(27);window.advanceTime(17);});
    await page.locator('[data-act=start]').click();
    await page.evaluate(()=>{if(PH.game.G.intro) PH.game.introEnd();window.advanceTime(1800); window.doneCount=0;});
    const a={side:0,key:'curry',title:'弧顶狙击',detail:'拉开单打'}, b={side:1,key:'missi',title:'禁区封锁',detail:'保护禁区'};
    const show=events=>page.evaluate(events=>{
      window.showAt=performance.now();
      PH.managerCutin.show(events,()=>{window.doneCount++;window.duration=performance.now()-window.showAt;});
    },events);
    const state=()=>page.evaluate(()=>[PH.managerCutin.active,window.doneCount,!!document.querySelector('#stage #gm-cutin')]);
    const shot=async(name,width,height,events)=>{
      await page.setViewportSize({width,height});
      await show(events);
      // 在冲击波散去后固定动画进度，检查真实画面，避免截图和 CSS 定时器争用。
      const frame=await page.locator('#gm-cutin').evaluate(el=>{
        el.getAnimations({subtree:true}).forEach(a=>{a.pause(); a.currentTime=650;});
        const r=el.getBoundingClientRect();
        return [...el.querySelectorAll('strong,.mc-play span,.mc-tag')].map(x=>{
          const t=x.getBoundingClientRect();
          return [x.textContent,t.left>=r.left && t.right<=r.right && t.top>=r.top && t.bottom<=r.bottom];
        });
      });
      assert.ok(frame.every(x=>x[1]),JSON.stringify(frame));
      assert.equal(frame.length,3*events.length);
      assert.equal(await page.locator('#gm-cutin .mc-play canvas').count(),events.length);
      const portraits=await page.locator('#gm-cutin canvas.mc-coach').evaluateAll(cs=>cs.map(c=>c.toDataURL()));
      assert.equal(new Set(portraits).size,events.length);
      if(process.env.PH_SHOTS){
        fs.mkdirSync(process.env.PH_SHOTS,{recursive:true});
        await page.locator('#gm-cutin').screenshot({path:path.join(process.env.PH_SHOTS,'mc-'+name+'-'+width+'.png')});
      }
    };
    await shot('home',1280,720,[a]);
    await page.locator('#gm-cutin').click();assert.deepEqual(await state(),[false,1,false]);
    await shot('away',1440,900,[b]);
    await page.evaluate(()=>PH.managerCutin.stop());assert.deepEqual(await state(),[false,1,false]);
    await shot('duel',1280,720,[b,a]);
    await page.evaluate(()=>{PH.managerCutin.skip();PH.managerCutin.skip();});assert.deepEqual(await state(),[false,2,false]);
    await shot('duel',390,844,[a,b]);
    await page.locator('#gm-cutin').tap();assert.deepEqual(await state(),[false,3,false]);
    const long={...a,title:'弧顶高位挡拆',detail:'持球人借掩护突破篮下寻找机会'};
    await shot('duel',844,390,[long,b]);
    await shot('away',390,844,[b]);
    await shot('duel',320,640,[long,b]);
    await page.emulateMedia({reducedMotion:'reduce'});
    await show([a,b]);
    assert.equal(await page.locator('#gm-cutin').evaluate(el=>el.getAnimations({subtree:true}).length),0);
    await page.waitForFunction(()=>!PH.managerCutin.active);
    assert.deepEqual(await state(),[false,4,false]);
    const duration=await page.evaluate(()=>window.duration);
    assert.ok(duration>=1350 && duration<2350,duration);
    await show([a]);await show([b]);await page.evaluate(()=>PH.managerCutin.skip());
    assert.deepEqual(await state(),[false,5,false]);
    // 走真实临场指挥流程。无修改不打断，改攻内线后对手收缩，演出冻结比赛且 Esc 不应穿透到暂停菜单。
    await page.setViewportSize({width:1280,height:720});
    await page.emulateMedia({reducedMotion:'no-preference'});
    const timeout=()=>page.locator('#gm-change').click();
    const resume=()=>page.locator('#gm-break [data-act=resume]').click();
    const clock=()=>page.evaluate(()=>PH.game.G.time);
    await timeout();await resume();
    assert.equal(await page.locator('#gm-cutin').count(),0);
    await timeout();
    await page.locator('#gm-break [data-plan=attack][data-choice=paint]').click();
    await resume();
    const frozen=await clock();
    await page.evaluate(()=>window.advanceTime(600));
    assert.equal(await clock(),frozen);
    assert.deepEqual(await page.locator('#gm-cutin strong').allTextContents(),['重锤破城','禁区封锁']);
    if(process.env.PH_SHOTS){
      await page.locator('#gm-cutin').evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>{a.pause(); a.currentTime=650;}));
      await page.screenshot({path:path.join(process.env.PH_SHOTS,'mc-response-1280.png')});
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('#gm-cutin',{state:'detached'});
    await page.evaluate(()=>window.advanceTime(250));
    assert.ok(await clock()>frozen);
    assert.equal(await page.locator('#pause:visible,#gm-break:visible').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS: 主客队、双边变阵、桌面与移动屏幕、鼠标/触摸跳过、自动完成、静默中断、减弱动效、实际临场变阵与 AI 应对、冻结和恢复。');
  } finally {await browser.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
