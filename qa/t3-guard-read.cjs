// node qa/t3-guard-read.cjs [--profile C1.json]
// 真人持球人在相同的弧顶站位突然换向。记录真实领防观察、交给共用引擎的输入和脚下位移。
'use strict';
const assert = require('node:assert/strict');
const {start,tick,A,T,G,dt}=require('./t3-stick-parity.cjs');
function duel(brain,arch,axis,dir,flip=28) {
  const d=start(brain,3,arch,'cpu'), h=G.players[0], rows=[], ai=A.aiInput;
  d.y=6.95; h.y=5.45;
  let seen;
  A.aiInput=function(p,dt,opt) {
    if(p===d && opt?.track) seen={pos:opt.track[axis],v:opt.track['v'+axis]};
    return ai.apply(this,arguments);
  };
  try {
    for(let i=0;i<70;i++){
      const inputs=G.players.map(()=>A.zeroInp());
      Object.assign(inputs[0],{['m'+axis]:dir*(i<flip?1:-1),sprint:true});
      const real=h[axis],v=h['v'+axis];
      seen=null;
      const cmd=tick(3,inputs), f=T.guardPads[3];
      assert(h.hasBall && Math.hypot(cmd.mx,cmd.my)<=1+1e-8);
      rows.push({real,v,seen,at:f?.at,stick:cmd['m'+axis]*dir,x:d[axis]*dir,speed:d['v'+axis]*dir,ball:h['v'+axis]*dir});
    }
  } finally { A.aiInput=ai; }
  return rows;
}
function verify(brain,arch,axis,dir) {
  const r=duel(brain,arch,axis,dir);
  const turn=r.findIndex((v,i)=>i>=28 && v.ball<0);
  const input=r.findIndex((v,i)=>i>=28 && v.stick<-.2);
  const feet=r.findIndex((v,i)=>i>=28 && v.speed<0);
  assert(turn>28 && input>turn && feet>=input,'球员脚下、虚拟摇杆和防守人脚步须先后反向');
  const wrong=Math.max(...r.slice(turn).map(v=>v.x))-r[turn].x;
  // 根据两拍可见的速度判断重心。观察间隔内只能沿当前预判外推。
  let guessed=0;
  for(let i=1;i<r.length;i++) {
    const v=r[i], prev=r[i-1];
    if(v.at==null || v.at!==prev.at || !prev.seen || !v.seen) continue;
    if(Math.abs(v.seen.v-prev.seen.v)<1e-7 && Math.abs(v.seen.v-v.v)>.1 &&
      Math.abs(v.seen.pos-prev.seen.pos-dt*v.seen.v)<1e-6) guessed++;
  }
  assert(guessed>0,'变向过程中必须实际使用上一拍的速度');
  return {turn,input,feet,wrong:+wrong.toFixed(3),guessed};
}
// 单独给防守决策出口一个极端满杆请求，经过完整队伍 tick 验证虚拟手的行程与动作键。
function hand(brain) {
  const d=start(brain,3,'holiday','cpu'), ai=A.aiInput, rows=[];
  let requested;
  A.aiInput=function(p) { return p===d ? requested : ai.apply(this,arguments); };
  try {
    for(const mx of [1,-1,-1,-1,-1]) {
      requested={...A.zeroInp(),mx,sprint:rows.length===1,a3:rows.length===2};
      const cmd=tick(3,{});
      assert.equal(cmd.sprint,requested.sprint);
      assert.equal(cmd.a3,requested.a3);
      rows.push(cmd.mx);
    }
    assert(rows[0]===1 && rows[1]>0 && rows[2]===0 && rows[3]<0 && rows[3]>-1 && rows[4]===-1,rows.join(','));
    requested={...A.zeroInp(),mx:1,my:1};
    const cap=tick(3,{});
    assert(Math.hypot(cap.mx,cap.my)<=1 && cap.mx<0);
    G.time+=.3;
    const reset=tick(3,{});
    assert(reset.mx>0 && Math.abs(Math.hypot(reset.mx,reset.my)-1)<1e-8,'时间断档后不沿用上一拍的虚拟摇杆');
    requested={...A.zeroInp(),mx:-1,a1:true};
    assert(tick(3,{}).mx===-1 && d.action?.type==='block','封盖和起跳方向必须同拍生效');
  } finally { A.aiInput=ai; }
  return rows.map(x=>+x.toFixed(2));
}
function diagonal(brain) {
  const d=start(brain,3,'holiday','cpu',5), h=G.players[0], ai=A.aiInput;
  h.y=5.45; d.y=6.95;
  for(let i=0;i<20;i++) tick(3,{});
  assert(T.guardPads[d.id]?.ready,'须先形成稳定单防');
  let sign=1;
  A.aiInput=function(p) { return p===d ? {...A.zeroInp(),mx:sign*.6,my:.8} : ai.apply(this,arguments); };
  try {
    const first=tick(3,{});
    sign=-1;
    const next=tick(3,{});
    assert(first.mx===.6 && next.mx>0 && next.mx<.6 && next.my===.8,'斜退时左右单轴反打也须通过摇杆');
  } finally { A.aiInput=ai; }
  // 由真人按 LB 点名包夹。到期时不能残留上一拍的协防任务。
  tick(3,{4:{...A.zeroInp(),k3:{LB:true}}});
  assert(T.dbl?.p===G.players[5] && T.dbl.h===h);
  tick(3,{});
  assert(!T.guardPads[d.id]?.ready);
  T.dbl.until=G.time;
  tick(3,{});
  assert(!T.dbl,'包夹到期，盯人和输入同一拍退出包夹');
}
for(const brain of [false,true]){
  diagonal(brain);
  const sides=['holiday','shaq'].map(arch=>{
    const left=verify(brain,arch,'x',-1),right=verify(brain,arch,'x',1);
    assert.deepEqual(left,right,'左右镜像的输入、观察和转身须一致');
    return right;
  });
  const forward=verify(brain,'holiday','y',1),back=verify(brain,'holiday','y',-1);
  assert(sides[0].wrong>0 && sides[1].wrong>sides[0].wrong && sides[1].feet>sides[0].feet);
  const a=duel(brain,'holiday','x',1),b=duel(brain,'holiday','x',1,32);
  assert.deepEqual(a.slice(0,28),b.slice(0,28),'尚未发生的反向输入不能影响防守');
  assert(a[29].v!==b[29].v && a[29].seen.v===b[29].seen.v,'尚未重读时不能偷看新速度');
  console.log('PASS',JSON.stringify({brain,sides,forward,back,stick:hand(brain)}));
}
