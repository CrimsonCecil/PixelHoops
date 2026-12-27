// node qa/brain-counter.cjs [--profile file]
// 经理人 18:15 第 7898 帧横跨收步。用位置、速度和体力重建，封盖动作与运招冷却为对照输入。
'use strict';
const assert = require('node:assert/strict');
const {begin} = require('./brain-handles.cjs');
const {game,T3} = PH, {G,t5:A} = game, {T} = T3;
const at = [
  [.09,6.871,.157,-.567,-.427,57.317], [-5.446,10.121,1.619,-4.735,5.042,80.173],
  [4.74,8.537,1.542,3.473,-5.13,79.085], [1.765,6.292,0,0,1.616,51.194],
  [-5.555,8.036,.978,-2.747,-1.229,81.007], [5.639,8.339,2.103,5.809,1.276,79.627]
];
function afterStep(side, defense='late', arch='mccollum', cd=.05) {
  begin(['ajay','kuminga','porzingis',arch,'daniels','ejiofor'],908177,'auto');
  T.manager.foe.plan={...T.manager.foe.plan,attack:'auto',core:-1};
  A.checkStep(2);
  Object.assign(G,{time:283.5,phase:'live',off:1,score:[19,13],shotClock:21.85,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const P=G.players,h=P[3],marks=new Map();
  P.forEach((p,i)=>{
    const [x,y,vx,vy,face,stam]=at[i],opp=P[(i+3)%6];
    Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side===1?face:Math.PI-face,speed:Math.hypot(vx,vy),stam,opp,
      stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i<3)marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);
  G.needClear=false;
  Object.assign(T,{marks,acquired:281.36,defTeam:0,nextPass:281,nextPick:281,cover:null,swap:null,lastPass:null,pass:null,
    request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
  Object.assign(P[0],{z:1.198,vz:1.05,action:{type:'block',t:.317,chase:false,rimB:false,reb:false,zmax:1.24,rel:1}});
  if(defense==='help')Object.assign(P[2],{x:h.x+.45*side,y:h.y+.9,vx:0,vy:-.2,speed:.2});
  if(defense==='front')Object.assign(P[0],{x:h.x-.32*side,y:h.y+.92,vx:.1*side,vy:0,speed:.1});
  if(defense==='close')Object.assign(P[2],{x:3.6*side,y:7.3,vx:-3.9*side,vy:-2.2,speed:4.48});
  Object.assign(h,{gotT:281.36,catchDribbled:true,gaUsed:true,gather:true,dribDead:true,cd,
    uuShot:{def:0,bitUntil:284.2,mv:side===1?'uuRight':'uuLeft',until:G.time+game.K.uuWin},
    lastMove:'uu',mvEndT:G.time,lastMoveT:G.time});
  game.seed(908177);
  const out={side,arch,defense,cd};
  for(let f=0;f<152 && G.phase==='live' && G.off===1;f++){
    T3.tick(1/60,{});
    if(h.action?.type==='shot')out.start??=f;
    if(T.pass?.from===h){out.pass??=f;out.to=T.pass.to.id;}
    if(out.pass!=null && !T.pass){out.caught=P[out.to].hasBall;break;}
    if(G.stats[3].fga){out.fga=f;out.contest=G.lastShot?.contest;break;}
  }
  return out;
}
const late=[], stopped=[];
for (const side of [1,-1]) {
  for(const cd of [0,.05,.1,.16])late.push(afterStep(side,'late','mccollum',cd));
  late.push(afterStep(side,'late','curry'));
  const center=afterStep(side,'late','robwilliams');
  assert(center.caught && center.start==null, '同一中投机会，低中投者找到队友');
  for(const defense of ['help','front','close'])stopped.push(afterStep(side,defense));
}
assert(late.every(q=>q.start===0 && q.fga>0 && q.fga<45 && q.pass==null), '跨开后收步就起投，并实际记出手');
assert(stopped.every(q=>q.start==null && q.pass>=0 && q.pass<60), '仍在封盖线上或补防已到，护后再传');
assert(stopped.filter(q=>q.defense==='front').every(q=>q.caught), '正面封死时要让队友接稳');
console.log('收步投传对照通过', {shots:late.length, passed:stopped.length, caught:stopped.filter(q=>q.caught).length});
