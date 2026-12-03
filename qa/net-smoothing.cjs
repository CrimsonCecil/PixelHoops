const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.PH_NET_SOURCE || path.join(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
const source = main.slice(main.indexOf('  const NET_STATE'), main.indexOf('  function roomAction'));
const measure = process.env.PH_NET_MEASURE === '1';

function guest(route) {
  const G = { players: [{}], mode: 't3' }, clock = { now: 0 };
  const ctx = vm.createContext({ G, performance: { now: () => clock.now }, localSlot: 0, room: { route, transport: 'p2p' },
    GM: { HZ: [], t5: { localizeInterception() {} } }, PH: {} });
  vm.runInContext(source, ctx);
  return {
    G,
    receive(now, time, phase = 'live', x = time * 2, state = 'shot', hands) {
      clock.now = now;
      ctx.packet = { phase, time, players: [{ x, y: 3, z: 0, face: 0.4, pose: { lean: time * 0.2 } }],
        ball: { x: x + 1, y: 3, z: 2, spin: time, state, holder: state === 'held' ? 0 : -1 }, focus: { cx: x, cy: -10 } };
      if (hands) ctx.packet.players[0].pose.passHands = { dish: true, L: [x + 1, 3, 2], R: [x + 0.8, 3, 2] };
      vm.runInContext('roomState(packet)', ctx);
    },
    draw(now) { clock.now = now; ctx.now = now; vm.runInContext('applyGuestInterp(now)', ctx); }
  };
}
function play(step, jitter, drops = false) {
  const g = guest(step === 50 ? 'turn' : 'direct'), packets = [], dt = 1000 / 120;
  for (let i = 0; i < 200; i++) {
    if (drops && i % 19 === 12) continue;
    const hostTime = i * step;
    packets.push({ i, at: hostTime + 15 + jitter[i % jitter.length], hostTime });
  }
  packets.sort((a, b) => a.at - b.at);
  let next = 0, seq = -1, last, still = 0, stillRig = 0, backwards = 0, num = 0;
  const error = [], reading = [];
  for (let n = 0; n * dt < 5800; n++) {
    const now = n * dt;
    for (; next < packets.length && packets[next].at <= now; next++) {
      const p = packets[next];
      if (p.i > seq) { seq = p.i; g.receive(p.at, p.hostTime / 1000); }
    }
    if (!g.G.ball) continue;
    g.draw(now);
    const x = g.G.players[0].x, lean = g.G.players[0].pose.lean;
    if (last && now > 500) {
      const dx = x - last.x;
      if (Math.abs(dx) < 1e-5) still++;
      if (Math.abs(lean - last.lean) < 1e-6) stillRig++;
      if (dx < -1e-5) backwards++;
      error.push(Math.abs(dx / (dt / 1000) - 2));
      reading.push(now - x * 500);
      num++;
    }
    last = { x, lean };
  }
  error.sort((a, b) => a - b); reading.sort((a, b) => a - b);
  const p = (a, t) => a[Math.floor(a.length * t)];
  return { num, still, stillRig, backwards, speedP95: p(error, .95), lagP50: p(reading, .5) };
}
const spread = [0, 24, 4, 18, 5, 29, 6, 10, 31, 8];
const cases = [
  ['20 Hz steady', 50, [0], false],
  ['20 Hz jitter', 50, spread, false],
  ['20 Hz jitter + loss', 50, spread, true],
  ['30 Hz jitter', 1000 / 30, spread, false],
];
const samples = cases.map(([name, ...p]) => [name, play(...p)]);
for (const [name, out] of samples) console.log(name, JSON.stringify(out));
if (!measure) {
  for (const [name, r] of samples) {
    assert.equal(r.backwards, 0, name + ' does not run backwards to catch a packet');
    assert(r.still < r.num * 0.12, name + ' maintains movement between most render frames');
    assert(r.stillRig < r.num * 0.12, name + ' maintains motion of the pose between packets');
    assert(r.lagP50 >= 25 && r.lagP50 < 105, name + ' keeps the visual buffer bounded');
  }
  const g = guest('turn');
  g.receive(15, 0, 'check'); g.receive(65, 0.05, 'live', 3); g.draw(65);
  assert.equal(g.G.players[0].x, 3, 'new phase takes effect immediately');
  g.receive(115, 0.10, 'live', 3.1, 'held');
  assert.equal(g.G.ball.holder, 0, 'ownership remains authoritative while the picture is interpolated');
  g.draw(450);
  assert.equal(g.G.players[0].x, 3.1, 'during a long stall the picture holds the last received frame');
  g.receive(900, 0.885, 'live', 5.4);
  assert.equal(g.G.players[0].x, 5.4, 'a long loss resets playback instead of replaying old positions');
  const dish = guest('turn');
  dish.receive(15, 0, 'live', 0, 'held', true);
  dish.receive(65, 0.05, 'live', 0.12, 'pass', true);
  dish.draw(85);
  const handX = dish.G.players[0].pose.passHands.L[0];
  assert(handX > 1 && handX < 1.12, '传球动作的手掌在两个房主快照之间连续移动');
  assert(Math.abs(dish.G.ball.x - handX) < 1e-9, '离手跨包时球和手掌共享同一个画面时刻');
  assert.equal(dish.G.ball.state, 'pass', '平滑画面不回退权威球权');
  console.log('PASS: 20/30 Hz pacing, packet gaps, visual rig, breakout, and authoritative possession.');
}
