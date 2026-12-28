// node qa/t3-faceup.cjs [调参.json]
// 同站位换人和换防守。只布置回合初态和防守输入，动作、位移、出手和判罚全部走真实 3V3 循环。
'use strict';
function faceupTrial(PH, { player, seed, scene='catch', guard='rush', jump=true, fouls=true, late=false, help=false, recentStep=false,
  helpGap=0, helpJump=true }) {
  const {game, T3}=PH, {G,t5:A}=game, {T}=T3, dt=1/60;
  const slots=[player,'dosunmu','kessler','white',helpGap?'kyrie':'herb','bam'].map((arch,i)=>({arch,role:i===0?'cpu':'human'}));
  T3.stop(); game.seed(seed);
  T3.start({slots,clock:24,target:21,diff:1,replay:false,fouls,travel:true,local:1});
  A.checkStep(2);
  Object.assign(G,{phase:'live',time:30,off:0,needClear:false,clearOk:null,shotClock:late?1.25:14,intro:null,freeze:0,lastShot:null});
  if (recentStep) Object.assign(T.steps,{count:1,last:G.time-3});
  const [p,w,s,d,a,b]=G.players;
  const place=(q,x,y,vx=0,vy=0)=>Object.assign(q,{x,y,vx,vy,speed:Math.hypot(vx,vy),z:0,vz:0,stun:0,cd:0,action:null,hasBall:false,stam:92,face:q.tm?-Math.PI/2:Math.PI/2});
  const dribble=scene==='cross', wide=scene==='arc', pop=scene==='pop';
  const body=guard==='body';
  place(p,wide||body?0:2.49,wide?A.HOOP.y-7.03:body?A.HOOP.y-4.85:8.5,dribble?3.6:0,dribble ? .2 : 0);
  const r=game.distHoop(p), hx=(A.HOOP.x-p.x)/r, hy=(A.HOOP.y-p.y)/r;
  const at=(q,f,l,v=0,t=0)=>place(q,p.x+hx*f-hy*l,p.y+hy*f+hx*l,hx*v-hy*t,hy*v+hx*t);
  const lines={rush:[2.6,.92,-4.8,.48],deep:[3.18,0,-5.5,0],open:[4,.1],body:[1.52,.08],trail:[2.2,.95],drop:[2.42,.05,3]};
  place(w,-5.3,6.75); place(s,-5.8,11.25); place(a,-6.06,7.95); place(b,-5.7,12.65); at(d,...lines[guard]);
  if(helpGap) at(a,.8,helpGap);
  if(body) {
    place(w,-6.38,7.8); place(s,6.16,10.9); place(a,-5.81,7.98); place(b,5.66,11.3);
  }
  p.face=Math.atan2(hy,hx); p.hand=1;
  const marks=new Map([[d,p],[a,w],[b,s]]);
  for(const [q,m] of marks) {q.opp=m; m.opp=q; q.face=Math.atan2(p.y-q.y,p.x-q.x);}
  Object.assign(T,{defTeam:1,marks,acquired:G.time,nextPass:G.time+.34,nextPick:G.time+6,cover:null,show:null,
    pass:null,pick:null,switchAt:G.time+10,lastPass:null,request:null,manualRoll:null,shootCall:null});
  Object.assign(G.ball,{state:'loose',holder:-1,x:p.x,y:p.y,z:1.02,dead:false,wasShot:false,vx:0,vy:0,vz:0});
  if(!dribble) T.pass={from:w,to:p,kind:'chest',route:pop?{pop:true}:null};
  A.pickup(p);
  if(dribble) {
    Object.assign(p,{gotT:G.time-1.9,gaUsed:true,gather:false,dribDead:false,catchDribbled:true,
      lastMove:'cross',lastMoveT:G.time-.49,mvEndT:G.time-.12});
    T.acquired=p.gotT; T.nextPass=G.time-.2;
  } else {
    Object.assign(p,{passCatchT:G.time,catchT:G.time,passQuality:.88,catchHold:true,gaCatch:null});
    T.lastPass={from:w,to:p,at:G.time,pop,catchGap:Math.hypot(p.x-d.x,p.y-d.y),fromSpot:{x:w.x,y:w.y}};
  }
  G.shotClock=late?1.25:14; game.seed(seed);
  const v=d.speed||1, mx=d.vx/v, my=d.vy/v, result={fake:0,steps:0,planned:0,air:false,buffered:false};
  let last, fakeFrame, shot, jumped=false, switched=false, atFake;
  T.decisionTest=e=>{
    if(e.player!==p.id || e.choice!=='upstep') return;
    result.planned++;
    if(!p.gather || !A.canUpStep(p,G.time+dt)) throw Error('上下步已经过期');
  };
  try {
    for(let frame=0; frame<125; frame++) {
      const key=A.zeroInp();
      if(frame<29 && (guard==='rush' || guard==='deep' && !result.fake)) Object.assign(key,{mx,my,sprint:true});
      if(jump && result.fake && !jumped && (guard!=='deep'||frame-fakeFrame>=17)) key.a1=jumped=true;
      if(help && !switched && p.action?.kind==='uu' && p.action.t>=p.action.T*.75) {
        at(a,0,-.96); at(b,1.16,0); switched=true;
      }
      const inputs={[d.id]:key};
      if(helpGap && result.fake && frame-fakeFrame>=12) {
        // 协防者从弱侧正常跑来，假投后 32 帧按封盖。只给输入，不指定落点和接触。
        const x=p.x-a.x,y=p.y-a.y,dist=Math.hypot(x,y)||1;
        inputs[a.id]={...A.zeroInp(),mx:x/dist,my:y/dist,sprint:true,a1:helpJump&&frame-fakeFrame===32};
      }
      T3.tick(dt,inputs);
      const act=p.action;
      if(!Number.isFinite(p.x+p.y+G.ball.z)) throw Error('无效位置');
      if(d.action?.type==='block' && d.z>.08) result.air=true;
      if(a.action?.type==='block' && a.z>.08) result.helpAir=true;
      const side=p.ai.ballRead?.feint?.counter;
      if(atFake && side?.spot && G.time-side.at<.48)
        result.side=Math.max(result.side||0,Math.abs((p.y-atFake.y)*hx-(p.x-atFake.x)*hy));
      if(act?.kind==='uu') {
        if(p.buf?.a1) result.buffered=true;
        if(atFake) result.foot=Math.max(result.foot||0,Math.hypot(p.x-atFake.x,p.y-atFake.y));
      }
      if(act!==last) {
        if(act?.type==='fake') {result.fake++; fakeFrame=frame; shot=null; atFake={x:p.x,y:p.y};}
        if(act?.kind==='uu') { result.steps++; result.fakeFrames=frame-fakeFrame; }
        if(act?.type==='shot') shot={x:p.x,y:p.y,variant:act.v,dribble:p.gaUsed && !p.gather,
          shift:atFake?Math.hypot(p.x-atFake.x,p.y-atFake.y):0};
        last=act;
      }
      if(T.pass?.from===p) {result.pass=true; break;}
      if(G.lastShot?.who===p.id && shot && act?.released) {
        result.touch=act.shotTouches?.[d.id];
        result.helpTouch=act.shotTouches?.[a.id];
        result.foulDef=act.foulDef;
        result.shot={...shot,side:-(p.x-shot.x)*hy+(p.y-shot.y)*hx,back:-(p.x-shot.x)*hx-(p.y-shot.y)*hy,
          bonus:G.lastShot.uuBonus, foul:!!act.shootingFoul,blocked:!!G.lastShot.blocked,made:!!G.lastShot.made};
        break;
      }
      if(!p.hasBall || G.phase!=='live') break;
    }
    result.count=T.steps.count;
  } finally { T.decisionTest=null; T3.stop(); }
  return result;
}
if(typeof module==='object') module.exports=faceupTrial;

