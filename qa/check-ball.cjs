// 1V1 / 3V3 check ball: the defender holds the ball, bounce-passes it, and play goes live on the catch.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(extra = []) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', ...extra]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  ctx.PH.game.seed(7);
  ctx.PH.input = { read: () => ctx.PH.game.t5.zeroInp(), endTick() {} };
  return ctx.PH;
}

function watch(G, step, offId, defId) {
  const log = [];
  { const o = G.players[offId], d = G.players[defId], hy = 12.425, r = (p) => Math.hypot(p.x, p.y - hy);
    assert(r(o) > 6.75 && r(o) < 8, 'receiver starts just outside the arc at the top');
    assert(r(d) < 6.75 && d.y > o.y, 'checker stands inside the arc between the receiver and the hoop');
    const cross = Math.abs(o.x * (d.y - hy) - d.x * (o.y - hy)) / r(o); assert(cross < 0.05, 'checker stands on the receiver-hoop line (' + cross.toFixed(2) + ')');
    assert(d.y < 8.2 && d.y > 8.2 - 1.6, 'checker stands a few steps in front of the free-throw line (y=' + d.y.toFixed(2) + ')'); }
  for (let i = 0; i < 120 && G.phase === 'check'; i++) {
    const o = G.players[offId], d = G.players[defId], b = G.ball;
    log.push({ t: i / 60, state: b.state, z: b.z, dO: Math.hypot(b.x - o.x, b.y - o.y), dD: Math.hypot(b.x - d.x, b.y - d.y), oBall: o.hasBall, dHands: !!(d.pose && d.pose.passHands) });
    step();
  }
  return log;
}

function verify(log, G, offId, label) {
  assert.equal(G.phase, 'live', label + ': play goes live');
  assert.equal(G.ball.state, 'held', label + ': offense holds the ball');
  assert.equal(G.ball.holder, offId, label + ': ball goes to the offense');
  assert(log.length > 40 && log.length < 70, label + ': check lasts about one second (' + log.length + ' frames)');
  assert(log.every((f) => f.state === 'pass' && !f.oBall), label + ': nobody owns the ball until the catch');
  assert(log.slice(0, 25).every((f) => f.dD < 0.6 && f.z > 0.9 && f.dHands), label + ': defender holds the ball at chest height first');
  assert(Math.min(...log.map((f) => f.z)) < 0.2, label + ': it is a bounce pass');
  assert(log[log.length - 1].dO < 0.6, label + ': ball arrives at the offense');
}

{
  const PH = load(), GM = PH.game, G = GM.G;
  const sounds = [];
  GM.setAudioSink((type, name) => { if (type === 'play') sounds.push(name); });
  GM.newGame({ mode: 'cpu', arch0: 'curry', arch1: 'lebron', target: 11 });
  assert.equal(G.phase, 'check');
  const log = watch(G, () => GM.tick(1 / 60), 0, 1);
  verify(log, G, 0, '1V1 opening');
  assert.deepEqual(sounds, ['pass', 'bounce', 'catch'], '洗球离手、击地、接稳各响一次');
  GM.setupCheck(1, '测试');
  const log2 = watch(G, () => GM.tick(1 / 60), 1, 0);
  verify(log2, G, 1, '1V1 after a change of possession');
  GM.newGame({ mode: 'cpu', arch0: 'curry', arch1: 'lebron', target: 11 });
  const held = (p) => Object.assign(GM.t5.zeroInp(), p.hasBall ? { a1: true } : { a2: true });
  for (let i = 0; i < 90; i++) GM.tick(1 / 60, held);
  assert.equal(G.phase, 'live');
  assert(!G.players[0].action || !['shot', 'layup', 'dunk'].includes(G.players[0].action.type), 'a button held through the catch is not a new shot');
  GM.newGame({ mode: 'cpu', arch0: 'curry', arch1: 'lebron', target: 11 });
  let fresh = 0;
  for (let i = 0; i < 90 && !(G.players[0].action && G.players[0].action.type === 'shot'); i++) { if (G.phase === 'live') fresh++; GM.tick(1 / 60, (p) => Object.assign(GM.t5.zeroInp(), { a1: G.phase === 'live' })); }
  assert(fresh <= 2, 'a fresh press right after the catch still shoots (' + fresh + ' frames)');
  GM.newGame({ mode: 'train', arch0: 'curry', arch1: 'lebron' });
  assert.equal(G.ball.state, 'held', 'training mode keeps its instant reset');
  console.log('PASS: 1V1 check ball goes defender -> bounce pass -> offense catch -> live.');
}

