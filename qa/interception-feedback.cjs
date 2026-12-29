const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');

function fixture(mode, local = 0) {
  const sounds = [], text = [], rectangles = [], strokes = [];
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
  ctx.window = ctx; ctx.addEventListener = () => {}; ctx.navigator = { getGamepads: () => [] };
  ctx.traceSnap = (draw, q, center, project) => {
    if (!q.interceptSnap) return draw(q, center, project);
    const start = rectangles.length, drawn = draw(q, center, project);
    strokes.push({ q, center, rects: rectangles.slice(start) });
    return drawn;
  };
  vm.runInContext('Math.random = () => 0.25;', ctx);
  for (const name of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'game', 'b5', 'team3', 'team5', 'render5']) {
    let code = source(name);
    if (name === 'game') code = code.replace('begin: t5begin,', 'qaFx: fxUpdate, begin: t5begin,');
    if (name === 'render') code = code.replace('  PH.render = {', '  const rawSnap = drawInterceptSnap; drawInterceptSnap = (q, p, project) => traceSnap(rawSnap, q, p, project);\n  PH.render = {');
    if (name === 'team3') code = code.replace('PH.T3 = {', 'PH.T3 = { qaSend: send, qaPass: passStep,');
    if (name === 'team5') code = code.replace('doPass: doPass,', 'qaPass: passUpdate, doPass: doPass,');
    vm.runInContext(code, ctx, { filename: name + '.js' });
  }
  const canvas = () => ({ getContext: () => new Proxy({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: () => ({ addColorStop() {} }),
    measureText: s => ({ width: s.length * 12 }),
    fillRect(x, y, w, h) { rectangles.push({ x, y, w, h, col: this.fillStyle }); },
    fillText: (s, x, y, max) => text.push({ s, x, y, max })
  }, { get: (o, k) => o[k] ?? (() => {}) }) });
  ctx.document = { createElement: canvas };
  const PH = ctx.PH, game = PH.game, G = game.G;
  PH.render.init(canvas());
  PH.audio = { play: s => sounds.push(s), vo() {}, voPreload() {} };
  game.seed(7);
  if (mode === 3) {
    const slots = ['curry', 'edwards', 'jokic', 'lebron', 'durant', 'giannis'].map((arch, i) => ({ arch, role: i === 0 || i === 3 ? 'human' : 'cpu' }));
    PH.T3.start({ slots, local: local < 0 ? -1 : local * 3, target: 21, clock: 24, replay: false });
  } else PH.T5.start({ home: 'LAL', away: 'BOS', human: local });
  return { PH, G, game, sounds, text, rectangles, strokes };
}

function roomHarness(f, slot, role, compact) {
  const main = source('main');
  const messages = [], copy = value => JSON.parse(JSON.stringify(value));
  const ctx = vm.createContext({ G: f.G, GM: f.game, PH: f.PH, localSlot: slot, performance: { now: () => 0 },
    room: { role, active: true, fxRound: compact ? 1 : 0, links: new Map([[3, true]]) },
    rooms: { broadcast: msg => messages.push(copy(msg)), relaying: () => false, deltaOk: () => false, congested: () => false },
    netFrame: 0, netSent: 0 });
  vm.runInContext(main.slice(main.indexOf('  const NET_STATE ='), main.indexOf('  function roomAction(')), ctx);
  vm.runInContext(main.slice(main.indexOf('  function flushRoomState()'), main.indexOf('  function aiAllowed()')), ctx);
  vm.runInContext('resetRoomAudio()', ctx);
  return {
    flush: () => { vm.runInContext('netFrame += 3; flushRoomState()', ctx); return messages.splice(0); },
    receive: msg => { ctx.packet = copy(msg); vm.runInContext("if (packet.type === 'effects') playRoomEffects(packet); else roomState(packet.state)", ctx); }
  };
}

