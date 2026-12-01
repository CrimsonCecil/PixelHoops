// 3V3 传接球手感：出手前收球、球飞向接球人手上、偏球伸手够、接球后起步运球都不跳变 / 不吸球
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture() {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  const { game, T3 } = ctx.PH;
  game.seed(7);
  T3.start({ slots: ['curry', 'edwards', 'jokic', 'luka', 'kobe', 'giannis'].map((arch) => ({ arch, role: 'human' })), target: 21, clock: 14, replay: false });
  const G = game.G;
  for (let i = 0; i < 120 && G.phase === 'check'; i++) T3.tick(1 / 60, {});
  G.phase = 'live'; G.time = 5; T3.T.acquired = G.time;
  return { G, T3, api: game.t5, rig: ctx.PH.rig };
}

function pass(kind, { accuracy = 0.9, run = 0, startZ = 0.2, after = 0, post = false } = {}) {
  const { G, T3, api, rig } = fixture();
  const put = (id, x, y) => Object.assign(G.players[id], { x, y, vx: 0, vy: 0 });
  put(0, -1, 5); put(1, 5, 7); put(2, -5, 7); put(3, 0, 11); put(4, 5, 11); put(5, -4, 11);
  T3.holder().tendency.accuracy = accuracy;
  const b = G.ball;
  b.z = startZ;
  const inp = (o = {}) => ({ ...api.zeroInp(), ...o });
  T3.tick(1 / 60, { 0: inp({ pass: true, passKind: kind, mx: 1 }) });
  const P = T3.T.pass;
  assert.equal(P?.kind, kind);
  const r = G.players[1], speed = Math.hypot(P.tx - P.x0, P.ty - P.y0) / P.duration;
  let prev = [b.x, b.y, b.z], fly = [], path = [], maxFlight = 0, maxHeld = 0, caughtAt = -1, gap = null, hands = null, high = 0, t = 0, ext = false, drift = 0, posted = false;
  for (let i = 0; i < 180; i++) {
    const was = b.state;
    const move = caughtAt < 0 ? (run ? { my: run } : {}) : t - caughtAt > 0.2 && after ? { mx: 0, my: after } : {};
    T3.tick(1 / 60, { 1: inp(post && caughtAt >= 0 ? { post: true } : move) }); t += 1 / 60;
    if (T3.T.pass?.ext) ext = true;
    if (T3.T.pass && !T3.T.pass.ext) path.push(Math.hypot(b.x - prev[0], b.y - prev[1], b.z - prev[2]) * 60);
    if (T3.T.pass && T3.T.pass.t > 0 && !T3.T.pass.ext) fly.push(Math.hypot(b.x - prev[0], b.y - prev[1]) * 60);
    const step = Math.hypot(b.x - prev[0], b.y - prev[1], b.z - prev[2]);
    prev = [b.x, b.y, b.z];
    if (was === 'pass') { maxFlight = Math.max(maxFlight, step); high = Math.max(high, b.z); }
    if (caughtAt < 0 && b.state === 'held') {
      caughtAt = t;
      const h = r.hasBall && G.ball.holder === r.id ? api.catchPt(r) : null;
      gap = h && Math.hypot(h.x - b.x, h.y - b.y, h.z - b.z);
      const k = rig(r), d3 = (h) => Math.hypot(h[0] - b.x, h[1] - b.y, h[2] - b.z);
      hands = Math.max(d3(k.handL), d3(k.handR));
      continue;
    }
    if (caughtAt >= 0) maxHeld = Math.max(maxHeld, step);
    if (post && caughtAt >= 0 && r.post) posted = true;
    if (post && caughtAt >= 0) drift = Math.max(drift, Math.hypot(b.x - r.x, b.y - r.y));
  }
  return { holder: T3.holder()?.id, P, speed, fly, path, maxFlight, maxHeld, gap, hands, high, ext, drift, posted };
}

for (const kind of ['chest', 'bounce', 'skip', 'lob']) {
  for (const after of [0, 1]) {
    const o = pass(kind, { after });
    assert.equal(o.holder, 1, kind + ' reaches the receiver');
    assert(o.P.windup > 0 && o.P.windup <= 0.2, kind + ' gathers the ball before release');
    assert(o.maxFlight < Math.max(0.36, o.speed * 1.6 / 60), `${kind} flies without jumps (${o.maxFlight.toFixed(2)} m/frame)`);
    assert(o.gap != null && o.gap < 0.05, `${kind} lands in the receiver's hands (${o.gap?.toFixed(2)} m)`);
    assert(o.hands < 0.15, `${kind} receiver has both hands on the ball at the catch (${o.hands.toFixed(2)} m)`);
    assert(o.maxHeld < 0.3, `${kind} catch → first dribble has no snap (${o.maxHeld.toFixed(2)} m/frame)`);
  }
}
{
  const o = pass('chest', { post: true });
  assert(o.posted, 'the receiver posts up');
  assert(o.drift < 0.8, `a receiver who posts up after the catch keeps the ball in his hands (${o.drift.toFixed(2)} m)`);
}
for (const kind of ['chest', 'bounce', 'skip']) {
  const { fly, path, speed } = pass(kind), first = fly[0], last = fly[fly.length - 2], slow = Math.min(...path);
  assert(slow > speed * 0.6, `${kind} never slows down for a frame between the gather and the catch (${slow.toFixed(1)} vs avg ${speed.toFixed(1)} m/s)`);
  assert(first > speed, `${kind} leaves the hands at full speed, no hitch on release (${first.toFixed(1)} vs avg ${speed.toFixed(1)} m/s)`);
  assert(last < first * 0.75 && last > first * 0.5, `${kind} slows down through the air instead of flying at one constant speed (${first.toFixed(1)} → ${last.toFixed(1)} m/s)`);
}
console.log('PASS: 3V3 chest / bounce / skip / lob passes gather, fly into the hands and go to the dribble without jumps.');

{
  const o = pass('chest', { run: 1 });
  assert.equal(o.holder, 1);
  assert(o.gap < 0.05 && o.maxFlight < 0.36, 'a moving receiver catches the led pass in his hands');
  const off = pass('chest', { accuracy: 0.2, run: -1 });
  assert(off.holder === 1 ? off.gap < 0.05 && off.maxFlight < 0.36 : off.holder !== 1, 'an off-target pass is reached for smoothly or goes loose, never sucked in');
  console.log('PASS: led and off-target passes are reached for in flight instead of snapping onto the body.');
}

{
  const sharp = pass('chest', { accuracy: 0.98 }), poor = pass('chest', { accuracy: 0.35 });
  assert(sharp.P.ap < poor.P.ap && sharp.P.windup < poor.P.windup && sharp.P.duration < poor.P.duration, 'accurate passers throw flatter, quicker and faster');
  console.log('PASS: accurate passers release quicker with a flatter, faster chest pass.');
}
