// node qa/brain-step-approach.cjs [--profile file]。同一场上位置，改变防守移动方向，观察真实按键和起投。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
function trial(arch,dx,help=false,depth=5.2) {
  begin(['hwilkele01','kuminga','duren','curry','y2005PHO_hmariosh01',arch],196037,'auto');
  A.checkStep(2);Object.assign(G,{time:30,phase:'live',off:1,chk:null,intro:null,shotClock:12,needClear:false,score:[2,0]});
  const P=G.players,h=P[5],marks=new Map();
  const y=A.HOOP.y-depth,at=[[5.58,11.67],[-5.64,11.62],[0,y+1.05,dx,dx?-2:0],[6.92,11.8],[-6.75,11],[0,y,.5,1.35]];
  P.forEach((p,i)=>{
    const [x,y,vx=0,vy=0]=at[i];
    Object.assign(p,{x,y,vx,vy,speed:Math.hypot(vx,vy),hasBall:false,opp:P[(i+3)%6],prev:A.zeroInp()});
    if(i<3)marks.set(p,p.opp);
  });
  for(const p of P){p.ai.hx=p.opp.x;p.ai.hy=p.opp.y;p.face=Math.atan2(p.opp.y-p.y,p.opp.x-p.x)}
  Object.assign(G.ball,{state:'loose',holder:-1,dead:false,x:h.x,y:h.y});A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,defTeam:0,acquired:29,nextPass:29,nextPick:49,guardFrames:[]});
  Object.assign(h,{gotT:29,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,stun:.1});
  // 预热观察，消除刚接球门槛。接下来的持球人动作和防守输入全由引擎产生。
  for(let i=0;i<42;i++)T.brain.step(h);
  h.stun=0;game.seed(196037);
  const step=A.step,events={};let i=0;
  A.step=function(inputs,...args){
    const o=inputs[h.id];
    if(o.a1&&o.plannedFake)events.press??=i;
    if(o.a3&&o.plannedStep){assert.equal(events.cross,undefined); events.cross=i;events.dx=Math.sign(o.dx);}
    return step.call(this,inputs,...args);
  };
  try {
    for(;i<150&&G.phase==='live';i++){
      if(help&&h.action?.type==='fake'&&h.action.t>=.08&&!events.help) {
        Object.assign(P[1],{x:h.x+1.1,y:h.y+.3,vx:0,vy:0});events.help=i;
      }
      T3.tick(1/60,{});
      if(!i)events.first=T.brain.last?.[h.id]?.kind;
      if(h.action?.type==='fake')events.fake??=i;
      if(h.action?.kind==='uu')events.step??=i;
      if(events.step!=null&&h.action?.type==='shot')events.shot??=i;
      if(T.pass?.from===h) events.pass??=i;
      if(T.pass?.from===h||G.stats[h.id].fga||!h.hasBall)break;
    }
  } finally {A.step=step}
  return {...events,fga:G.stats[h.id].fga};
}
let steps=0,shots=0;
for(const arch of ['y2005PHO_hstoudam01','y2005PHO_nash']){
  const stand=trial(arch,0);
  assert.notEqual(stand.first,'fake',arch+' 距筐 5.2 米正面站稳，首拍不盲跨');
  assert.equal(stand.cross,undefined);
  // 不同调参的可用步幅不同。允许持球人选择运球，不能让所有阳性对照都不触发。
  for(const depth of [5.2,4.25])for(const dx of [-4,4]){
    const t=trial(arch,dx,false,depth);
    if(t.first!=='fake')continue;
    assert(t.press===0 && t.fake>0 && t.cross>t.fake && t.step===t.cross);
    assert.equal(t.dx,-Math.sign(dx),'应跨向领防反侧');
    assert(t.shot>t.step && t.fga===1 || t.pass>t.step,'落地后应真实出手或传球');
    if(depth===5.2)assert.equal(t.fga,1,'外线真空侧应出手');
    const r=trial(arch,dx,true,depth);
    assert(r.help>r.fake && r.cross==null && r.step==null && r.pass>r.help,'假投后已被协防占位，取消跨步并出球');
    steps++;shots+=t.fga;
  }
}
assert(steps>=2,'至少保留一组双侧机会');
console.log('假投前判断与假投后换侧通过',{steps,shots});
