const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture(mode) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {}, addEventListener() {}, navigator: { getGamepads: () => [] } });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const name of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'game', 'b5', 'team5', 'team3']) {
    let code = fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
    if (name === 'game') code = code.replace('_qa: {', '_qa: { updateAction, updateBall, updatePlayer, agil, slowSkip,');
    vm.runInContext(code, ctx, { filename: name + '.js' });
  }
  const { game: gm, T3, T5 } = ctx.PH, { G, K } = gm;
  function reset(seed = 7) {
    gm.seed(seed);
    if (mode === '3V3') T3.start({ slots: ['luka', 'curry', 'jokic', 'joe', 'durant', 'giannis'].map(arch => ({ arch, role: 'cpu' })), local: -1, replay: false });
    else if (mode === '5V5') { T5.start({ human: -1 }); T5.T.phase = 'live'; }
    else gm.newGame({ mode: 'cpu', arch0: 'luka', arch1: 'joe', diff: 1 });
    const p = G.players[0], d = G.players[mode === '3V3' ? 3 : mode === '5V5' ? 5 : 1];
    Object.assign(G, { phase: 'live', off: 0, needClear: false, time: 1, shotClock: 8, cutin: null });
    Object.assign(G.fx, { hit: 0, slow: 0 });
    for (const q of G.players) {
      const slot = q.id % (G.players.length / 2);
      Object.assign(q, { ctrl: 'cpu', hasBall: false, action: null, stun: 0, cd: 0, z: 0, vz: 0, vx: 0, vy: 0, noGrabT: 0, x: slot % 2 ? -5 : 5, y: 10 + slot * 0.3 + (q.tm || 0) * 0.6 });
    }
    Object.assign(p, { x: 0, y: 6, face: Math.PI / 2, handX: 0.33, hasBall: true, opp: d });
    Object.assign(d, { x: 0.8, y: 6.6, opp: p, face: -Math.PI / 2 });
    p.r.badges = []; d.r.badges = []; d.r.stl = 0.5;
    Object.assign(p.ai, { call: 'drive', callLost: false, pm: { drive: 0 } });
    Object.assign(G.ball, { state: 'held', holder: p.id, dead: false, wasShot: false, poke: null, x: p.x, y: p.y, z: 0.8, noPick: 0 });
    Object.assign(K, { stlB0: 100, stlMax: 1 });
    return { p, d };
  }
  function hit(d) {
    d.action = { type: 'steal', t: K.stlHitT, T: K.stlT };
    gm._qa.updateAction(d, gm.t5.zeroInp(), 0);
    assert(d.action.poked, 'successful shared on-ball judgement');
    return !!G.ball.poke;
  }
  const tick = () => mode === '3V3' ? T3.tick(1 / 120, {}) : mode === '5V5' ? T5.tick(1 / 120) : gm.tick(1 / 120);
  return { gm, G, K, reset, hit, tick, PH: ctx.PH, ctx };
}

