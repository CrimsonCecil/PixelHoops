// 以经理人真实 AI 对局核对赛中/赛后数据、热度开关与窄屏滚动。
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');
(async()=>{
  const {startServer}=await import('../tencent/server.mjs');
  const server=await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,
    dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin='http://127.0.0.1:'+server.port, errors=[];
    const page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block',reducedMotion:'reduce'});
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.addInitScript(()=>{
      localStorage.setItem('ph_autofs','off');
      localStorage.setItem('ph_manager_v1',JSON.stringify({team:['curry','giannis','sengun'],pack:null,coachId:6,wins:[],losses:0,
        plan:{core:0,attack:'pick',defense:'auto'},last:null,exhibitions:0}));
    });
    await page.goto(origin+'/?mode=manager&opening=0&form=0',{waitUntil:'domcontentloaded'});
    const click = sel=>page.locator(sel).click();
    const check = async (name,width=1280,height=720)=>{
      await page.setViewportSize({width,height}); await page.mouse.move(0,0);
      const r=await page.locator('#over.gm-scoreboard:visible').evaluate(el=>{
        const p=el.querySelector('.panel'), a=el.querySelector('.actions'), t=el.querySelector('.bx-wrap');
        return {width:p.clientWidth,scroll:p.scrollWidth,bottom:a.getBoundingClientRect().bottom,
          rows:el.querySelectorAll('.b3r').length,tableHeight:t.clientHeight,tableWidth:t.clientWidth,fullWidth:t.scrollWidth};
      });
      assert.ok(r.scroll<=r.width+1 && r.bottom<=height+1 && r.tableHeight>=108,JSON.stringify(r));
      if(width>=1280 && name!=='advanced') assert.ok(r.fullWidth<=r.tableWidth+1,JSON.stringify(r));
      if(process.env.PH_SHOTS) {
        fs.mkdirSync(process.env.PH_SHOTS,{recursive:true});
        await page.screenshot({path:path.join(process.env.PH_SHOTS,'ms-'+name+'-'+width+'.png'),animations:'disabled'});
      }
    };
    await page.waitForSelector('[data-act=start]');
    await page.evaluate(()=>{PH.game.seed(27);window.advanceTime(17);});
    await click('[data-act=start]');
    await page.evaluate(()=>{if(PH.game.G.intro) PH.game.introEnd();window.advanceTime(1000);});
    await page.keyboard.press('4');
    await page.waitForSelector('#over.gm-score-live:visible');
    assert.equal(await page.locator('#gm-stars .ms-three').count(),2);
    assert.equal(await page.locator('#over [data-testid=b3-mvp], #over .b3-team em,#over .ms-best').count(),0);
    await check('opening');
    await click('#gm-stats-close');
    await page.waitForSelector('#over.hidden',{state:'attached'});
    await page.evaluate(()=>{
      const g=PH.game.G;
      for(let i=0; i<320 && (!g.score[0] || !g.score[1]) && g.winner<0; i++) {window.advanceTime(1000);PH.managerCutin.skip();}
      for(let i=0; i<65 && (g.replay || g.phase!=='live'); i++) {window.advanceTime(500);PH.managerCutin.skip();}
    });
    await click('#gm-stats');
    const time=await page.evaluate(()=>PH.game.G.time);
    await page.waitForSelector('#over.gm-score-live:visible');
    assert.equal(await page.locator('.ms-team-card[data-focus]').count(),2);
    assert.equal(await page.locator('#over .b3r').count(),6);
    // 和结算表对同一帧逐人、逐项比对，高阶评分也应使用相同的热度规则。
    const checkCommand=async()=>assert.deepEqual(await page.evaluate(()=>{
      const {rows,columns}=PH.BXH.managerRows(), bad=[];
      for(const p of PH.game.G.players.slice(0,3)) {
        const tr=document.querySelector('#over-stats [data-testid=b3-row-'+p.id+']');
        for (const cell of tr.querySelectorAll('td[data-stat]')) {
          const index=columns.findIndex(c=>c.key===cell.dataset.stat);
          const stat=rows.get(p.arch.key)[index];
          if (index<0 && !['PTS','FG','3P','REB','OREB','AST','STL','BLK','TO','ASTTO','GmSc'].includes(cell.dataset.stat)) continue;
          if (!stat || String(stat.value)!==cell.textContent || stat.heat!==cell.className) bad.push([p.arch.key,cell.dataset.stat]);
        }
      }
      return bad;
    }),[]);
    await check('game');
    await checkCommand();
    await click('[data-bo=heat]');
    assert.equal(await page.locator('.ms-high,#over-stats td:is(.g1,.g2,.g3,.b1,.b2)').count(),0);
    await checkCommand();
    await click('[data-bo=heat]'); await click('[data-bo=adv]');
    await check('advanced',1366,768);
    await checkCommand();
    await click('[data-bo=adv]');
    await click('[data-bv=totals]');
    await check('totals',1440,900);
    await click('[data-bv=box]');
    assert.equal(await page.evaluate(()=>PH.game.G.time),time);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#over.hidden',{state:'attached'});
    await page.evaluate(()=>{
      for(let i=0;i<200&&PH.game.G.phase!=='over';i++) {window.advanceTime(5000);PH.managerCutin.skip();}
      window.advanceTime(2400);
    });
    await page.waitForSelector('#over.gm-scoreboard:not(.gm-score-live):visible');
    assert.equal(await page.locator('#over [data-testid=b3-mvp]').count(),1);
    assert.equal(await page.locator('#gm-stars').getByText('MVP',{exact:true}).count(),1);
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.ms-team-card[data-focus]')].every(c=>{
      const id=+c.dataset.focus,s=PH.game.G.stats[id];
      return c.querySelector('strong').textContent===PH.game.G.players[id].arch.name &&
        [...c.querySelectorAll('.ms-line span')].every(el=>+el.querySelector('b').textContent===(s[el.dataset.key]||0));
    })));
    for(const [width,height] of [[1920,1080],[1280,720],[844,390],[390,844],[320,640]]) await check('result',width,height);
    assert.deepEqual(errors,[]);
    console.log('PASS: 全场数据、焦点球员、热度、高阶、球队对比、暂停与继续、MVP 和多分辨率按钮可达性。');
  } finally {await browser.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