const contactSounds = ['interceptGood', 'interceptBad', 'interceptRecover', 'interceptSlow', 'steal', 'possGain', 'possLost'];
function networkPerspectives(host, room, hostTeam, stealing, by, compact) {
  const messages = room.flush(), state = messages.find(m => m.type === 'state');
  const events = compact ? messages.find(m => m.type === 'effects') : state.state;
  assert.deepEqual(events.audio.filter(e => e[0] === 'intercept'), [['intercept', stealing]]);
  assert(!events.audio.some(([type, s]) => type === 'poss' || type === 'play' && contactSounds.includes(s)), 'Never relay host-resolved or duplicate sound');
  if (compact) {
    assert(!state.state.audio && !state.state.fx.parts);
    assert.equal(events.particles.filter(e => e[0] === 'part' && e[1]?.interceptSnap === 'catch').length, 1);
  }
  const refresh = room.flush();
  assert(!refresh.some(m => m.type === 'effects' || m.state?.audio?.length), 'Next state cannot relay the same event');
  for (const local of [0, 1, -1]) {
    const guest = fixture(3, local), client = roomHarness(guest, local < 0 ? -1 : local * 3, 'guest', compact);
    // 真实 effects 与 state 分通道；晚到的效果也必须只有一次且按客机视角染色。
    const ordered = compact && local === 1 ? [...messages].reverse() : messages;
    ordered.forEach(client.receive);
    const expected = local < 0 ? { col: '#5ee0ff', sound: 'steal' } : local === stealing ? { col: '#7dff8a', sound: 'interceptGood' } : { col: '#ff6b5e', sound: 'interceptBad' };
    const F = guest.G.fx;
    assert.equal(F.actionZoom?.filter(q => q.kind === 'Steal' && q.id === by).length, 1, '客机获得同一处确权触点');
    assert.deepEqual(guest.sounds.filter(s => contactSounds.includes(s)), [expected.sound]);
    assert.equal(F.slow, host.G.fx.slow);
    assert.equal(F.hit, host.G.fx.hit);
    assert.equal(F.slowScale, host.G.fx.slowScale);
    assert.equal(F.possession, undefined); assert.equal(F.flash, 0); assert.equal(F.shake, 0);
    const contacts = F.parts.filter(q => q.interceptTeam === stealing);
    assert.equal(contacts.length, 1, 'one network anchor; no cluster of particles over the ball');
    assert.equal(contacts[0].interceptSnap, 'catch'); assert.equal(contacts[0].interceptBy, by);
    assert.equal(contacts[0].col, expected.col);
    assert.equal(guest.G.players.find(p => p.ring)?.tm ?? -1, local);
    guest.sounds.length = 0;
    refresh.forEach(client.receive);
    assert.equal(guest.G.fx.actionZoom?.length, 1, '重复快照不会叠加推镜');
    assert(guest.G.fx.parts.filter(q => q.interceptTeam === stealing && !q.interceptWhite).every(q => q.col === expected.col));
    assert.equal(guest.sounds.length, 0, 'State refresh must not replay the cue');
  }
  assert(host.G.fx.parts.filter(q => q.interceptTeam === stealing && !q.interceptWhite).every(q => q.col === (stealing === hostTeam ? '#7dff8a' : '#ff6b5e')), 'Guest recoloring must not mutate host state');
  console.log(`PASS online 3V3 ${compact ? 'effects' : 'snapshot'}: host=${hostTeam}, interceptor=${stealing}; both teams and spectator hear one cue and see the catch at its owner.`);
}

