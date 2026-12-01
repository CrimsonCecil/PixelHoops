// 3V3 21 分制：和 1V1 一样，先到目标分且领先至少 2 分才算赢；没拉开就一直打
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function run(seed, start) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext('let seed = ' + seed + '; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  const { game, T3 } = ctx.PH, G = game.G;
  game.seed(seed);
  T3.start({ slots: ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch) => ({ arch, role: 'cpu' })), target: 21, clock: 14, replay: false });
  G.score = start.slice();
  let early = null, close = false;
  for (let i = 0; i < 60 * 1800 && G.phase !== 'over'; i++) {
    T3.tick(1 / 60, {});
    const [a, b] = G.score;
    if (Math.max(a, b) >= 21 && Math.abs(a - b) < 2 && a !== b) close = true;
    if (G.winner >= 0 && G.score[G.winner] - G.score[1 - G.winner] < 2 && !early) early = a + ':' + b;
    if (G.phase !== 'over' && Math.max(a, b) >= 21 && Math.abs(a - b) >= 2 && G.phase === 'live') assert.fail('game kept going at ' + a + ':' + b);
  }
  assert.equal(G.phase, 'over', 'seed ' + seed + ' should finish');
  assert.equal(early, null, 'winner set before a 2-point lead at ' + early);
  const w = G.winner, s = G.score;
  assert.ok(s[w] >= 21 && s[w] - s[1 - w] >= 2, 'seed ' + seed + ' final ' + s.join(':') + ' winner ' + w);
  return { final: s.join(':'), close };
}

const finals = [];
let close = 0;
for (const start of [[20, 21], [21, 20], [19, 20]]) for (const seed of [3, 7, 11, 19, 23, 31]) { const r = run(seed, start); finals.push(r.final); if (r.close) close++; }
assert.ok(close > 0, 'some game reached 21+ with only a 1-point lead and kept going: ' + finals.join(' '));
console.log('PASS: 3V3 needs a 2-point lead to win (' + close + ' games played on past a 1-point lead at 21+; finals ' + finals.join(' ') + ')');
