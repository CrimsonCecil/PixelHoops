// 经理人三对三。使用实机生成的动作与录像，不向球员写入脚印、守将反应或出手结果。
// node qa/brain-post-sway.cjs [--profile C1.json]
'use strict';
const assert = require('node:assert/strict');
const {setup,game} = require('./brain-post.cjs');
const {G,t5:A} = game;
const dist = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
const round = v => +v.toFixed(4);
function inspect(key,seed) {
  const {h,id,mark,M,tick}=setup('low',key,'gobert',seed);
  const peaks=[];
  let wide=false;
  let plant, base, drift=0, err=0, gap=0, exit=0, handed=false;
  for (let j=0;j<150;j++) {
    const defender=M[mark], prev=h.action;
    const guard={x:defender.x,y:defender.y,vx:defender.vx,vy:defender.vy,z:defender.z};
    const options=h.hasBall && h.post && !prev && guard.z>.12 &&
      [-1,1].map(side=>A.finishSteps3(h,A.finPlan(h),'postUnder',side).wp[0]);
    tick(j);
    const a=h.action;
    if (!h.hasBall) break;
    if (h.pose.postSway==null && !a?.postExit) continue;
    const k=PH.dishRig(h), rec=G.rec.at(-1).p[id];
    const replay=PH.dishRig(Object.assign(Object.create(h),rec,{action:null}));
    for (const part of ['footL','footR','pelvis','chest','handL','handR'])
      err=Math.max(err,dist(k[part],replay[part]));
    if (a?.postExit) {
      assert.equal(h.pose.postSway,undefined);
      if (!a.inSteps) break;
      const pivot=k[a.postPivot>0?'footR':'footL'], free=k[a.postPivot>0?'footL':'footR'];
      if (!exit && a.postSlip && guard.z>.12) {
        wide=true;
        assert.equal(a.wp.length,1);
        const w=a.wp[0], span=k=>Math.hypot(k.x-k.fx,k.y-k.fy);
        // 在引擎给出的左右斜前步中，选与实际横跨同侧的一步作对照。
        const normal=options.find(q=>(q.x-q.fx)*(w.x-w.fx)+(q.y-q.fy)*(w.y-w.fy)>0);
        assert(normal);
        assert.equal(w.T,normal.T);
        assert(Math.abs(span(w)-span(normal))<1e-6);
        const t=A.airTravel(w.T);
        const gapTo=(x,y)=>Math.hypot(x-guard.x-t*guard.vx,y-guard.y-t*guard.vy);
        assert(gapTo(w.x,w.y)>gapTo(normal.x,normal.y));
      }
      ++exit;
      if (a.st/a.wp[0].T<.82) {
        gap=Math.max(gap,Math.min(pivot[2],free[2])-base);
        if (pivot[2]>base+.025 && free[2]<base+.01) handed=true;
      }
      continue;
    }
    assert(a.postFake && a.postStep);
    const pivot=k[a.postStep.pivot>0?'footR':'footL'], free=k[a.postStep.pivot>0?'footL':'footR'];
    if (!plant) { plant=pivot.slice();base=pivot[2]; }
    drift=Math.max(drift,dist(plant,pivot));
    const x=A.HOOP.x-h.x,y=A.HOOP.y-h.y;
    const lat=pt=>round(((pt[0]-h.x)*y-(pt[1]-h.y)*x)/Math.hypot(x,y));
    const hip=lat(k.pelvis), i=a.beat-1;
    if (!peaks[i] || Math.abs(hip)>Math.abs(peaks[i].hip))
      peaks[i]={j,hip,foot:lat(free),chest:lat(k.chest),ball:lat([G.ball.x,G.ball.y])};
  }
  assert(err<.005 && drift<.02,JSON.stringify({err,drift}));
  for (const [i,p] of peaks.entries()) {
    assert(Math.abs(p.hip)>.10 && Math.abs(p.chest)>.19 && Math.abs(p.ball)>.26);
    assert(p.hip*p.chest>0 && p.hip*p.ball>0);
    if (i) {
      const prev=peaks[i-1];
      assert(p.hip*prev.hip<0 && (p.foot-prev.foot)*Math.sign(p.hip)>.26);
    }
  }
  if (exit) assert(handed && gap<.01,JSON.stringify({handed,gap}));
  return {key,seed,peaks,drift:round(drift),err:round(err),gap:round(gap),wide,exit};
}
const first=inspect('hakeem',17);
const step=inspect('hakeem',2), second=inspect('sengun',4);
// 默认档连晃后转后仰，广州 C1 同一站位则跨出一步。另测两档都能实际跨步的种子。
assert.equal(first.peaks.length,3);
assert(step.exit && second.exit && second.peaks.length===2);
if (process.argv.includes('--profile')) assert(first.exit && first.wide);
assert.equal(inspect('jokic',17).peaks.length,0);
console.log(JSON.stringify({first,step,second}));