function interception(mode, local, stealing, result = 'int', network = '') {
  const f = fixture(mode, local), { PH, G, game, sounds } = f;
  const compact = network === 'effects', room = network ? roomHarness(f, local * 3, 'host', compact) : null;
  if (room) game.isOnline = () => true;
  const api = mode === 3 ? PH.T3 : PH.T5, T = api.T;
  const fromTeam = 1 - stealing, from = G.players.find(p => p.tm === fromTeam);
  const to = G.players.find(p => p.tm === fromTeam && p !== from);
  const d = mode === 5 && local === stealing ? T.ctl : G.players.find(p => p.tm === stealing);
  Object.assign(G, { phase: 'live', off: fromTeam, banner: null }); Object.assign(T, { phase: 'live', off: fromTeam });
  for (const p of G.players) Object.assign(p, { x: -7, y: -12, hasBall: false, stun: 0, action: null });
  Object.assign(from, { x: -3, y: 4, face: 0, hasBall: true });
  Object.assign(to, { x: 3, y: 4, vx: 0, vy: 0, speed: 0 });
  Object.assign(d, { x: 0, y: 4, face: Math.PI });   // 迎着传球，测试接稳后的反馈
  Object.assign(G.ball, { state: 'held', holder: from.id, x: -3, y: 4, z: 1.2, dead: false });
  sounds.length = 0;
  let spot;
  const original = game.t5.passIntercept;
  game.t5.passIntercept = (...args) => {
    const k = PH.rig(d), distance = h => Math.hypot(h[0] - G.ball.x, h[1] - G.ball.y, h[2] - G.ball.z);
    spot = (args[2] || (distance(k.handL) < distance(k.handR) ? k.handL : k.handR)).slice();
    const before = { flash: G.fx.flash, shake: G.fx.shake, playerFlash: d.flash, rings: G.fx.rings.length, floats: G.floats.length, banner: G.banner };
    const clocks = [G.fx.hit, G.fx.slow, G.time, G.shotClock, T.time];
    original(...args);
    assert.deepEqual([G.fx.hit, G.fx.slow, G.time, G.shotClock, T.time], clocks, 'the catch accent must not stop or rescale simulation');
    assert.equal(G.fx.flash, before.flash); assert.equal(G.fx.shake, before.shake); assert.equal(d.flash, before.playerFlash);
    assert.equal(G.fx.rings.length, before.rings); assert.equal(G.floats.length, before.floats); assert.equal(G.banner, before.banner);
  };
  if (mode === 3) {
    assert(api.qaSend(from, to));
    assert(!G.fx.parts.some(q => q.interceptTeam != null), 'No spark before contact');
    if (result === 'miss') d.stun = 1;
    game.t5.rnd = () => 0;
    // 走实际帧，避免把最后半段的手部引导和一次截传窗口跳过去。
    for (let i = 0; i < 90 && G.ball.state === 'pass'; i++) api.qaPass(1 / 60);
  } else {
    assert(api.doPass(from, to, 'chest'));
    const P = T.ps;
    api.qaPass(P.windup);
    P.T = 0.02; P.int = { d, u: 0.5, ch: 1, done: false };
    PH.T5.TV.t5_int_grab = result === 'defl' ? 0 : 10;
    PH.T5.TV.t5_int_deflD = 10; PH.T5.TV.t5_int_defl = 1;
    if (result === 'miss') d.stun = 1;
    assert(!G.fx.parts.some(q => q.interceptTeam != null), 'No spark before contact');
    api.qaPass(0.010001);
  }
  if (result !== 'int') {
    assert(!G.fx.actionZoom?.length, '漏接和只拨出去的传球不推镜');
    assert(!G.fx.hit && !G.fx.slow, '没拿稳的球不能触发慢镜');
    assert.equal(G.fx.possession, undefined);
    assert(!G.fx.parts.some(q => q.interceptTeam != null));
    assert(!sounds.some(s => s.startsWith('intercept')));
    assert.equal(G.stats[d.id].stl, 0);
    if (result === 'defl') assert(sounds.includes('poke') && !sounds.includes('steal'), '拨出只播碰球音');
    return;
  }
  assert.equal(G.ball.holder, d.id); assert.equal(G.off, stealing);
  const zoom = G.fx.actionZoom?.filter(q => q.kind === 'Steal');
  assert(zoom?.length === 1 && zoom[0].id === d.id);
  assert.deepEqual([zoom[0].x, zoom[0].y, zoom[0].z], [G.ball.x, G.ball.y, G.ball.z], '包括 5V5 翻场，推镜仍对准真实收球点');
  const speed = Math.hypot(d.vx,d.vy), lead = speed > .8 ? .45/speed : 0;
  assert(Math.hypot(zoom[0].ax-d.x-d.vx*lead, zoom[0].ay-d.y-d.vy*lead, zoom[0].az-d.z-d.h*.67)<1e-6,
    '推进锁定收球人上身；5V5 换边后与接球队员同向');
  assert.equal(G.stats[d.id].stl, 1); assert.equal(G.stats[from.id].tov, 1);
  assert.equal(G.fx.possession, undefined); assert.equal(G.banner, null);
  assert.equal(G.fx.flash, 0); assert.equal(G.fx.shake, 0);
  assert.equal(G.fx.rings.length, 0, 'Interceptions must not trigger ordinary pickup floor rings');
  assert.equal(G.fx.parts.length, 1, 'One hand accent; no secondary particles over the ball or ordinary pickup burst');
  assert(!sounds.includes('grab'), 'Interceptions must not play the loose-ball grab cue');
  const contacts = G.fx.parts.filter(q => q.interceptTeam === stealing);
  const marks = contacts.filter(q => q.interceptSnap === 'catch');
  assert.equal(marks.length, 1);
  const mark = marks[0];
  assert.equal(mark.interceptBy, d.id);
  assert(mark.life >= 0.32 && mark.life <= 0.36, 'contact accent lasts around one third of a second');
  assert(Math.hypot(mark.vx, mark.vy) > 0 && Math.hypot(mark.vx, mark.vy) < 1, 'contact carries a short direction vector');
  const sign = mode === 5 ? -1 : 1;
  const fromHand = q => Math.hypot(q.x - sign * spot[0], q.y - sign * spot[1], q.z - spot[2]);
  assert(fromHand(mark) < 1e-8, 'accent originates at the hand, including the 5V5 possession flip');
  assert.equal(G.floats.filter(x => x.text === (mode === 3 ? '抢断传球' : '抢断')).length, 1, 'Only the original mode-specific float remains');
  const expected = local < 0 ? 'steal' : local === stealing ? 'interceptGood' : 'interceptBad';
  assert.deepEqual(sounds.filter(s => contactSounds.includes(s)), [expected]);
  assert.equal(G.fx.hit, game.K.stlPassHitT);
  assert.equal(G.fx.slow, game.K.stlPokeSlowT);
  assert.equal(G.fx.slowScale, game.K.stlPokeSlowK);
  if (network) networkPerspectives(f, room, local, stealing, d.id, compact);

  for (const camera of mode === 3 ? ['half-court'] : ['broadcast', '2k']) {
    f.text.length = f.rectangles.length = f.strokes.length = 0;
    if (mode === 3) PH.render.render(G);
    else { T.cam.preset = camera; PH.render5.render(T, 1 / 60); }
    assert(!f.text.some(q => /抢断！攻防转换|获得球权/.test(q.s)), `${camera}: no possession banner`);
    const stroke = f.strokes.find(s => s.q === mark);
    assert(stroke, camera + ': match renderer must paint the catch accent');
    const { rects, center } = stroke;
    assert(rects.length > 1, camera + ': multiple visible strokes come from the same anchor');
    assert(rects.some(r => r.col === mark.col), camera + ': accent uses the team-relative color');
    assert(new Set(rects.map(r => r.col)).size >= 2, camera + ': clear separation between contact and court');
    const clearRadius = PH.render.BALL_R * center.s / 2;
    assert(rects.every(r => Math.hypot(Math.max(r.x - center.x, center.x - r.x - r.w, 0),
      Math.max(r.y - center.y, center.y - r.y - r.h, 0)) >= clearRadius),
      camera + ': keep at least the inner half of the projected ball free of paint');
    assert(rects.every(r => Math.hypot(r.x - center.x, r.y - center.y) <= Math.max(36, center.s)),
      camera + ': keep the effect near the projected contact rather than on the screen');
  }
  assert.equal(PH.render.particleSize({ s: 2 }, 48), 2, 'Ordinary particles retain their size');
  for (let i = 0; i < 18; i++) game.t5.qaFx(1 / 60);
  assert(G.fx.parts.includes(mark), 'contact remains legible at 0.3 seconds');
  for (let i = 0; i < 6; i++) game.t5.qaFx(1 / 60);
  assert(!G.fx.parts.some(q => q.interceptTeam != null), 'no lingering catch highlight');
  assert.equal(PH.render.drawPossession, undefined);
  console.log(`PASS ${mode}V${mode}: local=${local}, interceptor=${stealing}; one hand accent, ${expected}, one shared beat, one steal/turnover.`);
}

