// node qa/brain-dunk-strip.cjs --profile C1.json
// 只切换终结按键和站位。收步、举球、失手和争抢落地均走实际比赛。
'use strict';
const assert=require('node:assert/strict');
const {run,arg}=require('./brain-layup-strip.cjs');
const rows=[];
for (const off of ['jgreen','gafford']) for (const def of ['caruso','gobert']) {
  for (const depth of [2.4,3.1]) for (const sd of [7152,9730]) for (const reverse of [false,true]) {
    const r=run({off,def,depth,sd,reverse,dunk:true,dx:.54,dy:.9});
    rows.push({...r,depth});
    assert.equal(r.kind,'dunk');
    assert(!(r.attempts>1));
    if (r.poke!=null) {
      assert(r.step && r.touched && r.struck && r.loose && r.poke===r.hit && r.swipeLabel===r.hit);
      assert(r.handGap<=PH.render.BALL_R+1e-6 && !r.blk && !r.fga && !r.reb);
      assert.equal(r.stl,r.tov);
      if (r.state==='held') assert.equal(r.stl,+!r.retained);
    }
    if (r.blockState?.cut) assert(!r.step && r.touched && !r.stl && r.blk===1 && r.fga===1);
  }
}
assert(rows.some(r=>r.try!=null));
if (arg('profile')) {
  assert(rows.some(r=>r.poke!=null && r.stl===1));
  assert(rows.some(r=>r.poke!=null && r.retained));
  assert(rows.some(r=>r.touched && !r.struck));
  assert(rows.some(r=>r.jump!=null && !r.attempts && r.blk));
}
console.log(JSON.stringify(rows));
