// node qa/brain-chase.cjs --games 8 [--root path] [--profile file] [--lineup mixed|stars|ajay] [--start 0] [--seed 431207] [--json]
// 经理人 3v3。以最后承担出手的动作分上篮（含抛投）、扣篮、跳投和补篮。只统计实记 FGA、FG、BLK 和加罚。
// 合球后离手前和飞行中都可能被盖；不读 AI 选择、特效或解说。没有记 FGA 的投篮犯规另列。
'use strict';
const assert=require('node:assert/strict');
const round=x=>Math.round(x*1000)/1000;
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const tally=(a,fn)=>a.filter(fn).length;
const ratio=(n,d)=>d?round(n/d):null;
const winding=p=>['layup','dunk','shot'].includes(p.type);
function measure(i,run){
  const {game:{G},T3,render:{HOOP}}=PH;
  const frames=[],actors=[],blks=[],fouls=[],attempts=[],jumps=[],actions=[],prev=[],air=new WeakMap();
  const seenLabels=new WeakSet();
  let last,ft;
  const g=run(i,f=>{
    const info=G.lastShot,t=G.time;let fouler;
    const a=G.players.map((p,id)=>{
      const b=p.action,s=G.stats[id];
      if(!f)actors.push({id,tm:p.tm,key:p.arch.key,height:p.h,lay:round(p.r.lay),close:round(p.r.close),dunk:round(p.r.dunk),blk:round(p.r.blk),vert:round(p.r.vert),speed:round(p.r.spd)});
      if(b?.type==='block'&&b!==actions[id]){
        const jump={id,f,reb:!!b.reb};
        jumps.push(jump);air.set(b,jump);
      }
      // 实战中只允许实记 BLK 的同一帧出现追帽文字，压迫扣篮失手不能冒领。
      if(PH.game.t5.chaseRead3)for(const v of G.floats){
        if(v.pid!==id||!v.prominent||!['追身大帽','追身钉板'].includes(v.text)||seenLabels.has(v))continue;
        seenLabels.add(v);
        assert(s.blk>(prev[id]?.blk||0),'追身提示没有对应技术统计 '+i+'/'+f);
        if(v.text==='追身钉板')assert(b?.pinQ,'提示钉板时须有真实钉板轨迹');
      }
      if(s.blk>(prev[id]?.blk||0)){
        // 离手同帧，后更新的防守人起跳时已看到空中球，动作会带 reb。只有同一跳升空并实记 BLK 才纳入。
        const jump=air.get(b)??air.get(actions[id]);
        if(jump?.reb)assert(air.get(b)===jump&&p.z>.18,'争板动作未验证到封盖接触 '+i+'/'+f);
        blks.push({id,f,who:info?.who,jump});
      }
      if(s.fga>(prev[id]?.fga||0))attempts.push({id,f,name:info!==last?info?.name:null,
        effective:info!==last?info?.effectiveContest??info?.contest:null});
      if(s.pf>(prev[id]?.pf||0))fouler=id;
      actions[id]=b;prev[id]={blk:s.blk,fga:s.fga,pf:s.pf};
      return {x:p.x,y:p.y,type:b?.type,chase:!!b?.chase,rim:!!b?.rimB,
        mark:T3.T.marks.get(p)?.id,opp:p.opp?.id,reb:!!b?.reb};
    });
    if(G.ft&&G.ft!==ft&&G.phase==='foul'){
      // 罚球在球落下后才结算，恢复到吹罚接触时刻；犯规人按同帧技术统计 PF 增量取值。
      const when=G.foulStop?.contactAt??t,contact=when>=t-1e-6?f:frames.findLastIndex(x=>x.t<=when+1e-6);
      assert(contact>=0&&fouler!=null,'罚球缺少接触时间或记账犯规人 '+i+'/'+f);
      fouls.push({id:G.ft.id,f,and:G.ft.and,fouler,contact});
    }
    ft=G.ft;last=info;frames.push({f,t,a});
  });
  assert.equal(g.shots.length,attempts.length);
  assert.equal(blks.length,G.stats.reduce((n,x)=>n+(x.blk||0),0));
  const shots=g.shots.map((shot,k)=>{
    const row=attempts[k];assert.equal(row.f,shot.frame+1);assert.equal(row.id,shot.id);
    return {...shot,...row};
  });
  return analyze({i,seed:g.seed,score:g.score,actors,hoop:HOOP,blks,fouls,jumps,shots,frames});
}

