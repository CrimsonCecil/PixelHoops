// 真人按 B 给电脑挡拆。直接跑摇杆输入、碰撞和整队 tick，不预填 T.pick、P.hit 或过墙状态。
(() => {
  const dt = 1 / 60, roster = ['nash','bwallace','rallen','white','kessler','zion'];
  const on = [[0,4.75],[0.82,6.25],[-6.7,9.3],[0.05,6.25],[0.5,9],[-5.8,9.4]];
  const off = [[4.7,5.4],[-4.8,8],[-5.95,8.5],[4.7,6.65],[-1,10],[-4.28,7.63]];
  function stage(PH, opt = {}) {
    const { game, T3 } = PH, { t5: A, G } = game, T = T3.T, sign = opt.sign || 1;
    T3.stop(); game.seed(opt.seed || 7);
    const person = i => i !== 3 && (i !== 0 || opt.sample === 'off' || opt.sample === 'release');
    T3.start({ slots: roster.map((arch, i) => ({ arch, role: person(i) ? 'human' : 'cpu' })), clock: 24, target: 21, local: 1, replay: false });
    A.checkStep(2);
    Object.assign(G, { phase: 'live', time: 10, intro: null, tape: null, off: 0 });
    const [h,s,w,d,b,j] = G.players;
    (opt.sample === 'off' ? off : on).forEach(([x, y], i) => Object.assign(G.players[i], { x: x * sign, y, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, cd: 0, stun: 0, action: null, hasBall: false }));
    if (opt.sample === 'help') {
      Object.assign(j, { x: 1.13 * sign, y: 6.83 });   // 比领防离大本更近，但并没有换防纳什。
      Object.assign(b, { x: -5.8 * sign, y: 8.95 });   // 守住左翼，不制造值得立即横传的无人空位。
    }
    if (opt.sample === 'clear') Object.assign(h, { x: 1.2 * sign, y: 8.1 });
    Object.assign(G.ball, { state: 'loose', holder: -1, x: h.x, y: h.y, z: 1.1, dead: false, wasShot: false });
    A.pickup(h);
    Object.assign(h, { gather: false, dribDead: false, catchDribbled: true, gaUsed: true, gotT: 9, m3: { m: 'pnr', on: true } });
    Object.assign(G, { needClear: opt.sample === 'clear', shotClock: opt.sample === 'clock' ? 1.15 : 15 });
    const marks = new Map([[d,h],[b,s],[j,w]]);
    marks.forEach((p,q) => { q.opp = p; p.opp = q; });
    Object.assign(T, { marks, acquired: h.gotT, defTeam: 1, cover: null, swap: null, nextPass: 0, nextPick: G.time + 9, pick: null });
    if (opt.sample === 'action') game._dbg.startShot(h, A.zeroInp(), 'a1', 'set');
    return { opt, A, G, T, T3, h, s, w, d, b, j, sign, start: G.time, planted: { x: s.x, y: s.y } };
  }
  function tick(S, frame, pressed = true) {
    const { A, T3, opt, sign } = S, z = A.zeroInp();
    const inputs = { 1: { ...z, mx: sign, k3: { B: pressed } } };
    if (opt.sample === 'off') inputs[5] = { ...z, mx: -0.8 * sign, my: 0.6 };   // 无球队友的对位人真正跑上挡墙。
    if (opt.sample === 'help' && frame >= 15) inputs[5] = { ...z, mx: -sign, my: 0.35 };   // 额外的协防回弱侧，避免整个进攻都在双夹里。
    T3.tick(dt, inputs);
  }
  function use(PH, opt, onFrame = () => {}) {
    const S = stage(PH, opt), { G, T, h, s, A, planted } = S;
    const dx = A.HOOP.x - planted.x, dy = A.HOOP.y - planted.y, len = Math.hypot(dx, dy);
    const out = { near: 99, cross: null, forward: -99, useAt: null, release: null, maxDrift: 0, decision: null };
    const firstShot = G.lastShot?.id;
    for (let i = 0; i < 180; i++) {
      tick(S, i); onFrame(S, i);
      const p = T.pick, age = G.time - S.start, x = h.x - planted.x, y = h.y - planted.y;
      if (p?.s === s && (p.manualUse?.h === h || p.h === h && !p.offball) && out.useAt == null) out.useAt = age;
      if (s.screen3) out.maxDrift = Math.max(out.maxDrift, Math.hypot(s.x - planted.x, s.y - planted.y));
      const forward = (x * dx + y * dy) / len, shoulder = (x * dy - y * dx) / len;
      if (h.hasBall) {
        out.near = Math.min(out.near, Math.hypot(x,y));
        if (out.cross == null && forward >= 0.22 && Math.abs(shoulder) > 0.34 && Math.abs(shoulder) <= 1.8) out.cross = age;
        out.forward = Math.max(out.forward, forward);
      }
      if (T.pass?.from === h || G.lastShot && G.lastShot.id !== firstShot && G.lastShot.who === h.id) {
        out.decision = T.pass ? 'pass' : 'shot'; out.release = age; break;
      }
      if (!h.hasBall || G.phase !== 'live') break;
    }
    return out;
  }
  // 米切尔等 12-07 19:18 (2)，录像 3:52.45 按 B 前、3:53.88 卡住时的六人站位。
  // 先用真实按键建立掩护，再恢复停住时的位置和时钟；录像不含内部战术状态。
  const rosterTimeout = ['mitchell', 'mcdaniels', 'clingan', 'nash', 'rip', 'ad'];
  const pressPose = [
    [5.851, 7.178, 0.284, 0.312, 1.895, 99.936], [-5.44, 7.05, -3.669, 1.197, 2.826, 93.272],
    [4.302, 7.392, 5.139, 3.752, 6.803, 87.946], [5.173, 7.602, 0.46, 0.373, -0.581, 98.374],
    [-4.22, 8.01, -4.268, 1.396, -3.458, 100], [2.878, 8.049, 4.443, 2.095, -5.878, 100],
  ];
  const timeoutPose = [
    [4.874, 6.092, 0, 0, 2.886, 95.594], [-3.513, 5.96, 0, 0, 5.796, 100],
    [4.383, 6.722, 0, 0, 6.827, 99.994], [4.762, 7.426, -0.478, 0.08, -1.474, 93.757],
    [-3.307, 7.35, 1.784, -0.948, -0.489, 100], [3.974, 7.985, 0, 0, -8.681, 100],
  ];
  function timeoutStage(PH, mode = 'org') {
    const { game, T3 } = PH, { G, t5: A } = game, T = T3.T;
    T3.stop(); game.seed(43);
    T3.start({ slots: rosterTimeout.map((arch, i) => ({ arch, role: i === 2 ? 'human' : 'cpu' })), local: 2, clock: 24, diff: 1, replay: false });
    A.checkStep(2);
    Object.assign(G, { time: 236.55, phase: 'live', off: 0, score: [11, 20], chk: null, tape: null, intro: null, clearOk: null });
    const [h, w, s, d, j, big] = G.players, at = 235.183;
    const put = (pose) => pose.forEach(([x, y, vx, vy, face, stam], i) =>
      Object.assign(G.players[i], { x, y, vx, vy, face, stam, speed: Math.hypot(vx, vy), z: 0, vz: 0, stun: 0, cd: 0, action: null }));
    put(pressPose);
    G.players.forEach(p => { p.hasBall = false; });
    Object.assign(G.ball, { state: 'loose', holder: -1, x: h.x, y: h.y, z: 1, dead: false, wasShot: false });
    A.pickup(h);
    const marks = new Map([[d, h], [j, w], [big, s]]);
    marks.forEach((p, q) => { q.opp = p; p.opp = q; });
    Object.assign(h, { gotT: at, passCatchT: at, catchDribbled: true, gather: false, dribDead: false, gaUsed: true, m3: { m: mode, on: true }, m3on: mode });
    Object.assign(T, { marks, defTeam: 1, acquired: at, lastPass: { from: w, to: h, at }, nextPass: 0, nextPick: G.time + 1.8 });
    Object.assign(G, { needClear: false, shotClock: 17 });
    const tick = T3.tick, step = (vx = 0, vy = 0) =>
      tick(dt, { 2: { ...A.zeroInp(), mx: vx, my: vy, sprint: true, k3: { B: true, RT: true } } });
    step(0.799, 0.601);
    const wall = T.pick;
    put(timeoutPose); G.time = 237.983; G.shotClock = 15.56;
    Object.assign(G.ball, { x: h.x, y: h.y, z: 1 });
    return { G, T3, T, h, w, s, wall, step };
  }
  const api = { stage, tick, use, timeoutStage };
  if (typeof module === 'object') module.exports = api; else window.ManualPickQA = api;
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
  const arg = k => process.argv.includes(k) && process.argv[process.argv.indexOf(k) + 1];
  const root = arg('--root') || path.resolve(__dirname, '..');
  let random = 7;
  const PH = require(path.join(root,'qa/replay-record.cjs')).load(null, () => ((random = (Math.imul(random, 1664525) + 1013904223) >>> 0) / 4294967296));
  if (arg('--profile')) PH.TUNE.load(JSON.parse(fs.readFileSync(arg('--profile'), 'utf8').replace(/^\uFEFF/, '')));
  const { stage, tick, use } = module.exports;
  const check = (v, why) => { if (!process.argv.includes('--report')) assert(v, why); };
  for (const sample of ['on','help']) for (const sign of [1,-1]) {
    random = 7;
    const r = use(PH, { sample, sign });
    console.log(sample, sign, JSON.stringify(r, (k,v) => typeof v === 'number' ? +v.toFixed(2) : v));
    check(r.useAt != null && r.useAt < 0.16, '真人 B 被识别为可用持球掩护；协防离站位更近不能抹掉它');
    check(r.cross != null && r.cross < 1.8 && r.near < 1.65, '真实持球人必须从一侧肩膀旁越过挡墙');
    check(r.forward > 2.45 || r.release != null && r.release >= r.cross, '越过掩护后要继续向前或主动投传，不能长按 B 就停在旧出口');
    check(r.maxDrift < 0.45, '真人不能被路线拖去新位置');
  }
  {
    random = 7;
    const S = stage(PH, { sample:'release' }), { s, planted } = S;
    for (let i=0;i<37;i++) tick(S,i);
    check(s.screen3 && Math.hypot(s.x-planted.x,s.y-planted.y) < 0.3, '长按并推动摇杆仍留在原地设掩护');
    for (let i=0;i<25;i++) tick(S,i,false);
    check(!s.screen3 && s.x-planted.x > 0.55, '松开 B 后立即可用原摇杆方向自行移动');
  }
  {
    random = 7;
    const S = stage(PH, { sample:'off' }), { T,w,h,j } = S;
    let hit;
    for (let i=0;i<36;i++) { tick(S,i); if(T.pick?.hit) hit={ target:T.pick.h, defender:T.pick.d, off:T.pick.offball, use:T.pick.manualUse }; }
    check(hit?.target === w && hit.defender === j && hit.off && !hit.use, '远离持球人的真无球掩护仍挡住跑来的无球防守人');
    tick(S,37,false);
    check(T.pick?.h !== h && !S.s.screen3, '结束无球掩护不能变成劫持持球人的指令');
  }
  for (const delayed of [false, true]) {
    random = 7;
    const S = stage(PH, { sample: 'release' }), { A, G, T3, T, h, s, w, d, j } = S;
    // 纳什传向另一侧雷·阿伦；锡安是阿伦的对位，接球时可能还没靠近挡墙。
    Object.assign(w, { x: 2.6, y: 4.95, vx: 0, vy: 0 });
    Object.assign(j, { x: delayed ? 4.2 : 2.7, y: 6.8, vx: 0, vy: 0 });
    for (let i = 0; i < 60 && !T.pick?.hit; i++) tick(S, i);
    const wall = T.pick, first = wall?.manualUse, slowUntil = d.screenSlow3;
    check(wall?.s === s && wall.hit && first?.h === h && slowUntil > G.time, '旧领防怀特确实撞墙并被减速');
    let sent = false, heldFrames = 0, cleared = false, read = null;
    for (let i = 0; i < 120 && heldFrames < 35; i++) {
      const z = A.zeroInp(), dx = 2.7 - j.x, dy = 6.8 - j.y, len = Math.max(0.4, Math.hypot(dx, dy));
      const slide = delayed && heldFrames >= 4 ? { ...z, mx: dx / len, my: dy / len } : z;
      T3.tick(1 / 60, { 0: { ...z, k3: i === 0 ? { RB: true, B: true } : {} }, 1: { ...z, k3: { B: true } }, 5: slide });
      if (T.pass?.from === h && T.pass.to === w) sent = true;
      check(T.pick === wall && s.screen3, '同一堵真人挡墙从传出到接稳都没有松开 B');
      if (T3.holder() !== w) continue;
      if (++heldFrames === 1) continue;   // catchPass 在这帧 pickTick 之后结算，下一帧才读新持球人。
      check(!wall.hit && d.screenSlow3 === slowUntil && !(j.screenSlow3 > G.time), '旧命中不送给新持球人，也不再次给任何防守人减速');
      if (!wall.manualUse) cleared = true;
      if (wall.manualUse?.h === w && wall.manualUse.d === j && !read) read = heldFrames;
    }
    check(sent && heldFrames > 4 && read != null && (!delayed || cleared && read > 4), '图标传球真接到后，应独立读取新领防；刚接时够不到挡墙，也能等新领防走近再读');
    console.log(delayed ? '新领防晚到' : '新领防已到', { received: T3.holder()?.arch.key, routeOnHeldFrame: read });
  }
  for (const sample of ['clear','clock','action']) {
    random = 7;
    const S = stage(PH,{ sample }), { G,T,h } = S, original = h.action;
    let screenedBeforeClear = false;
    for (let i=0;i<110;i++) {
      const active = sample==='clear' ? G.needClear : sample==='action' ? h.action === original : G.phase==='live';
      if(!active) break;
      tick(S,i); if (G.needClear && S.s.screen3) screenedBeforeClear = true;
      if(G.ball.state==='shot') break;
    }
    if (sample === 'clear') check(!screenedBeforeClear && !G.needClear, '未清球时不借持球掩护，正常清球优先完成');
    if (sample === 'clock') check(G.ball.state === 'shot' && G.lastShot?.who === h.id && G.time - S.start < 1.15, '最后一秒不等真人挡墙，投篮真正离手');
    if (sample === 'action') check(original?.released && G.lastShot?.who === h.id, '已经启动的投篮正常离手，不被真人挡拆取消');
  }
  for (const mode of ['org', 'rim']) for (const open of [false, true]) {
    random = 43;
    const S = module.exports.timeoutStage(PH, mode), { G, T, T3, h, w, s, wall } = S;
    check(wall?.manualUse?.h === h && !wall.manualUse.closed && s.screen3, '真人按 B 建立了可用的持球掩护');
    if (open) Object.assign(G.players[4], { y:9.6, vx:0, vy:0 }); // 原站位对手距麦克丹尼尔斯仅 1.4 米；这一组让他真正拉开。
    let first;
    T.decisionTest = e => { if (e.player === h.id) first ??= e; };
    S.step();
    check(wall.manualUse.closed && s.screen3 && first && !first.candidates.some(c => c[0] === 'pick'), '借挡过期退出持球选择，真人继续站定');
    if (!open) {
      check(T3.holder() === h && !T.pass, '队友还被贴着，超时这一拍继续组织');
    } else {
      check(first?.choice === 'pass' && T.pass?.from === h && T.pass?.to === w, '弱侧真正空了及时出球');
      let n = 0;
      while (T.pass && n++ < 80) S.step();
      check(T3.holder() === w && T.lastPass?.from === h, '传球必须实际接稳');
    }
    delete T.decisionTest;
    console.log('米切尔挡拆超时', mode, { open, first:first?.choice, holder:T3.holder()?.arch.key });
  }
}
