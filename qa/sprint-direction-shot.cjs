// 加速 + 投篮：从键盘 / 手柄经过各模式真实输入，检查动作、蓄力和松手。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dt = 1 / 60;
const modules = ['tune', 'render', 'input', 'roster', 'measurements', 'r2k', 'r5', 'game', 'b5', 'team5', 'team3'];
const scripts = modules.map(n => new vm.Script(fs.readFileSync(path.join(__dirname, '../js', n + '.js'), 'utf8'), { filename: n + '.js' }));
const profile = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : {};

function court(mode, device) {
  const events = {};
  const pad = { index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {}, addEventListener(k, f) { events[k] = f; },
    navigator: { getGamepads: () => device === 'pad' ? [pad] : [] } });
  ctx.window = ctx;
  for (const s of scripts) s.runInContext(ctx);
  const { game, input, render, T3, T5, TUNE } = ctx.PH;
  TUNE.load(profile);
  game.seed(13);
  let p;
  if (mode === '3V3') {
    const slots = ['shead', 'pgeorge', 'mobley', 'merrill', 'graves', 'landale'].map((arch, i) => ({ arch, role: i === 1 ? 'human' : 'cpu' }));
    T3.start({ slots, local: 1, replay: false });
    p = game.G.players[1];
  } else if (mode === '5V5') {
    T5.start({ home: 'BOS', away: 'GSW', human: 0 });
    p = game.G.players.find(p => p.arch.key === 'pgeorge');
    assert(p, 'Paul George starts for Boston');
    T5.setCtl(p);
    Object.assign(T5.T, { phase: 'live', off: 0 });
  } else {
    game.newGame({ mode: 'cpu', arch0: 'pgeorge', arch1: 'joe' });
    p = game.G.players[0];
  }
  const G = game.G;
  Object.assign(G, { phase: 'live', intro: null, tips: null, needClear: false, off: p.tm ?? p.id });
  for (const d of G.players) if (d !== p) Object.assign(d, { x: -7, y: 2, hasBall: false, stun: 30 });
  Object.assign(G.ball, { state: 'held', holder: p.id, dead: false, wasShot: false });
  Object.assign(p, { hasBall: true, cd: 0, stun: 0, z: 0, vz: 0, action: null, stam: 100 });
  const keys = new Set();
  function controls(x, y, shoot, sprint) {
    if (mode === '5V5') { // 世界方向 → 当前镜头的移动方向，涵盖转播和 2K 镜头
      const r = T5.stick(1, 0), u = T5.stick(0, 1);
      [x, y] = [r.x * x + r.y * y, u.x * x + u.y * y];
    }
    if (device === 'pad') {
      pad.axes[0] = x; pad.axes[1] = -y; pad.buttons[2].pressed = shoot; pad.buttons[7].pressed = sprint;
    } else {
      const next = new Set([x > 0.5 && 'KeyD', x < -0.5 && 'KeyA', y > 0.5 && 'KeyW', y < -0.5 && 'KeyS', shoot && 'KeyJ', sprint && 'ShiftLeft'].filter(Boolean));
      for (const code of keys) if (!next.has(code)) { events.keyup({ code }); keys.delete(code); }
      for (const code of next) if (!keys.has(code)) { events.keydown({ code, preventDefault() {} }); keys.add(code); }
    }
  }
  function step() {
    if (mode === '3V3') {
      T3.tick(dt, { [p.id]: input.read3(p.hasBall || !!p.action, G.off === p.tm) }); input.endTick();
    } else if (mode === '5V5') T5.tick(dt);
    else game.tick(dt);
  }
  return { p, step, controls, hoop: render.HOOP, tune: TUNE };
}

