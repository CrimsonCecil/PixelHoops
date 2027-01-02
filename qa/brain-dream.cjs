// PIXEL HOOPS - 经理人三对三。只摆初态，领防移动、假投和跨步都由实机产生。
// node qa/brain-dream.cjs [--profile C1.json]
'use strict';
const assert = require('node:assert/strict');
const {setup,game,T} = require('./brain-post.cjs');
const {G,t5:A} = game;
const round = x => +x.toFixed(4);
function play(key,def,i,mirror=false,scene='low') {
  const {h,id,mark,M,tick} = setup(scene,key,def,i), d = M[mark];
  if (mirror) {
    for (const p of M) { p.x = -p.x; p.face = Math.PI-p.face; }
    G.ball.x = -G.ball.x;
  }
  const r = {key,def,scene,seed:721+i*4729,mirror,fakes:[]};
  let last,first;
  for (let j=0;j<240;j++) {
    // 重建上拍画面上的髋肩偏向，不给领防写入任何承重或跳封状态。
    const w = d.pose.weightShift, yaw = d.face+(d.pose.yaw||0), z = d.z;
    const c = Math.cos(yaw), s = Math.sin(yaw), wx = w ? w.front*c+w.side*s : 0, wy = w ? w.front*s-w.side*c : 0;
    const x = A.HOOP.x-h.x, y = A.HOOP.y-h.y, dist = Math.hypot(x,y);
    tick(j);
    const a = h.action;
    if (!first && a && a!==last) {
      if (a.postFake && a.beat) r.fakes.push({frame:j,beat:a.beat,pivot:a.postStep.pivot,side:a.side,seconds:round(a.T)});
      if (a.postUnder) {
        assert.equal(a.wp.length,1);
        const foot = a.wp[0];
        r.step = {frame:j,z:round(z),load:round((x*wy-y*wx)/dist),lead:foot.lead,
          lateral:round((x*(foot.y-foot.fy)-y*(foot.x-foot.fx))/dist),why:T.brain.last[id].why};
      }
    }
    if (a?.postUnder && !a.inSteps && r.step && r.step.dx==null) {
      r.step.dx = round(h.x-a.wp[0].fx);
      r.step.dy = round(h.y-a.wp[0].fy);
    }
    if (!first && (G.lastShot?.who===id || !h.hasBall)) {
      first=j;
      if (G.lastShot?.who===id) r.shot=G.lastShot.name;
    }
    last=a;
    if (first && (j>=first+100 || G.phase!=='live')) break;
  }
  const box=G.stats[id];
  return {...r,fga:box.fga,fg:box.fg,tov:box.tov,phase:G.phase};
}
const ground = [false,true].map(side=>play('hakeem','lebron',17,side));
for (const r of ground) {
  const a=r.step;
  assert(r.fakes.length===1 && a && a.z===0 && a.load*a.lateral<0 && Math.abs(a.load)>=game.K.poLean,JSON.stringify(r));
  assert.equal(a.lead,r.fakes[0].pivot===1?'L':'R');
  assert(Math.abs(a.dx)>.35 && a.dy>0 && r.shot==='上下步挑篮');
}
assert(ground[0].step.dx*ground[1].step.dx<0);
const hold=play('hakeem','gobert',17), reads=[hold,play('hakeem','gobert',2),play('hakeem','gobert',12)];
assert.equal(hold.fakes.length,3);
assert(hold.fakes[0].seconds<hold.fakes[1].seconds && hold.fakes[1].seconds>hold.fakes[2].seconds);
for (const [i,a] of hold.fakes.entries()) {
  assert.equal(a.beat,i+1);
  assert.equal(a.pivot,hold.fakes[0].pivot);
  if (i) assert.equal(a.side,-hold.fakes[i-1].side);
}
assert(reads.some(r=>r.step?.z>.12 && r.shot==='上下步挑篮' && r.fga===1));
assert(reads.some(r=>!r.step && r.shot==='背身后仰' && r.fga===1));
const stars=['shaq','sengun','jokic','embiid','duncan'].map(k=>play(k,'gobert',17));
assert(stars[0].shot.includes('扣') && !stars[0].fakes.length);
assert.equal(stars[1].shot,'勾手');
assert(!stars[4].fakes.length);
for (const scene of ['clock','help','open']) assert(!play('hakeem','gobert',17,false,scene).fakes.length);
console.log(JSON.stringify({ground,reads,stars}));
