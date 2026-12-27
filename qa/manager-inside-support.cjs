// node qa/manager-inside-support.cjs [--profile file]
// 弧顶交换后直接下切，镜像只换低侧防守人的起点或右翼球员。看实跑到的位置及真实接球。
'use strict';
const assert=require('node:assert/strict');
require('./brain-teamwork.cjs');
const {game,manager:m,T3}=PH,{G,t5:A}=game,{T}=T3;
function phase(brain,side,seed,big,inside,screen=false,lowSide) {
  const keys=['haliburton','jalenslawson',big,'hart','kuminga','porzingis'];
  T3.stop();m.cancel();game.seed(seed);
  assert(m.plan({attack:screen?'auto':'cut',core:0,defense:'auto'}));
  const {config,bench}=m.begin();
  T3.start({...config,clock:24,replay:false,target:21,brain,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  bench.foe.plan={...bench.foe.plan,attack:'auto',defense:'auto',core:-1};
  assert.equal(!!T.brain,brain);
  const p=G.players,s=p[2],marks=new Map();
  A.checkStep(2);
  assert(p[0].hasBall);
  Object.assign(G,{phase:'live',time:G.time+.9,intro:null,banner:null,tape:null,chk:null});
  const at=[[0,4.7],[-6.8,9],[6.8,9],[0,7],[-6.12,10.95],lowSide || (screen?[4.3,9.85]:inside?[3,10.9]:[6.12,10.95])];
  p.forEach((q,i)=>{
    q.x=side*at[i][0];q.y=at[i][1];q.opp=p[(i+3)%6];
    if(i>=3)marks.set(q,q.opp);
  });
  T.marks=marks;
  const start=game.distHoop(s);
  let turn, closest=start, pull=0;
  let contact=false,short=false,arc=false,depth,x,first;
  let hit,rollDepth,attackAt,attackAction,interrupted=false;
  for(let f=0;f<(screen?220:140);f++){
    const pass=T.pass;
    T3.tick(1/60,{});
    contact ||= !!T.pick?.contact;
    if(screen){
      if(attackAt==null && s.action && ['dunk','layup','shot'].includes(s.action.type)) {
        attackAt=f;
        attackAction=s.action;
      }
      const P=T.pick;
      if(!hit && P?.contact?.target===p[0] && P.s===s && !P.offball && !P.handoff && P.contact.d.scrHit?.from===s.id)
        hit={f,depth:game.distHoop(s)};
      if(hit && !first && game.distHoop(s)<hit.depth-1.5 && T.brain.last?.[2]?.route==='short')interrupted=true;
      if(hit && pass && pass!==T.pass && s.hasBall && pass.to===s)rollDepth=game.distHoop(s);
    }
    if(!first && T.pass)first={f,to:T.pass.to.id,kind:T.pass.kind};
    if(first && pass && pass!==T.pass && s.hasBall && pass.to===s && first.to===2)first.catch??=f;
    // 跑动中先向翼侧让开再回到短接应点，观察到出球为止。用一秒时的实际位置独立比较距离。
    if(!first)short ||= brain ? T.brain.last?.[2]?.route==='short' : s.m3?.short?.until>G.time;
    if(!first && f<126){
      const range=game.distHoop(s);
      closest=Math.min(closest,range);
      if(short && !turn)turn={frame:f,range,inside:game.distHoop(p[5])};
      if(turn)pull=Math.max(pull,range-closest);
    }
    if(f<=62){
      x=Math.abs(s.x);
      depth=game.distHoop(s);
      arc=game.isThree(s.x,s.y);
    }
    if(G.phase!=='live'||G.off!==0||G.stats.some(a=>a.fga||a.tov))break;
  }
  // 高位实挡增加顺下路程。仍须在原来的 220 帧内接球并起跳，只跟完正在进行的同一次终结。
  if (screen && first?.catch!=null && !G.stats[2].fga) {
    const finish=s.action;
    assert(attackAt>=first.catch && attackAt-first.catch<=12 && finish && finish===attackAction,
      '顺下人接球后应立即终结，不能用延长等待换一次新进攻');
    for (let i=0;i<30 && s.action===finish && G.phase==='live' && !G.stats[2].fga;i++) T3.tick(1/60,{});
  }
  return {seed,side,start,turn,closest,pull,contact,hit,rollDepth,interrupted,short,x,depth,arc,first,fga:G.stats[2].fga,tpa:G.stats[2].tpa};
}
const report=[];
for(const brain of [false,true])for(const side of [-1,1]) {
  const old=phase(brain,side,11,'zubac',false);
  const early=phase(brain,side,11,'zubac',true);
  const shot=phase(brain,side,11,'markkanen',true);
  report.push({brain,side,old,early,shot});
}
console.log(JSON.stringify(report,null,2));
for(const {brain,old,early,shot} of report){
  assert(!old.contact&&!early.contact&&!shot.contact,'普通下切与真撞掩护要分开');
  assert(old.depth<4&&early.short&&early.depth>old.depth+1&&early.depth<6.3&&early.x>3.4&&early.x<5.6,
    '提前护住篮下，内线应实际跑到侧面的短接应区，不能硬挤到篮下或退到弧外');
  assert(!shot.short&&shot.arc&&shot.depth>early.depth+1,'换成射手保留三分接球空间');
  if(brain)assert(shot.first?.to===2&&shot.first.catch>shot.first.f&&shot.tpa===1,'射手被放空，应接稳并记入三分出手');
}

// 提前占位可以让掩护人一开始选择短顺，但真正顺下跑出身位后不能横向折返。
for(const side of [-1,1]){
  const r=phase(true,side,6011,'zubac',false,true);
  assert(r.hit && !r.interrupted && r.first?.to===2 && r.first.f>r.hit.f && r.first.catch>r.first.f &&
    r.hit.depth-r.rollDepth>2 && r.fga===1,'实撞后保持已经打开的顺下路线，接稳并真实出手');
}

// 防守最初在翼侧，双方都真实移动。比较接球前最近一次靠筐和随后的外拉，单有跑位指令不算成功。
for(const brain of [false,true])for(const side of [-1,1]){
  const reads=[4.4,4.7].map(x=>phase(brain,side,11,'zubac',false,false,[x,10.05]));
  const counter=reads.find(r=>!r.contact && r.turn?.frame>8 && r.turn.inside<r.turn.range-.8 &&
    r.start-r.closest>1.4 && r.pull>.55);
  assert(counter,'防守先退到筐侧，无球内线应能在传球前中止下切，重新拉开接球角度');
  console.log({brain,side,turn:counter.turn,start:counter.start,closest:counter.closest,pull:counter.pull});
}
