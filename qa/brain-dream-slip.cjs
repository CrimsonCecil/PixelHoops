// PIXEL HOOPS - 经理人自然局。node qa/brain-dream-slip.cjs --profile C1.json
// 2027-01-02 广州 C1。实际横跨可能出手，也可能被切，不能把开始跨步算成得分。
'use strict';
const assert = require('node:assert/strict');
const {start} = require('./brain-teamwork.cjs');
require('../js/managerjump.js');
const {game,T3} = PH, {G} = game;
if (!process.argv.includes('--profile')) {
  console.log('专项使用 2027-01-02 C1，请加 --profile C1.json。默认档使用 brain-dream.cjs。');
  return;
}
for (const [seed,expected] of [[7209,'shot'],[7329,'foul'],[7515,'turnover']]) {
  const wide=expected!=='foul';
  start(['curry','klay','hakeem','holiday','kawhi','lebron'],'auto',seed,21);
  const p=G.players[2], box=G.stats[2];
  let step,base;
  for (let f=0;f<6500;f++) {
    const prev = p.action, z=p.opp?.z;
    const normal=p.hasBall && p.post && !prev && game.t5.finishSteps3(p,game.t5.finPlan(p),'postUnder',1).wp[0];
    T3.tick(1/60,{});
    const a=p.action;
    if (!step && a!==prev && (wide ? a?.postSlip : a?.postUnder)) {
      assert(a.postUnder && a.wp.length===1 && a.postPivot);
      assert(wide ? z===0 && a.postSlip : z>.12 && !a.postSlip);
      const w=a.wp[0];
      assert.equal(w.lead,a.postPivot===1?'L':'R');
      assert.equal(w.T,normal.T);
      assert(Math.abs(Math.hypot(w.x-w.fx,w.y-w.fy)-Math.hypot(normal.x-normal.fx,normal.y-normal.fy))<1e-6);
      step=f;
      base={fga:box.fga,tov:box.tov};
    }
    if (step && (box.fga>base.fga || box.tov>base.tov || G.phase==='ft' || f>step+110)) break;
  }
  assert(step,wide?'须观察到一次真实的地面横跨':'须观察到防守起跳后斜前跨步');
  const outcome = [box.fga-base.fga,box.tov-base.tov];
  if (expected==='foul') assert.equal(G.phase,'ft');
  assert.deepEqual(outcome,expected==='shot'?[1,0]:expected==='turnover'?[0,1]:[0,0]);
  console.log({seed,step,expected,fga:outcome[0],tov:outcome[1]});
}
