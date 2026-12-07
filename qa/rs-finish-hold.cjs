// 右摇杆终结要推住：上篮 / 扣篮距离内快拨只出运球动作（防过人误触上篮），推住 rsFin 才出上篮 / 扣篮 / 抛投；
// 正后在抛投距离外不再落到欧洲步 / 普通上篮，出后撤步
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
// far-layup-c1.json 之后线上 C1 又放大了上篮圈和步幅（2026-12-02 读取），终结相关项按现行值测
const C1 = Object.assign({}, require('./far-layup-c1.json').data, {
  l1_layK: 1.51, l1_layMax: 2.4, l1_runV: 3.5, l1_stepBase: 0.8, l1_stepRun: 1.01, l1_layGlide: 1, l1_stepHeavy: 0.2,
  l1_dunkMax: 3.4, l1_dunkMin: 1.65, l1_dunkBase: 1.95, l1_dunkAth: 4, l1_step0: 0.9, l1_step1K: 1.1,
});

function fixture(mode, arch, c1) {
  const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
  const ctx = vm.createContext({ navigator: { getGamepads: () => [pad] }, performance: { now: () => 0 }, setTimeout() {}, addEventListener() {} });
  ctx.window = ctx;
  for (const name of ['tune', 'render', 'input', 'roster', 'r5', 'game', 'b5', 'team5', 'team3'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  const { game: gm, T3, TUNE, input } = ctx.PH;
  if (c1) TUNE.load(C1);
  gm.seed(7);
  if (mode === '3V3') T3.start({ slots: [arch, 'lebron', 'giannis', 'joe', 'kobe', 'shaq'].map((a, i) => ({ arch: a, role: i ? 'cpu' : 'human' })), local: 0, replay: false });
  else gm.newGame({ mode: 'cpu', arch0: arch, arch1: 'joe' });
  const G = gm.G, p = G.players[0];
  Object.assign(G, { phase: 'live', intro: null, needClear: false, off: p.tm ?? p.id });
  for (const o of G.players) if (o !== p) Object.assign(o, { hasBall: false, x: -7, y: 1, stun: 30 });
  const step = () => {
    if (mode === '3V3') { T3.tick(1 / 60, { 0: input.read3(true) }); input.endTick(); }
    else gm.tick(1 / 60);
  };
  return { gm, G, p, pad, step, TUNE, HOOP: ctx.PH.render.HOOP };
}

// 左摇杆一直朝筐跑；离筐 dF 时右摇杆推 0.6，推 hold 帧后松开，方向 [横, 前] 以篮筐为前；返回第一个动作
function flick(mode, { arch, c1 = true, dF, fwd, lat = 0, sprint = false, hold = 5, ang = 0.6, rsFin }) {
  const f = fixture(mode, arch, c1), { p, pad, HOOP, G } = f;
  if (rsFin != null) f.TUNE.set('l1_rsFin', rsFin);
  Object.assign(p, { x: HOOP.x + Math.sin(ang) * 9.5, y: HOOP.y - Math.cos(ang) * 9.5, hasBall: true, action: null, stun: 0, cd: 0, stam: 100, z: 0, vz: 0, vx: 0, vy: 0, speed: 0 });
  Object.assign(G.ball, { state: 'held', holder: p.id, dead: false, wasShot: false });
  const d = () => Math.hypot(p.x - HOOP.x, p.y - HOOP.y);
  let at = -1, dAt = 0;
  for (let i = 0; i < 400; i++) {
    const hx = (HOOP.x - p.x) / d(), hy = (HOOP.y - p.y) / d();
    pad.axes[0] = hx; pad.axes[1] = -hy;
    pad.buttons[7].pressed = sprint; pad.buttons[7].value = sprint ? 1 : 0;
    if (at < 0 && d() <= dF && !p.action) { at = i; dAt = d(); }
    let rx = 0, ry = 0;
    if (at >= 0 && i < at + hold) {
      const wx = fwd * hx + lat * -hy, wy = fwd * hy + lat * hx, l = Math.hypot(wx, wy);
      rx = wx / l * 0.6; ry = wy / l * 0.6;
    }
    pad.axes[2] = rx; pad.axes[3] = -ry;
    f.step();
    if (at >= 0 && p.action) return { type: p.action.type, kind: p.action.kind, v: p.action.v, d: dAt, f: i - at };
    if (at >= 0 && i > at + 40) break;
  }
  return { type: null, d: dAt };
}

const tag = (r) => r.type + ':' + (r.kind || r.v) + ' @' + r.d.toFixed(2) + 'm';
const DIRS = { back: [-1, 0], left: [0, 1], right: [0, -1], fwd: [1, 0], diagBack: [-0.6, 0.8] };
for (const mode of ['1V1', '3V3']) {
  for (const arch of ['jase', 'curry', 'drummond']) {
    // 快拨（5 帧 ≈ 0.08 秒）：终结距离内任何方向都只出运球动作，松手那一帧出招
    for (const dF of [6.4, 5, 3.5, 2.5]) for (const [k, [fwd, lat]] of Object.entries(DIRS)) for (const sprint of [false, true]) {
      const r = flick(mode, { arch, dF, fwd, lat, sprint });
      assert.equal(r.type, 'move', `${mode} ${arch} quick ${k} flick at ${dF}m sprint=${sprint} gave ${tag(r)}`);
      assert(r.f <= 6, `${mode} ${arch} quick ${k} flick fires on release (frame ${r.f})`);
    }
    // 正后推住：抛投距离外 = 后撤步之类的运球动作（不是上篮 / 扣篮）
    for (const dF of [7, 6.6, 6.4]) for (const sprint of [false, true]) {
      const r = flick(mode, { arch, dF, fwd: -1, sprint, hold: 16 });
      assert.equal(r.type, 'move', `${mode} ${arch} held pull-back at ${dF}m sprint=${sprint} gave ${tag(r)}`);
    }
    // 推住（16 帧）：照旧终结
    {
      const r = flick(mode, { arch, dF: 5, fwd: -1, hold: 16 });
      assert.equal(r.v, 'floater', `${mode} ${arch} held pull-back at 5m gave ${tag(r)}`);
    }
    for (const dF of [4.5, 3.5]) {
      const r = flick(mode, { arch, dF, fwd: 1, hold: 16 });
      assert.equal(r.type, 'layup', `${mode} ${arch} held forward at ${dF}m gave ${tag(r)}`);
    }
    {
      const r = flick(mode, { arch, dF: 4.5, fwd: 0, lat: 1, hold: 16 });
      assert.equal(r.type, 'layup', `${mode} ${arch} held side at 4.5m gave ${tag(r)}`);
    }
  }
  assert.equal(flick(mode, { arch: 'curry', dF: 4.5, fwd: -0.6, lat: 0.8, hold: 16 }).v, 'euro', `${mode} curry held diagonal-back = euro`);
  assert.equal(flick(mode, { arch: 'drummond', dF: 5, fwd: -1, sprint: true, hold: 16 }).type, 'dunk', `${mode} drummond sprint held pull-back = dunk`);
  // rsFin = 0 仍保护正前快拨；明确长推照常终结。
  assert.equal(flick(mode, { arch: 'jase', dF: 4, fwd: 1, rsFin: 0, ang: 0 }).kind, 'spin', '跑进上篮范围时正前快拨仍为转身，不自动上篮');
  assert.equal(flick(mode, { arch: 'jase', dF: 4, fwd: 1, rsFin: 0, ang: 0, hold: 22 }).type, 'layup', '正前明确长推仍终结');
  // 官方默认调参
  assert.equal(flick(mode, { arch: 'curry', c1: false, dF: 3, fwd: 1 }).type, 'move', `${mode} defaults quick flick = move`);
  assert.equal(flick(mode, { arch: 'curry', c1: false, dF: 3.5, fwd: 1, hold: 16 }).type, 'layup', `${mode} defaults held = layup`);
  console.log(`PASS ${mode}: quick RS flicks in finish range = dribble move on release; held RS (rsFin) = layup / floater / euro / dunk; held pull-back beyond floater range = step-back; rsFin=0 retains the quick-front exception`);
}
