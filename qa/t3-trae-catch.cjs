// 3V3 吹杨等 12-07 20:11：用录像里刚接住球的六人站位和速度重建出手。
(() => {
  const keys = ['trae', 'reggiemiller', 'jjj', 'klay', 'drobinson', 'horford'];
  const frames = { // x, y, vx, vy, face, stamina
    wing: [ // 0:43.67，往侧翼跑动接球，补防还没到。
      [6.061, 7.984, -0.893, -4.355, -1.773, 97.052],
      [-6.874, 11.962, 0.12, -0.585, -3.365, 99.894],
      [4.64, 8.394, 2.274, 6.314, 0.99, 90.053],
      [-4.279, 11.557, -3.685, 1.877, 3.118, 100],
      [3.651, 10.924, 0.706, -4.737, 4.868, 100],
      [2.739, 8.59, 4.422, 0.896, -12.576, 100],
    ],
    denied: [ // 1:44.03，最近防守人 2.45 米，正面已经扑到。
      [-5.937, 7.359, 0.06, -0.256, -0.498, 100],
      [6.973, 11.878, 0, 0, 1.351, 100],
      [-3.974, 6.123, -2.151, 6.374, 1.78, 97.04],
      [2.249, 10.802, 2.009, 2.293, -4.925, 98.165],
      [-4.008, 8.872, -2.211, -3.325, -2.152, 100],
      [-3.041, 6.546, -0.98, 4.339, -4.66, 100],
    ],
    top: [ // 1:45.87，弧顶接稳时最近防守人 3.45 米。
      [-0.126, 5.332, 0, 0, 0.493, 100],
      [6.873, 11.441, -1.201, -5.238, 4.274, 99.042],
      [-2.109, 6.153, 2.006, 0.938, -0.037, 96.269],
      [5.675, 11.958, 0.811, 0.059, -8.494, 100],
      [-3.575, 7.474, 5.843, -0.784, -0.434, 96.844],
      [-2.754, 7.563, 4.369, -1.242, -6.731, 100],
    ],
  };
  const dt = 1 / 60;
  const put = (p, [x, y, vx = 0, vy = 0, face = Math.PI / 2, stam = 100]) => Object.assign(p,
    { x, y, vx, vy, speed: Math.hypot(vx, vy), face, stam, z: 0, vz: 0, stun: 0, cd: 0, action: null });

  function stage(PH, scene, seed) {
    const { T3, game } = PH, { G, t5: A } = game, T = T3.T;
    T3.stop(); game.seed(seed);
    T3.start({ slots: keys.map((arch, i) => ({ arch, role: i === 0 ? 'cpu' : 'human' })),
      local: 2, clock: 24, replay: false, fouls: false });
    A.checkStep(2);
    Object.assign(G, { time: 30, phase: 'live', off: 0, needClear: false, clearOk: null, intro: null, shotClock: 19,
      score: [8, 8], tape: null });
    const [p, , from, ...defs] = G.players;
    const start = [[-5.7, 7.2], [-6.9, 11.9], [-2.4, 7.2], [-4, 12.6], [0, 12.6], [4, 12.6]];
    G.players.forEach((q, i) => { put(q, start[i]); q.hasBall = false; });
    Object.assign(G.ball, { x: from.x, y: from.y, z: 1, state: 'loose', holder: -1, dead: false, wasShot: false });
    A.pickup(from); T.nextPick = Infinity;
    T3.tick(dt, { [from.id]: { ...A.zeroInp(), pass: true, to: p } });
    for (let i = 0; !p.hasBall && i < 90; i++) T3.tick(dt, {});
    if (T.lastPass?.from !== from || !p.hasBall) throw Error('fixture did not complete the pass to Trae');

    const positions = (frames[scene] || frames.top).map(f => f.slice());
    if (scene === 'rush') {
      // 同样的初始距离，霍福德改为全速直扑出手点。只变防守方向和速度。
      const d = positions[5], dx = positions[0][0] - d[0], dy = positions[0][1] - d[1], len = Math.hypot(dx, dy);
      d[2] = 6.7 * dx / len; d[3] = 6.7 * dy / len; d[4] = Math.atan2(dy, dx);
    }
    G.players.forEach((q, i) => put(q, positions[i]));
    T.lastPass.catchGap = Math.min(...defs.map(d => Math.hypot(d.x - p.x, d.y - p.y)));
    Object.assign(G.ball, { x: p.x, y: p.y });
    const at = G.time, gap = T.lastPass.catchGap, tick = T3.tick;
    const step = n => {
      const inp = {};
      // 延续录像里的扑防方向，让物理系统推进；不在接球后重摆防守，也不给特雷杨投篮输入。
      for (const d of defs) {
        const [, , vx, vy] = positions[d.id], v = Math.hypot(vx, vy);
        if (v > 0.45 && n < 31) inp[d.id] = { ...A.zeroInp(), mx: vx / v, my: vy / v, sprint: v > 4.9 };
      }
      tick(dt, inp);
    };
    return { G, p, T, at, gap, step };
  }

  function trial(PH, scene, seed) {
    const { G, p, at, gap, step } = stage(PH, scene, seed);
    let lift = null, shot = null, start = null, fakes = 0;
    for (let i = 0; i < 36; i++) {
      step(i);
      // 只有这次起手确实收为地面假投才撤销计数。真起跳、未离手的投篮和其他中断仍记作起手。
      if (p.action?.type === 'shot' && lift == null) { lift = G.time - at; start = p.action; }
      else if (start && p.action?.type === 'fake' && !p.action.jf && !start.jumped && !start.released) {
        fakes++; lift = start = null;
      } else if (p.action !== start) start = null;
      if (G.lastShot?.who === p.id) {
        const { pts, contest, blocked, shotStyle } = G.lastShot;
        shot = { at: G.time - at, pts, contest, blocked, shotStyle }; break;
      }
      if (!p.hasBall) break;
    }
    return { gap, lift, shot, fakes };
  }
  const api = { stage, trial };
  if (typeof module === 'object') module.exports = api;
  else window.TraeCatchQA = api;
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
  const arg = k => process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null;
  const root = arg('--root') || path.resolve(__dirname, '..'), profile = arg('--profile');
  let random = 43;
  const PH = require(path.join(root, 'qa/replay-record.cjs')).load(null,
    () => ((random = (Math.imul(random, 1664525) + 1013904223) >>> 0) / 2**32));
  if (profile) PH.TUNE.load(JSON.parse(fs.readFileSync(profile, 'utf8')));
  const rows = {};
  for (const scene of ['wing', 'top', 'denied', 'rush']) {
    rows[scene] = Array.from({ length: 16 }, (_, i) => {
      random = 43 + i;
      return module.exports.trial(PH, scene, random);
    });
  }
  console.table(Object.fromEntries(Object.entries(rows).map(([name, reads]) => {
    const shots = reads.filter(r => r.shot?.pts === 3);
    return [name, { gap: reads[0].gap.toFixed(2), attempts: reads.filter(r => r.lift != null).length, fakes: reads.reduce((n,r) => n+r.fakes, 0), threes: shots.length,
      release: shots.length ? Math.max(...shots.map(r => r.shot.at)).toFixed(3) : '—',
      heavy: shots.filter(r => r.shot.contest >= 0.5).length,
      contest: shots.length ? Math.max(...shots.map(r => r.shot.contest)).toFixed(3) : '—' }];
  })));
  if (!process.argv.includes('--report')) {
    for (const scene of ['wing', 'top']) {
      const reads = rows[scene];
      assert(reads.every(r => r.lift != null && r.lift < 0.1 && r.shot?.pts === 3 &&
        r.shot.shotStyle === 'catch' && r.shot.at < 0.55 && !r.shot.blocked), scene + '：及时起手并完成真正的接球三分');
      // 偶尔按晚会吃到补防，仍以实际出手干扰结算，不保证每个种子都是空位。
      assert(reads.filter(r => r.shot.contest >= 0.5).length <= 2, scene + '：绝大多数出手避开了严重干扰');
    }
    for (const scene of ['denied', 'rush']) assert(rows[scene].every(r => r.lift == null && !r.shot && r.fakes <= 1),
      scene + '：防守能扑到出手点时不盲投');
  }
}
