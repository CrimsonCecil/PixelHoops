// 3V3 希罗等 12-07 11:45（0:41.13）：琼斯在射程外接球，防守人相距 4.78 米。
// 先走真实传接球，再复位到录像的接球站位。观察落脚点和实际离手，不把假投记作出手。
(() => {
  const dt = 1 / 60, range = 7.33;
  const roster = ['herro', 'kuminga', 'kat', 'trejones', 'dosunmu', 'capela'];
  const frame = [ // x, y, vx, vy, face, stamina, stun
    [3.075, 9.354, 0, 0, -14.403, 82.334, 0.1],
    [-5.063, 11.878, -2.62, 1.531, 2.62, 100, 0],
    [1.407, 10.447, 0.32, -0.384, 4.914, 100, 0],
    [-5.773, 7.150, 0.568, 0.137, -4.024, 99.884, 0],
    [-6.912, 11.920, 0, 0, 2.406, 100, 0],
    [2.508, 8.517, 0, 0, -0.513, 95.995, 0],
  ];
  // 米切尔等 12-07 19:18，0:36.23：按「接球人、传球人」的同一套夹具重排录像六个座位。
  const wingKeys = ['rip', 'nash', 'ad', 'mcdaniels', 'clingan', 'mitchell'];
  const wingFrame = [
    [0.348, 6.943, -2.570, 0.105, 2.553, 96.912, 0],
    [0.364, 7.743, 0.427, -0.085, 0.801, 97.829, 0],
    [0.587, 9.609, 0.862, -1.754, -2.925, 100, 0],
    [5.672, 7.102, 1.473, 0.633, 0.406, 100, 0],
    [1.057, 8.135, 0, 0, 3.307, 99.994, 0],
    [-0.705, 5.955, -6.698, 0.141, 3.136, 91.039, 0],
  ];
  const put = (q, x, y, vx = 0, vy = 0, face = Math.PI / 2, stam = 100, stun = 0) => Object.assign(q,
    { x, y, vx, vy, speed: Math.hypot(vx, vy), face, stam, stun, z: 0, vz: 0, action: null });
  const gap = (p, defs) => Math.min(...defs.map(d => Math.hypot(d.x - p.x, d.y - p.y)));

  function trial(PH, scene, seed) {
    const { game, T3 } = PH, { G, t5: A } = game, T = T3.T;
    const edge = scene === 'wingEdge' || scene === 'coveredWing';
    const manual = scene === 'idle' || scene === 'manual';
    T3.stop(); game.seed(seed * 7919 + 13);
    T3.start({ slots: (edge ? wingKeys : roster).map((k, i) => ({ arch: scene === 'weak' && i === 3 ? 'gobert' : k,
      role: i === 3 && !manual ? 'cpu' : 'human' })), local: 0, replay: false, clock: 24 });
    const [help, close, big, p, wing, from] = G.players, defs = [help, close, big];
    Object.assign(G, { time: 58, phase: 'live', intro: null, off: 1, needClear: false, clearOk: null, shotClock: 19, score: [5, 0], tape: null });
    // Use a short, clear pass to establish the live receive state reliably before restoring the tape geometry.
    defs.forEach((q, i) => put(q, -4 + 4 * i, 12.6));
    put(p, -5.7, 7.2); put(wing, -6.9, 11.9); put(from, -2.4, 7.2);
    G.players.forEach(q => { q.hasBall = false; });
    Object.assign(G.ball, { x: from.x, y: from.y, state: 'loose', holder: -1, dead: false, wasShot: false, lastTouch: from.id });
    A.pickup(from);
    Object.assign(T, { acquired: G.time - 1, nextPick: G.time + 3, defTeam: 0 });
    T3.tick(dt, { [from.id]: { ...A.zeroInp(), pass: true, to: p } });
    for (let n = 0; !p.hasBall && n < 90; n++) T3.tick(dt, {});
    if (T.lastPass?.from !== from || T.lastPass.to !== p || !p.hasBall) throw Error('Fixture: intended player did not receive the pass');

    G.players.forEach((q, i) => put(q, ...(edge ? wingFrame : frame)[i]));
    // 用琼斯的赛季基准和内置近况快照固定三分值，避免后续周更改变这两组射程边界。
    if (!edge && scene !== 'weak') p.r = { ...p.r, three: scene === 'below' ? 0.67 : 0.68 };
    if (scene === 'coveredWing') put(close, p.x - 0.85, p.y + 0.3);
    if (scene === 'closeout') {
      const dx = p.x - close.x, dy = p.y - close.y, d = Math.hypot(dx, dy);
      put(close, close.x, close.y, 5.8 * dx / d, 5.8 * dy / d, Math.atan2(dy, dx));
    }
    Object.assign(G.ball, { x: p.x, y: p.y });
    T.lastPass.catchGap = gap(p, defs);
    T.marks = new Map([[close, p], [help, wing], [big, from]]);
    const at = G.time, start = game.distHoop(p), initialGap = gap(p, defs), limit = edge ? 7.645 : range;
    let minRange = start, minGap = initialGap, early = false, lift = null, shot = null;
    for (let n = 0; n < 93; n++) {
      const input = {};
      if (scene === 'closeout' || scene === 'coveredWing' || (scene === 'wingEdge' || scene === 'lateCloseout') && n >= 8) {
        const dx = p.x - close.x, dy = p.y - close.y, d = Math.hypot(dx, dy);
        if (d > 0.9) input[close.id] = { ...A.zeroInp(), mx: dx / d, my: dy / d, sprint: true };
      }
      if (scene === 'manual' && n < 24) input[p.id] = { ...A.zeroInp(), a1: true };
      const was = p.action, speed = Math.hypot(p.vx, p.vy);
      T3.tick(dt, input);
      minRange = Math.min(minRange, game.distHoop(p));
      minGap = Math.min(minGap, gap(p, defs));
      const attempt = p.action?.type === 'shot' && was !== p.action;
      if (attempt && game.distHoop(p) > limit + 0.04) early = true;
      if (attempt) lift = { at: G.time - at, range: game.distHoop(p), speed, arc: game.isThree(p.x, p.y) };
      const s = G.lastShot;
      if (s?.who === p.id) { shot = { pts: s.pts, range: s.dist, at: G.time - at, contest: s.contest }; break; }
      if (!p.hasBall || G.phase !== 'live') break;
    }
    return { start, initialGap, minRange, minGap, early, lift, shot };
  }

  function check(PH, samples = 16) {
    const rows = {};
    for (const scene of ['open', 'closeout', 'lateCloseout', 'weak', 'idle', 'manual', 'wingEdge', 'coveredWing', 'below']) {
      rows[scene] = Array.from({ length: samples }, (_, i) => trial(PH, scene, i + 1));
    }
    PH.T3.stop();
    return rows;
  }
  if (typeof module === 'object') module.exports = { check, trial };
  else window.RangeRecheckQA = { check, trial };
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
  const arg = (key, fallback) => process.argv.includes('--' + key) ? process.argv[process.argv.indexOf('--' + key) + 1] : fallback;
  const root = path.resolve(arg('root', path.join(__dirname, '..'))), profile = arg('profile');
  let seed = 21;
  const PH = require(path.join(root, 'qa/replay-record.cjs')).load(undefined, () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  if (profile) {
    const data = JSON.parse(fs.readFileSync(profile, 'utf8').replace(/^\uFEFF/, ''));
    PH.TUNE.load(data.data || data);
  }
  const rows = module.exports.check(PH, +arg('samples', 16));
  if (process.argv.includes('--verbose')) console.log(JSON.stringify(rows, (_, v) => typeof v === 'number' ? +v.toFixed(4) : v));
  else console.table(Object.fromEntries(Object.entries(rows).map(([k, rs]) => {
    const threes = rs.filter(r => r.shot?.pts === 3), twos = rs.filter(r => r.shot?.pts === 2);
    const span = values => values.length ? `${Math.min(...values).toFixed(2)}–${Math.max(...values).toFixed(2)}` : '—';
    return [k, { samples: rs.length, threes: threes.length, twos: twos.length, early: rs.filter(r => r.early).length,
      takeoff: span(threes.map(r => r.lift.range)), releaseTime: span(threes.map(r => r.shot.at)) }];
  })));
  if (!process.argv.includes('--report')) {
    assert(rows.open.every(r => r.start > 7.8 && r.initialGap > 4.7 && !r.early && r.lift?.arc && r.lift.range <= 7.37 &&
      r.lift.speed < 2.3 && r.shot?.pts === 3 && r.shot.at < 1.55 && r.shot.contest < 0.2), 'open: approach into range, brake behind the arc, and release a clean three');
    assert(rows.closeout.some(r => r.minGap < 2.9) && rows.closeout.every(r => r.shot?.pts !== 3), 'closing defender: no forced three');
    assert(rows.lateCloseout.every(r => r.minRange < r.start - 0.25 && !r.lift && r.shot?.pts !== 3),
      'late closeout: a defender sprinting after the approach starts can still take away the shot');
    assert(rows.below.every(r => !r.early && r.shot?.pts !== 3), '同一接球位置，能力低于调整射程的门槛时不强投三分');
    assert(rows.weak.every(r => r.shot?.pts !== 3), 'non-shooter: no automatic three');
    assert(rows.idle.every(r => !r.lift && !r.shot), 'manual player without input never shoots');
    assert(rows.manual.every(r => r.early && r.shot?.pts === 3), 'manual player can still elect to shoot deep');
    assert(rows.wingEdge.every(r => r.start > 7.77 && r.initialGap > 5.3 && !r.early &&
      r.lift?.arc && r.lift.range < 7.65 && r.lift.at < 0.35 && r.shot?.pts === 3 && r.shot.at < 0.9),
      'McDaniels steps into his range and releases before the late closeout');
    assert(rows.coveredWing.every(r => !r.lift && !r.shot), 'no automatic three when the wing catch is already defended');
  }
}
