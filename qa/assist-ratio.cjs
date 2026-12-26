// 在本机内存服注入已知的助攻和失误，检查各赛制的实际数据页和结算。
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require(process.env.PH_PLAYWRIGHT || 'playwright');
(async()=>{
  const {startServer}=await import('../tencent/server.mjs');
  const server=await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,
    dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  const origin='http://127.0.0.1:'+server.port;
  try {
    for (const mode of ['manager','t5','t3','cpu','2p','king']) {
      const page=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];
      page.setDefaultTimeout(6500);
      page.on('pageerror',e=>{ errors.push(e.message);console.error(e.stack); });
      await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
      const shot=async tag=>{
        if(!process.env.PH_SHOTS) return;
        fs.mkdirSync(process.env.PH_SHOTS,{recursive:true});
        await page.screenshot({path:path.join(process.env.PH_SHOTS,'ratio-'+mode+'-'+tag+'.png')});
      };
      await page.addInitScript(()=>{
        localStorage.setItem('ph_autofs','off');
        localStorage.setItem('ph_manager_v1',JSON.stringify({team:['curry','giannis','sengun'],reserves:['naw','yao'],
          pack:null,coachId:6,wins:[],losses:0,plan:{core:-1,attack:'auto',defense:'auto'},last:null,exhibitions:0}));
      });
      const manager=mode==='manager', trio=manager || mode==='t3';
      await page.goto(origin+'/?opening=0&form=0'+(manager?'&mode=manager':''),{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>!!window.advanceTime);
      await page.evaluate(()=>{PH.game.seed(27);advanceTime(0);});
      if(manager) await page.click('[data-act=start]');
      else {
        await page.getByTestId('home-solo').click();
        await page.getByTestId('solo-'+(['cpu','2p'].includes(mode)?'1v1':mode)).click();
        if(mode==='2p') await page.getByTestId('mode-2p').click();
        await page.getByTestId('btn-start').click();
        if(mode==='king') await page.getByTestId('king-go').click();
      }
      await page.evaluate(()=>{if(PH.game.G.intro)PH.game.introEnd();advanceTime(4100);});
      if(mode==='t5') {
        await page.evaluate(()=>{
          const T=PH.T5.T;
          PH.game.G.stats.forEach(s=>s.tov=0);
          for(const tm of T.tm) tm.ros.forEach(r=>Object.assign(r.st,{ast:0,tov:0}));
          const on=T.tm[0].ros.filter(r=>r.slot>=0);
          Object.assign(on[0].st,{ast:5,tov:2});
          Object.assign(on[1].st,{ast:2,tov:0});
          Object.assign(T.tm[0].ros.find(r=>r.slot<0).st,{ast:0,tov:1});
          Object.assign(T.tm[1].ros[0].st,{ast:4,tov:0});
          PH.box5.open('box0');
        });
        for(const live of [true,false]) {
          if(!live) await page.evaluate(()=>{
            PH.box5.close();
            Object.assign(PH.T5.T,{phase:'over',phaseT:3,winner:0});advanceTime(20);
          });
          const tab=live?'data-b5':'data-o5', root=page.locator(live?'#b5-body':'#o5-box');
          if(live) {
            for(const [width,height] of [[390,844],[844,390],[1366,768]]) {
              await page.setViewportSize({width,height});
              await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
              const clock=await page.locator('#b5-head .shot-tab').boundingBox();
              const tabs=await page.locator('#b5-tabs').boundingBox();
              assert.ok(tabs.y>=clock.y+clock.height, '进攻时钟遮挡 5V5 页签 '+JSON.stringify({width,tabs,clock}));
              await page.click('[data-b5=cmp]');
              await page.click('[data-b5=box0]');
              await shot(width);
            }
          }
          for (const id of ['box0','pass0','box1','pass1','cmp']) {
            await page.click('['+tab+'="'+id+'"]');
            await shot((live?'live-':'end-')+id);
            if(id==='cmp') {
              assert.deepEqual(await root.locator('tr').filter({hasText:'助失比'}).locator('td').allTextContents(),['2.3','助失比','∞']);
              continue;
            }
            const heads=await root.locator('thead th').allTextContents(),i=heads.indexOf('助失比');
            assert.ok(i>0 && ['助攻','AST'].includes(heads[i-1]));
            assert.equal(await root.locator('tr.tot td').nth(i).textContent(),id.endsWith('0')?'2.3':'∞');
            if(id.endsWith('0')) {
              const values=await root.locator('tr.on,tr.bn').evaluateAll((rs,i)=>rs.map(r=>r.cells[i].textContent),i);
              for(const v of ['2.5','∞','—','0.0']) assert.ok(values.includes(v),v);
            }
          }
        }
      } else {
        if(trio) await page.evaluate(()=>{
          const g=PH.game.G;
          [[5,2,10],[2,0,6],[0,1,4],[1,4,7],[0,0,5],[2,1,4]].forEach(([ast,tov,pts],i)=>Object.assign(g.stats[i],{ast,tov,pts}));
          g.stats.forEach(s=>Object.assign(s,{fg:0,fga:0,ftm:0,fta:0,tp:0,tpa:0,oreb:0,reb:0,stl:0,blk:0}));
          Object.assign(g.stats[0],{fg:4,fga:7,ftm:1,fta:2,tp:1,tpa:3,oreb:1,reb:3,blk:1});
          Object.assign(g.stats[1],{fg:2,fga:5,ftm:2,fta:2,oreb:2,reb:4,stl:1});
          Object.assign(g.stats[2],{fg:2,fga:4,reb:2});
          Object.assign(g.stats[3],{fg:3,fga:5,tp:1,tpa:2,oreb:1,reb:4,stl:1});
          Object.assign(g.stats[4],{fg:2,fga:6,ftm:1,fta:2,reb:2,stl:1,blk:1});
          Object.assign(g.stats[5],{fg:2,fga:5,reb:4});
          g.score[0]=20;g.score[1]=16;
        });
        const check=async live=>{
          for(const view of ['box','11cat','9cat']) {
            await page.click('[data-bv="'+view+'"]');
            const table=page.locator('#over-stats');
            const yahoo = view === '11cat';
            assert.equal(await table.locator('thead th').filter({hasText:'助失比'}).count(),trio || yahoo ? 1 : 0);
            if (yahoo) {
              assert.deepEqual(await table.locator('thead th').allTextContents(),
                ['球员','投篮%','罚球%','三分命中','得分','前板','篮板','助攻','抢断','盖帽','失误','助失比','胜项']);
              if (trio) {
                const total = table.locator('.b3s').first();
                assert.deepEqual((await total.locator('td').allTextContents()).slice(1,12),
                  ['50.0%','75.0%','1','20','3','9','7','1','1','3','2.333']);
                assert.equal(await total.locator('[data-stat=ASTTO].cwin').count(),1);
              } else {
                const cells = await table.locator('tbody tr').first().locator('td').allTextContents();
                assert.equal(cells[7],'—');
                assert.equal(cells[11],'—');
                await shot('end-11cat');
              }
            }
            if(trio) {
              const col='td[data-stat=ASTTO]';
              assert.equal(await table.locator('[data-testid=b3-row-0] '+col).textContent(),yahoo?'2.500':'2.5');
              assert.equal(await table.locator('[data-testid=b3-row-1] '+col).textContent(),'∞');
              assert.equal(await table.locator('.b3s '+col).first().textContent(),yahoo?'2.333':'2.3');
              await shot((live?'live-':'end-')+view);
            }
          }
          if(trio) {
            await page.click('[data-bv=totals]');
            assert.deepEqual(await page.locator('#over-stats tr[data-stat=ASTTO] td').allTextContents(),['2.3','0.6']);
          }
        };
        if(manager) {
          await page.click('#gm-change');
          const cell=page.locator('[data-mb-detail=curry] [data-stat=ASTTO]');
          assert.match(await cell.textContent(),/2\.5$/);
          await shot('command');
          for (const width of [320,390,844]) {
            await page.setViewportSize({width,height:width===844?390:844});
            await shot(width);
          }
          await page.setViewportSize({width:1366,height:768});
          await page.click('[data-act=resume]'); await page.click('#gm-stats');
          await check(true); await page.click('#gm-stats-close');
        }
        await page.evaluate(()=>{Object.assign(PH.game.G,{phase:'over',phaseT:3,winner:0});advanceTime(20);});
        await check(false);
      }
      assert.deepEqual(errors,[]); await page.close();
      console.log('PASS',mode);
    }
  } finally { await browser.close(); await server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
