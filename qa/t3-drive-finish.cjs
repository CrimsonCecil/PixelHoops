// 12-03 12:59 谢德等 3V3：用传球前一帧的六人站位 / 速度重建机会，只统计实际出球、出手或失去球权。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const arg = (k, fallback) => { const i = process.argv.indexOf('--' + k); return i < 0 ? fallback : process.argv[i + 1]; };
const root = arg('root', path.join(__dirname, '..')), profile = arg('profile'), samples = +arg('samples', 24);
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {} }); ctx.window = ctx;
for (const n of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team5', 'team3'])
  vm.runInContext(fs.readFileSync(path.join(root, 'js', n + '.js'), 'utf8'), ctx, { filename: n + '.js' });
if (profile) ctx.PH.TUNE.load(JSON.parse(fs.readFileSync(profile, 'utf8')));
const gm = ctx.PH.game, G = gm.G, A = gm.t5, T3 = ctx.PH.T3, T = T3.T, dt = 1 / 60;
const slots = ['shead', 'pgeorge', 'mobley', 'merrill', 'graves', 'landale'];
// 每行 x, y, vx, vy；录像不存 AI 模式、按键和随机数。谢德取 1:50.40，格雷夫斯取 0:09.57。
const run = [[-1.355, 6.532, 2.798, 7.045], [-3.606, 6.9, 0, 0], [5.783, 7.209, 0, 0],
  [-3.624, 7.696, 0.625, -0.435], [-3.042, 8.246, 0.461, 0.102], [4.97, 8.344, 0, 0]];
const air = [[-3.365, 10.22, -0.257, -0.058], [-3.804, 9.337, 3.491, 4.936], [5.009, 8.669, -3.428, 1.798],
  [-5.736, 8.927, -4.775, -0.662], [-3.64, 10.99, 5.788, 3.734], [5.925, 7.319, 0, 0]];
function place(p, row) {
  const [x, y, vx, vy] = row;
  Object.assign(p, { x, y, vx, vy, speed: Math.hypot(vx, vy) });
  if (p.speed) p.face = Math.atan2(vy, vx);
}
function trial(scene, seed) {
  T3.stop(); gm.seed(seed * 7919 + 13);
  vm.runInContext('var sr = ' + seed + '; Math.random = () => ((sr = (Math.imul(sr, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  const airborne = ['trail', 'front', 'chase'].includes(scene), id = airborne ? 4 : 0, pos = airborne ? air : run;
  T3.start({ slots: slots.map((arch, i) => ({ arch, role: i === id && scene !== 'human' ? 'cpu' : 'human' })), clock: 24, target: 21, replay: false });
  for (let n = 0; n < 150 && G.phase === 'check'; n++) T3.tick(dt, {});
  G.time += 3;
  const P = G.players, h = P[id], mate = P[airborne ? 3 : 2];
  for (let i = 0; i < P.length; i++) { place(P[i], pos[i]); Object.assign(P[i], { action: null, stun: 0, cd: 0, z: 0, vz: 0, hasBall: false }); }
  Object.assign(G.ball, { state: 'loose', holder: -1, x: h.x, y: h.y, z: 1, dead: false, wasShot: false });
  A.pickup(h); G.needClear = scene === 'clear';
  Object.assign(T, { nextPass: 0, acquired: G.time - 2, nextPick: G.time + 99 });
  if (airborne) {
    // 用真正的上篮起步到分球窗口，再摆回录像那帧；避免凭空构造一个缺字段的上篮动作。
    for (const q of P) if (q.tm !== h.tm) place(q, [5, 4, 0, 0]);
    assert(gm._dbg.startFinish(h, { ...A.zeroInp(), mx: 0.92, my: 0.39 }, 'lay', 'a1'));
    for (let n = 0; n < 100 && h.action?.inSteps; n++) T3.tick(dt, {});
    assert(h.action?.type === 'layup' && !h.action.inSteps && !h.action.released);
    P.forEach((p, i) => place(p, pos[i]));
    if (scene === 'front') { place(P[0], [h.x + 0.98, h.y + 0.38, 0, 0]); place(P[1], [h.x + 0.75, h.y + 0.68, 0, 0]); }
    if (scene === 'chase') { P[1].action = { type: 'block', chase: true, t: 0, zmax: 1, rel: 'back' }; P[1].z = 0.4; }
  } else {
    // 同一个组织者已经读到空位队友；只变冲筐路线。其余五人保留第一帧的速度，随后不输入。
    h.m3 = { m: 'org', on: true }; T.orgSee = { p: mate, at: G.time - 1 };
    if (['ahead', 'closing', 'request', 'clear'].includes(scene)) {
      place(mate, [6.85, 11.8, 0, 0]); place(P[5], [3.7, 7.9, 0, 0]);
    }
    if (scene === 'ahead') place(P[4], [h.x + 0.32, h.y + 1, 0, 0]);
    if (scene === 'closing') place(P[4], [h.x + 2.45, h.y + 2.45, -6, 0]);
    if (scene === 'request') T.request = { h, p: mate, until: G.time + 0.7 };
  }
  Object.assign(G.ball, { x: h.x, y: h.y });
  const firstShot = G.lastShot;
  for (let n = 0; n < 120; n++) {
    T3.tick(dt, {});
    if (T.pass?.from === h) return 'pass';
    if (G.lastShot && G.lastShot !== firstShot && G.lastShot.who === h.id) return G.lastShot.zone === 'lay' ? 'finish' : 'jumper';
    if (!h.hasBall || G.phase !== 'live') return 'lost';
  }
  return 'held';
}
const results = {};
for (const scene of ['run', 'trail', 'ahead', 'closing', 'front', 'chase', 'clear', 'human', 'request']) {
  const counts = results[scene] = { pass: 0, finish: 0, jumper: 0, lost: 0, held: 0 };
  for (let i = 1; i <= samples; i++) counts[trial(scene, i)]++;
}
console.table(results);
if (!process.argv.includes('--report')) {
  for (const s of [results.run, results.trail]) assert(!s.pass && s.finish >= samples * 0.85, '身前无人则完成篮下出手，侧后追防不取消上篮');
  assert(results.ahead.pass >= samples * 0.75 && results.closing.pass >= samples * 0.75, '站在正面或正在横切进路线的协防仍可制造分球');
  assert(results.front.pass >= samples * 0.35 && results.chase.pass > 0, '正面包夹、已贴近的真实追帽仍可触发空中分球');
  assert(!results.clear.finish && !results.clear.jumper && results.human.held === samples && results.request.pass === samples, '先出线、真人持球和显式要球不受影响');
}
