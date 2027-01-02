// node qa/paint-strip.cjs [--profile C1.json]
// 收球时的迎切。只设站位和输入，走三人场实际动作、触球、散球及技术台结算。
'use strict';
const assert = require('node:assert/strict');
const {run, gm} = require('./brain-layup-strip.cjs');
const {G, K} = gm, tick = PH.T3.tick;
let contact;
PH.T3.tick = function (...args) {
  // 击球这拍持球人可能换动作，保留拍前的挥臂引用，拍后读实际接触结果。
  const before = G.players.map(p => p.action);
  const value = tick.apply(this, args);
  for (const a of before) {
    if (!a?.liveSwipe || !a.touched || a.cutAt !== G.time || a.gatherChance == null) continue;
    assert.equal(contact, undefined, '同一挥臂只允许一次真实触球');
    assert(a.cutChance >= 0 && a.cutChance <= K.stlFinMax, '收球迎切不能突破终结上限');
    contact = a.cutChance;
  }
  return value;
};
function trial(off, def, dunk, sd, extra) {
  contact = undefined;
  const r = run({off, def, dunk, sd, dx:.54, dy:.9, depth:3.1, ...extra});
  assert.equal(r.start, 0, '进攻按键当拍启动');
  assert.equal(r.kind, dunk ? 'dunk' : 'layup');
  if (contact != null) {
    assert(r.step && r.touched && r.handGap <= PH.render.BALL_R + 1e-6);
    if (r.poke != null) {
      assert(r.struck && r.loose && r.poke === r.hit && !r.fga && !r.blk);
      assert.equal(r.stl, r.tov);
    }
  }
  return {...r, contact};
}
const rows = [];
for (const off of ['jgreen','gafford','lebron']) for (const def of ['caruso','gobert']) {
  for (const dunk of [false,true]) for (const sd of [7152,9730]) rows.push(trial(off, def, dunk, sd));
}
const actual = rows.filter(r => r.contact != null);
assert(actual.some(r => r.kind === 'layup') && actual.some(r => r.kind === 'dunk'));
assert(actual.some(r => !r.struck), '触球并非必定切掉');
assert(rows.some(r => r.jump != null && r.try == null), '同站位仍有守筐选择');
// 同样本只关闭电脑抢断倍率，挥臂仍能到球，不能绕过倍率拿走球权。
const rates = {stlCpu0:K.stlCpu0, stlCpuD:K.stlCpuD};
try {
  K.stlCpu0 = K.stlCpuD = 0;
  for (const r of actual) {
    const z = trial(r.off, r.def, r.kind === 'dunk', r.sd);
    assert.equal(z.hit, r.hit);
    assert.equal(z.contact, 0);
    assert(!z.struck && z.poke == null);
  }
} finally {
  Object.assign(K, rates);
  PH.T3.tick = tick;
}
console.log('paint-strip OK', JSON.stringify({actions:rows.length, contacts:actual.length,
  dislodged:actual.filter(r => r.poke != null).length, steals:actual.filter(r => r.stl).length,
  jump:rows.filter(r => r.jump != null && r.try == null).length, disabled:actual.length}));
