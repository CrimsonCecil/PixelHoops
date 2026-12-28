const assert = require('node:assert/strict');
const { fixture } = require('./cpu-stamina.cjs');
const { ctx, gm, G, qa } = fixture('cpu');
const { TUNE: tune } = ctx.PH;
const { K, t5, _dbg: dbg } = gm;
const close = (a, b, label) => assert(Math.abs(a - b) < 1e-9, `${label}: expected ${b}, got ${a}`);
const SEQ = ['cross', 'inout', 'stepback', 'cross', 'inout', 'stepback'];
const HIGH = { l1_cbStaminaMax: 100 };
const C1 = { l1_moveCost: 10, l1_cbStep: 1.1, l1_cbWin: 0.12, l1_bgChainSt: 0.7 };

function costs(seq, badges = [], tier = 3, overrides = {}, initial = 100) {
  tune.load({ l1_stamRegen: 0, ...overrides });
  gm.seed(7);
  gm.newGame({ mode: '2p', arch0: 'lebron', arch1: 'gobert', target: 999 });
  const [p, d] = G.players;
  Object.assign(G, { phase: 'live', needClear: false });
  Object.assign(G.ball, { state: 'held', holder: p.id, dead: false });
  Object.assign(p, { x: 0, y: 5, z: 0, hasBall: true, opp: d, stam: 100, speed: 2 });
  p.arch = { ...p.arch, key: 'qa', _bt: Object.fromEntries(badges.map(b => [b, tier[b] ?? tier])) };
  Object.assign(p.r, { sta: 0.5, badges });
  Object.assign(d, { x: -4, y: 4, off: true, opp: p, hasBall: false });
  return seq.map(kind => {
    p.stam = initial; // 单独量每招，避免低体力归零掩盖超额扣费。
    const n = ctx.charges.length;
    dbg.startMove(p, { ...t5.zeroInp(), dx: 1 }, kind);
    assert.equal(p.action.kind, kind.startsWith('uu') ? 'uu' : kind);
    assert.equal(ctx.charges.length, n + 1, kind + ' charged once');
    assert.equal(ctx.moveCharges.at(-1).index, n);
    close(ctx.charges[n].cost, initial - p.stam, kind + ' actual charge');
    G.time += 0.2;
    return { drop: initial - p.stam, combo: p.combo, dcn: p.dcn };
  });
}

const meta = tune.meta('l1_cbStaminaMax');
assert.deepEqual([meta.v, meta.min, meta.max, meta.sub], [16, 1, 100, '连招']);
assert.match(meta.note, /^越大/);
tune.set(meta.k, 6);
assert.equal(K.cbStaminaMax, 6);
const saved = tune.over();
assert.equal(saved[meta.k], 6);
tune.load(C1);
assert.equal(K.cbStaminaMax, 16, 'old saves get the new default');
tune.load(saved);
assert.equal(K.cbStaminaMax, 6, 'explicit limit survives a save round trip');
tune.reset(meta.k);
assert.equal(K.cbStaminaMax, 16);

// 高上限保留旧公式的六招递增和徽章档位对照。
const single = {};
for (const k of new Set(SEQ)) single[k] = costs([k], [], 3, HIGH)[0].drop;
const hndX = K.mvHndSt * Math.min(1, Math.max(0, (0.9 - G.players[0].r.hnd) / 0.2));   // 低控球耗体加成和连招递增相加，不连乘
const ramp = (r) => (1 + K.cbStep * (r.combo - 1)) * (1 + K.cbCost * r.dcn) - 1;

const plain = costs(SEQ, [], 3, HIGH);
plain.forEach((r, i) => {
  assert.equal(r.combo, i + 1, 'move ' + (i + 1) + ' must extend the chain');
  assert.equal(r.dcn, Math.min(K.cbMax, i));
  close(r.drop / single[SEQ[i]], (1 + ramp(r) + hndX) / (1 + hndX), 'no badge: move ' + (i + 1) + ' ramp');
  if (i) assert(r.drop / single[SEQ[i]] > plain[i - 1].drop / single[SEQ[i - 1]], 'each extra chained move costs more than the last');
});
assert(plain[3].drop / single.cross >= 2.5, 'fourth chained move costs at least 2.5x a single move');

