// 「3V3 布克等 12-03 20:14」实战站位：用游戏循环重演挡拆、篮板出球和底角停滞。
const assert = require('node:assert/strict'), fs = require('node:fs');
const { load } = require('./replay-record.cjs');
const dt = 1 / 60;
let seed = 23;
const P = load(null, () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
const { game, T3 } = P, A = game.t5, G = game.G, T = T3.T;
const cfg = process.argv[2];
if (cfg) P.TUNE.load(JSON.parse(fs.readFileSync(cfg, 'utf8').replace(/^\uFEFF/, '')));
const measure = process.env.PH_FLOOR_MEASURE === '1';
const check = (x, msg) => { if (!measure) assert(x, msg); };
const setup = (who, spots, people, clear = false, keys = ['booker', 'jjj', 'bwallace', 'white', 'zion', 'kessler']) => {
  seed = 23; game.seed(23);
  T3.start({ slots: keys.map((arch, i) => ({ arch, role: people.includes(i) ? 'human' : 'cpu' })), replay: false, target: 21, clock: 24, local: people[0] });
  const off = who < 3 ? 0 : 1;
  Object.assign(G, { time: 10, phase: 'live', intro: null, off, needClear: clear, tape: null, shotClock: 20 });
  Object.assign(T, { acquired: 8, nextPick: Infinity, nextPass: 0, defTeam: 1 - off, swap: null, switchAt: 0, cover: null, show: null });
  const M = G.players;
  M.forEach((p, i) => {
    const [x, y, vx = 0, vy = 0, stun = 0] = spots[i];
    Object.assign(p, { x, y, vx, vy, speed: Math.hypot(vx, vy), z: 0, vz: 0, stun, action: null, hasBall: i === who, cutUntil: 0 });
    p.ai.t = 0;
  });
  T.marks = new Map([0, 1, 2].map(i => [M[i + (1 - off) * 3], M[i + off * 3]]));
  Object.assign(G.ball, { state: 'held', holder: who, dead: false, wasShot: false, shot: null, x: M[who].x, y: M[who].y, z: 1.15 });
  return M;
};
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const tick = (inputs = {}) => T3.tick(dt, inputs);
{
  // 2.567 秒：大本站定，怀特已硬直，布克跑向右肘，凯斯勒仍在掩护人后面。
  const [b, , s, d, , k] = setup(0, [
    [1.432, 5.155, 6.084, 2.409], [-5.956, 7.312], [0.99, 6.544],
    [0.361, 6.049, 0, 0, 0.3], [-5.291, 8.536], [0.979, 7.809]
  ], [0, 1, 4]);
  s.screen3 = true;
  T.pick = { h: b, s, d, side: 1, phase: 'set', at: 9.8, planted: { x: s.x, y: s.y }, hit: true, release: 10.23 };
  const run = { ...A.zeroInp(), mx: 0.81, my: 0.58 };
  let reaction, min = 9;
  for (let i = 0; i < 28; i++) {
    tick({ 0: i < 22 ? run : A.zeroInp() });
    if (T.show?.d === k && reaction == null) reaction = i + 1;
    if (i >= 10) min = Math.min(min, gap(k, b));
  }
  console.log('Opening coverage:', { reaction, switch: k.opp === b, gap: +min.toFixed(2) });
  check(reaction != null && reaction <= 5, '凯斯勒在离手前上提接持球人');
  check(k.opp === b && d.opp === s && T.marks.get(d) === b, '换完后两人各管一人，并保留原始对位');
  check(min < 2.35, '大个到得了投手的干扰距离');
}
{
  // 另一种读法：还没挡实，领防在追，凯斯勒只能短延误，不硬把空顺下交给远端后卫。
  const [b, , s, d, , k] = setup(0, [[1, 6.6, 3.9, 2], [-6, 7], [0.3, 7.0], [0.1, 6.8], [-6, 9], [1.35, 8.2]], [0, 1, 3, 4]);
  s.screen3 = true;
  T.pick = { h: b, s, d, side: 1, phase: 'set', at: 9.9, planted: { x: s.x, y: s.y } };
  tick({ 0: { ...A.zeroInp(), mx: 0.85, my: 0.50 } });
  check(T.show?.d === k && !T.show.swap && T.marks.get(d) === b, '领防未被挡死时只短延误，原对位仍在');
}
{
  // 1:14.50：布克拿过后场板，小贾还没到三分线，在球起飞时往左往外跑。
  const [b, j] = setup(0, [
    [0.143, 12.152, -2.949, -0.31], [-5.475, 10.667, -3.618, 3.162],
    [3.204, 9.585, 2.07, 0.667, 0.17], [0.929, 12.418, -2.748, 0.475], [-4.176, 9.618, -1.641, 4.776], [3.208, 8.785, -0.785, 0.534]
  ], [0, 2, 3, 4, 5], true);
  tick({ 0: { ...A.zeroInp(), mx: -1, pass: true } });
  check(T.pass?.to === j, '摇杆仍指向小贾');
  let recv, clearAt;
  for (let i = 1; i <= 100; i++) {
    tick();
    if (!recv && T3.holder() === j) recv = { x: j.x, y: j.y, fromRim: game.distHoop(j), clear: !G.needClear };
    if (recv && !G.needClear) { clearAt = i * dt; break; }
  }
  console.log('Rebound outlet:', { recv, clearAt });
  check(recv && recv.fromRim > 6.5, '接球前继续往外打开，不折回去迎球');
  check(clearAt != null && clearAt < 1.0, '不晚于接球后第一步出线');
}
{
  // 正常接球：本来在三分线外沿侧翼跑，不应由接球改成向内切；人控目标仍由原按键决定。
  const [b, j] = setup(0, [[0, 6], [-5.54, 7.1, -0.2, 2.6], [4, 9], [1, 10], [-2, 8], [5, 10]], [0, 2, 3, 4, 5]);
  j.m3 = { m: 'move' };
  j.o3 = { spot: { x: -6.93, y: 11.92 }, seen: G.time };
  tick({ 0: { ...A.zeroInp(), mx: -1, pass: true } });
  let recv;
  for (let i = 0; i < 70; i++) { tick(); if (T3.holder() === j) { recv = { x: j.x, y: j.y }; break; } }
  console.log('Shooter catch:', recv, recv && game.isThree(recv.x, recv.y));
  check(recv && recv.y > 7.8 && game.isThree(recv.x, recv.y), '跑位射手保持三分线外的既定接应路线');
}
{
  // 2:31.67：锡安已经接到怀特的底角回传，球权仍未出线，凯斯勒站在弱侧。
  const [, , , d, z, k] = setup(4, [
    [3.514, 10.837], [4.939, 12.292, -6.626, -1.164], [-4.119, 8.717, 1.648, 0.682],
    [6.76, 11.336, 1.26, 3.78], [5.928, 11.697, -4.174, -1.788], [-5.698, 7.216]
  ], [0, 2], true);
  z.m3 = { on: true, m: 'rim' }; d.m3 = { on: false, m: 'spot' }; k.m3 = { on: false, m: 'spot' };
  Object.assign(T, { lastPass: { at: 10, from: d, to: z }, acquired: 10, nextPass: 10.1 });
  let last, repeats = 0, left, clearAt;
  for (let i = 0; i < 240; i++) {
    tick();
    const S = T.pass, h = T3.holder();
    if (S && S !== last && [d, z].includes(S.from) && [d, z].includes(S.to) && S.from.y > 9.5 && S.to.y > 9.5) repeats++;
    if (!left && (S?.to === k || h && h.tm === k.tm && (h.y < 9.1 || Math.abs(h.x) < 4.4) || G.ball.state === 'shot')) left = i * dt;
    if (clearAt == null && !G.needClear && G.off === k.tm) clearAt = i * dt;
    last = T.pass;
  }
  console.log('Corner escape:', { repeats, left, clearAt });
  check(repeats <= 1 && left != null && left < 2.6 && clearAt != null && clearAt < 2, '结束底角回传并真正出线');
}
for (const sign of [-1, 1]) {
  const [h, , s, d] = setup(0, [[0, 5.15], [-6, 9], [0, 7.0], [sign * 1.38, 7.8], [-4.9, 11], [5.7, 11]], [1, 3, 4, 5],
    false, ['nash', 'jjj', 'bwallace', 'white', 'zion', 'kessler']);
  h.m3 = { on: true, m: 'pnr' }; s.screen3 = true;
  const pick = T.pick = { h, s, d, side: sign, phase: 'set', at: 9.99, planted: { x: s.x, y: s.y } };
  tick();
  const first = pick.read?.side;
  Object.assign(d, { x: -sign * 1.12, y: 6.15, vx: 0, vy: 0 });
  const decisions = [];
  for (let i = 0; i < 28 && T.pick === pick; i++) { tick(); const side = pick.read?.side; if (decisions.at(-1) !== side) decisions.push(side); }
  console.log('Moving pick help:', { blocked: sign, first, decisions });
  check(first === -sign && decisions.includes(sign), '左右镜像时先选空档，防守横移堵上后改走另一侧');
  check(decisions.length <= 2, '不能毫无进展地来回反复变向');
}
if (!measure) console.log('PASS: 3V3 挡拆上提/换防，接球保留跑位和出线方向，底角重组，挡拆左右读空档。');
