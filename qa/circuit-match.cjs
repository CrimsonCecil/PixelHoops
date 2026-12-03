// 巡回赛第四站：真实 3V3 从 8:10 打到终场，录像、球员数据和战术队章各按自己的起点记账。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const saved = new Map();
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {},
  localStorage: { getItem: (k) => saved.get(k) || null, setItem: (k, v) => saved.set(k, v) } });
ctx.window = ctx;
vm.runInContext('let seed = 17; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'tape', 'team3', 'circuit']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
}
const { game, T3, circuit } = ctx.PH, G = game.G;
game.seed(17);
for (const i of [2, 0, 1]) {
  assert.ok(circuit.openPack(i));
  assert.ok(circuit.pick(i, circuit.get().packs[i][0]));
}
for (let i = 0; i < 3; i++) { // 为残局准备一个已过前三站的存档。
  const cfg = circuit.begin();
  assert.ok(circuit.finish(0, [cfg.target, 0], Array.from({ length: 6 }, () => ({}))).win);
}
const cfg = circuit.begin();
T3.start({ ...cfg, local: 0, replay: false });
assert.deepEqual([...G.score], [8, 10]);
assert.equal(G.players.filter(p => p.ctrl === 'p1').length, 1);
assert.deepEqual(Array.from(G.players.slice(0, 3), p => p.arch.key), Array.from(circuit.get().picks));
assert.deepEqual(Array.from(G.players.slice(3), p => p.arch.key), [...circuit.stages[3].rivals]);
assert.equal(G.off, 0, '落后方先攻');
assert.equal(G.stats.reduce((n, p) => n + (p.pts || 0), 0), 0);

G.players[0].ctrl = 'cpu'; // 只在 VM 中交给引擎跑完整场；不制作假的投篮、比分或球员数据。
for (let frame = 0; frame < 60 * 900 && G.phase !== 'over'; frame++) T3.tick(1 / 60, {});
assert.equal(G.phase, 'over');
assert.ok(G.tape.frames.length > 0);
assert.deepEqual([...G.tape.frames[0].s.score], [8, 10], '录像首帧含开局比分');
for (const t of [0, 1]) {
  const pts = G.players.filter(p => p.tm === t).reduce((n, p) => n + (G.stats[p.id].pts || 0), 0);
  assert.equal(pts, G.score[t] - cfg.opening[t], '球队技术统计只算本局');
}
const record = circuit.finish(G.winner, G.score, G.stats);
assert.equal(record.value, G.stats.slice(0, 3).filter(s => s.pts > 0).length);
assert.equal(record.earned, G.winner === 0 && record.value >= circuit.stages[3].goal);
const before = JSON.stringify(circuit.get());
assert.equal(circuit.finish(G.winner, G.score, G.stats), null);
assert.equal(JSON.stringify(circuit.get()), before, '回放或重复渲染结算不再记一场');

T3.stop();
const { opening, ...free } = cfg;
T3.start({ ...free, local: 0, replay: false });
assert.deepEqual([...G.score], [0, 0], '随后打普通 3V3 从零开始');
console.log('PASS: 8:10 开球 → ' + record.score.join(':') + ' 终场；录像、六人统计、战术队章和普通 3V3 均独立。');
