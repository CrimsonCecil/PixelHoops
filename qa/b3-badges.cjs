const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

function context(omitTeam3 = false) {
  const c = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
  c.window = c; c.addEventListener = () => {}; c.navigator = { getGamepads: () => [] };
  vm.runInContext('let seed=7; Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)', c);
  for (const name of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'game', 'b5', 'team5', 'team3']) {
    if (omitTeam3 && name === 'team3') continue;
    let code = fs.readFileSync(path.join(root, 'js', name + '.js'), 'utf8');
    if (name === 'team3') code = code.replace('PH.T3 = {', 'PH.T3 = { send, passStep, passRead, pickTick, startPick,');
    vm.runInContext(code, c, { filename: name + '.js' });
  }
  c.PH.game.seed(7);
  return c;
}

function fixture(key, enabled, mode = 'role') {
  const c = context(), { game: gm, T3, B5: B } = c.PH;
  const score = a => key === 'cs' ? gm.BADGE_TIER.cs(a) : B.tiersOf(a)[key] || 0;
  const best = Object.values(gm.ARCH).reduce((a, b) => score(b) > score(a) ? b : a);
  const slots = ['jokic', 'curry', 'edwards', 'giannis', 'durant', 'lebron'];
  const defender = ['dodger', 'intercept', 'anchor', 'boxout'].includes(key);
  slots[defender ? 3 : 0] = best.key;
  if (slots[0] === slots[1]) slots[1] = 'klay';
  const options = { slots: slots.map(arch => ({ arch, role: 'human' })), local: 0, clock: 24, replay: false };
  if (mode === 'manager') {
    const saved = new Map();
    c.localStorage = { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) };
    for (const name of ['r2k', 'tape', 'managerskills', 'manager', 'managercoach', 'managerrotation']) {
      vm.runInContext(fs.readFileSync(path.join(root, 'js', name + '.js'), 'utf8'), c, { filename: name + '.js' });
    }
    const manager = c.PH.manager;
    saved.set(manager.key, JSON.stringify({ ...manager.get(), team: slots.slice(0, 3), pack: null, coachId: 0 }));
    manager.sync();
    const { config, bench } = manager.begin();
    T3.start({ ...config, slots: slots.map(arch => ({ arch, role: 'cpu' })), local: 0, replay: false }, bench);
    assert.equal(T3.T.manager, bench);
  } else {
    T3.start({ ...options, teamControl: mode === 'team' });
    assert.equal(!!T3.T.control, mode === 'team');
  }
  const G = gm.G, A = gm.t5, p = G.players[0], m = G.players[1], d = G.players[3];
  Object.assign(G, { phase: 'live', needClear: false, time: 10 });
  for (const q of G.players) Object.assign(q, { x: -7, y: 1 + q.id, z: 0, hasBall: false, action: null, stun: 0, vx: 0, vy: 0 });
  p.x = 0; p.y = 6; p.hasBall = true; m.x = 4; m.y = 8;
  Object.assign(G.ball, { state: 'held', holder: p.id, x: p.x, y: p.y, z: 1.3 });
  for (const k of ['cs', ...B.KEYS]) B.dis[k] = k !== key || !enabled;
  B.tick(T3.badges, 0);
  return { c, gm, G, A, T3, B, p, m, d, tier: score(best), best };
}

