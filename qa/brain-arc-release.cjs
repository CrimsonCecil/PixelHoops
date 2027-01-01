// node qa/brain-arc-release.cjs [--profile C1.json] [--form form.json]
// 同一三分落点。只在抽松手误差之前固定随机序列，按键、起跳、时钟及离手沿用正式流程。
'use strict';
const assert=require('node:assert/strict');
const {stage}=require('./brain-teamwork.cjs'),{game,T3}=PH,{G,t5:A}=game,{T}=T3;
const form=process.argv.indexOf('--form');
if(form>=0)require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));
const dt=1/60, records=[];
function trial(key,{seed=21,gap=4.15,side=1,speed=0,age=0,manual=0,legacy=false,dribble=false,moveAge=null}={}){
  const u=.67,v=Math.sqrt(1-u*u),spot=d=>[u*d,A.HOOP.y-v*d];
  const at=[[...spot(7.12),v*speed,u*speed],[-6.36,8.75],[-.8,10.8],spot(7.12-gap),[-5.55,9.48],[-.6,11.8]];
  return stage({keys:[key,'lavine','duren','jmurray','booker','jokic'],at,side,seed0:1091,run(){
    const [h,,from]=G.players;
    Object.assign(G,{shotClock:18,lastShot:null});
    for(const p of G.players)Object.assign(p.ai,{hx:p.opp.x,hy:p.opp.y,rx:null,stealPlan:null});
    Object.assign(T,{nextPick:G.time+.75,lastPass:{from,to:h,at:G.time-age,kind:'chest',fromSpot:{x:from.x,y:from.y}}});
    Object.assign(h,{passCatchT:G.time-age,catchT:G.time-age,catchHold:!dribble,passQuality:.74,catchDribbled:dribble,gaUsed:dribble,gather:!dribble});
    if(moveAge!=null)Object.assign(h,{gotT:G.time-age,lastMove:'cross',mvEndT:G.time-moveAge,lastMoveT:G.time-moveAge});
    if(manual)h.ctrl='p1';
    T.brain.reset();
    if(legacy)T.brain=null;
    const r={key,seed,gap,side,speed,age,manual,legacy,dribble,moveAge,calls:0};
    const release=A.cpuRelease;
    A.cpuRelease=function(p,a){
      if(p!==h)return release.apply(this,arguments);
      game.seed(seed);
      r.calls++;
      r.pace=Math.hypot(p.vx,p.vy);
      r.braking=!!a.stopFeet && Math.hypot(a.inVX,a.inVY)>r.pace;
      r.plan=release.apply(this,arguments);
      return r.plan;
    };
    try{
      r.lead=A.jumpLead3(h,dt,true,0);
      r.afterDelay=A.jumpLead3(h,dt,true,2*dt)-2*dt;
      for(let f=0;f<60 && !G.lastShot;f++){
        const input=manual?{0:{...A.zeroInp(),a1:f<manual}}:{};
        const a=h.action;
        T3.tick(dt,input);
        if(!f){
          r.first=T.brain?.last?.[0]?.route||T.brain?.last?.[0]?.kind;
          r.ideal=h.action?.ideal;
          r.prep=h.action?.t;
          r.motion=h.action?.v;
          r.catch=h.action?.catchShot;
        }
        if(G.lastShot) {
          r.frame=f;
          r.released=a?.t;
        }
      }
    }finally{A.cpuRelease=release}
    const s=G.lastShot;
    if(s)Object.assign(r,{id:s.who,three:G.stats[0].tpa,green:s.green,made:s.made,e:s.e*.2,contest:s.effectiveContest});
    records.push(r);
    assert(r.catch===(!dribble && age+dt<=.6) && r.id===0 && r.three===1 && Number.isFinite(r.e),JSON.stringify(r));
    assert.equal(r.calls,manual?0:1,'真人按键不得被替换，电脑每球只计划一次');
    assert(Math.abs(r.e-(r.released-r.ideal))<1e-8,'用实际离手钟结算，不替电脑回写计划值');
    assert(Math.abs(r.released-(r.prep+r.frame*dt))<1e-8,'接投提前量仅加一次');
    if(!manual)assert(Math.abs(r.released-r.plan)<=dt/2+1e-8,JSON.stringify(r));
    return r;
  }});
}

