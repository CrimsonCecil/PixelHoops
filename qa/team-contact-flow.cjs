// 同一球员、同一碰撞，比较能力减免开关前后的跑动、传球以及防守收益。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { load } = require('./replay-record.cjs');
const dt = 1 / 60, profile = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : {};
const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
let rng = 7;
const PH = load(pad, () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 2 ** 32));
const { game, T3, T5, TUNE } = PH, { G, t5: A, K } = game;
const disable = { l1_bdFlowCut: 0, l1_bdFlowRoll: 0, l1_bdFlowPass: 0 };
const near = (x, y, msg) => assert(Math.abs(x - y) < 1e-8, msg + ': ' + x + ' / ' + y);

function stage({ mode = 't3', key, role, on = true, headOn = false, heavy = false, seed = 7 }) {
  const pass = role === 'pass', cpu = role === 'roll' || role === 'pop' || role === 'cpuCut';
  TUNE.load({ ...profile, ...(on ? {} : disable) });
  game.seed(seed); rng = seed;
  pad.axes.fill(0); pad.buttons.forEach(b => b.pressed = false); PH.input.endTick();
  let p, h, d, to;
  if (mode === 't3') {
    T3.start({ slots: ['beal', key, 'risacher', 'hayes', 'mara', 'fox'].map((arch, i) => ({ arch, role: i === 1 && cpu ? 'cpu' : 'human' })),
      local: pass ? 1 : 0, clock: 0, replay: false });
    [h, p, to, d] = G.players;
    Object.assign(T3.T, { acquired: 9.5, nextPick: Infinity, callAt: 10, defTeam: 0, switchAt: Infinity });
  } else {
    // 随名单更新使用受测球员的现队，保留同一位球员、同一组攻防输入。
    T5.start({ home: game.ARCH[key].team, away: 'GSW', human: 0 });
    p = T5.T.tm[0].on.find(q => q.arch.key === key);
    assert(p, key + ': 5V5 starter');
    [h, to] = T5.T.tm[0].on.filter(q => q !== p);
    d = T5.T.tm[1].on[0];
    T5.setCtl(pass ? p : h);
    Object.assign(T5.T, { phase: 'live', time: 10, phaseT: 1, trans: false, gclock: 150, sclock: 20 });
  }
  Object.assign(G, { time: 10, phase: 'live', intro: null, off: 0, needClear: false, bumpT: -99, pushT: -99 });
  G.players.forEach((q, i) => Object.assign(q, { x: (i % 2 ? 1 : -1) * (4.7 + 0.5 * (i % 3)), y: 1 + 2 * Math.floor(i / 2),
    z: 0, vx: 0, vy: 0, vz: 0, stun: 0, cd: 0, stam: 100, action: null, hasBall: q === (pass ? p : h), face: Math.PI / 2 }));
  Object.assign(h, { x: -2.4, y: 4 });
  Object.assign(to, { x: -4.5, y: 7.1 });
  Object.assign(p, { x: 0, y: 7, vy: role === 'manualRoll' ? 0 : 4.2 });
  const r = K.bdR + 0.025;
  Object.assign(d, headOn ? { x: 0, y: p.y + r, vx: 0, vy: -3.1 } :
    { x: r, y: p.y + p.vy * dt, vx: -4.45, vy: 0 });
  d.h = heavy ? 2.18 : p.h;
  d.r = { ...d.r, bw: heavy ? 1.9 : p.r.bw, str: heavy ? 0.99 : p.r.str, badges: heavy ? ['bully'] : p.r.badges };
  const owner = pass ? p : h;
  Object.assign(G.ball, { state: 'held', holder: owner.id, dead: false, wasShot: false, x: owner.x, y: owner.y, z: 1.15 });
  if (mode === 't3') {
    if (role === 'roll' || role === 'pop' || role === 'manualRoll') {
      T3.T.pick = { s: p, h, d, pop: role === 'pop', side: 1, phase: role === 'manualRoll' ? 'set' : 'roll',
        hit: true, at: 9.5, until: 12, spot: role === 'pop' ? { x: 6.55, y: 8.95 } : { x: 0, y: 11.3 } };
      p.screen3 = role === 'manualRoll';
    } else if (role === 'cpuCut') {
      p.m3 = { m: 'cut', on: false, at: 9 };
      p.cutUntil = 12;
    }
  } else if (role === 'cpuCut') {
    p.f5.cut = { tx: 0.9, ty: 11.4, until: 12 };
    T5.T.plUsed = true;
  } else if (!pass) {
    T5.T.pick = { s: p, h, ph: 'roll', t0: 9.5, side: -1, pop: role === 'pop' };
    if (role === 'receiveRoll') {
      assert(T5.doPass(h, p, 'chest') && T5.T.ctl === p, '传球后实际切换到顺下接球人');
      const x = T5.stick(1, 0).y, y = T5.stick(0, 1).y;
      if (Math.abs(x) > 0.5) pad.axes[0] = Math.sign(x);
      else pad.axes[1] = -Math.sign(y);
    }
  }

  const sample = () => { const o = PH.input.read3(p.hasBall, G.off === p.tm); PH.input.endTick(); return o; };
  const tick = (o = {}) => {
    if (mode === 't5') T5.tick(dt);
    else T3.tick(dt, { [p.id]: { ...sample(), ...o } });
  };
  const run = role === 'manualRoll' ? { mx: 0, my: 1 } : role === 'cut' ? { cut: true } :
    role === 'ordinary' ? { mx: 0, my: 1 } : {};
  // 5V5 传球的对照用同一组入射速度。之后由真实按键、传球缓冲与队伍推进完成。
  if (mode === 't5' && pass) A.step(G.players.map(() => A.zeroInp()), dt);
  else tick(run);
  assert(G.bumpT > 10, mode + '/' + role + '/' + key + ': 必须发生实际碰撞');
  assert(p.stun > 0, mode + '/' + role + '/' + key + ': 碰撞后有硬直');
  const impact = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, stam: p.stam, dx: d.x, dy: d.y, dvx: d.vx, dvy: d.vy, ds: d.stam };
  const stun = p.stun;
  const separate = () => Object.assign(d, { x: 6.9, y: 1, vx: 0, vy: 0, stun: 3 });
  return { p, h, d, to, stun, impact, run, tick, separate };
}

