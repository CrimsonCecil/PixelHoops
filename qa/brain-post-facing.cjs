// node qa/brain-post-facing.cjs [--profile C1.json]
// C2 自然局 #3 F8996 六人站位。重开时钟、体力和随机序列，经理人自己打出背转面。
// 原局 F9037 决定直接强起，F9046 撞人。对照组只在转完身时让正面守将后撤。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const pos=[
  [-4.09296, 9.04384, 1.84646, -6.55783, -1.2968],
  [-6.55965, 10.17487, -0.30655, 1.16613, 4.05028],
  [2.28794, 12.24204, 0, 0, 3.424],
  [-5.77639, 10.33767, 0.18299, -1.00111, -1.48602],
  [-3.26672, 10.88326, -0.50703, -5.05457, 10.8956],
  [0.74578, 12.36583, 0.90582, -0.12899, -6.36328]
];
function run(side,drop,seed){
  begin(['holiday','strus','robwilliams','lebron','curry','jokic'],seed,'auto');
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:16,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  const P=G.players,h=P[2],d=P[5],marks=new Map();
  P.forEach((p,i)=>{
    const [x,y,vx,vy,face]=pos[i],opp=P[(i+3)%6];
    Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side<0?Math.PI-face:face,opp,stam:85,speed:Math.hypot(vx,vy),stun:0,z:0,vz:0,cd:0,action:null,
      post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,hasBall:false});
    if(i>=3)marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:29,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:29,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,cd:0});

  let turn,first,route,advance;
  for(let i=0;i<66 && h.hasBall && G.phase==='live';i++){
    if(i===40 && drop) Object.assign(d,{x:.52*side,y:12.34,vx:0,vy:0,speed:0});
    const x=h.x,y=h.y;
    T3.tick(1/60,{});
    const cmd=T.brain.last[2];
    if(h.action?.type==='move' && !turn)turn=i;
    if(i===40){
      route=cmd?.route || cmd?.kind;
      advance=Math.hypot(h.x-x,h.y-y);
    }
    if(i>=40 && h.action && !first)first={at:i,type:h.action.type,step:h.action.v};
  }
  assert.equal(turn,12,'应自行进入背打，转为面筐');
  assert(first && !G.foulStop?.charge,'转身后应继续攻筐且不撞人');
  return {side,drop,route,advance,...first};
}
for(const side of [1,-1]){
  const wall=run(side,false,6154), open=run(side,true,6154);
  console.table([wall,open]);
  const power=x=>x.at===40 && x.type==='layup' && x.step==='power';
  assert(power(open),'让出强起落点，转完身立即起步');
  if(process.argv.includes('--profile')){
    assert(wall.route==='angle' && wall.advance>.001,'守将正对落点，直接向侧面推进');
    assert(wall.type==='dunk' && wall.at<56,'保留移开角度后的扣篮起势');
  }else assert(power(wall),'默认步幅落点未被占据，保留立即强起');
}
