// node qa/show-assist.cjs --profile C1.json
// 经理人 3V3，使用录像第 74 场 F9180 的六人位置、速度和对位重启。
// 朝向由速度或球向初始化，体力、持球记忆、比分与时钟另置，不能当作原局的命中记录。
'use strict';
const assert=require('node:assert/strict');
assert(process.argv.includes('--profile'),'使用经理人 C1 参数');
const {begin}=require('./brain-handles.cjs');
const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
const initial=[
 [4.30533,8.35982,-1.18881,4.05317,1.856099,4],
 [-3.60629,7.46044,-4.27561,5.02013,2.276272,3],
 [5.34345,10.7166,-4.69608,1.20001,2.891412,5],
 [-5.11379,7.47109,-3.20305,2.56189,2.466956,1],
 [3.86525,9.31882,-5.82365,4.69876,2.462694,0],
 [6.90135,11.8029,.03899,.21233,-2.455864,2]
];
function trial(side,actor='curry',guard='shaq',receiver='jokic'){
  begin(['iverson','klay',guard,'lebron',actor,receiver],9491,'auto');
  A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:1,score:[2,2],shotClock:16,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  const P=G.players,h=P[4],q=P[5],marks=new Map();
  P.forEach((p,i)=>{
    const [x,y,vx,vy,face,k]=initial[i],opp=P[k];
    Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side<0?Math.PI-face:face,opp,stam:85,
      speed:Math.hypot(vx,vy),stun:0,z:0,vz:0,cd:0,action:null,post:false,prev:A.zeroInp(),
      dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,hasBall:false});
    if(!p.tm)marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);G.needClear=false;
  Object.assign(T,{marks,acquired:29,defTeam:0,nextPass:29.7,nextPick:29.5,cover:null,swap:null,
    lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:29,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,cd:0});
  const s={side,actor,guard,receiver,above:0,present:0,high:0,heldHigh:0,lowest:null,gap:0};
  let prev;
  for(let f=0;f<190 && G.off===1 && G.phase==='live';f++){
    T3.tick(1/60,{});
    const a=h.action,b=G.ball;
    const options=T.brain.last?.[4]?.options?.filter(o=>o.route==='dish')||[];
    assert.equal(new Set(options.map(o=>o.to)).size,options.length,'同一队友只能有一个改传候选');
    assert(new Set(options.map(o=>o.roll)).size<=1,'同一帧不能为不同接应人重抽意愿');
    const showing=f<42 && f%2===0 && h.hasBall && h.pose.showBall?.w>=.5;
    if(showing){
      s.present++;
      if(h.pose.showBall.high)s.high++;
    }
    if(a?.type==='layup' && h.hasBall){
      s.start??=f;
      const rig=PH.dishRig(h),above=b.z>=(rig.shL[2]+rig.shR[2])*.5;
      const gap=Math.min(...[rig.handL,rig.handR].map(([x,y,z])=>Math.hypot(b.x-x,b.y-y,b.z-z)));
      if(showing && a.highCarry){
        const height=b.z-(rig.shL[2]+rig.shR[2])*.5;
        if(above && gap<=.2)s.heldHigh++;
        s.lowest=Math.min(s.lowest??Infinity,height);
        s.gap=Math.max(s.gap,gap);
      }
      if(f%2===0 && above && gap<=.2 && s.dish==null)s.above++;
    }
    if(a?.type==='airPass' && prev==='layup' && h.hasBall)s.dish??=f;
    if(b.state==='pass' && T.pass?.from===h && T.pass.to===q)s.sent??=f;
    if(s.sent!=null && q.hasBall)s.got??=f;
    if(s.got!=null && q.action?.type==='shot' && q.hasBall)s.catchShot??=f;
    if(b.state==='shot' && s.shot==null){s.shot=f;s.by=b.shot?.shooter;s.shotType=P[s.by]?.action?.type;}
    if(G.stats[4].ast===1)s.assist??=f;
    prev=a?.type;
    if(s.assist!=null || s.shot!=null && b.state!=='shot')break;
  }
  s.points=G.stats[5].pts||0;
  return s;
}
for(const side of [1,-1]){
  const primary=trial(side),other=trial(side,'kgeorge'),tall=trial(side,'curry','wemby'),
        inside=trial(side,'curry','shaq','gobert');
  const low=trial(side,'giannis');
  console.table([primary,other,tall,inside,low]);
  for(const s of [primary,other,tall])
    assert(s.present>=3 && s.heldHigh===s.present && s.lowest>0 && s.gap<=.2,
      '已选高举护球，朝外侧送球时仍应高于肩线且贴手');
  assert(low.present>=2 && !low.high && !low.heldHigh,'常规试探保留低位手势');
  for(const r of [primary,tall]){
    assert(r.above>=2 && r.start<r.dish && r.dish<r.sent && r.sent<r.got,'到肩、贴掌的上篮举球必须真实转传并接稳');
    assert(r.got<r.catchShot && r.catchShot-r.got<=6 && r.catchShot<r.shot &&
      r.by===5 && r.shotType==='shot','接应人直接接投，追到真实离手');
  }
  assert(primary.assist>primary.shot && primary.points===2,'固定种子下应由约基奇命中并记库里助攻');
  assert(tall.dish<primary.dish,'换成更早形成威胁的护筐人，保留更早出球的分支');
  assert(other.by===4 && other.shotType==='layup' && other.dish==null && other.assist==null,
    '更换持球人保留直接上篮分支，不把个人终结改为机械传球');
  assert(inside.got>inside.sent && inside.catchShot==null && inside.assist==null,
    '非接投型球员接稳仍能另作处理，不强制跳投与记助攻');
}
