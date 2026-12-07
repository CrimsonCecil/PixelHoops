// Drive real shots through the same clock that the browser uses. Run in Node or call WinningShotQA.play(PH, …).
(() => {
  const dt = 1 / 60;
  function stage(PH, sample, seed) {
    const { game, T3 } = PH, { G, t5: A } = game, t3 = sample.startsWith('t3') || sample === 'tie';
    T3.stop();
    game.seed(seed);
    if (t3) T3.start({ slots: ['fox', 'rip', 'turner', 'rallen', 'ginobili', 'embiid'].map(arch => ({ arch, role: 'human' })),
      local: 0, clock: 24, target: 21, replay: false, fouls: false });
    else game.newGame({ mode: '2p', arch0: 'rallen', arch1: 'fox', target: 21, glen: sample === 'horn' ? 60 : 0, fouls: false });
    const p = G.players[t3 ? 3 : 0], m = t3 ? 1 : 0;
    Object.assign(G, { time: 20, phase: 'live', intro: null, off: m, glen: sample === 'horn' ? 60 : 0, gclock: sample === 'horn' ? 1.25 : 0,
      needClear: false, clearOk: null, shotClock: 18, tape: null, score: sample === 'horn' ? [10, 11] :
        sample === 'short' ? [20, 20] : sample === 'ordinary' ? [5, 5] : sample === 'tie' ? [21, 18] :
          sample === 't3-one-ahead' ? [22, 20] : t3 ? [20, 19] : [19, 20] });
    G.vopt.replay = false;
    G.players.forEach((q, i) => Object.assign(q, { x: i % 2 ? 6.4 : -6.4, y: 2.5 + i,
      vx: 0, vy: 0, speed: 0, z: 0, stun: 0, action: null, hasBall: false, cd: 0 }));
    if (sample === 'short') Object.assign(p, { x: 1.7, y: 10.7, face: Math.PI * .7 });
    else Object.assign(p, { x: 0, y: A.HOOP.y - 7.08, face: Math.PI / 2 });
    p.hasBall = true;
    Object.assign(G.ball, { state: 'held', holder: p.id, x: p.x, y: p.y, z: 1.1, dead: false, lastTouch: p.id });
    if (t3) Object.assign(T3.T, { acquired: G.time, nextPick: Infinity });
    const input = A.zeroInp();
    const tick = (hold = false) => {
      input.a1 = hold;
      if (t3) T3.tick(dt, { [p.id]: input }); else game.tick(dt, q => q === p ? input : A.zeroInp());
    };
    return { G, A, p, tick };
  }

  const holdFor = a => Math.min(a.ideal + 0.2 * 0.47 - dt, 0.68);
  function play(PH, sample, seed, draw = () => {}) {
    const { G, A, p, tick } = stage(PH, sample, seed);
    tick(true);
    if (p.action?.type !== 'shot') throw Error('Fixture failed to enter a jumper');
    const a = p.action, ft = sample === 'air' ? a.ideal + 0.19 : holdFor(a);
    for (let n = 0; !a.released && n < 65 && a.t < ft; n++) tick(true);
    if (sample === 'horn') G.gclock = 0.65;   // clock will run out while the tie-breaking shot is in the air
    let s, trigger = null, earlyClock = true, preSkips = 0, slowSkips = 0, slowFrames = 0, oldSkips = 0, resolve = null, spoiled = false, after = null;
    for (let n = 0; n < 260; n++) {
      const was = G.time, pendingBefore = G.ball.shot?.rimSlow > 0;
      tick();
      s ||= G.ball.shot;
      if (!s) throw Error('Fixture did not release a jumper');
      if (pendingBefore) slowFrames++;
      if (G.time === was && !pendingBefore) preSkips++;
      if (!trigger && G.ball.shot?.rimSlow > 0) {
        const b = G.ball;
        trigger = { n, flight: s.t, ratio: s.t / s.T, rimGap: Math.hypot(b.x - A.HOOP.x, b.y - A.HOOP.y), height: b.z - A.HOOP.z,
          bank: s.mk?.ty === 'bank', afterBoard: s.mk?.i != null, left: s.T - s.t };
      }
      if (G.ball.state === 'shot' && G.time === was && pendingBefore) slowSkips++;
      if (G.ball.state === 'shot' && G.time === was && G.fx.slow > 0) oldSkips++;
      if (G.ball.state === 'shot' && (G.hero?.text === '绝杀' || G.floats.some(x => /进了|颠进|弹进|一圈进|进框/.test(x.text)))) spoiled = true;
      if (sample === 't3' && G.ball.state === 'shot' && G.score[1] !== 19) earlyClock = false;
      draw({ G, s, n, trigger });
      if (G.ball.state !== 'shot') {
        resolve = { n, score: G.score.slice(), time: G.time, rim: G.fx.rim || 0, clock: G.gclock,
          shotRetained: !!G.ball.shot, winner: G.winner, hero: G.hero,
          impact: { hit: G.fx.hit, slow: G.fx.slow, shake: G.fx.shake, flash: G.fx.flash,
            screen: !!G.fx.scoreFx, cheer: G.fx.cheer, led: G.fx.led?.text } };
        if (!s.made) {
          const was = G.time;
          tick();
          after = { resumed: G.time > was, slow: G.fx.slow };
        }
        break;
      }
    }
    return { sample, seed, made: s.made, winTry: s.winTry, style: s.air ? 'air' : s.mk?.ty || 'straight',
      preSkips, slowSkips, slowFrames, oldSkips, trigger, resolve, spoiled, after, earlyClock };
  }

  if (typeof module === 'object') module.exports = { play, stage, holdFor };
  else window.WinningShotQA = { play, stage, holdFor };
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs');
  const { play } = module.exports, { load } = require('./replay-record.cjs');
  const profile = process.argv[2] && !process.argv[2].startsWith('--') ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : null;
  const build = () => { const P = load(); if (profile) P.TUNE.load(profile); return P; };
  const PH = build(), K = PH.game.K;
  const rows = [];
  for (const sample of ['duel', 't3', 'short', 'horn', 'ordinary', 'tie', 't3-one-ahead', 'air']) {
    const n = ['duel', 'short'].includes(sample) ? 48 : 16;
    for (let i = 1; i <= n; i++) rows.push(play(PH, sample, i * 137 + 3));
    if (sample === 'short') rows.push(play(PH, sample, 15484));   // bank make in the same short-angle geometry
  }
  const select = (test, msg) => { const out = rows.filter(test); assert(out.length, msg); return out; };
  const target = rows.filter(r => ['duel', 't3', 'short', 'horn'].includes(r.sample));
  if (!process.argv.includes('--report')) {
    select(r => r.sample === 'duel' && r.made && r.trigger, 'winner is slowed near the rim');
    select(r => r.sample === 'duel' && !r.made && r.trigger, 'rim miss is slowed without predicting a winner');
    select(r => r.sample === 'short' && r.made && r.trigger?.bank && r.trigger.afterBoard, 'bank make slows after contact with the glass');
    select(r => r.sample === 'short' && !r.made && r.trigger?.bank && r.trigger.afterBoard, 'bank miss slows after contact with the glass');
    assert(target.every(r => r.winTry && r.trigger && r.resolve && r.earlyClock && r.oldSkips === 0 && !r.spoiled && r.preSkips === 0));
    const winners = select(r => r.sample === 't3' && r.made, '3V3 winning shots tested');
    assert(winners.every(r => r.resolve.winner === 1 && r.resolve.hero?.text === '绝杀' && r.resolve.hero.winCue &&
      r.resolve.hero.t0 === r.resolve.time),
      '3V3 绝杀大字与入框计分同帧');
    assert(winners.every(({ resolve: { impact: f } }) => f.hit === 0 && f.slow === 0 && f.shake === 0 &&
      f.flash === 0 && !f.screen && f.cheer >= 4 && f.led === 'GAME WINNER  绝杀'),
      '3V3 入框不用重档蒙皮或全屏得分特效，保留欢呼和场边 LED');
    assert(select(r => r.sample === 'duel' && r.made && r.resolve.hero?.text === '绝杀', '1V1 原版绝杀')
      .every(({ resolve: r }) => !r.hero.winCue && r.impact.hit >= K.fxT3Hit && r.impact.flash >= K.fxT3Fl),
      '1V1 保留原版庆祝');
    const closeMakes = select(r => r.sample === 't3-one-ahead' && r.made, '3V3 one point lead after a make');
    assert(closeMakes.every(r => r.resolve.score[1] - r.resolve.score[0] === 1 && r.resolve.winner < 0 && !r.resolve.hero),
      '3V3 超过目标分但只领先一分，不能弹绝杀');
    assert(rows.filter(r => r.sample === 'tie' || r.sample === 't3' && !r.made).every(r => !r.resolve.hero), '平分、打铁不弹绝杀');
    assert(target.every(r => r.trigger.rimGap <= 1.05 && r.trigger.height >= -0.85 && r.trigger.height <= 1.15 &&
      (r.trigger.bank || r.trigger.left <= K.fxWinSlowT && r.trigger.ratio >= .55) && r.slowSkips > 0));
    assert(target.every(r => r.slowFrames <= K.fxWinSlow * 60 + 1), 'long rim rolls respect the real-time limit');
    assert(target.filter(r => !r.made).every(r => r.after?.resumed && !r.resolve.shotRetained && r.after.slow === 0), 'no remaining shot slow on a rim miss');
    const air = select(r => r.sample === 'air' && r.style === 'air', 'fixture produces an actual airball');
    assert(rows.filter(r => ['ordinary', 'tie', 't3-one-ahead'].includes(r.sample)).concat(air).every(r => !r.trigger && !r.slowSkips), 'non-winning shots, ties, and airballs have no special slow');
    const hornMakes = select(r => r.sample === 'horn' && r.made, 'fixture produces a made shot at the horn');
    assert(hornMakes.every(r => r.resolve.clock === 0 && r.resolve.score[0] > r.resolve.score[1]));
    // Same shot and input: wait longer for either result, with no change to gameplay time or score.
    if (K.fxWinSlowK === 0.2 && K.fxWinSlowT >= 0.18 && K.fxWinSlow >= 1.8) {
      const old = build();
      for (const [k, v] of [['fxWinSlowT', 0.12], ['fxWinSlow', 1], ['fxWinSlowK', 1 / 3]]) old.TUNE.set('l1_' + k, v);
      for (const made of [true, false]) {
        const r = select(r => r.sample === 'duel' && r.style === 'straight' && r.made === made, 'quick rim result')[0];
        const ref = play(old, r.sample, r.seed);
        assert.equal(r.made, ref.made);
        assert.deepEqual(Array.from(r.resolve.score), Array.from(ref.resolve.score));
        assert.equal(r.resolve.time, ref.resolve.time);
        assert(r.slowFrames >= 40 && r.slowFrames >= ref.slowFrames + 18, 'extra suspense even on a quick make or miss');
      }
    }
    PH.TUNE.set('l1_fxWinSlowT', 0);
    assert.equal(play(PH, 't3', 277).slowSkips, 0, 'zero lead disables it');
    PH.TUNE.set('l1_fxWinSlowT', .12); PH.TUNE.set('l1_fxWinSlow', 0);
    assert.equal(play(PH, 't3', 277).slowSkips, 0, 'zero maximum duration disables it');
  }
  console.table(Object.fromEntries([...new Set(rows.map(r => r.sample))].map(k => {
    const group = rows.filter(r => r.sample === k);
    return [k, { shots: group.length, made: group.filter(r => r.made).length, madeSlow: group.filter(r => r.made && r.trigger).length,
      missedSlow: group.filter(r => !r.made && r.trigger).length, bankSlow: group.filter(r => r.trigger?.bank).length,
      firstRimGap: group.find(r => r.trigger)?.trigger.rimGap.toFixed(2) ?? '—' }];
  })));
  if (process.argv.includes('--examples')) for (const group of [[true, false], [false, false], [true, true], [false, true]]) {
    const example = rows.find(r => r.made === group[0] && r.trigger && r.trigger.bank === group[1]);
    if (example) console.log(JSON.stringify(example));
  }
}
