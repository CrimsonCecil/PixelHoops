// 16:03 录像切入片段：冲过目标和切向内侧，按实际球路、输入运行全套接球。
const assert = require('node:assert/strict'), fs = require('node:fs');
const PH = require('./replay-record.cjs').load(), GM = PH.game, { G, t5: A } = GM, T3 = PH.T3;
const config = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : {};
const dt = 1 / 60, roster = ['lamelo','siakam','kat','klay','drobinson','horford'];
const spots = [
  [[1.682,7.406,0,4.34,-3.805,5.28,95.217,0],[-6.912,11.689,0,0.5,-3.444,-1.854,99.377,0],[1.459,11.352,0,-2.303,3.56,2.185,95.08,0],[1.103,9.63,0,0.953,-3.606,4.851,97.876,0],[-5.226,12.143,0,2.695,-1.941,-6.719,100,0],[2.157,10.961,0,-1.279,-0.458,9.284,99.983,0]],
  [[3.879,5.308,0,-0.698,0.532,1.813,84.211,0],[-3.496,5.979,0,0.769,-0.628,-0.685,100,0],[2.911,9.271,0,-1.526,6.508,1.623,94.957,0],[3.35,5.914,0,3.644,1.22,0.209,100,0],[2.128,9.088,0,-1.033,2.739,1.609,99.486,0],[-3.315,7.516,0,2.728,-0.24,12.152,100,0]]
];
const stick = [[-0.267,0.964],[-0.28,0.96],[-0.3,0.954],[-0.337,0.942],[-0.397,0.918],[-0.472,0.881],[-0.547,0.837],[-0.597,0.803],[-0.682,0.732],[-0.744,0.669],[-0.754,0.656],[-0.772,0.635],[-0.78,0.626],[-0.784,0.621],[-0.786,0.619],[-0.789,0.614],[-0.791,0.612],[-0.793,0.609],[-0.794,0.608]];

function run(scene, assist, edge = '') {
  T3.stop(); PH.TUNE.load(config);
  if (!assist) { PH.TUNE.set('l1_t3AlleyAim', 0); PH.TUNE.set('l1_t3AlleyAlign', 0); }
  GM.seed(47 * 7919);
  T3.start({ local: 2, clock: 24, diff: 1, replay: false, slots: roster.map((arch, i) => ({ arch, role: i ? 'human' : 'cpu' })) });
  A.checkStep(2);
  const [from, , p] = G.players, over = scene === 0, b = G.ball, S = T3.T;
  Object.assign(G, { phase: 'live', time: 20, off: 0, intro: null, chk: null, needClear: false, shotClock: 15 });
  for (const [i, q] of G.players.entries()) {
    const [x, y, z, vx, vy, face, stam, stun] = spots[scene][i];
    Object.assign(q, { x, y, z, vx, vy, vz: 0, face, stam, stun, speed: Math.hypot(vx, vy), cd: 0, action: null, hasBall: false, prev: {}, off: false, gather: false });
  }
  const [x, y, z, tx, ty, tz, t] = over ? [1.05127,8.13320,1.44568,-.31682,11.39829,2.98114,.20] : [4.304,5.384,1.457,3.151,12.012,3.10,-.005];
  const oop = { x: tx - 0.018, y: ty - 0.03, manual: true, lead: 0.234, width: 0.132, quality: 0.88, pressure: over ? 0.34 : 0.39,
    planted: edge === 'cover', lane: 0, vision: from.tendency.vision, finish: 0.78, run: 4.4, id: 101, down: over };
  const P = S.pass = { from, to: p, kind: 'alley', x, y, z, x0: x, y0: y, z0: z, tx, ty, tz, t, duration: .44, windup: .095, error: .095, ap: .26, faced: over, oop };
  Object.assign(b, { x, y, z, vx: over ? -3.181 : 0, vy: over ? 7.592 : 0, spin: 0, state: 'pass', holder: -1, lastTouch: 0, dead: false });
  if (over) { Object.assign(b, T3.passPoint(P)); oop.used = true; P.finish = { grade: 'green', error: -0.1 }; }
  Object.assign(S, { acquired: 19, nextPass: 20.5, nextPick: 99 });
  let target, caught = false;
  const motion = [];
  for (let i = 0; i < 65 && S.pass === P; i++) {
    const [mx, my] = edge === 'away' ? [1, 0] : over ? [0, 0] : stick[Math.min(i, stick.length - 1)];
    T3.tick(dt, { 2: { ...A.zeroInp(), mx, my, sprint: !over, k3: { X: over ? i < 7 : i >= 9 } } });
    if (P.faced) { target ||= [P.tx, P.ty]; assert.deepEqual([P.tx, P.ty], target, 'the ball never changes direction toward the receiver after release'); }
    motion.push([p.x, p.y]);
    if (G.stats[2].alleyCatch) {
      const rig = PH.dishRig(p), gap = h => Math.hypot(h[0] - b.x, h[1] - b.y, h[2] - b.z);
      assert.equal(b.holder, 2);
      assert(p.action?.alley && p.z > 0.45, 'contact continues the same jump into the finish');
      assert(Math.min(gap(rig.handL), gap(rig.handR)) <= PH.render.BALL_R, 'the visible hand touches the ball');
      caught = true;
    }
  }
  return { target, motion, caught };
}

for (const scene of [0, 1]) {
  const old = run(scene, false), fixed = run(scene, true);
  assert(!old.caught && fixed.caught, 'both replay cuts become catchable');
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  assert(fixed.motion.every((p, i) => d(p, old.motion[i]) < 0.30), 'small correction throughout the approach, including the catch frame');
  if (scene === 0) assert.deepEqual(old.target, fixed.target, 'the running correction leaves the ball path unchanged');
  else {
    assert(fixed.target[0] < old.target[0] - 0.5);
    assert(d(fixed.target, old.target) <= GM.K.t3AlleyAim + 1e-6, 'limited correction while the pass is in the hands');
  }
}
for (const [scene, edge] of [[0,'away'], [1,'cover']])
  assert.deepEqual(run(scene, true, edge), run(scene, false, edge), 'explicitly steering away or a set rim protector disables the assist');
console.log('PASS 3V3 alley route: two replay cuts, palm contact, bounded step, fixed flight, steering choice and protected rim.');