const recoveryResults = [];
for (const mode of ['1V1', '3V3', '5V5']) {
  const f = fixture(mode), { gm, G, K } = f;
  {
    const defaults = { stlCl0: K.stlCl0, stlClS: K.stlClS, stlClTm: K.stlClTm }, sounds = [];
    gm.setAudioSink((type, name) => { if (type === 'play') sounds.push(name); });
    let { p, d } = f.reset();
    Object.assign(K, { stlCl0: 0, stlClS: 0, stlClTm: 0 });
    const point = [G.ball.x, G.ball.y, G.ball.z];
    assert(f.hit(d));
    const marks = G.fx.parts.filter(q => q.pokeSlash);
    assert.equal(marks.length, 1, 'one contact mark for one ball knocked loose');
    const mark = marks[0];
    assert.deepEqual([mark.x, mark.y, mark.z], point);
    assert.deepEqual([mark.vx, mark.vy, mark.vz], [G.ball.vx, G.ball.vy, G.ball.vz], 'show the actual outgoing direction');
    assert.equal(G.fx.hit, 0, '捅松时没有提前停顿');
    assert.equal(G.fx.shake, K.stlPokeShake);
    assert.equal(G.fx.slow, 0, '争球期间不提前消费慢放');
    assert.equal(sounds.filter((s) => s === 'poke').length, 1, 'one poke sound at contact');
    assert.equal(gm.pokeCue().gold, true, 'pending poke colors ball gold');
    assert.equal(p.stunK, 'daze', 'retain loose-ball recovery rules');
    assert(p.pose.strip && p.pose.stripTwist, 'the victim already recoils on the impact frame');
    assert.equal(p.stun, Math.max(0, K.stlPokeStun - K.stlPokeAg * gm._qa.agil(p)));
    const x = p.x, y = p.y;
    gm._qa.updatePlayer(p, { ...gm.t5.zeroInp(), mx: 1, my: 1 }, 0.01);
    assert.equal(p.x, x, 'stagger blocks movement toward ball');
    assert.equal(p.y, y);
    G.ball.noPick = 0; G.ball.x = p.x; G.ball.y = p.y; G.ball.z = 0.13;
    gm._qa.updateBall(0);
    assert.notEqual(G.ball.holder, p.id, 'stagger blocks pickup');
    const take = [];
    gm.setAudioSink((...args) => take.push(args));
    gm.t5.pickup(d);
    assert.deepEqual(take.filter(([key]) => key === 'intercept'), [['intercept', 1]]);
    assert.equal(G.fx.hit, K.stlPokeHitT);
    assert.equal(G.fx.slowScale, K.stlPokeSlowK);
    const start = G.time;
    let stopped = 0;
    while (G.fx.hit > 0 && stopped < 30) { f.tick(); stopped++; }
    assert(Math.abs(stopped / 120 - K.stlPokeHitT) <= 1 / 120, 'contact hold stays brief');
    assert.equal(G.time, start, 'hit stop does not advance the ball or the game clock');
    assert(mark.t > 0 && G.fx.parts.includes(mark), 'the flash is visible during the hit stop');
    assert.deepEqual([mark.x, mark.y, mark.z], mode === '5V5' ? [-point[0], -point[1], point[2]] : point, 'the flash stays at contact instead of moving with the ball');
    assert.equal(G.fx.slow, K.stlPokeSlowT, 'slow time starts after the contact hold');
    for (let i = 0; i < Math.ceil(K.stlPokeSlowT * 120) + 1; i++) f.tick();
    assert.equal(G.fx.slow, 0, 'slow motion ends in real time');
    assert(!G.fx.parts.includes(mark), 'the flash ends while the loose ball can still be in play');
    assert.equal(G.fx.slowScale, null);
    assert(Math.abs(G.time - start - K.stlPokeSlowT * K.stlPokeSlowK) < 0.025, 'simulation uses tuned time scale');
    const durations = [];
    const rosterAgility = Object.values(gm.ARCH).map((r) => gm._qa.agil({ r }));
    const range = [Math.min(...rosterAgility), Math.max(...rosterAgility)];
    for (const agility of range) {
      ({ p, d } = f.reset());
      // 1V1 和 3V3 优先读 agi，5V5 从其余三项计算。
      Object.assign(p.r, { agi: agility, acc: agility, spd: agility, lat: agility });
      assert(f.hit(d)); durations.push(p.stun);
    }
    assert(durations[1] < durations[0], 'agile handler staggers for less time');
    assert(Math.abs(durations[0] - 1) < 0.02, 'lowest roster agility gets about one second');
    assert(Math.abs(durations[1] - 0.6) < 0.02, 'highest roster agility gets about 0.6 seconds');
    console.log(`${mode} roster agility: ${range.map((v) => v.toFixed(3)).join('–')}; stagger=${durations.map((v) => v.toFixed(3)).join('–')}s`);
    ({ p, d } = f.reset());
    gm.isOnline = () => true;
    const sent = [];
    if (mode === '3V3') gm.roomParticles.setSink(event => sent.push(JSON.stringify(event)));
    assert(f.hit(d)); assert.equal(G.fx.slow, 0);
    assert(p.pose.strip && gm.pokeCue().gold, 'online players still see the recoil and loose-ball cue');
    if (mode === '3V3') {
      gm.roomParticles.setSink(null);
      const packet = sent.map(e => JSON.parse(e)).filter(e => e[0] === 'part' && e[1].pokeSlash);
      assert.equal(packet.length, 1, 'send one directional flash to guests');
      const guest = fixture('3V3');
      guest.reset();
      guest.gm.roomParticles.play(packet[0]);
      const received = guest.G.fx.parts.find(q => q.pokeSlash);
      assert(received && received.vx === packet[0][1].vx && received.vy === packet[0][1].vy);
      assert.equal(guest.G.fx.hit, 0);
    }
    gm.t5.pickup(d);
    assert.equal(G.fx.slow, K.stlPokeSlowT, '房主统一推进慢放');
    assert.equal(G.fx.hit, K.stlPokeHitT);
    delete gm.isOnline;
    ({ p, d } = f.reset());
    G.replay = {};
    assert(f.hit(d)); gm.t5.pickup(d); assert.equal(G.fx.slow, 0, 'replay poke does not start new slow motion');
    assert.equal(G.fx.hit, 0, 'replay poke does not trigger another contact hold');
    G.replay = null;
    ({ p, d } = f.reset());
    Object.assign(K, { stlCl0: 1, stlClS: 0, stlClTm: 0 });
    sounds.length = take.length = 0;
    assert.equal(f.hit(d), false);
    assert(!G.fx.parts.some(q => q.pokeSlash), 'clean steal keeps its own highlight');
    assert.equal(G.fx.slow, 0, '掏断仍在地上滚动');
    assert.equal(G.fx.hit, 0);
    assert(!take.some(([key]) => key === 'intercept'));
    assert(p.pose.strip, 'clean steal also recoils on the victim');
    assert(!take.some(([, name]) => ['bigsteal', 'badge', 'poke'].includes(name)));
    assert.equal(gm.pokeCue().gold, false);
    assert(!G.fx.actionZoom?.length, '干净抢断已记账，但球仍在滚，不放大');
    gm.t5.pickup(d);
    assert.equal(G.fx.actionZoom?.[0]?.kind, 'Steal', '防守确实收球才推镜');
    assert.equal(G.fx.slowScale, K.stlPokeSlowK, '直接抢断收球才慢放');
    assert.equal(G.fx.hit, K.stlPokeHitT);
    assert.deepEqual(take.filter(([key]) => key === 'intercept'), [['intercept', 1]]);
    assert(!take.some(([key, name]) => key === 'poss' || ['grab', 'bigsteal', 'badge', 'interceptSlow'].includes(name)));
    Object.assign(K, defaults); gm.setAudioSink(null);
    console.log(`PASS ${mode}: shared poke and strip slow motion, online recoil, sound, gold ball, and unchanged recovery rules`);
  }
  {
    const defaults = { stlCl0: K.stlCl0, stlClS: K.stlClS, stlClTm: K.stlClTm };
    const { p, d } = f.reset();
    assert.equal(gm.pokeCue().active, false, 'no cue without pending poke');
    Object.assign(K, { stlCl0: 0, stlClS: 0, stlClTm: 0 });
    assert(f.hit(d));
    assert(gm.pokeCue().gold, 'poke activates gold ball');
    assert.equal('prompts' in gm.pokeCue(), false, 'overhead prompt removed');
    assert.equal('stlPokePrompt' in K, false, 'prompt tunable removed');
    assert.equal(f.PH.input.diveLabel, undefined, 'unused prompt device plumbing removed');
    const glow = gm.pokeCue().glow;
    G.time += 0.5 / K.stlPokeHz;
    assert.notEqual(gm.pokeCue().glow, glow, 'gold shimmer pulses');
    const input = f.PH.input;
    delete f.PH.input;
    assert(gm.pokeCue().gold, 'headless gold cue does not require input module');
    f.PH.input = input;
    gm.t5.pickup(p);
    assert.equal(gm.pokeCue().gold, false, 'pickup restores ordinary ball');
    Object.assign(K, defaults);
    console.log(`PASS ${mode}: gold shimmer, headless and pickup cleanup; overhead prompts removed`);
  }
  let low = 0, high = 0;
  for (let i = 0; i < 200; i++) {
    let { p, d } = f.reset(100 + i);
    if (f.hit(d)) {
      low++;
      assert.equal(G.ball.state, 'loose');
      assert((G.ball.vx * (p.x - d.x) + G.ball.vy * (p.y - d.y)) > 0, 'poke travels away from stealer');
      assert.equal(G.ball.lastTouch, d.id);
      assert.equal(G.ball.noPick, K.stlPokeNP);
      assert.equal(p.stun, Math.max(0, K.stlPokeStun - K.stlPokeAg * gm._qa.agil(p)));
      assert.equal(d.action.T, K.stlRecT);
      assert.equal(G.stats[d.id].stl, 0);
      assert.equal(G.stats[p.id].tov, 0);
      if (mode === '1V1') assert.equal(p.ai.pm.drive, 0, 'poke does not penalize tactic memory before recovery');
    }
    ({ p, d } = f.reset(100 + i));
    d.r.stl = 0.99; d.r.badges = ['pick'];
    if (!f.hit(d)) {
      high++;
      assert.equal(p.stun, K.stlStun, 'clean stun unchanged');
      assert.equal(d.action.T, K.stlRecT, 'clean recovery unchanged');
      assert.equal(G.stats[d.id].stl, 1, 'clean credit remains immediate');
      assert.equal(G.stats[p.id].tov, 1);
      assert.equal(G.ball.noPick, K.stlNoPick);
      if (mode === '1V1') assert.equal(p.ai.pm.drive, -K.aiPlTurn, 'clean steal penalizes tactic memory immediately');
    }
  }
  assert(low > 150 && high > 150, 'low rating mostly pokes; elite pick badge mostly clean');
  console.log(`PASS ${mode}: low-rating pokes=${low}/200, elite pick clean=${high}/200`);

  for (const recovery of ['defense', 'offense', 'expired', 'expiredOffense', ...(mode === '1V1' ? [] : ['teammate'])]) {
    let { p, d } = f.reset();
    Object.assign(K, { stlCl0: 0, stlClS: 0, stlClTm: 0 });
    assert(f.hit(d));
    if (mode === '1V1') assert.equal(p.ai.pm.drive, 0, 'pending poke preserves tactic memory');
    const offensive = recovery === 'offense' || recovery === 'expiredOffense';
    G.time += recovery.startsWith('expired') ? K.stlPokeCredT + 0.01 : 0.5;
    gm._qa.updateBall(0);
    gm.t5.pickup(offensive ? p : recovery === 'teammate' ? G.players[d.id + 1] : d);
    assert.equal(G.ball.poke, null);
    const credit = recovery === 'defense' || recovery === 'teammate' ? 1 : 0;
    const zooms = (G.fx.actionZoom || []).filter(q => q.kind === 'Steal');
    assert.equal(zooms.length, credit, '捅球不预判球权，原队捡回或抢断已过期均不推镜');
    if (credit) assert.equal(zooms[0].id, G.ball.holder);
    assert.equal(G.fx.slow, credit ? K.stlPokeSlowT : 0);
    assert.equal(G.fx.hit, credit ? K.stlPokeHitT : 0);
    assert.equal(G.stats[d.id].stl, credit);
    assert.equal(G.stats[p.id].tov, credit);
    if (mode === '1V1') assert.equal(p.ai.pm.drive, credit ? -K.aiPlTurn : 0, 'only credited defensive recovery penalizes tactic memory');
    if (offensive) { assert.equal(G.off, 0); assert.equal(G.shotClock, 8); }
    gm.t5.pickup(d);
    assert.equal(G.stats[d.id].stl, credit, 'no double credit');
    if (mode === '1V1') assert.equal(p.ai.pm.drive, credit ? -K.aiPlTurn : 0, 'no repeated tactic memory penalty');
  }
  let { p, d } = f.reset();
  gm.t5.pickup(p);
  assert.equal(G.stats[d.id].stl, 0, 'ordinary pickup without pending poke');
  ({ p, d } = f.reset());
  assert(f.hit(d));
  G.ball.x = 8; G.ball.z = 0.13; G.ball.vz = 0;
  gm._qa.updateBall(0);
  assert.equal(G.off, 0, 'poke out of bounds returns ball to original offense');
  assert.equal(G.stats[d.id].stl, 0);
  assert.equal(gm.pokeCue().active, false, 'OOB clears cue');
  assert.equal(gm.pokeCue().gold, false, 'OOB restores ordinary ball');
  console.log(`PASS ${mode}: defensive/offensive/expired/empty recovery credit, no double count, clock and OOB`);

  // 保留原来的多人争球站位。5V5 另开同种子的两人竞逐：落点附近若有队友，不把全队胜率当成捅球者的先手优势。
  for (const pair of mode === '5V5' ? [false, true] : [false]) {
    let defense = 0, offense = 0, other = 0;
    for (let i = 0; i < 200; i++) {
      ({ p, d } = f.reset(1000 + i));
      if (pair) for (const q of G.players) if (q !== p && q !== d) Object.assign(q, { x: (q.tm ? 1 : -1) * 4.7, y: -9 + q.id * 0.2 });
      d.arch = { ...d.arch, hus2k: 90, dcon2k: 85, _bt: {} };
      d.r.badges.push('hustle');
      assert(f.hit(d));
      const moved = new Set();
      for (let t = 0; t < 600 && G.ball.state === 'loose' && G.phase === 'live'; t++) {
        f.tick();
        for (const q of [p, d]) if (Math.hypot(q.vx, q.vy) > 0.1) moved.add(q.id);
      }
      assert(moved.has(d.id), 'stealer pursues while handler staggers');
      if (p.stun <= 0) assert(moved.has(p.id), 'recovered handler pursues the loose ball');
      const b = G.ball, winner = G.players[b.holder];
      if (b.state !== 'held') { other++; continue; }
      const k = f.PH.dishRig(winner);
      assert(Math.min(...[k.handL,k.handR].map(h => Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z))) <= f.PH.render.BALL_R + 1e-6, 'actual palm contact on every live recovery');
      if ((winner.tm ?? winner.id) === 0) offense++; else defense++;
    }
    assert(other < 20, 'loose balls remain recoverable');
    console.log(`${mode}${pair ? ' direct contest' : ''} seeded poke recovery: defense=${defense}, offense=${offense}, unresolved/OOB=${other} / 200`);
    if (mode !== '5V5' || pair) recoveryResults.push({ defense, offense });
  }
}
assert(recoveryResults.every(({ defense }) => defense > 100), 'defense wins a majority in every mode');
assert(recoveryResults.some(({ offense }) => offense > 0), 'offense recovers at least once across all modes');
console.log('PASS poke steals: shared judgement, ratings/badges, recovery accounting and CPU races');

