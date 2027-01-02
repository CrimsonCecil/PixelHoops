// node qa/manager-clock.cjs  从经理人真实开赛配置验证接球和超时，不覆盖进攻时间。
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
require('../js/managerjump.js');
const { manager, game, T3 } = PH, { G, t5: A } = game;
const { config, bench } = manager.begin();
function recover(id, left, shot) {
  for (const p of G.players) p.hasBall = false;
  Object.assign(G.ball, { state:'loose', holder:-1, wasShot:shot, lastTouch:G.off * 3, dead:false });
  G.shotClock = left;
  A.pickup(G.players[id]);
  return G.shotClock;
}
for (const brain of [true, false]) {
  T3.start({ ...config, brain, replay:false }, bench);
  for (let i=0; i<600 && G.phase !== 'live'; i++) T3.tick(1/60, {});
  assert.equal(G.phase, 'live');
  const own = G.off * 3, other = 3 - own;
  const clocks = [G.shotClock, recover(own, 16, true), recover(own+1, 2, true),
    recover(own, 6, false), recover(other, 5, true), recover(own, 7, false)];
  assert.deepEqual(clocks, [18, 14, 14, 6, 18, 18], '开场、早前板、连续前板、捡回、后板、换权');
  assert.equal(G.stats[own].oreb, 1);
  assert.equal(G.stats[other].dreb, 1);
  recover(own, 4, true);
  G.shotClock = 0.001;
  for (let i=0; i<60 && G.phase === 'live'; i++) T3.tick(1/60, {});
  assert.equal(G.phase, 'check');
  assert.equal(G.off, other / 3);
  assert.equal(G.shotClock, 18);
  assert.equal(G.banner.text, '进攻超时');
  T3.stop();
}
manager.cancel();
for (const clock of [24, 14, 0]) {
  T3.start({ ...config, clock, replay:false });
  G.phase = 'live';
  const left = clock === 24 ? 16 : 0;
  assert.equal(recover(0, left, true), clock === 24 ? 16 : clock);
  assert.equal(recover(3, 0, true), clock);
  T3.stop();
}
console.log('经理人两套 AI 开局和换权 18、前板固定 14、原队捡回续表、超时换权、普通三对三计时通过');
