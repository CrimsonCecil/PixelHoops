// 同一个终结人，用相同输入对照不同传球手；只看真实传球、起跳判定与球权。
(() => {
  function stage(PH, { key, seed = 7, manual = false, cover = false, far = false, forced = false, heat = false, lateral = false, mirror = 1 }) {
    const { game, T3 } = PH, { G, t5: A } = game, H = A.HOOP, z = A.zeroInp;
    T3.stop(); game.seed(seed);
    T3.start({ slots: [key, 'carter', 'kat', 'white', 'ad', 'zion'].map((arch, i) =>
      ({ arch, role: i === 0 && !manual ? 'cpu' : 'human' })), local: 1, target: 21, clock: 24, replay: false });
    Object.assign(G, { state: 'play', time: 10, phase: 'live', intro: null, chk: null, needClear: false, off: 0, shotClock: 17, tape: null });
    const put = (p, x, y) => Object.assign(p, { x: x * mirror, y, vx: 0, vy: 0, speed: 0, z: 0, vz: 0,
      prev: {}, cd: 0, action: null, stun: 0, off: false, hasBall: false, face: Math.PI / 2, cutUntil: 0 });
    const [h, p, wing, mark, rim, helper] = G.players;
    put(h, -4.9, H.y - 5.4); put(p, 0.75, H.y - (far ? 4.95 : forced ? 1.8 : 2.65)); put(wing, 6.5, 6.2);
    put(mark, -4.9, h.y + (heat ? 0.98 : 1.82)); put(rim, cover ? -0.20 : 6, cover ? H.y - 0.58 : 6.7); put(helper, -5.9, 10.8);
    if (!forced) Object.assign(p, { vy: lateral ? -2.8 : far ? 4.3 : 2.9, speed: far ? 4.3 : 2.9 });
    h.hasBall = true; h.gotT = 8;
    Object.assign(G.ball, { state: 'held', holder: h.id, x: h.x, y: h.y, z: 1.2, wasShot: false, lastTouch: h.id, dead: false });
    Object.assign(T3.T, { nextPass: 9.5, nextPick: 99, acquired: 8 });
    game.seed(seed * 7919);
    const step = (from = {}, to = {}) => T3.tick(1/60, { 0: { ...z(), ...from }, 1: { ...z(), ...to } });
    return { PH, G, T: T3.T, A, h, p, mark, step };
  }
  function play(PH, opt) {
    const S = stage(PH, opt), { T, G, h, p, step } = S;
    opt.prepare?.(S);
    let P, at;
    for (let i = 0; i < 36; i++) {
      const from = opt.manual ? { k3: { Y: i === 0 || i === 5 }, mx: (opt.mirror || 1)*0.8, my: 0.6 } : {};
      step(from, { my: opt.forced ? 0 : opt.lateral ? -1 : 1, k3: { Y: !!opt.call && i === 0 } });
      if (T.pass) { if (T.pass.oop && T.pass.to === p) { P = T.pass; at = i; } break; }
      if (!h.hasBall || h.action?.type === 'shot' || h.action?.type === 'dunk' || h.action?.type === 'layup') break;
    }
    if (!P) return { sent: false };
    const width = P.oop.width, want = P.oop.lead - (opt.late || 0);
    let tapped = false, cueWidth;
    for (let i = 0; i < 140 && T.pass === P; i++) {
      const tap = P.t >= 0 && !tapped && P.duration - P.t <= want;
      if (tap) tapped = true;
      if (p.oopCue?.manual) cueWidth = p.oopCue.width;
      step({}, { my: !opt.forced && !opt.lateral && p.y < P.ty - 0.24 ? 1 : 0, k3: { X: tap } });
    }
    const caught = !!G.stats[p.id].alleyCatch, missed = !caught && (G.ball.state === 'loose' || G.players[G.ball.holder]?.tm !== h.tm);
    return { sent: true, at, width, cueWidth, grade: P.finish?.grade, caught, missed, error: P.error, hoopDistAtPass: PH.game.distHoop({x:P.oop.x,y:P.oop.y}) };
  }
  if (typeof module === 'object') module.exports = { stage, play }; else window.AlleyPasserQA = { stage, play };
})();

