// 「3V3 希罗等 12-07 13:44」播放到 2:20：只重建当时站位、速度、朝向和体力。
// 录像不存进攻钟/随机种子/战术；镜像、低位和读秒都是对照场景，后续跑位和实际接管全部由比赛 tick 决定。
(() => {
  const dt = 1 / 60, keys = ['herro', 'kuminga', 'kat', 'white', 'zion', 'kessler'];
  const wing = [[-5.244,8.554,0,0,-7.629,100],[4.257,7.050,-0.178,0.751,0.716,0],[4.214,7.929,0.568,0.480,-0.669,81.729],
    [-5.930,7.331,-0.132,0.575,-1.346,99.886],[0.027,5.415,0,0,-1.799,100],[5.008,7.324,-0.135,0.326,2.343,57.085]];
  const low = [[1.35,9.12],[-5.9,7.9],[6.2,7.6],[-6.2,7.2],[6.55,6.8],[1.7,8.2]];
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const guard = (A, p, x, y) => {
    const dx = x - p.x, dy = y - p.y, k = Math.max(0.75, Math.hypot(dx, dy));
    return { ...A.zeroInp(), mx: dx / k, my: dy / k, a3: true };
  };
  function stage(PH, opt = {}) {
    const { game, T3 } = PH, { t5: A, G } = game, T = T3.T;
    const { scenario = 'wing', mirror = 1, seed = 23, clock = 24, short = false } = opt;
    const positions = scenario === 'low' ? low : wing;
    const manual = scenario === 'manual', humanMates = scenario === 'humanMates', call = scenario === 'request';
    T3.stop(); game.seed(seed);
    T3.start({ slots: keys.map((arch, i) => ({ arch: i === 5 && opt.center || arch, role: i < 3 || manual && i === 5 || humanMates && (i === 3 || i === 4) || call && i === 3 ? 'human' : 'cpu' })), replay: false, target: 21, clock, local: call ? 3 : 1 });
    A.checkStep(2); Object.assign(G, { phase: 'live', time: 148.3, score: [10, 7], intro: null, needClear: false, tape: null });
    const M = G.players, white = M[3], zion = M[4], h = M[5];
    M.forEach((p, i) => {
      const [px, y, vx = 0, vy = 0, face, stam = 100] = positions[i], x = px * mirror;
      Object.assign(p, { x, y, z: 0, vx: vx * mirror, vy, vz: 0, speed: Math.hypot(vx, vy), stam, stun: 0, cd: 0, action: null, hasBall: false,
        face: face == null ? Math.atan2(A.HOOP.y - y, -x) : mirror === 1 ? face : Math.PI - face, cutUntil: 0 });
    });
    if (scenario === 'safe') {   // 仍然夹击，但库明加和唐斯从同一侧来，弱侧锡安已经有干净传线。
      Object.assign(M[1], { x: h.x + 0.45 * mirror, y: h.y - 1.0, vx: 0, vy: 0 });
      Object.assign(M[2], { x: h.x - 0.25 * mirror, y: h.y + 0.95, vx: 0, vy: 0 });
    }
    // 与原单防同一落点。只让弱侧防守人收缩，怀特获得真实空位。
    if (scenario==='low' && opt.help) Object.assign(M[1], {x:0, y:9});
    Object.assign(G.ball, { state: 'loose', holder: -1, x: h.x, y: h.y, z: 1.15, wasShot: false, dead: false });
    A.pickup(h);
    if (scenario !== 'low') Object.assign(G.ball, { x: 4.306 * mirror, y: 7.431, z: 0.259, vx: -11.301 * mirror, vy: 5.292, spin: 60.435, cT: 0 });
    G.needClear = false; G.shotClock = short ? 1.25 : clock ? 15 : 0;
    const pairs = scenario === 'low' ? [[0,5],[1,3],[2,4]] : [[0,3],[1,4],[2,5]];
    const marks = new Map(pairs.map(([d, p]) => [M[d], M[p]]));
    marks.forEach((p, d) => { d.opp = p; p.opp = d; });
    Object.assign(T, { marks, defTeam: 0, acquired: G.time - (scenario === 'low' ? 2.5 : 6.9), pick: null, nextPick: G.time + 3, nextPass: 0, swap: null, cover: null, switchAt: G.time, lastPass: null });
    Object.assign(h, { gotT: T.acquired, gather: false, dribDead: false, gaUsed: true, catchDribbled: true, post: false });
    return { A, T3, T, G, M, h, white, zion, opt };
  }
  function run(PH, opt, onFrame = () => {}) {
    const s = stage(PH, opt), { A, T3, T, G, h, zion, white } = s;
    const start = G.time, xy = p => ({ x: p.x, y: p.y }), w0 = xy(white), z0 = xy(zion), initial = G.lastShot?.id;
    const out = { called: null, fixed: true, routeTo: null, pass: null, caught: null, shot: null, post: 0, zionMoved: 0, whiteMoved: 0, forcedMate: false, held: true };
    let spot, postRun = 0;
    onFrame(s, 0);
    for (let i = 1; i <= 210; i++) {
      // 翼侧两名防守人维持防守姿态，不替锡安或凯斯勒移动。低位的两个翼侧防守人跟住自己的对位，让背打读到真实单防。
      const stance = { ...A.zeroInp(), a3: true }, inputs = { 1: stance, 2: stance };
      if (opt.scenario === 'low' && h.hasBall) {
        inputs[0] = guard(A, s.M[0], h.x - 0.35, h.y + 0.92);
        if (!opt.help) inputs[1] = guard(A, s.M[1], white.x + 0.25, white.y + 0.62);
        inputs[2] = guard(A, s.M[2], zion.x - 0.3, zion.y + 0.72);
      }
      T3.tick(dt, inputs); const age = G.time - start;
      onFrame(s, age);
      const route = T.handoff;
      if (route?.h === h && route.spot) {
        if (!spot) { spot = xy(route.spot); out.called = age; out.routeTo = route.to.id; }
        else if (dist(spot, route.spot) > 0.01) out.fixed = false;
        if (route.to.ctrl !== 'cpu') out.forcedMate = true;
      }
      postRun = h.post && h.hasBall ? postRun + dt : 0; out.post = Math.max(out.post, postRun);
      out.zionMoved = Math.max(out.zionMoved, dist(z0, zion)); out.whiteMoved = Math.max(out.whiteMoved, dist(w0, white));
      if (T.pass?.from === h && !out.pass) out.pass = { at: age, to: T.pass.to.id, exchange: !!T.pass.route?.exchange };
      if (out.pass && T3.holder() && T3.holder() !== h) { out.caught = { at: age, who: T3.holder().id }; break; }
      if (G.lastShot && G.lastShot.id !== initial && G.lastShot.who === h.id) { out.shot = { at: age, name: G.lastShot.name }; break; }
      if (G.phase !== 'live') break;
    }
    out.held = T3.holder() === h;
    return out;
  }
  const api = { stage, run };
  if (typeof module === 'object') module.exports = api; else window.CenterReleaseQA = api;
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
  const arg = key => process.argv.includes(key) && process.argv[process.argv.indexOf(key) + 1];
  const root = arg('--root') || path.resolve(__dirname, '..');
  let seed = 23;
  const PH = require(path.join(root, 'qa/replay-record.cjs')).load(null, () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296));
  const cfg = arg('--profile') || (!process.argv[2]?.startsWith('-') && process.argv[2]);
  if (cfg) PH.TUNE.load(JSON.parse(fs.readFileSync(cfg, 'utf8').replace(/^\uFEFF/, '')));
  const check = (ok, why) => { if (!process.argv.includes('--report')) assert(ok, why); };
  const trial = opt => {
    seed = opt.seed || 23; const o = module.exports.run(PH, opt);
    console.log(opt, JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v))); return o;
  };
  for (const [mirror, clock] of [[1, 24], [-1, 24], [1, 0]]) {
    const o = trial({ scenario: 'wing', mirror, clock });
    if (mirror === 1) check(o.routeTo === 4 && o.zionMoved > 1 && o.pass?.exchange && o.pass.to === 4, '原站位应让锡安离开被封的线路来接应');
    check(o.fixed && o.pass?.at < 2.6 && o.caught?.who === o.pass.to && o.caught.at <= 3, '正反场均应在三秒内出球且队友真正接到，没有反复变更接应点');
  }
  const safe = trial({ scenario: 'safe' });
  check(safe.called == null && safe.pass && !safe.pass.exchange && safe.caught?.who === safe.pass.to && safe.caught.at < 2.5,
    '队友原本就有安全传线，直接传到手，不额外叫手递手');
  const low = trial({ scenario: 'low' });
  check(!low.called && !low.pass && low.shot?.at < 2.5, '两个队友都被贴住，单防不按包夹处理，低位自行出手');
  const help = trial({ scenario:'low', help:true });
  check(!help.called && help.pass?.to===3 && help.caught?.who===3 && help.caught.at<1.5,
    '同一站位协防收进来时，球实际交到被放空的怀特手中');
  const post = trial({ scenario: 'low', center: 'shaq' });
  check(post.post >= 0.15, '单防低位错位时真正按下背打、持续护球');
  const clock = trial({ scenario: 'wing', short: true });
  check(clock.shot?.at > 0 && clock.shot.at < 1.25 && clock.called == null, '剩 1.25 秒时不要等待队友跑位，必须在违例前真出手');
  const manual = trial({ scenario: 'manual' });
  check(manual.held && !manual.pass && !manual.shot && !manual.called, '不替人控凯斯勒做持球决定');
  const mates = trial({ scenario: 'humanMates' });
  check(!mates.forcedMate && mates.zionMoved < 0.15 && mates.whiteMoved < 0.15, '不能把人控接应人强行拉过来接球');
  for (const open of [true, false]) {
    seed = 23;
    const { A, T3, T, G, M, h, zion, white } = module.exports.stage(PH, { scenario: 'request' });
    Object.assign(white, { x: 6.4, y: 3.2, vx: 0, vy: 0 });
    Object.assign(M[0], { x: 6.3, y: 4, vx: 0, vy: 0 });
    let routeAt, asked, answer, sent, received, screened = false, released = false;
    for (let i = 0; i < 180; i++) {
      const route = T.handoff;
      if (route?.spot && route.to === zion && routeAt == null) routeAt = G.time;
      const elapsed = G.time - (routeAt ?? Infinity), pressA = asked == null && elapsed >= 0.5;
      // 已约锡安接应后，希罗跑去补防才放空怀特；另一组不离开怀特。
      const o = A.zeroInp(), keys = { A: pressA, B: !open && elapsed >= 0 && elapsed < 0.39 };
      const inputs = { 1: { ...o, a3: true }, 2: { ...o, a3: true }, 3: { ...o, k3: keys } };
      if (open && elapsed >= 0) inputs[0] = { ...o, mx: -1, sprint: true };
      const now = G.time;
      T3.tick(1 / 60, inputs);
      if (white.screen3 && keys.B) screened = true;
      if (screened && !keys.B && !white.screen3 && T.handoff === route && route) released = true;
      if (pressA) {
        asked = now;
        answer = { during: route?.to === zion, requestSeen: white.callT === now, handled: !T.request, original: T.handoff === route };
      }
      if (!sent && T.pass?.from === h) sent = { to: T.pass.to, exchange: !!T.pass.route?.exchange };
      if (sent && T3.holder() && T3.holder() !== h) { received = T3.holder(); break; }
    }
    check(routeAt != null && answer?.during && answer.requestSeen && answer.handled, '自动交接等待期间实际按下 A，应按既有要球规则当场响应');
    if (open) check(!answer.original && sent?.to === white && !sent.exchange && received === white, '真人安全要球取消自动交接，普通传球真正到怀特手里');
    else {
      check(screened && released, '第三名真人按 B 能设掩护，松开后会在交接仍进行时正常解除');
      check(answer.original && sent?.to === zion && sent.exchange && received === zion, '被遮挡的要球不改目标，原约定继续到锡安手里');
    }
    console.log(open ? '安全要球' : '遮挡要球', { requestedAfter: +(asked - routeAt).toFixed(2), received: received?.arch.key, exchange: sent?.exchange, screened, released });
  }
}
