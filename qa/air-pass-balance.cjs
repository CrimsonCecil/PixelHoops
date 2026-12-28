// node qa/air-pass-balance.cjs [--profile c1.json]
// 同一突破换人、同一人换护筐者。接球前允许伸手救偏球，不能以最后持有球代替到手准度。
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
const {driveTrial} = require('./t3-board-kick.cjs');
const {game,T3}=PH, {G,t5:A}=game, {T}=T3;
const place=(p,x,y)=>Object.assign(p,{x,y,vx:0,vy:0,speed:0});

function play(key,defender,seed,offset) {
  let lift=false, action, pass, caught=false, error;
  const fixture={...PH,T3:{...T3,start(config,bench) {
    config.slots[3].arch=defender;
    return T3.start(config,bench);
  },tick(dt,input) {
    const [h,q,c,d,b,w]=G.players, a=h.action, before=T.pass;
    if (!lift && h.hasBall && (a?.type==='layup'||a?.type==='dunk') && !a.inSteps && h.z>.18 && PH.AirPass.timing(h)) {
      assert(T.manager && T.brain && h.arch.key===key && d.arch.key===defender);
      lift=true;
      place(d,h.x-.36,h.y+offset);
      d.face=Math.atan2(h.y-d.y,h.x-d.x);
      game._dbg.startBlock(d,A.zeroInp());
      assert.equal(d.action?.type,'block');
    }
    if (lift && h.hasBall) {
      if (!action) place(q,6.92,12);
      place(w,c.x+.48,c.y-.24);
      place(b,3.8,7);
    }
    T3.tick(dt,input);
    if (h.action?.type==='airPass') action??=h.action;
    if (!pass && T.pass?.from===h) {
      assert(action?.fromAir && action.released && h.z>0 && T.pass.air && T.pass.to===q);
      pass=T.pass;
    }
    if (pass && before===pass && T.pass!==pass) {
      // miss 在接球动画伸手前写入，进入常规接球范围的球无额外伸手。
      error=pass.miss || 0;
      caught=q.hasBall && T.lastPass?.from===h && T.lastPass.to===q && q.passCatchT===T.lastPass.at;
    }
  }}};
  driveTrial(fixture,'open',seed,key);
  assert(lift);
  if (action) assert.equal(G.stats[0].fga,0);
  return {heavy:action?.bump?.t>game.K.bdK1T, chose:!!action, sent:!!pass, caught, stretch:error>.12};
}
function sample(key,defender='wemby') {
  // 默认档的身体碰撞半径比 C1 小。保留原站位，另向前 5 厘米覆盖出球较快的球员。
  const all=[1.10,1.05].flatMap(y=>Array.from({length:24},(_,i)=>play(key,defender,1+i*7919,y)));
  const count=(list,k)=>list.filter(r=>r[k]).length;
  const hits=all.filter(r=>r.heavy);
  const row={key,defender,attempts:count(all,'chose'),totalCaught:count(all,'caught'),
    heavy:hits.length,sent:count(hits,'sent'),caught:count(hits,'caught'),stretch:count(hits,'stretch')};
  console.log(row);
  return row;
}
const elite=['kyrie','hpaulch01','nash'].map(k=>sample(k));
const green=sample('jgreen'), guard=sample('jgreen','schroder');
for (const r of elite) {
  assert(r.heavy>=8 && r.caught>=.85*r.heavy && r.stretch<=1, r.key+' 应能在强碰撞下稳定送到手边');
}
assert(green.heavy>=8 && green.sent>0 && green.sent<green.heavy && green.stretch>0,'一般传控应既能救回，也有脱手与偏球');
assert(guard.heavy<green.heavy && guard.totalCaught>green.totalCaught,'同一突破换护筐者仍有区别');
