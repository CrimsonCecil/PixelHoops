// node qa/brain-rotation.cjs [--profile file] [--form file]
// #681 75场第48段第27004帧，位置和体力来自实机，速度由相邻两帧估计。
// 只比较接应历史、接球人及回扑。重置视野和动作，不替代完整自然局。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const form=process.argv.indexOf('--form');
if(form>0)require('../js/form.js').apply(PH,require(require('node:path').resolve(process.argv[form+1])));
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const keys=['harper','holiday','robwilliams','giddey','cwilson','jalensmith'];
const positions=[[0.5486,6.0414,-1.9803,0.4555,-4.2435,52.1825,0],
  [5.2407,10.079,4.2366,4.4946,7.098,15.2113,0],
  [-2.7897,11.6799,0,0,-6.6059,62.4626,0],
  [1.3465,7.4972,-3.4251,0.6201,-8.3554,65.5473,0],
  [-1.5579,12.0075,0,0,9.8727,64.1908,0],
  [2.8692,10.1889,3.3119,2.0578,18.745,58.9221,0]];
function cycle(mode='repeat',key='holiday',seed=721) {
 const team=0,id=0,ks=keys.slice();ks[1]=key;
 const sc={id,score:[19,20],t:440.15,players:positions,mark:5,post:false,dead:false};
 begin(ks,seed,'auto');A.checkStep(2);
 Object.assign(G,{time:sc.t,phase:'live',off:team,score:sc.score.slice(),shotClock:13.25,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
 const P=G.players,h=P[id],marks=new Map()
 P.forEach((p,j)=>{
  const [x,y,vx,vy,face,stam,stun]=sc.players[j],opp=P[(j+3)%6];
  Object.assign(p,{x,y,vx,vy,face,stam,opp,speed:Math.hypot(vx,vy),z:0,vz:0,cd:0,stun,stunK:'off',action:null,hasBall:false,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
  if(p.tm!==team)marks.set(p,opp)
 });
 if(mode==='down')Object.assign(P[sc.mark],{stun:1.1,stunK:'fall'});
 Object.assign(G.ball,{x:h.x,y:h.y,z:1.28,state:'loose',holder:-1,dead:false,wasShot:false});A.pickup(h);G.needClear=false;
 Object.assign(T,{marks,acquired:sc.t-2,defTeam:1-team,nextPass:sc.t-.5,nextPick:sc.t+.7,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
 Object.assign(h,{gotT:sc.t-1.5,passCatchT:-99,catchT:-99,catchHold:false,catchDribbled:true,gaUsed:false,dribDead:false,gather:false,cd:0});
 h.post=sc.post;h.dribDead=sc.dead;
 T.brain.reset();game.seed(seed);

 const at=sc.t-.52;
 T.lastPass={from:P[1],to:h,at,fromSpot:{x:3.1,y:8.1},returns:mode==='fresh'?0:2,
   catchGap:2.13,catchDist:6.68,catchArc:false,
   recentCatches:mode==='fresh'?[]:[{id:1,at:sc.t-2.62,gap:1.8,depth:6.96,arc:true}]};
 const r={seed,mode,key,actions:[]};
 for(let t=0;t<160&&G.phase==='live'&&G.off===team;t++){
  const a=h.action;
  T3.tick(1/60,{});
  const c=T.brain.last?.[id],shot=c?.options?.find(o=>o.kind==='shot');
  const q=c?.options?.filter(o=>o.kind==='pass'&&o.to===1&&!o.blocked).sort((a,b)=>b.value-a.value)[0];
  if(q&&r.cost==null)Object.assign(r,{cost:q.rotation,net:q.net,at:t});
  if(t===0)Object.assign(r,{first:c.route||c.kind,gap:shot?.releaseGap,risk:shot?.closeout});
  if(h.action!==a&&h.action)r.actions.push([t,h.action.type,h.action.v]);
  if(T.pass?.from===h&&r.to==null){r.to=T.pass.to.id;r.sent=t}
  if(r.to!=null&&P[r.to].hasBall&&T.lastPass?.from===h){r.caught=t;break}
  if(G.lastShot?.who===id){r.shot=[t,G.lastShot.name,G.lastShot.effectiveContest??G.lastShot.contest];break}
 }

 return r;
}
const fresh=cycle('fresh'), repeat=cycle(), down=cycle('down'),
  guard=cycle('repeat','curry'), center=cycle('repeat','shaq');
console.log(JSON.stringify({fresh,repeat,down,guard,center}));
assert.equal(fresh.cost,0,'首次接应不因回传被额外扣分');
assert(repeat.cost>0 && repeat.net<fresh.net && down.net>repeat.net,
  '反复传给被追上的队友要重看离手空间，追防倒地后应识别新机会');
assert(repeat.actions[0]?.[1]==='move' && (repeat.caught>repeat.sent || repeat.shot?.[2]<.7),
  '无新增益时先创造空间，不能把减少回传当作强投理由');
assert(down.caught>down.sent && guard.to===1 && guard.caught>guard.sent && guard.net>center.net,
  '换防后保留实际接应，同站射手接投机会高于中锋');
