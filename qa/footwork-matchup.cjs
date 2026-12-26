// node qa/footwork-matchup.cjs [--profile C1.json] [--root 旧版目录 --report]
// 同一站位交换攻守球员，实际输入到球离手。过身、形成干净身位和得分分开统计。
const assert = require('node:assert/strict');
const {gm,G,A,T3,T}=require('./t3-paint.cjs'), dt=1/60;
function start(team,scorer,guard,cpu,i,gap,y) {
  const seed=7919*i+173;
  gm.seed(seed); T3.stop();
  if (team) {
    const slots=[scorer,'fox','duren',guard,'trae','jbrown'].map((arch,j)=>({
      arch, role:cpu===(j===0?'off':j===3?'def':'other')?'cpu':'human'}));
    T3.start({local:0,slots,clock:24,diff:1,target:99,fouls:false,replay:false});
  } else {
    gm.newGame({mode:'cpu',king:true,arch0:cpu==='off'?guard:scorer,arch1:cpu==='off'?scorer:guard,
      diff:1,clock:24,target:99,fouls:false,replay:false});
  }
  gm.introEnd();
  const away=!team && cpu==='off';
  const p=G.players[away?1:0],d=G.players[team?3:away?0:1];
  if (!team) { p.ctrl=away?'cpu':'p1'; d.ctrl=away?'p1':'cpu'; }
  Object.assign(G,{phase:'live',off:away?1:0,time:30,score:[2,2],shotClock:12,needClear:false,chk:null,freeze:0,lastShot:null});
  const place=(q,x,y,face)=>Object.assign(q,{x,y,face,vx:0,vy:0,z:0,vz:0,stam:100,speed:0,stun:0,
    hasBall:q===p,action:null,cd:0,gotT:28.6,gaUsed:true,gather:false,post:false,dribDead:false,catchDribbled:true});
  place(p,0,y,Math.PI/2); place(d,0,y+gap,-Math.PI/2);
  if(team) {
    const [,w,s,,a,b]=G.players;
    place(w,-6.36,9.08,0);place(s,6.4,9.2,0);place(a,-6.2,10.3,0);place(b,6.3,10.5,0);
    const marks=new Map([[d,p],[a,w],[b,s]]);
    for(const [q,m] of marks){q.opp=m;m.opp=q;}
    Object.assign(T,{defTeam:1,marks,acquired:p.gotT,nextPass:29.9,nextPick:33,cover:null,show:null,
      pass:null,pick:null,switchAt:34,lastPass:null,request:null,guardFrames:[]});
  }
  Object.assign(G.ball,{state:'held',holder:p.id,x:p.x+.22,y:y+.17,z:1,dead:false,wasShot:false,noPick:0,cT:0});
  Object.assign(p.ai,{hx:d.x,hy:d.y}); Object.assign(d.ai,{hx:p.x,hy:p.y});
  gm.seed(seed);
  function tick(off={},def={}) {
    const u={...A.zeroInp(),...off},v={...A.zeroInp(),...def};
    if(team) T3.tick(dt,{[p.id]:u,[d.id]:v});
    else gm.tick(dt,q=>q===p?u:v);
  }
  return {p,d,tick};
}
function cross(team,scorer,guard,i,wrong) {
  const {p,d,tick}=start(team,scorer,guard,'def',i,1.25,5.15);
  if(wrong) Object.assign(d,{vx:-2.6,vy:-2.7,speed:Math.hypot(2.6,2.7)});
  let beat=false,clear=false;
  for(let j=0;j<130 && p.hasBall && G.phase==='live';j++) {
    const f=A.finPlan(p), angle=wrong && j<20;
    tick({mx:angle?.8:f.h.x,my:angle?.6:f.h.y,sprint:true,a2:f.d<2.45 && (f.lay||f.dunk) && !p.action && !p.prev.a2});
    if(p.action||!p.hasBall) continue;
    const lead=gm.distHoop(d)-gm.distHoop(p), gap=Math.hypot(p.x-d.x,p.y-d.y);
    beat ||= lead>.25 && gap>=.8; clear ||= lead>.5 && gap>1.15;
  }
  return {beat,clear,shot:G.lastShot?.who===p.id,made:!!G.lastShot?.made};
}
function shoot(team,scorer,i,gap,close=false) {
  const {p,d,tick}=start(team,scorer,'shaq','off',i,gap,A.HOOP.y-7.36);
  let move=false;
  for(let j=0;j<78 && p.hasBall;j++) {
    tick({},close && j>=24 && d.y-p.y>1.25 ? {my:-1,sprint:true}:{});
    move ||= p.action?.type==='move';
  }
  return {move,shot:G.lastShot?.who===p.id,made:!!G.lastShot?.made};
}
function retreat(pass,stance) {
  const {p,d,tick}=start(true,'kyrie','shaq','none',1,3.55,3);
  p.x=d.x=-4.2; G.ball.x=p.x+.22;
  const to=G.players[1]; Object.assign(to,{x:5.5,y:3.52});
  for(let j=0;j<15;j++) tick(pass && j===0 ? {pass:true,to,passKind:'skip'}:{},{my:1,sprint:true,a3:stance});
  if(pass) assert.equal(G.ball.state,'pass');
  return d.y-6.55;
}
const group=fn=>{
  const rows=Array.from({length:12},(_,i)=>fn(i+1));
  return Object.fromEntries(Object.keys(rows[0]).map(k=>[k,rows.filter(x=>x[k]).length]));
};
const report=process.argv.includes('--report');
for(const team of [false,true]){
  const fast=group(i=>cross(team,'kyrie','shaq',i,true));
  const lock=group(i=>cross(team,'kyrie','caruso',i,true));
  const slow=group(i=>cross(team,'shaq','shaq',i,true));
  const straight=group(i=>cross(team,'kyrie','shaq',i,false));
  const open=group(i=>shoot(team,'curry',i,team?3.1:2.6));
  const tight=group(i=>shoot(team,'curry',i,1.05));
  const driver=group(i=>shoot(team,'morant',i,team?3.1:2.6));
  const close=group(i=>shoot(team,'curry',i,2.6,true));
  console.log(team?'3V3':'斗牛',{fast,lock,slow,straight,open,tight,driver,close});
  if(report)continue;
  assert(fast.beat>lock.beat && fast.beat>slow.beat && fast.beat>straight.beat,'扑错、转身和攻方速度均有代价');
  assert(fast.clear<fast.beat && fast.made<fast.beat,'过肩仍可能被追上，不能保证得分');
  assert(open.shot>driver.shot && open.move<tight.move,'射手会利用沉退，保留不同人的出手偏好');
  if(!team)assert(open.shot>close.shot,'扑回就重看窗口');
}
for(const stance of [false,true]){
  const held=retreat(false,stance), pass=retreat(true,stance);
  console.log('后退 0.25 秒',{stance,held,pass});
  if(!report) assert(Math.abs(held-pass)<.025,'球在传递时不能免除转身和退步的代价');
}