for (const mode of [3, 5]) {
  for (const local of [0, 1, -1]) for (const stealing of [0, 1]) interception(mode, local, stealing);
  interception(mode, 0, 1, 'miss');
}
interception(5, 0, 1, 'defl');
console.log('PASS stunned defenders do not trigger interception feedback; 5V5 deflections only play contact audio.');
for (const network of ['snapshot', 'effects']) for (const host of [0, 1]) for (const stealing of [0, 1]) interception(3, host, stealing, 'int', network);

function missedPassRecovery(result, online) {
  const f = fixture(3, 0), { PH, G, game, sounds } = f;
  const api = PH.T3, T = api.T, fromTeam = result === 'ours' ? 1 : 0;
  const from = G.players[fromTeam * 3], to = G.players[from.id + 1];
  const same = result === 'same', taker = G.players[(same ? fromTeam : 1 - fromTeam) * 3 + 2];
  const room = online ? roomHarness(f, 0, 'host', true) : null;
  if (room) game.isOnline = () => true;
  Object.assign(G, { phase: 'live', off: fromTeam, intro: null, banner: null });
  Object.assign(T, { phase: 'live', off: fromTeam });
  for (const p of G.players) Object.assign(p, { x: -7, y: 11, hasBall: false, stun: 0, action: null });
  Object.assign(from, { x: -3, y: 4, face: 0, hasBall: true });
  Object.assign(to, { x: 3, y: 4 });
  Object.assign(G.ball, { state: 'held', holder: from.id, x: -3, y: 4, z: 1.2, dead: false });
  sounds.length = 0;
  assert(api.qaSend(from, to));
  to.stun = 1;
  for (let i = 0; i < 90 && G.ball.state === 'pass'; i++) api.qaPass(1 / 60);
  assert.equal(G.ball.state, 'loose'); assert.equal(T.missedPass, from);
  assert(!G.fx.parts.some(q => q.interceptSnap));
  assert(!sounds.some(s => contactSounds.includes(s)), 'Fumble alone does not reward possession');
  assert.equal(G.fx.slow, 0);
  Object.assign(taker, { x: G.ball.x, y: G.ball.y });
  game.t5.pickup(taker);
  assert.equal(G.ball.holder, taker.id); assert.equal(G.off, taker.tm); assert.equal(T.missedPass, null);
  assert.equal(G.stats[from.id].tov, +!same, 'Missed-pass turnover credit does not change');
  assert.equal(G.stats[taker.id].stl, 0, 'Recovering a missed pass is not an additional steal in the box score');
  const beat = !same;
  assert.equal(G.fx.hit, beat ? game.K.stlPassHitT : 0);
  assert.equal(G.fx.slow, beat ? game.K.stlPokeSlowT : 0);
  if (beat) assert.equal(G.fx.slowScale, game.K.stlPokeSlowK);
  const expected = same ? [] : [result === 'ours' ? 'interceptGood' : 'interceptBad'];
  assert.deepEqual(sounds.filter(s => contactSounds.includes(s)), expected);
  const contacts = G.fx.parts.filter(q => q.interceptSnap);
  assert.equal(contacts.length, +!same);
  if (!same) {
    assert.equal(G.poss.why, 'recover');
    assert.equal(contacts[0].interceptBy, taker.id);
    assert.equal(contacts[0].col, result === 'ours' ? '#7dff8a' : '#ff6b5e');
    assert.equal(G.fx.actionZoom?.filter(q => q.kind === 'Steal' && q.id === taker.id).length, 1);
  } else assert.equal(G.fx.actionZoom?.length || 0, 0);
  if (room) networkPerspectives(f, room, 0, taker.tm, taker.id, true);
}
for (const result of ['ours', 'theirs', 'same']) missedPassRecovery(result, false);
for (const result of ['ours', 'theirs']) missedPassRecovery(result, true);
console.log('PASS 3V3 missed pass: both teams get a single beat on takeover, never for same-team pickup.');

