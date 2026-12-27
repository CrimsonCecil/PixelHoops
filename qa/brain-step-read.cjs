// node qa/brain-step-read.cjs [--profile file]
// 20:08 太阳录像 f497 / f910。重建横跨收脚的站位、速度、体力，以真实比赛执行投传。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3,H=A.HOOP;
const marks=[
  [[4.022,10.407,.105,1.293,.549,80.373],[-4.282,8.353,-2.835,2.346,8.733,98.663],
    [1.139,9.884,3.783,-5.587,11.591,96.069],[6.086,11.79,0,0,9.131,89.693],
    [-5.371,7.68,0,0,-3.964,98.453],[3.145,6.504,4.314,-.122,-.301,86.772]],
  [[-4.269,6.957,-1.736,4.888,1.912,97.544],[.978,7.854,4.207,.315,-.521,96.658],
    [4.723,9.355,.605,3.656,-3.896,97.555],[-5.327,7.537,-2.436,6.637,1.923,91.504],
    [2.39,7.045,0,0,1.747,94.053],[6.2,9.853,2.331,6.561,1.234,94.628]]
];
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function read(site,side,defense,arch,hold){
  const keys=['hwilkele01','kuminga','duren','y2005PHO_nash','y2005PHO_hmariosh01','y2005PHO_hstoudam01'],id=site+3;
  if(arch) keys[id]=arch;
  begin(keys,908177,'auto');
  T.manager.foe.plan={...T.manager.foe.plan,core:-1,attack:'auto'};
  A.checkStep(2);
  const got=site?32.283:20.717,time=site?35.783:22.017;
  Object.assign(G,{time,phase:'live',off:1,score:site?[4,0]:[2,0],shotClock:defense==='urgent'?.93:site?20.5:13.2,
    chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const P=G.players,h=P[id],d=P[site],map=new Map();
  P.forEach((p,i)=>{
    const [x,y,vx,vy,face,stam]=marks[site][i],opp=P[(i+3)%6];
    Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side>0?face:Math.PI-face,speed:Math.hypot(vx,vy),opp,stam,
      z:0,vz:0,stun:0,cd:0,action:null,hasBall:false,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
    if(i<3)map.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h); G.needClear=false;
  Object.assign(T,{marks:map,acquired:got,defTeam:0,nextPass:got,nextPick:got,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
  // 两侧接应暂时受阻。只在对照时限制无球四人的输入，松开后由各自的大脑选择路线。
  if(hold!=null){
    const at=[[-4.65,7.67],null,[5.18,8.1],[-5.6,7.7],null,[6,8.4]];
    for(const p of P)if(p!==h&&p!==d)
      Object.assign(p,{x:side*at[p.id][0],y:at[p.id][1],vx:0,vy:0,speed:0});
  }
  const trailing=defense==='behind' || defense==='chase';
  const air=trailing || ['jump','miss','front','help'].includes(defense);
  const aim={x:(H.x-h.x)/dist(H,h),y:(H.y-h.y)/dist(H,h)};
  const ahead=(p,r)=>Object.assign(p,{x:h.x+r*aim.x,y:h.y+r*aim.y,vx:0,vy:0,speed:0});
  if(defense==='recover')ahead(d,-1.45);
  if(!site&&defense==='tape')d.action={type:'steal',t:.24,T:.3066,done:true,swipe:false,sv:0};
  if(defense==='pause')Object.assign(d,{vx:0,vy:0,speed:0});
  if(defense==='rush'){
    const v=4.7/dist(d,h);Object.assign(d,{vx:v*(h.x-d.x),vy:v*(h.y-d.y),speed:4.7});
  }
  if(air){
    Object.assign(d,{vx:0,vy:0,speed:0,z:1.198,vz:1.05,action:{type:'block',t:.317,chase:false,rimB:false,reb:false,zmax:1.24,rel:1}});
    // 在假投原点附近跳偏、仍在正面，或有另一人补位。
    if(defense==='miss'||trailing)Object.assign(d,{x:(site?-.285:4.126)*side,y:site?7.497:9.846});
    if(trailing){
      const speed=defense==='chase'?4.7:0;
      ahead(P[2],-1.1);
      P[2].x+=aim.y*.65*side;
      P[2].y-=aim.x*.65*side;
      Object.assign(P[2],{vx:speed*aim.x,vy:speed*aim.y,speed});
    }
    if(defense==='front')ahead(d,.95);
    if(defense==='help')ahead(P[2],1.03);
  }
  for(const [p,q] of map)Object.assign(p.ai,{hx:q.x,hy:q.y});
  Object.assign(h,{gotT:got,catchDribbled:true,gaUsed:true,gather:true,dribDead:true,cd:.05,
    uuShot:{def:air?d.id:-1,bitUntil:air?time+game.K.uuRecover:-1,mv:side>0?'uuRight':'uuLeft',until:time+game.K.uuWin},
    lastMove:'uu',mvEndT:time,lastMoveT:time});
  game.seed(908177);
  const r={site,side,defense,arch:keys[id],hold},step=A.step;
  let f=0;
  if(hold!=null) A.step=function(inputs,...args){
    if(f<=hold)for(const p of P)if(p!==h&&p!==d)inputs[p.id]=A.zeroInp();
    return step.call(this,inputs,...args);
  };
  try {
    for(f=1;f<=185&&G.phase==='live'&&G.off===1;f++){
      T3.tick(1/60,{});
      if(h.action?.type==='shot')r.start??=f;
      if(T.pass?.from===h){r.pass??=f;r.to=T.pass.to.id;}
      if(r.pass&&!T.pass){r.caught=P[r.to].hasBall;break;}
      if(r.start&&!r.release&&G.ball.state==='shot'){
        r.release=f;r.gap=Math.min(...P.slice(0,3).map(p=>dist(h,p)));r.contest=G.lastShot?.contest;
      }
      if(r.release&&G.stats[id].fga)break;
    }
  } finally { A.step=step; }
  r.fga=G.stats[id].fga||0;
  return r;
}
const passes=[],shots=[],clock=[],caught=[],trapped=[],urgent=[];
for(const side of [1,-1]){
  for(const site of [0,1]){
    for(const defense of ['tape','pause','rush','front','help'])passes.push(read(site,side,defense));
    shots.push(read(site,side,'miss'),read(site,side,'miss','curry'));
  }
  shots.push(read(0,side,'jump'));
  passes.push(read(0,side,'recover'),read(1,side,'chase'));
  const behind=read(1,side,'behind');
  assert(behind.start<=3 && behind.release<=48 && behind.fga && !behind.pass && behind.contest<.5,
    '领防已跳偏，身后未追上来的补防不能掩盖机会 '+JSON.stringify(behind));
  passes.push(read(1,side,'jump'),read(0,side,'miss','robwilliams'));
  clock.push(read(1,side,'urgent'));
  for(const hold of [0,70,76])caught.push(read(1,side,'reset',null,hold));
  for(const arch of [null,'robwilliams','gobert','giannis'])trapped.push(read(1,side,'reset',arch,200));
  urgent.push(read(1,side,'urgent',null,200));
}
for(const p of passes)assert(!p.start&&p.pass<=65&&p.caught,'领防能回追、补位、弱中投时应及时传稳 '+JSON.stringify(p));
for(const p of shots)assert(p.start<=3&&!p.pass&&p.release<=48&&p.fga&&p.gap>1.6&&p.contest<.5,
  '横跨后确已甩开封盖，及时起投且离手时仍有空间 '+JSON.stringify(p));
for(const p of clock)assert(p.start<=3&&!p.pass&&p.release<55&&p.fga,'最后不足一秒应保留出手 '+JSON.stringify(p));
for(const p of caught) assert(!p.start&&p.pass>p.hold&&p.pass<=p.hold+42&&p.caught,
  '无球人已在摆脱，应等传线打开并传稳 '+JSON.stringify(p));
for(const p of trapped) assert(p.start>15&&p.start<=125&&!p.pass&&p.release<=180,
  '两路持续封死，先护球再有限时地结束停球 '+JSON.stringify(p));
for(const p of urgent) assert(p.start<=3&&!p.pass&&p.release<55,'抢钟不空等 '+JSON.stringify(p));
console.log('横跨后的追防、跳偏、接应与抢钟通过',
  {caught:passes.length+caught.length,clean:shots.length+2,urgent:clock.length+urgent.length,trapped:trapped.length});
