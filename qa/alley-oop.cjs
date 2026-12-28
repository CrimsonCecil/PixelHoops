const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(five = false) {
  const events = {}, pad = { index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {}, addEventListener: (k, fn) => { events[k] = fn; }, navigator: { getGamepads: () => [pad] } });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'game', ...(five ? ['b5', 'team5'] : ['team3'])]) {
    let code = fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
    if (name === 'team5') code = code.replace('doPass: doPass,', 'doPass: doPass, qaPassUpdate: passUpdate, qaHumanInp: humanInp,');
    vm.runInContext(code, ctx, { filename: name + '.js' });
  }
  return { ctx, pad, events, game: ctx.PH.game, G: ctx.PH.game.G, api: ctx.PH.game.t5, input: ctx.PH.input, TUNE: ctx.PH.TUNE, T3: ctx.PH.T3, T5: ctx.PH.T5 };
}

function fixture(five = false) {
  const f = load(five), { game, G, api, T3, T5 } = f;
  if (five) T5.start({ home: 'LAL', away: 'BOS', human: 0 });
  else T3.start({ slots: ['curry', 'edwards', 'jokic', 'luka', 'kobe', 'giannis'].map(arch => ({ arch, role: 'human' })), replay: false, clock: 0, target: 999 });
  const p = G.players[1], from = G.players[0];
  function reset(seed = 7, cpu = false) {
    game.seed(Math.imul(seed, 7919));
    Object.assign(G, { phase: 'live', time: 5, needClear: false, illId: -1, off: 0, floats: [], lastShot: null, shotClock: 24, replay: null });
    Object.assign(G.fx, { hit: 0, slow: 0 });
    for (const q of G.players) Object.assign(q, { x: q.tm ? 7 : -7, y: 3, z: 0, vz: 0, vx: 0, vy: 0, hasBall: false, action: null, stun: 0, off: false, stam: 100, ib: null, cq: null, finQ: null, ctrl: 'p1', prev: { a1: false, a2: false, a3: false } });
    Object.assign(p, { x: 0, y: api.HOOP.y - 2, vy: 4, ctrl: cpu ? 'cpu' : 'p1', h: 2.1 });
    Object.assign(p.r, { dunk: 0.98, sdunk: 0.98, vert: 0.95, leap: 0.95, lay: 0.9, hnd: 0.9 });
    Object.assign(from, { x: -3, y: api.HOOP.y - 5 });
    Object.assign(G.ball, { state: 'held', holder: p.id, x: p.x, y: p.y, z: 2.5, vx: 0, vy: 0, vz: 0, dead: false, shot: null, wasShot: false, noPick: 0 });
    p.hasBall = true;
    return { kind: 'alley', from, to: p, duration: 0.6, T: 0.6, t: 0 };
  }
  return { ...f, p, from, reset };
}

{
  const { G, input, pad, events, ctx } = load();
  const room = fs.readFileSync(path.join(__dirname, '../js/rooms.js'), 'utf8');
  const clean = vm.runInContext(room.slice(room.indexOf('  function cleanInput('), room.indexOf('  function incoming(')) + '\ncleanInput;', ctx);
  assert(!('alleyX' in clean({ alleyX: true, alleyB: true })));
  assert(!('alleyB' in input.read3(true)));
  for (const team of [false]) {
    input.flush();
    const read = () => input.read(0, true, false);
    G.time = 1; pad.buttons[0].pressed = true;
    let o = read(); assert(!o.selfAlley && o.passKind !== 'alley');
    pad.buttons[0].pressed = false; read();
    pad.buttons[3].pressed = true; o = read();
    assert(!o.a2 && !o.selfAlley && o.passKind !== 'alley');
    pad.buttons[3].pressed = false; G.time += 0.1; read();
    pad.buttons[3].pressed = true; G.time += 0.05; o = read();
    assert(!o.a2);
    assert(team ? o.pass && o.passKind === 'alley' : o.selfAlley);
    pad.buttons[3].pressed = false; read();
    input.flush();
    G.time += 1; pad.buttons[3].pressed = true; read();
    G.time += 0.26; o = read();
    assert(!o.a2 && !o.selfAlley && o.passKind !== 'alley', 'single/held Y is no longer a finish (RT+X is)');
    G.time += 0.1; assert(!read().a2);
    pad.buttons[3].pressed = false; read();
    input.flush();
    G.time += 1; pad.buttons[3].pressed = true; read();
    pad.buttons[3].pressed = false; G.time += 0.05; read();
    G.time += 0.21; assert(!read().a2, 'a released single tap does not finish');
  }
  events.keydown({ code: 'KeyV' }); assert(input.read(0, true, false).selfAlley);
  events.keydown({ code: 'Numpad4' }); assert(input.read(1, true, false).selfAlley);
  console.log('PASS: double-tap Y initiates self alleys; single A/Y do not, and V/Num4 remain.');
}