if(typeof require==='function' && require.main===module) {
  const assert=require('node:assert/strict'), fs=require('node:fs');
  const PH=require('./replay-record.cjs').load(null,()=>.42);
  if(process.argv[2]) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
  let count=0;
  function run(player,scene,guard,index,params={}) {
    const r=faceupTrial(PH,{player,scene,guard,seed:7918*index+117,...params});
    count++;
    assert.equal(r.steps,r.planned,'实际脚步必须与选择一致');
    assert(!r.buffered && r.fake<=1,'上下步期间不预按投篮，不重复假投');
    if(r.steps) assert(r.fake && r.foot>.55 && (r.air || guard==='trail'),'真做假投并完成位移，地面脚步只在有空侧的对照场景使用');
    assert.equal(r.count, r.steps+Number(!!params.recentStep),'只统计实际执行，每次上下步计一次');
    return r;
  }
  const step=run('derozan','catch','rush',18);
  assert(step.steps===1 && step.shot,'普通中距离接球接上下步后真正出手');
  assert(!run('derozan','catch','rush',18,{jump:false}).steps,'没起跳就不走上下步');
  assert(run('derozan','catch','rush',18,{help:true}).pass,'落脚点被协防堵住时仍可传球');
  assert(!run('derozan','catch','rush',1,{late:true}).fake,'读秒不虚晃');
  const side=run('curry','arc','rush',1);
  assert(side.fake && side.air && side.steps===1 && side.foot>.6 && !side.side,'三分接球骗跳后直接跨步');
  assert(!run('curry','arc','rush',1,{jump:false}).side,'防守站住时不强行横挪');
  // 同一弧顶接球，射手和擅长脚步的持球人都要优先跨出封盖路线。
  const arcStep=run('sga','arc','rush',1);
  assert(arcStep.steps===1 && arcStep.shot && !arcStep.shot.dribble && arcStep.shot.shift>.6,
    '弧外骗起防守后直接跨步出手，不偷走一次运球');
  assert(!run('sga','arc','rush',1,{jump:false}).steps,'弧外没骗到起跳不追加脚步');
  // 攻击路线会改变随机序列。用相同的连续样本比较球员，而非要求某一回合必走上下步。
  const series=player=>Array.from({length:24},(_,i)=>run(player,'catch','rush',i+1));
  const mid=series('derozan'), spot=series('klay');
  const used=rows=>rows.filter(r=>r.steps).length;
  assert(used(mid)>=12 && used(mid)>=used(spot)+5 && used(spot)>0,'同一扑防下中距离专长球员更常接上下步');
  assert(mid.filter(r=>r.steps && r.shot && !r.shot.dribble && r.shot.shift>.6).length>=12,
    '跨步从真实落脚点直接出手');
  // 防守卡住正面，另一侧能让出投篮点。没有真起跳就没有骗跳加成。
  const ground={jump:false};
  const pivot=run('sga','catch','trail',3,ground);
  assert(pivot.steps===1 && pivot.fakeFrames>=4 && !pivot.air && pivot.shot?.shift>.6 && pivot.shot.bonus===0,'假投跨向空侧后正常投篮');
  assert(!run('curry','catch','trail',3,ground).steps,'相同站位下射手保留其他打法');
  assert(!run('sga','catch','open',3,ground).fake,'空位不强做脚步');
  assert(!run('sga','catch','drop',3,ground).steps,'对手主动退守时不强做脚步');
  assert(!run('sga','catch','trail',3,{...ground,recentStep:true}).steps,'避免连续主动发起');
  assert(run('sga','arc','rush',1,{recentStep:true}).steps,'实战骗跳仍能立刻跨步');
  assert(run('sga','catch','trail',3,{...ground,help:true}).pass,'跨步后遇到协防还能分球');
  const required=PH.game.K.uuReq;
  try {
    PH.game.K.uuReq=1;
    assert(!run('sga','catch','trail',3,ground).fake,'动作能力不足时不主动假投找脚步');
  } finally { PH.game.K.uuReq=required; }
  const usage=PH.game.K.uuCpu;
  try {
    PH.game.K.uuCpu=0;
    assert(!run('sga','catch','trail',3,ground).fake,'关闭上下步时也不为主动跨步做假投');
    assert(!run('sga','arc','rush',1).steps && !run('derozan','catch','rush',15).steps && !run('derozan','catch','rush',18).steps,'关闭电脑上下步仍然生效');
  } finally { PH.game.K.uuCpu=usage; }
  const drift=run('kyrie','cross','trail',1).shot;
  const pull=run('kyrie','cross','open',1).shot;
  const fade=run('kobe','cross','body',1).shot;
  assert(drift?.variant==='drift' && Math.abs(drift.side)>.45,'顺横向速度漂移');
  assert(pull?.variant==='pullup' && Math.abs(pull.side)<.2,'大空位急停，不额外漂移');
  assert(fade?.variant==='fade' && fade.back>.4,'正面贴防时真实后移');
  const attack=run('harden','pop','deep',9);
  assert(attack.air && attack.steps===1,'有空间跨步时不优先迎着封盖造犯规');
  try {
    PH.game.K.uuCpu=0; // 无法跨步时依然允许迎扑出手和转移
    // 怀特吃晃先起跳，哈登再拔起时两臂已经错开。保留这一回合，不能靠干扰值凭空吹罚。
    const clear=run('harden','pop','deep',1);
    assert(clear.fake && clear.air && !clear.steps && !clear.touch && clear.shot?.foul===false,'扑空不应送罚球');
    // 同一补防者、相同冲刺和起跳帧。横距 2.30 米先碰左臂，2.55 米先碰球，2.80 米两者都够不到。
    const help=(gap,params={})=>run('harden','pop','deep',7,{helpGap:gap,...params});
    const contact=help(2.3);
    assert(contact.fake && contact.air && !contact.steps && contact.shot?.foul,'真实前扑封盖可自然造成投篮犯规');
    assert(!contact.touch && contact.helpAir && contact.helpTouch?.side==='L' && contact.foulDef===4,
      '补防者先碰左臂，犯规应记到补防者');
    const clean=help(2.55);
    assert(clean.helpAir && clean.helpTouch?.ball && clean.shot?.foul===false,'先触球不能倒记打手');
    const short=help(2.8);
    assert(short.helpAir && !short.helpTouch && short.shot?.foul===false,'同样起跳，差半步没够到手就不吹');
    const grounded=help(2.3,{helpJump:false});
    assert(!grounded.helpAir && !grounded.helpTouch && grounded.shot?.foul===false,'协防到位但没跳不能制造打手');
    const disabled=help(2.3,{fouls:false});
    // 关闭哨声也会关闭 CPU 迎扑搏罚球的选择，这个回合实际转移给队友。
    assert(disabled.fake && disabled.air && disabled.helpAir && disabled.pass && !disabled.shot && disabled.foulDef==null,
      '关闭犯规时改为传球，不能把没有执行的投篮当作无哨出手');
    const noCall=run('harden','pop','deep',1,{helpGap:2.3});
    assert(noCall.helpTouch?.side==='L' && noCall.shot?.foul===false,'相同接触仍由比赛判罚，并非每次必吹');
    assert(!run('harden','pop','deep',1,{fouls:false}).shot?.foul,'关闭犯规仍生效');
    assert(!run('harden','pop','deep',1,{jump:false}).shot?.foul,'不跳不制造投篮犯规');
    assert(run('klay','pop','deep',1).pass,'同一防守下换接应投手，保留转移');
    assert(run('harden','pop','deep',9).shot?.foul===false,'迎扑出手也能正常无哨');
  } finally { PH.game.K.uuCpu=usage; }
  console.log('三对三面框动作、落点和结果通过',count);
}
