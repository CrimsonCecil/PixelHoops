const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const DT = 1 / 60;
const clockSounds = new Set(['tick', 'tick2', 'gtick', 'gtick2', 'buzzer', 'clockHorn']);

function fixture(mode, { shot = 24, gameTime = 0, setting = 24 } = {}) {
  const P = load(), { game, T3, T5 } = P, { G, t5: A, CFG } = game, heard = [];
  const note = () => ({ lx: 0, ly: 0, rx: 0, ry: 0 });
  P.input.read5 = note;
  P.audio = { play: name => { if (clockSounds.has(name)) heard.push({ name, at: +(G.time - 20).toFixed(3) }); } };
  if (mode === 't3') {
    T3.start({ slots: ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map(arch => ({ arch, role: 'human' })), clock: setting, local: 0, replay: false });
    T3.T.nextPick = Infinity;
  } else if (mode === 't5') {
    T5.start({ home: 'LAL', away: 'BOS', human: 0 });
    Object.assign(T5.T, { phase: 'live', gclock: gameTime, q: 4 });
    T5.T.tm[0].score = 42; T5.T.tm[1].score = 40;
    T5.setCtl(G.players[0], 'manual');
  } else {
    CFG.shotClock = setting;
    game.newGame({ mode, glen: gameTime ? 180 : 0, arch0: 'curry', arch1: 'durant' });
    Object.assign(G, { gclock: gameTime, score: [5, 3] });
  }
  Object.assign(G, { phase: 'live', chk: null, intro: null, time: 20, shotClock: shot, needClear: false, off: 0 });
  const h = G.players[0];
  G.players.forEach((p, i) => Object.assign(p, { x: i ? (i % 2 ? -5.75 : 5.75) : 0, y: i ? 1 + i * 1.13 : 4.7,
    hasBall: i === 0, stun: i ? 30 : 0, action: null, vx: 0, vy: 0, vz: 0, z: 0, speed: 0 }));
  Object.assign(G.ball, { state: 'held', holder: h.id, x: h.x, y: h.y, z: 1.25, dead: false, wasShot: false, lastTouch: h.id });
  const tick = (input = A.zeroInp()) => {
    if (mode === 't5') T5.tick(DT);
    else if (mode === 't3') T3.tick(DT, { [h.id]: input });
    else game.tick(DT, p => p === h ? input : A.zeroInp());
  };
  const run = seconds => { for (let i = 0; i < Math.ceil(seconds / DT); i++) tick(); };
  const shoot = () => {
    const input = hold => G.players.map(p => ({ ...A.zeroInp(), a1: hold && p === h }));
    for (let i = 0; i < 90 && G.ball.state === 'held'; i++) {
      const a = h.action;
      A.step(input(i === 0 || a?.type === 'shot' && a.t < a.ideal), DT);
    }
    assert.equal(G.ball.state, 'shot', 'a real shot leaves the shooter’s hand');
  };
  return { P, G, T3, T5, heard, tick, run, shoot };
}

function samples() {
  const s = fixture('t3', { shot: 5 }); s.run(5.10);
  const g = fixture('2p', { gameTime: 10 }); g.run(10.10);
  const overlap = fixture('t5', { shot: 5, gameTime: 4 }); overlap.run(4.10);
  return { shot: s.heard, game: g.heard, overlap: overlap.heard };
}

if (require.main === module) {
  const names = events => events.map(e => e.name);
  const shot = ['tick', 'tick', 'tick2', 'tick2', 'tick2', 'buzzer'];
  const period = [...Array(7).fill('gtick'), 'gtick2', 'gtick2', 'gtick2', 'clockHorn'];
  const demo = samples();
  assert.deepEqual(names(demo.shot), shot, '3V3 has exactly one cue per second from five, plus the shot-clock buzzer');
  assert(demo.shot[0].at <= 0.02, 'a clock that starts on precisely five seconds announces it');
  assert.deepEqual(names(demo.game), period, 'timed 1V1 announces all ten seconds and the match horn');
  assert.deepEqual(names(demo.overlap), ['gtick', 'gtick2', 'gtick2', 'gtick2', 'clockHorn'], '5V5 announces only the earlier deadline when the clocks overlap');
  for (const mode of ['2p', 't5']) {
    const s = fixture(mode, { shot: 5, gameTime: 8 }); s.run(5.10);
    assert.deepEqual(names(s.heard), shot, `${mode}: the earlier shot-clock deadline gets priority`);
    const tie = fixture(mode, { shot: 0.009, gameTime: 0.009 }); tie.run(0.10);
    assert.deepEqual(names(tie.heard), ['clockHorn'], `${mode}: simultaneous expirations produce just the game horn`);
  }
  const unlimited = fixture('t3', { setting: 0, shot: 0 }); unlimited.run(6);
  assert.deepEqual(unlimited.heard, [], 'unlimited 3V3 has no warnings or buzzer');
  const practice = fixture('train', { setting: 5, shot: 5 }); practice.run(5.1);
  assert.deepEqual(practice.heard, [], 'free training stays quiet');
  const stopped = fixture('t3', { shot: 3 });
  stopped.G.phase = 'dead'; stopped.G.phaseT = 2; stopped.run(0.6);
  assert.equal(stopped.G.shotClock, 3); assert.deepEqual(stopped.heard, [], 'dead ball does not advance the clock or beep');

  const replay = fixture('2p', { gameTime: 10, shot: 5 }); replay.run(1.25);
  const r = replay.G; r.vopt.replay = true; r.banner = null;
  r.hlQ = { t: r.time - 0.9, pid: 0, k: 'fall', x: 0, y: 5, z: 1.25 };
  r.phase = 'dead'; r.phaseT = 0.5; replay.P.game.t5.trackReplay();
  assert(r.replay, 'a real replay starts');
  const times = [r.gclock, r.shotClock]; replay.heard.length = 0; replay.run(0.65);
  assert.deepEqual([r.gclock, r.shotClock], times); assert.deepEqual(replay.heard, [], 'watching the replay does not repeat the countdown');

  const airborne = fixture('t3'); airborne.shoot(); airborne.G.shotClock = 3.01; airborne.run(0.14);
  assert.deepEqual(airborne.heard, [], 'an in-flight shot does not trigger a shot-clock pulse');
  const atHorn = fixture('t5', { gameTime: 24 }); atHorn.shoot(); atHorn.T5.T.gclock = 0.009; atHorn.tick();
  assert.equal(atHorn.G.ball.state, 'shot');
  assert.deepEqual(names(atHorn.heard), ['clockHorn'], 'the horn plays at zero even while the shot is in flight');
  atHorn.run(3.6);
  assert.equal(atHorn.T5.T.phase, 'over');
  assert.deepEqual(names(atHorn.heard), ['clockHorn'], 'the buzzer-beater can resolve after one and only one period horn');
  console.log('PASS: 1V1 / 3V3 / 5V5 thresholds, earlier clock, tied finishes, no clock, dead ball, replay and airborne buzzer-beater.');
}

module.exports = { fixture, samples };
