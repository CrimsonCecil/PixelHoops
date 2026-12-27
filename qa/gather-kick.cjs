// node qa/gather-kick.cjs [--profile file]
// 沿用同一组真实收球站位，只在上篮或扣篮起步后改变补防。
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
const {driveTrial, boardTrial} = require('./t3-board-kick.cjs');
// 两套参数下回扑速度不同。封线组让横移过来的同一个人持续站在传球线上，避免测到线路重新打开。
function fixture(mode) {
  return {...PH, T3:{...PH.T3, tick(dt,input) {
    const G=PH.game.G, [h,q,c,,,b]=G.players, a=h.action;
    if (mode==='clock' && a?.inSteps && a.st>=.06) G.shotClock=Math.min(G.shotClock,2.2);
    if ((mode==='blocked' || mode==='weak') && h.hasBall && a?.inSteps && b.x>0) {
      Object.assign(b,{x:(h.x+q.x)/2, y:(h.y+q.y)/2, vx:0, vy:0, speed:0});
      if (mode==='weak') Object.assign(c,{x:-6.92,y:12,vx:0,vy:0,speed:0});
    }
    PH.T3.tick(dt,input);
    const pass=PH.T3.T.pass;
    if(pass?.air && pass.from===h && pass.to.ctrl==='cpu'){
      assert(Number.isFinite(pass.delivery?.x+pass.delivery?.y),'收球分出后必须有明确的电脑接应点');
      if(pass.route) assert.deepEqual(pass.delivery,pass.route.spot,'接应人应沿分球时选定的路线接球');
    }
  }}};
}
function runs(key, mode) {
  const game=fixture(mode);
  const list=Array.from({length:12},(_,i)=>driveTrial(game,mode==='clock'?'help':mode==='weak'?'blocked':mode,1+i*7919,key));
  assert(PH.T3.T.brain && PH.T3.T.manager);
  const toCorner=list.filter(r=>r.gather && r.to===1 && r.caught && r.who===1 && r.pts===3);
  const toWeak=list.filter(r=>r.gather && r.to===2 && r.who===2);
  const sent=list.filter(r=>r.gather && r.to===1);
  const own=list.filter(r=>r.who===0 && r.to==null);
  console.log(key,mode,'sent',sent.length,'corner',toCorner.length,'weak',toWeak.length,'self',own.length);
  return {list,sent,toCorner,toWeak,own};
}
const high=runs('nash','help'), big=runs('shaq','help'), low=runs('mrobinson','help');
const open=runs('nash','open'), blocked=runs('nash','blocked'), weak=runs('nash','weak'), clock=runs('nash','clock');
assert(high.list.every(r=>r.start==='layup') && big.list.every(r=>r.start==='dunk'));
assert(high.toCorner.length>=8 && high.toCorner.some(r=>r.made),'上篮收球后遇补防，能分给底角接投');
assert(big.toCorner.length>=8 && big.sent.length>low.sent.length && low.own.length>low.sent.length,
  '同一扣篮站位，传球能力较低时更常自己终结');
assert(open.own.length===12 && clock.own.length===12,'未补防或时间紧迫，保留原有终结');
assert(blocked.list.every(r=>r.to!==1 && (r.who===0 || r.to===2 && r.who===2)),'封线后不强传，可以保留原终结');
assert(weak.list.every(r=>r.to!==1) && weak.toWeak.length>=8,'底角线路被封，改看弱侧的真实空位');
for (let i=0;i<4;i++) {
  const r=boardTrial(PH,'front',101+i*7919);
  assert(r.finishAt!=null && r.who===2 && r.to==null,'前场篮板落地后单防不抢走二次进攻');
}
