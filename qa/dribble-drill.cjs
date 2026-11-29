// 过人训练：我持球做运球动作，电脑正常防守；每一招都记一条结果（晃开 / 晃开率没过 / 被读到 / 不在判定里），回合自动重开
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const ctx = vm.createContext({ console, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
ctx.window = ctx;
vm.runInContext('Date.now = () => 7; let randomSeed = 11; Math.random = () => ((randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5'])
  vm.runInContext(fs.readFileSync(path.join(root, 'js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
const gm = ctx.PH.game, G = gm.G, dt = 1 / 60;
const verbose = process.argv.includes('-v');
const KINDS = ['cross', 'hesi', 'inout', 'spin', 'stepback'];

function run(secs, opt = {}) {
  G.train.role = 'dribble';
  G.train.drills.dribble = Object.assign({}, gm.DRILLS.dribble.cfg, opt.cfg);
  gm.newGame({ mode: 'train', arch0: opt.me || 'kyrie', arch1: opt.df || 'joe', target: 9999 });
  gm.seed(opt.seed || 5);
  assert.equal(gm.drillOf().name, '过人训练');
  const me = G.players[0], reps = new Set();
  let next = opt.far ? 0.05 : 0.6, k = 0, seen = 0, q = opt.seed || 5;
  const pick = () => (q = (Math.imul(q, 1103515245) + 12345) >>> 0) % 997;
  for (let f = 0; f < secs * 60; f++) {
    const R = G.train.dr.rep; reps.add(R);
    const tr = G.time - R.t0;
    if (!R.res && me.hasBall && !me.action && tr > next) {
      const dd = Math.hypot(G.players[1].x - me.x, G.players[1].y - me.y);
      if (!opt.far || dd > 2.5) { const s = pick() % 2 ? 1 : -1, kind = opt.same ? 'cross' : KINDS[pick() % KINDS.length]; k++; gm._dbg.startMove(me, { mx: s, my: -0.5, dx: s, dy: 0 }, kind); }
      next = tr + (opt.every || 0.55);
    }
    if (tr < 0.1) next = Math.min(next, opt.far ? 0.05 : 0.6);
    gm.tick(dt, () => ({ ...gm.t5.zeroInp(), mx: opt.far ? 0 : 0, my: opt.far ? 0.6 : 0 }));
    const S = G.train.dr.st;
    while (S.n > seen) { const e = S.last[S.n - ++seen]; if (e && verbose) console.log(e.cat, e.why, '|', e.det, '|', e.name); }
  }
  return { st: G.train.dr.st, reps: reps.size };
}
const a = run(60), rd = run(40, { same: true, seed: 6 });
assert(rd.st.cats.read > 0 && rd.st.last.some((e) => e.why.startsWith('套路被摸清') || e.why.startsWith('被读到了')), 'repeating one move gets read');
const cats = a.st.cats;
console.log('verdicts', JSON.stringify(cats), 'reps', a.reps);
assert(a.reps > 4, 'drill keeps looping');
for (const c of ['ok', 'rate']) assert(cats[c] > 0, 'reached category ' + c);
for (const e of a.st.last) { assert(e.why, 'every result explains itself'); }
assert(a.st.last.filter((e) => e.cat === 'rate').every((e) => /晃开率 \d+%/.test(e.det) && /控球 \d+ \/ 防守 \d+/.test(e.det)), 'rate failures show chance and ratings');
// 晃人倍率 0：进了判定也绝不会晃开（概率真的来自游戏参数）
gm.CFG.ankle = 0; const z = run(30, { seed: 9 }); gm.CFG.ankle = gm.CFG_DEF.ankle;
if (verbose) for (const e of z.st.last) console.log('Z', e.cat, e.why, e.det);
assert(z.st.last.filter((e) => e.cat === 'ok' && !/技能|伸手/.test(e.why)).every((e) => !/晃/.test(e.why)), 'ankle multiplier 0 never shakes');
// 防守距离拉开：超出有效距离的招记为「离得太远」
const f = run(20, { cfg: { gap: 3.4 }, far: true, every: 0.05, seed: 3 });
assert(f.st.cats.phys > 0 && f.st.last.some((e) => e.why === '离得太远' && /超过 [\d.]+ 米/.test(e.det)), 'out-of-range moves reported');
// 控球高的人晃开率更高（属性生效）
const avg = (o) => o.st.nCh ? o.st.sumCh / o.st.nCh : 0;
const hi = run(40, { seed: 4, me: 'kyrie' }), lo = run(40, { seed: 4, me: 'joe' });
console.log('avg chance kyrie', avg(hi).toFixed(3), 'joe', avg(lo).toFixed(3));
assert(avg(hi) > avg(lo), 'handling raises the shake chance');
// 设置对象跨回合有效
const C = gm.drillCfg('dribble'); gm.drillRep();
assert.equal(gm.drillCfg('dribble'), C); C.gap = 1.6; gm.drillRep();
assert(Math.abs(Math.hypot(G.players[1].x - G.players[0].x, G.players[1].y - G.players[0].y) - 1.6) < 0.01, 'gap slider reaches next rep');
console.log('dribble drill OK');