{
  const { G, api, p, reset, TUNE } = fixture();
  const counts = { high: 0, low: 0 }, green = { high: 0, low: 0 }, grades = new Set();
  const N = 128;
  for (const mode of ['high', 'low']) for (let seed = 1; seed <= N; seed++) {
    const P = reset(seed);
    if (mode === 'low') Object.assign(p.r, { dunk: 0.15, sdunk: 0.15, vert: 0.15, hnd: 0.15, lay: 0.3 });
    assert(api.alleyFinish(P, mode === 'high' ? 0.95 : 0.2));
    assert(p.action?.alley && !p.ib && !p.cq);
    grades.add(P.finish.grade);
    if (P.finish.grade === 'green') green[mode]++;
    if (mode === 'high') {
      const grade = P.finish.grade, error = P.finish.error;
      const cpu = reset(seed, true); api.alleyFinish(cpu, 0.95);
      assert.equal(cpu.finish.grade, grade); assert.equal(cpu.finish.error, error, 'human and CPU use identical seeded grading');
    }
    // 低控球者还可能在自动收球阶段自己掉球。只接受游戏实际产生的掉球事件，仍然不能一直拿着球不结束。
    let fumbled = false;
    for (let i = 0; i < 240 && !G.lastShot && !fumbled; i++) {
      api.step(G.players.map(() => api.zeroInp()), 1 / 60);
      fumbled = G.ball.state === 'loose' && G.ball.poke?.self && G.ball.poke.from === p.id;
    }
    if (fumbled) { assert.equal(mode, 'low'); continue; }
    assert(G.lastShot, 'automatic layup/dunk must complete without input');
    assert.equal(G.lastShot.e, null, 'automatic grades must not be published as player release errors');
    assert(!/很早|稍早|很晚|稍晚|完美|松手|绿区/.test(G.lastShot.tl + G.lastShot.reason));
    assert(!G.floats.some(f => /很早|稍早|很晚|稍晚|完美/.test(f.text)));
    if (G.lastShot.made) { counts[mode]++; assert.equal(G.lastShot.name, '空接'); }
    assert(!G.floats.some(f => f.alleyPrompt));
  }
  assert(green.high > green.low && counts.high > counts.low, JSON.stringify({ counts, green }));
  assert(counts.high > 0 && counts.high < N && grades.size > 1);
  const P = reset(); api.alleyFinish(P, 0.95);
  const makes = G.stats[p.id].alley || 0;
  api.scoreBy(p.id, 2, 'dunk', '暴扣得分', p.action);
  assert.equal(G.banner.text, '空接'); assert.equal(G.stats[p.id].alley, makes + 1);
  api.scoreBy(p.id, 2, 'lay', '上篮', p.action);
  assert.equal(G.banner.text, '空接'); assert.equal(G.stats[p.id].alley, makes + 2);
  assert(!TUNE.list().some(d => d.k === 'l1_alleyWait'));
  console.log(`PASS: ${N} seeded automatic finishes: high ${counts.high} makes/${green.high} green, low ${counts.low} makes/${green.low} green; human/CPU grading identical, names/stats retained.`);
}