function verifyCap(actual, reference, cap, label) {
  assert(reference.some(r => r.drop > cap), label + ' must exercise the limit');
  actual.forEach((r, i) => {
    const prev = reference[i];
    assert.deepEqual([r.combo, r.dcn], [prev.combo, prev.dcn], label + ' keeps chain stages');
    close(r.drop, Math.min(prev.drop, cap), label + ' move ' + (i + 1));
  });
}

verifyCap(costs(SEQ), plain, 16, 'default');
verifyCap(costs(SEQ, [], 3, { l1_cbStaminaMax: 6 }), plain, 6, 'low cap including first move');
for (const badge of ['tight', 'ankle']) for (const tier of [1, 2, 3, 4]) {
  const tf = K['bgT' + tier];
  const flat = Object.fromEntries(Object.keys(single).map((k) => [k, costs([k], [badge], tier, HIGH)[0].drop]));
  const bgK = 1 + (K.bgChainSt - 1) * tf;
  const full = costs(SEQ, [badge], tier, HIGH);
  full.forEach((r, i) => {
    close(flat[SEQ[i]], single[SEQ[i]] * (badge === 'tight' ? 1 + (K.bgTightSt - 1) * tf : 1), badge + ' base cost');
    close(r.drop / flat[SEQ[i]], (1 + ramp(r) * bgK + hndX) / (1 + hndX), badge + ' tier ' + tier + ': move ' + (i + 1) + ' ramp');
    if (i) assert(r.drop / flat[SEQ[i]] < plain[i].drop / single[SEQ[i]], badge + ' ramps up more slowly');
  });
  // 名人堂运球如丝前六招都不到 16，延长到九招检验减免后跨线。
  const long = SEQ.concat(SEQ.slice(0, 3));
  verifyCap(costs(long, [badge], tier), costs(long, [badge], tier, HIGH), 16, badge + ' tier ' + tier);
}

const both = ['tight', 'ankle'];
const tiers = { tight: 1, ankle: 4 };
const full = costs(SEQ, both, tiers, { ...C1, ...HIGH });
full.forEach((r, i) => {
  const base = single[SEQ[i]] * C1.l1_moveCost / gm.CFG_DEF.moveCost;
  const chain = 1 + (C1.l1_bgChainSt - 1) * K.bgT4;
  close(r.drop, base * (1 + (K.bgTightSt - 1) * K.bgT1) * (1 + hndX + ramp(r) * chain) / (1 + hndX), 'stronger chain badge only');
});
verifyCap(costs(SEQ, both, tiers, C1), full, 16, 'old C1 without cap');
verifyCap(costs(SEQ, both, tiers, { ...C1, l1_cbStaminaMax: 9 }), full, 9, 'C1 low cap');
close(costs(['cross'], [], 3, { l1_cbStaminaMax: -5 })[0].drop, 1, 'malformed imported cap cannot grant stamina');
close(costs(['cross'], ['tight'], 4, { l1_bgTightSt: 0 })[0].drop, 0, 'strong badge cannot grant stamina');
const repeat = costs(['cross', 'inout', 'inout']);
assert.equal(repeat[2].combo, 1);
close(repeat[2].drop, single.inout, 'same move resets ramp');
console.log('PASS high cap preserves six-move ramp, default 16 and low limits apply after badge discounts, C1 and repeat reset');

const other = ['postspin', 'postdrop', 'postface', 'postshim', 'uuForward', 'uuBack', 'uuLeft', 'uuRight'];
for (const kind of other) {
  const high = costs(['cross', kind], [], 3, HIGH)[1];
  const low = costs(['cross', kind], [], 3, { l1_cbStaminaMax: 1 })[1];
  assert(high.drop > 1);
  assert.deepEqual(low, high, kind + ' keeps original charge');
}

function impact(cap) {
  // 对抗强度取决于接触瞬间的体力。两次都在过人扣费后以 80 体力碰撞。
  const initial = 80 + Math.min(single.cross, cap);
  const [move] = costs(['cross'], [], 3, { l1_cbStaminaMax: cap }, initial);
  const [p, d] = G.players;
  Object.assign(p, { vx: 7, vy: 0 });
  Object.assign(d, { off: false, x: p.x + 0.5, y: p.y, vx: 0, vy: 0, stam: 100 });
  const before = p.stam;
  qa.collide(p, d);
  assert.equal(G.bumpT, G.time);
  close(before, 80, 'crossover before contact');
  assert(initial - p.stam > move.drop + 1 && d.stam < 99, 'same-frame collision must charge both players separately');
  return [before - p.stam, 100 - d.stam];
}
const lowHit = impact(1), highHit = impact(100);
lowHit.forEach((cost, i) => close(cost, highHit[i], 'unchanged collision charge ' + i));
console.log('PASS four post moves, four up-and-under directions and both sides of a same-frame collision remain separately charged');

