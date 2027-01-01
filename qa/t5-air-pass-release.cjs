// 同一进攻先不传，记录球第一次离手的物理帧；重放时只改变该帧的传球输入。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dt = 1 / 60;
const scripts = ['tune', 'render', 'input', 'roster', 'measurements', 'r2k', 'r5', 'game', 'b5', 'team5'].map(name =>
  new vm.Script(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), { filename: name + '.js' }));

function possession(type, binding) {
  const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
  const ctx = vm.createContext({ navigator: { getGamepads: () => [pad] }, performance: { now: () => 0 }, addEventListener() {}, setTimeout() {} });
  ctx.window = ctx;
  vm.runInContext('Math.random = (() => { let s = 7; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); })()', ctx);
  for (const s of scripts) s.runInContext(ctx);
  const { T5, game, render } = ctx.PH, G = game.G;
  const sounds = [];
  game.setAudioSink((type, name) => { if (type === 'play' && name === 'pass') sounds.push(name); });
  game.seed(7);
  T5.start({ home: 'BOS', away: 'GSW', human: 0 });
  const T = T5.T, p = T.tm[0].on.find(q => q.key === 'pgeorge');
  T5.setCtl(p);
  Object.assign(T, { phase: 'live', off: p.tm });
  Object.assign(G, { phase: 'live', off: p.tm, needClear: false });
  // 固定队友位置、把防守人放远，保留真实 5V5 输入、球权、动作更新、统计和切人流程。
  for (const q of G.players) if (q !== p) Object.assign(q, { hasBall: false, x: q.tm ? -6 : 5, y: -10 + q.slot * 2, stun: 8 });
  const r = T.tm[0].on[1];
  assert.notEqual(r.id, p.id);
  Object.assign(r, { x: 4, y: 7 });
  const drive = type !== 'shot', speed = drive ? 5 : 0, dist = drive ? (binding === 'RS' ? 2.8 : 2) : 6;
  Object.assign(p, { x: render.HOOP.x, y: render.HOOP.y - dist, face: Math.PI / 2, hasBall: true, action: null,
    vx: 0, vy: speed, speed, z: 0, vz: 0, stun: 0, cd: 0, stam: 100 });
  Object.assign(G.ball, { state: 'held', holder: p.id, x: p.x, y: p.y, z: 1.2, dead: false, wasShot: false });
  if (drive) { pad.axes[0] = T5.stick(1, 0).y; pad.axes[1] = -T5.stick(0, 1).y; }
  pad.buttons[2].pressed = binding === 'X'; pad.buttons[7].pressed = type === 'dunk';
  if (binding === 'RS') { pad.axes[2] = T5.stick(1, 0).y; pad.axes[3] = -T5.stick(0, 1).y; }
  const step = () => T5.tick(dt);
  for (let i = 0; i < 40 && p.action?.type !== type; i++) step();
  assert.equal(p.action?.type, type, type + ' must start through ' + binding);
  const original = p.action;
  const held = () => p.hasBall && G.ball.state === 'held' && G.ball.holder === p.id;
  return { step, held, original, p, r, pad, G, T, T5, sounds };
}

function boundary(type, binding) {
  const { step, held, original, G, p } = possession(type, binding);
  let frame = 0;
  while (held() && frame < 120) { step(); frame++; }
  assert(frame > 2 && frame < 120 && !held() && (original.released || original.done), type + ' must actually leave the hand');
  assert.equal(G.stats[p.id].fga, 1, type + ' must count as a shot without a pass');
  return frame;
}

