// node qa/paint-partner.cjs [--profile C1.json]
// 弧顶突破，弱侧底角同一站位换接应人、换防守。只放置开局，跑动和出手交给比赛。
'use strict';
const assert=require('node:assert/strict');
require('./brain-teamwork.cjs');
const {game,T3,manager:m}=PH,{G,t5:A}=game,{T}=T3,H=A.HOOP;
function play(ball,x,y,key='gobert',cover='free',side=1) {
 const keys=[ball,'klay',key,'holiday','kobe','jjj'],seed=1143;
 T3.stop();m.cancel();game.seed(seed);m.plan({core:-1,attack:'auto',defense:'auto'});
 const {config,bench}=m.begin();
 T3.start({...config,clock:24,target:21,replay:false,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
 A.checkStep(2);
 const P=G.players,h=P[0],c=P[2],marks=new Map();
 Object.assign(G,{phase:'live',time:7,off:0,score:[0,0],shotClock:19,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
 const pos=[[1.7,6.25,-.32,5.75],[6.95,11.25],[-6.9,11.95],[x,y,0,0],[5.65,11.1],[-5.45,8,.2,-1]];
 if(cover==='wall')pos[5]=[-2.8,11.9];
 if(cover==='busy')pos[1]=[-2.25,11.8];
 pos.forEach(([x,y,vx=0,vy=0],i)=>{
  const p=P[i],opp=P[(i+3)%6];
  Object.assign(p,{x:side*x,y,vx:side*vx,vy,face:i===0?Math.atan2(vy,side*vx):Math.atan2(h.y-y,h.x-side*x),stam:96,opp,speed:Math.hypot(vx,vy),z:0,vz:0,cd:0,stun:0,
    action:null,hasBall:i===0,post:false,prev:A.zeroInp(),dribDead:false,gather:false,off:false});
  Object.assign(p.ai,{hx:opp.x,hy:opp.y});if(i>=3)marks.set(p,opp);
 });
 Object.assign(G.ball,A.catchPt(h),{vx:0,vy:0,z:1,vz:0,state:'held',holder:0,lastTouch:0,dead:false,wasShot:false});
 Object.assign(T,{jump:null,marks,acquired:G.time-.5,defTeam:1,nextPass:G.time,nextPick:G.time+1,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
 T.brain.reset();game.seed(seed);
 const row={ball,x,y,key,cover,side,min:8};
 for(let n=0;n<125&&G.phase==='live'&&G.off===0;n++){
  T3.tick(1/60,{});
  const r=T.brain.last?.[2],dist=p=>Math.hypot(p.x-H.x,p.y-H.y);
  if(n===0)Object.assign(row,{route:r?.route,why:r?.why});
  const candidates=(T.brain.last||[]).flatMap(o=>(o?.options||[]).filter(v=>v.divePocket));
  assert(candidates.length<=1,'无球跑位不能把两名队友同时分到同一低位接应职责');
  for (const o of candidates) assert(Number.isFinite(o.value),'接应点每帧都必须有可比较的收益');
  if(n===38)row.at=+dist(c).toFixed(3);
  if(h.hasBall&&dist(h)<3.8&&dist(c)<4.5&&P.slice(3).filter(p=>Math.min(Math.hypot(p.x-h.x,p.y-h.y),Math.hypot(p.x-c.x,p.y-c.y))<=2.25).length===1)row.two=(row.two||0)+1;
  if(h.hasBall) row.min=Math.min(row.min,+dist(c).toFixed(3));
  if(T.pass&&!row.kind)Object.assign(row,{n,kind:T.pass.kind,to:T.pass.to.id});
  if(c.hasBall && row.caught==null)Object.assign(row,{caught:n});
  if(G.lastShot){Object.assign(row,{shot:G.lastShot.name,made:G.lastShot.made,who:G.lastShot.who});break}
 }
 return row;
}

for(const side of [1,-1]){
 const inside=play('luka',.2,10.85,'gobert','free',side);
 const shot=play('luka',.2,10.85,'curry','free',side);
 const wall=play('luka',.2,10.85,'gobert','wall',side);
 const busy=play('luka',.2,10.85,'gobert','busy',side);
 const finish=play('giannis',.3,10.12,'gobert','free',side);
 const report=JSON.stringify({inside,shot,wall,busy,finish});
 assert(inside.route==='low' && inside.at<4.5,'弱侧终结人应提前进入接应区域 '+report);
 assert(shot.route==='corner' && shot.at>6.6,'同一站位的空位射手应保留底角接投距离 '+report);
 assert(wall.at>inside.at+.55,'接球点被封时不可沿原路强切 '+report);
 assert(busy.route!=='low' && busy.to===1,'篮下已有队友时不安排第二个人抢同一接应点 '+report);
 assert(finish.to===2 && finish.caught>finish.n,'追防落后时低位接应者应真实接到球 '+report);
 if(process.argv.includes('--profile'))
   assert(finish.who===2 && finish.shot==='空接','切入到位后保留真实空接终结 '+report);
 console.log(report);
}
