// 本地内存服。战术草稿与暂停中的计划必须在详情、对比和属性层往返后保持不变。
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium } = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async()=>{
  const {startServer} = await import('../tencent/server.mjs');
  const server = await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),
    selfApi:true,dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser = await chromium.launch({args:['--mute-audio'],executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin='http://127.0.0.1:'+server.port, errors=[];
    const page=await browser.newPage({viewport:{width:1366,height:768},hasTouch:true,serviceWorkers:'block'});
    page.setDefaultTimeout(5500);
    page.on('pageerror',e=>errors.push(e.stack));
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      localStorage.setItem('ph_manager_v1',JSON.stringify({
        team:['curry','giannis','sengun'],reserves:['naw','yao'],pack:null,coachId:6,wins:[],losses:0,
        plan:{core:-1,attack:'auto',defense:'auto'},last:null,exhibitions:0
      }));
      const pad={connected:false,index:0,id:'QA',mapping:'standard',axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
    });
    const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    const key=async k=>{ await page.keyboard.press(k); await frame(); };
    async function pad(i) {
      for(const pressed of [true,false]) {
        await page.evaluate(([i,v])=>{navigator.getGamepads()[0].buttons[i]={pressed:v,value:+v};},[i,pressed]);
        await frame();
      }
    }
    const ui=s=>page.locator(s+':visible');
    const click=s=>ui(s).click();
    const focus=s=>page.waitForFunction(s=>document.activeElement.matches(s+'.pf'),s);
    const shot=async name=>{
      if (process.env.PH_SHOTS) await page.screenshot({animations:'disabled',path:path.join(process.env.PH_SHOTS,'scout-'+name+'.png')});
    };
    const state=live=>page.evaluate(live=>{
      const board=document.querySelector(live?'#gm-break':'#manager-board'), g=PH.game.G;
      const keys=selector=>[...board.querySelectorAll(selector+' canvas')].map(c=>c.dataset.gmFace);
      return {
        save:localStorage.getItem(PH.manager.key), team:keys('[data-plan=core]'), reserves:PH.manager.get().reserves,
        pairs:[...board.querySelectorAll('[data-rival]:not([data-rival=""])')].map(b=>+b.dataset.rival),
        choices:[...board.querySelectorAll('[aria-pressed=true]')].map(b=>({...b.dataset})),
        ...(live?{score:g.score,clock:g.time,phase:g.phase,sub:PH.T3.T.manager.rotation.pending}:{}),
      };
    },live);
    async function validate({team,pairs},live) {
      const issues=await page.locator('#gm-scout[open]').evaluate((panel,{team,pairs,live})=>{
        const errors=[], rivals=live?PH.game.G.players.slice(3).map(p=>p.arch.key):PH.manager.opponent(PH.manager.get()).keys;
        const marks=pairs.length?pairs:PH.T3.autoMatchups(team,rivals);
        const cards=[...panel.querySelectorAll('.ms-card')];
        if(cards.length!==3) errors.push('缺少对手');
        cards.forEach((card,i)=>{
          const a=PH.game.ARCH[rivals[i]], stats=PH.managerDraft.ratings(a,i);
          if(card.querySelector('.mg-era')?.textContent!==(a.edition?String(a.year):'现役')) errors.push('对手赛季不符');
          if(card.dataset.scoutKey!==rivals[i] || card.querySelector('.ms-mark canvas').dataset.gmFace!==team[marks.indexOf(i)]) errors.push('对位不符');
          if(card.querySelectorAll('[data-ms-attr]').length!==9) errors.push('九宫格缺项');
          for(const {key,value} of stats) {
            const cell=card.querySelector('[data-ms-attr="'+key+'"]');
            if(!cell?.classList.contains(PH.vcl(value)) || +cell.querySelector('b').textContent!==value) errors.push(key);
          }
          const sorted=[...stats].sort((x,y)=>y.value-x.value);
          const labels=[sorted[0],sorted.at(-1)].map(e=>e.name+' '+e.value);
          if([...card.querySelectorAll('.ms-points b')].some((e,j)=>e.textContent!==labels[j])) errors.push('强弱项');
        });
        return errors;
      },{team,pairs,live});
      assert.deepEqual(issues,[]);
    }
    async function layout(live) {
      for(const [width,height] of [[1920,1080],[1280,720],[844,390],[741,680],[320,600],[390,844],[1366,768]]) {
        await page.setViewportSize({width,height});
        const bad=await page.locator('#gm-scout').evaluate(panel=>{
          const els=[panel,...panel.querySelectorAll('*'),...panel.parentElement.querySelectorAll('.mt-tabs button')];
          return els.filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+1).map(e=>e.tagName+' '+e.className);
        });
        assert.deepEqual(bad,[],width+'×'+height);
        if(width===390 || width===1366 || width===844) await shot((live?'live-':'prep-')+width);
      }
    }
    await page.goto(origin+'/?mode=manager&opening=0&form=0',{waitUntil:'domcontentloaded'});
    await click('[data-act=lineup]');
    await click('[data-mb-reserve=yao]'); await click('[data-slot="2"]');
    await click('[data-slot="0"]'); await click('[data-slot="1"]');
    await click('[data-act=apply]');
    await click('[data-act=tactics]');
    await click('[data-plan=attack][data-choice=pick]');
    const auto=await state(false);
    assert.deepEqual(auto.team,['giannis','curry','yao']);
    assert.deepEqual(JSON.parse(auto.save).team,auto.team);
    await click('[data-scout]'); await validate(auto,false); await key('Escape'); await focus('[data-scout]');
    assert.deepEqual(await state(false),auto);
    for (const live of [false,true]) {
      if(live) {
        await click('[data-act=apply]'); await click('[data-act=start]');
        await page.evaluate(()=>{ if(PH.game.G.intro) PH.game.introEnd(); });
        await page.waitForFunction(()=>PH.game.G.phase==='live');
        await click('#gm-change');
        await click('[data-mb-slot="1"]'); await click('[data-mb-reserve=naw]');
        assert.deepEqual((await state(true)).team,['giannis','naw','yao']);
      }
      await click('[data-mt-tab=matchups]');
      const first=(await state(live)).pairs[0];
      await click('[data-defender="0"]'); await click('[data-rival="'+((first+1)%3)+'"]');
      await click('[data-defender="1"]');
      const before=await state(live);
      if(live) assert.deepEqual(before.sub,[{slot:1,key:'naw'}]);
      await shot(live?'timeout':'tactics');
      await ui('[data-scout]').focus(); await key('Enter'); await focus('[data-ms-return]');
      await validate(before,live); await layout(live);
      await key('ArrowDown'); await focus('[data-ms-detail]');
      await key('Enter'); await page.waitForSelector('#pd-dialog[open]');
      assert.equal(await page.locator('#pd-back-label').textContent(),'返回对手属性');
      await key('Escape'); await focus('[data-ms-detail]');
      const [guard,,big] = JSON.parse(before.save).rivals[0];
      await click(`[data-scout-key=${guard}] [data-ms-compare]`);
      const compared=await page.locator('#pc-compare[open] [data-face]').evaluateAll(cs=>cs.map(c=>c.dataset.face));
      assert.deepEqual(compared,[guard,before.team[before.pairs.indexOf(0)]]);
      await key('Escape'); await focus('[data-ms-compare]');
      await key('Escape'); await focus('[data-scout]');
      assert.deepEqual(await state(live),before);
      await page.evaluate(()=>{navigator.getGamepads()[0].connected=true;}); await frame();
      await pad(0); await focus('[data-ms-return]'); await pad(1); await focus('[data-scout]');
      assert.deepEqual(await state(live),before);
      await page.setViewportSize({width:390,height:844});
      await ui('[data-scout]').tap(); await ui(`[data-scout-key=${big}] [data-ms-detail]`).tap();
      await ui('#pd-dialog .pd-back').tap(); await focus('[data-ms-detail]');
      await ui('[data-ms-return]').tap(); await focus('[data-scout]');
      assert.deepEqual(await state(live),before);
      await page.setViewportSize({width:1366,height:768});
      if(live) assert.equal(await ui('#gm-break').count(),1);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS 赛前、暂停看对手九项评分、强弱项、自动/指定对位和详情。键盘、手柄、触屏逐层返回，草稿、待换人、计时与比分保留。');
  } finally { await browser.close(); await server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