{
  const { ctx, game, G, api, p, reset, TUNE } = fixture();
  reset(); const open = api.alleyWindow(p).width, d = G.players[3];
  Object.assign(d, { x: 0, y: api.HOOP.y - 0.1 });
  const rim = api.alleyWindow(p).width;
  Object.assign(d, { x: p.x, y: p.y }); assert(api.alleyWindow(p).width < rim && rim < open);
  const base = api.alleyWindow(p).width;
  TUNE.set('l1_alleyWindow', 0.15); assert(api.alleyWindow(p).width > base);
  p.arch = Object.values(game.ARCH).find(a => ctx.PH.PT.of(a).id === 'lob'); assert(p.arch);
  const lob = api.alleyWindow(p).width;
  TUNE.set('l1_alleyLob', 0); assert(lob > api.alleyWindow(p).width);
  let fumbles = 0;
  for (let seed = 1; seed <= 128; seed++) {
    const P = reset(seed); Object.assign(d, { x: p.x, y: p.y });
    Object.assign(p.r, { dunk: 0.1, vert: 0.1, hnd: 0.1 });
    api.alleyFinish(P, 0.1); if (G.ball.state === 'loose') fumbles++;
  }
  assert(fumbles > 0 && fumbles < 128);
  console.log('PASS: pressure, lob type and tuning still affect automatic grade thresholds; contested weak catches can fumble.');
}

{
  const { G, api, p, reset } = fixture(true);
  for (const cpu of [false, true]) for (let seed = 1; seed <= 16; seed++) {
    const P = reset(seed, cpu);
    Object.assign(p, { x: 0.1, y: api.HOOP.y - 0.15 });
    assert(!api.startFinish(p, api.zeroInp(), 'auto', 'a2', true), 'grounded finishing keeps its minimum range');
    assert(api.alleyFinish(P, 0.9), 'aerial catches directly under the rim can finish');
    assert(p.action.alley);
    reset(seed, cpu); p.y = api.HOOP.y - 5;
    assert(!api.alleyFinish({ kind: 'alley', from: G.players[0], to: p }, 0.9), 'distant catches still cannot force a finish');
  }
  for (let seed = 1; seed <= 32; seed++) {
    const P = reset(seed);
    p.y = api.HOOP.y - 4;
    Object.assign(G.players[5], { x: 0, y: api.HOOP.y });
    Object.assign(p.r, { dunk: 0.1, vert: 0.1, hnd: 0.1 });
    api.alleyFinish(P, 0.1);
    assert(p.hasBall, 'a defender camping the rim cannot fumble an uncontested catch four metres away');
  }
  let fumbles = 0;
  for (let seed = 1; seed <= 128; seed++) {
    const P = reset(seed), d = G.players[5];
    Object.assign(d, { x: p.x, y: p.y });
    Object.assign(p.r, { dunk: 0.1, vert: 0.1, hnd: 0.1 });
    api.alleyFinish(P, 0.1);
    if (!p.hasBall) {
      assert.equal(P.finish.grade, 'bad');
      assert(api.contestOf(p, d, 'in') > 0);
      fumbles++;
    }
  }
  assert(fumbles > 0 && fumbles < 128, '5V5 bad grades under actual contest can still fumble');
  console.log('PASS: close aerial catches bypass only the grounded minimum range; distant catches remain rejected; 5V5 fumbles require a bad grade and catch contest, not rim-only pressure.');
}