const failures = [];
for (const mode of ['3V3', '1V1', '5V5']) for (const device of ['pad', 'keys']) {
  // 距离以米计；前、侧、后指相对篮筐的方向。近筐面框撤步是既有抛投入口，也要区分是否在加速。
  const cases = [
    ['右移', 5.5, 1, 0, 4.8, true, 'drift'], ['左移', 5.5, -1, 0, 4.8, true, 'drift'],
    ['后退', 5.5, 0, -1, 4.8, true, 'fade'], ['近筐拉后', 3.3, 0, -1, 4.8, true, 'fade'],
    ['外线横移', 8, 1, 0, 4.8, true, 'drift'], ['外线后退', 8, 0, -1, 4.8, true, 'fade'],
    ['向筐冲刺', 2.8, 0, 1, 5, true, 'finish'], ['乔治篮下回中且站扣不足', 0.8, 0, 0, 0, true, 'set'],
    ['普通定点', 5.5, 0, 0, 0, false, 'set'],
  ];
  for (const [label, d, x, y, speed, sprint, want] of cases) {
    const { p, controls, step, hoop } = court(mode, device);
    Object.assign(p, { x: hoop.x, y: hoop.y - d, vx: x * speed, vy: y * speed, speed, face: Math.PI / 2 });
    controls(x, y, false, sprint); step();
    controls(x, y, true, sprint); step();
    const a = p.action, result = a ? a.type === 'shot' ? a.v : a.type : 'none';
    const tag = mode + '/' + device + ' ' + label;
    if (want === 'finish' ? !['layup', 'dunk'].includes(result) : result !== want) {
      failures.push(tag + ': ' + result + ' (wanted ' + want + ')'); continue;
    }
    if (want !== 'drift' && want !== 'fade') continue;
    // 第一帧起手；按住投篮期间换方向、松加速，不能改招或提前变假投；松投篮才出手。
    controls(0, 1, true, true);
    for (let i = 0; i < 5; i++) step();
    controls(0, 1, true, false);
    for (let i = 0; i < 25; i++) step();
    assert.equal(p.action, a, tag + ' keeps the same action'); assert(!a.released, tag + ' holds the shot');
    assert(p.z > 0 && p.vx * x + p.vy * y > 0, tag + ' jumps in the requested direction');
    controls(0, 1, false, false);
    for (let i = 0; i < 20 && !a.released; i++) step();
    assert(a.released, tag + ' releases the jumper');
  }
}
assert.equal(failures.length, 0, failures.join('\n'));
console.log('PASS: Paul George sprint shots, rim finishes and ordinary jumpers via 1V1, 3V3 and 5V5 controls (keyboard and gamepad).');

// 惯性始终朝筐，只改变按 X 当帧的左摇杆；包含左右边界和调参后同一输入改招。
const aimKey = 'l1_layAimDeg';
function place(f, distance) {
  Object.assign(f.p, { x: f.hoop.x, y: f.hoop.y - distance, vx: 0, vy: 4.8, speed: 4.8, face: Math.PI / 2 });
}
for (const mode of ['3V3', '1V1', '5V5']) for (const sprint of [false, true]) {
  for (const [limit, angle, magnitude, finish] of [
    [null, -50, 1, true], [null, 50, 1, true], [null, -51, 1, false], [null, 51, 1, false],
    [30, 45, 1, false], [null, 45, 1, true], [0, 0, 1, true], [0, -1, 1, false],
    [90, 90, 1, true], [90, 91, 1, false], [null, 0, 0.29, false], [null, 0, 0, false],
  ]) {
    const f = court(mode, 'pad'); place(f, 2);
    if (limit == null) assert.equal(f.tune.get(aimKey), 50, 'default human layup half-angle');
    else f.tune.set(aimKey, limit);
    const rad = angle * Math.PI / 180;
    f.controls(magnitude * Math.sin(rad), magnitude * Math.cos(rad), true, sprint); f.step();
    assert(finish ? ['layup', 'dunk'].includes(f.p.action?.type) : f.p.action?.type === 'shot',
      mode + ' RT=' + sprint + ' limit=' + f.tune.get(aimKey) + ' stick=' + angle + ' strength=' + magnitude + ': ' + f.p.action?.type);
    assert(!f.p.finQ, 'no delayed finish hiding behind the shot');
  }
}

