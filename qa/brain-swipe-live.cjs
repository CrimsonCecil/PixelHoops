// node qa/brain-swipe-live.cjs --profile C1.json --games 10 --start 0 [--json] [--root 版本目录]
// 只观察经理人比赛，不指定动作。分母为实际开始的非空接上篮和扣篮，包括后来改传的动作。
// 从首次可见到收步/举球全程跟踪同一个动作。防守选择和实际得手用不同字段核对。
'use strict';
const assert=require('node:assert/strict');
const {run,start,count}=require('./brain-variety.cjs');
const {game:gm}=PH,{G}=gm;
function match(i){
  const actions=new Map(),reads=new Map(),tries=new Map(),started=new WeakSet(),ordinary=new Set();
  let last,loose;
  const g=run(i,f=>{
    const ps=G.players;
    if(loose&&G.ball.poke!==loose.ball){
      const {row,ball,stl,tov}=loose;
      row.recovered=f;
      row.owner=G.ball.state==='held'?G.ball.holder:null;
      row.stolen=G.stats[row.id].stl>stl;
      assert.equal(row.stolen,G.stats[ball.from].tov>tov,'抢断与失误须一起发生');
      if(row.owner!=null&&ps[row.owner].tm!==ps[row.id].tm)assert(!row.stolen);
      loose=null;
    }
    for(const p of ps){
      const a=p.action;
      if(a?.type==='steal'&&!a.cutSpeed&&!a.passSwipe&&!a.passSteal&&a.targetId>=0)ordinary.add(a);
      if((a?.type==='layup'||a?.type==='dunk')&&!a.alley&&!a.oopCatch&&!actions.has(a)){
        actions.set(a,{f,kind:a.type,player:p.arch.key,shooter:p.id,defenders:[]});
      }
    }
    for(const p of ps){
      const a=p.ai?.cutRead,shot=actions.get(a);
      if(!shot)continue;
      const h=ps[shot.shooter];
      let row=shot.defenders.find(r=>r.id===p.id);
      if(!row){
        const gap=h.h-p.h,dist=gm.distHoop(h);
        row={f,kind:a.type,id:p.id,def:p.arch.key,gap:Math.round(1000*gap)/10,dist:+dist.toFixed(3),small:gap>.055&&dist<3.95};
        row.help=PH.T3.T.cover?.helper===p;
        row.finishSwipe=+gm.playProfile(p.arch).finishSwipe.toFixed(3);
        row.tech=+gm.stripSkill(p).toFixed(3);
        row.handle=h.r.hnd;
        shot.defenders.push(row);reads.set(row,shot);
      }
      const swipe=p.action;
      if(swipe?.type==='steal'&&swipe.targetId===h.id&&swipe.cutSpeed&&
         (h.action===a||p.ai.cutAttempt===a||row.f===f)&&!started.has(swipe)){
        assert(row.try==null,'同一人对同一次上篮连续出手');
        row.try=f;row.clock=+G.time.toFixed(3);row.arm=swipe.swipe;started.add(swipe);tries.set(swipe,row);
      }
    }
    const info=G.lastShot;
    // 持球人在捅掉的那一帧即已取消动作，不能依赖他仍在做上篮来回填结果。
    for(const [swipe,row] of tries){
      // 只量出手至判定帧的同侧手掌。扣除脚步和身体转向，慢镜停顿、收手动作不计。
      const d=ps[row.id],hand=d.pose?.stealHand;
      if(d.action===swipe&&d.anim==='steal'&&hand&&hand.side===swipe.ready?.side&&row.sample!==G.time){
        const palm=PH.dishRig(d)['hand'+hand.side],c=Math.cos(d.face),s=Math.sin(d.face);
        const x=palm[0]-d.x,y=palm[1]-d.y,origin=swipe.ready.local;
        const move=Math.hypot(x*s-y*c-origin[0],x*c+y*s-origin[1],palm[2]-d.z-origin[2]);
        row.travel=Math.max(row.travel||0,+move.toFixed(3));row.sample=G.time;
        if(move>=.04){row.visible??=f;row.frames=(row.frames||0)+1;}
      }
      if(!swipe.done&&d.action===swipe)continue;
      tries.delete(swipe);delete row.sample;
      if(!swipe.done||swipe.cutAt!==G.time){row.interrupted=f;continue}
      row.hit=f;
      if(swipe.cutDt===0){
        assert(swipe.liveSwipe&&swipe.touched&&row.visible!=null,'提前截球必须有主动预判、同侧挥臂与本帧触球');
        row.early=true;
      }
      if(swipe.cutChance!=null)row.chance=+swipe.cutChance.toFixed(3);
      if(swipe.touched)row.touched=true;
      if(!swipe.poked)continue;
      if(swipe.touched)assert.equal(swipe.reach.arm?1:-1,row.arm,'触球时换手');
      const src=reads.get(row),b=G.ball.poke;
      assert.equal(swipe.cutShooter,src.shooter);
      if(b?.by===row.id&&b.from===src.shooter&&b.t===G.time){
        row.poke=true;
        loose={row,ball:b,stl:G.stats[row.id].stl,tov:G.stats[b.from].tov};
      }
      if(info!==last&&info?.stripBlock&&info.who===src.shooter)row.cutBlock=true;
      assert(!!row.poke!==!!row.cutBlock,JSON.stringify({i,src}));
      const k=PH.dishRig(d),palm=k[row.arm<0?'handL':'handR'];
      const diff=Math.hypot(palm[0]-G.ball.x,palm[1]-G.ball.y,palm[2]-G.ball.z);
      assert(swipe.touched&&diff<=PH.render.BALL_R+1e-6,JSON.stringify({i,f,row,diff}));
      row.handGap=+diff.toFixed(4);
    }
    last=info;
  });
  const box=Object.fromEntries(['fga','fg','stl','blk','tov','pf'].map(key=>[key,G.stats.reduce((n,p)=>n+(p[key]||0),0)]));
  return {i,seed:g.seed,keys:g.keys,score:g.score,box,ordinary:ordinary.size,starts:actions.size,looks:[...actions.values()].filter(s=>s.defenders.length)};
}
const games=Array.from({length:count},(_,j)=>match(start+j));
const looks=games.flatMap(g=>g.looks),rows=looks.flatMap(s=>s.defenders);
const rates=rs=>({reads:rs.length,tries:rs.filter(r=>r.try!=null).length,hitFrame:rs.filter(r=>r.hit!=null).length,
  interrupted:rs.filter(r=>r.interrupted!=null).length,visible:rs.filter(r=>r.visible!=null).length,touched:rs.filter(r=>r.touched).length,poke:rs.filter(r=>r.poke).length,stolen:rs.filter(r=>r.stolen).length,cutBlock:rs.filter(r=>r.cutBlock).length});
const total={games:games.length,starts:games.reduce((n,g)=>n+g.starts,0),seen:looks.length,
  noMotion:games.filter(g=>!g.looks.some(s=>s.defenders.some(r=>r.visible!=null))).length,
  noCut:games.filter(g=>!g.looks.some(s=>s.defenders.some(r=>r.poke||r.cutBlock))).length,
  attempted:looks.filter(s=>s.defenders.some(r=>r.try!=null)).length,all:rates(rows),layup:rates(rows.filter(r=>r.kind==='layup')),dunk:rates(rows.filter(r=>r.kind==='dunk')),small:rates(rows.filter(r=>r.small)),other:rates(rows.filter(r=>!r.small))};
if(process.argv.includes('--json'))console.log(JSON.stringify({games,total}));
else console.log(total);
