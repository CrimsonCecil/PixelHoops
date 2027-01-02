'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
// 1 月 2 日范利尔 8–21。录像每秒 30 帧，取首次接稳的六人平面坐标、速度、朝向、体力与硬直。
// 重置视野、档位以外的比赛历史和攻时。只交接球权，之后让经理人自行输入，记录真实出手和盖帽。
const keys=['hvanlino01','haliburton','drummond','y2021WAS_hwestbru01','y1996WSB_hhowarju01','ad'];
const positionsByFrame={
  484:[[5.588, 7.783, 0.324, 0.519, -3.851, 98.939, 0], [-1.386, 7.922, -0.556, 0.242, 7.639, 98.791, 0], [1.432, 11.699, 0, 0, 3.094, 91.92, 0], [-0.605, 8.523, -3.96, 2.908, 2.508, 91.236, 0], [4.937, 8.248, 0, 0, -0.787, 99.079, 0], [0.228, 12, 0.642, 3.045, 0.407, 97.19, 0]],
  1227:[[0.078, 7.973, 0.276, 0.082, 1.564, 92.238, 0], [-5.493, 7.857, 0.249, -0.672, 5.062, 96.8, 0], [-0.576, 10.564, -2.463, 4.345, 1.896, 83.315, 0], [-4.633, 9.93, 1.55, -5.215, -7.648, 96.233, 0], [-0.002, 7.177, -0.576, 0.155, -4.644, 88.389, 0], [-0.795, 7.877, 0.31, 1.109, -5.599, 96.494, 0]],
  1810:[[3.137, 6.116, 0.524, 0.368, 2.101, 95.502, 0], [6.434, 10.264, -0.22, -0.565, 2.968, 95.369, 0], [-1.644, 12.29, 0, 0, -6.281, 88.319, 0], [4.885, 10.791, 0.472, -0.18, 5.961, 95.206, 0], [2.536, 7.167, 0.207, -0.34, -1.06, 95.755, 0], [-0.427, 12.367, -0.056, 0.007, 3.205, 95.175, 0]],
  2247:[[-5.356, 7.798, -3.599, -1.416, -8.974, 94.134, 0], [-2.966, 5.615, 1.21, 0.091, -10.545, 93.686, 0], [-2.078, 11.747, 2.002, 0.654, -0.556, 93.541, 0], [-2.432, 6.554, -2.502, -0.969, 3.749, 93.843, 0], [-2.709, 9.83, -5.666, -4.084, -15.083, 93.867, 0], [-0.932, 12.145, 1.178, 0.184, 9.76, 93.86, 0]],
  4638:[[-4.241, 6.8, 0.569, -0.293, 0.87, 88.805, 0], [5.341, 7.663, 1.198, 1.41, 0.724, 80.219, 0], [0.948, 11.94, 0, 0, 4.442, 81.544, 0], [4.076, 7.744, 4.526, 2.441, 0.495, 88.538, 0], [-3.251, 8.308, -0.021, -0.655, -8.437, 89.647, 0], [0.4, 12.789, -1.818, -4.026, -1.676, 81.045, 0]],
  4620:[[-4.25, 6.805, 0, 0, -0.269, 88.917, 0], [2.981, 6.165, 4.202, -0.579, -0.137, 77.866, 0], [-0.099, 12.172, 0.434, -0.096, 3.178, 88.444, 0], [1.147, 7.134, 6.63, -1.579, -0.234, 87.999, 0], [-3.462, 8.566, 1.091, -1.362, -8.275, 89.689, 0], [1.578, 15, -0.01, 2.041, -2.114, 81.677, 0]],
};
function court(frame,mode='normal',key,seed=721) {
 const id=frame===4620?0:2, mark=5, positions=positionsByFrame[frame], ks=keys.slice(),team=0,shotClock=16;
 if(mode==='small')ks[mark]='curry';
 if(key)ks[id]=key;
 const sc={score:[9,10],t:83,players:positions};
 begin(ks,seed,'auto');A.checkStep(2);
 Object.assign(G,{time:sc.t,phase:'live',off:team,score:sc.score.slice(),shotClock:mode==="late"?1.5:shotClock,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
 const P=G.players,h=P[id],marks=new Map()
 P.forEach((p,j)=>{
  const [x,y,vx,vy,face,stam,stun]=sc.players[j],opp=P[(j+3)%6];
  Object.assign(p,{x,y,vx,vy,face,stam,opp,speed:Math.hypot(vx,vy),z:0,vz:0,cd:0,stun,stunK:'off',action:null,hasBall:false,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
  if(p.tm!==team)marks.set(p,opp)
 });
 if(mode==='down')Object.assign(P[mark],{stun:1.1,stunK:'fall'});
 Object.assign(G.ball,{x:h.x,y:h.y,z:1.28,state:'loose',holder:-1,dead:false,wasShot:false});A.pickup(h);G.needClear=false;
 Object.assign(T,{marks,acquired:sc.t,defTeam:1-team,nextPass:sc.t-.5,nextPick:sc.t+.7,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
 Object.assign(h,{gotT:sc.t,passCatchT:sc.t,catchT:sc.t,catchHold:true,catchDribbled:false,gaUsed:false,dribDead:false,gather:true,cd:0});

 if(mode==='away')Object.assign(P[mark],{x:5.6,y:7,vx:0,vy:0,speed:0});

 const from=P[id===0?2:[484,1810,2247].includes(frame)?1:0];
 T.lastPass={from,to:h,at:sc.t,finishFeed:id===0,catchDist:game.distHoop(h),catchGap:Math.min(...P.slice(3).map(q=>Math.hypot(q.x-h.x,q.y-h.y)))};
 T.brain.reset();game.seed(seed);
 let r={frame,mode,key:ks[id]}, last='';
 for(let t=0;t<205&&G.phase==='live'&&G.off===team;t++){
   T3.tick(1/60,{});
   const c=T.brain.last?.[id],a=h.action,kind=a?.type||c?.kind;
   if(r.slip && r.guardZ==null && G.ball.state==='shot') r.guardZ=P[5].z;
   if(t===0) r.first=c?.kind;
   if(P[5].action?.type==='block' && P[5].z>.1) r.jumped=true;
   if(a?.type==='fake') r.pump=true;
   if(a?.type==='layup' && r.pump && r.jumped) r.slip=true;
   if(kind && last!==kind){(r.moves??=[]).push(kind+'@'+t);last=kind}
   if(T.pass?.from===h && r.to==null)Object.assign(r,{to:T.pass.to.id,sent:t});
   if(r.to!=null&&P[r.to].hasBall&&T.lastPass?.from===h){r.caught=t;break}
   if(G.lastShot?.who===id&&!r.shot)Object.assign(r,{shot:G.lastShot.name,gap:G.lastShot.effectiveContest??G.lastShot.contest});
   if(r.shot && G.ball.state!=='shot')break;
 }
 return {...r,fg:G.stats[id].fg,fga:G.stats[id].fga,blk:G.stats[5].blk};
}

const runs=[];
for(const frame of [484,1810,4638]){
 const guarded=court(frame), away=court(frame,'away'), down=court(frame,'down'), small=court(frame,'small'), late=court(frame,'late');
 const star=court(frame,'normal','giannis'), big=court(frame,'normal','shaq');
 runs.push(guarded,away,down,small,late,star,big);
 assert(guarded.first==='fake' && guarded.slip && guarded.blk===0 && guarded.fga===1,JSON.stringify(guarded));
 if(process.argv.includes('--profile')) assert(guarded.guardZ<.10,'出手时应已避开封盖高点 '+JSON.stringify(guarded));
 for(const free of [away,down,small]) assert(!free.pump && free.moves.some(a=>a.startsWith('dunk@')) && free.fga===1,JSON.stringify(free));
 assert(!late.pump && late.first==='finish',JSON.stringify(late));
 assert(star.first==='finish' && big.first!=='fake',JSON.stringify([star,big]));
}
const outlet=court(4620), low=court(2247), chase=court(1227);
assert(outlet.to==null && outlet.fga===1 && outlet.gap<.3,JSON.stringify(outlet));
assert(low.first==='move' && low.fga===1,JSON.stringify(low));
assert(chase.moves[0]==='dunk@0',JSON.stringify(chase));
console.log(JSON.stringify([...runs,outlet,low,chase]));
