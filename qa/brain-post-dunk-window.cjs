// node qa/brain-post-dunk-window.cjs [--profile C1.json]
// 经理人候选 E 自然局 #77 第 4227 帧的六人位置，原局第 4250 帧背身强起，下一帧撞人。
// 重开体力、随机序列和持球历史。收脚后仅一次重摆防守，比较胸前占位、退让与真实站扣。
'use strict';
const assert=require('node:assert/strict');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const pos=[
  [2.46566,12.00207,-.39424,.06762,3.73448],
  [2.36545,5.35851,-.54844,-.18085,.53495],
  [-6.93105,11.77268,.15308,-.41681,.81603],
  [1.38259,12.1231,0,0,-.11164],
  [2.04829,6.09295,1.24704,.45443,-.95551],
  [-5.74498,10.65143,.4735,2.94327,1.32259]
];
function run(side,drop){
  begin(['gafford','curry','markkanen','peterson','harden','jjj'],9632,'auto');
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:16,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  const P=G.players,h=P[0],d=P[3],marks=new Map();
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
  // C1 的站扣半径更短。两种配置下按各自实测的收脚时机还原防守。
  const at=process.argv.includes('--profile')?20:19;
  for(let f=0;f<at;f++)T3.tick(1/60,{});
  assert(h.hasBall && h.post && !h.action,'收脚时仍须在背身控球');
  Object.assign(d,{x:h.x-.81*side,y:h.y+.065,vx:.13596*side,vy:.42047,speed:Math.hypot(.13596,.42047),face:side<0?Math.PI+.08531:-.08531});
  if(drop) Object.assign(d,{x:.75*side,y:12.2,vx:0,vy:0,speed:0});
  const window=A.postDunkWindow(h,A.finPlan(h));
  T3.tick(1/60,{});
  const a=h.action;
  assert(a,'收脚后应立刻兑现动作');
  const result={side,drop,window,frame:at,type:a.type,variant:a.v,hook:!!a.V?.hook,stand:!!a.stand};
  T3.tick(1/60,{});
  assert(!G.foulStop?.charge,'终结第一步不应撞人');
  return result;
}
for(const side of [-1,1]){
  const set=run(side,false), space=run(side,true);
  console.table([set,space]);
  if(process.argv.includes('--profile')){
    assert.equal(set.window,'');
    assert(set.type==='shot' && set.hook,'强起距离不足且正面被堵，须实际勾手');
    assert(space.type==='dunk' && !space.stand,'守将真正退开，允许沿底线迈步扣篮');
  }else for(const x of [set,space]){
    assert(x.window==='stand' && x.type==='dunk' && x.stand,'真实站扣不能被勾手覆盖');
  }
}