function runner(o) {
  const f = stage(o);
  f.separate();
  let resume = 0;
  while (f.p.stun > 0 && resume < 100) { f.tick(f.run); resume++; }
  assert(resume < 100, '能恢复跑动');
  for (let n = resume; n < 24; n++) f.tick(f.run);
  return { impact: f.impact, stun: f.stun, resume, advance: f.p.y - f.impact.y };
}
for (const [mode, key, role, promoted] of [
  ['t3', 'amen', 'cut', true], ['t3', 'amen', 'cpuCut', true], ['t3', 'dwade', 'cut', false], ['t3', 'gobert', 'cut', false],
  ['t3', 'gobert', 'roll', true], ['t3', 'gordon', 'manualRoll', true], ['t3', 'amen', 'ordinary', false],
  ['t3', 'gordon', 'pop', false], ['t5', 'gordon', 'cpuCut', true], ['t5', 'gordon', 'roll', true],
  ['t5', 'gordon', 'receiveRoll', true], ['t5', 'gordon', 'pop', false],
]) {
  const args = { mode, key, role }, base = runner({ ...args, on: false }), next = runner(args), tag = [mode, key, role].join('/');
  assert.deepEqual(next.impact, base.impact, tag + ': 同档碰撞的力度、卡位和体力相同');
  if (promoted) {
    assert(next.stun < base.stun && next.resume < base.resume && next.advance > base.advance, tag + ': 更早恢复并实际续跑');
    console.log(tag + ': 恢复 ' + base.resume + ' → ' + next.resume + ' 帧');
  } else assert.deepEqual(next, base, tag + ': 没有该项减免');
}
// 球员库调整后 1 和 7 都命中撞倒。两组都保留，再用同一站位的种子 10 覆盖撞开。
for (const [edge,tier] of [[{ headOn: true, seed: 1 },0], [{ heavy: true, seed: 1 },3], [{ heavy: true },3], [{ heavy: true, seed: 10 },2]]) {
  const args = { key: 'amen', role: 'cut', ...edge };
  const base = runner({ ...args, on: false });
  near(base.stun, K['bdK'+tier+'T'], '命中指定的对抗档位');
  assert.deepEqual(runner(args), base, '正面卡位、撞开和撞倒不变');
}