{
  const PH = load(['team3']), GM = PH.game, G = GM.G, T3 = PH.T3;
  const sounds = [];
  GM.setAudioSink((type, name) => { if (type === 'play') sounds.push(name); });
  const slots = ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch, i) => ({ arch, role: i === 0 ? 'human' : 'cpu' }));
  T3.start({ slots, target: 21, clock: 14, replay: false });
  const defId = G.ball.lastTouch;
  assert.equal(G.players[defId].tm, 1, '3V3: the defense checks the ball');
  const log = watch(G, () => T3.tick(1 / 60, {}), 0, defId);
  verify(log, G, 0, '3V3 opening');
  assert.deepEqual(sounds, ['pass', 'bounce', 'catch']);
  assert(GM.isThree(G.players[0].x, G.players[0].y), '3V3: the catch is outside the arc');
  console.log('PASS: 3V3 check ball goes defender -> bounce pass -> offense catch -> live.');
}

for (const teamControl of [false, true]) {
  const { game, T3 } = load(['team3']), { G, t5: A } = game;
  // 同位置对位也要随接球人轮换，不能总由默认站弧顶的防守人递球。
  const roles = ['cpu', 'human', 'cpu', 'cpu', 'human', 'waiting'];
  const opts = { slots: roles.map(role => ({ arch: 'curry', role })), local: 1, teamControl, target: 99, clock: 14, replay: false };
  T3.start(opts);
  const dt = 1 / 60, tick = () => T3.tick(dt, {});
  const receives = [[], []], feeds = [[], []];
  function receive() {
    assert.equal(G.phase, 'check');
    const { o, d } = G.chk, team = G.off;
    assert.equal(G.players[o].tm, team);
    assert.equal(G.players[d].tm, 1 - team);
    assert.strictEqual(T3.matchup(G.players[d]), G.players[o]);
    if (teamControl) assert.equal(T3.T.control.p.id, team === 0 ? o : d, '全队控制切到这次交换球的己方球员');
    else assert.strictEqual(G.players.find(p => p.ring), G.players[1], '单人控制始终留在选择的球员');
    assert.equal(G.shotClock, 14);
    assert.equal(G.needClear, false);
    receives[team].push(o);
    feeds[team].push(d);
    verify(watch(G, tick, o, d), G, o, '3V3 rotated check');
  }
  receive();
  const first = receives[0][0];
  assert.equal(first, teamControl ? 0 : 1, '保留本局第一球');
  for (let i = 0; i < 7; i++) {
    if (i === 3 || i === 5) {
      // 另一队活球捡到又出界，原队会连续两次接开球；活球接管不消耗轮次。
      const d = G.players[i === 3 ? 0 : 3];
      assert.notEqual(d.tm, G.off);
      for (const p of G.players) p.hasBall = false;
      Object.assign(G.ball, { state: 'loose', holder: -1, dead: false, wasShot: false, poke: null });
      A.pickup(d);
      assert.equal(G.off, d.tm);
      assert.equal(G.phase, 'live');
      assert.equal(G.chk, null);
    }
    const team = G.off, id = G.ball.holder;
    if (i % 2 === 0) {
      A.scoreBy(id, 2, 'lay');
      for (let f = 0; f < 90 && G.phase === 'dead'; f++) tick();
    } else {
      G.players[id].hasBall = false;
      Object.assign(G.ball, { state: 'loose', holder: -1, lastTouch: id, x: 7.9, y: 6, z: 0.18,
        vx: 0, vy: 0, vz: 0, dead: false, wasShot: false, noPick: 0 });
      tick();
      assert.equal(G.banner.text, '球出界');
    }
    assert.equal(G.off, 1 - team, '得分和出界都按原规则给对方球权');
    receive();
  }
  assert.deepEqual(receives[0], [first, (first + 1) % 3, (first + 2) % 3, first]);
  assert.deepEqual(receives[1], [3, 4, 5, 3]);
  for (const f of feeds) assert(new Set(f.slice(0, 3)).size === 3 && f[3] === f[0]);
  T3.start(opts);
  assert.equal(G.chk.o, first, '重开从本局首发重新算轮次');
  console.log('PASS: ' + (teamControl ? '全队' : '单人') + ' 3V3 独立轮流开球、同时换洗球人、活球不跳号；蓝 ' + receives[0].join('→') + '，红 ' + receives[1].join('→') + '。');
}