// 第 3 场第 3809 帧。录像没有按键，按可见站位和移动方向重建两次拨杆。
// 正常 60Hz 推进 3V3，不重置体力。第 3814 和 3815 帧还包含移动恢复。
function possession(arch, coverage, overrides = {}) {
  const { T3 } = ctx.PH;
  T3.stop();
  tune.load({ ...C1, l1_stRgMove: 8, l1_speedMul: 0.9, l1_cbK: 0.11, ...overrides });
  gm.seed(7713);
  const slots = ['pritchard', arch, 'cardwell', 'drusmith', 'keshadjohnson', 'giannis'].map(arch => ({ arch, role: 'cpu' }));
  T3.start({ slots, clock: 24, target: 21, replay: false });
  t5.checkStep(2);
  Object.assign(G, { phase: 'live', time: 135.567, off: 0, needClear: false, chk: null, intro: null, shotClock: 15 });
  Object.assign(G.ball, { state: 'held', holder: 1, dead: false, x: -6.254, y: 8.697 });
  const p = G.players[1], d = G.players[4];
  const at = [
    [-6.935,11.526,0.239,3.147,1.495,81.016], [-5.605,8.482,0.331,6.897,1.665,83.654],
    [1.967,11.479,1.663,-1.786,5.049,91.337], [-6.032,10.971,0.39,3.748,-4.816,71.545],
    [-4.088,8.424,-1.805,3.343,-3.18,88.867], [0.628,12.099,0.364,-0.206,-1.186,88.687],
  ];
  G.players.forEach((pl, i) => {
    const [x, y, vx, vy, face, stam] = at[i];
    Object.assign(pl, { x, y, vx, vy, face, stam, speed: Math.hypot(vx, vy), hasBall: pl === p, opp: G.players[(i + 3) % 6], gather: false });
  });
  p.hand = -1;
  if (coverage === 'away') Object.assign(d, { x: 5, y: 3, vx: 0, vy: 0 });
  const offset = ctx.moveCharges.length;
  let before;
  for (let frame = 1; frame <= 12; frame++) {
    const input = G.players.map(() => t5.zeroInp());
    if (frame === 1 || frame === 11) {
      const dy = frame === 1 ? -1 : 1;
      Object.assign(input[p.id], { dx: 1, dy, mx: 1, my: dy, a3: true, rsNoFin: true });
    }
    t5.step(input, 1 / 60);
    if (frame === 10) before = p.stam;
  }
  const moves = ctx.moveCharges.slice(offset).filter(m => m.id === p.id);
  assert.equal(moves.length, 2);
  assert.equal(p.combo, 2);
  return { before, after: p.stam, kind: p.action.mv || p.action.kind, costs: moves.map(m => ctx.charges[m.index].cost) };
}
for (const coverage of ['recorded', 'away']) {
  const baseline = possession('butler', coverage, HIGH);
  const capped = possession('butler', coverage);
  for (const result of [baseline, capped]) {
    assert.equal(result.kind, 'shoulder');
    close(result.costs[0], 9.492, 'same first charge');
    close(result.before, 76.402, 'stamina before second move');
  }
  close(baseline.costs[1], 23.75712, 'old C1 second charge');
  close(baseline.after, 53.09288, 'old C1 including recovery');
  close(capped.costs[1], 16, 'C1 limit');
  close(capped.after, 60.85, 'C1 including recovery');
}
const shooter = possession('curry', 'recorded');
assert.equal(shooter.kind, 'inout');
assert(shooter.costs[1] > 0 && shooter.costs[1] < 16);
assert.deepEqual(shooter, possession('curry', 'recorded', HIGH), 'cheaper action remains unchanged for a different ball handler');
console.log('PASS 3V3 saved possession: C1 23.75712 → 16, two coverages and a second ball handler');
