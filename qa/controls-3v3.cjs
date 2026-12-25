const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function settleCheck(G, T3, inputs) {
  for (let i = 0; i < 120 && G.phase === 'check'; i++) T3.tick(1 / 60, inputs);
  assert.equal(G.phase, 'live', 'check ball reaches the offense');
}

function fixture(options = {}) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {}, addEventListener() {}, navigator: { getGamepads: () => [] } });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'game', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  const { game, T3 } = ctx.PH;
  game.seed(7);
  const slots = ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch, i) => ({ arch, role: options.human === i ? 'human' : 'cpu' }));
  T3.start({ slots, target: 21, clock: 14, replay: false, ...options });
  if (options.settle !== false) settleCheck(game.G, T3);
  return { ctx, G: game.G, Gm: game, api: game.t5, T3, run: (count, inputs) => { for (let i = 0; i < count; i++) T3.tick(1 / 60, inputs); } };
}

{
  const events = {}, touchEvents = {};
  const pad = { connected: true, axes: [], buttons: [] };
  const ctx = vm.createContext({ addEventListener: (event, fn) => { events[event] = fn; }, navigator: { getGamepads: () => [pad] } });
  ctx.window = ctx;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/input.js'), 'utf8'), ctx);
  const room = fs.readFileSync(path.join(__dirname, '../js/rooms.js'), 'utf8');
  const clean = vm.runInContext(room.slice(room.indexOf('  function cleanInput('), room.indexOf('  function incoming(')) + '\ncleanInput;', ctx);
  const input = ctx.PH.input;
  const k3 = (o) => Object.keys(o.k3).filter((k) => o.k3[k]).join();
  for (const [code, key] of [['KeyO', 'A'], ['KeyN', 'B'], ['KeyI', 'Y'], ['KeyJ', 'X'], ['KeyU', 'LT'], ['KeyE', 'RB'], ['KeyR', 'LB']]) {
    events.keydown({ code });
    assert.equal(k3(clean(input.read3(true))), key, code + ' maps to ' + key + ' in 3V3');
    events.keyup({ code });
    input.endTick();
  }
  for (const code of ['KeyF', 'KeyZ', 'KeyX', 'KeyV']) {
    events.keydown({ code });
    const o = clean(input.read3(true));
    assert(!o.pass && !o.screen && !k3(o), code + ' is no longer a 3V3 pass or screen key');
    events.keyup({ code });
    input.endTick();
  }
  const off = () => input.read(0, true, true);
  const release = code => { events.keyup({ code }); input.endTick(); };
  events.keydown({ code: 'KeyE' });
  assert.equal(input.passKeys3(), 'ON', '已连接手柄，用 E 仍显示键盘传球键');
  input.rearm3();
  assert.equal(input.passKeys3(), null, '换控前按住 E 不给新持球人显示图标');
  release('KeyE');
  pad.buttons[5] = { pressed: true };
  assert.equal(input.passKeys3(), 'AB');
  pad.buttons[5].pressed = false;
  assert.equal(input.passKeys3(), null);
  for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowRight', 'ShiftLeft', 'KeyJ', 'Space', 'KeyK', 'KeyL', 'KeyH', 'KeyU']) {
    events.keydown({ code, preventDefault() {} });
    for (const offense of [true, false]) {
      const duel = clean(input.read(0, offense, true)), team = clean(input.read3(offense, offense));
      for (const field of ['mx', 'my', 'a1', 'a2', 'a3', 'post', 'sprint', 'hesi', 'rs', 'dx', 'dy']) {
        assert.equal(team[field], duel[field], code + ' ' + field + ' offense=' + offense);
      }
      if (offense) assert.equal(team.dribble, duel.dribble);
      assert(!team.k3.A && !team.k3.B && !team.pass, 'common actions never pass or switch players');
    }
    if (code === 'KeyK') assert(input.read5().A && input.read3(true).a2, '5V5 pass / half-court finish');
    if (code === 'KeyL') assert(input.read5().B && input.read3(true).dribble, '5V5 bounce / half-court dribble');
    release(code);
  }
  events.keydown({ code: 'ShiftRight' }); events.keydown({ code: 'ArrowUp', preventDefault() {} });
  for (const action of [off(), input.read3(true)]) assert(action.rs && action.dy === 1 && !action.my);
  assert(input.read3(false, true).cut);
  assert(input.read(1, true, false).sprint && input.read(1, true, false).my === 1, 'local player 2 keeps movement');
  input.rearm3(); assert(!input.read3(true).rs);
  release('ArrowUp'); release('ShiftRight');
  events.keydown({ code: 'KeyO' }); events.keydown({ code: 'ArrowLeft', preventDefault() {} });
  input.rearm3(); assert(!input.read3(true).k3.A && input.read3(true).mx === -1);
  release('KeyO'); release('ArrowLeft');
  pad.axes = [0.8, 0, 0, 0];
  pad.buttons[0] = { pressed: true };
  assert.equal(off().a3, false, 'Xbox A with direction does not dribble in 1V1');
  assert.equal(input.read3(true).k3.A, true);
  assert.equal(input.read3(true).a3, false, 'Xbox A with direction only passes in 3V3');
  pad.buttons[0].pressed = false;
  pad.buttons[1] = { pressed: true };
  assert(off().a3 && off().dribble, 'Xbox B still dribbles in 1V1');
  const b3 = input.read3(true);
  assert(b3.k3.B && !b3.a3 && !b3.dribble && !b3.pass, 'Xbox B is the bounce / handoff key in 3V3, interpreted by team3');
  pad.buttons[1].pressed = false;
  pad.axes = [0, 0, 0.8, 0];
  assert(off().a3 && input.read3(true).a3, 'the right stick still dribbles in both modes');
  assert(input.read3(false, true).cut && !input.read3(false, true).a3, 'the right stick cuts off the ball');
  pad.axes = [0, 0, 0, -0.8];
  const up = input.read3(false, false);
  assert(up.a3 && !up.a2, 'right stick up raises hands on defense');
  pad.axes = [0, 0, 0, 0.8];
  assert(input.read3(false, false).a2, 'right stick down steals on defense');
  pad.axes = [];
  pad.buttons[2] = { pressed: true }; pad.buttons[7] = { pressed: true };
  assert(clean(input.read3(true)).padFin, 'RT+X finish survives the host sanitizer');
  assert(off().padFin, 'RT+X is the 1V1 finish');
  pad.buttons[2].pressed = pad.buttons[7].pressed = false;
  assert.equal(clean({ pass: true, passKind: 'invalid' }).passKind, undefined);
  assert.deepEqual(Object.keys(clean({ k3: { A: 1, B: true, Z: true } }).k3).filter((k) => clean({ k3: { A: 1, B: true, Z: true } }).k3[k]), ['B']);
  console.log('PASS: 1V1 and 3V3 share keyboard actions, O/N/I pass in 3V3; A/B are raw 2K keys in 3V3, B still dribbles in 1V1, RT+X finishes.');
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const button = html.match(/<button data-tb="([^"]+)"[^>]+id="tbscreen"/);
  assert(button);
  input.initTouch({
    querySelector: () => ({ addEventListener() {} }),
    querySelectorAll: () => [{ getAttribute: () => button[1], addEventListener: (event, fn) => { touchEvents[event] = fn; }, classList: { add() {}, remove() {} } }]
  });
  touchEvents.touchstart({ preventDefault() {} });
  assert.equal(clean(input.read3(false)).screen, true);
  touchEvents.touchend({ preventDefault() {} });
  assert(!input.read3(false).screen);
  const touchShot = {};
  input.initTouch({ querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [{
    getAttribute: () => 'a1', addEventListener: (k, fn) => { touchShot[k] = fn; }, classList: { add() {}, remove() {} }
  }] });
  const cue = { manual: true, id: 1234 }, target = () => clean(input.read3(false, true, cue));
  touchShot.touchstart({ preventDefault() {} }); touchShot.touchend({ preventDefault() {} });
  assert(target().xDown, 'touchstart and touchend between ticks still register the soft tap'); input.endTick();
  assert(!target().xDown && target().oopTap === cue.id, 'release packet retains the tap for this pass if the press packet was lost');
  assert.equal(clean(input.read3(false, true, { ...cue, id: cue.id+1 })).oopTap, undefined, 'tap never carries to the next lob');
  assert.equal(clean({ screen: 1 }).screen, false);
  console.log('PASS: the touch screen button produces a screen input preserved by the host sanitizer.');
}

