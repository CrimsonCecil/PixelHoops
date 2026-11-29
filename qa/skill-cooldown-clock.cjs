// 专属冷却只走比赛时间：1V1 死球 / 罚球 / 发球不减，5V5 只在活球计时（T.phase === 'live'）时减；团队专属冷却按 T.gt
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const math = Object.create(Math);
let seed = 7;
math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const ctx = vm.createContext({ console, Math: math, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
ctx.window = ctx;
ctx.PH = { input: { endTick() {}, read: () => ({}), read5: () => ({}) } };
for (const name of ['tune', 'render', 'roster', 'measurements', 'r5', 'game', 'b5', 'team3', 'team5']) {
  let source = fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
  if (name === 'game') source = source.replace('PH.game = {', 'PH.cdQA = { skTick }; PH.game = {');
  vm.runInContext(source, ctx, { filename: name + '.js' });
}
const PH = ctx.PH, gm = PH.game, G = gm.G, T5 = PH.T5, near = (a, b) => assert(Math.abs(a - b) < 1e-9, a + ' != ' + b);

gm.newGame({ mode: '2p', arch0: 'tmac', arch1: 'gobert', target: 9999 });
const p = G.players[0];
for (const ph of ['dead', 'check', 'foul', 'ft', 'over']) { G.phase = ph; p.sk.cd = 5; PH.cdQA.skTick(p, 1); near(p.sk.cd, 5); }
G.phase = 'live'; p.sk.cd = 5; PH.cdQA.skTick(p, 1); near(p.sk.cd, 4);

// 回放中整帧不推进：冷却不变
G.phase = 'dead'; G.state = 'play'; p.sk.cd = 5;
G.replay = { fr: [{ t: 0, p: [] }], i: 0, rt: 0, t1: 10, q: { t: 0, pid: 0 }, skip: false, view: null, age: 0, wipeIn: 1, returnT: 0 };
G.phase = 'live'; gm.tick(1 / 60, () => ({})); near(p.sk.cd, 5);
G.replay = null;

T5.start({ home: 'LAL', away: 'BOS', human: -1, qlen: 720 });
const T = T5.T, q = G.players[0];
assert.equal(T.gt, 0);
for (const ph of ['tip', 'dead', 'inb', 'qbreak']) { T.phase = ph; G.phase = 'live'; q.sk.cd = 5; PH.cdQA.skTick(q, 1); near(q.sk.cd, 5); }
T.phase = 'live'; q.sk.cd = 5; PH.cdQA.skTick(q, 1); near(q.sk.cd, 4);

// 跑一段 CPU 5V5：T.gt 只在活球帧增加
let live = 0, prev = T.gt;
T.phase = 'tip'; T.phaseT = 0;
for (let i = 0; i < 60 * 90; i++) {
  const was = T.phase; T5.tick(1 / 60);
  const d = T.gt - prev; prev = T.gt;
  if (d > 0) { assert.equal(was === 'live' || T.phase === 'live', true); live++; }
}
assert(live > 0 && T.gt < T.time - 0.5, 'gt ' + T.gt + ' time ' + T.time);
console.log('skill cooldown clock ok', { gt: +T.gt.toFixed(1), time: +T.time.toFixed(1) });