function queued(o, loss = false) {
  const f = stage({ ...o, role: 'pass' });
  f.separate();
  const team = o.mode === 't5' ? T5.T : T3.T;
  const q = () => team.passQueue || team.qPass;
  const pass = () => team.pass || team.ps;
  const play = () => f.tick(o.mode === 't5' ? {} : { mx: -1 });
  pad.axes[0] = -1; pad.buttons[0].pressed = true;
  play();
  pad.buttons[0].pressed = false;
  assert(q() && !pass(), '硬直第一帧保留一次传球指令');
  if (loss) {
    f.p.hasBall = false; f.d.hasBall = true; G.off = 1;
    Object.assign(G.ball, { state: 'held', holder: f.d.id });
    for (let n = 0; n < 25; n++) play();
    assert(!q() && pass()?.from !== f.p, '丢失球权后不补出球');
    return;
  }
  const seen = new Set();
  let start = 0, release = 0, lock = 0;
  for (let n = 1; n <= 30; n++) {
    const stun = f.p.stun;
    play();
    const P = pass();
    if (P?.from !== f.p) continue;
    seen.add(P);
    if (!start) { start = n; lock = stun; }
    if (!release && P.t > 0) release = n;
  }
  assert.equal(seen.size, 1, '一次按键只传一次');
  assert(start > 0 && release >= start && !q(), '队列消耗一次并且传球离手');
  return { hit: f.stun, start, release, lock };
}
for (const [mode, good, weak] of [['t3', 'nash', 'dwade'], ['t5', 'jokic', 'gordon']]) {
  const args = { mode, key: good }, base = queued({ ...args, on: false }), next = queued(args);
  near(next.hit, base.hit, mode + ': 传球不缩短原硬直');
  assert(next.start < base.start && next.release < base.release && next.lock > (mode === 't5' ? 0.05 : 0), mode + ': 提前出球');
  assert.deepEqual(queued({ mode, key: weak }), queued({ mode, key: weak, on: false }), mode + ': 非传球专长仍等待');
  console.log(mode + '/' + good + ': 传球离手 ' + base.release + ' → ' + next.release + ' 帧');
}
for (const control of ['shoot', 'dribble']) {
  const f = stage({ key: 'nash', role: 'pass' });
  f.separate();
  for (let n = 0; n < 24 && !A.passRecoveryReady(f.p); n++) f.tick();
  assert(A.passRecoveryReady(f.p) && f.p.stun > dt, '现在能传球，硬直还没结束');
  if (control === 'shoot') pad.buttons[2].pressed = true;
  else pad.axes[2] = 1;
  f.tick();
  assert(f.p.hasBall && f.p.stun > 0 && !f.p.action, control + ': 轻碰期间仍不能投篮或过人');
}
{
  const f = stage({ key: 'nash', role: 'pass' });
  f.separate();
  // 另一种硬直覆盖轻碰后，不能沿用原来的出球许可。
  A.knock(f.p, 0, 1, 0, f.p.stun + dt, 'off');
  for (let n = 0; n < 30; n++) {
    if (f.p.stun > 0) assert(!A.passRecoveryReady(f.p), '普通硬直不开放传球窗口');
    f.tick();
  }
}
queued({ mode: 't3', key: 'nash' }, true);
queued({ mode: 't5', key: 'jokic' }, true);
console.log('PASS: 轻碰角色差异、原碰撞结果和传球缓冲。');
