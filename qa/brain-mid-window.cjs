// node qa/brain-mid-window.cjs [--profile file] [--form file]
// 范利尔等 01-01 18:26 的录像站位对照。未存教练、种子和历史视野，重置后由经理人自行处理。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const form=process.argv.indexOf('--form');
if(form>0)require('../js/form.js').apply(PH,require(require('node:path').resolve(process.argv[form+1])));
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const keys=["hvanlino01", "hroberal01", "gafford", "y1979PHI_hbibbyhe01", "jbrown", "y1977PHI_hmcginge01"];
// x, y, vx, vy, 朝向，体力，硬直秒数
const scenes={
  1733:{t:57.783,score:[4, 2],id:5,post:true,players:[
    [-3.487,9.305,-2.024,2.175,-3.963,95.374,0],
    [0.778,9.279,1.032,0.843,-5.17,78.202,0],
    [-2.128,12.17,-0.996,0.494,3.219,95.216,0],
    [-4.591,8.678,-3.322,0.048,2.789,93.516,0],
    [1.771,7.932,7.082,-0.37,-0.016,75.217,0],
    [-3.153,12.091,2.229,0.236,3.237,87.256,0]]},
  2056:{t:68.55,score:[4, 2],id:5,post:true,players:[
    [3.289,7.519,-3.515,-2.713,-21.334,94.383,0],
    [-4.778,10.008,2.17,-4.492,-7.404,94.738,0],
    [-2.089,10.032,0,0,3.975,59.322,0],
    [3.588,6.307,-3.104,-2.359,-2.491,94.021,0],
    [-6.018,9.209,2.556,-6.615,-1.203,91.7,0],
    [-2.627,9.44,0.043,0.096,10.274,75.217,0]]},
  6338:{t:211.3,score:[14, 10],id:5,post:false,players:[
    [-4.276,8.164,2.455,-2.805,-7.135,84.028,0],
    [4.624,10.724,2.989,4.146,7.229,84.812,0],
    [-1.179,11.944,-3.145,1.637,-9.381,75.613,0],
    [-4.925,7.119,5.002,-3.588,11.766,81.173,0],
    [6.212,10.783,3.464,5.294,-5.292,79.394,0],
    [-2.036,11.914,-0.866,0.391,-3.867,73.605,0]]},
  7351:{t:245.067,score:[16, 12],id:1,post:false,players:[
    [-1.482,8.321,0,0,6.021,78.65,0.217],
    [-3.982,11.464,-1.101,-2.86,-7.559,81.975,0],
    [2.898,11.628,1.9,-0.211,0.084,79.963,0],
    [1.12,11.894,4.02,0.834,0.205,80.503,0],
    [-1.509,12.21,1.164,-0.148,9.718,67.98,0],
    [-2.306,8.465,3.983,3.054,0.654,78.783,0]]},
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
 if(mode==='close')Object.assign(P[4],{x:-2.9,y:11.7,vx:0,vy:0,speed:0});
 if(mode==='rush')Object.assign(P[4],{x:-1.509,y:12.21,vx:-4,vy:-1,speed:4.12});
 if(mode==='down')Object.assign(P[4],{stun:1.1,stunK:'fall'});
 Object.assign(G.ball,{x:h.x,y:h.y,z:1.28,state:'loose',holder:-1,dead:false,wasShot:false});A.pickup(h);G.needClear=false;
 Object.assign(T,{marks,acquired:sc.t-2,defTeam:1-team,nextPass:sc.t-.5,nextPick:sc.t+.7,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
 Object.assign(h,{gotT:sc.t-1.5,passCatchT:-99,catchT:-99,catchHold:false,catchDribbled:true,gaUsed:false,dribDead:false,gather:false,cd:0});
 h.post=sc.post;
 T.brain.reset();game.seed(seed);
 const r={frame,seed,key:ks[id],mode,actions:[],reads:[]};
 for(let t=0;t<160&&G.phase==='live'&&G.off===team;t++){
  const a=h.action,owned=h.hasBall;
  T3.tick(1/60,{});
  const c=T.brain.last?.[id],shot=c?.options?.find(o=>o.kind==='shot');
  if(t===0)Object.assign(r,{first:c.route||c.kind,gap:shot?.releaseGap,risk:shot?.closeout});
  if(owned&&shot?.why==='已经收球，迎着单防近投')r.reads.push([t,shot.value,shot.releaseGap]);
  if(h.action!==a&&h.action)r.actions.push([t,h.action.type,h.action.v]);
  if(T.pass?.from===h&&r.to==null){r.to=T.pass.to.id;r.sent=t}
  if(r.to!=null&&P[r.to].hasBall&&T.lastPass?.from===h){r.caught=t;break}
  if(G.lastShot?.who===id){r.shot=[t,G.lastShot.name,G.lastShot.effectiveContest??G.lastShot.contest];break}
 }
 console.log(JSON.stringify(r,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
 return r;
}
const original=run(6338),wall=run(6338,'','tape',748);
const normal=run(7351),rush=run(7351,'','rush'),close=run(7351,'','close'),down=run(7351,'','down'),quick=run(7351,'curry');
const posts=[run(1733),run(2056)];
for(const p of [original,wall])assert(p.to===4 && p.caught>p.sent && !p.shot,
  '麦金尼斯被加福德守住，布朗已跑出接应空间，应能传稳');
assert(wall.actions.some(a=>a[1]==='fake') && wall.reads.some(a=>a[2]<.55 && a[1]<.4),
  '没有晃开正面防守人，不能因收球给被封住的近投额外高分');
assert(normal.first!=='shot' && normal.risk>.5 && !normal.shot && normal.caught>normal.sent,
  '罗伯特森急停收脚时仍可能被追回，应避免直接顶投');
for(const r of [rush,close])assert(r.risk>normal.risk && r.first!=='shot' && !r.shot && r.caught>r.sent,
  '正面扑防或贴住时不能把当前间距当作离手空间');
assert(down.first==='shot' && down.shot?.[1]==='急停跳投' && down.shot[2]<.2,
  '领防倒地后保留低干扰急停');
assert(quick.gap>normal.gap && quick.first==='shot' && quick.actions[0]?.[1]==='shot',
  '同一站位换快出手的库里应能先举球，允许后续按补防改传');
for(const p of posts)assert(p.first==='post' && (p.caught>p.sent || p.shot),
  '背身侧被守住时应保留护球再进攻的选择');