function effect(key, enabled, mode) {
  const f = fixture(key, enabled, mode), { G, A, T3, B, p, m, d } = f;
  if (key === 'cs') {
    Object.assign(p, { x: 6.5, y: 10, passCatchT: G.time, passQuality: 1, catchDribbled: false });
    f.gm._dbg.startShot(p, A.zeroInp(), 'a1');
    return [p.action.V.p, p.action.V.g, p.action.t];
  }
  if (key === 'anchor') {
    Object.assign(p, { x: 0, y: 10.5, action: { type: 'layup', V: { p: 1, g: 1, c: 1, blk: 1 } } });
    Object.assign(d, { x: 0.7, y: 11 }); B.tick(T3.badges, 0);
    return [p.action.V.c, p.action.V.blk];
  }
  if (key === 'brick' || key === 'dodger') {
    p.hasBall = false; m.hasBall = true;
    Object.assign(p, { x: 0, y: 7 }); Object.assign(m, { x: 0, y: 5 });
    Object.assign(d, { x: 0.2, y: 7, vx: -3 });
    d.r.lat = d.r.def = d.tendency.help = 0.4;
    for (const q of G.players.slice(3)) q.opp = q === d ? m : p;
    T3.T.inputs[p.id] = { screen:true };
    T3.startPick(p, m, d);
    Object.assign(T3.T.pick, { phase: 'set', planted: { x: p.x, y: p.y }, at: G.time - 0.2 });
    T3.pickTick(m);
    assert(T3.T.pick.hit, 'screen must actually connect');
    return [d.screenSpeed3, d.screenSlow3 - G.time, Math.hypot(p.vx, p.vy)];
  }
  if (key === 'chaser' || key === 'boxout') {
    Object.assign(p, { x: 0, y: 10 }); Object.assign(d, { x: 0.2, y: 11 });
    B.tick(T3.badges, 0);
    assert.equal(G.h5.rebK, B.rebK, 'shared rebound range hook is installed');
    const k = G.h5.rebK(p); let calls = 0;
    G.h5.rebK = q => { calls++; return B.rebK(q); };
    p.hasBall = false;
    Object.assign(G.ball, { state: 'loose', holder: -1, wasShot: true, x: 2, y: 10, z: 1.3, vx: 0, vy: 0, vz: 0 });
    A.step(G.players.map(() => A.zeroInp()), 0.0001);
    assert(calls > 0, 'the 3V3 shared rebound loop actually applies the badge hook');
    return [k];
  }
  if (key === 'bailout') Object.assign(p, { x: 0, y: 10 });
  if (key === 'postpm') p.post = true;
  if (key === 'breaker') {
    G.off = 1; B.tick(T3.badges, 0); G.off = 0; B.tick(T3.badges, 0);
    Object.assign(p, { x: 0, y: 1 }); Object.assign(m, { x: 0, y: 11 });
  }
  Object.assign(G.ball, { x: p.x, y: p.y });
  const value = T3.passRead(p, m).value;
  assert(T3.send(p, m)); const P = T3.T.pass;
  if (key === 'needle' || key === 'intercept') {
    Object.assign(d, { x: (P.x + P.tx) / 2 + 0.05, y: (P.y + P.ty) / 2 });
    A.rnd = () => 0.999;
    const sounds = [];
    f.c.PH.audio = { play: name => sounds.push(name) };
    T3.passStep(P.duration / 2);
    assert(P.int, 'defender must reach the pass');
    if (key === 'intercept' && enabled) {
      assert(G.bpops.some(q => q.pid === d.id && q.key === key), '截传徽章仍显示');
      assert(!sounds.some(name => name === 'badge' || name.startsWith('intercept')), '未拿稳的截传尝试不响徽章音或截传音');
    }
    return [B.reachK(d, p), P.int.ch];
  }
  if (key === 'bailout' || key === 'breaker') return [P.error, P.duration, value];
  assert(!p.post, 'send clears post state after the snapshot');
  T3.passStep(P.duration);
  assert.equal(G.ball.holder, m.id, 'receiver actually catches pass');
  m.action = { type: 'shot', V: { p: 1, g: 1, c: 1, blk: 1 } };
  B.tick(T3.badges, 0);
  return [m.action.V.p, m.action.V.g];
}

