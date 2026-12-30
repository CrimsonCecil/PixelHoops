// 默认跑本地内存服。BASE_URL 可指定待验收站点，浏览器只放行同源 GET / HEAD。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async () => {
  const blocked = [], errors = [];
  let server, browser;
  try {
    if (!process.env.BASE_URL) {
      const { startServer } = await import('../tencent/server.mjs');
      server = await startServer({port:0, host:'127.0.0.1', staticDir:path.resolve(__dirname,'..'), selfApi:true,
        dbFile:':memory:', turnSecret:'', turnHost:''});
    }
    const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:'+server.port).origin;
    browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || undefined });
    const shots = process.env.PH_SHOTS;
    if (shots) fs.mkdirSync(shots,{recursive:true});
    for (const touch of [false,true]) {
      const device = touch ? 'touch' : 'desktop';
      const context = await browser.newContext({
        viewport:touch ? {width:390,height:844} : {width:1366,height:768},
        hasTouch:touch, isMobile:touch, serviceWorkers:'block', reducedMotion:'reduce',
        ignoreHTTPSErrors:process.env.PH_IGNORE_HTTPS==='1'
      });
      await context.route('**/*', route => {
        const req=route.request(), url=new URL(req.url());
        if (url.origin===origin && ['GET','HEAD'].includes(req.method())) return route.continue();
        blocked.push(req.method()+' '+url.pathname);
        return route.abort('blockedbyclient');
      });
      await context.routeWebSocket(/.*/, ws=>ws.close());
      await context.addInitScript(()=>{
        localStorage.setItem('ph_autofs','off');
        // 每个测试窗口仅接收自己的手柄输入。
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]});
      });
      const page=await context.newPage();
      page.setDefaultTimeout(server?16000:90000);
      page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
      const click=s=>page.locator(s).first()[touch?'tap':'click']();
      const pressPad=buttons=>page.evaluate(async sequence=>{
        const pad={index:0,id:'QA controller',connected:true,mapping:'standard',axes:[0,0,0,0],
          buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
        const frame=()=>new Promise(requestAnimationFrame);
        const results=[];
        try {
          await frame();
          for(const i of sequence) {
            pad.buttons[i].pressed=true; await frame();
            pad.buttons[i].pressed=false; await frame();
            if(i===0)results.push(document.querySelector('.mg-brain .pf[aria-pressed=true]')?.dataset.gmBrain);
            if(i===2)results.push(document.querySelector('#gm-speed').textContent);
          }
        } finally { Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]}); }
        return results;
      },buttons);
      const speed=async value=>{
        const button=page.locator('#gm-speed');
        assert.equal(await button.textContent(),value+'×');
        assert.equal(await button.getAttribute('aria-label'),'切换比赛速度，当前 '+value+' 倍');
        const rect=await button.evaluate(b=>{
          const r=b.getBoundingClientRect();
          return [r.left,r.right,r.height,r.left>=0 && r.right<=innerWidth && b.scrollWidth<=b.clientWidth];
        });
        assert(rect[3],'倍速键文字完整且在屏内');
        return rect;
      };
      const shot=async name=>{
        if(shots)await page.screenshot({path:path.join(shots,device+'-'+name+'.png'),animations:'disabled'});
      };
      const menu=()=>page.waitForSelector('#menu[data-view=manager]:visible [data-gm-brain="0"]');
      const saved=()=>page.evaluate(()=>localStorage.getItem(PH.manager.key));
      const choice=async on=>{
        assert.deepEqual(await page.locator('[data-gm-brain]').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-pressed'))),
          [String(!on),String(on)]);
      };
      const layout=async()=>{
        const size=await page.evaluate(()=>{
          const r=document.querySelector('.mg-brain').getBoundingClientRect();
          return [r.left>=0,r.right<=innerWidth,document.querySelector('#menu').scrollWidth<=innerWidth];
        });
        assert.deepEqual(size,[true,true,true],'不能溢出横向视口');
      };
      const watchTip=()=>page.evaluate(()=>{
        window.jumpEvents=[];
        PH.T3.onJump=(type,data)=>jumpEvents.push({type,...data});
      });
      const live=async on=>{
        await page.evaluate(()=>{if(PH.game.G.intro)PH.game.introEnd()});
        await page.waitForFunction(()=>PH.game.G.phase==='live'&&!!PH.T3.T.manager);
        const state=await page.evaluate(()=>{
          const hud=document.getElementById('gm-live');
          return [!!PH.T3.T.brain,!!PH.T3.T.control,PH.game.G.players.filter(p=>p.ctrl==='cpu').length,
            PH.TAPE.current().meta.brain,hud.dataset.brain||'',getComputedStyle(hud,'::before').content.includes('AI 大脑')];
        });
        assert.deepEqual(state,[on,false,6,on,on?'AI 大脑':'',on]);
        const actual=await page.evaluate(()=>{
          const frames=PH.TAPE.current().frames.filter(r=>r.jumpRef);
          const events=jumpEvents.splice(0), caught=events.find(e=>e.type==='catch');
          const restart=events.find(e=>e.type==='restart');
          return {events:events.map(e=>e.type),refs:frames.length,ordered:frames.every((f,i)=>!i||frames[i-1].t<f.t),
            agreed:caught?.two>=.08&&restart?.opening&&restart.tm===caught.tm&&restart.now===PH.T3.T.clock,clear:!PH.game.G.jumpRef};
        });
        assert(actual.agreed&&actual.clear&&actual.ordered&&actual.refs>=45,JSON.stringify(actual));
        assert.deepEqual(actual.events.filter(e=>['catch','restart'].includes(e)),['catch','restart']);
        await page.waitForSelector('#gm-speed:visible');
      };
      const quit=async()=>{
        await click('#btn-pause'); await click('#btn-quit'); await page.waitForSelector('#front-solo:visible');
        assert.equal(await page.evaluate(()=>!!(PH.T3.T.manager||PH.T3.T.brain||document.querySelector('#gm-live[data-brain]'))),false);
      };
      await page.goto(origin+(touch?'/?brain=1':'/?mode=manager'),{waitUntil:'domcontentloaded'});
      await menu(); await watchTip(); await choice(true); await layout();
      await page.waitForSelector('[data-reveal="0"]');
      const before=await saved();
      if(!touch) {
        // 从选秀卡的自然焦点出发，方向键和手柄都经游戏原有的逐帧导航。
        const key=async (code,selector)=>{
          await page.keyboard.press(code);
          await page.waitForSelector('#manager-board '+selector+'.pf');
        };
        await key('ArrowUp','[data-act=back]');
        await key('ArrowRight','[data-act=profile]');
        await key('ArrowRight','[data-gm-brain="0"]');
        await key('Enter','[data-gm-brain="0"][aria-pressed=true]');
        await key('ArrowRight','[data-gm-brain="1"]');
        await key('Enter','[data-gm-brain="1"][aria-pressed=true]');
        const padChoices=await pressPad([14,0,15,0]);
        assert.deepEqual(padChoices,['0','1']);
      }
      await click('[data-gm-brain="0"]'); await choice(false);
      await click('[data-gm-brain="1"]'); await choice(true);
      assert.equal(await saved(),before,'切换不写入球队进度');
      await shot('draft');
      // 依次签下三张不同位置的卡，避免同一点快速重复点击被防误签拦下。
      for(let i=0;i<3;i++){
        await click('[data-reveal="'+i+'"]');
        await click('[data-card]:enabled:visible');
        await page.waitForFunction(n=>PH.manager.get().team.length===n,i+1);
        await choice(true);
      }
      await click('[data-hire]'); await page.waitForSelector('[data-act=start]'); await choice(true);
      await layout(); await shot('office');
      if(touch)await page.setViewportSize({width:844,height:390});
      await layout();
      await click('[data-act=tactics]'); await click('[data-plan=attack][data-choice=pick]');
      await click('[data-act=apply]'); await choice(true);
      const ready=await saved();
      await click('[data-act=start]'); await live(true);
      // 检查实际画到球场上的两队文字，并确认开关不写入球队存档。
      await page.evaluate(()=>{
        const c=PH.render.getCtx(), paint=c.fillText;
        window.thoughts=new Set();
        c.fillText=function(...args) {
          if(this.fillStyle==='#ffda70'||this.fillStyle==='#86e2ff') window.thoughts.add(this.fillStyle);
          return paint.apply(this,args);
        };
      });
      const toggle=async on=>{
        await click('#btn-pause'); await click('#btn-disp');
        assert.equal(await page.getAttribute('#btn-thoughts','aria-pressed'),String(!on));
        await click('#btn-thoughts');
        assert.equal(await page.textContent('#btn-thoughts'),on?'球员想法 开':'球员想法 关');
        if(on)await shot('thoughts-setting');
        await click('[data-testid=set-back-disp]'); await click('#btn-resume');
      };
      await shot('live');
      assert.equal(await page.evaluate(()=>thoughts.size),0);
      await toggle(true);
      await page.waitForFunction(()=>thoughts.size===2);
      await shot('thoughts');
      const atOne=await speed(1);
      for(const value of [2,4,0.25]){
        await click('#gm-speed');
        assert.deepEqual(await speed(value),atOne,'切换倍速时按钮不移位');
      }
      await shot('quarter');
      await click('#gm-change'); await click('#gm-break [data-act=resume]');
      await speed(0.25);
      await click('#gm-speed'); assert.deepEqual(await speed(0.5),atOne);
      await click('#gm-speed'); await speed(1);
      await click('#gm-speed'); await speed(2);
      await click('#btn-pause'); await click('#btn-restart'); await live(true);
      await speed(1);
      await quit();
      assert.equal(await saved(),ready,'重开和退出不改变赛季记录');
      await click('#front-solo'); await click('#front-manager');
      if(await page.locator('#gm-profile[open]').count())await click('#gm-profile [data-cancel]');
      await menu(); await choice(true);
      await click('[data-gm-brain="0"]'); await choice(false);
      await page.evaluate(()=>thoughts.clear());
      await click('[data-act=start]'); await live(false);
      await speed(1);
      if(touch){
        for(const value of [2,4,0.25,0.5]){ await click('#gm-speed'); await speed(value); }
      } else {
        const speeds=await pressPad([2,2,2,2]);
        assert.deepEqual(speeds,['2×','4×','0.25×','0.5×']);
      }
      await speed(0.5);
      await page.waitForFunction(()=>thoughts.size===2);
      await toggle(false);
      await page.evaluate(()=>thoughts.clear());
      await shot('original');
      await click('#btn-pause'); await click('#btn-restart'); await live(false);
      await speed(1);
      assert.equal(await page.evaluate(()=>thoughts.size),0);
      await quit();
      await click('#front-solo'); await click('[data-testid=solo-t3]'); await click('[data-testid=btn-start]');
      await page.waitForFunction(()=>PH.T3.T.on);
      assert.deepEqual(await page.evaluate(()=>[!!PH.T3.T.manager,!!PH.T3.T.brain,PH.TAPE.current().meta.brain,
        !!PH.TAPE.current().meta.camera]),[false,true,true,false],'普通 3V3 默认使用大脑，仍由玩家操作');
      await page.evaluate(()=>{ if(PH.game.G.intro)PH.game.introEnd() });
      assert.equal(await page.evaluate(()=>!!(PH.T3.T.jump||PH.game.G.jumpRef||jumpEvents.length)),false);
      // 普通三对三的触控摇杆区在设置键前面，用 Esc 打开菜单检查选项隔离。
      await page.keyboard.press('Escape'); await click('#btn-disp');
      await page.waitForSelector('#set-disp:visible');
      assert.equal(await page.isVisible('#btn-thoughts'),false);
      await page.goto(origin+'/?mode=manager&brain=0',{waitUntil:'domcontentloaded'});
      await menu(); await watchTip(); await choice(false); await page.waitForSelector('[data-act=start]');
      assert.equal(await saved(),ready);
      // 只在隔离的内存服存档中验证失利后补强和退回本地菜单的选择边界。
      if(server) {
        await click('[data-act=start]'); await live(false);
        await click('#btn-pause'); await click('#gm-forfeit'); await click('#gm-forfeit-ok');
        await menu(); await choice(false);
        assert.equal(await page.evaluate(()=>PH.manager.get().losses),1);
        await click('[data-act=back]'); await click('#front-manager'); await menu(); await choice(true);
      }
      // 浏览器内构造两种比赛各三种录像摘要，避免动到云端记录。旧录像不能从当前开关猜测模式。
      await page.route('**/api/replays', route=>route.fulfill({json:{
        replays:['manager',undefined].flatMap(camera=>[true,false,undefined].map((brain,i)=>({
          id:'fixture'+camera+i,name:'复盘'+i,meta:{mode:'t3',camera,brain,dur:1,score:[1,0],date:'2026-01-01'}
        })))
      }}));
      await page.evaluate(()=>PH.tapeView.list());
      const labels=await page.locator('#tape-rows .tn-name span').allTextContents();
      assert.deepEqual(labels.map(s=>s.split(' · ').slice(1,-3).join(' · ')),['经理人 · AI 大脑','经理人 · 原版','经理人','3V3 · AI 大脑','3V3 · 原版','3V3']);
      await context.close();
      console.log('PASS',device,'opening tip, tape, manager brain, draft, tactics, restart, original, local 3V3');
    }
    assert.deepEqual(errors,[]);
    console.log('Blocked external or write requests',blocked);
  } finally {
    await browser?.close();
    await server?.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
