// 抢断训练：电脑持球反复运球 / 做招式 / 突破，每回合自动重开，每次给出没掏到的原因（概率 / 够不着 / 时机）
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const ctx = vm.createContext({ console, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
ctx.window = ctx;
vm.runInContext('Date.now = () => 7; let randomSeed = 11; Math.random = () => ((randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5'])
  vm.runInContext(fs.readFileSync(path.join(root, 'js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
const gm = ctx.PH.game, G = gm.G, dt = 1 / 60;
const verbose = process.argv.includes('-v');

// delays：每回合开始运球后多久按抢断键（null = 不按）
function run(kind, pos, delays, opt = {}) {
  G.train.role = 'steal';
  G.train.drills.steal = Object.assign({}, gm.DRILLS.steal.cfg, { kind, pos }, opt.cfg);
  gm.newGame({ mode: 'train', arch0: opt.me || 'daniels', arch1: opt.sh || 'flagg', target: 9999 });
  gm.seed(opt.seed || 5);
  assert.equal(gm.drillOf().name, '抢断训练');
  const out = [];
  let rep = null, pressAt = null, frames = 0;
  while (out.length < delays.length && frames++ < 60 * 12 * delays.length) {
    const R = G.train.dr.rep;
    if (R !== rep) { rep = R; const dl = delays[out.length]; pressAt = dl == null ? null : R.t0 + R.C.prep + dl; }
    gm.tick(dt, () => ({ ...gm.t5.zeroInp(), a2: pressAt != null && G.time >= pressAt && G.time < pressAt + dt * 1.5 }));
    const S = G.train.dr.st;
    if (S.n > out.length) { const e = S.last[0]; out.push(e); if (verbose) console.log(kind, pos, delays[out.length - 1], e.cat, e.why, '|', e.det, '|', e.name); }
  }
  assert.equal(out.length, delays.length, kind + ' drill keeps looping');
  return out;
}
const D = [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 1.0, 1.3, 1.7, null];
const all = [];
for (const kind of ['stand', 'move', 'drive']) for (const pos of ['front', 'ball', 'help', 'back']) all.push(...run(kind, pos, D));
all.push(...run('move', 'front', [0.3, 0.6], { cfg: { gap: 2.2 } }));
gm.CFG.stealMul = 10; all.push(...run('stand', 'ball', [0.3, 0.6, 0.9], { seed: 9 })); gm.CFG.stealMul = gm.CFG_DEF.stealMul;
const cats = {}; for (const e of all) cats[e.cat] = (cats[e.cat] || 0) + 1;
const whys = {}; for (const e of all) { const w = e.why.replace(/[\d.]+ ?(%|米)/, ''); whys[w] = (whys[w] || 0) + 1; }
console.log('verdicts', JSON.stringify(cats), JSON.stringify(whys));
for (const e of all) { assert(['ok', 'rate', 'phys', 'time'].includes(e.cat), e.cat); assert(e.why && e.det, 'every rep explains itself'); }
assert(all.some((e) => e.why === '没伸手'), 'no-reach rep reported');
for (const c of ['ok', 'rate', 'phys', 'time']) assert(cats[c] > 0, 'reached category ' + c);
assert(all.filter((e) => e.cat === 'rate').every((e) => /抢断概率 \d+%/.test(e.det)), 'rate failures show the probability');
assert(all.filter((e) => e.cat === 'phys').every((e) => /[\d.]+ 米/.test(e.det)), 'reach failures show the distance');
assert(all.some((e) => e.why === '没在露球窗口' || e.why === '安全招式护球'), 'move timing reported');
console.log('steal drill OK', all.length, 'reps');

// 连续假投：电脑持球人一直假投，伸手时诊断写出“假投中 · 连续 ×N”和假投加成
const fk = run('fake', 'front', [0, 0.03, 0.06, 0.09, 1.8, 1.83, 1.86, 1.89], { cfg: { every: 0.9, dur: 3 } });
assert(fk.some((e) => /假投中/.test(e.name)), 'fake drill reaches land during the pump fake');
assert(fk.some((e) => /假投 \+\d+%/.test(e.det)), 'fake drill shows the pump-fake bonus');
assert(fk.some((e) => /连续 ×3/.test(e.name)), 'fake drill shows the fake chain');
console.log('fake drill OK', fk.map((e) => e.cat).join(' '));

const C = gm.drillCfg('steal'); gm.drillRep();
assert.equal(gm.drillCfg('steal'), C, 'drill settings object survives restarts');
C.gap = 0.7; gm.drillRep(); assert.equal(G.train.dr.rep.C.gap, 0.7, 'slider edits reach the next rep');
console.log('drill settings OK');