{
  const { c, gm, G, T3, B, p, m } = fixture('dimer', true);
  const main = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
  Object.assign(c, { G, GM: gm, room: { fxRound:false } });
  vm.runInContext(main.slice(main.indexOf('  const NET_STATE'), main.indexOf('  function roomState')), c);
  const snapshot = () => vm.runInContext('roomSnapshot()', c);
  assert(snapshot().players.every(q => !Object.hasOwn(q, 'b5in')), 'empty provenance stays off the wire');
  assert(T3.send(p, m));
  const provenance = m.b5in;
  assert.equal(provenance.from, p, 'real pass retains the host passer reference');
  assert.equal(p.opp.opp, p, 'fixture contains live cyclic matchup references');
  const state = snapshot();
  assert.equal(state.players.length, 6);
  assert(state.players.every(q => !Object.hasOwn(q, 'b5in')), 'guests never receive host-only badge provenance');
  assert.equal(state.players[m.id].oppId, m.opp.id, 'matchup identity is still serialized');
  assert.equal(m.b5in, provenance, 'snapshot does not mutate host badge state');
  T3.passStep(T3.T.pass.duration);
  assert.equal(G.ball.holder, m.id);
  assert.doesNotThrow(snapshot, 'snapshot after catch also serializes');
  m.action = { type: 'shot', V: { p: 1, g: 1, c: 1, blk: 1 } };
  B.tick(T3.badges, 0);
  assert(m.action.V.p > 1 && m.action.V.g > 1, 'host receiver still gets dimer after snapshots');
  assert.equal(gm.G.mode, 't3');
  console.log('PASS: online 3V3 roomSnapshot serializes during and after a real badge pass; b5in omitted, host dimer preserved.');
}

for (const mode of ['role', 'team', 'manager']) {
  function catchShot(enabled, age = 0, dribble = false) {
    const { gm, G, T3, A, B, p, m } = fixture('dimer', enabled, mode);
    B.dis.cs = !enabled;
    Object.assign(m, { x: 6.5, y: 10 });
    assert(T3.send(p, m)); T3.passStep(T3.T.pass.duration);
    assert.equal(G.ball.holder, m.id);
    G.time += age; m.catchDribbled = dribble;
    gm._dbg.startShot(m, A.zeroInp(), 'a1');
    const a = m.action;
    for (let i = 0; i < 120 && !G.ball.shot; i++) {
      B.tick(T3.badges, 0);
      A.step(G.players.map(q => ({ ...A.zeroInp(), a1: q === m && a.t < a.ideal + 0.065 })), 1 / 60);
    }
    B.tick(T3.badges, 0);
    assert.equal(G.ball.shot?.attempt, a);
    const cs = enabled && age <= 0.6 && !dribble, dime = enabled && age <= 1.5;
    assert.equal(a.csB || 0, cs ? 4 : 0);
    assert.equal(G.bpops.filter(x => x.key === 'cs' && x.pid === m.id).length, Number(cs));
    assert.equal(G.bpops.filter(x => x.key === 'dimer' && x.pid === p.id).length, Number(dime));
    assert.equal(B.stats().st.dimer?.sh || 0, Number(dime));
    assert.equal(B.sk5(p), null);
    return [a.V.p, a.V.g, G.ball.shot.info.prob, a.vt];
  }
  const off = catchShot(false), on = catchShot(true);
  assert(on[0] > off[0] && on[1] > off[1] && on[2] > off[2] && on[3] < off[3]);
  catchShot(true, 0.61);
  catchShot(true, 1.51);
  catchShot(true, 0, true);
  console.log('PASS: catch to release, expiry and dribble gates', mode, off, on);
}

for (const spin of [true, false]) {
  function finish(enabled) {
    const { T3, G, A, B, p, m, gm } = fixture('dimer', enabled);
    Object.assign(m, { x: 0, y: 9.9, vy: 3.5 });
    assert(T3.send(p, m)); T3.passStep(T3.T.pass.duration);
    gm._dbg.startFinish(m, A.zeroInp(), 'lay', 'a1');
    const step = (held = false) => {
      B.tick(T3.badges, 0);
      A.step(G.players.map(q => ({ ...A.zeroInp(), a1: q === m && held })), 1 / 60);
    };
    step();
    const a = m.action;
    if (spin) step(true);
    else {
      // 过筐路线被补防拦在起跳侧，抵达松手时刻。
      Object.assign(a, { v: 'reverse', reverseFlight: { T: a.ideal }, reverseSide: 1, inSteps: false, t: a.ideal, relAt: 0 });
      Object.assign(m, { x: 1.3, y: 11.4, z: 0.2, vz: -1 });
      step();
    }
    for (let i = 0; i < 120 && !G.ball.shot; i++) step(i < 15);
    B.tick(T3.badges, 0);
    assert.equal(G.ball.shot.attempt, a);
    assert.equal(a.v, spin ? 'spin' : 'normal');
    assert.equal(B.stats().st.dimer?.x || 0, Number(enabled));
    assert.equal(B.stats().st.dimer?.sh || 0, Number(enabled));
    return [a.V.p, a.V.g, G.ball.shot.info.prob, a.vt];
  }
  const off = finish(false), on = finish(true);
  assert.equal(on[0], off[0] * 1.035);
  assert.equal(on[1], off[1] * 1.1);
  assert(on[2] > off[2]);
  console.log('PASS: layup conversion keeps one dimer through release', spin ? 'spin' : 'reverse', off, on);
}