// 固定进攻开始合球时指向篮筐的轴。防止篮下交叉、过筐、扣篮撞开对手后，把原本的正面护框误算成追帽。
function bearing(a,b,u){
  const x=b.x-a.x,y=b.y-a.y,forward=x*u.x+y*u.y,wide=Math.abs(x*u.y-y*u.x);
  const rear=forward<-.25&&forward<-.30*gap(a,b);
  return {front:round(forward),lateral:round(wide),dir:rear?(-forward>=wide?'behind':'rearSide'):forward>=wide?'front':'wing'};
}
function analyze(g){
  const {actors,hoop,frames,jumps,blks,fouls}=g,used=new Set();
  const misses=fouls.filter(x=>!x.and).map(x=>({id:x.id,f:x.contact,noFGA:true,made:false}));
  const events=[...g.shots,...misses].sort((a,b)=>a.f-b.f);
  const rows=events.map((s,k)=>{
    const {f,id}=s,next=events[k+1]?.f??Infinity;
    const block=blks.find(b=>b.f>=f&&b.f<next),foul=fouls.find(b=>b.contact>=f&&b.contact<next);
    if(block){assert.equal(block.who,id);assert(!s.made);}
    if(foul){assert.equal(foul.id,id);assert.equal(!!foul.and,s.made);}
    // 发生接触会清空动作，取上一帧；空中改上篮仍从最初合球计算。
    let first=f;
    const p=frames[f].a[id],end=winding(p)?p:frames[f-1].a[id];
    const kind=winding(end)?end.type:p.reb?'putback':'other';
    if(winding(end))while(first>0&&winding(frames[first-1].a[id]))first--;
    const start=frames[first],finish=frames[block?.f??f],from=start.a[id],to=finish.a[id];
    const len=gap(from,hoop)||1,u={x:(hoop.x-from.x)/len,y:(hoop.y-from.y)/len};
    const progress=(a,b)=>(b.x-a.x)*u.x+(b.y-a.y)*u.y;
    const advance=progress(from,to);
    const defenders=actors.filter(q=>q.tm!==actors[id].tm).map(q=>{
      const d=q.id,a=start.a[d],b=finish.a[d],blocked=block?.id===d;
      // 排除争板跳、上一投残留动作。刚提前起跳或离手后追上实记封盖也计入，同一次起跳不跨两投计数。
      const jump=jumps.findLast(j=>j.id===d&&j.f<=finish.f&&!used.has(j)&&(blocked?j===block.jump:!j.reb)&&
        (frames[j.f].t>=start.t-.12||blocked&&frames[j.f].t>=finish.t-1));
      if(jump)used.add(jump);
      if(blocked)assert(jump,'实记封盖缺跳起动作，需查帧 '+g.i+'/'+finish.f);
      const at=jump?frames[jump.f]:null,origin=bearing(from,a,u);
      const takeoff=at?bearing(at.a[id],at.a[d],u):null;
      // 对位外临时补位与已经接防持球人的队友分列。两队可以选同名球员，所有配对用场上槽位。
      const base=a.mark??a.opp,helper=base!==id&&a.opp!==id,takeover=base!==id&&a.opp===id;
      const moved=progress(a,b),distance=gap(b,to),close=gap(a,to)-distance;
      const assist=helper&&(!!jump||close>=.75&&distance<=2.5);
      // 空补代理只看明确的远端低干扰，未封盖、漏投或干扰低单独一项不足以判无效。
      const empty=assist&&!block&&distance>1.7&&s.effective!=null&&s.effective<.25;
      const trail=['behind','rearSide'].includes(origin.dir)&&advance>=.35&&moved>=.60&&moved-advance>=.25;
      const chase=!!jump&&(b.chase||at.a[d].chase),rim=!!jump&&(b.rim||at.a[d].rim);
      return {id:d,key:q.key,blk:q.blk,origin,takeoff,takeover,jump:jump?.f??null,helper,assist,empty,blocked,trail,
        chase,rim,rebBlock:!!jump?.reb,advance:round(moved),distance:round(distance),close:round(close)};
    });
    const lead=defenders.find(d=>d.blocked)||defenders.reduce((a,b)=>a.distance<=b.distance?a:b);
    return {i:g.i,f,id,key:actors[id].key,lay:actors[id].lay,start:first,advance:round(advance),name:s.name,kind,made:s.made,
      effective:s.effective==null?null:round(s.effective),and:foul?.and||0,fouler:foul?.fouler??null,noFGA:!!s.noFGA,block:block?.f??null,
      lead:lead.key,leadId:lead.id,direction:lead.origin.dir,defenders};
  });
  assert.equal(tally(rows,s=>s.block),blks.length);
  assert.equal(tally(rows,s=>s.and),tally(fouls,x=>x.and));
  assert.equal(tally(rows,s=>s.fouler!=null),fouls.length);
  return {i:g.i,seed:g.seed,score:g.score,actors,missedFoulTrips:misses.length,rows:rows.filter(s=>!s.noFGA),misses:rows.filter(s=>s.noFGA)};
}

