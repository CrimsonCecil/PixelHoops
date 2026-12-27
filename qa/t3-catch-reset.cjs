const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');

function possession({ clear = false, covered = false, mode = 'three', side = 1 } = {}) {
  let seed = 19;
  const { game: GM, T3 } = load(null, () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const { G, t5: A } = GM, T = T3.T, dt = 1 / 60;
  GM.seed(17);
  T3.start({ slots: ['herro', 'kuminga', 'kat', 'white', 'zion', 'kessler'].map((arch, i) => ({ arch, role: i ? 'human' : 'cpu' })),
    local: 2, clock: 0, replay: false });
  const [p, wing, passer, d0, d1, close] = G.players;
  const put = (q, x, y, vx = 0, vy = 0) => Object.assign(q, { x: x * side, y, vx: vx * side, vy,
    speed: Math.hypot(vx, vy), z: 0, stun: 0, cd: 0, action: null, face: x * side >= 0 ? 2.3 : 0.85, prev: {}, hasBall: q === p });
  put(p, ...(clear ? [5.19, 8.60, 2.95, -5.80] : [6.96, 11.85, -0.46, -1.07]));
  put(wing, -5.75, 7.25); put(passer, 1.9, 8.3);
  put(d0, -1.6, 8.1); put(d1, -4.45, 8.25);
  put(close, ...(clear ? [1.23, 10.19, 5.6, -2] : [5.07, 11.96]));
  Object.assign(G, { phase: 'live', time: 10, off: 0, needClear: clear, clearOk: null, intro: null, chk: null, shotClock: 14, bumpT: 9, pushT: 9 });
  Object.assign(G.ball, { state: 'held', holder: p.id, lastTouch: p.id, x: p.x, y: p.y, z: 1.03, dead: false });
  const start = { x: p.x, y: p.y };
  p.opp = close; close.opp = p; close.stance = true;
  T.marks = new Map([[close, p], [d0, passer], [d1, wing]]);
  Object.assign(p, { gotT: G.time, passCatchT: G.time, passQuality: 0.7, catchDribbled: false, m3: { m: mode, on: true, P: {} } });
  Object.assign(T, { acquired: G.time, nextPass: G.time + 1.4, nextPick: Infinity, pass: null, request: null,
    lastPass: { from: passer, to: p, at: G.time, catchGap: Math.hypot(close.x - p.x, close.y - p.y) } });
  let wasClear = !clear, feet = false, maxMove = 0;
  for (let n = 0; n < 45; n++) {
    const t = n * dt;
    if (clear) {
      const a = Math.min(t, 0.27), b = Math.max(0, t - a);
      put(close, 1.23 + 5.6 * a + 2.8 * b, 10.19 - 2 * a + 2.8 * b, b ? 2.8 : 5.6, b ? 2.8 : -2);
    } else {
      const move = covered ? 0 : Math.min(1.25, Math.max(0, t - 0.14) * 3.9);
      put(close, 5.07 - move, 11.96, !covered && move > 0 && move < 1.25 ? -3.9 : 0);
    }
    // 守在原位时按住防守键，移开时松手。只设置初始 stance 会在下一拍失效。
    T3.tick(dt, { [close.id]: { ...A.zeroInp(), a3: !clear && (covered || t <= 0.14) } });
    if (G.needClear) assert.notEqual(p.action?.type, 'shot', '还没清球不能起手');
    else if (!wasClear) { wasClear = true; feet = GM.isThree(p.x, p.y); }
    maxMove = Math.max(maxMove, Math.hypot(p.x - start.x, p.y - start.y));
    if (p.action?.type === 'shot') return { n, action: p.action, feet, release: GM.isThree(p.x, p.y), maxMove };
  }
  return { maxMove };
}

for (const side of [-1, 1]) {
  for (const mode of ['three', 'rim', 'lone']) {
    const a = possession({ clear: true, side, mode });
    assert(a.feet && a.release && a.action?.pts === 3 && a.n < 34, '清球后收脚，扑防错开时第一时间投三分');
    assert.equal(a.action.catchShot, false, '运出三分线后出手不领接投加成');
  }
  const b = possession({ side });
  assert(b.action?.pts === 3 && b.release && b.maxMove < 1.3, '底角守住外线，防守人让开后就投');
  const c = possession({ side, covered: true });
  assert(!c.action && c.maxMove < 1.3, '防守没让开就不强投，也不按固定路线往里带');
}
console.log('PASS: 射手两侧清球后稳脚投、底角留在线外读扑防，贴近时不抢投；不受抽到的冲框模式影响。');
