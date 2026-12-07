// 希罗对克莱的两段录像起点和左杆轨迹。两侧镜像跑实际挡拆和碰撞，不替唐斯摆位置。
(() => {
  const dt = 1 / 60, keys = ['herro', 'kuminga', 'kat', 'klay', 'drobinson', 'horford'];
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const clips = {
    approach: {
      t: 8.3, age: 0.15,
      players: [[.297,4.667,3.211,.297,.38],[-4.641,7.404,3.032,.585,.043],[1.275,6.11,-3.59,-3.089,3.813],
        [.046,5.673,.946,-.751,-1.423],[-4.681,8.959,1.529,-.783,-.322],[1.979,7.994,-3.708,-2.681,-2.53]],
      moves: [[.723,.086],[.743,.158],[.739,.293,1],[.706,.405,1],[.634,.471,1],[.629,.478,1],[.622,.435],[.378,.291],[0,0],[0,0],
        [.846,.309],[.835,.546],[.829,.559]]
    },
    set: {
      t: 92.167, age: 0.10,
      players: [[.359,4.605,.089,.057,1.609],[-3.582,8.943,-5.599,-4.211,-2.497],[1.123,5.689,0,0,4.058],
        [.178,5.385,.393,-.047,-1.363],[-2.185,10.597,-3.81,-2.902,-2.478],[1.247,7.303,-1.895,-2.246,-2.284]],
      moves: [[.602,.315],[.729,.326],[.976,.219],[.963,.268],[.939,.344],[.835,.55,1],[.82,.572,1],[.817,.576,1],
        [.695,.719,1],[.641,.767,1],[.638,.77,1],[.62,.785,1],[.823,.568,1]]
    },
    contact: {
      t: 72.533, age: 0.15,
      players: [[-1.51,4.191,-3.661,1.242,-3.708],[1.871,10.089,5.781,-4.145,-6.892],[-1.812,6.458,0,0,-13.359],
        [-.903,6.141,-1.375,.502,-8.113],[1.839,11.531,.059,.75,2.457],[-1.686,7.764,.385,-.376,-13.337]],
      moves: [[-.8,.358],[-.696,.718,1],[-.591,.807,1],[-.485,.874,1],[-.349,.867],[-.38,.819],[0,0],
        [.813,-.582],[.74,-.672],[.727,-.687],[.734,-.679],[.741,-.671]]
    }
  };
  function stage(PH, name, mirror, seed) {
    const { game, T3 } = PH, { G, t5: A } = game, { T } = T3, clip = clips[name];
    T3.stop(); game.seed(seed);
    T3.start({ slots: keys.map((arch, i) => ({ arch, role: i ? 'cpu' : 'human' })), clock: 24, local: 0, replay: false });
    const [h, m, s, d, weak, help] = G.players;
    Object.assign(G, { time: clip.t, phase: 'live', off: 0, chk: null, intro: null, needClear: false, tape: null, banner: null });
    G.vopt.replay = false;
    G.players.forEach((p, i) => {
      const [x, y, vx, vy, face] = clip.players[i];
      Object.assign(p, { x: x * mirror, y, vx: vx * mirror, vy, face: mirror > 0 ? face : Math.PI - face, speed: Math.hypot(vx, vy),
        z: 0, vz: 0, stun: 0, action: null, hasBall: p === h });
    });
    Object.assign(G.ball, { x: h.x, y: h.y, z: 1.1, state: 'held', holder: h.id, dead: false });
    const marks = new Map([[d, h], [weak, m], [help, s]]);
    marks.forEach((p, q) => { q.opp = p; p.opp = q; });
    const phase = name === 'approach' ? 'approach' : 'set';
    const pick = { s, h, d, phase, offball: false, side: s.x < d.x ? -1 : 1, at: G.time - clip.age };
    if (phase === 'set') { s.screen3 = true; pick.planted = { x: s.x, y: s.y }; }
    Object.assign(T, { pick, acquired: G.time - 2, defTeam: 1, switchAt: Infinity, nextPick: Infinity, marks });
    return { G, T, T3, A, clip, h, s, pick, mirror };
  }
  function input(S, n) {
    const [mx, my, rt] = S.clip.moves[Math.min(Math.floor(n / 6), S.clip.moves.length - 1)];
    return { ...S.A.zeroInp(), mx: mx * S.mirror, my, sprint: !!rt };
  }
  function run(PH, name, mirror, seed, onFrame = () => {}) {
    const S = stage(PH, name, mirror, seed), { G, T, T3, h, s, pick } = S;
    const out = { exit: null, contact: null, ask: null, pop: false, gap: Infinity, spot: null };
    onFrame(S, 0);
    for (let i = 0; i < 77; i++) {
      T3.tick(dt, { [h.id]: input(S, i) });
      const t = (i + 1) * dt;
      if (!h.hasBall || G.phase !== 'live') break;
      if (pick.hit && out.contact === null) out.contact = t;
      if (T.pick === pick && pick.phase === 'roll' && out.exit === null) Object.assign(out, { exit: t, pop: pick.pop, spot: pick.spot });
      if (i >= 12 && h.speed > 3.1) out.gap = Math.min(out.gap, dist(h, s));
      if (G.pickAsk?.from === s.id && out.ask === null) out.ask = t;
      onFrame(S, t);
    }
    return out;
  }
  const api = { stage, input, run };
  if (typeof module === 'object') module.exports = api;
  else window.KatPopQA = api;
})();

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
  const at = flag => process.argv.includes(flag) && process.argv[process.argv.indexOf(flag) + 1];
  const PH = require(path.join(at('--root') || path.resolve(__dirname, '..'), 'qa/replay-record.cjs')).load();
  if (at('--profile')) PH.TUNE.load(JSON.parse(fs.readFileSync(at('--profile'), 'utf8').replace(/^\uFEFF/, '')));
  for (const name of ['approach', 'set', 'contact']) for (const mirror of [-1, 1]) {
    const result = Array.from({ length: 16 }, (_, i) => module.exports.run(PH, name, mirror, i * 8191 + 17));
    const timed = result.filter(x => x.exit !== null);
    const mean = (list, f) => list.reduce((n, x) => n + f(x), 0) / list.length;
    const exit = mean(timed, x => x.exit), gap = mean(result, x => x.gap);
    const pops = timed.filter(x => x.pop), contacts = timed.filter(x => x.contact !== null);
    console.log(name, mirror, { pop: pops.length, exit: +exit.toFixed(3), gap: +gap.toFixed(3), afterHit: +(mean(contacts, x => x.exit - x.contact) || 0).toFixed(3) });
    if (process.argv.includes('--report')) continue;
    assert(pops.length >= 14 && exit < 0.27, name + ': 唐斯及时外弹');
    if (name !== 'contact') assert(gap > (name === 'set' ? 1.48 : 1.1), name + ': 拆开后留出希罗的路线');
    else assert(contacts.length >= 14 && contacts.every(x => x.exit - x.contact <= 0.12), '实际挡到防守人后少等一拍');
  }
}