function outcomes(rows){
  const fg=tally(rows,s=>s.made),d=rows.flatMap(s=>s.defenders);
  return {fga:rows.length,fg,rate:ratio(fg,rows.length),blocks:tally(rows,s=>s.block),
    and2:tally(rows,s=>s.and===2),and3:tally(rows,s=>s.and===3),withDefensiveJump:tally(rows,s=>s.defenders.some(x=>x.jump)),
    jumps:tally(d,x=>x.jump),help:tally(d,x=>x.assist),helpJumps:tally(d,x=>x.assist&&x.jump),
    helpBlocks:tally(d,x=>x.assist&&x.blocked),emptyHelp:tally(d,x=>x.empty),trailBlocks:tally(d,x=>x.trail&&x.blocked)};
}
function by(a,key,fn){
  return Object.fromEntries([...new Set(a.map(key))].sort().map(k=>[k,fn(a.filter(x=>key(x)===k))]));
}
function defense(d){
  const jumped=d.filter(x=>x.jump),blocked=d.filter(x=>x.blocked);
  return {jumps:jumped.length,blk:blocked.length,trailJumps:tally(jumped,x=>x.trail),trailBlk:tally(blocked,x=>x.trail),
    flagJumps:tally(jumped,x=>x.chase),flagBlk:tally(blocked,x=>x.chase),rimBlk:tally(blocked,x=>x.rim),
    flagTrailBlk:tally(blocked,x=>x.chase&&x.trail),takeoverJumps:tally(jumped,x=>x.takeover),
    takeoverBlk:tally(blocked,x=>x.takeover),help:tally(d,x=>x.assist),helpJumps:tally(jumped,x=>x.assist),
    helpBlk:tally(blocked,x=>x.assist),emptyHelp:tally(d,x=>x.empty)};
}
function foulsByShooter(rows){
  const foulers=rows.map(r=>r.defenders.find(d=>d.id===r.fouler));
  return {trips:rows.length,and2:tally(rows,r=>r.and===2),and3:tally(rows,r=>r.and===3),noFGA:tally(rows,r=>r.noFGA),
    jump:tally(foulers,d=>d.jump),fromRear:tally(foulers,d=>['behind','rearSide'].includes(d.origin.dir)),
    trail:tally(foulers,d=>d.trail),trailJump:tally(foulers,d=>d.trail&&d.jump),flag:tally(foulers,d=>d.chase),
    help:tally(foulers,d=>d.assist),takeover:tally(foulers,d=>d.takeover)};
}
function total(games){
  const rows=games.flatMap(g=>g.rows),def=rows.flatMap(s=>s.defenders);
  const blocks=def.filter(d=>d.blocked),trail=blocks.filter(d=>d.trail);
  const fouls=rows.filter(s=>s.fouler!=null).concat(games.flatMap(g=>g.misses));
  const band=s=>s.lay>=.85?'85+':s.lay>=.75?'75-84':'<75';
  const rim=rows.filter(s=>s.kind==='layup'||s.kind==='dunk');
  return {games:games.length,all:outcomes(rows),missedFoulTrips:games.reduce((n,g)=>n+g.missedFoulTrips,0),
    byKind:by(rows,s=>s.kind,outcomes),allDefense:defense(def),
    layByAbility:by(rows.filter(s=>s.kind==='layup'),band,outcomes),
    shootingFouls:foulsByShooter(fouls),foulsByKind:by(fouls,s=>s.kind,foulsByShooter),
    andOnesByKind:by(fouls.filter(s=>s.and),s=>s.kind,foulsByShooter),
    ordinaryBlocks:blocks.length-trail.length,trailShare:ratio(trail.length,blocks.length),
    trailPerOrdinary:ratio(trail.length,blocks.length-trail.length),
    gamesWithTrail:tally(games,g=>g.rows.some(s=>s.defenders.some(d=>d.trail&&d.blocked))),
    afterReleaseBlk:tally(rows,s=>s.block>s.f),rebBlock:tally(blocks,d=>d.rebBlock),
    behindAtJump:tally(trail,x=>['behind','rearSide'].includes(x.takeoff.dir)),
    byOrigin:by(def,d=>d.origin.dir,defense),byTakeoff:by(def.filter(d=>d.jump),d=>d.takeoff.dir,defense),
    rimByLead:by(rim,s=>s.direction,outcomes),
    rimByShooter:by(rim,s=>s.key,outcomes),byDefender:by(def,d=>d.key,defense),
    byAbility:by(def,d=>d.blk>=.8?'80+':d.blk>=.6?'60-79':'<60',defense)};
}
if(require.main!==module){module.exports={total};return;}
const {run,start,count}=require('./brain-variety.cjs');
const games=Array.from({length:count},(_,k)=>measure(start+k,run)),summary=total(games);
console.log(JSON.stringify(process.argv.includes('--json')?{summary,games}:summary,null,2));