{
  const PH = load(['team3']), GM = PH.game, G = GM.G, T3 = PH.T3;
  const slots = ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch, i) => ({ arch, role: i === 0 ? 'human' : 'cpu' }));
  T3.start({ slots, target: 21, clock: 14, replay: false });
  // 交换球过程中按的传球不缓存：接球开打后不会自动传出
  let passed = false;
  for (let i = 0; i < 120 && !passed; i++) {
    T3.tick(1 / 60, { 0: Object.assign(GM.t5.zeroInp(), { pass: i === 10 }) });
    passed = G.ball.state === 'pass' && G.ball.lastTouch === 0;
  }
  assert(!passed, '3V3: a pass pressed during the check must not fire after the catch');
  let live = false;
  for (let i = 0; i < 60 && !live; i++) { const go = G.phase === 'live'; T3.tick(1 / 60, { 0: Object.assign(GM.t5.zeroInp(), { pass: go }) }); live = go && G.ball.state === 'pass' && G.ball.lastTouch === 0; }
  assert(live, '3V3: a fresh pass after the catch still goes out');
  console.log('PASS: 3V3 pass pressed during the check is not buffered; a fresh press after the catch passes.');
}

for (const mode of ['cpu', 't3']) {
  const PH = load(['team3']), GM = PH.game, G = GM.G, api = GM.t5;
  if (mode === 't3') PH.T3.start({ slots: ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch) => ({ arch, role: 'cpu' })), target: 21, clock: 14, replay: false });
  else GM.newGame({ mode: 'cpu', arch0: 'curry', arch1: 'lebron', target: 11 });
  const off = G.players[0], def = G.players.find((p) => p.tm !== off.tm && p.id !== off.id) || G.players[1];
  const rebound = (pl) => {
    for (const p of G.players) p.hasBall = false;
    Object.assign(pl, { x: 0.4, y: PH.render.HOOP.y - 1.5 });
    Object.assign(G.ball, { state: 'loose', holder: -1, wasShot: true, x: pl.x, y: pl.y, z: 1 });
    api.pickup(pl);
  };
  Object.assign(G, { phase: 'live', off: off.tm ?? off.id, needClear: true, illId: off.id });
  rebound(off);
  assert.equal(G.needClear, false, mode + ': an offensive rebound needs no clearance');
  assert.equal(G.illId, -1, mode + ': an offensive rebound clears the uncleared-shot flag');
  rebound(def);
  assert.equal(G.needClear, true, mode + ': a defensive rebound inside the arc still needs clearance');
  console.log('PASS: ' + (mode === 't3' ? '3V3' : '1V1') + ' offensive rebounds play on; defensive rebounds clear the arc.');
}