for (const key of ['chaser', 'boxout']) for (const enabled of [false, true]) {
  const { G, A, B, p, d } = fixture(key, enabled);
  const chase = key === 'chaser';
  Object.assign(p, { x: 0, y: 10, hasBall: false });
  Object.assign(d, { x: 0.2, y: chase ? 5 : 11 });
  Object.assign(G.ball, { state: 'loose', holder: -1, wasShot: true, x: chase ? 0.6 : 0, y: chase ? 10 : 10.4, z: 5, vx: 0, vy: 0, vz: 0 });
  const step = () => A.step(G.players.map(() => A.zeroInp()), 0.0001);
  B.rebK(p); step();
  assert.equal(B.stats().st[key], undefined);
  assert(!G.bpops.length);
  G.ball.z = 1.3; step();
  assert.equal(G.ball.holder, chase ? (enabled ? p.id : -1) : (enabled ? d.id : p.id));
  assert.equal(B.stats().st[key]?.n || 0, Number(enabled));
  assert.equal(G.bpops.filter(x => x.key === key && x.pid === (chase ? p : d).id).length, Number(enabled));
}

{
  const { G, T3, B, p, m } = fixture('postpm', true);
  B.dis = {};
  Object.assign(p, { y: 10, post: true });
  assert(T3.send(p, m));
  for (const key of ['needle', 'postpm', 'bailout']) {
    assert.equal(G.bpops.filter(x => x.key === key && x.pid === p.id).length, 1, key);
    assert.equal(B.stats().st[key].n, 1);
  }
  console.log('PASS: simultaneous passing badges and contested rebound winners.');
}

{
  const { p, B, T3 } = fixture('cs', true);
  const odds = () => { T3._qa.setMode(p, false); return p.m3.P.spot + p.m3.P.move; };
  const on = odds();
  B.dis.cs = true;
  assert(on > odds(), '自动接投档位参与无球偏好');
  const { p: passer, B: badges, T3: team } = fixture('dimer', true);
  const org = () => { team._qa.setMode(passer, true); return passer.m3.P.org; };
  const enabled = org();
  badges.off = true;
  assert(enabled > org(), '组织偏好读取自动档位并尊重总开关');
}

for (const mode of ['role', 'manager']) for (const key of ['cs', 'dimer', 'needle', 'bailout', 'breaker', 'postpm', 'brick', 'dodger', 'intercept', 'anchor', 'chaser', 'boxout']) {
  const zero = effect(key, false, mode), top = effect(key, true, mode), f = fixture(key, true);
  assert(f.tier > 0); assert.notDeepEqual(top, zero, key + ' must affect the reachable 3V3 path');
  const direction = ['needle', 'bailout', 'breaker', 'brick', 'boxout'].includes(key) ? -1 : 1;
  assert((top[0] - zero[0]) * direction > 0, key + ' must improve its primary effect');
  console.log(`PASS ${mode} ${key} (${f.best.key}, tier ${f.tier}): ${zero.map(n => n.toFixed(6)).join('/')} -> ${top.map(n => n.toFixed(6)).join('/')}`);
}