{
  const starts = [], levels = [];
  const parameter = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ gain: parameter(), frequency: parameter(), Q: parameter(), connect() { return this; }, start(t) { starts.push(t); }, stop() {} });
  class AudioContext {
    constructor() { this.currentTime = 3; this.sampleRate = 48000; this.destination = node(); }
    createGain() { const n = node(); n.gain.setValueAtTime = (v) => levels.push(v); return n; }
    createBuffer(ch, n) { return { getChannelData: () => new Float32Array(n) }; }
    createBufferSource() { return node(); }
    createBiquadFilter() { return node(); }
    createOscillator() { return node(); }
  }
  const ctx = vm.createContext({ window: { AudioContext }, performance: { now: () => 0 }, fetch: async () => ({ ok: false }) });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/audio.js'), 'utf8'), ctx);
  const { PH } = ctx.window, audio = PH.audio;
  PH.game = { K: { stlPokeVol: 1 } };
  audio.play('poke');
  assert.deepEqual(starts, [3, 3, 3.04, 3.1], 'slap and distinct ascending sparkle schedule on audio clock');
  const normal = levels.slice();
  starts.length = levels.length = 0; PH.game.K.stlPokeVol = 0.5;
  audio.play('poke');
  assert.deepEqual(levels, normal.map((v) => v * 0.5), 'poke volume scales every layer');
  starts.length = 0; PH.game.K.stlPokeVol = 0;
  audio.play('poke'); assert.equal(starts.length, 0, 'zero poke volume is silent');
  PH.game.K.stlPokeVol = 1; audio.setSfx(false);
  audio.play('poke'); assert.equal(starts.length, 0, 'respects global sfx toggle');
  audio.setSfx(true); audio.play('steal'); assert.equal(starts.length, 2, 'clean steal keeps original synth');
  console.log('PASS poke synth: four scheduled layers, volume scaling/mute, SFX toggle and distinct clean cue');
}

