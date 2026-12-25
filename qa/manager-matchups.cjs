// 在本机内存服验证赛前与暂停共用的防守面板。数据重排、自动分配和预览全部使用比赛里的球员。
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async()=>{
  const { startServer } = await import('../tencent/server.mjs');
  const server = await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,
    dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin='http://127.0.0.1:'+server.port, errors=[];
    const page=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block'});
    page.setDefaultTimeout(5000);
    page.on('pageerror',e=>errors.push(e.stack));
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
    await page.goto(origin+'/?opening=0&form=0',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>!!window.advanceTime);
    const team=['curry','giannis','sengun'], plan={core:0,attack:'pick',defense:'rim',matchups:[2,0,1],switchRule:'stay'};
    const mount = live=>page.evaluate(({team,plan,live})=>{
      const root=document.querySelector(live?'#gm-break':'#manager-board'), menu=document.querySelector('#menu');
      menu.dataset.view='manager'; menu.classList.toggle('hidden',live);
      root.classList.toggle('mg-planning',!live);
      root.classList.remove('hidden');
      const opponent=PH.manager.stages[0];
      const options={live,opponent,onChange(team,plan){
        if (window.refuse) return false;
        window.historyLog.push({team,plan});
      }};
      window.refuse=false;
      window.historyLog=[];
      window.inputPlan=plan; window.inputTeam=team;
      root.innerHTML=(live?'<div class="mg-desk">':'')+
        '<div class="mg-tactic-host">'+PH.managerTactics.html(team,plan,options)+'</div>'+(live?'</div>':'');
      PH.managerTactics.mount(root.querySelector('.mg-tactic-host'),team,plan,options);
    },{team,plan,live});
    const ui=s=>page.locator('.mt-board:visible '+s);
    const click=s=>ui(s).click();
    const log=()=>page.evaluate(()=>window.historyLog);
    const auto=()=>page.evaluate(()=>PH.T3.autoMatchups(window.historyLog.at(-1).team,PH.manager.stages[0].keys));
    async function order(expected) {
      const actual=await ui('.mt-pair [data-rival]').evaluateAll(els=>els.map(b=>+b.dataset.rival));
      assert.deepEqual(actual,expected);
      assert.deepEqual([...actual].sort(),[0,1,2]);
      assert.deepEqual(await ui('[data-link]').evaluateAll(els=>els.map(el=>el.dataset.link)),expected.map((n,i)=>i+'-'+n));
      assert.equal(await ui('.mt-links canvas:visible').count(),6);
      assert.equal(await ui('.mt-pair [data-rival] canvas[data-side="1"]').count(),3);
      assert.equal(await ui('.mt-pair [data-defender] canvas[data-side="0"]').count(),3);
      assert.equal(await ui('[data-token]:visible').count(),0);
    }
    async function layout(w,h,tag) {
      await page.setViewportSize({width:w,height:h});
      await page.mouse.move(0,0);
      const overflow=await ui('.mt-duels').evaluate(d=>{
        const all=d.closest('.mt-board');
        return [all,...all.querySelectorAll('.mt-panel,.mt-pair button,.mt-pair small,.mt-cover,.mt-tabs,.mt-head,.mt-group')].filter(node=>node.clientWidth && node.scrollWidth>node.clientWidth+1)
          .map(node=>node.className||node.innerText);
      });
      assert.deepEqual(overflow,[],`${w}×${h} 防守对位溢出 ${overflow}`);
      if (process.env.PH_SHOTS) {
        fs.mkdirSync(process.env.PH_SHOTS,{recursive:true});
        await page.locator('.mt-board:visible').screenshot({animations:'disabled',path:path.join(process.env.PH_SHOTS,'matchups-'+tag+'-'+w+'.png')});
      }
    }
    for (const live of [false,true]) {
      await page.setViewportSize({width:1366,height:768});
      await mount(live);
      await click('[data-mt-tab=matchups]');
      await order([2,0,1]);
      await click('[data-defender="0"]');
      await ui('[data-rival="0"]').hover();
      assert.equal(await ui('.mt-head em').textContent(),'预览中');
      assert.deepEqual(await log(),[]);
      await click('[data-rival="0"]');
      await order([0,2,1]);
      await click('[data-threat="2"]'); await click('[data-mark="2"]');
      await order([0,1,2]);
      await click('[data-rival="0"]'); await click('[data-defender="2"]');
      await order([2,1,0]);
      for (const rule of ['switch','stay','auto']) {
        const s='[data-plan=switchRule][data-choice="'+rule+'"]';
        const before=await log();
        await ui(s).focus();
        assert.equal(await ui('.mt-preview').getAttribute('data-scheme'),rule);
        assert.deepEqual(await log(),before);
        await page.keyboard.press('Enter');
        await page.waitForFunction(k=>window.historyLog.at(-1).plan.switchRule===k,rule);
        assert.equal(await ui(s).getAttribute('aria-pressed'),'true');
        await order([2,1,0]);
      }
      assert.deepEqual(await page.evaluate(()=>[window.inputTeam,window.inputPlan]),[team,plan]);
      if (!live) {
        await click('[data-mt-tab=tactics]');
        await click('[data-slot="0"]'); await click('[data-slot="2"]');
        await click('[data-mt-tab=matchups]');
        await order([0,1,2]);
        const latest=(await log()).at(-1);
        assert.equal(latest.plan.core,2);
        assert.equal(latest.team[2],team[0]);
      }
      const latest=await log();
      await page.evaluate(()=>window.refuse=true);
      await click('[data-match-auto]');
      assert.deepEqual(await log(),latest);
      await order(latest.at(-1).plan.matchups);
      await page.evaluate(()=>window.refuse=false);
      await click('[data-match-auto]');
      assert.equal((await log()).at(-1).plan.matchups,null);
      await order(await auto());
      await click('[data-plan=switchRule][data-choice="switch"]');
      await click('[data-defender="0"]');
      const target=((await auto())[0]+1)%3;
      await click('[data-rival="'+target+'"]');
      await order((await log()).at(-1).plan.matchups);
      for (const [w,h] of [[1366,768],[1280,720],[1920,1080],[844,390],[390,844],[320,680]]) await layout(w,h,live?'live':'prep');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS 赛前与临场对位、头像与连线、逆向指派、自动互换、位置跟随、三档换防、自动分配、冲突回退、键盘预览和六档尺寸。');
  } finally { await browser.close(); await server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
