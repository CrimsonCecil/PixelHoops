// node qa/brain-rim-first-step.cjs [--profile C1.json]
// 经理人自然局 D、H 两处收球前站位。用同一位置、速度、朝向重开并镜像。
// 体力、时钟、动作历史与随机序列重置。此处只看进入的真实动作和碰撞，不复写原局判罚。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const spots=[
  // D #76 第 6786 帧
  {seed:9585,keys:['ejiofor', 'mccollum', 'daniels', 'porzingis', 'ajay', 'kuminga'],pos:[
    [2.595472, 12.07079, -4.755608, -4.065062, 16.207143],
    [-3.698945, 6.464779, 3.580302, -3.307827, 5.537265],
    [1.16627, 10.043365, 6.189052, -3.327859, 12.060374],
    [1.653832, 12.46712, -1.140467, 1.796947, -6.594567],
    [-4.454603, 8.645479, 2.961665, -3.995355, -0.932901],
    [0.340327, 11.1673, 4.083668, -2.891836, 11.950198]
  ]},
  // H #9 第 12205 帧
  {seed:6436,keys:['robwilliams', 'holiday', 'strus', 'jokic', 'lebron', 'curry'],pos:[
    [-1.923161, 11.598269, 1.571854, 0.675711, -1.912757],
    [1.118663, 8.409321, 4.566939, -5.055451, -7.134956],
    [6.811408, 11.562844, -0.968978, -2.787333, 5.249081],
    [-1.12299, 11.891116, -0.918315, 0.958539, -2.790752],
    [5.842938, 11.909484, 0.811995, 0.358217, -11.952498],
    [0.509284, 10.272735, -0.632887, -2.709237, -1.800284]
  ]}
];
function run(site,side,mode='',actor=site.keys[0]){
 const keys=[actor,...site.keys.slice(1)];
 begin(keys,site.seed,'auto');A.checkStep(2);
 Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:16,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
 const P=G.players,h=P[0],d=P[3],marks=new Map();
 P.forEach((p,i)=>{
   const [x,y,vx,vy,face]=site.pos[i],opp=P[(i+3)%6];
   Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side<0?Math.PI-face:face,opp,stam:85,speed:Math.hypot(vx,vy),stun:0,z:0,vz:0,cd:0,action:null,
      post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,hasBall:false});
   if(i>=3)marks.set(p,opp);
 });
 if(mode==='drop')Object.assign(d,{x:(site.pos[0][0]<0?3.8:-3.8)*side,y:10.55,vx:0,vy:0,speed:0});
 Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
 A.pickup(h);G.needClear=false;
 Object.assign(T,{marks,acquired:29,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
 Object.assign(h,{gotT:29,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,cd:0});

 let first,action,at,step,advance;
 for(let f=0;f<42 && G.phase==='live' && h.hasBall;f++){
   T3.tick(1/60,{});
   const c=T.brain.last?.[0];
   if(f===0){
     first=c?.route || c?.kind;
     advance=Math.hypot(h.x-site.pos[0][0]*side,h.y-site.pos[0][1]);
   }
   if(!action && (h.action || T.pass?.from===h)){
     action=h.action?.type || 'pass';step=h.action?.v;at=f;
   }
 }
 return {actor,side,mode,first,action,at,step,advance,charge:!!G.foulStop?.charge};
}


for(const side of [1,-1]){
 for(const mode of ['','drop']){
  const low=run(spots[0],side,mode),close=run(spots[1],side,mode,'giannis'),alt=run(spots[1],side,mode,'kuminga');
  console.table([low,close,alt]);
  assert([low,close,alt].every(a=>!a.charge),'前一步不能撞人');
  if(mode==='drop'){
   assert([low,close,alt].every(a=>a.at===0 && a.action==='dunk' && a.step==='reverse'),'让开后保留立即反扣');
   continue;
  }
  assert([low,close,alt].every(a=>a.first==='angle' && a.advance>.02),'守将第一步已到位，保留运球向侧面错开');
  assert(low.action==='layup' && low.step==='reverse' && low.at===2,'起步绕开后及时完成反篮');
  assert(close.action==='pass' && close.at<16,'被卡住时保留传球');
  assert(alt.action==='dunk' && alt.step==='reverse' && alt.at<22,'同站位换持球人，仍可错肩后反扣');
 }
}
