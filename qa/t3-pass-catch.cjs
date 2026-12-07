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
  return { G, T3, api: game.t5, rig: ctx.PH.rig, game };
}

function pass(kind, { accuracy = 0.9, run = 0, startZ = 0.2, after = 0, post = false } = {}) {
  const { G, T3, api, rig, game } = fixture();
  const sounds = [];
  game.setAudioSink((type, name) => {
    if (type === 'play' && ['pass', 'bounce', 'catch'].includes(name)) sounds.push({ name, windup: T3.T.pass?.t < 0, holder: G.ball.holder });
  });
  const put = (id, x, y) => Object.assign(G.players[id], { x, y, vx: 0, vy: 0 });
  put(0, -1, 5); put(1, 5, 7); put(2, -5, 7); put(3, 0, 11); put(4, 5, 11); put(5, -4, 11);
  T3.holder().tendency.accuracy = accuracy;
  const b = G.ball;
  b.z = startZ;
  const inp = (o = {}) => ({ ...api.zeroInp(), ...o });
  T3.tick(1 / 60, { 0: inp({ pass: true, passKind: kind, mx: 1 }) });
  const P = T3.T.pass;
  assert.equal(P?.kind, kind);
  assert(!sounds.some(s => s.name === 'pass'), '收球时球尚未离手');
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
  return { holder: T3.holder()?.id, P, speed, fly, path, maxFlight, maxHeld, gap, hands, high, ext, drift, posted, sounds };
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
    const cues = o.sounds.filter(s => s.name !== 'bounce');
    assert.deepEqual(cues, [{ name: 'pass', windup: false, holder: -1 }, { name: 'catch', windup: false, holder: 1 }]);
    if (kind === 'bounce') assert.equal(o.sounds[o.sounds.indexOf(cues[0]) + 1]?.name, 'bounce', '击地声夹在离手和接稳之间');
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

{
  // 每种传球的定位：近距离吊球 / 空接弧线跟着距离缩小；击地最快、平传居中、高吊最慢；传球能力高时会抽到花式传球
  const fly = (kind, rx, ry, { pass = 0.5, face = 0, seed = 7, origin = [-1, 5] } = {}) => {
    const { G, T3, api, game } = fixture();
    const put = (id, x, y) => Object.assign(G.players[id], { x, y, vx: 0, vy: 0 });
    put(0, ...origin); put(1, rx, ry); put(2, -5, 7); put(3, kind === 'alley' ? -6 : 0, 11); put(4, 5, 11); put(5, -4, 11);
    const p = T3.holder(); p.tendency.pass = pass; p.face = face; game.seed(seed);
    const b = G.ball; [b.x, b.y] = origin; b.z = 0.2;
    // Keep the flight test on this receiver, even when his position is behind the passer's facing.
    T3.tick(1 / 60, { 0: { ...api.zeroInp(), pass: true, to: G.players[1], passKind: kind } });
    const P = T3.T.pass, z0 = P.z0; let top = 0, vz = 0, pz = b.z, turned = 0, n = 0;
    while (T3.T.pass && n++ < 200) {
      const f = p.face; T3.tick(1 / 60, {});
      if (T3.T.pass && T3.T.pass.t < 0) turned = Math.max(turned, Math.abs(p.face - f));
      top = Math.max(top, b.z); if (T3.T.pass && T3.T.pass.t > 0) vz = Math.max(vz, Math.abs(b.z - pz) * 60); pz = b.z;
    }
    return { P, top, vz, turned, z0 };
  };
  for (const kind of ['lob', 'skip']) {
    const near = fly(kind, 1.5, 5), far = fly(kind, 5, 7);
    assert(near.top < far.top - 0.25 || kind === 'skip' && near.top < 1.2, `a short ${kind} flies on a lower arc than a long one (${near.top.toFixed(2)} vs ${far.top.toFixed(2)} m)`);
    assert(near.vz < 20, `a short ${kind} does not shoot straight up (${near.vz.toFixed(1)} m/s)`);
  }
  const shortAlley = fly('alley', 0.9, 10.85, { origin: [-1, 9.4] }), longAlley = fly('alley', 0.9, 10.85, { origin: [-5.4, 4.2] });
  assert(shortAlley.P.ap < longAlley.P.ap && shortAlley.P.duration < longAlley.P.duration);
  assert(shortAlley.vz < 20 && shortAlley.top >= shortAlley.P.tz - 0.1, 'short alley reaches the high handoff without a vertical snap');
  const [bounce, chest, lob] = ['bounce', 'chest', 'lob'].map((k) => fly(k, 5, 7).P.duration);
  assert(bounce < chest && chest < lob * 0.6, `bounce is the fastest pass and lob the slowest (${bounce.toFixed(2)} / ${chest.toFixed(2)} / ${lob.toFixed(2)} s)`);
  const plain = fly('chest', -4, 3, { pass: 0.5, face: 0 }).P;
  let flash = null;
  for (let seed = 1; seed < 40 && !flash; seed++) { const o = fly('chest', -4, 3, { pass: 0.98, face: 0, seed }); if (o.P.flash) flash = o; }
  assert(flash, 'a top passer throws a flashy pass to a teammate behind him');
  assert(flash.P.windup < plain.windup * 0.6 && flash.P.duration < plain.duration && flash.turned < 0.01, 'a flashy pass has a short wind-up, flies faster, and the passer does not turn to look');
  console.log('PASS: short lobs keep a low arc; bounce > chest > lob in speed; top passers throw quick no-look / behind-the-back passes.');
}

{
  // 跑动中的接球人：传球准确度低也要追得上（录像里 5 m/s 跑位的接球人经常接不到、球直接掉地）
  let lost = 0, N = 0; const why = [];
  for (let seed = 1; seed <= 8; seed++) for (const dir of [[0, 1], [1, 0], [0, -1]]) {   // 不跑进防守人怀里（那是被防住，不是传丢）
    const { G, T3, api, game } = fixture();
    const put = (id, x, y) => Object.assign(G.players[id], { x, y, vx: 0, vy: 0 });
    put(0, -1, 5); put(1, 4, 7); put(2, -5, 7); put(3, 0, 12); put(4, 6, 12); put(5, -4, 12);
    T3.holder().tendency.accuracy = 0.35; game.seed(seed);
    const run = { ...api.zeroInp(), mx: dir[0], my: dir[1], sprint: true };
    for (let k = 0; k < 20; k++) T3.tick(1 / 60, { 1: run });
    T3.tick(1 / 60, { 0: { ...api.zeroInp(), pass: true, passKind: 'chest', mx: 1 }, 1: run });
    for (let n = 0; T3.T.pass && n < 200; n++) T3.tick(1 / 60, { 1: run });
    N++; if (G.ball.state === 'loose') { lost++; why.push(`dir ${dir} seed ${seed}: receiver (${G.players[1].x.toFixed(1)}, ${G.players[1].y.toFixed(1)}) v ${Math.hypot(G.players[1].vx, G.players[1].vy).toFixed(1)}, ball (${G.ball.x.toFixed(1)}, ${G.ball.y.toFixed(1)})`); }
  }
  assert(lost === 0, `a low-accuracy pass to a sprinting receiver still reaches his hands (${lost}/${N} went loose: ${why.join('; ')})`);
  console.log('PASS: passes keep up with a sprinting receiver instead of dropping loose behind him.');
}
