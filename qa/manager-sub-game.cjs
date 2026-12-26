// 本地五人名单实战回归。只点真实轮换和结算界面，不代写比赛分数或手动调用换人。
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const {chromium} = require(process.env.PH_PLAYWRIGHT || 'playwright');

(async()=>{
  const {startServer}=await import('../tencent/server.mjs');
  const server=await startServer({port:0,host:'127.0.0.1',staticDir:path.resolve(__dirname,'..'),selfApi:true,
    dbFile:':memory:',turnSecret:'',turnHost:''});
  const browser=await chromium.launch({args:['--mute-audio'],executablePath:process.env.CHROME_PATH || undefined});
  try {
    const origin='http://127.0.0.1:'+server.port, errors=[];
    const page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block',reducedMotion:'reduce'});
    page.setDefaultTimeout(7000);
    page.on('pageerror',e=>errors.push(e.stack));
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.addInitScript(()=>localStorage.setItem('ph_autofs','off'));
    await page.goto(origin+'/?mode=manager&opening=0&form=0',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('#manager-board > *');
    const team=['curry','giannis','sengun'], reserves=['naw','yao'];
    await page.evaluate(({team,reserves})=>{
      const m=PH.manager;
      localStorage.setItem(m.key,JSON.stringify({...m.get(),team,reserves,pack:null,coachId:6}));
      PH.managerView.open();
      PH.game.seed(27);window.advanceTime(17);
    },{team,reserves});
    const click=s=>page.locator(s).click();
    const shot=async name=>{
      if(!process.env.PH_SHOTS) return;
      fs.mkdirSync(process.env.PH_SHOTS,{recursive:true});
      await page.screenshot({path:path.join(process.env.PH_SHOTS,'sub-'+name+'.png'),animations:'disabled'});
    };
    await click('[data-act=start]');
    // 真实死球才执行换人。回放期间不点战术按钮，跳过演出只跳表现。
    const advance=mode=>page.evaluate(mode=>{
      const g=PH.game.G, r=PH.T3.T.manager.rotation;
      if(g.intro) PH.game.introEnd();
      const ready=()=>!g.replay && g.phase==='live' && (mode!=='score'||g.score[0]>0);
      for(let i=0;i<260;i++){
        PH.managerCutin.skip();
        if(mode==='end' ? g.phase==='over' : mode==='sub' ? !r.pending : ready()) break;
        window.advanceTime(mode==='end'?5000:500);
      }
      PH.managerCutin.skip();
      if(mode==='end') window.advanceTime(2400);
      else if(mode==='sub' ? !!r.pending : !ready()) throw Error('未能到达 '+mode+' '+g.phase+' '+g.score);
    },mode);
    const floor=()=>page.evaluate(()=>PH.game.G.players.slice(0,3).map(p=>p.arch.key));
    const sub=async(slot,key,second)=>{
      await advance('live');
      const before=await floor(), out=before[slot];
      await click('#gm-change');
      const health=await page.locator('#gm-break .mb-player').evaluateAll(cards=>cards.map(c=>{
        const key=c.querySelector('canvas').dataset.gmFace;
        return [key,parseInt(c.querySelector('.mb-energy').textContent),Math.round(PH.T3.T.manager.rotation.energy(key))];
      }));
      assert.equal(health.length,5);
      for(const [key,shown,value] of health) assert.equal(shown,value,key);
      const batch=[{slot,key}];
      if(second) batch.push(second);
      for(const s of batch) await click('#gm-break [data-mb-slot="'+s.slot+'"]');
      for(const s of batch) await click('#gm-break [data-mb-reserve="'+s.key+'"]');
      assert.deepEqual(await page.evaluate(()=>PH.T3.T.manager.rotation.pending),batch);
      assert.deepEqual(await floor(),before);
      await click('#gm-break [data-act=resume]');
      if (second) {
        await click('#gm-change');
        assert.equal(await page.locator('#gm-break [data-mb-undo]').count(),2);
        await click('#gm-break [data-act=resume]');
        const plays=await page.evaluate(()=>{
          const r=PH.T3.T.manager.rotation;
          for(let i=0;i<260 && r.pending;i++) {
            PH.managerCutin.skip();
            window.advanceTime(500);
          }
          return [...document.querySelectorAll('#gm-cutin [data-side="0"] .mc-play span')].map(s=>s.textContent);
        });
        assert.deepEqual(plays,['亚历山大-沃克 换下 库里','姚明 换下 申京']);
      }
      await advance('sub');
      for(const s of batch) before[s.slot]=s.key;
      assert.deepEqual(await floor(),before);
      return out;
    };
    // 先实际换一次再重新开球，避免旧球衣、替补统计或录像串到下一局。
    await sub(0,'naw',{slot:2,key:'yao'});
    await advance('live');
    await page.evaluate(()=>{window.previousTape=PH.TAPE.current();});
    await page.keyboard.press('Escape');
    await click('#btn-restart');
    assert.deepEqual(await floor(),team);
    assert.deepEqual(await page.evaluate(()=>{
      const g=PH.game.G,r=PH.T3.T.manager.rotation;
      return [g.score,r.reserves,r.pending,r.extras(),g.players.map(p=>r.energy(p)),window.previousTape===PH.TAPE.current()];
    }),[[0,0],reserves,null,[],[100,100,100,100,100,100],false]);
    await advance('score');
    const lineups=[team];
    await page.evaluate(()=>{
      const g=PH.game.G;
      window.originalFrame=JSON.stringify(g.tape.frames[0]);
      window.originalStats=new Map(g.players.slice(0,3).map(p=>[p.arch.key,g.stats[p.id]]));
    });
    const box=async(n,final=false)=>{
      if(!final){await advance('live');await click('#gm-stats');}
      await page.waitForSelector('#over.gm-scoreboard:visible');
      const result=await page.evaluate(()=>{
        const g=PH.game.G, r=PH.T3.T.manager.rotation, cells=['PTS','REB','AST','STL','BLK'];
        const numbers=row=>cells.map(k=>Number(row.querySelector('td[data-stat="'+k+'"]').textContent));
        const team=[...document.querySelectorAll('#over-stats .b3t')].map((table,t)=>{
          const people=g.players.filter(p=>p.tm===t).map(p=>({arch:p.arch.key,stats:g.stats[p.id]}));
          if(!t) people.push(...r.extras());
          const rows=[...table.querySelectorAll('.b3r')].map(row=>{
            const name=row.querySelector('.b3p b').firstChild.textContent;
            const {arch,stats}=people.find(p=>PH.game.ARCH[p.arch].name===name);
            if(!t){
              if(window.originalStats.has(arch) && window.originalStats.get(arch)!==stats) throw Error('统计归属错误 '+arch);
              window.originalStats.set(arch,stats);
            }
            return {arch,name,actual:numbers(row),expected:cells.map(c=>stats[c.toLowerCase()]||0),
              mvp:!!row.querySelector('[data-testid=b3-mvp]')};
          });
          return {rows,total:numbers(table.querySelector('.b3s')),score:g.score[t],heading:+table.querySelector('.b3-team b').textContent};
        });
        return {team,winner:g.winner,star:document.querySelector('#gm-stars .ms-team-card:has(.ms-best) strong')?.textContent};
      });
      const mvps=[];
      for(const [i,t] of result.team.entries()){
        assert.equal(t.rows.length,i?3:n);
        assert.equal(new Set(t.rows.map(p=>p.arch)).size,t.rows.length);
        for(const row of t.rows){
          assert.deepEqual(row.actual,row.expected,row.name);
          if(row.mvp) mvps.push([i,row.name]);
        }
        assert.deepEqual(t.total,t.total.map((_,k)=>t.rows.reduce((s,p)=>s+p.actual[k],0)));
        assert.equal(t.total[0],t.score);
        assert.equal(t.heading,t.score);
      }
      assert.deepEqual(mvps,final?[[result.winner,result.star]]:[]);
      await shot(final?'result':'live-'+n+'-'+lineups.length);
      console.log('数据',result.team.map(t=>t.rows.map(p=>p.name+p.actual[0]).join(' / ')),mvps);
      if(final){
        await click('[data-bo=adv]');
        const ratings=await page.locator('[data-testid=b3-team-'+result.winner+'] .b3r').evaluateAll(rows=>
          rows.map(row=>[!!row.querySelector('[data-testid=b3-mvp]'),Number(row.querySelector('[data-stat=GmSc]').textContent)]));
        assert.equal(ratings.find(([best])=>best)[1],Math.max(...ratings.map(([,n])=>n)));
        await click('[data-bo=adv]');
      }else{
        const heat='#over-stats .b3r td:is(.g1,.g2,.g3),#gm-stars .ms-high';
        assert.ok(await page.locator(heat).count()>0);
        await click('[data-bo=heat]');assert.equal(await page.locator(heat).count(),0);
        await click('[data-bo=heat]');assert.ok(await page.locator(heat).count()>0);
        await click('#gm-stats-close');
      }
    };
    await box(3);
    // 换下有得分记录的首发，换上两名替补，再把第一位首发换到另一个位置。
    const slot=await page.evaluate(()=>PH.game.G.stats.slice(0,3).findIndex(s=>s.pts>0));
    assert.ok(slot>=0);
    const scorer=await sub(slot,'naw');
    lineups.push(await floor());
    const energy=()=>page.evaluate(k=>PH.T3.T.manager.rotation.energy(k),scorer);
    const tired=await energy();
    assert.ok(tired<100);
    await box(4);
    await sub((slot+1)%3,'yao');
    lineups.push(await floor());
    await box(5);
    assert.ok(await energy()>tired);
    await sub((slot+2)%3,scorer);
    lineups.push(await floor());
    await box(5);
    await advance('end');
    await box(5,true);
    const tape=await page.evaluate(()=>{
      const {frames,meta}=PH.TAPE.current();
      return [meta.camera,window.originalFrame===JSON.stringify(frames[0]),
        [...new Set(frames.flatMap(f=>f.p.slice(0,3).map(p=>p.key)))].sort(),PH.manager.get().team,PH.manager.get().reserves];
    });
    assert.deepEqual(tape,['manager',true,[...team,...reserves].sort(),team,reserves]);
    // 将本场完整录像存入测试内存服，读取每段阵容的中间帧，核对来回拖动时实际绘制的三位球员。
    await click('#replay-save-over');
    await page.locator('#replay-input').fill('五人轮换验收');
    await shot('save');
    await click('#replay-ok');
    await page.waitForSelector('#replay-save-over.saved',{timeout:20000});
    const playback=await page.evaluate(async()=>{
      const [row]=await PH.TAPE.list(), v=PH.tapeView;
      await v.load(row.id,0,false);
      if(!v.row) throw Error(document.querySelector('#tape-list-status').textContent);
      const {frames}=v.row.tape,segments=[];
      for(const f of frames){
        const key=f.p.slice(0,3).map(p=>p.key).join('/');
        if(segments.at(-1)?.key!==key) segments.push({key,start:f.t});
        segments.at(-1).end=f.t;
      }
      const draw=PH.render.render, shown=[];
      try{
        PH.render.render=(g,...args)=>{
          shown.push(g.players.slice(0,3).map(p=>{
            if(p.arch.name!==p.name || p.arch.key!==p.key) throw Error('录像名牌错误 '+p.key);
            return p.arch.key;
          }));
          return draw(g,...args);
        };
        for(const {start,end} of [...segments,...segments.slice().reverse()]){
          window.tapeSeek((start+end)/2-frames[0].t);
          v.render(0);
        }
      }finally{PH.render.render=draw;}
      return [shown,!!PH.T3.T.manager];
    });
    assert.deepEqual(playback,[[...lineups,...lineups.slice().reverse()],false]);
    assert.deepEqual(errors,[]);
    console.log('PASS 经理人五人实战、跨位回场、重开、体力、场中与结算统计、热度、MVP、本地录像保存与拖动回放、长期名单。');
  } finally { await browser.close();await server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
