// 巡回赛第四站：用与普通 3V3 相同的默认赛制，从 0:0 打到终场。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const saved = new Map();
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {},
  localStorage: { getItem: (k) => saved.get(k) || null, setItem: (k, v) => saved.set(k, v) } });
ctx.window = ctx;
vm.runInContext('let seed = 17; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'history-data', 'history-skills', 'history', 'game', 'tape', 'team3', 'circuit']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
}
const { game, T3, circuit } = ctx.PH, G = game.G;
game.seed(17);
for (const i of [0, 1, 2]) {
  assert.ok(circuit.openPack(i));
  assert.ok(circuit.pick(i, circuit.get().packs[i][0]));
}
for (let i = 0; i < 3; i++) {
  const cfg = circuit.begin();
  assert.equal(cfg.diff, 1, 'first three stages use Normal decision and timing');
  assert.ok(circuit.finish(0, [cfg.target, 0]).win);
}
const cfg = circuit.begin();
assert.equal(cfg.diff, 1);
assert.equal(circuit.stages[4].diff, 2, 'the last stage stays Hard');
T3.start({ slots: cfg.slots, local: 0, replay: false });
const standard = { score: [...G.score], target: G.target, clock: T3.T.clock };
T3.stop();
T3.start({ ...cfg, local: 0, replay: false });
assert.equal(G.diff, 1);
assert.deepEqual({ score: [...G.score], target: G.target, clock: T3.T.clock }, standard);
assert.deepEqual(standard, { score: [0, 0], target: 21, clock: 24 });
assert.equal(G.players.filter(p => p.ctrl === 'p1').length, 1);
assert.deepEqual(Array.from(G.players.slice(0, 3), p => p.arch.key), Array.from(circuit.get().picks));
assert.deepEqual(Array.from(G.players.slice(3), p => p.arch.key), [...circuit.get().rivals[3]]);
assert.equal(G.off, 0, '普通开球流程');
assert.equal(G.stats.reduce((n, p) => n + (p.pts || 0), 0), 0);

G.players[0].ctrl = 'cpu'; // 只在 VM 中交给引擎跑完整场；不制作假的投篮、比分或球员数据。
for (let frame = 0; frame < 60 * 900 && G.phase !== 'over'; frame++) T3.tick(1 / 60, {});
assert.equal(G.phase, 'over');
assert.ok(G.tape.frames.length > 0);
assert.deepEqual([...G.tape.frames[0].s.score], [0, 0], '录像首帧从零开始');
for (const t of [0, 1]) {
  const pts = G.players.filter(p => p.tm === t).reduce((n, p) => n + (G.stats[p.id].pts || 0), 0);
  assert.equal(pts, G.score[t], '球队技术统计只算本局');
}
assert.ok(G.score[G.winner] >= 21 && G.score[G.winner] - G.score[1 - G.winner] >= 2);
const record = circuit.finish(G.winner, G.score, G.stats);
assert.equal(record.win, G.winner === 0);
assert.equal(circuit.get().stage, record.win ? 4 : 3);
const totals = circuit.get().teamTotals;
assert.equal(totals.games, 1);
assert.equal(totals.stats.pts, G.score[0]);
const own = G.players.filter(p => p.tm === 0);
for (const k of ['reb', 'oreb', 'fg', 'fga']) assert.equal(totals.stats[k], own.reduce((n, p) => n + G.stats[p.id][k], 0));
const before = JSON.stringify(circuit.get());
assert.equal(circuit.finish(G.winner, G.score, G.stats), null);
assert.equal(JSON.stringify(circuit.get()), before, '回放或重复渲染结算不再记一场');

T3.stop();
T3.start({ slots: cfg.slots, local: 0, replay: false });
assert.deepEqual([...G.score], [0, 0], '随后打普通 3V3 从零开始');
console.log('PASS: 第四站 0:0 开球 → ' + record.score.join(':') + ' 终场；比分、录像和技术统计一致。');