// Compare the same rolls while moving the ball farther from a 3V3 defender.
{
  const { gm, G, K, reset } = fixture('3V3');
  const { p, d } = reset();
  Object.assign(K, { stlB0: .05, stlBS: .30, stlBH: .1, stlR: 2.05, stlMax: .95, stlPosSide: 1, stlCl0: 0, stlClS: 0 });
  d.r.stl = .66; p.r.hnd = .7; d.ctrl = 'p2';
  function hits(dist, held = false) {
    gm.seed(737);
    let count = 0;
    for (let i = 0; i < 2500; i++) {
      Object.assign(p, { hasBall: true, stun: 0, gather: held, catchHold: held, passCatchT: held ? G.time : null,
        catchDribbled: false, action: null, handX: .33 });
      Object.assign(d, { x: dist + .33, y: 6, action: { type: 'steal', t: K.stlHitT, T: K.stlT } });
      Object.assign(G.ball, { x: .33, y: 6, z: .9, state: 'held', holder: p.id, dead: false, poke: null });
      gm._qa.updateAction(d, gm.t5.zeroInp(), 0);
      if (d.action?.poked) count++;
    }
    return count;
  }
  const near = hits(.65), reaching = hits(1.22), far = hits(1.68), caught = hits(.65, true);
  console.log('3V3 contacts / 2500', { near, reaching, far, caught });
  assert(near > reaching && reaching > far && far === 0);
  assert(0 < caught && caught < near * .7);
}
