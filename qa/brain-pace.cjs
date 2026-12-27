// node qa/brain-pace.cjs --games 10 [--start 0] [--seed 431207] [--lineup mixed|ajay|stars] [--plan auto] [--profile file] [--root path] [--json]
// 同 brain-variety 的经理人比赛。计 G.time，不用录像帧数。只由球权、动作和技术统计还原结果。
'use strict';
const assert = require('node:assert/strict');
const {run,start,count} = require('./brain-variety.cjs');
const {game,T3}=PH, {G}=game;
const seconds=x=>x==null?null:Math.round(x*1e6)/1e6;
const plus=(a,key)=>a.reduce((sum,r)=>sum+(r[key]||0),0);
const gap=p=>Math.min(...G.players.filter(q=>q.tm!==p.tm&&!q.off).map(q=>Math.hypot(q.x-p.x,q.y-p.y)));

function measure(i){
  const rows=[], issues=[];
  let r,prev,windup,ftLoose;
  function watch(frame,calls){
    const t=G.time, live=G.phase==='live', h=T3.holder(), b=G.ball;
    const event={t,mode:G.phase,off:G.off,ball:b.state,holder:h?.id,info:G.lastShot};
    // 自动出手、抢板补篮或被盖时可能没有通常的起投动作，宁留空也不倒推起投时间。
    const a=h?.action;
    // 空中扣篮改上篮仍是同一次起步，退回假投或中断后才重新计时。
    const winding=h&&a&&['shot','layup','dunk'].includes(a.type);
    if(winding&&windup?.id!==h.id)windup={id:h.id,t,gap:gap(h)};
    const stats=G.stats;
    event.fga=stats.map(s=>s.fga||0);
    event.tov=stats.map(s=>s.tov||0);
    event.reb=stats.map(s=>s.reb||0);
    event.oreb=stats.map(s=>s.oreb||0);
    // 仅核对可读场上局势的持球拍。跑动、原地等队友也可以有决策，不能按位移判定缺帧。
    event.free=live&&!G.needClear&&h&&!a&&!h.stun&&!h.off&&h.z<=.05&&!T3.T.board;
    event.still=event.free&&Math.hypot(h.vx,h.vy)<.25;
    if(!prev){prev=event;return;}
    const inc=(k,id)=>event[k][id]>prev[k][id];
    const delta=t-prev.t;
    assert(delta>=0,'比赛时钟倒退');
    // 先结算旧球权。同帧可能从扣篮直接进入 dead，也可能失误后对方直接持球。
    if(r){
      r.fullSecs+=delta;
      if(prev.free&&!calls)r.noDecision+=delta;
      if(prev.still)r.stillSecs+=delta;
      const actor=G.players.find(p=>p.tm===r.tm&&inc('fga',p.id));
      const lost=G.players.some(p=>p.tm===r.tm&&inc('tov',p.id));
      if(actor)r.fga++;
      for(const p of G.players)if(p.tm===r.tm&&inc('oreb',p.id))r.oreb++;
      const end=!live||r.tm!==G.off;
      if(!r.status){
        if(actor||lost||end){
          r.status=actor?'shot':lost?'tov':live?'changed':G.phase;
          r.toF=frame;r.firstSecs=t-r.start;
          r.readySecs=r.ready==null?null:t-r.ready;
          if(actor){
            const ls=G.lastShot, info=ls!==prev.info&&ls?.who===actor.id?ls:null;
            const w=windup?.id===actor.id?windup:null;
            r.actor=actor.id;r.startSecs=w?w.t-r.start:null;
            r.actionAt=w&&r.ready!=null?w.t-r.ready:null;
            r.startGap=w?.gap??null;
            r.effective=info?.effectiveContest??info?.contest??null;
            r.blocked=!!info?.blocked;
            if(r.ready==null)issues.push([frame,'未清球即记出手']);
          }
        }else{
          if(!G.needClear&&r.ready==null)r.ready=t;
          if(b.state==='pass'&&prev.ball!=='pass'){
            r.passAll++;
            if(r.ready!=null)r.passReady++;
          }
        }
      }
      if(end){r.finish=G.phase;r.end=t;r=null;}
    }
    // 末罚不中先争散球，争抢时间另列。己方拿回则继续原攻，前场板不新增首攻。
    if(prev.mode==='ft'&&live)ftLoose=t;
    if(!live)ftLoose=null;
    if(live&&!r&&h){
      const last=rows.at(-1);
      if(ftLoose!=null&&last){
        last.ftLoose+=t-ftLoose;
        if(last.tm===G.off){r=last;r.oreb+=+inc('oreb',h.id);}
      }
      ftLoose=null;
      if(!r){
        const source=prev.mode==='check'?'check':inc('reb',h.id)&&!inc('oreb',h.id)?'board':'change';
        r={round:rows.length+1,ff:frame,tm:G.off,source,opener:h.arch.key,start:t,ready:G.needClear?null:t,
          fga:0,oreb:0,passAll:0,passReady:0,fullSecs:0,ftLoose:0,noDecision:0,stillSecs:0};
        rows.push(r);
      }
    }
    if(!winding)windup=null;
    prev=event;
  }
  const gameRow=run(i,watch);
  assert(!r&&rows.length,'未正确结束进攻');
  assert.equal(plus(rows,'fga'),gameRow.shots.length,'逐攻出手与技术统计不符');
  const shots=new Map(gameRow.shots.map(s=>[s.frame+1,s]));
  for(const q of rows){
    q.clearSecs=q.ready==null?null:q.ready-q.start;
    q.liveSecs=q.fullSecs+q.ftLoose;
    if(q.noDecision>1e-6)issues.push([q.ff,'可正常持球却没有决策调用',seconds(q.noDecision)]);
    if(q.status==='shot'){
      const s=shots.get(q.toF);
      assert(s&&s.id===q.actor,'首记出手未对应到投篮球员');
      if(q.actionAt==null)issues.push([q.toF,'未观察到连续起投动作']);
      if(q.effective==null)issues.push([q.toF,'无匹配干扰记录']);
      Object.assign(q,{shooter:gameRow.keys[s.id],zone:s.zone,made:s.made,contest:s.contest,releaseGap:s.close});
    }
    for(const k of Object.keys(q))if(typeof q[k]==='number')q[k]=seconds(q[k]);
  }
  return {i,seed:gameRow.seed,keys:gameRow.keys,score:gameRow.score,rows,issues};
}
const games=Array.from({length:count},(_,i)=>measure(start+i));
// 起投、出手只统计首个结果为实际 FGA 的回合。控制球起算和清线后起算使用各自的传球数。
function times(rows,key){
  const x=rows.map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b),n=x.length;
  if(!n)return {n};
  return {n,avg:seconds(x.reduce((a,b)=>a+b,0)/n),med:seconds((x[(n-1)>>1]+x[n>>1])/2),
    p90:x[Math.ceil(.9*n)-1],max:x[n-1],le3:x.filter(t=>t<=3).length};
}
function quality(shots){
  const rated=shots.filter(s=>s.effective!=null), light=rated.filter(s=>s.effective<.25);
  // 低干扰不等同于防守已离开。真空位采用两端都留出 1.8 米的保守近似。
  return {n:shots.length,fg:plus(shots,'made'),heavy:rated.filter(s=>s.effective>=.5).length,light:light.length,
    open:light.filter(s=>s.startGap>=1.8&&s.releaseGap>=1.8).length,unrated:shots.length-rated.length,
    rim:shots.filter(s=>s.zone==='lay').length,three:shots.filter(s=>s.zone==='three').length};
}
function group(rows){
  const shots=rows.filter(r=>r.status==='shot');
  const early=shots.filter(s=>s.firstSecs<=3),fast=shots.filter(s=>s.readySecs!=null&&s.readySecs<=3);
  const stats={n:rows.length,allFga:plus(rows,'fga'),oreb:plus(rows,'oreb'),first:quality(shots),
    // fullSecs 是每段活球到换权或停表，liveSecs 额外含末罚落地至控制前的活球争抢。
    fullSecs:times(rows,'fullSecs'),liveSecs:times(rows,'liveSecs'),resultSecs:times(rows,'firstSecs'),
    early:quality(early),earlyNoPass:quality(early.filter(s=>!s.passAll)),
    fast:quality(fast),fastNoPass:quality(fast.filter(s=>!s.passReady)),fastNoPassAll:quality(fast.filter(s=>!s.passAll))};
  for(const key of ['clearSecs','startSecs','actionAt','firstSecs','readySecs'])stats[key]=times(shots,key);
  return stats;
}
const rows=games.flatMap(g=>g.rows);
const total={games:games.length,segments:rows.length,status:{},noDecision:times(rows,'noDecision'),
  stillSecs:times(rows,'stillSecs'),issues:games.flatMap(g=>g.issues.map(a=>[g.i,...a])),all:group(rows)};
for(const r of rows)total.status[r.status]=(total.status[r.status]||0)+1;
for(const source of ['check','board','change'])total[source]=group(rows.filter(r=>r.source===source));
if(process.argv.includes('--json'))console.log(JSON.stringify({total,games}));
else console.log(JSON.stringify(total,null,2));