// 3V3 谢德等 12-03 12:59 (3)，3:58.733 最后一帧跑动。录像没有原始摇杆；
// 在同一站位分别模拟沿跑动方向推杆（约 80°）与直接推向篮筐。
for (const atRim of [false, true]) {
  const f = court('3V3', 'pad'), p = f.p;
  Object.assign(p, { x: 4.687, y: 10.109, vx: 1.791, vy: 6.127, speed: Math.hypot(1.791, 6.127), face: 1.279 });
  const x = atRim ? f.hoop.x - p.x : p.vx, y = atRim ? f.hoop.y - p.y : p.vy, l = Math.hypot(x, y);
  f.controls(x / l, y / l, true, true); f.step();
  if (atRim) assert(['layup', 'dunk'].includes(p.action?.type) || p.finQ, 'aiming at the rim still requests a finish');
  else assert.equal(p.action?.v, 'drift', 'moving across the basket gives George a drifting jumper');
}

// 硬直结束前换向，执行的是按投篮时的方向。
for (const toward of [false, true]) {
  const f = court('3V3', 'pad'); place(f, 1.8); f.p.stun = 2.5 * dt;
  f.controls(toward ? 0 : 1, toward ? 1 : 0, true, false); f.step();
  assert.equal(f.p.ib?.k, 'a1');
  f.controls(toward ? 1 : 0, toward ? 0 : 1, true, false);
  for (let i = 0; i < 5 && !f.p.action; i++) f.step();
  assert.equal(f.p.action?.type, toward ? 'layup' : 'shot');
}
console.log('PASS: stick-angle boundaries, live tuning, recorded George geometry and buffered shot direction.');

// 等待起跳时把杆换到另一边，验证静止侧蹬、横跑漂移锁住同一个按投方向；读实际的离地点和落地点。
function sideShot(mode, device, x, speed, held = 0, expected = 'drift') {
  const f = court(mode, device), p = f.p;
  Object.assign(p, { x: 0, y: f.hoop.y - 5.5, vx: speed, vy: 0, speed: Math.abs(speed), face: Math.PI / 2 });
  f.controls(x, 0, false, false);
  for (let i = 0; i < held; i++) f.step();
  f.controls(x, 0, true, false); f.step(); const a = p.action;
  assert.equal(a?.v, expected, mode + '/' + device + ' left stick at shot press');
  if (a.v !== 'drift') return;
  f.controls(-x, 0, true, false);
  for (let i = 0; i < 60 && !a.jumped; i++) f.step();
  assert(a.jumped && p.z > 0 && p.vx * x > 0, 'side plant launches in the requested direction');
  const start = p.x, dir = Math.sign(x), vx = p.vx;
  for (let i = 0; i < 60 && !a.released && a.t < a.ideal; i++) f.step();
  f.controls(0, 0, false, false);
  for (let i = 0; i < 70 && (!a.released || p.z > 0); i++) f.step();
  assert(a.released && p.z === 0 && (p.x - start) * dir > 0.45);
  return { d: (p.x - start) * dir, v: vx * dir };
}
for (const mode of ['3V3', '1V1', '5V5']) {
  const right = sideShot(mode, 'pad', 1, 0), left = sideShot(mode, 'pad', -1, 0);
  const running = sideShot(mode, 'pad', 1, 5);
  assert(Math.abs(right.d - left.d) < 0.05, mode + ' mirrored lateral shot');
  assert(running.d > right.d + 0.25, mode + ' a running drift covers more ground');
  sideShot(mode, 'keys', 1, 0, 2);
  sideShot(mode, 'pad', 0, 0, 0, 'set'); sideShot(mode, 'pad', 0.42, 0, 0, 'set');
  const reverse = sideShot(mode, 'pad', 1, -4.8);
  assert(Math.abs(right.v - reverse.v) < 0.05, mode + ' opposite momentum cannot increase drift');
  console.log('PASS: ' + mode + ' no-RT drifting shot — stand ' + right.d.toFixed(2) + ' m / run ' + running.d.toFixed(2) + ' m, left/right, reversal, neutral and weak input.');
}
{
  const f = court('3V3', 'pad');
  Object.assign(f.p, { x: 0, y: f.hoop.y - 3.3, vx: 0, vy: 0, speed: 0, face: Math.PI / 2 });
  f.controls(0.86, -0.50, true, false); f.step();
  assert.equal(f.p.action?.v, 'drift', 'a side-led diagonal must not turn into a near-rim floater');
}
