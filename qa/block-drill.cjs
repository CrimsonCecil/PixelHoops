// 盖帽训练：电脑反复出手、每回合自动重开、每次给出没盖到的原因（盖率 / 物理 / 时机）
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

function run(kind, pos, delays, opt = {}) {
  G.train.role = 'block';
  G.train.drills.block = Object.assign({}, gm.DRILLS.block.cfg, { kind, pos }, opt.cfg);
  gm.newGame({ mode: 'train', arch0: opt.me || 'ad', arch1: opt.sh || 'flagg', target: 9999 });
  gm.seed(opt.seed || 5);
  assert.equal(gm.drillOf().name, '盖帽训练');
  const out = [];
  let rep = null, pressAt = null, k = 0, frames = 0;
  while (out.length < delays.length && frames++ < 60 * 12 * delays.length) {
    const R = G.train.dr.rep;
    if (R !== rep) { rep = R; pressAt = null; }
    const dl = delays[out.length];
    if (pressAt == null && (dl === 'pre' ? G.time - R.t0 >= R.C.prep - 0.35 : R.att)) pressAt = G.time + (dl === 'pre' ? 0 : dl);
    gm.tick(dt, (p) => ({ ...gm.t5.zeroInp(), a1: pressAt != null && G.time >= pressAt && G.time < pressAt + dt * 1.5 }));
    const S = G.train.dr.st;
    if (S.n > out.length) { const e = S.last[0]; out.push(e); if (verbose) console.log(kind, pos, delays[out.length - 1], e.cat, e.why, '|', e.det, '|', e.name); }
  }
  assert.equal(out.length, delays.length, kind + ' drill keeps looping');
  return out;
}
const D = ['pre', 0, 0.08, 0.16, 0.24, 0.32, 0.45, 0.7, 99];
const all = [];
for (const kind of ['jump', 'lay', 'dunk']) for (const pos of ['front', 'side', 'back', 'rim']) all.push(...run(kind, pos, D));
// 盖帽概率倍率拉满：碰到球就基本能盖到，验证成功回合也被正确统计
gm.CFG.blockMul = 10; all.push(...run('jump', 'front', [0.24, 0.32], { seed: 9 })); gm.CFG.blockMul = gm.CFG_DEF.blockMul;
const cats = {}; for (const e of all) cats[e.cat] = (cats[e.cat] || 0) + 1;
console.log('verdicts', JSON.stringify(cats));
for (const e of all) { assert(['ok', 'rate', 'phys', 'time'].includes(e.cat), e.cat); assert(e.why && e.det, 'every rep explains itself'); }
assert(all.some((e) => e.why === '没起跳'), 'no-jump rep reported');
for (const c of ['ok', 'rate', 'phys', 'time']) assert(cats[c] > 0, 'reached category ' + c);
assert(all.filter((e) => e.cat === 'rate').every((e) => /盖帽概率 \d+%/.test(e.det)), 'rate failures show the probability');
assert(all.filter((e) => e.why.startsWith('没碰到球')).every((e) => /\d+ 厘米/.test(e.det)), 'contact failures show the hand gap');
console.log('block drill OK', all.length, 'reps');

// 设置面板拿到的设置对象要一直有效（每回合重开不能换掉它）
const C = gm.drillCfg('block'); gm.drillRep();
assert.equal(gm.drillCfg('block'), C, 'drill settings object survives restarts');
C.prep = 0.7; gm.drillRep(); assert.equal(G.train.dr.rep.C.prep, 0.7, 'slider edits reach the next rep');
// 最近距离的跳投也必须是跳投，不能变成篮下上篮
G.train.drills.block = Object.assign({}, gm.DRILLS.block.cfg, { kind: 'jump', dist: 2 });
gm.newGame({ mode: 'train', arch0: 'ad', arch1: 'flagg', target: 9999 }); gm.seed(3);
for (let i = 0; i < 60 * 4 && !G.train.dr.rep.att; i++) gm.tick(dt, () => gm.t5.zeroInp());
assert.equal(G.train.dr.rep.att && G.train.dr.rep.att.type, 'shot', 'closest jump-shot setting still shoots a jumper');
console.log('drill settings + jump distance OK');
