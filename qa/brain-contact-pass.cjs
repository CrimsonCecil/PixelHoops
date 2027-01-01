// node qa/brain-contact-pass.cjs [--profile file]
// 固定站位取自 304 场 24.55s 的补防角度。为区分能力与传线，接应改为左翼库里。
// 只设初始站位、动作和输入，保留比赛的真实体力消耗、硬直、拦截和接球。
'use strict';
const assert=require('node:assert/strict');
const {start}=require('./brain-teamwork.cjs');
const {game,T3}=PH,{G,t5:A,K}=game,{T}=T3,dt=1/60;
function stage(key='hvanlino01',gather=false,closed=false,n=304,cut=null) {
 const keys=[key,'hroberal01','curry','y1979PHI_hbibbyhe01','jbrown','y1977PHI_hmcginge01'];
 if(n===1)[keys[3],keys[5]]=[keys[5],keys[3]];
 start(keys,'auto',n);
 A.checkStep(2);
 Object.assign(G,{time:24.55,phase:'live',off:0,score:[2,2],shotClock:12,chk:null,intro:null,banner:null,needClear:false,clearOk:null,bumpT:-99,pushT:-99});
 const [p,,to,b]=G.players, marks=new Map();
 const at=[[.02,10.9,0,5],[3.6,7.9],[-4.3,7.4],[-6.3,3.18],[3.9,8.15],[.63,11.46,-5,-2]];
 G.players.forEach((v,i)=>{
   const [x,y,vx=0,vy=0]=at[i],opp=G.players[(i+3)%6];
   Object.assign(v,{x,y,vx,vy,speed:Math.hypot(vx,vy),stam:85,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
     opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,bodyGuardUntil:0});
   if(i>=3)marks.set(v,opp);
 });
 Object.assign(G.ball,{x:p.x,y:p.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
 A.pickup(p);G.needClear=false;
 Object.assign(T,{marks,acquired:24,defTeam:1,nextPass:24,nextPick:29,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
 Object.assign(p,{gotT:24,catchDribbled:true,gaUsed:true,face:-2.4});
 if(closed) Object.assign(b,{x:-2.1,y:9.25});
 if(gather){
   // 专门隔离已经决定的改传。用真实传球输入，目标和方向只给一次，后续逐帧走比赛碰撞和传球。
   for(const v of G.players)v.ctrl='human';
   Object.assign(p,{action:{type:'layup',inSteps:true,t:.21,ideal:.44},z:.08});

   T3.tick(dt,{[p.id]:{...A.zeroInp(),pass:true,to}});
 } else {
   // 地面碰撞帧不给输入，随后由经理人大脑自己选传、投或等待。
   A.step(G.players.map(()=>A.zeroInp()),dt);
 }
 const hit=p.stun,k=p.stunK,action=p.action;
 assert(hit>0 && G.bumpT>24.55,'必须真实发生身体碰撞');
 if(cut){
   assert(action?.type==='airPass' && action.inGather && action.bump);
   cut(p,b);
 }
 let startF=0,send=0,lock=0,receiver=-1,caught=-1,route;
 for(let f=1;f<=55;f++){
  T3.tick(dt,{});
  if(T.pass && T.pass.from===p){
    if(!startF){ startF=f; receiver=T.pass.to.id;route=T.brain.last?.[p.id]?.route; }
    if(!send && G.ball.state==='pass' && T.pass.t>0){send=f;lock=p.stun}
  }
  if(!send&&!p.stun&&!gather)break;
  if(!p.hasBall&&T3.holder()) {caught=T3.holder().id;break}
  if(gather&&!p.action&&!T.pass)break;
 }
 return {key,gather,closed,hit,k,route,action:action?.type,startF,send,lock,receiver,caught};
}


const strong='hvanlino01';
const direct=stage(strong), weak=stage('dwade');
assert.equal(direct.hit,K.bdK2T);
assert.equal(weak.hit,direct.hit);
assert(direct.route==='brace' && direct.lock>0 && direct.caught===2,'经理人硬直中主动出球并接稳');
assert(!weak.startF && weak.k==='off','同站换弱传手，等正常恢复');
const gather=stage(strong,true), medium=stage('fox',true), closed=stage(strong,true,true);
assert(gather.hit===K.bdK3T && gather.lock>0 && gather.receiver===2 && gather.caught===2,'跨步改传遇到强撞仍送到原目标');
assert(medium.hit===gather.hit && medium.k==='passBump' && !medium.startF,'同档重撞，中等传手可提前恢复但不能立即送完');
assert(closed.hit===gather.hit && !closed.startF,'同人换防，静态封线不硬送');
const light=stage(strong,true,false,1);
assert(light.hit===K.bdK0T && light.action==='airPass' && light.caught===2 && light.send && !light.lock,'短撞先恢复，原送臂继续到离手');
for(const cut of [
  (p,b)=>Object.assign(b,{x:-2.1,y:9.25}),
  p=>{p.knock='fall';p.knockD=1;p.knockT=0;},
  ()=>{G.ball.dead=true;},
  p=>{p.hasBall=false;Object.assign(G.ball,{state:'loose',holder:-1});},
  ()=>{G.phase='foul';},
]) assert(!stage(strong,true,false,304,cut).send,'传线失效、倒地、死球、失控、吹罚不能补传');
console.log('PASS 受撞传球', JSON.stringify({direct,weak,gather,medium,closed,light}));
