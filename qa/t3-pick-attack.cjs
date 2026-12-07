// 3V3：真实掩护接触后，读畅通的攻筐路线、协防补位和新跑位带来的出球机会。
(() => {
  const roster = ['mitchell', 'mcdaniels', 'clingan', 'rip', 'nash', 'ad'], dt = 1 / 60;
  const place = (p, x, y, vx = 0, vy = 0) => Object.assign(p, { x, y, vx, vy, speed: Math.hypot(vx, vy), z: 0, vz: 0, stun: 0, cd: 0, action: null });

  function stage(PH, seed, passerHuman = false) {
    const { game, T3 } = PH, { t5: A, G } = game, T = T3.T;
    T3.stop(); game.seed(seed);
    T3.start({ slots: roster.map((arch, i) => ({ arch, role: i === 0 || i === 1 && !passerHuman ? 'cpu' : 'human' })),
      local: 2, clock: 24, replay: false, fouls: false });
    A.checkStep(2);
    Object.assign(G, { time: 30, phase: 'live', score: [11, 20], off: 0, shotClock: 18, needClear: false,
      chk: null, tape: null, intro: null, banner: null });
    const [p, w, s, d, help, big] = G.players;
    Object.assign(T, { defTeam: 1, nextPick: Infinity, nextPass: G.time + 4 });
    const marks = T.marks = new Map([[d, p], [help, w], [big, s]]);
    for (const [a, b] of marks) { a.opp = b; b.opp = a; }
    const give = h => {
      G.players.forEach(q => { q.hasBall = false; });
      Object.assign(G.ball, { state: 'loose', holder: -1, x: h.x, y: h.y, z: 1, dead: false, wasShot: false });
      A.pickup(h);
      G.needClear = false;
    };
    const tick = T3.tick;
    const step = (b = false, inputs = {}) => tick(dt, { 2: { ...A.zeroInp(), k3: { B: b } }, ...inputs });
    return { PH, game, A, T, T3, G, p, w, s, d, help, big, give, step };
  }

  function pickSetup(PH, scene = 'lane', mode = 'rim', seed = 43) {
    const X = stage(PH, seed), { G, T, p, w, s, d, help, big, give, step } = X;
    place(p, 0, 3.0); place(s, 0.82, 4.5); place(d, 0.05, 4.5);
    place(w, -6.35, 9.2); place(help, -5.8, 9.2); place(big, 4.8, 11);
    give(p);
    Object.assign(p, { gotT: G.time - 0.85, catchDribbled: true, gaUsed: true, gather: false, dribDead: false, m3: { m: mode, on: true } });
    T.acquired = p.gotT;
    let hit = false;
    for (let i = 0; i < 85 && p.hasBall; i++) {
      step(true);
      if (T.pick?.contact?.target === p) hit = true;
      if (hit && T.pick?.manualUse?.passed && G.time - T.pick.at > 0.36) break;
    }
    if (!hit || !p.hasBall || !T.pick?.manualUse?.passed) throw Error('fixture did not complete the manual screen');
    // 夹击侧身和完全封住篮筐是两个不同的锚点：前者两侧有人但中路空，后者护筐人守中路。
    if (scene === 'pull') {
      place(p, 0, 7.66); place(s, 1.70, 6.80); place(d, -1.15, 5.7);
      place(help, -3.3, 8.7); place(big, 0.1, 11.7);
    } else {
      place(p, 0, 4.0, 0, 0.35); place(s, 1.7, 3.9); place(d, 0.1, 3.10);
      if (scene === 'kick' || scene === 'stay') place(help, -2, 8.2);
      else place(help, -1.63, 6.25);
      place(big, scene === 'wall' ? 0 : 1.63, 6.40);
    }
    place(w, -6.35, 9.15);
    Object.assign(G.ball, { x:p.x, y:p.y, z:1 });
    Object.assign(p, { gather:false, dribDead:false, m3:{m:mode,on:true}, face:Math.PI / 2, stam:98 });
    T.nextPass = 0;
    return X;
  }

  function pickStep(X, scene, i) {
    const { A, help, step } = X;
    const dx = 0.2 - help.x, dy = (scene === 'late' ? 7.35 : 8.55) - help.y, len = Math.hypot(dx, dy);
    // 持球人先推进，弱侧防守人再由正常移动进入路线。赶不上这一拍只能从后面追。
    const rotate = (scene === 'kick' && i >= 17 || scene === 'late' && i >= 19) && len > 0.18;
    step(false, rotate ? { [help.id]: { ...A.zeroInp(), mx:dx/len, my:dy/len, sprint:true } } : {});
  }

  function pickTrial(PH, scene, mode, seed) {
    const X = pickSetup(PH, scene, mode, seed), { game, G, T, T3, p, w } = X;
    const t0 = G.time, r0 = game.distHoop(p), trace = [];
    T.decisionTest = e => { if (e.player === p.id) trace.push(e); };
    let out, go = 0, receipt = false;
    for (let i = 0; i < 138; i++) {
      pickStep(X, scene, i);
      if (!out && T.pass?.from === p) out = { kind:'pass', to:T.pass.to.arch.key, t:G.time - t0, reason:trace.at(-1)?.reason };
      if (!out && G.lastShot?.who === p.id) out = { kind:'shot', zone:G.lastShot.zone, t:G.time - t0, contest:G.lastShot.contest };
      if (p.hasBall) go = Math.max(go, r0 - game.distHoop(p));
      if (out?.kind === 'pass' && T.lastPass?.from === p && T3.holder() === w) receipt = true;
      if (out?.kind === 'shot' || receipt || out?.kind === 'pass' && !T.pass || !out && !p.hasBall) break;
    }
    delete T.decisionTest;
    return { first:trace[0], out, receipt, go };
  }
  function returnTrial(PH, scene = 'repeat', seed = 43) {
    const X = stage(PH, seed, true), { A, G, T, T3, p, w, s, d, help, big, give, step } = X;
    place(p, 0, 4); place(w, -4.45, 5.55); place(s, 5.6, 9.2);
    place(d, 0, 5.35); place(help, -3.8, 8.35); place(big, 5.35, 9.8);
    give(w);
    step(false, { 1: { ...A.zeroInp(), pass:true, to:p } });
    for (let i = 0; i < 90 && T.pass; i++) step();
    if (T3.holder() !== p || T.lastPass?.from !== w) throw Error('initial pass not caught');
    // 接稳后还原无球点；第二个样本让原传球人真切入空篮。
    place(p, 0, 4.0); place(w, -4.45, 5.55); place(s, 5.6, 9.2);
    place(d, 0, 5.55); place(help, -1.8, 6.28); place(big, 5.35, 9.8);
    if (scene === 'cut') place(w, -1.75, 11.25);
    Object.assign(G.ball, { x:p.x, y:p.y, z:1 });
    Object.assign(p, { gather:false, dribDead:false, m3:{m:'org',on:true} });
    T.nextPass = 0;
    const at = G.time, reads = [];
    T.decisionTest = e => { if (e.player === p.id) reads.push(e); };
    let out = null;
    for (let i = 0; i < 73 && p.hasBall; i++) {
      step();
      if (T.pass?.from === p) out = { to:T.pass.to.arch.key, t:G.time - at };
    }
    delete T.decisionTest;
    return { out, choices: [...new Set(reads.map(r => r.reason))] };
  }
  const api = { pickSetup, pickStep, pickTrial, returnTrial };
  if (typeof module === 'object') module.exports = api;
  else window.PickAttackQA = api;
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
  const arg = k => process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null;
  const root = arg('--root') || path.resolve(__dirname, '..');
  let random = 43;
  const PH = require(path.join(root, 'qa/replay-record.cjs')).load(null,
    () => ((random = (Math.imul(random, 1664525) + 1013904223) >>> 0) / 2**32));
  const profile = arg('--profile');
  if (profile) PH.TUNE.load(JSON.parse(fs.readFileSync(profile, 'utf8')));
  const { pickTrial, returnTrial } = module.exports;
  const tryPick = (scene, mode) => { random = 43; return pickTrial(PH, scene, mode); };
  const lane = tryPick('lane'), wall = tryPick('wall'), pull = tryPick('pull'), kick = tryPick('kick');
  const laneOrg = tryPick('lane', 'org'), stay = tryPick('stay'), late = tryPick('late');
  random = 43; const repeat = returnTrial(PH);
  random = 43; const cut = returnTrial(PH, 'cut');
  console.log(JSON.stringify({ lane, laneOrg, wall, pull, kick, stay, late, repeat, cut }, (_, v) => typeof v === 'number' ? +v.toFixed(3) : v));
  if (!process.argv.includes('--report')) {
    for (const read of [lane, laneOrg]) assert(read.out?.kind === 'shot' && read.out.zone === 'lay' && read.go > 2,
      '中路打开时，冲框或组织模式的米切尔都能自己进终结区并真正出手');
    assert(wall.out?.kind === 'pass' && wall.out.to === 'mcdaniels' && wall.receipt, '护筐堵死时向安全的第三人出球并接稳');
    assert(pull.out?.kind === 'shot' && pull.out.zone === 'mid', '护框沉退但有中投空档时可直接出手');
    assert(kick.first?.choice === 'move' && kick.go > 1.5 && kick.out?.kind === 'pass' && kick.out.reason.includes('突破吸引协防') &&
      kick.out.to === 'mcdaniels' && kick.receipt, '先推进吸引补防，再传给已经被放空的弱侧并接稳');
    for (const read of [stay, late]) assert(read.out?.kind === 'shot' && read.out.zone === 'lay',
      '同一站位不补防、或只赶得上从侧后追时，不把空篮传掉');
    assert.notEqual(repeat.out?.to, 'mcdaniels', '刚接稳时不把球传回没变好的人');
    assert.equal(cut.out?.to, 'mcdaniels', '原传球人切进空篮仍能回传');
  }
}