const failures = [];
for (const type of ['shot', 'layup', 'dunk']) for (const binding of ['X', 'RS']) {
  const release = boundary(type, binding);
  console.log(type + '/' + binding + ': actual release on tick ' + release + ' after starting the action (60 Hz)');
  for (const timing of ['before', 'after']) for (const input of ['A', 'stick', 'icon']) {
    const { step, held, original, p, r, pad, G, T, T5, sounds } = possession(type, binding), tag = [type, binding, timing, input].join('/');
    try {
      for (let frame = 1; frame < release + (timing === 'after' ? 1 : 0); frame++) {
        // RB 先按下，下一帧才选人：打开图标本身不能等效于松开仍按住的投篮键或右摇杆。
        if (input === 'icon' && timing === 'before' && frame === release - 1) pad.buttons[5].pressed = true;
        step();
      }
      assert.equal(!!held(), timing === 'before', tag + ': ball ownership before the pass button');
      const b = G.ball;
      pad.buttons[2].pressed = false; pad.axes[2] = pad.axes[3] = 0;
      if (input === 'icon') { pad.buttons[5].pressed = true; pad.buttons[1].pressed = true; }  // RB+B：第二位队友
      else {
        // 突破时左杆原先朝筐，接应者可能全在身后。最后一帧回中自动选，或明确指向接应者。
        const d = Math.hypot(r.x - p.x, r.y - p.y) || 1, x = (r.x - p.x) / d, y = (r.y - p.y) / d;
        const east = T5.stick(1, 0), north = T5.stick(0, 1);
        pad.axes[0] = input === 'stick' ? x * east.x + y * east.y : 0;
        pad.axes[1] = input === 'stick' ? -(x * north.x + y * north.y) : 0;
        pad.buttons[0].pressed = true; // 松投篮、按 A 的同一帧
      }
      step();
      assert.equal(sounds.length, 0, tag + ': 球还在手上时不播离手声');
      if (timing === 'after') {
        assert.notEqual(p.action?.type, 'airPass', tag);
        assert(!held() && (original.released || original.done), tag);
        pad.buttons[0].pressed = pad.buttons[1].pressed = pad.buttons[5].pressed = false;
        for (let i = 0; i < 4; i++) step();
        assert.equal(G.stats[p.id].fga, 1, tag); assert.equal(T.cnt.passes, 0, tag); assert(!T.ps && !T.passLog.length, tag);
        continue;
      }
      const a = p.action;
      assert.equal(a?.type, 'airPass', tag + ': last held frame should start the passing animation');
      assert.equal(a.source, type, tag); assert(held(), tag); assert(!T.ps && !T.cnt.passes, tag);
      if (input !== 'A') assert.equal(a.targetId, r.id, tag + ': explicit aim selects the intended player');
      pad.buttons[0].pressed = pad.buttons[1].pressed = pad.buttons[5].pressed = false;
      for (let i = 0; !a.released && i < 45; i++) step();
      assert(a.released && !held() && b.state === 'pass', tag);
      assert.equal(T.ps.to.id, a.targetId, tag); assert.equal(T.ps.rec.icon, input === 'icon', tag);
      for (let i = 0; i < 6; i++) step();
      assert(!original.released && !original.done, tag + ': cancelled original never releases');
      assert.equal(G.stats[p.id].fga, 0, tag); assert.equal(T.cnt.passes, 1, tag); assert.equal(T.cnt.jp, 1, tag);
      assert.equal(T.passLog.length, 1, tag);
      assert(!G.floats.some(x=>x.text==='假投真传'),tag+' 改传不显示机制提示');
      assert.deepEqual(sounds, ['pass'], tag + ': 送臂离手只响一次');
    } catch (e) { failures.push(e.message); }
  }
  if (type !== 'dunk') {
    // 留在选人界面但松开原投篮键／摇杆，仍应按真实松手时机投出，不能把图标键当成额外的持球键。
    const { step, held, original, pad, T } = possession(type, binding);
    const tag = [type, binding, 'release while choosing'].join('/');
    try {
      for (let i = 0; i < release - 5; i++) step();
      pad.buttons[5].pressed = true; step(); assert(held(), tag + ': opening icons must not release');
      pad.buttons[2].pressed = false; pad.axes[2] = pad.axes[3] = 0;
      step(); assert(!held() && original.released && !T.cnt.passes, tag);
    } catch (e) { failures.push(e.message); }
  }
}
assert.equal(failures.length, 0, failures.join('\n'));
console.log('PASS: 5V5 regular / icon pass on the last held tick for jumpshot, layup and dunk; the first tick after release cannot reclaim the shot.');
