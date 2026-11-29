// NBA free-throw lane rule: on the last free throw the rebounder (defender) may enter the lane when the
// ball leaves the shooter's hand; the shooter stays behind the line until the ball reaches the rim.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ console, performance: { now: () => 0 }, setTimeout() {} });
ctx.window = ctx;
for (const name of ['tune', 'ptype', 'render', 'roster', 'r5', 'r2k', 'game'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
const { game: gm, TUNE: tune } = ctx.PH, G = gm.G;
G.vopt.replay = false; gm.setAudioSink(() => {});
for (const [k, v] of [['ftBase', 0], ['ftRating', 0], ['ftTiming', 1], ['ftCpuError', 0.3]]) tune.set('l1_' + k, v);
const dt = 1 / 60, pairs = [['curry', 'curry'], ['shaq', 'curry'], ['curry', 'shaq'], ['jordan', 'lebron'], ['duncan', 'iverson']];
let misses = 0, off = 0, def = 0;
for (let i = 0; i < 60; i++) {
  const [a0, a1] = pairs[i % pairs.length];
  gm.newGame({ mode: '2p', arch0: a0, arch1: a1, glen: 600 }); gm.seed(i * 7919 + 1);
  G.players.forEach((p) => (p.ctrl = 'cpu')); G.phase = 'live';
  gm.awardFreeThrows(0, 1, false, { foulAt: 0 });
  const [s, d] = G.players;
  let rel = null, spot = null, rim = false;
  for (let t = 0; t < 20 && G.phase !== 'dead'; t += dt) {
    const wasFt = !!G.ft;
    gm.tick(dt);
    if (rel == null && G.ball.state === 'shot') { rel = { x: s.x, y: s.y }; spot = { x: d.x, y: d.y }; }
    if (rel && wasFt && G.ft) assert(Math.hypot(s.x - rel.x, s.y - rel.y) < 1e-9, 'shooter waits for the rim');
    if (rel && wasFt && !G.ft) { rim = true; assert(Math.hypot(d.x - spot.x, d.y - spot.y) > 0.5, 'defender entered the lane on release'); }
    if (rim && G.ball.state === 'held') break;
  }
  if (G.score[0] > 0 || G.phase === 'dead') continue;
  misses++;
  if (G.ball.state === 'held') G.ball.holder === 0 ? off++ : def++;
}
assert(misses >= 30, 'enough missed last free throws');
assert(off / misses < 0.1, `shooter rebounds his own miss too often: ${off}/${misses}`);
console.log(`PASS FT lane: defender enters on release, shooter waits for the rim; missed last FT rebounds offense ${off} / defense ${def}`);
