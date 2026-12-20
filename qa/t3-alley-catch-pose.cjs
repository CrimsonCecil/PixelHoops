// 录像：起跳键按下前的站位。球飞往切入者身后，时机判绿也不应自动够到。
(() => {
  const SPOTS = [
    ['brunson', -6.4, 8.39, -1.141, 6.869, 1.728, 73.315],
    ['edgecombe', 3.508, 5.96, 0, 0, 3.652, 100],
    ['banchero', -2.317, 10.21, 6.477, 2.496, .195, 96.069],
    ['white', -5.166, 8.686, -.785, 4.942, 7.954, 89.569],
    ['zion', -2.912, 10.835, 2.6, -.011, -6.845, 92.005],
    ['kessler', 2.479, 7.254, -.55, .495, -3.54, 100]
  ];
  function stage(PH, mirror = 1) {
    const { game, T3 } = PH, { G, t5: A } = game;
    T3.stop(); game.seed(34);
    T3.start({ local: 2, replay: false, slots: SPOTS.map(([arch]) => ({ arch, role: 'human' })) });
    A.checkStep(2);
    Object.assign(G, { time: 670/60, phase: 'live', intro: null, replay: null, chk: null, off: 0, needClear: false, shotClock: 18 });
    G.vopt.replay = false;
    for (const [i, p] of G.players.entries()) {
      const [, x, y, vx, vy, face, stam] = SPOTS[i];
      Object.assign(p, { x: x*mirror, y, vx: vx*mirror, vy, z: 0, vz: 0, face: mirror === 1 ? face : Math.PI-face,
        speed: Math.hypot(vx, vy), stam, off: false, action: null, hasBall: false, prev: {}, stun: 0, cd: 0, knock: null });
    }
    const [from, , p] = G.players;
    Object.assign(G.ball, { state: 'pass', holder: -1, x: -3.263*mirror, y: 8.575, z: 2.506, vx: 9.798*mirror, vy: 5.404,
      dead: false, lastTouch: from.id, wasShot: false });
    const P = T3.T.pass = { kind: 'alley', from, to: p, x: -5.883*mirror, y: 7.13, z: 1.313,
      tx: -1.507*mirror, ty: 9.543, tz: 2.964, ap: .26, duration: .44, t: .25, windup: .09, faced: true, error: .18,
      oop: { manual: true, lead: .2315, width: .085, id: 10833, down: false, quality: .8, pressure: .32, run: p.speed } };
    let first = true;
    function step() {
      T3.tick(1/60, { [p.id]: { ...A.zeroInp(), mx: .926*mirror, my: .378, sprint: true, k3: { X: first } } });
      first = false;
    }
    return { G, T3, P, p, step };
  }
  const api = { stage };
  if (typeof module === 'object') module.exports = api;
  else window.AlleyCatchPoseQA = api;
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs');
  const PH = require('./replay-record.cjs').load();
  if (process.argv[2]) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
  for (const mirror of [-1, 1]) {
    // #432 之后原站位能接住，不能为了收手把可接的球变成失误。
    const live = module.exports.stage(PH, mirror);
    for (let i = 0; i < 44 && live.T3.T.pass === live.P; i++) live.step();
    assert(live.p.hasBall && live.G.stats[live.p.id].alleyCatch === 1);
    assert(!live.G.floats.some(f => f.text === '按准了 · 没接到'));
    // 落点偏后半米，仍能顺着来球接到。要先有迎球手势再取得球权。
    const near = module.exports.stage(PH, mirror);
    near.P.ty -= .5;
    let reached = false;
    for (let i = 0; i < 44 && near.T3.T.pass === near.P; i++) {
      near.step();
      reached ||= !!near.p.pose.passHands?.oop;
    }
    assert(reached && near.p.hasBall && near.G.stats[near.p.id].alleyCatch === 1);
    const { G, T3, P, p, step } = module.exports.stage(PH, mirror);
    P.ty -= 0.95; // 原速飞过接球点后仍够不到，不能扭身追到身后。
    step();
    assert.equal(P.finish.grade, 'green', 'the replay tap is in the green window');
    assert.equal(p.action?.type, 'alleyReach', 'the same jump still takes place');
    let frames = 0;
    for (let i = 0; i < 44 && T3.T.pass === P; i++) {
      if (p.action?.type === 'alleyReach') {
        assert(!p.pose.passHands?.oop, 'do not reach behind for the unreachable ball');
        assert(!p.hasBall);
        frames++;
      }
      step();
    }
    assert(frames > 8 && G.ball.state === 'loose' && !G.lastShot);
    assert(!G.stats[p.id].alleyCatch && !G.stats[p.id].alleyFga);
    assert(G.floats.some(f => f.text === '按准了 · 没接到'), 'distinguish timing from reception at the end of the same pass');
  }
  console.log('PASS: replay tap is green on both sides; the player jumps without twisting backward, and the untouched lob becomes a loose ball.');
}