{
  const totals = {};
  const N = 32;
  for (const scenario of ['rolling', 'contested']) {
    const count = totals[scenario] = { passes: 0, finishes: 0, shots: 0, fumbles: 0, close: 0 };
    for (let seed = 1; seed <= N; seed++) {
      const { G, game, T5, api, events } = load(true);
      game.seed(seed * 7919);
      T5.start({ home: 'LAL', away: 'BOS', human: 0 });
      const T = T5.T, from = T.tm[0].on[0], to = T.tm[0].on[4];
      Object.assign(T, { phase: 'live', phaseT: 1, time: 5, trans: false, prev: {}, yDown: null });
      Object.assign(G, { phase: 'live', time: 5, off: 0, needClear: false, shotClock: 24 });
      for (const p of G.players) Object.assign(p, { x: (p.slot % 2 ? 1 : -1) * (4 + p.slot * 0.2), y: 5 + p.slot, hasBall: false, action: null, stun: 0, z: 0, vz: 0, vx: 0, vy: 0 });
      Object.assign(from, { x: -3, y: 6, hasBall: true, face: 1 });
      Object.assign(to, { x: scenario === 'rolling' ? 2 : 1, y: scenario === 'rolling' ? 6.8 : 9.2, vy: 3, speed: 3 });
      to.f5.cut = { tx: 0, ty: 11.4, until: 8 };
      if (scenario === 'contested') Object.assign(T.tm[1].on[4], { x: 1.5, y: 9.5 });
      Object.assign(G.ball, { state: 'held', holder: from.id, x: from.x, y: from.y, z: 1.2, dead: false });
      T5.setCtl(from, 'manual');
      let P, finished = false;
      const finish = api.alleyFinish;
      api.alleyFinish = (pass, quality) => {
        if (api.distHoop(pass.to) < 0.45) count.close++;
        const ok = finish(pass, quality);
        if (ok) { count.finishes++; finished = true; }
        if (!pass.to.hasBall) {
          count.fumbles++;
          assert.equal(pass.finish.grade, 'bad');
          assert(G.players.some(p => p.tm !== pass.to.tm && !p.off && api.contestOf(pass.to, p, 'in') > 0));
        }
        return ok;
      };
      const tick = () => { T5.tick(1 / 120); if (T.ps) P = T.ps; };
      events.keydown({ code: 'KeyI' }); tick();
      events.keyup({ code: 'KeyI' }); for (let i = 0; i < 8; i++) tick();
      events.keydown({ code: 'KeyI' }); tick(); events.keyup({ code: 'KeyI' });
      assert.equal(P?.kind, 'alley', 'real double-I input must initiate the pass');
      assert.equal(P.to, to, 'the directional pass selects the rolling big');
      count.passes++;
      for (let i = 0; i < 360 && T.ps; i++) tick();
      if (P.rec?.res === 'fum') assert.equal(P.finish?.grade, 'bad', 'generic catch fumbles must not bypass alley grading');
      if (finished) {
        for (let i = 0; i < 480 && !G.lastShot; i++) tick();
        assert(G.lastShot && G.lastShot.who === to.id, 'a finish attempt must reach shot/block resolution');
        assert.equal(G.lastShot.name, '空接');
        count.shots++;
      }
    }
    assert(count.finishes >= N * (scenario === 'rolling' ? 0.85 : 0.65), JSON.stringify(totals));
    assert.equal(count.shots, count.finishes);
    assert(count.fumbles <= N * 0.35);
  }
  assert(totals.contested.close > 0, 'active defense must exercise the under-rim catch regression');
  console.log(`PASS: seeded real-play 5V5 double-I alleys: rolling ${totals.rolling.shots}/${N} finish attempts; contested ${totals.contested.shots}/${N}, ${totals.contested.fumbles} bad-grade fumbles, ${totals.contested.close} close catches; all finishes resolve to shots/blocks.`);
}

