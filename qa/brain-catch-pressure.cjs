// node qa/brain-catch-pressure.cjs [--profile file] [--form file]
// C1 自然局 #672 的人、球、速度、朝向、体力和受撞状态。按站位重开，不接续旧随机流和视野。
// 帧号取自 149 场种子 13016、144 场种子 12781。分别对照领防倒地、相同站位换持球人。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const form=process.argv.indexOf('--form');
if(form>0)require('../js/form.js').apply(PH,require(require('node:path').resolve(process.argv[form+1])));
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const keys=["hvanlino01", "hroberal01", "gafford", "y1979PHI_hbibbyhe01", "jbrown", "y1977PHI_hmcginge01"];
// x, y, vx, vy, 朝向，体力，硬直秒数
const scenes={
  5679:{"t":92.2333,"id":5,"score":[0,8],"post":true,"dead":false,"mark":2,"players":[
    [-3.6374,9.118,2.824,0.6612,0.4008,92.4109,0],
    [4.6242,12.2246,3.9794,-2.7845,-0.6105,65.2798,0],
    [1.2257,11.7612,0,0,12.0236,92.2278,0],
    [-4.8446,7.7783,2.2661,0.5775,0.2579,91.9511,0],
    [6.0973,11.7489,0.8343,-4.4506,17.443,13.954,0],
    [1.9402,11.329,-1.9516,1.1025,-6.7504,92.0362,0]]},
  7945:{"t":130.75,"id":0,"score":[6,8],"post":false,"dead":false,"mark":3,"players":[
    [-3.9344,7.296,-4.018,4.5216,1.5509,89.4897,0],
    [1.9471,5.6925,-7.1163,-0.748,-2.9272,83.5945,0],
    [3.3634,11.6798,0,0,3.5966,90.3928,0],
    [-1.6502,8.8479,-0.2739,3.0893,-2.5448,90.8184,0],
    [2.4068,6.4471,-2.7746,-2.3637,-2.436,90.2449,0],
    [2.4749,11.8705,0,0,5.2631,90.8123,0]]},
  11247:{"t":184.45,"id":5,"score":[8,10],"post":false,"dead":true,"mark":2,"players":[
    [6.035,11.579,-1.4668,-1.9932,6.2195,85.9584,0],
    [4.1294,8.3583,-3.2665,-1.0609,-3.6835,86.396,0],
    [0.2077,12.0326,-0.5566,-1.4363,-7.6321,75.0235,0],
    [6.6585,11.0778,-3.6943,-4.5733,-2.1691,53.2902,0],
    [4.3554,7.5909,-6.0639,-1.6398,-15.6415,84.2258,0],
    [0.3949,11.2026,0,0,27.3253,80.9114,0]]},
  23117:{"t":377.3333,"id":3,"score":[24,23],"post":false,"dead":false,"mark":0,"players":[
    [-2.4942,11.819,0.1829,0.8036,-3.1906,61.6722,0],
    [2.9346,7.1682,3.337,2.4715,-0.7499,71.7282,0],
    [1.2066,11.9742,0,0,-1.4527,70.8114,0],
    [-5.5087,12.0279,-3.0935,3.8112,1.4654,24.0366,0],
    [4.2243,6.7986,5.6238,4.3197,-11.8822,37.673,0],
    [2.0444,11.4675,0,0,2.8674,72.441,0]]},
};
function run(frame,key='',mode='tape',seed=721){
 const sc=scenes[frame],id=sc.id,team=+(id>=3),ks=keys.slice();
 if(key)ks[id]=key;
 begin(ks,seed,'auto');A.checkStep(2);
 Object.assign(G,{time:sc.t,phase:'live',off:team,score:sc.score.slice(),shotClock:14,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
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
 const r={frame,seed,key:ks[id],mode,actions:[]};
 for(let t=0;t<160&&G.phase==='live'&&G.off===team;t++){
  const a=h.action;
  T3.tick(1/60,{});
  const c=T.brain.last?.[id],shot=c?.options?.find(o=>o.kind==='shot');
  if(t===1)r.nextRisk=shot?.closeout;
  if(t===0)Object.assign(r,{first:c.route||c.kind,gap:shot?.releaseGap,risk:shot?.closeout});
  if(h.action!==a&&h.action)r.actions.push([t,h.action.type,h.action.v]);
  if(T.pass?.from===h&&r.to==null){r.to=T.pass.to.id;r.sent=t}
  if(r.to!=null&&P[r.to].hasBall&&T.lastPass?.from===h){r.caught=t;break}
  if(G.lastShot?.who===id){r.shot=[t,G.lastShot.name,G.lastShot.effectiveContest??G.lastShot.contest];break}
 }
 console.log(JSON.stringify(r,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
 return r;
}
const long=run(7945),late=run(23117),open=run(23117,'','down');
const quick=run(23117,'curry'),big=run(5679,'shaq'),post=run(5679);
const tight=run(11247),clear=run(11247,'','down');

assert(long.risk>.7 && long.first!=='shot' && long.caught>long.sent,
  '正面同向追防仍能补到出手点，给可接稳的侧翼');
assert(late.risk>.65 && late.nextRisk>.55 && late.first==='angle' &&
  late.actions[0][0]>1, '正面人刚离开视野，下一帧不能当作彻底摆脱');
assert(open.first==='shot' && open.shot?.[2]<.15, '同站位领防倒地则直接急停');
assert(quick.gap>late.gap && quick.first==='arcStep' && quick.actions[0][1]==='move' &&
  (quick.shot?.[2]<.7 || quick.caught>quick.sent), '快投手有空间利用后撤到三分线，随后按补防再读');
assert(big.actions.some(a=>a[1]==='dunk') && big.shot?.[2]<.3 &&
  post.actions.some(a=>a[2]==='postfade') && (post.shot || post.caught>post.sent),
  '同一低位对抗下，保留强起和背身技术的区别');
assert(tight.first==='wait' && tight.caught>tight.sent && !tight.shot &&
  clear.first==='shot' && clear.shot?.[2]<.15, '收死被堵时可以护球找接应，对手倒地则不等');
