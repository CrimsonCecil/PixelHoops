// node qa/brain-moving-release.cjs [--profile C1.json] [--form form.json]
// 同位侧向跑接。只固定起点、来球质量和松键前的随机种子，落脚与出手走完整比赛。
'use strict';
const assert=require('node:assert/strict');
const {stage}=require('./brain-teamwork.cjs'),{game,T3}=PH,{G,t5:A}=game,{T}=T3;
const form=process.argv.indexOf('--form');
if(form>=0)require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));
const dt=1/60,records=[];
function trial(key,{speed=3.8,gap=4.15,side=1,closing=0,quality=.74,seed=21,age=0}={}) {
  const u=.67,v=Math.sqrt(1-u*u), spot=d=>[u*d,A.HOOP.y-v*d];
  const at=[[...spot(7.12),v*speed,u*speed],[-6.36,8.75],[-.8,10.8],
    [...spot(7.12-gap),u*closing,-v*closing],[-5.55,9.48],[-.6,11.8]];
  return stage({keys:[key,'lavine','duren','jmurray','booker','jokic'],at,side,seed0:1091,run(){
    const [h,,from]=G.players, release=A.cpuRelease;
    Object.assign(G,{shotClock:18,lastShot:null});
    Object.assign(T,{nextPick:G.time+.75,lastPass:{from,to:h,at:G.time-age,kind:'chest',fromSpot:{x:from.x,y:from.y}}});
    Object.assign(h,{passCatchT:G.time-age,catchT:G.time-age,catchHold:true,passQuality:quality,catchDribbled:false,gaUsed:false,gather:true});
    for(const p of G.players)Object.assign(p.ai,{hx:p.opp.x,hy:p.opp.y,rx:null,stealPlan:null});
    T.brain.reset();
    const r={key,speed,gap,side,closing,quality,seed,age,calls:0};
    records.push(r);
    A.cpuRelease=function(p,a,...rest){
      if(p!==h)return release(p,a,...rest);
      game.seed(seed);
      r.calls++;
      r.pace=Math.hypot(p.vx,p.vy);
      r.ideal=a.ideal;
      r.plan=release(p,a,...rest);
      return r.plan;
    };
    try{
      for(let f=0;f<60 && !G.lastShot && h.hasBall;f++){
        const a=h.action;
        T3.tick(dt,{});
        if(!f){
          const c=T.brain.last[0];
          r.first=c.route||c.kind;
          r.catch=h.action?.catchShot;
          r.motion=h.action?.v;
        }
        if(G.lastShot)Object.assign(r,{frame:f,actual:a.t,green:G.lastShot.green,contest:G.lastShot.effectiveContest,
          made:G.lastShot.made,three:G.stats[0].tpa});
      }
    }finally{A.cpuRelease=release}
    return r;
  }});
}
// 断言边界用真实离手时间和判定，跑动高手也会提前或偏晚，来球差或来不及收脚时保留失误。
const miss=r=>Math.abs(r.plan-r.ideal);
const check=(ok,r)=>assert(ok,JSON.stringify(r));
for(const side of [1,-1]){
  const direct=(key,opts={})=>{
    const r=trial(key,{side,speed:4.7,...opts});
    check(r.catch && r.first==='shot' && r.three===1 && r.calls===1,r);
    check(r.motion===(r.speed>3?'pullup':'set') && Math.abs(r.actual-r.plan)<=dt/2+1e-8,r);
    return r;
  };
  const still=direct('curry',{speed:0}), slow=direct('curry',{speed:3.1}), run=direct('curry');
  const poor=direct('curry',{quality:.4}), fast=direct('curry',{speed:5.3});
  const ready=direct('curry',{age:.48}), expired=direct('curry',{age:.49});
  check(miss(still)<miss(slow) && miss(slow)<miss(run) && miss(run)<miss(fast),[still,slow,run,fast]);
  // 跑接已减速的优质来球，松键精度应该更接近接稳定点，不能按完全未收稳处理。
  check(miss(run)-miss(still)<miss(poor)-miss(run),[still,run,poor]);
  check(Math.abs(miss(ready)-miss(run))<1e-8 && Math.abs(miss(expired)-miss(poor))<1e-8,[ready,expired]);
  check(slow.green && !fast.green && Math.abs(slow.actual-slow.ideal)<Math.abs(fast.actual-fast.ideal),[slow,fast]);
  const klay=direct('klay'), ordinary=direct('holiday');
  check(miss(run)<miss(klay) && miss(klay)<miss(ordinary),[run,klay,ordinary]);
  const pressure=direct('curry',{speed:3.8,gap:2.22});
  check(pressure.contest>run.contest && miss(pressure)>miss(run),pressure);
  const close=trial('curry',{side,speed:3.8,gap:2.52,closing:5.6});
  check(close.first!=='shot' && !close.catch,close);
}
console.log(JSON.stringify({records}));
T3.stop();