for (const mode of [3, 5]) {
  for (const ctrl of ['p1', 'cpu']) {
    const { G, game, PH, sounds } = fixture(mode, 0);
    const p = mode === 5 ? PH.T5.T.ctl : G.players[0];
    p.ctrl = ctrl;
    Object.assign(G, { phase: 'live', off: p.tm });
    G.fx.parts.length = 0; G.fx.rings.length = 0; sounds.length = 0;
    Object.assign(G.ball, { state: 'loose', holder: -1, x: p.x, y: p.y, z: 1, wasShot: false });
    game.t5.pickup(p, 'intercept');
    assert.equal(G.ball.holder, p.id);
    assert.equal(G.fx.parts.length, 0); assert.equal(G.fx.rings.length, 0); assert(!sounds.includes('grab'));
    p.ctrl = ctrl;
    Object.assign(G.ball, { state: 'loose', holder: -1, wasShot: false });
    game.t5.pickup(p);
    assert.equal(G.ball.holder, p.id);
    assert.equal(G.fx.rings.length, ctrl === 'p1' ? 2 : 0);
    assert.equal(G.fx.parts.length, ctrl === 'p1' ? 8 : 0);
    assert.equal(sounds.filter(s => s === 'grab').length, ctrl === 'p1' ? 1 : 0);
    if (ctrl === 'p1') assert.equal(JSON.stringify(G.fx.rings.map(r => [r.R, r.T])), JSON.stringify([[1.5, 0.42], [1, 0.4]]));
  }
  console.log(`PASS ${mode}V${mode}: interception pickups suppress rings/burst/grab; subsequent ordinary human and CPU loose-ball pickups unchanged`);
}

