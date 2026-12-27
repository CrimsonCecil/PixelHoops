// node qa/brain-swipe-live.cjs --profile C1.json --games 10 --start 0 [--json] [--root 版本目录]
// 只观察经理人比赛，不指定动作。分母为实际开始的非空接上篮，包括后来改传的动作。
// 从首次可见到收步/举球全程跟踪同一个动作。防守选择和实际得手用不同字段核对。
'use strict';
const assert=require('node:assert/strict');
const {run,start,count}=require('./brain-variety.cjs');
const {game:gm}=PH,{G}=gm;
function match(i){
  const actions=new Map(),reads=new Map(),tries=new Map();
  let last;
  const g=run(i,f=>{
    const ps=G.players;
    for(const p of ps){
      const a=p.action;
      if(a?.type==='layup'&&!a.alley&&!actions.has(a)){
        actions.set(a,{f,player:p.arch.key,shooter:p.id,defenders:[]});
      }
    }
    for(const p of ps){
      const a=p.ai?.cutRead,shot=actions.get(a);
      if(!shot)continue;
      const h=ps[shot.shooter];
      let row=shot.defenders.find(r=>r.id===p.id);
      if(!row){
        const gap=h.h-p.h,dist=gm.distHoop(h);
        row={f,id:p.id,def:p.arch.key,gap:Math.round(1000*gap)/10,dist:+dist.toFixed(3),small:gap>.055&&dist<3.95};
        shot.defenders.push(row);reads.set(row,shot);
      }
      const swipe=p.action;
      if(swipe?.type==='steal'&&swipe.targetId===h.id&&h.action===a&&!tries.has(swipe)){
        assert(row.try==null,'同一人对同一次上篮连续出手');
        row.try=f;row.arm=swipe.swipe;tries.set(swipe,row);
      }
    }
    const info=G.lastShot;
    // 持球人在捅掉的那一帧即已取消动作，不能依赖他仍在做上篮来回填结果。
    for(const [swipe,row] of tries){
      if(row.hit!=null||!swipe.done)continue;
      row.hit=f;
      if(swipe.touched)row.touched=true;
      if(!swipe.poked)continue;
      if(swipe.touched)assert.equal(swipe.reach.arm?1:-1,row.arm,'触球时换手');
      const src=reads.get(row),b=G.ball.poke;
      assert.equal(swipe.cutShooter,src.shooter);
      if(b?.by===row.id&&b.from===src.shooter&&b.t===G.time)row.poke=true;
      if(info!==last&&info?.stripBlock&&info.who===src.shooter)row.cutBlock=true;
      assert(!!row.poke!==!!row.cutBlock,JSON.stringify({i,src}));
    }
    last=info;
  });
  const box=Object.fromEntries(['fga','fg','stl','blk','tov','pf'].map(key=>[key,G.stats.reduce((n,p)=>n+(p[key]||0),0)]));
  return {i,seed:g.seed,score:g.score,box,starts:actions.size,looks:[...actions.values()].filter(s=>s.defenders.length)};
}
const games=Array.from({length:count},(_,j)=>match(start+j));
const looks=games.flatMap(g=>g.looks),rows=looks.flatMap(s=>s.defenders);
const rates=rs=>({reads:rs.length,tries:rs.filter(r=>r.try!=null).length,hitFrame:rs.filter(r=>r.hit!=null).length,
  touched:rs.filter(r=>r.touched).length,poke:rs.filter(r=>r.poke).length,cutBlock:rs.filter(r=>r.cutBlock).length});
const total={games:games.length,starts:games.reduce((n,g)=>n+g.starts,0),seen:looks.length,
  attempted:looks.filter(s=>s.defenders.some(r=>r.try!=null)).length,all:rates(rows),small:rates(rows.filter(r=>r.small)),other:rates(rows.filter(r=>!r.small))};
if(process.argv.includes('--json'))console.log(JSON.stringify({games,total}));
else console.log(total);
