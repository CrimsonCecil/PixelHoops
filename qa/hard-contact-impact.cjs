// 以 3V3 录像末攻的六人落位开局，仍用实际终结键、篮下身体接触和犯规结算。
(() => {
  const positions = [
    ['herro', -3.639, 8.181, 0, 0, -4.641, 99.535], ['kuminga', 4.26, 8.392, 0, 0, -3.142, 99.522],
    ['kat', -1.924, 10.445, 4.411, 3.864, 19.291, 96.039], ['white', -5.388, 6.935, 0, 0, 2.664, 100],
    ['zion', 5.695, 7.212, 0, 0, 1.604, 100], ['kessler', -2.397, 11.455, 3.476, 1.406, 6.498, 80.507]
  ];
  // 默认参数下原落位已错过空中接触。仅本地默认回归把唐斯移到扣篮路线上，录像和带配置的样例保留原落位。
  if (typeof require === 'function' && require.main === module && !process.argv[2]) {
    positions[2][1] = -1.534;
    positions[2][2] = 10.595;
  }
  function stage(PH, seed, fouls = true) {
    const { game, T3 } = PH, { G, t5: A } = game;
    T3.stop(); game.seed(seed);
    T3.start({ slots: positions.map(([arch]) => ({ arch, role: 'human' })), clock: 24, target: 21, local: 2, replay: false, fouls });
    game.introEnd();
    Object.assign(G, { phase: 'live', time: 12, off: 1, score: [14, 4], needClear: false, gclock: 0, shotClock: 11 });
    G.vopt.replay = false;
    G.players.forEach((p, i) => {
      const [, x, y, vx, vy, face, stam] = positions[i];
      Object.assign(p, { x, y, vx, vy, face, stam, speed: Math.hypot(vx, vy), z: 0, vz: 0, cd: 0, stun: 0,
        action: null, hasBall: i === 5, gather: false, dribDead: false, catchDribbled: true, gaUsed: true });
    });
    const [h, w, d, g, f, p] = G.players, marks = new Map([[d, p], [h, g], [w, f]]);
    marks.forEach((q, k) => { q.opp = k; k.opp = q; });
    Object.assign(G.ball, { state: 'held', holder: p.id, x: p.x, y: p.y, z: 1, dead: false, wasShot: false });
    Object.assign(T3.T, { defTeam: 0, marks, cover: null, swap: null, acquired: 11.8, nextPick: 99, nextPass: 99 });
    const events = [];
    game.setAudioSink((type, ...args) => {
      const id = type === 'play' ? args[0] : args[1];
      if (['hardBody', 'hardLand', 'contactEffort', 'foulWhistle'].includes(id))
        events.push({ id, key: type === 'vo' ? args[0] : null, t: G.time, z: p.z, kt: p.knockT });
    });
    function tick(i, finishing = true) {
      const x = p.x - d.x + 0.37, y = p.y - d.y + 0.55, len = Math.hypot(x, y) || 1;
      const inputs = finishing ? {
        5: { ...A.zeroInp(), mx: 0.91, my: 0.41, a2: i < 35, sprint: true },
        2: { ...A.zeroInp(), mx: x / len, my: y / len, a1: i >= 19 && i < 24, sprint: true, a3: i < 19 }
      } : {};
      T3.tick(1 / 60, inputs);
    }
    return { G, A, p, d, tick, events };
  }
  function play(PH, seed, fouls, onFrame = () => {}) {
    const S = stage(PH, seed, fouls), { G, p, d } = S;
    let a, call, rest;
    for (let i = 0; i < 140; i++) {
      S.tick(i);
      a ||= p.action;
      if (!call && G.phase === 'foul') call = { t: G.time, pf: G.stats[d.id].pf, midair: p.z, off: G.off, score: Array.from(G.score) };
      if (!rest && p.knock === 'fall' && p.z === 0) rest = G.time;
      onFrame(S, i);
      if (G.phase === 'ft') break;
    }
    return { ...S, a, call, rest };
  }
  if (typeof module === 'object') module.exports = { stage, play }; else window.ContactImpactQA = { stage, play };
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs'), { load } = require('./replay-record.cjs');
  const cfg = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, '')) : null;
  const PH = load(null, () => 0.475), { game, TUNE } = PH;
  if (cfg) TUNE.load(cfg);
  const seed = cfg ? 7 : 2;
  const { play, stage } = module.exports;
  const got = play(PH, seed, true), { G, events, a, call, rest, p } = got;
  assert(a.type === 'dunk' && a.cAir && a.foulContact === 2 && call.pf === 1 && call.midair > 0.5);
  assert.deepEqual(events.map(e => e.id), ['hardBody', 'contactEffort', 'hardLand', 'foulWhistle']);
  assert(events[0].t === call.t && events[1].key === 'kessler' && events[0].z > 0.5);
  assert(rest < events[2].t && events[2].z === 0 && events[2].kt >= 0.30 && events[3].t - events[2].t > 0.20);
  assert(G.phase === 'ft' && G.ft.id === p.id && G.ft.total === 2);
  assert(G.tape.frames.some(f => f.contactKick && !f.contactKick.ground && f.p[p.id].z > 0.5));
  assert(G.tape.frames.some(f => f.contactKick?.ground && f.p[p.id].knock === 'fall'));
  assert.equal(G.tape.frames.at(-1).contactKick, undefined, 'camera motion cannot leak into the free throws');
  TUNE.set('l1_fxHardContact', 0);
  const mutedCamera = play(PH, seed, true);
  assert.deepEqual(mutedCamera.call, call);
  assert.deepEqual(mutedCamera.events, events, 'camera amplitude changes no sound timing or physical outcome');
  assert(!G.tape.frames.some(f => f.contactKick));
  TUNE.set('l1_fxHardContact', 8);
  const clean = play(PH, seed, false);
  assert(clean.a.cAir && !clean.call && !clean.events.some(e => e.id === 'hardBody'), 'contact without a foul does not add a fake foul impact');

  // The block resolver already decides the reaction tier; compare the two genuine reaction poses.
  for (const tier of [2, 3]) {
    const S = stage(PH, seed, false);
    Object.assign(S.p, { z: 0.8, vz: -1.4, hasBall: false });
    Object.assign(G.ball, { holder: -1, state: 'loose', x: 3, y: 9, z: 2 });
    game.blkReact(S.d, S.p, 'dunk', tier);
    for (let i = 0; i < 45; i++) S.tick(i, false);
    assert.deepEqual(S.events.map(e => e.id), tier === 3 ? ['contactEffort', 'hardLand'] : []);
    if (tier === 3) assert(S.events[1].z === 0 && S.events[1].t > S.events[0].t);
  }
  console.log('PASS: airborne contact, one effort and two camera beats, body lands before normal foul whistle, unchanged call and free throws, and light versus heavy block.');
}
