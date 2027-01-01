// node qa/brain-probe-start.cjs --profile C1.json
// 一场完整的经理人对局，按球员的脚和手计数，并核对同帧回放。
'use strict';
const assert=require('node:assert/strict');
const {start}=require('./brain-teamwork.cjs');
require('../js/managerjump.js');
const {game:{G},T3}=PH;
start(['curry','jgreen','markkanen','holiday','lebron','robwilliams'],'auto',6060);
const actions=new Set(),offers=new Set(),shown=new Map();
let last=-1;
for(let f=0;f<72000 && G.phase!=='over';f++){
  T3.tick(1/60,{});
  if(last===G.time) continue;
  last=G.time;
  for(const p of G.players){
    const a=p.action, frame=G.rec.at(-1);
    if(a?.type==='move' && a.kind==='jab' && PH.jabPose(p)?.e>.35){
      assert(p.gather && p.hasBall && !p.dribDead);
      actions.add(a);
      const copy=frame.p[p.id];
      assert.equal(frame.t,G.time);
      assert(Math.abs(PH.jabPose(copy).e-PH.jabPose(p).e)<1e-6);
    }
    if(!a && p.hasBall && p.gather && !p.catchDribbled && p.pose.showBall?.w>0){
      assert(!p.pose.passHands && !T3.T.pass && !p.dribDead);
      const id=p.id+'@'+p.gotT;
      shown.set(id,1+(shown.get(id)||0));
      if(p.pose.showBall.w>.55 && shown.get(id)>=5) {
        assert.equal(frame.p[p.id].pose.showBall.w,p.pose.showBall.w);
        offers.add(id);
      }
    }
  }
}
assert.equal(G.phase,'over');
assert(actions.size && offers.size,'整场未看到实际试探步或接球假传');
console.log('脚步与亮球回放一致',actions.size,offers.size,G.score);