// 用键盘实际驱动持球人，验证按键通过 team3 的球权处理后仍执行对应动作。
for (const code of ['KeyJ', 'KeyK', 'KeyL', 'KeyO', 'KeyN']) {
  const { G, ctx, run, T3 } = fixture({ human: 0 });
  const me = T3.holder(), input = ctx.PH.input;
  assert.equal(me.id, 0);
  Object.assign(me, { x: 0, y: code === 'KeyK' ? ctx.PH.render.HOOP.y - 2 : 6.5,
    vx: 0, vy: 4, speed: 4, face: Math.PI / 2, action: null, cd: 0, stun: 0 });
  Object.assign(G.ball, { x: me.x, y: me.y });
  G.players.slice(1).forEach((p, i) => Object.assign(p, { x: i % 2 ? 5 : -5, y: 5 + i, stun: 1 }));
  input.keys[code] = true;
  if (code === 'KeyK') input.keys.KeyW = true;
  run(1, { [me.id]: input.read3(true) });
  if (code === 'KeyO' || code === 'KeyN') assert.equal(T3.T.pass?.kind, code === 'KeyO' ? 'chest' : 'bounce');
  else {
    assert(!T3.T.pass && !T3.T.passQueue && me.hasBall);
    if (code === 'KeyK') assert(['dunk', 'layup'].includes(me.action?.type));
    else assert.equal(me.action?.type, code === 'KeyJ' ? 'shot' : 'move');
  }
}