{
  // 抢断和截传用 D03 弹簧跳点，篮板用 D02 投币叮咚。两组第二声均为我方上扬、对方下落。
  const starts = [];
  const node = () => ({ gain: {}, connect(next) { this.next = next; return next; } });
  class AudioContext {
    constructor() { this.currentTime = 1; this.sampleRate = 44100; this.destination = node(); }
    createGain() { return node(); }
    createBuffer(ch, n, rate) {
      const data = new Float32Array(n);
      return { sampleRate: rate, getChannelData: () => data };
    }
    createBufferSource() { return { ...node(), start(at) { starts.push({ buffer: this.buffer, at, gain: this.next.gain.value }); } }; }
  }
  const ctx = vm.createContext({ window: { AudioContext }, atob, performance: { now: () => 0 }, fetch: async () => ({ ok: false }) });
  for (const name of ['net-sfx', 'audio']) vm.runInContext(source(name), ctx);
  const audio = ctx.window.PH.audio;
  function brightness(data, ms) {
    let sum = 0, diff = 0;
    for (let i = 48*ms; i < 48*(ms+40); i++) {
      sum += data[i]**2;
      diff += (data[i] - data[i+1])**2;
    }
    assert(sum > 0);
    return diff / sum;
  }
  const rebound = [];
  for (const side of ['Good', 'Bad']) {
    starts.length = 0;
    audio.play('intercept' + side);
    audio.play('rebound' + side);
    rebound.push(starts[1].buffer);
    assert.deepEqual(starts.map(s => [s.at, s.gain]), [[1, 1], [1, 0.77]]);
    assert.notEqual(starts[0].buffer, starts[1].buffer);
    // 两组原声均为 312 ms，用各自的 PCM16 峰值检查音源与电平。
    const peaks = side === 'Good' ? [11819, 9668] : [9526, 8538];
    for (const [i, { buffer }] of starts.entries()) {
      assert.equal(buffer.sampleRate, 48000);
      const data = buffer.getChannelData(0);
      assert.equal(data.length, 14976);
      assert.equal(Math.round(Math.max(...data.map(Math.abs)) * 32767), peaks[i]);
      const first = brightness(data, 14), second = brightness(data, 112);
      assert(side === 'Good' ? second > first : second < first);
    }
    for (const [level, gain] of [[1, 0.68], [2, 0.84], [3, 1]]) {
      const begin = starts.length;
      audio.play('intercept' + side, level);
      audio.play('rebound' + side, level);
      assert.deepEqual(starts.slice(begin).map(s => s.gain), [gain, 0.77 * gain]);
      assert(starts.slice(begin).every((s, i) => s.buffer === starts[i].buffer));
    }
  }
  starts.length = 0;
  for (const level of [undefined, 1, 2, 3]) audio.play('reboundTip', level);
  assert.deepEqual(starts.map(s => s.gain), [1, .68, .84, 1].map(g => .77 * g));
  const tip = starts[0].buffer;
  assert(!rebound.includes(tip) && starts.every(s => s.buffer === tip && s.at === 1));
  // 统一时间窗内比较总能量，避免较短的点板按自身时长计算而显得偏响。
  const energy = b => b.getChannelData(0).reduce((sum, x) => sum + x*x, 0);
  for (const original of rebound) assert(Math.abs(10*Math.log10(energy(tip)/energy(original))) < .5);
  const data = tip.getChannelData(0);
  for (const ms of [25, 113]) {
    let cycles = 0;
    for (let i = 48*ms; i < 48*(ms+40); i++) if (data[i] <= 0 && data[i+1] > 0) cycles++;
    assert(Math.abs(cycles - 24) <= 1, '点板两拍都在 600 Hz 附近');
  }
  audio.setSfx(false);
  audio.play('reboundTip');
  assert.equal(starts.length, 4);
  console.log('PASS 抢断和截传播 D03，篮板播 D02，我方上扬、对方下落，点板独立平调且同档等响。');
}
