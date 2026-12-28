// Repeatable 3V3 possessions. The preview uses the same shot positions and the same match engine.
(() => {
  const DT = 1 / 60;
  // 罚球流程与造犯规概率共用这次起跳。双方按住投篮键和封盖键，接触只由引擎记录。
  function contestedJump(PH, p, d, { side = 0, gap = .8, jump = 5, before = 3 } = {}) {
    const { game } = PH, { G, t5: A } = game;
    Object.assign(p, { vx: 0, vy: 0, speed: 0 });
    Object.assign(d, { x: p.x + side, y: p.y + gap, face: Math.atan2(-gap, -side), opp: p, stance: true });
    game._dbg.startShot(p, { ...A.zeroInp(), a1: true }, 'a1');
    const a = p.action, frames = Math.round(a.ideal / DT) - before;
    for (let i = 0; i < frames; i++) {
      const inputs = G.players.map(() => A.zeroInp());
      inputs[p.id].a1 = true;
      inputs[d.id].a1 = i >= frames - jump;
      inputs[d.id].a3 = !inputs[d.id].a1;
      A.step(inputs, DT);
    }
    if (G.fouls && gap < 1 && !a.shotTouches?.[d.id]?.side) throw Error('未接触举球手臂');
    return a;
  }
  function stage(PH, { three = false, made = false, fouls = true, shooter = 4, opening = [0, 0], replay = false, teamControl = false, cpu = false, assist = false } = {}) {
    const { game, T3, TUNE } = PH, G = game.G, A = game.t5, tm = Number(shooter >= 3);
    T3.stop();
    const local = teamControl ? tm * 3 : shooter, roster = ['curry', 'edwards', 'jokic', 'lebron', 'booker', 'giannis'];
    roster[shooter] = 'durant';
    T3.start({ local, teamControl, replay, opening, fouls, clock: 24,
      slots: roster.map((arch, i) => ({ arch, role: cpu && i === shooter ? 'cpu' : 'human' })) });
    G.vopt.replay = replay;
    const p = G.players[shooter], def = G.players.filter(q => q.tm !== tm), [d, , helper] = def;
    Object.assign(G, { time: 12, phase: 'live', off: tm, intro: null, chk: null, needClear: false, shotClock: 7 });
    G.players.forEach((q, i) => Object.assign(q, { x: i % 2 ? -5.9 : 5.9, y: 4 + i, z: 0, vz: 0, vx: 0, vy: 0, hasBall: i === shooter, stun: 0, action: null }));
    Object.assign(p, { x: 0, y: three ? 5.15 : 7, face: Math.PI / 2, opp: d });
    p.r.drawFoul = 1;
    helper.r.dcon = 0.05;
    Object.assign(G.ball, { state: 'held', holder: p.id, lastTouch: p.id, dead: false, x: p.x, y: p.y, z: 1.25 });
    const passer = G.players.find(q => q !== p && q.tm === tm);
    if (assist) T3.T.lastPass = { from: passer, to: p, at: G.time - 0.2 };
    const keys = { l1_foulJump: 1, l1_foulBlock: 2, l1_foulContestMin: 0.1 };
    const prev = Object.keys(keys).map(k => [k, TUNE.get(k)]);
    try {
      Object.entries(keys).forEach(([k, v]) => TUNE.set(k, v));
      // 旧站位横偏 +.10 米时，约基奇封两分会先碰球。沿用相同起跳帧，从另一侧扑到右臂。
      const attempt = contestedJump(PH, p, helper, { side: -.3, jump: 6, before: 5 });
      if (fouls && attempt.shotTouches?.[helper.id]?.side !== 'R') throw Error('协防者未先碰投篮右臂');
      game.seed(made ? 9999 : 1730);
      game._dbg.releaseShot(p, made ? 0 : 1, 'shot');
    } finally { prev.forEach(([k, v]) => TUNE.set(k, v)); }
    const called = p.action?.foulDef;
    const tick = (hold = false, inputs = {}) => T3.tick(DT, { [p.id]: { ...A.zeroInp(), a1: hold }, ...inputs });
    const until = (test, hold = false, limit = 720) => { for (let i = 0; i < limit && !test(); i++) tick(hold); return !!test(); };
    return { PH, game, T3, A, G, p, helper, passer, called, tm, tick, until };
  }
  const api = { stage, contestedJump };
  if (typeof module === 'object') module.exports = api;
  else window.FreeThrowReview = api;
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs');
  const PH = require('./replay-record.cjs').load(), DT = 1 / 60;
  if (process.argv[2]) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
  const { stage } = module.exports;
  const audio = [];
  PH.game.setAudioSink((kind, name, ev) => { if (name === 'foulWhistle' || kind === 'vo' && ev?.startsWith('foul')) audio.push([kind, name, ev]); });
  for (const [k, v] of [['ftBase', 0], ['ftRating', 0], ['ftTiming', 1]]) PH.TUNE.set('l1_' + k, v);
  function prep(o) {
    audio.length = 0;
    const s = stage(PH, o), { G, p, helper, tm, called, until } = s;
    assert.equal(G.lastShot.made, Boolean(o.made));
    assert.equal(called, helper.id, 'record the helper that contested, not the original match-up');
    assert(until(() => G.phase === 'ft', true), 'a shooting foul starts a real free throw trip');
    assert.deepEqual(audio, [['play', 'foulWhistle', undefined], ['vo', p.arch.key, o.made ? 'foulAndOne' : 'foulShot']]);
    assert.equal(G.ft.id, p.id);
    assert.equal(G.ft.total, o.made ? 1 : o.three ? 3 : 2);
    assert.equal(G.stats[helper.id].pf, 1);
    assert.equal(G.stats.reduce((n, x) => n + (x.pf || 0), 0), 1);
    assert.equal(G.stats[p.id].fga, o.made ? 1 : 0);
    assert.equal(G.stats[p.id].pts || 0, o.made ? o.three ? 3 : 2 : 0);
    assert.equal(G.score[tm], (o.opening?.[tm] || 0) + (o.made ? o.three ? 3 : 2 : 0));
    assert.equal(G.winner, -1, 'resolve all awarded free throws before declaring the winner');
    return s;
  }
  function take(s, made) {
    const { G, p, tick, until } = s, clk = G.shotClock, n = G.ft.index;
    tick(true); assert.equal(p.action, null, 'held shooting input must be released between attempts');
    tick(); tick(true); assert(p.action?.ft && p.action.meter);
    if (made) assert(until(() => p.action.t + DT >= p.action.ideal - DT / 2, true));
    tick();
    assert(until(() => G.ball.state === 'shot'));
    assert.equal(G.ball.shot.kind, 'ft'); assert.equal(G.ball.shot.made, made);
    assert.equal(G.shotClock, clk, 'the shot clock freezes until the last throw has resolved');
    if (n < G.ft.total) {
      assert(!G.ft.lane);
      assert(until(() => !!G.ft.between)); assert(G.ball.dead && !p.hasBall);
      assert(until(() => G.ft.index === n + 1, true), 'intermediate throws return to the same player');
      assert.equal(G.shotClock, clk);
    }
  }
  {
    const s = prep({ three: true }), { G, p, tm, until } = s;
    take(s, false); take(s, true); take(s, true);
    assert(until(() => G.phase === 'check'));
    assert.equal(G.off, 1 - tm); assert.equal(G.score[tm], 2); assert.equal(G.score.length, 2);
    assert.deepEqual([G.stats[p.id].ftm, G.stats[p.id].fta, G.stats[p.id].pts, G.stats[p.id].fga], [2, 3, 2, 0]);
    assert.equal(audio.length, 2, 'one whistle and one reaction for the entire trip');
  }
  {
    const s = prep({}), { G, p, tm, tick, until, A, game } = s;
    take(s, true); take(s, false);
    const locked = [p, G.players[G.ft.waitId]], lane = G.players.find(A.ftLane), hold = locked.map(q => [q.x, q.y]);
    const move = { ...A.zeroInp(), my: -1, sprint: true };
    for (let i = 0; i < 12; i++) tick(false, Object.fromEntries([...locked, lane].map(q => [q.id, move])));
    assert(G.ft?.lane);
    assert.deepEqual(locked.map(q => [q.x, q.y]), hold, 'shooter and arc player stay out until the rim');
    assert(lane.speed > 0.5, 'lane players may establish position only on the last release');
    assert(until(() => !G.ft && G.phase === 'live'));
    assert(G.ball.state === 'loose' && G.ball.wasShot && !G.ball.dead);
    assert.equal(G.shotClock, 14);
    const d = G.players.find(q => q.tm !== tm);
    Object.assign(d, { x: 0, y: 8.7 });
    A.pickup(d);
    assert.equal(G.off, 1 - tm);
    assert(G.needClear && !game.isThree(d.x, d.y), 'defensive rebound must clear the arc');
    assert.equal(G.shotClock, 24);
  }
  {
    const s = prep({ made: true, opening: [18, 19], teamControl: true, assist: true }), { G, p, passer, T3, until } = s;
    assert.equal(T3.T.control.p, p, 'whole-team control stays with the player taking the and-one');
    take(s, false);
    assert(until(() => G.phase === 'over'));
    assert.equal(G.winner, 1); assert.deepEqual(Array.from(G.score), [18, 21]);
    assert.equal(G.stats[p.id].fta, 1); assert.equal(G.stats[p.id].pts, 2);
    assert.equal(G.stats[passer.id].ast, 1, 'the field goal can be assisted but the free throw cannot');
  }
  {
    const s = prep({ made: true, three: true, shooter: 0, cpu: true }), { G, p, until } = s;
    p.r.ft = 1;
    assert(until(() => G.phase === 'check'), 'CPU resolves the and-one using its free throw rating');
    assert.deepEqual(Array.from(G.score), [4, 0]); assert.equal(G.stats[p.id].ftm, 1);
  }
  for (const three of [false, true]) for (const skip of [false, true]) {
    audio.length = 0;
    const { G, p, until } = stage(PH, { made: true, three, replay: true });
    assert.equal(p.action.foulAt, G.time);
    const whistle = ['play', 'foulWhistle', undefined];
    assert.deepEqual(audio, [whistle], '现场判罚当帧吹哨');
    assert(until(() => !!G.replay?.view));
    assert.equal(G.replay.q.andOne, three ? 3 : 2);
    assert.equal(G.phase, 'foul');
    assert.deepEqual(audio, [whistle], '回放期间不重复吹哨');
    if (skip) G.replay.skip = true;
    assert(until(() => G.phase === 'ft' && !G.replay));
    assert.deepEqual(audio, [whistle, ['vo', p.arch.key, 'foulAndOne']], '进入罚球只播一次球员反应');
    assert.equal(G.ft.total, 1); assert.equal(G.ft.id, p.id);
  }
  {
    const s = stage(PH, { fouls: false }), { G, until } = s;
    assert.equal(s.called, undefined);
    until(() => G.phase === 'ft', false, 100);
    assert(!G.ft && G.stats.every(q => !q.pf), 'settings still disable fouls and free throws');
  }
  console.log('PASS: 3V3 shooting foul credited to the actual defender, two and three throws, both and-ones, CPU, replay, lane, clearing and target score.');
}