{
  const { T3, B, p, m, G, gm } = fixture('bailout', true);
  assert.equal(T3.send(p, null), false);
  p.action = { type: 'shot', t: 0.5, released: true }; assert.equal(T3.send(p, m), false, 'no bailout after release'); p.action = null;
  p.y = 1; assert.equal(B.passState(p, m, 'chest').bailout, 0, 'outside kick window');
  p.y = 10; assert(B.passState(p, m, 'chest').bailout > 0);
  T3.stop(); assert.equal(B.reachK(p, m), 1, 'inactive session is neutral');
  G.mode = 'cpu'; assert.equal(B.rebK(p), 1, 'solo mode is neutral');
  assert.equal(B.tier(null, 'needle'), 0);
  assert.equal(gm.BADGE_TIER.cs({ three: 0 }), 0);
  console.log('PASS: empty target, released shot, out-of-context and inactive/solo badge gates.');
}

{
  const { B, T3, p, m, G } = fixture('breaker', true);
  G.off = 1; B.tick(T3.badges, 0); G.off = 0; B.tick(T3.badges, 0);
  Object.assign(p, { x: 0, y: 1 }); Object.assign(m, { x: 0, y: 11 });
  assert(B.passState(p, m, 'chest').breaker > 0);
  m.y = 9.9; assert.equal(B.passState(p, m, 'chest').breaker, 0);
  m.y = 11; G.time += 4.01; assert.equal(B.passState(p, m, 'chest').breaker, 0);
  console.log('PASS: breaker keeps the 9m minimum and 4s possession window.');
}

{
  const { T3, G, B, p, m, d, A } = fixture('intercept', true);
  assert(T3.send(p, m)); const P = T3.T.pass;
  const reach = (0.25 + d.tendency.read * 0.37 + 0.12 * d.r.stl) * (1.1 - 0.25 * p.tendency.accuracy) * B.reachK(d, p);
  const length = Math.hypot(P.tx - P.x, P.ty - P.y), u = 0.2 + 0.9 * reach / length;
  Object.assign(d, { x: P.x + (P.tx - P.x) * u, y: P.y + (P.ty - P.y) * u });
  A.rnd = () => 0.999; T3.passStep(P.duration * 0.2);
  assert(P.int.ch > 0.5, 'first contact must use closest lane distance, not near-zero edge overlap');
  console.log('PASS: interception rolls once per defender using closest lane distance, not entry-edge overlap.');
}

{
  const { gm, G, A, p, d } = fixture('cs', true);
  Object.assign(p, { x: 6.5, y: 10, passCatchT: G.time, passQuality: 1, catchDribbled: false });
  Object.assign(d, { x: 6, y: 10.5, opp: p });
  const shot = () => { gm._dbg.startShot(p, A.zeroInp(), 'a1'); return p.action.V.g; };
  const normal = shot(); p.screenSlow3 = G.time + 1;
  assert.equal(shot(), normal, 'own previous defensive slowdown is not an offensive screen bonus');
  d.screenSlow3 = G.time + 1;
  assert(shot() > normal, 'screening the shooter defender grants the shared CS extra');
  console.log('PASS: CS screen bonus follows the screened defender, not the shooter slowdown.');
}

{
  const { T3, G, B } = fixture('cs', true);
  B.dis = {};
  for (const p of G.players) p.ctrl = 'cpu';
  for (let i = 0; i < 60 * 900 && G.phase !== 'over'; i++) T3.tick(1 / 60, {});
  assert.equal(G.phase, 'over');
  assert(Number.isFinite(G.time));
  console.log('PASS: complete 3V3 game with shared badges enabled: ' + G.score.join(':') + '.');
}

{
  const snapshots = [true, false].map(omitTeam3 => {
    const c = context(omitTeam3), { T5, game } = c.PH;
    T5.start({ home: 'LAL', away: 'BOS', human: -1 });
    for (let i = 0; i < 3600; i++) T5.tick(1 / 60);
    return JSON.stringify({ state: T5.state(), text: game.toText(), badges: c.PH.B5.stats() });
  });
  assert.equal(snapshots[1], snapshots[0], 'loading the 3V3 badge path must not change a 5V5 match');
  console.log('PASS: 3600-frame seeded 5V5 state, player stats and badge stats match with and without the 3V3 module.');
}
