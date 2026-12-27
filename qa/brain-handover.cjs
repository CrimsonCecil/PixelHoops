// node qa/brain-handover.cjs [--profile file]
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
const {game,T3,manager:m}=PH, {G,t5:A}=game, {T}=T3;
// 复建真实录像站位对照中的两个接管时刻。仅检查最终提交的防守输入，不覆盖物理结算。
function probe(side,forceJump=false,stop=false){
  T3.stop();m.cancel();game.seed(10);m.plan({core:2,attack:'iso',defense:'auto'});
  const {config,bench}=m.begin();
  const slots=['hart','siakam','gobert','luka','reaves','kevonlooney'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,brain:true,replay:false,slots},bench);
  for(let i=0;i<160&&G.phase==='check';i++)T3.tick(1/60,{});
  assert.equal(G.phase,'live');
  const [a,b,h,l,r,d]=G.players;
  assert.equal(h.hasBall,true);assert.equal(l.opp,a);assert.equal(d.opp,h);
  const at=(p,x,y,z)=>Object.assign(p,{x:side*x,y,z,vx:0,vy:0,vz:0,stun:0,action:null});
  at(h,.47,11.065,.68);at(l,-.147,11.573,.707);at(d,.38,11.81,0);
  h.action={type:'layup',t:.1,ideal:.4,V:{},released:false,inSteps:false};l.action={type:'block'};
  T.cover={h,helper:l,next:r,took:true,spot:{x:.235*side,y:11.745}};
  if(forceJump){
    at(h,0,12.117,1.38);at(l,-1.926,11.619,1.17);at(d,0,11.18,0);
    h.action={type:'dunk',released:false,inSteps:false};l.action={type:'block'};
    T.cover.took=false;
  }
  if(stop)l.stun=.6;
  const ai=A.aiInput,step=A.step,bail=new Error('inputs collected');let seen=0,beaten;
  const defend=T.brain.defend;
  T.brain.defend=(...args)=>{beaten=args[3];return defend(...args)};
  A.aiInput=(p,...args)=>{
    if(p===l){seen++;assert.equal(p.opp?.id,h.id);assert.equal(args[1]?.track?.x,h.x)}
    return ai(p,...args);
  };
  A.step=()=>{throw bail};
  try{T3.tick(1/60,{});assert.fail('no controls')}catch(e){if(e!==bail)throw e}
  finally{A.aiInput=ai;A.step=step;T.brain.defend=defend}
  assert.equal(beaten,forceJump);
  assert.equal(new Set([d.opp,l.opp,r.opp]).size,3);
  if(stop){assert(!T.cover);assert.equal(seen,0)}
  else {
    assert.equal(T.cover?.helper.id,l.id);assert.equal(T.cover.took,!forceJump);
    assert.equal(seen,1);assert.equal(l.opp.id,forceJump?a.id:h.id);assert.equal(d.opp.id,forceJump?h.id:a.id);
  }
}
for(let sign of [1,-1]){probe(sign);probe(sign,true);probe(sign,false,true)}
console.log('OK 回追时继续封盖、临时对位恢复、硬直撤销，左右镜像共 6 项');