{
  const { G, Gm, T3, api, run } = fixture({ human: 0 });
  const T = T3.T, me = G.players[0];
  const K = (k = {}, extra = {}) => ({ [me.id]: { ...api.zeroInp(), k3: { A: false, B: false, X: false, Y: false, LB: false, RB: false, LT: false, ...k }, ...extra } });
  const ready = () => {
    for (const p of G.players) { p.hasBall = false; p.action = null; p.stun = 0; }
    me.hasBall = true; G.ball.state = 'held'; G.ball.holder = me.id; G.off = me.tm; G.needClear = false;
    T.pass = null; T.handoff = null; T.giveGo = null; T.passQueue = null; T.k3 = {}; T.pick = null;
    [[0, 10], [-5, 9], [5, 9]].forEach(([x, y], i) => Object.assign(G.players[i], { x, y, vx: 0, vy: 0 }));
    for (const q of G.players.filter((q) => q.tm !== me.tm)) Object.assign(q, { x: q.opp.x, y: q.opp.y - 1.4, vx: 0, vy: 0 });
    run(2, K());
  };
  assert.equal(T3.holder(), me, 'the human brings the ball up');
  ready(); run(1, K({ B: true }));
  assert.equal(T.pass && T.pass.kind, 'bounce', 'B passes on the key going down (bounce), without waiting for release');
  ready(); Object.assign(G.players[1], { x: -1.2, y: 9.6 }); run(1, K({ B: true }, { mx: -1 }));
  assert(T.pass && T.pass.to === G.players[1] && T.pass.kind === 'chest', 'B next to a teammate is an instant handoff');
  ready(); run(1, K({ A: true }));
  assert.equal(T.pass && T.pass.kind, 'chest', 'A passes on the key going down (chest)');
  run(3, K());
  assert(!T.giveGo, 'a tapped A is a plain pass');
  ready(); run(30, K({ A: true }));   // 队友跑位撞人会顿帧，多按几帧让游戏时间够长
  assert((T.pass || T.lastPass)?.from === me && T.giveGo && T.giveGo.p === me, 'keep holding A after the pass for a give-and-go');
  ready();
  // 双击给一条真实空接路线：爱德华兹正切入，另一侧有人拉开，防守人没护住筐。
  Object.assign(me, { x:-4.8, y:6.7 });
  Object.assign(G.ball, { x:me.x, y:me.y });
  Object.assign(G.players[1], { x:0.85, y:10.45, vy:3.8, speed:3.8, cutUntil:G.time+1.2 });
  G.players.slice(3).forEach((p,i)=>Object.assign(p,{x:4+i,y:5,vx:0,vy:0}));
  const aim = {mx:0.8,my:0.6};
  run(1, K({ Y: true },aim)); run(3, K({},aim)); run(1, K({ Y: true },aim));
  assert.equal(T.pass && T.pass.kind, 'alley', 'double Y is an alley-oop');
  ready(); run(2, K({ RB: true }));
  assert(!G.floats.some(f => /^[AB]$/.test(f.text)), '接球选择不再用会飘走、传给全房的浮字');
  run(3, K({ RB: true, B: true })); run(3, K({ RB: true }));
  const mates = G.players.filter((p) => p.tm === me.tm && p !== me);
  assert(T.pass && T.pass.to === mates[1], 'RB + B passes to the B icon teammate');
  ready(); Object.assign(G.players.find((q) => q.opp === me), { x: 0, y: 8.6, vx: 0, vy: 0 }); run(2, K({ LB: true }));
  assert(T.pick && T.pick.h === me && T.pick.s.tm === me.tm && T.pick.called, 'LB calls a pick for the handler');
  console.log('PASS: 3V3 on-ball 2K keys: B bounce / handoff and A chest on key down, hold A give-and-go, YY alley, RB icon pass, LB pick.');

  // 固定一条干净的传球线，再验证接球后的无球键位；不要依赖前面用例留下的防守动作和随机数。
  const passToMate = () => {
    ready();
    Gm.seed(7);
    for (const q of G.players.filter(p => p.tm !== me.tm)) { q.y = 5; q.vy = 0; }
    run(1, K({ A: true }, { mx: -1, my: -0.2 })); run(3, K());
    for (let i = 0; i < 120 && !(T3.holder() && T3.holder() !== me); i++) run(1, K());
  };
  passToMate();
  const mate = T3.holder();
  assert(mate && mate.tm === me.tm && mate !== me, 'the pass is caught');
  mate.stun = 0.18; T.nextPass = G.time + 1;
  run(2, K({ X: true }));
  for (let i = 0; i < 40 && !['shot', 'layup', 'dunk'].includes(mate.action?.type); i++) run(1, K());
  assert(['shot', 'layup', 'dunk'].includes(mate.action?.type), 'X is buffered until the teammate recovers and can shoot');
  passToMate();
  assert(T3.holder() && T3.holder().tm === me.tm && T3.holder() !== me);
  T3.holder().catchDribbled = true;   // 接球的电脑队友别接球就投，这里只验证叫掩护
  T.pick = null;
  const mark = G.players.find(q => q.opp === me);
  Object.assign(mark, { x: me.x, y: me.y - 1.2, vx: 0, vy: 0 });
  run(2, K({ LB: true }));
  assert(T.pick && T.pick.h === me && T.pick.s !== me, 'LB calls a teammate screen off the ball');
  console.log('PASS: 3V3 off-ball 2K keys: X calls the shot, LB calls a screen.');

  passToMate();
  const hb = T3.holder(), hd = G.players.find((q) => q.opp === hb);
  assert(hb && hb.tm === me.tm && hb !== me && hd);
  T.pick = null; T.nextPick = G.time + 99;
  Object.assign(me, { x: Math.max(-6, Math.min(6, hd.x + (hd.x > 0 ? -4 : 4))), y: hd.y, vx: 0, vy: 0 });
  const sx = me.x, sy = me.y;
  me.stun = 0.2; run(6, K({ B: true }, { mx: 1 }));
  assert(!T.pick, 'no screen while stunned');
  run(14, K({ B: true }, { mx: 1 }));
  assert(T.pick && T.pick.s === me && T.pick.phase === 'set' && me.screen3, 'hold B off the ball plants a screen right where the player stands, once a stun wears off');
  run(40, K({ B: true }, { mx: 1, my: 1 }));
  assert(T.pick && T.pick.s === me && me.screen3, 'the screener stays planted while B is held, even with the stick pushed');
  assert(Math.hypot(me.x - sx, me.y - sy) < 0.3, 'holding B does not run the player to a defender');
  run(25, K());
  assert(!me.screen3, 'releasing B ends the screen');
  run(20, K({}, { mx: 1 }));
  assert(Math.hypot(me.x - sx, me.y - sy) > 0.5, 'the player moves again after releasing B');
  console.log('PASS: 3V3 off-ball hold B: plants a screen on the spot and holds it until B is released.');

  // 防守按住 B 站定卡位、抢下篮板传出去：B 一直没松开，接球后也不能被钉成掩护人
  G.phase = 'live'; G.shotClock = 24; ready(); T.nextPick = G.time + 99;
  T.k3[me.id] = { prev: { B: true } };   // B 从防守卡位一直按到抢下篮板
  run(4, K({ B: true }));
  assert(!T.handoff, 'a B held over from defence does not start a handoff');
  run(3, K({ A: true, B: true }));
  for (let i = 0; i < 120 && !(T3.holder() && T3.holder() !== me); i++) run(1, K({ B: true }));
  assert(T3.holder() && T3.holder().tm === me.tm && T3.holder() !== me, 'the outlet pass is caught');
  Object.assign(me, { x: -3, y: 7, vx: 0, vy: 0, stun: 0 });
  const rx = me.x, ry = me.y;
  run(40, K({ B: true }, { mx: -1 }));
  assert(!(T.pick && T.pick.s === me) && !me.screen3, 'a B held since the box-out does not plant a screen after the pass');
  assert(Math.hypot(me.x - rx, me.y - ry) > 0.8, 'the passer moves right away instead of freezing');
  console.log('PASS: 3V3 box-out rebound pass: a B held from defence does not freeze the passer as a screener.');
}
