// 布置一次真人大本给电脑纳什的高位挡拆。只按掩护和移动键，不指定传球目标、不直接给球权。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { load } = require('./replay-record.cjs');
let seed = 61;
const { game, T3, TUNE } = load(null, () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
const profile = process.argv.indexOf('--profile');
if (profile >= 0) TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile + 1], 'utf8').replace(/^\uFEFF/, '')));
const { G, t5: A } = game, T = T3.T, dt = 1 / 60, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function laneDistance(h, s, d) {
  const dx = s.x - h.x, dy = s.y - h.y, t = ((d.x - h.x) * dx + (d.y - h.y) * dy) / (dx * dx + dy * dy || 1);
  return t > 0.15 && t < 0.92 ? Math.hypot(d.x - h.x - dx * t, d.y - h.y - dy * t) : Infinity;
}
function run(decision) {
  T3.stop(); seed = 61; game.seed(seed);
  T3.start({ slots: ['nash', 'bwallace', 'jjj', 'white', 'kessler', 'zion'].map((arch, i) =>
    ({ arch, role: i === 0 || i === 3 ? 'cpu' : 'human' })), local: 1, clock: 24, replay: false, fouls: false });
  Object.assign(G, { time: 30, phase: 'live', intro: null, tape: null, off: 0, needClear: false, shotClock: 17 });
  Object.assign(T, { nextPick: Infinity, nextPass: G.time, acquired: G.time - 1 });
  const [h, s, weak, d, big, help] = G.players;
  const spots = [[0, 4.75], [0.82, 6.25], [-6.7, 9.3], [0.05, 6.25], [0.5, 9.0], [-5.8, 9.4]];
  G.players.forEach((p, i) => Object.assign(p, { x: spots[i][0], y: spots[i][1], vx: 0, vy: 0, z: 0, vz: 0,
    speed: 0, action: null, hasBall: p === h, stun: 0, cd: 0, post: false, gather: false }));
  T.marks = new Map([[d, h], [big, s], [help, weak]]);
  Object.assign(G.ball, { state: 'held', holder: h.id, x: h.x, y: h.y, z: 1, dead: false, wasShot: false });
  const tick = (rollInput, shade) => T3.tick(dt, { 1: { ...A.zeroInp(), ...rollInput }, 5: { ...A.zeroInp(), ...shade } });
  let passed = false;
  for (let i = 0; i < 90 && h.hasBall; i++) {
    tick({ screen: true });
    if (T.pick?.hit && T.pick.s === s && h.y >= s.y && dist(h, s) < 1.25) { passed = true; break; }
  }
  assert(passed && h.hasBall, '真人按住掩护、怀特被实挡，纳什贴着大本经过');
  // 凯斯勒扑向球，怀特被留在原掩护点。封线对照另用锡安从弱侧缩进来护住口袋传球。
  Object.assign(big, { x: h.x + 0.7, y: h.y + 0.9, vx: 0, vy: 0 });
  Object.assign(d, { ctrl: 'p1', x: s.x - 0.29, y: s.y - 0.83, vx: 0, vy: 0 });
  // 空篮对照先由弱侧保护口袋线，避免顺下人刚启动就已接球。
  if (decision === 'deny' || decision === 'rim') Object.assign(help, { x: s.x - 0.65, y: s.y + 1.5, vx: 0, vy: 0 });
  T.nextPass = G.time + 1.15;   // 隔离普通空位传球：这一秒只观察挡拆制造的短传窗口
  h.m3 = { on: true, m: 'pnr' };
  const start = game.distHoop(s);
  let tagged = false, sealed = false, rimWindow = false, first, madeRoom = 0;
  for (let i = 0; i < (decision === 'rim' ? 130 : 60) && h.hasBall; i++) {
    if (decision === 'rim' && !rimWindow && tagged && madeRoom > 1.8) {
      // 在同一真实顺下窗口重建另一种防守落位：纳什已突到禁区右侧；怀特贴在后方，凯斯勒没有守住篮筐。
      Object.assign(h, { x: 1.45, y: 10.20, vx: -1.4, vy: 3.9, speed: Math.hypot(1.4, 3.9), face: 2, stun: 0, cd: 0 });
      Object.assign(G.ball, { x: h.x, y: h.y, z: 1 });
      Object.assign(d, { x: h.x + 0.48, y: h.y - 0.79, vx: 0, vy: 0 });
      Object.assign(big, { x: 5, y: 8, vx: 0, vy: 0 });
      Object.assign(help, { x: -5.8, y: 9.4, vx: 0, vy: 0 });
      const front = q => (q.x - h.x) * (A.HOOP.x - h.x) + (q.y - h.y) * (A.HOOP.y - h.y);
      assert(dist(h, d) < 1.2 && [d, big, help].every(q => front(q) < 0 || laneDistance(h, A.HOOP, q) > 2));
      assert(dist(h, s) > 1.5 && game.distHoop(s) < 4.7 && s.vy > 1.35 && laneDistance(h, s, d) > 0.7,
        '顺下仍是真实可传的第二选择，而非接应人落后太远或线路被封');
      rimWindow = true;
    }
    const move = decision === 'stay' ? {} : { mx: -0.28, my: 0.96, sprint: true };
    const dx = (h.x + s.x) / 2 - help.x, dy = (h.y + s.y) / 2 - help.y, len = Math.max(0.75, Math.hypot(dx, dy));
    const pressure = Math.min(...[d, big, help].map(q => dist(h, q)));
    const lane = Math.min(...[d, big, help].map(q => laneDistance(h, s, q)));
    tick(move, decision === 'deny' || (decision === 'rim' && !rimWindow) ? { mx: dx / len, my: dy / len, sprint: true } : {});
    tagged ||= T.manualRoll?.s === s && T.manualRoll?.h === h;
    madeRoom = Math.max(madeRoom, start - game.distHoop(s));
    if (lane < 0.67 && dist(h, s) > 1.15) sealed = true;
    if (T.pass) { first = { pass: T.pass, frame: i + 1, pressure, lane }; break; }
  }
  assert(tagged, '松开掩护键后识别真实的手动顺下机会');
  if (decision === 'roll') {
    assert(first && first.pass.from === h && first.pass.to === s, '持球人受压且传球线干净，主动喂给真正顺下的大本');
    assert(first.pressure < 1.9 && first.lane >= 0.67 && madeRoom > 0.5 && dist(h, s) < 6, '是在已经往筐下跑、能送到的短传窗口出球');
    assert.equal(first.pass.kind, 'bounce', '封住持球路线时用近距离击地传球');
    assert.equal(G.ball.state, 'pass');
    for (let i = 0; i < 90 && G.ball.state === 'pass'; i++) tick({});
    assert(T3.holder() === s && T.lastPass?.from === h && T.lastPass?.to === s, '通过实际传球飞行、接稳并在原接球人手里');
    console.log('PASS: 真人顺下 %s 米，CPU 在第 %d 帧给到短传，实际接稳。', madeRoom.toFixed(2), first.frame);
  } else if (decision === 'rim') {
    assert(rimWindow && !first, '前面无人时纳什保留自己的近筐终结');
    assert.equal(G.ball.state, 'shot');
    assert.equal(G.ball.shot?.kind, 'lay');
    assert.equal(G.ball.shot?.shooter, h.id, '必须真实上篮离手，不能只停在上篮起手');
    console.log('PASS: 真人仍在顺下，领防已在纳什身后；纳什自己上篮，球已离手。');
  } else {
    if (decision === 'stay') assert(madeRoom < 0.55, '站住时没有伪造顺下位移');
    else assert(sealed && madeRoom > 0.3, '玩家确实启动，第三名防守人实际占住传球线');
    assert(!first || first.pass.to !== s, '不因按过、松开 B 就强传给掩护人：' + decision);
    console.log('PASS: %s，未强传给真人。', decision === 'stay' ? '松 B 留在高位' : '顺下但口袋传球线被占');
  }
}
for (const k of ['roll', 'stay', 'deny', 'rim']) run(k);
