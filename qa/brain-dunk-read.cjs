// 第 72 场 3691 帧与第 75 场 20777 帧附近的站位，重置视野与持球历史。
// 位置、速度、朝向来自回合。持球人体力取原帧，其他人统一体力以便换人对照。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const data={};
data[3715]={"id": 2, "keys": ["jgreen", "markkanen", "portis", "kgeorge", "jjj", "nurkic"], "shotClock": 19.85, "mark": 4, "positions": [[2.3693, 5.9306, -0.9975, -0.6036, -21.5515, 83, 0], [6.7567, 11.0345, -2.4802, -6.2532, -8.229, 83, 0], [-1.2487, 10.9797, -0.8516, 6.0371, 26.9554, 77.0442, 0], [3.4325, 7.2124, -4.464, -2.1222, 3.5854, 83, 0], [-0.0228, 10.8574, -1.0305, 3.8536, 3.0422, 83, 0], [6.3194, 11.8324, -0.8828, -4.2908, 23.359, 83, 0]]};
data[20810]={"id": 2, "keys": ["harper", "holiday", "robwilliams", "giddey", "cwilson", "jalensmith"], "shotClock": 18.6667, "mark": 5, "positions": [[3.7859, 6.8015, -3.0022, -3.4132, -2.1596, 83, 0], [-6.8773, 11.6152, -0.142, 1.9854, -10.8856, 83, 0], [-1.8141, 10.5297, -0.435, 5.6619, -4.6077, 69.454, 0], [3.3061, 8.2363, 1.7566, -2.0226, -13.422, 83, 0], [-5.8048, 11.1136, -0.6665, 3.6281, 8.6511, 83, 0], [-0.9948, 10.7486, 0.3656, 3.0352, -9.1636, 83, 0]]};
function court(frame,mode,key,seed=721){
 const {id,keys,mark,positions,shotClock}=data[frame],ks=keys.slice(),team=id<3?0:1;
 if(key)ks[id]=key;
 const sc={id,score:[9,10],t:83,players:positions,mark,post:false,dead:false};
 begin(ks,seed,'auto');A.checkStep(2);
 Object.assign(G,{time:sc.t,phase:'live',off:team,score:sc.score.slice(),shotClock,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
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
 if(mode==='square')Object.assign(P[mark],{x:-.51,y:11.83,vx:0,vy:0,speed:0});
 if(mode==='wing'){
   Object.assign(P[0],{x:5,y:8,vx:0,vy:0,speed:0});
   Object.assign(P[3],{x:4.9,y:4.7,vx:0,vy:0,speed:0});
 }
 if(mode==='away')Object.assign(P[mark],{x:5.6,y:7,vx:0,vy:0,speed:0});
 T.brain.reset();game.seed(seed);
 let r={frame,mode,key:ks[id]};
 for(let t=0;t<175&&G.phase==='live'&&G.off===team;t++){
  T3.tick(1/60,{});
  const c=T.brain.last?.[id],rim=c?.options?.find(q=>q.kind==='finish');
  if(t===0)Object.assign(r,{first:c.kind,route:c.route,cost:rim?.pressureCost,score:rim?.value});
  if(t===12)r.shift=Math.hypot(h.x-positions[id][0],h.y-positions[id][1]);
  if(!r.act && h.action)Object.assign(r,{act:h.action.type,start:t});
  if(T.pass?.from===h && r.to==null)Object.assign(r,{to:T.pass.to.id,sent:t});
  if(r.to!=null && P[r.to].hasBall&&T.lastPass?.from===h){r.caught=t;break}
  if(G.lastShot?.who===id && !r.shot)Object.assign(r,{shot:G.lastShot.name,gap:G.lastShot.effectiveContest??G.lastShot.contest});
  if(r.shot && G.ball.state!=='shot')break;
 }
 return {...r,fg:G.stats[id].fg,fga:G.stats[id].fga};
}

const wall=court(3715,'guard'), down=court(3715,'down'), open=court(3715,'away'),
      power=court(3715,'guard','giannis'), wing=court(20810,'wing'),
      set=court(3715,'square'), contact=court(3715,'square','giannis');
console.log(JSON.stringify({wall,down,open,power,wing,set,contact}));
// 正面站定在两档都能封到。原横切在默认档已经冲过出手点，在 C1 仍可干扰。
{
  const risk=set, strong=contact;
  assert(risk.cost>0 && risk.first==='move' && risk.shift>.35, '正面护筐人能封到球，先改变起扣线路');
  assert(risk.act==='dunk' && risk.gap<.7 && risk.fga===1, '换角度后保留低干扰扣篮');
  assert(strong.cost<risk.cost && strong.act==='dunk' && strong.start<risk.start, '同站位换人保留对抗优势');
}
for(const r of [down,open])assert(r.cost===0 && r.start===0 && r.act==='dunk' && r.fga===1,
  '倒地、远离的守将不能挡住空篮');
if (process.argv.includes('--profile')) {
  assert(wall.cost>0 && wall.first==='move' && wall.shift>.35, '可见护筐人能封到球，先改变起扣线路');
  assert(wall.act==='dunk' && wall.gap<.7 && wall.fga===1, '换角度后保留低干扰扣篮，不把避险变成回传');
  assert(power.cost<wall.cost && power.act==='dunk' && power.start<wall.start, '同位置换人，保留对抗优势');
  assert(wing.to===0 && wing.sent>wing.start && wing.caught>wing.sent, '启动后真实分球并接稳');
} else {
  assert(wall.cost===0 && wall.act==='dunk' && wall.start===0 && wall.gap<.15 && wall.fg===1,
    '横切已冲过举球侧时保留第一拍低干扰扣篮');
}

// 第 158 场第二次突破的持球人与横切补防站位。外侧队友静止，重置体力、观察历史与随机序列。
data[7068]={"id": 2, "keys": ["hvanlino01", "haliburton", "drummond", "y2021WAS_hwestbru01", "y1996WSB_hhowarju01", "ad"], "shotClock": 15.8, "mark": 4, "positions": [[3.18725, 11.91202, 0, 0, 2.07611, 82, 0], [-4.74685, 7.77964, 0, 0, 2.27504, 82, 0], [0.64162, 10.41423, 3.02687, 5.06167, 19.75155, 82, 0], [2.48119, 11.30929, -0.36072, 5.12902, 1.64377, 82, 0], [-0.17309, 11.59602, 1.94616, 2.72534, 11.57381, 82, 0], [-2.6833, 6.83665, -4.44777, 2.08495, -9.86251, 82, 0]]};
const cross=court(7068,'guard'), empty=court(7068,'away'), drive=court(7068,'guard','giannis');
console.log(JSON.stringify({cross,empty,drive}));
assert(cross.cost>0 && cross.first==='move' && cross.route==='angle' && cross.start>0 &&
  cross.act==='dunk' && cross.caught>cross.sent && cross.sent>cross.start,JSON.stringify(cross));
assert(empty.cost===0 && empty.start===0 && empty.act==='dunk' && empty.fg===1,JSON.stringify(empty));
assert(drive.cost<cross.cost && drive.start<cross.start && drive.act==='dunk' && drive.fg===1,JSON.stringify(drive));