for (const five of [false, true]) {
  const { G, api, T3, T5, p, from, reset, input, pad } = fixture(five);
  reset(); p.hasBall = false; from.hasBall = true;
  Object.assign(G.ball, { holder: from.id, x: from.x, y: from.y, z: 1.4 });
  let P, step, pressed = false;
  if (five) {
    Object.assign(T5.T, { phase: 'live', time: 5, R: {}, E: {}, qPass: null });
    T5.setCtl(from, 'manual'); assert(T5.doPass(from, p, 'alley'));
    P = T5.T.ps; P.int = null; P.er = P.leadEr = 0; P.kf = false;
    // 接球人在传球尚未到达时起跳，需要像 T5.tick 一样同步推进人体与球的物理。
    step = () => { T5.qaHumanInp(p); api.step(G.players.map(() => api.zeroInp()), 1 / 120, p); T5.qaPassUpdate(1 / 120); };
  } else {
    Object.assign(from.tendency, { accuracy: 1, pass: 1, vision: 1 });
    const tick = () => T3.tick(1 / 120, { [from.id]: { ...input.read3(true), mx: 0.7, my: 0.7 } });
    pad.buttons[3].pressed = true; tick(); assert(!T3.T.pass);
    pad.buttons[3].pressed = false; tick();
    pad.buttons[3].pressed = true; tick(); pad.buttons[3].pressed = false;
    P = T3.T.pass; assert.equal(P?.kind, 'alley'); assert.equal(P.to, p);
    step = () => {
      const tap = !pressed && P.t >= 0 && P.duration - P.t <= P.oop.lead;
      if (tap) pressed = true;
      T3.tick(1 / 120, tap ? { [p.id]: { ...api.zeroInp(), k3: { X: true } } } : {});
    };
  }
  for (let i = 0; i < 400 && G.ball.state === 'pass'; i++) step();
  assert.equal(G.ball.holder, p.id); assert.equal(p.action?.type, 'dunk');
  assert(p.z > .2 && p.action.oopAir, '空中触球后接续同次起跳');
  assert(p.action.alley && P.finish.grade !== 'bad');
  assert(P.t <= (P.duration || P.T) + 1 / 120, 'catch resolves immediately, without waiting for input');
  assert(!p.ib && !p.cq && !G.floats.some(f => f.alleyPrompt));
  console.log(`PASS: real ${five ? '5V5 automatically finishes a high pass' : '3V3 double-Y plus timed X connects in the air'} without a second shot input.`);
}

function soloFixture(mode = '2p') {
  const f = load(), { game, G, api } = f;
  if (mode === 'train') Object.assign(G.train, { role: 'off', dummy: 'none', infStam: false });
  function reset(seed = 7, x = 0, distance = 3.5, cpu = false) {
    game.newGame({ mode, arch0: 'giannis', arch1: 'joe', target: 999 });
    game.seed(Math.imul(seed, 7919)); f.input.flush();
    Object.assign(G, { phase: 'live', phaseT: 0, needClear: false, illId: -1, off: 0, chk: null, target: 999 });
    const [p, d] = G.players;
    Object.assign(p, { x, y: api.HOOP.y - distance, vx: -x / 2, vy: 4, hasBall: true, action: null, stun: 0, z: 0, vz: 0, prev: {}, ctrl: cpu ? 'cpu' : 'p1' });
    Object.assign(p.r, { dunk: 0.99, sdunk: 0.99, vert: 0.99, hnd: 0.95 });
    Object.assign(d, { x: -6, y: 3, off: true, hasBall: false, action: null });
    Object.assign(G.ball, { state: 'held', holder: 0, x: p.x + 0.2, y: p.y, z: 1.4, dead: false });
    return { p, d };
  }
  const step = (input = {}) => game.tick(1 / 120, p => ({ ...api.zeroInp(), ...(p.id === 0 ? input : {}) }));
  return { ...f, reset, step };
}

for (const mode of ['2p', 'train']) {
  const { G, game, api, reset, pad } = soloFixture(mode), { p } = reset();
  pad.buttons[0].pressed = true; game.tick(1 / 120); assert(!G.ball.selfAlley);
  pad.buttons[0].pressed = false;
  pad.buttons[3].pressed = true; game.tick(1 / 120); assert(!G.ball.selfAlley && !p.action);
  pad.buttons[3].pressed = false; game.tick(1 / 120);
  pad.buttons[3].pressed = true; game.tick(1 / 120); pad.buttons[3].pressed = false;
  const P = G.ball.selfAlley; assert(P && !P.glass && !p.hasBall);
  for (let i = 0; i < 300 && G.ball.selfAlley; i++) game.tick(1 / 120);
  assert(!G.ball.selfAlley && p.action?.alley && p.action.type === 'dunk');
  assert(!p.ib && !p.cq && P.t <= P.duration + 1 / 120);
  assert(!G.floats.some(f => f.alleyPrompt));
  const makes = G.stats[p.id].alley || 0;
  api.scoreBy(p.id, 2, 'dunk', '暴扣得分', p.action);
  assert.equal(G.stats[p.id].alley, makes + 1); assert.equal(G.banner.text, '空接');
  console.log(`PASS: human ${mode === 'train' ? 'training' : '1V1'} double-Y self toss auto-runs and finishes without receiver input; A/single Y do not toss.`);
}

