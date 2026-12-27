// node qa/brain-direction.cjs [--profile file] [--json]
// 复现经理人杜伦单打卢尼的洗球。只在左右偏防组平移领防人，不改能力、持球手或随机结果。
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
const { game, T3, manager } = PH, { G } = game, { T } = T3;
const slots = ['hart','siakam','duren','luka','reaves','kevonlooney'].map(arch => ({ arch, role: 'cpu' }));
function run(seed, shift) {
  T3.stop();
  manager.cancel();
  game.seed(seed);
  assert(manager.plan({ core: 2, attack: 'iso', defense: 'auto', switchRule: 'auto' }));
  const { config, bench } = manager.begin();
  T3.start({ ...config, slots, local: 0, clock: 24, target: 21, brain: true, replay: false }, bench);
  assert(T.brain && T.manager && G.phase === 'check' && G.chk.o === 2 && G.chk.d === 5);
  for (let f = 0; f < 120 && G.phase === 'check'; f++) T3.tick(1/60, {});
  const h = G.players[2], d = G.players[5], { x, y } = h;
  assert(G.phase === 'live' && T3.holder() === h && d.opp === h && d.x === x && x === 0 && d.y > y);
  d.x += shift;
  const trace = [];
  let scores, side;
  for (let f = 0; f < 12; f++) {
    T3.tick(1/60, {});
    assert(h.hasBall && !T.pick?.hit && !T.pass, '只测未借挡的持球起步');
    if (!f) {
      const c = T.brain.last[h.id];
      assert.equal(c.route, 'angle');
      const angles = c.options.filter(o => o.route === 'angle' && !o.blocked);
      assert.equal(angles.length, 2);
      scores = [-1,1].map(sign => angles.find(o => Math.sign(o.target.x - x) === sign).value);
      side = Math.sign(c.target.x - x);
      if (shift === 0) assert.equal(scores[0], scores[1], '居中时两边必须确实同分');
      else {
        assert.equal(Math.sign(scores[0] - scores[1]), Math.sign(shift), '偏防时空侧应更优');
        assert.equal(side, -Math.sign(shift), '有明确优劣时走空侧');
      }
      assert.equal(Math.sign(h.vx), side, '实际起步速度应指向所选侧');
    }
    trace.push([h.x - x, h.y - y, h.vx, h.vy]);
  }
  assert(trace.at(-1)[0] * side > .24 && trace.at(-1)[1] > .24, '前 0.2 秒应真正斜向突破');
  return { seed, shift, scores, side, trace };
}

const rows = [], seeds = Array.from({ length: 32 }, (_, i) => 73421 + 283 * i);
for (const seed of seeds) {
  const center = run(seed, 0);
  // 插入两次不同站位的完整重开，排除跨场残留；同种子重开比对逐帧真实位置和速度。
  rows.push(center, run(seed, .18), run(seed, -.18));
  assert.deepEqual(run(seed, 0), center, '同种子重开必须复现前 12 帧');
}
const counts = [0, .18, -.18].map(shift => {
  const list = rows.filter(r => r.shift === shift);
  return { shift, left: list.filter(r => r.side < 0).length, right: list.filter(r => r.side > 0).length };
});
assert(counts[0].left && counts[0].right, '完全同分时不能锁死同一侧');
if (process.argv.includes('--json')) console.log(JSON.stringify({ counts, replayed: seeds.length, rows }));
else console.log('PASS 经理人单打开局，实际位移及同种子逐帧复现', seeds.length, counts);
