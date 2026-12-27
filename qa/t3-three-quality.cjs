// Exercise the real button timing, release, and 3V3 pop read. No forced make rolls.
(() => {
  const res = 1 / 240, dt = 1 / 60;
  const roster = ['fox', 'rip', 'turner', 'rallen', 'ginobili', 'embiid'];
  function take(PH, opts) {
    const { T3, game } = PH, { G, t5: A } = game;
    T3.stop(); game.seed(17);
    T3.start({ slots: [opts.key || 'rallen', 'ginobili', 'embiid', 'fox', 'rip', 'turner'].map(arch => ({ arch, role: 'human' })),
      local: 0, replay: false, clock: 24, diff: 1 });
    Object.assign(G, { time: 10, phase: 'live', intro: null, off: 0, needClear: false, shotClock: 18, clearOk: null, tape: null });
    const [p, , , d, help] = G.players;
    Object.assign(T3.T, { acquired: 9, nextPick: Infinity, defTeam: 1, switchAt: Infinity });
    G.players.forEach((q, i) => Object.assign(q, { x: i % 2 ? 6.4 : -6.4, y: 10.5 + i * 0.3,
      hasBall: false, off: i > 0, stam: 100, action: null, vx: 0, vy: 0, speed: 0, stun: 0, z: 0 }));
    Object.assign(p, { x: 0, y: A.HOOP.y - (opts.range || 7.0), face: Math.PI / 2, hasBall: true, opp: d, cd: 0 });
    if (opts.catch) Object.assign(p, { passCatchT: G.time - 0.08, passQuality: 0.76, catchDribbled: false });
    if (opts.mark) Object.assign(d, { x: 0, y: p.y + 1.2, face: -Math.PI / 2, stance: true, off: false });
    if (opts.help || opts.rear) Object.assign(d, { off: false, x: 0, y: p.y - 0.95, stance: false });
    if (opts.help || opts.frontOnly) {
      Object.assign(help, { x: 0, y: p.y + 1.2, face: -Math.PI / 2, stance: true, off: false });
      T3.T.marks = new Map([[d, p], [help, G.players[1]]]);
    }
    Object.assign(G.ball, { state: 'held', holder: p.id, x: p.x, y: p.y, z: 1.05, dead: false });
    for (const q of [d, help]) q.opp = p;
    const key = { ...A.zeroInp(), a1: true, mx: opts.drift ? 1 : 0 };
    T3.tick(res, { [p.id]: key });
    const a = p.action;
    if (a?.type !== 'shot') throw Error('Fixture could not start a jump shot');
    const e = opts.error ?? (opts.early ? -1 : 1) * (a.meter.gw * a.meter.span / 0.2 + 0.065);
    const frames = Math.max(1, Math.round((a.ideal + 0.2 * e - a.t) / res));
    for (let n = 1; n < frames; n++) T3.tick(res, { [p.id]: key });
    T3.tick(res, {});
    const s = G.lastShot;
    if (!s || s.who !== p.id) throw Error('Fixture did not release a shot');
    return { p: s.prob, green: s.green, c: s.contest, e: s.e, gw: s.gw, zone: s.zone, v: a.v, range: s.dist,
      helpC: opts.help ? A.contestOf(p, help, 'shot') : null };
  }

  function feint(PH) {
    const { T3, game } = PH, { G, t5: A } = game;
    T3.stop(); game.seed(7);
    T3.start({ slots: roster.map((arch, i) => ({ arch, role: i === 3 ? 'cpu' : 'human' })), local: 0, replay: false, clock: 24, diff: 1 });
    // Stationary shot fake from the wing after an actual pass catch stamp, with a moving closeout.
    const spots = [
      [-2.049,8.06,-3.556,-3.43,-8.539,92.445], [2.362,10.63,2.575,-2.926,-1.193,100], [-1.778,11.507,-4.882,0.205,-9.746,95.409],
      [-3.201,6.473,-0.567,-0.881,-2.858,100], [-3.58,10.911,-6.859,2.184,-3.46,96.649], [3.425,9.725,4.275,-4.299,-0.683,97.933]
    ];
    Object.assign(G, { time: 59.083, phase: 'live', intro: null, off: 1, needClear: false, shotClock: 16, clearOk: null, tape: null });
    G.players.forEach((p, i) => {
      const [x,y,vx,vy,face,stam] = spots[i];
      Object.assign(p, { x,y,vx,vy,face,stam, speed:Math.hypot(vx,vy), z:0, stun:0, action:null, stance:i===0, hasBall:false });
    });
    const [mark, , , p, from] = G.players, T = T3.T;
    Object.assign(G.ball, { state: 'pass', holder: -1, lastTouch: from.id, wasShot: false, dead: false, x: -3.253, y: 6.096, z: 1.086 });
    A.pickup(p);
    Object.assign(p, { opp: mark, passQuality: 0.90, passCatchT: G.time, catchT: G.time, catchHold: true });
    Object.assign(T, { lastPass: { from, to: p, at: G.time, pop: true }, nextPass: G.time + 1, nextPick: G.time + 2 });
    const inputs = {};
    for (const q of G.players) if (q !== p && q.speed > 0.05) inputs[q.id] = { ...A.zeroInp(), mx:q.vx/q.speed, my:q.vy/q.speed, sprint:q.speed>4.5 };
    for (let i = 0; i < 15 && p.hasBall && p.action?.type !== 'fake'; i++) T3.tick(dt, inputs);
    return { read: !!T.lastPass.popRead?.fake, action: p.action?.type, held: p.hasBall, attempts: G.stats[p.id].tpa };
  }

  function check(PH, profile = {}) {
    const cases = {
      close: {}, early: { early: true }, catch: { catch: true },
      average: { key: 'fox' }, poor: { key: 'gobert' },
      late: { error: 0.9 }, perfect: { error: 0 },
      deep: { range: 8.8 }, mark: { mark: true, error: 0.18 }, help: { help: true, error: 0.18 },
      rear: { rear: true, error: 0.18 }, frontOnly: { frontOnly: true, error: 0.18 }, drift: { drift: true }, mid: { range: 5.4 }
    };
    const pairs = {};
    for (const [k, opts] of Object.entries(cases)) {
      PH.TUNE.load({ ...profile, l1_t3Clean3Bonus: 0 }); const off = take(PH, opts);
      PH.TUNE.load(profile); const on = take(PH, opts);
      pairs[k] = { off, on, delta: on.p - off.p };
    }
    const fake = feint(PH);
    PH.T3.stop();
    return { pairs, fake };
  }
  if (typeof module === 'object') module.exports = { check };
  else window.ThreeQualityQA = { check };
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
  const r = process.argv.indexOf('--root'), root = r < 0 ? path.join(__dirname, '..') : path.resolve(process.argv[r + 1]);
  const pick = process.argv.indexOf('--profile');
  const data = pick < 0 ? {} : JSON.parse(fs.readFileSync(process.argv[pick + 1], 'utf8').replace(/^\uFEFF/, ''));
  const { pairs, fake } = module.exports.check(require(path.join(root, 'qa/replay-record.cjs')).load(), data.data || data);
  console.log(JSON.stringify({ pairs, fake }, (_k,v) => typeof v === 'number' ? +v.toFixed(4) : v));
  if (!process.argv.includes('--report')) {
    for (const k of ['close', 'early', 'catch']) {
      assert(!pairs[k].on.green && pairs[k].delta >= 0.03 && pairs[k].delta <= 0.08, k + ': plausible near-green set three gains a few points');
      assert.equal(pairs[k].off.gw, pairs[k].on.gw, 'green timing window is unchanged');
    }
    assert(pairs.early.on.e < 0 && pairs.close.on.e > 0, 'near-green helps both sides of the timing window');
    assert(pairs.average.delta > 0 && pairs.average.delta < pairs.close.delta, 'attribute advantage for the better shooter');
    for (const k of ['poor', 'late', 'perfect', 'deep', 'mark', 'help', 'frontOnly', 'drift', 'mid']) assert.equal(pairs[k].delta, 0, k + ': no boost outside intended quality');
    assert(!pairs.mark.on.green && !pairs.help.on.green && pairs.mark.on.c >= .2 && pairs.help.on.c >= .2 && pairs.help.on.helpC >= .2,
      'real front help and direct contests both close the bonus on near-green releases');
    assert(pairs.rear.on.c < .2 && pairs.frontOnly.on.c >= .2);
    assert.equal(pairs.help.on.c, pairs.frontOnly.on.c, 'a nearer trailing defender cannot erase or duplicate the real closeout');
    assert.equal(pairs.drift.on.v, 'drift');
    assert.deepEqual(fake, { read: true, action: 'fake', held: true, attempts: 0 }, 'fast catch prep cannot turn the AI fake into a shot');
  }
}