{
  const { G, api, reset, step } = soloFixture();
  for (const [x, distance] of [[0, 5.5], [2.5, 3.5], [-2.5, 3.5]]) {
    reset(7, x, distance); step({ selfAlley: true });
    const P = G.ball.selfAlley; assert(P?.glass);
    for (let i = 0; i < 300 && G.ball.selfAlley && !P.bounced; i++) step();
    assert(P.bounced, 'glass trajectory must actually hit the backboard');
    const gx = P.tx + (P.x - P.tx) * (P.gy - P.ty) / (2 * P.gy - P.y - P.ty);
    assert(Math.abs(P.gx - Math.max(-.9, Math.min(.9, gx))) < 1e-7, 'self toss reflects toward the catch, within board width');
    assert(Math.hypot(G.ball.x - P.gx, G.ball.y - P.gy, G.ball.z - P.gz) < 1e-7, 'preserve the contact frame');
    step();
    assert(G.ball.vy < 0 && G.ball.y < P.gy, 'self toss leaves the board after contact');
  }
  for (const distance of [1, 8]) {
    reset(7, 0, distance); step({ selfAlley: true });
    assert.equal(G.ball.state, 'held'); assert(!G.ball.selfAlley);
  }
  let pair = reset(); pair.p.vx = pair.p.vy = 0;
  step({ selfAlley: true }); assert(!G.ball.selfAlley);
  pair = reset(); G.phase = 'check'; step({ selfAlley: true }); assert(!G.ball.selfAlley);
  pair = reset(); step({ selfAlley: true });
  pair.d.off = false;
  for (let i = 0; i < 100 && G.ball.selfAlley; i++) {
    Object.assign(pair.d, { x: G.ball.x, y: G.ball.y, z: 1, stun: 0 }); step();
  }
  assert.equal(G.ball.holder, pair.d.id); assert.equal(G.stats[pair.d.id].stl, 1);
  assert(!pair.p.hasBall && !G.ball.selfAlley);
  pair = reset(); step({ selfAlley: true });
  for (let i = 0; i < 300 && G.ball.selfAlley; i++) { pair.p.stun = 1; step(); }
  assert.equal(G.ball.state, 'loose', 'a failed self catch must not resume dribbling'); assert(!pair.p.hasBall);
  console.log('PASS: self toss chooses glass by distance/angle, bounces off glass, ignores invalid range/stationary/dead-ball commands, can be intercepted, and drops failed catches loose.');
}

{
  const { G, game, reset, TUNE } = soloFixture('cpu');
  let attempts = 0;
  const N = 128;
  for (let seed = 1; seed <= N; seed++) {
    reset(seed, 0, 6, true);
    for (let i = 0; i < 180 && !G.ball.selfAlley && !G.players[0].action && G.phase === 'live'; i++) game.tick(1 / 120);
    if (G.stats[0].selfAlley) {
      attempts++;
      const P = G.ball.selfAlley;
      for (let i = 0; i < 300 && G.ball.selfAlley; i++) game.tick(1 / 120);
      assert(P.finish.grade);
      assert(G.players[0].action?.alley || G.ball.state === 'loose' || G.lastShot);
    }
  }
  assert(attempts > 0 && attempts < N, `CPU self tosses ${attempts}/${N}`);
  TUNE.set('l1_selfAlleyCpu', 0); reset(7, 0, 6, true);
  for (let i = 0; i < 180 && !G.players[0].action && G.phase === 'live'; i++) game.tick(1 / 120);
  assert(!G.stats[0].selfAlley);
  console.log(`PASS: seeded CPU 1V1 approaches self-toss ${attempts}/${N} times; zero attempt-rate tuning disables it.`);
}
