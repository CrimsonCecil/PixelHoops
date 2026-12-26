// 同站位换进攻人、换防守人。核对前后脚、鞋尖和接地，用回放姿势复算每一帧。
const assert = require('node:assert/strict');
const { gm, G, A } = require('./t3-paint.cjs');

function run(scorer, guard, post, hz) {
  gm.seed(17);
  gm.newGame({ mode: '2p', arch0: scorer, arch1: guard, fouls: false });
  gm.introEnd(); gm.giveBall();
  Object.assign(G, { time: 30, chk: null });
  const [a, d] = G.players, p = post ? a : d;
  for (const q of [a, d]) Object.assign(q, { x: 0, y: q === a ? 3 : 9, z: 0, face: -Math.PI / 2,
    stun: 0, speed: 0, vx: 0, vy: 0, gotT: 28, gaUsed: true, gather: false });
  const body = p.col.body, H = 1 + (body.height * p.h / body.baseHeight / 1.95 - 1) * 1.55;
  const length = (u, v) => Math.hypot(...u.map((x, i) => x - v[i]));
  const tick = (mx, my) => gm.tick(1 / hz, q => q === p ? { ...A.zeroInp(), post, a3: !post, mx, my } : A.zeroInp());
  let minWidth = Infinity, maxWidth = 0, last, maxChange = 0;
  for (const direction of [1, -1, 1, -1]) {
    const from = p.y, peaks = { L: 0, R: 0 };
    let stagger = 0;
    for (let i = 0; i < hz * 0.6; i++) {
      tick(0, direction);
      assert.equal(p.anim, post ? 'post' : 'def');
      assert(!p.action && a.hasBall && G.phase === 'live');
      const k = PH.dishRig(p), replay = PH.dishRig({ ...p, ...G.rec.at(-1).p[p.id], slide: null });
      const width = Math.abs(k.footL[0] - k.footR[0]);
      minWidth = Math.min(minWidth, width); maxWidth = Math.max(maxWidth, width);
      stagger = Math.max(stagger, Math.abs(k.footR[1] - k.footL[1]));
      for (const side of ['L', 'R']) {
        const foot = k['foot' + side], toe = k['toe' + side], knee = k['knee' + side];
        assert.deepEqual(foot, replay['foot' + side]);
        assert.deepEqual(toe, replay['toe' + side]);
        assert(Math.abs(length(knee, foot) - 0.41 * H * 0.95 * body.legs) < 1e-6);
        assert(Math.abs(length(toe, foot) - 0.2 * H) < 1e-6);
        peaks[side] = Math.max(peaks[side], toe[2] - foot[2]);
        if (last) maxChange = Math.max(maxChange, length(foot, last['foot' + side].map((x, j) => j === 1 ? x + p.y - last.y : x)));
      }
      if (p.pose.footPost === 1 || !post) assert(Math.abs(Math.min(k.footL[2], k.footR[2]) - 0.06 * H) < 1e-6);
      last = { ...k, y: p.y };
    }
    assert(direction * (p.y - from) > 0.25 && stagger > 0.15 * H);
    assert(Math.min(peaks.L, peaks.R) > 0.018 * H, '前进后退时两脚轮流翘起鞋尖');
  }
  assert(minWidth > 0.35 * H && maxWidth - minWidth > 0.035 * H);
  assert(maxChange < 0.14 * H, '换向不跳脚');
  for (let i = 0; i < hz; i++) tick(0, 0);
  assert(Math.abs(p.pose.footSwing) < 1e-4 && !(p.pose.footPost > 0.001));
  for (let i = 0; i < hz / 6; i++) tick(1, 0);
  assert(!(p.pose.footPost > 0.001) && Math.abs(p.pose.footSwing) < 1e-4, '纯横移保持原动作');
}
for (const hz of [60, 120]) for (const post of [true, false]) {
  for (const [a, d] of [['shaq', 'caruso'], ['luka', 'caruso'], ['shaq', 'gobert']]) run(a, d, post, hz);
}
console.log('PASS 背打和螃蟹步前后换向、站稳、横移、骨长和回放，60 / 120 Hz');
