'use strict';
// #721 自然局截取的接稳站位，60 Hz。固定视野从接球开始形成，历史盖帽只走正式事件接口。
// 只设置初态，之后的决策、脚步、传球和结算全部由比赛引擎执行。
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH, {G,t5:A}=game, {T}=T3;
const rosters={"78":["jgreen","markkanen","portis","kgeorge","jjj","nurkic"],"158":["hvanlino01","haliburton","drummond","y2021WAS_hwestbru01","y1996WSB_hhowarju01","ad"]};
// 位置、速度、朝向、体力、硬直、硬直类型、掩护减速截止、背身。
const frames={
  3036:{"t":50.11667,"score":[5,6],"clock":21.13333,"id":2,"from":1,"fromSpot":{"x":6.31378,"y":9.94649},"catchDist":0.69468,"catchGap":1.65835,"catchArc":false,"positions":[[1.98391,10.50456,0.08715,1.18678,1.49932,90.87727,0.16667,"off",0,false],
    [6.34338,9.91585,0,0,3.02634,96.38764,0,"off",0,false],
    [-0.36596,11.83453,2.21152,1.41581,-5.69203,96.31209,0,"off",0,false],
    [5.62114,10.25991,0,0,-0.44457,96.21718,0,"off",0,false],
    [0.9806,10.8666,0.8806,4.18774,1.03355,96.4651,0,"spin",49.05946,false],
    [0.516,9.98008,-2.17121,5.6599,1.8216,92.24689,0,"off",0,false]]},

  3970:{"t":64.5833,"score":[7,8],"clock":20.8667,"id":2,"from":1,"fromSpot":{"x":-6.0869,"y":8.6335},"catchDist":1.5996,"catchGap":2.4298,"catchArc":false,"recent":[{"id":1,"at":64.2167,"gap":1.7064,"depth":7.1712,"arc":true}],positions:[
    [-3.0237,6.1203,-2.2517,-0.6997,-2.8396,86.0213,0,"off",0,false],
    [-5.8759,7.8916,0,0,-1.2172,95.3847,0,"off",0,false],
    [-1.5996,12.429,-1.3273,2.5609,2.0491,95.2425,0,"bodyBump",0,false],
    [-5.0107,8.731,0.4959,-1.6252,-8.6545,95.1494,0,"bodyBump",0,false],
    [-1.7119,8.0015,-3.3015,-1.7076,-8.188,95.5468,0,"off",0,false],
    [-2.138,10.0595,4.1841,5.6354,-5.3502,82.8621,0,"fall",0,false]]},
  5756:{"t":93.3167,"score":[9,12],"clock":18.7,"id":2,"from":0,"fromSpot":{"x":-1.3157,"y":9.9587},"catchDist":1.8936,"catchGap":1.0331,"catchArc":false,"recent":[{"id":0,"at":92.4167,"gap":2.5464,"depth":2.7682,"arc":false},{"id":1,"at":91.7833,"gap":2.0624,"depth":7.2069,"arc":true}],positions:[
    [-1.2815,9.9122,0,0,6.6473,92.7858,0,"bodyBump",0,false],
    [2.9378,6.045,0,0,1.9143,93.2148,0,"off",0,false],
    [1.8303,11.9393,-0.0634,-0.4403,-9.4253,92.9364,0,"off",0,false],
    [2.3751,7.3171,0,0,-1.1543,93.0651,0,"bodyBump",0,false],
    [1.8333,10.9062,-2.5455,-0.5798,-3.1073,88.4131,0.3167,"off",0,false],
    [-0.6718,11.0344,0,0,4.2147,92.9146,0,"bodyBump",0,false]]},
  6017:{"t":97.05,"score":[9,12],"clock":14.9667,"id":2,"from":0,"fromSpot":{"x":0.4847,"y":6.4986},"catchDist":2.2629,"catchGap":1.3353,"catchArc":false,positions:[
    [1.2332,7.3053,0,0,0.8315,92.3818,0,"bodyBump",0,false],
    [6.8734,11.7448,0,0,3.1316,92.8986,0,"off",0,false],
    [2.0118,11.3889,0,0,-9.1882,92.6795,0,"off",0,false],
    [5.6538,11.7618,0,0,-0.0139,92.746,0,"bodyBump",0,false],
    [0.7929,11.9343,0,0,-0.4207,93.1302,0,"off",0,false],
    [0.8635,8.8709,0.1722,-0.9985,4.9443,92.5147,0,"bodyBump",0,false]]},
  7584:{"t":124.4667,"score":[10,8],"clock":21.9,"id":1,"from":2,"fromSpot":{"x":2.1871,"y":11.2212},"catchDist":6.9566,"catchGap":2.025,"catchArc":true,positions:[
    [-4.0959,6.5739,-4.8274,1.6318,9.0988,89.8987,0,"bodyBump",0,false],
    [3.8745,6.6473,3.2204,1.3911,12.974,82.9701,0,"off",116.9442,false],
    [4.9606,11.4867,4.5856,1.1542,6.5281,77.901,0,"off",0,false],
    [-1.2063,8.313,-6.465,-0.1425,3.3945,88.1551,0,"off",0,false],
    [2.7694,11.7877,3.9184,0.4172,-0.1365,71.9392,0,"bodyBump",0,false],
    [2.2007,7.7871,4.6046,-0.1107,6.2592,89.958,0,"off",0,false]]},
};
function play(frame,mode='recent',key) {
  const s=frames[frame], n=frame===7584 ? 78 : 158;
  const keys=rosters[n].slice(),seed=6013+47*n;
  if (key) keys[s.id]=key;
  begin(keys,seed,n===78?'pick':'auto');
  A.checkStep(2);
  Object.assign(G,{time:s.t,phase:'live',off:0,score:s.score.slice(),shotClock:s.clock,chk:null,intro:null,banner:null,
    needClear:false,clearOk:null,lastShot:null});
  const P=G.players,h=P[s.id],marks=new Map();
  P.forEach((p,i)=>{
    const [x,y,vx,vy,face,stam,stun,stunK,screenSlow3,post]=s.positions[i],opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx,vy,face,stam,stun,stunK,screenSlow3,post,opp,speed:Math.hypot(vx,vy),
      z:0,vz:0,cd:0,action:null,hasBall:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(p.tm===1)marks.set(p,opp);
  });
  // 接稳时面向追兵，固定站位只读本拍。原局遮挡期间的记忆另外从跳球回放。
  if(frame===3036){
    h.face=-1;
    if(mode==='stop')Object.assign(P[5],{vx:0,vy:0,speed:0});
    if(mode==='exit')Object.assign(P[5],{vx:2.17,vy:-5.66});
    if(mode==='late')G.shotClock=1.5;
  }
  if(mode==='away')Object.assign(P[5],{x:5.8,y:6,vx:0,vy:0,speed:0});
  if(mode==='free')Object.assign(P[4],{x:-5.8,y:7,vx:0,vy:0,speed:0});
  if(mode==='fall')Object.assign(P[5],{stun:1,stunK:'fall'});
  Object.assign(G.ball,{x:h.x,y:h.y,z:1.28,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:s.t,defTeam:1,nextPass:s.t-.5,nextPick:s.t+.7,cover:null,swap:null,
    lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
  Object.assign(h,{gotT:s.t,passCatchT:s.t,catchT:s.t,catchHold:true,catchDribbled:false,gaUsed:false,dribDead:false,gather:true,cd:0});
  T.lastPass={from:P[s.from],to:h,at:s.t,fromSpot:s.fromSpot,returns:s.returns,catchDist:s.catchDist,
    catchGap:s.catchGap,catchArc:s.catchArc,recentCatches:s.recent};
  if(n===158 && frame!==3036 && mode!=='first'){
    G.time=s.t-(mode==='expired'?46:5);
    if (frame===5756 || frame===6017) { G.time-=15; T.brain.rimBlock(h,mode==='other'?P[3]:P[5]); G.time+=15; }
    T.brain.rimBlock(h,mode==='other'?P[3]:P[5]);
    G.time=s.t;
  }
  // 保持相同面向和接球点，单独对照来球瞬间受夹与有空间。
  if(mode==='turn'||mode==='tight'){
    h.face+=.6;
    if(mode==='tight') T.lastPass.catchGap=1;
  }
  T.brain.reset();game.seed(seed);
  const r={frame,mode,key:keys[s.id],moves:[]};
  let last;
  for(let i=0;i<165 && G.phase==='live' && G.off===0;i++){
    T3.tick(1/60,{});
    const w=T.brain.last?.[s.id],a=h.action?.type || w?.kind;
    if(!i){r.why=w?.why;if(a==='layup') r.foot=h.action.wp?.[0];}
    if(a && a!==last){r.moves.push(a+'@'+i);last=a}
    if(T.pass?.from===h && r.to==null){r.to=T.pass.to.id;r.sent=i}
    if(r.to!=null && P[r.to].hasBall){r.caught=i;break}
    if(G.lastShot?.who===h.id){r.shot=G.lastShot.name;r.dropped=!!G.lastShot.dropped;if(!r.dropped && G.ball.state!=='shot')break}
  }
  return {...r,tov:G.stats[h.id].tov,fg:G.stats[h.id].fg,fga:G.stats[h.id].fga,blk:P.slice(3).reduce((s,p)=>s+G.stats[p.id].blk,0)};
}
const runs=[];
for(const mode of ['first','away','stop','exit','fall','late'])runs.push(play(3036,mode));
for(const key of ['shaq','giannis','gobert'])runs.push(play(3036,'first',key));
for(const frame of [5756,6017,3970]){
  for(const mode of ['first','recent','expired','away','fall','other']) runs.push(play(frame,mode));
  for(const key of ['giannis','shaq']) runs.push(play(frame,'recent',key));
}
for(const mode of ['first','free','away','turn','tight'])runs.push(play(7584,mode));
console.log(JSON.stringify(runs));
// 结果按实际动作，而非某一个候选分数断言。清球重置后依然能记住刚才的盖帽。
const at=(frame,mode,key='drummond')=>runs.find(r=>r.frame===frame && r.mode===mode && r.key===key);
for(const mode of ['first','expired','other','away','fall']){
  const r=at(5756,mode);
  assert(r.moves[0]==='dunk@0',JSON.stringify(r));
  // 默认档近侧对抗是受阻强投，未碰球不记帽。C1 的同一站位是手中盖帽。
  if(mode==='away'||mode==='fall') assert(r.fga===1 && !r.blk && !r.dropped,JSON.stringify(r));
  else if(process.argv.includes('--profile')) assert(r.fga===1 && r.blk===1 && !r.dropped,JSON.stringify(r));
  else assert(r.shot==='受阻强投' && r.fga===1 && r.fg===0 && r.tov===0 && !r.dropped && !r.blk,JSON.stringify(r));
}
for(const key of ['giannis','shaq']){
  const r=at(5756,'recent',key);
  assert(r.moves[0]==='dunk@0',JSON.stringify(r));
}
// 已经开扣时，弱侧不能临时撤掉底角再引发空中回传。背打时守将退开，原接应点应能接稳。
const straight=at(5756,'first'),outlet=at(6017,'fall');
assert(!straight.moves.some(a=>a.startsWith('airPass@')),JSON.stringify(straight));
assert(outlet.moves[0]==='post@0' && outlet.to===0 && outlet.sent>0 &&
  outlet.caught>outlet.sent && !outlet.tov,JSON.stringify(outlet));
const post=at(6017,'recent'), plain=at(6017,'first'), gone=at(6017,'expired');
assert(post.moves[1].startsWith('move@') && post.fga===1 && !post.blk,JSON.stringify(post));
assert(plain.moves[1].startsWith('dunk@') && gone.moves[1]===plain.moves[1],JSON.stringify([plain,gone]));
assert(at(6017,'recent','shaq').shot==='勾手');
if(process.argv.includes('--profile')){
  const r=at(5756,'recent');
  assert(at(5756,'first').blk===1 && r.moves.some(m=>m.startsWith('layup@')) &&
    r.caught>r.sent && !r.blk,JSON.stringify(r));
}
const close=at(7584,'first','markkanen'),wide=at(7584,'free','markkanen');
assert(close.moves[0]==='move@0' && wide.to===2 && wide.caught>wide.sent,JSON.stringify([close,wide]));

const turn=at(7584,'turn','markkanen'),tight=at(7584,'tight','markkanen');
assert(turn.moves[0]==='move@0' && turn.sent>0 && turn.caught>turn.sent,JSON.stringify(turn));
assert(tight.sent===0 && tight.to===2 && tight.caught>tight.sent,JSON.stringify(tight));
for(const mode of ['recent','away']){
  const r=at(3970,mode);
  assert(r.moves[0]==='dunk@0' && r.fga===1,JSON.stringify(r));
}

// 相同举球点，换防守方向、运动状态和进攻人。只有 C1 的收步落点满足这次避让条件。
for(const mode of ['away','stop','exit','fall','late']){
  const r=at(3036,mode);
  assert(r.moves[0]==='dunk@0',JSON.stringify(r));
}
for(const key of ['shaq','giannis'])assert(at(3036,'first',key).moves[0]==='dunk@0');
for(const key of ['drummond','gobert']){
  const r=at(3036,'first',key);
  if(process.argv.includes('--profile')){
    assert(r.moves[0]==='layup@0' && r.fga===1 && !r.blk && !r.tov,JSON.stringify(r));
    const {x,y,fx,fy}=r.foot;
    assert(Math.hypot(x-fx,y-fy)>.1 && Math.hypot(x-fx,y-fy)<=.460001,JSON.stringify(r));
  }else assert(r.moves[0]==='dunk@0',JSON.stringify(r));
}
