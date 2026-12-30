// node qa/brain-handle-read.cjs [--profile 文件]
// 吹杨等 12-30 13:52 (2)，从录像第 2490 帧（从零计）重建。未记录的战术记忆与随机数重置。
// 由发球开始估算剩余进攻钟，手势、动作、位置和真实离手另行核对。
'use strict';
const assert = require('node:assert/strict');
const {trial,begin} = require('./brain-handles.cjs');
const {game,T3} = PH, {G,t5:A} = game, {T} = T3;
const coords = [
  [-6.818,11.555,-.59,1.898,1.872,92.447],[4.519,8.511,.117,4.122,2.17,88.424],
  [.91,5.075,-3.235,1.734,2.59,91.392],[2.59,9.668,1.411,5.34,.711,93.617],
  [-5.55,10.174,-1.248,3.438,-9.326,94.886],[1.268,5.79,-2.309,1.003,-3.34,94.372]
];
// 2487 是原片实际起手前一帧，2490 仅作为稍向前移动后的独立站位。
const before = [
  [-6.73,11.271,-1.296,4.168,1.871,91.103],
  [4.502,7.924,0.326,7.6,1.482,87.415],
  [1.213,4.937,-2.677,0.992,2.681,92.123],
  [2.472,9.047,1.309,6.793,1.38,92.934],
  [-5.428,9.854,-1.073,2.717,-8.342,94.895],
  [1.463,5.696,-1.61,0.411,-3.131,94.381]
];
function replay(key='ginobili',mode='',side=1){
  begin(['trae',key,'kat','y2022OKC_dort','y1995SEA_hkempsh01','chet'],1352,'auto');
  A.checkStep(2);
  Object.assign(G,{time:mode==='before'?82.917:83.017,phase:'live',off:0,score:[8,10],shotClock:21.7,chk:null,intro:null,banner:null,
    needClear:false,clearOk:null,lastShot:null});
  const P=G.players,p=P[1],marks=new Map();
  P.forEach((q,i)=>{
    const [x,y,vx,vy,face,stam]=(mode==='before'?before:coords)[i],opp=P[[4,3,5,1,0,2][i]];
    Object.assign(q,{x:x*side,y,vx:vx*side,vy,face:side<0?Math.PI-face:face,stam,stun:0,z:0,vz:0,opp,
      speed:Math.hypot(vx,vy),cd:0,action:null,post:false,prev:A.zeroInp(),dribDead:false,gather:false,
      cutUntil:0,screen3:false,off:false,hasBall:false});
    if(i>=3)marks.set(q,opp);
  });
  if(mode==='drop')Object.assign(P[3],{x:.6*side,y:11.7,vx:0,vy:0,speed:0});
  if(mode==='tight')Object.assign(P[3],{x:3.64*side,y:9.25,vx:0,vy:0,speed:0});
  Object.assign(G.ball,{x:p.x,y:p.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(p);
  G.needClear=false;
  Object.assign(T,{marks,acquired:80.717,defTeam:1,nextPass:81,nextPick:81,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(p,{gotT:80.717,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,post:false,cd:0});
  const row={key,mode,side,moves:[]};
  for(let f=0;f<180&&G.phase==='live'&&p.hasBall;f++){
    const a=p.action;
    T3.tick(1/60,{});
    const c=T.brain.last[1],b=p.action;
    if(!f)row.first=c.route||c.kind;
    if(a!==b && a?.kind==='stepback' && !row.land)
      row.land={f,depth:game.distHoop(p),three:game.isThree(p.x,p.y)};
    if(b!==a && b?.type==='move')row.moves.push([f,b.kind]);
    if(b!==a && b?.type==='shot')row.jump=[f,b.v];
    if(!p.hasBall)Object.assign(row,{state:G.ball.state,frame:f,contest:G.lastShot?.contest,pts:G.lastShot?.pts});
  }
  return row;
}
module.exports={replay};
if(require.main!==module)return;

// 同一招实际做完后，只改变领防的站位和惯性。后续每一拍由比赛自行决定。
function readShoulder(shift, speed, gap) {
  const tick=T3.tick;
  let planted=false;
  T3.tick=(...args)=>{
    const [h,,,q]=G.players,a=h.action;
    const out=tick(...args);
    if(!planted && a?.type==='move' && h.action!==a){
      planted=true;
      Object.assign(q,{x:h.x+shift,y:h.y+gap,vx:speed,vy:0,speed:Math.abs(speed),action:null,stun:0,z:0,vz:0});
    }
    return out;
  };
  try{return trial({arch:'ginobili',big:'portis',y:1.92,pace:3.4,depth:6.5,vx:-2.2})}
  finally{T3.tick=tick}
}
for(const side of [-1,1]){
  for(const mode of ['','tight','before']){
    const r=replay('ginobili',mode,side);
    assert(r.first==='arcStep' && r.moves[0][1]==='stepback' && r.land.f>8 &&
      r.land.three && r.land.depth>6.9 && r.land.depth<=7.6,JSON.stringify(r));
    assert(r.state==='shot'||r.state==='pass','撤步后仍需重新处理球');
    console.log(JSON.stringify(r));
  }
  const free=replay('ginobili','drop',side);
  assert(!free.moves.length && free.first==='shot' && free.state==='shot' && free.pts===2,JSON.stringify(free));
  const big=replay('robwilliams','',side);
  assert(!big.moves.some(a=>a[1]==='stepback'),'低控球内线不能照搬撤出线外');
}
const evade=readShoulder(-.62,3,1.76),crowded=readShoulder(0,0,1.28);
assert.deepEqual(evade.moves[0],crowded.moves[0],'干预前第一招必须一致');
const [a,b,c]=evade.moves;
assert(a.dx>.5 && b.dx>.5 && c.dx<-.5 && c.f>=b.f+b.duration+8 && evade.result==='layup',
  '空侧连续推进，追平后收脚换向，实际终结');
assert(crowded.moves[1]?.k==='stepback' && crowded.moves[1].duration>8,'同一首招后被正面贴住，实际后撤');
for(const vx of [-2.2,2.2]){
  const r=trial({arch:'ginobili',big:'portis',y:1.92,pace:3.4,depth:6.5,vx});
  assert(r.moves[0].dx*vx<-.8 && r.frames[0].dir[0]*vx<0,'领防换侧后手势和真实位移都要改变');
}
console.log('PASS',evade.moves.map(m=>[m.f,m.m,m.dx]),evade.result,crowded.moves.map(m=>m.m),crowded.result);