if (typeof require === 'function' && require.main === module) {
  const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
  const arg = k => process.argv.includes(k) && process.argv[process.argv.indexOf(k) + 1];
  const root = arg('--root') || path.resolve(__dirname, '..');
  let seed = 1;
  const PH = require(path.join(root, 'qa/replay-record.cjs')).load(null, () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296));
  if (arg('--profile')) PH.TUNE.load(JSON.parse(fs.readFileSync(arg('--profile'), 'utf8')));
  const N = 32, keys = ['nash','jokic','herro','kessler'], report = {};
  for (const key of keys) {
    const q = report[key] = {};
    for (const [name, opt] of Object.entries({ auto:{}, call:{call:true}, early:{far:true}, cover:{call:true,cover:true},
      away:{lateral:true}, manual:{manual:true,forced:true,late:0.073}, pressure:{manual:true,forced:true,late:0.073,heat:true} })) {
      const rows = [];
      for (let i = 0; i < N; i++) {
        seed = 41 * i + 7;
        rows.push(module.exports.play(PH, { ...opt, key, seed:i+1, mirror:i%2 ? -1 : 1 }));
      }
      const sent = rows.filter(r=>r.sent);
      if (opt.manual) assert(sent.length === N && sent.every(r => r.cueWidth === r.width), 'manual input works; displayed green window equals actual window');
      const avg = field => sent.length && +(sent.reduce((n,r)=>n+r[field],0)/sent.length).toFixed(4);
      q[name] = { sent:sent.length, frame:avg('at'), halfWindow:avg('width'), err:avg('error'),
        green:sent.filter(r=>r.grade==='green').length, caught:sent.filter(r=>r.caught).length, missed:sent.filter(r=>r.missed).length };
    }
  }
  console.log(JSON.stringify(report));
  if (process.argv.includes('--report')) return;
  const {nash, jokic, herro, kessler} = report;
  assert(nash.auto.sent > herro.auto.sent && herro.call.sent > kessler.call.sent && kessler.call.sent > 0 && kessler.call.sent < N/2);
  assert(nash.early.sent && jokic.early.sent && !kessler.early.sent, 'elite playmakers see the long cut');
  for (const q of Object.values(report)) assert(!q.cover.sent && !q.away.sent, 'no lobs over a set protector or to a teammate leaving the basket');
  assert(nash.manual.halfWindow > herro.manual.halfWindow && herro.manual.halfWindow > kessler.manual.halfWindow);
  assert(nash.manual.green > kessler.manual.green && kessler.pressure.missed > nash.pressure.missed);
  assert(kessler.pressure.err > kessler.manual.err && kessler.pressure.halfWindow < kessler.manual.halfWindow);
  // 同一名球员、同一传准和徽章：单改视野/判断，早一步的远切机会应该不同。
  const same = { key:'nash', seed:12, far:true }, run = opt => module.exports.play(PH, opt);
  assert(run(same).sent && !run({ ...same, prepare:({h})=>Object.assign(h.tendency,{vision:0.43,passIQ:0.61}) }).sent);
  const post = { key:'jokic', seed:12, forced:true };
  const front = ({G}) => Object.assign(G.players[4], { x:-0.69, y:9.62 });
  assert(!run(post).sent && run({ ...post, prepare:front }).caught && !run({ ...post, key:'kessler', prepare:front }).sent,
    'throw over a fronting defender to the post: a genuine catch, not an automatic lob to every standing big');
  PH.TUNE.set('l1_t3AlleyAiFreq', 0);
  assert(!run({key:'nash',call:true}).sent && run({key:'nash',manual:true,forced:true}).sent, 'AI frequency never blocks a legitimate manual input');
}