const miss=r=>Math.abs(r.plan-r.ideal);
const set=trial('curry'), slowing=trial('curry',{speed:3.1}), running=trial('curry',{speed:5.3});
assert(set.motion==='set' && running.motion==='pullup' && set.pace<slowing.pace && slowing.pace<running.pace);
assert(miss(set)<miss(slowing) && miss(slowing)<miss(running),'相同随机误差，接稳程度应影响按键计划');
assert(set.green && !running.green && Math.abs(set.e)<Math.abs(running.e),'差别须传到真实离手帧和完美判定');
const pressure=trial('curry',{gap:2.22}), late=trial('curry',{age:.53});
assert(pressure.contest>set.contest && miss(pressure)>miss(set),'扑防在场时不能按无人看守处理');
assert(late.prep<set.prep && miss(late)>miss(set),'准备期过后不能继续享受快接加成');
assert(Math.abs((late.lead-set.lead)-(set.prep-late.prep))<1e-8,'预估与执行的接投准备时间应一致');
// 读输入时还在准备期或接球期内，动作开始时可能已经跨过截止点。
const before=trial('curry',{age:.47}), boundary=trial('curry',{age:.50});
const last=trial('curry',{age:.58}), expired=trial('curry',{age:.60});
assert(before.prep>boundary.prep && boundary.prep===last.prep && last.prep>expired.prep);
for(const r of [before,boundary,last,expired])
  assert(Math.abs((r.lead-set.lead)-(set.prep-r.prep))<1e-8,JSON.stringify(r));
assert(Math.abs(before.afterDelay-boundary.lead)<1e-8 && Math.abs(last.afterDelay-expired.lead)<1e-8);
// 相同站位过了接投期限，没下球不能自动获得运球收稳收益。只比较按键计划，避开徽章改变取整帧。
const settled=trial('curry',{age:.60,dribble:true}), moving=trial('curry',{age:.60,dribble:true,speed:5.3});
assert(Math.abs(miss(expired)-miss(last))<1e-8,'接投到期不等于已经运过球');
assert(miss(set)<miss(settled) && miss(settled)<miss(expired) && miss(settled)<miss(moving),
  '同样空位的定点接稳、运球收稳、跑动出手须区分');
assert(Math.abs(settled.e)<Math.abs(moving.e),'控球收稳应体现在真实离手时机');
// 收球首帧还能看见减速的急停，不应和没有下球、没有任何准备的裸投同一档。
assert(moving.braking && moving.motion==='pullup' && miss(moving)<miss(expired),
  '三分运后急停须真的收脚，计划误差仍大于站稳投篮');
const inRhythm=trial('curry',{age:.60,dribble:true,speed:5.3,moveAge:.08});
const prior=trial('curry',{age:.60,dribble:true,speed:5.3,moveAge:.68});
assert(inRhythm.braking && Math.abs(inRhythm.pace-moving.pace)<1e-9 &&
  miss(settled)<miss(inRhythm) && miss(inRhythm)<miss(moving) && Math.abs(miss(prior)-miss(moving))<1e-8,
  '同速时衔接变向能部分吸收惯性，上一次球权的动作不能沿用');
const quick=trial('curry',{seed:29,side:-1}), other=trial('lillard',{seed:29,side:-1});
assert(set.e<0 && quick.e>0 && other.e>0,'至少覆盖提前和稍后两个方向');
assert(quick.ideal<other.ideal && quick.frame<other.frame,'同位换射手须保留个人节奏');
for(const manual of [14,20]){
  const plain=trial('curry',{manual,legacy:true}), brain=trial('curry',{manual});
  assert.equal(brain.frame,manual,'手动应在真实松键帧出手');
  for(const key of ['frame','ideal','prep','released','e'])assert.equal(brain[key],plain[key],key);
}
console.log(JSON.stringify({records}));
T3.stop();
