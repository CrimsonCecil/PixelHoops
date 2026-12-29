// 只在本机启动内存服务器，完整跑进场、临场调整、结算及换人。
const assert = require('node:assert/strict'), path = require('node:path');
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async () => {
  const {startServer} = await import('../tencent/server.mjs');
  const server = await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  const errors = [];
  try {
    const page = await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block'});
    const origin = 'http://127.0.0.1:'+server.port;
    page.setDefaultTimeout(12000);
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    page.on('pageerror',e=>{ errors.push(e.message); console.error(e.stack); });
    const shot = async name=> {
      if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,name+'.png'),animations:'disabled'});
    };
    const click = sel => page.locator(sel).first().click();
    const resize = (width,height)=>page.setViewportSize({width,height});
    const state = ()=>page.evaluate(()=>PH.manager.get());
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      let seed=246;
      Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    });
    await page.goto(origin+'/?opening=0&form=0',{waitUntil:'domcontentloaded'});
    await click('#front-solo'); await shot('solo'); await click('#front-manager');
    await click('#gm-profile [data-cancel]');
    await shot('draft');
    const first = await state();
    await resize(390,844);await shot('small');
    assert.ok(await page.evaluate(()=>document.querySelector('#menu').scrollWidth<=innerWidth));
    await resize(1366,768);
    await click('[data-reveal="0"]');
    await click('.mg-card [data-detail]'); await page.waitForSelector('#pd-dialog[open]');
    await page.keyboard.press('Escape');await page.waitForSelector('#pd-dialog[open]',{state:'hidden'});
    await click('[data-card]');
    assert.deepEqual((await state()).team,[first.pack[0]]);
    for (let i=1;i<3;i++) {
      await click('[data-reveal="0"]'); await click('[data-card]');
    }
    await page.waitForSelector('[data-hire]');
    await shot('manager-signing');
    assert.equal(await page.locator('[data-hire]').count(),3);
    const offer=(await state()).coachPack;
    await click('[data-hire]');
    const original = await state();
    assert.equal(original.coachId,offer[0]);
    await click('[data-act=lineup]'); await click('[data-slot="0"]'); await click('[data-slot="1"]');
    await page.keyboard.press('Escape'); await page.waitForSelector('[data-act=start]');
    assert.deepEqual(await state(),original);
    await click('[data-act=tactics]');
    await click('[data-plan=core][data-choice="0"]');
    await click('[data-plan=attack][data-choice="pick"]');await click('[data-mt-tab=matchups]');await click('[data-plan=defense][data-choice="arc"]');
    await click('[data-act=apply]');
    await click('[data-act=lineup]'); await click('[data-slot="0"]'); await click('[data-slot="1"]');
    await click('[data-act=apply]'); await click('[data-act=tactics]');
    await shot('tactics');
    await click('[data-mt-tab=matchups]');await click('[data-defender="0"]');await click('[data-rival="2"]');
    await click('[data-plan=switchRule][data-choice=stay]');
    await shot('matchups');
    await click('[data-act=apply]');
    await shot('office');
    const setup=await state();
    assert.equal(setup.plan.core,1);
    assert.equal(setup.plan.matchups[0],2);
    assert.equal(setup.plan.switchRule,'stay');
    assert.deepEqual(setup.team,[original.team[1],original.team[0],original.team[2]]);
    // 下方按原版持球角色 m3 核对面板。两套经理人的倍速另有 manager-brain-browser 覆盖。
    await page.goto(origin+'/?mode=manager&brain=0',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-act=start]');
    assert.deepEqual(await state(),setup);
    assert.deepEqual(await page.locator('.mg-opponent [data-detail]').evaluateAll(bs=>bs.map(b=>b.dataset.detail)),setup.rivals[0]);
    const eras=await page.evaluate(()=>PH.manager.get().rivals[0].map(k=>{
      const a=PH.game.ARCH[k];
      return a.edition ? String(a.year) : '现役';
    }));
    assert.deepEqual(await page.locator('.mg-opponent .mg-era').allTextContents(),eras);
    await resize(844,390); await shot('wide');
    await resize(1366,768);
    await click('[data-act=start]');
    await page.evaluate(()=>{ if(PH.game.G.intro) PH.game.introEnd(); });
    await page.waitForFunction(()=>PH.game.G.phase==='live');
    assert.ok(await page.evaluate(()=>PH.game.G.players.every(p=>p.ctrl==='cpu'&&!p.ring)&&!PH.T3.T.control));
    assert.deepEqual(await page.evaluate(()=>PH.game.G.players.slice(0,3).map(p=>p.arch.key)),setup.team);
    assert.equal(await page.locator('#gm-live>:not(button)').count(),0);
    await page.waitForFunction(()=>{
      const h=PH.T3.holder();
      return h?.tm===0 && h.m3?.on && document.querySelector('#pc0 .pc-id b')?.textContent===h.arch.name &&
        document.querySelector('#pc0 .ro')?.textContent===PH.T3.M_NAME[h.m3.m];
    });
    await click('#gm-speed');await click('#gm-speed');
    assert.equal(await page.textContent('#gm-speed'),'4×');
    await shot('live'); await click('#gm-change');
    assert.ok(await page.locator('#gm-break .mg-task').count()===3);
    const frozen=await page.evaluate(()=>PH.game.G.time);
    await click('#gm-break [data-plan=attack][data-choice="cut"]');await click('#gm-break [data-mt-tab=matchups]');await click('#gm-break [data-plan=defense][data-choice="rim"]');
    await click('#gm-break [data-plan=switchRule][data-choice=switch]');
    await click('#gm-break [data-defender="1"]');await click('#gm-break [data-rival="0"]');
    assert.equal(await page.evaluate(()=>PH.T3.T.manager.plan.matchups[1]),0);
    await shot('timeout');
    assert.equal(frozen,await page.evaluate(()=>PH.game.G.time));
    assert.equal(await page.evaluate(()=>PH.T3.T.manager.plan.attack),'cut');
    await click('[data-act=resume]');
    await page.waitForSelector('#gm-cutin.mc-duel');
    assert.equal(frozen,await page.evaluate(()=>PH.game.G.time));
    await page.waitForTimeout(390);
    if (process.env.PH_SHOTS) await page.screenshot({path:path.join(process.env.PH_SHOTS,'coach-duel.png')});
    assert.equal(frozen,await page.evaluate(()=>PH.game.G.time));
    assert.notEqual(await page.evaluate(()=>PH.T3.T.manager.foe.plan.attack),'auto');
    await page.keyboard.press('Space');
    await page.waitForFunction(t=>PH.game.G.time>t,frozen);
    await click('#btn-pause'); await click('#gm-timeout');
    await page.waitForSelector('#gm-break:not(.hidden)');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#gm-break.hidden',{state:'attached'});
    // 随机对手下需要覆盖首胜发包。给我方赛点，保留实际进球和胜负结算。
    await page.evaluate(()=>{ PH.game.G.score[0]=20; PH.game.G.score[1]=0; });
    for(let attempt=0;attempt<6;attempt++) {
      await page.evaluate(()=>{
        for(let i=0;i<200&&PH.game.G.phase!=='over';i++) {window.advanceTime(5000); PH.managerCutin.skip();}
        window.advanceTime(2000);
      });
      await page.waitForSelector('#over:not(.hidden)');
      await shot('result');
      console.log('Final', (await state()).last);
      await click('#btn-again');
      if((await state()).pack) break;
      await click('[data-act=start]');
      await page.evaluate(()=>{ if(PH.game.G.intro) PH.game.introEnd(); });
    }
    const reward = await state();
    assert.equal(reward.wins.length,1);
    assert.equal(reward.plan.matchups,null);
    assert.equal(reward.pack.length,3);
    await page.waitForTimeout(900);
    assert.equal(await page.locator('.mg-card[data-state=sealed]').count(),3,'胜利后不自动翻牌');
    await shot('reward');
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-reveal="0"]');
    assert.deepEqual(await state(),reward);
    assert.equal(await page.locator('[data-act=skip]').count(),0);
    await click('[data-reveal="0"]');
    await click('[data-card]');await click('[data-out="1"]'); await page.mouse.move(1,1);await shot('swap');
    await resize(390,844);
    await page.locator('[data-act=swap]').scrollIntoViewIfNeeded();await shot('small-swap');
    assert.ok(await page.evaluate(()=>document.querySelector('#menu').scrollWidth<=innerWidth));
    await resize(1366,768);
    await click('[data-act=swap]');
    const upgraded=await state();
    assert.equal(upgraded.pack,null);
    assert.deepEqual(upgraded.team,[setup.team[0],reward.pack[0],setup.team[2]]);
    assert.equal(upgraded.plan.core,-1);
    assert.deepEqual(upgraded.reserves,[setup.team[1]]);
    await click('[data-act=back]');await click('#front-circuit');await page.waitForSelector('#circuit-board [data-cc-main]');
    assert.equal(await page.evaluate(()=>PH.T3.T.manager),null);
    assert.deepEqual(await state(),upgraded);
    // 重放首胜，走默认签入替补 → 局外升首发 → 下一场实际出场。
    await page.evaluate(r=>localStorage.setItem(PH.manager.key,JSON.stringify(r)),reward);
    await page.reload({waitUntil:'domcontentloaded'});
    await click('[data-reveal="0"]'); await click('[data-card]'); await click('[data-act=swap]');
    assert.deepEqual((await state()).reserves,[reward.pack[0]]);
    assert.deepEqual((await state()).plan,reward.plan);
    await click('[data-act=lineup]'); await click('[data-mb-reserve]'); await click('[data-slot="1"]');
    assert.deepEqual((await state()).team,reward.team);
    await click('[data-act=apply]');
    assert.deepEqual((await state()).team,upgraded.team);
    await click('[data-act=start]');
    assert.deepEqual(await page.evaluate(()=>PH.game.G.players.slice(0,3).map(p=>p.arch.key)),upgraded.team);
    // 在隔离测试窗口补满替补席，验证满员才可跳过及重新开局。
    const full = await page.evaluate(r=>{
      r.reserves=PH.game.ROSTER.filter(k=>![...r.team,...r.pack,...PH.manager.opponent(r).keys].includes(k)).slice(0,2);
      localStorage.setItem(PH.manager.key,JSON.stringify(r));
      return r;
    },reward);
    await page.reload({waitUntil:'domcontentloaded'});
    await click('[data-act=skip]');
    assert.equal((await state()).pack,null);
    assert.deepEqual((await state()).reserves,full.reserves);
    assert.deepEqual((await state()).team,reward.team);
    assert.equal(await page.locator('.mg-history section').count(),1);
    await click('.mg-history summary');
    await page.waitForSelector('.mg-history[open]');
    await click('[data-act=ask]'); await click('[data-act=cancel]');
    assert.deepEqual((await state()).team,reward.team);
    // 直接走存档接口准备第五次抽卡，另验冠军页和表演赛入口。
    await page.evaluate(()=>{
      const m=PH.manager;
      for(let i=1;i<=4;i++) {
        m.begin(); m.finish(0,[21,13]);
        if(i<4) m.choose(m.get().pack[i%3],i%3);
      }
      PH.managerView.open();
    });
    assert.equal((await state()).wins.length,5);
    await click('[data-act=bonus]');
    await click('[data-reveal="0"]');
    await click('[data-card]');await click('[data-out="0"]');await click('[data-act=swap]');
    assert.equal(await page.locator('.mg-history[open] section').count(),5);
    assert.equal(await page.locator('.mg-opponent [data-detail]').count(),3);
    await shot('champion');
    await click('[data-act=start]');
    assert.deepEqual(await page.evaluate(()=>PH.game.G.players.slice(3).map(p=>p.arch.key)),['magicjohnson','jordan','shaq']);
    await page.evaluate(()=>{ if(PH.game.G.intro) PH.game.introEnd(); });
    await click('#btn-pause');await click('#btn-quit');
    await click('#front-solo');await click('#front-manager');
    assert.equal((await state()).wins.length,5);
    await click('[data-act=ask]'); await click('[data-act=reset]');
    assert.equal((await state()).team.length,0);
    assert.deepEqual(errors,[]);
    console.log('PASS manager browser, persistent draft, roles, strategy change, speed, result, replacement, circuit isolation');
  } finally { await browser.close(); await server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
