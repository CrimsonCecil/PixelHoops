// node qa/brain-arc-closeout.cjs [--profile C1.json] [--form form.json]
// 左右翼接稳后双方真实输入。只变换射手、守将距离与移动方向，不给预定出手或预定结果。
'use strict';
const assert=require('node:assert/strict');
const {stage}=require('./brain-teamwork.cjs'),{game,T3}=PH,{G,t5:A}=game,{T}=T3;
const form=process.argv.indexOf('--form');
if(form>=0)require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));
const records=[];
function trial(key,side,gap,closing=0,clock=18,slow=0){
  const depth=7.12,u=.67,v=Math.sqrt(1-u*u);
  const spot=d=>[u*d,A.HOOP.y-v*d];
  const at=[spot(depth),[-6.36,8.75],[-.8,10.8],[...spot(depth-gap),u*closing,-v*closing],[-5.55,9.48],[-.6,11.8]];
  return stage({keys:[key,'lavine','duren','jmurray','booker','jokic'],at,side,seed0:1091,run(){
    const [h,,from]=G.players;
    Object.assign(G,{shotClock:clock,lastShot:null});
    for(const p of G.players)Object.assign(p.ai,{hx:p.opp.x,hy:p.opp.y,rx:null,stealPlan:null});
    Object.assign(T,{nextPick:G.time+.75,lastPass:{from,to:h,at:G.time,kind:'chest',fromSpot:{x:from.x,y:from.y}}});
    Object.assign(h,{passCatchT:G.time,catchT:G.time,catchHold:true,passQuality:.74,catchDribbled:false,gaUsed:false,gather:true});
    T.brain.reset();
    if(slow)Object.assign(G.players[3],{screenSlow3:G.time+.45,screenSpeed3:slow});
    const r={key,side,gap,closing,clock,slow,first:null,jump:null,pass:null,three:0};
    records.push(r);
    for(let f=0;f<150 && G.phase==='live';f++){
      const before=T.pass;
      T3.tick(1/60,{});
      const c=T.brain.last?.[h.id];
      if(!f){
        r.first=c?.route||c?.kind;
        const shot=c?.options?.find(o=>o.kind==='shot');
        r.pressure=shot?.closeout;
        r.front=shot?.frontAtRelease;
      }
      if(h.action?.type==='shot')r.jump??=f;
      if(T.pass?.from===h)r.pass??=f;
      if(before?.from===h && T.pass!==before){r.caught=before.to.hasBall;break}
      if(G.lastShot || !h.hasBall && r.pass==null)break;
    }
    r.three=G.stats[h.id].tpa;
    r.contest=G.lastShot?.effectiveContest;
    r.moved=Math.hypot(h.x-side*at[0][0],h.y-at[0][1]);
    return r;
  }});
}
const preference=key=>game.playProfile(game.ARCH[key]).threeShot;
const direct=r=>r.jump===0 && r.three===1;
const check=(ok,r)=>assert(ok,JSON.stringify(r));
for(const side of [-1,1]){
  const fast=trial('curry',side,2.22), normal=trial('lillard',side,2.22);
  const drop=trial('lillard',side,4.15), rush=trial('lillard',side,2.52,5.6);
  const reset=trial('hwestbru01',side,2.22), late=trial('lillard',side,2.22,0,.82);
  const back=trial('curry',side,2.52,-3), tight=trial('curry',side,2.52,5.6);
  const quick=trial('curry',side,3.17,5.8);
  check(direct(fast) && fast.contest<.5,fast);
  check(direct(drop) && drop.contest<.2,drop);
  check(direct(back) && direct(quick),[back,quick]);
  check(direct(late),late);
  for(const r of [normal,reset,rush,tight])
    check(r.jump!==0 && (r.moved>.3 || r.caught),r);
  check(fast.pressure<normal.pressure && normal.pressure>drop.pressure,[fast,normal,drop]);
}
const top=Object.values(game.ARCH).map(a=>[a.key,game.playProfile(a).threeShot]).sort((a,b)=>b[1]-a[1]).slice(0,5);
check(top[0][0]==='curry' && top[0][1]>top[1][1],top);
check(preference('curry')>preference('lillard') && preference('lillard')>preference('hwestbru01'),top);
assert.equal(game.playProfile({...game.ARCH.curry,tend:{play:{threeShot:.27}}}).threeShot,.27);
// 仅有减速计时，防守人仍站在面前，不能算成已过肩。
for(const key of ['lillard','curry'])for(const side of [-1,1]){
  const front=trial(key,side,1.65,0,18,.45);
  assert(front.jump!==0,JSON.stringify(front));
}
console.log(JSON.stringify({records,top}));
T3.stop();
