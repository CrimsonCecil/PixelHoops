// Run a planted screen through the real 3V3 tick. Only the screener is a CPU.
(() => {
  const dt = 1 / 60, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function run(PH, scene, side) {
    const { game, T3 } = PH, { G, t5: A } = game, { T } = T3;
    const pop = scene === 'turn';
    T3.stop(); game.seed(7);
    T3.start({ slots: ['fox', pop ? 'klay' : 'gobert', 'rallen', 'kawhi', 'bam', 'embiid']
      .map((arch, i) => ({ arch, role: i === 1 ? 'cpu' : 'human' })), local: 0, clock: 24, replay: false });
    const [h, s,, d] = G.players;
    const spots = pop ? [[-0.4, 5.8], [1.45, 8], [-6.4, 12.1], [-5, 8.5], [-4.7, 11.3], [-0.7, 8.5]] :
      [[1.05, 7.45], [1.4, 9.45], [-6.4, 8.1], [5.9, 7.75], [-5.1, 9], [5.9, 12.2]];
    G.players.forEach((p, i) => Object.assign(p, { x: side * spots[i][0], y: spots[i][1], vx: 0, vy: 0, speed: 0, z: 0,
      action: null, stun: 0, hasBall: p === h }));
    Object.assign(G, { time: 10, phase: 'live', off: 0, needClear: false, intro: null, tape: null });
    Object.assign(G.ball, { x: h.x, y: h.y, z: 1.1, state: 'held', holder: h.id, dead: false });
    const pick = { s, h, d, phase: 'set', side, at: 9.7, hit: true, release: 10 };
    Object.assign(T, { pick, acquired: 8, nextPick: Infinity, switchAt: Infinity });
    s.screen3 = true;
    let closest = Infinity, initial, final, changes = 0, reached = false;
    for (let n = 0; n < 116 && T.pick === pick; n++) {
      const move = A.zeroInp();
      if (scene === 'roll' && n < 34) { move.my = 1; move.sprint = true; }
      if (pop && n >= 16 && n < 56) { move.mx = side; move.sprint = true; }
      T3.tick(dt, { [h.id]: move });
      if (!pick.spot) throw Error('Fixture failed to release the screen');
      initial ??= pick.spot;
      if (final && final !== pick.spot) changes++;
      final = pick.spot;
      if (n >= 21) closest = Math.min(closest, dist(s, h));
      reached = dist(s, final) < 0.6;
    }
    return { scene, side, pop: pick.pop, initial, final, changes, closest, reached, outletGap: dist(s, h), rim: game.distHoop(s) };
  }
  const check = PH => [-1, 1].flatMap(side => ['roll', 'turn', 'empty'].map(scene => run(PH, scene, side)));
  if (typeof module === 'object') module.exports = { check };
  else window.PickSpacingQA = { check };
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), path = require('node:path');
  const i = process.argv.indexOf('--root'), root = i < 0 ? path.join(__dirname, '..') : path.resolve(process.argv[i + 1]);
  const profileIndex = process.argv.indexOf('--profile'), PH = require(path.join(root, 'qa/replay-record.cjs')).load();
  if (profileIndex >= 0) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[profileIndex + 1], 'utf8')));
  const result = module.exports.check(PH);
  console.log(JSON.stringify(result, (_k, v) => typeof v === 'number' ? +v.toFixed(3) : v));
  if (!process.argv.includes('--report')) for (const r of result) {
    const label = r.scene + ' side ' + r.side;
    assert(r.reached && r.changes <= 1, label + ': reach an outlet without ping-ponging between targets');
    if (r.scene === 'roll') assert(!r.pop && r.closest > 1.25 && r.outletGap > 2, label + ': get clear of body contact and offer a separate passing outlet');
    if (r.scene === 'turn') assert(r.pop && r.changes === 1 && r.closest > 1.5, label + ': pop redirects once when the handler takes the same lane');
    if (r.scene === 'empty') assert(!r.pop && r.rim < 2.3, label + ': empty paint still gets a normal roll near the rim');
  }
}
