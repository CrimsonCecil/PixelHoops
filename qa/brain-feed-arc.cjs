// node qa/brain-feed-arc.cjs [--profile C1.json]
// c390aa0，经理人场 9 F4840。锁定已经离手的分球，重置动作和视野，验证接应、对抗与接球选择。
'use strict';
if(typeof window==='undefined')require('./brain-teamwork.cjs');
function feedArc(PH, key='lebron', mode='open', draw) {
  const {game,T3,manager:m}=PH,{G,t5:A}=game,{T}=T3;
  const keys=['holiday','strus','robwilliams',key,'curry','jokic'];
  const seed=4840;
  T3.stop();m.cancel();game.seed(seed);
  m.plan({core:-1,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin();
  T3.start({...config,clock:24,target:21,replay:false,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  A.checkStep(2);
  const P=G.players,from=P[5],to=P[3],marks=new Map();
  Object.assign(G,{phase:'live',time:79.3333,off:1,score:[8,7],shotClock:21.25,chk:null,intro:null,
    banner:null,needClear:false,clearOk:null,lastShot:null});
  const rows=[
    [-5.9585,12.2699,.7203,-1.6229,-5.3962,94.06],
    [1.4316,10.8951,-.9855,2.6291,1.5647,83.57],
    [.4025,12.5304,-.8595,-.9111,-6.9666,47.04],
    [5.5638,9.0822,3.1369,5.1511,.7954,93.35],
    [-6.0955,10.0524,3.8884,-5.4693,-1.0019,87.56],
    [1.0493,12.0506,-.2191,-.2286,4.878,86.86]
  ];
  if(mode==='close')rows[0]=[6.36,10.99,0,0,-1.57,94.06];
  if(mode==='deny')rows[0]=[4.12,11.08,0,0,2.7,94.06];
  // 场 83 F5742 的接应脚步和球路。球先到，不能保证能跑过底角线。
  const late=mode==='late';
  if(late)rows[3]=[5.5785,10.8836,-1.9691,4.2439,-17.1119,75.12];
  rows.forEach(([x,y,vx,vy,face,stam],i)=>{
    const p=P[i],opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx,vy,face,stam,opp,speed:Math.hypot(vx,vy),z:0,vz:0,cd:0,stun:0,
      action:null,hasBall:false,post:false,prev:A.zeroInp(),dribDead:false,gather:false,off:false});
    Object.assign(p.ai,{hx:opp.x,hy:opp.y});
    if(i<3)marks.set(p,opp);
  });
  const delivery=mode==='inside'?{x:5.74,y:9.58}:{x:6.41575,y:9.47853};
  const x=1.82554,y=12.5616,z=1.39068;
  const pass={from,to,x,y,z,x0:x,y0:y,z0:z,kind:'chest',air:true,finishFeed:true,delivery,t:0,
    duration:.35219,windup:0,ap:.2,error:.15459,tx:delivery.x+.0662,ty:delivery.y+.39976,tz:1.14092,
    fromSpot:{x:from.x,y:from.y}};
  if(late)Object.assign(pass,{x:1.54752,y:10.44775,z:1.84426,x0:1.54752,y0:10.44775,z0:1.84426,
    delivery:{x:7.0212,y:12.57432},tx:6.14625,ty:12.14589,tz:1.152,duration:.31819,error:.14946});
  Object.assign(G.ball,{x:pass.x,y:pass.y,z:pass.z,vx:0,vy:0,vz:0,state:'pass',holder:-1,lastTouch:from.id,dead:false,wasShot:false});
  Object.assign(T,{marks,acquired:G.time-2,defTeam:0,nextPass:G.time,nextPick:G.time+1,cover:null,swap:null,
    lastPass:null,pass,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
  T.brain.reset();game.seed(seed);
  const r={key,mode};
  for(let f=1;f<=150&&G.phase==='live'&&G.off===1;f++){
    T3.tick(1/60,{});
    if(draw)draw(f,G);
    if(!r.caught&&to.hasBall&&T.lastPass?.to===to&&T.lastPass?.from===from){
      Object.assign(r,{caught:f,x:to.x,y:to.y,d:game.distHoop(to),arc:game.isThree(to.x,to.y),speed:Math.hypot(to.vx,to.vy),gap:T.lastPass.catchGap});
    }
    if(r.caught&&!r.action&&to.action)r.action=to.action.kind||to.action.v||to.action.type;
    if(!r.shot&&!r.sent&&T.pass?.from===to&&T.pass.t>=0)r.sent=f;
    if(!r.sent&&!r.shot&&G.lastShot?.who===to.id)Object.assign(r,{shot:f,pts:G.lastShot.pts,made:!!G.lastShot.made});
    if(!draw && (r.sent||r.shot||T.pass!==pass&&!r.caught))break;
  }
  r.steals=G.stats.slice(0,3).reduce((s,b)=>s+b.stl,0);
  return r;
}

if(typeof module!=='undefined'&&require.main===module){
  const assert=require('node:assert/strict');
  const cases=[[],['klay'],['gobert'],['lebron','close'],['lebron','deny'],['lebron','inside'],['jjj','late']];
  const rows=cases.map(args=>feedArc(PH,...args));
  console.table(rows);
  const [wing,shooter,center,close,deny,inside,late]=rows;
  for(const r of [wing,shooter]){
    assert(r.caught===22 && r.arc && r.speed<.2 && r.d<7.06,JSON.stringify(r));
    assert(r.shot && !r.sent,JSON.stringify(r));
  }
  assert(center.caught && center.sent && !center.shot,JSON.stringify(center));
  assert(close.caught && close.gap<2 && close.action==='cross',JSON.stringify(close));
  assert(!deny.caught && deny.steals===1,JSON.stringify(deny));
  assert(inside.caught && !inside.arc && inside.pts===2,JSON.stringify(inside));
  // C1 和默认速度不同。保留跑动惯性，底角按实际横坐标算，不拉到目标 x=7.02。
  assert(late.caught===20 && late.speed>6 && late.x<6.65 && late.arc===(late.x>6.6),JSON.stringify(late));
}
