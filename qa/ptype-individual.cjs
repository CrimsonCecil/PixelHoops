// node qa/ptype-individual.cjs [--profile ../c1.json]
// 同人同位同种子，控制组只在开赛后让主打法查询返回空，保留原球员属性、徽章和动作包。
// 精确对照把相同按键送进比赛物理步；独立的全电脑回合另从各自 tick 入口跑到出手。
'use strict';
const assert = require('node:assert/strict');
require('./brain-teamwork.cjs');
require('../js/team5.js');
PH.input = { read: () => ({}), read5: () => ({}), endTick() {} };
const { game, T3, T5, manager: M, PT } = PH, { G, t5: A } = game;
// brain-teamwork 已按 --profile 载入配置。两组固定抽样每次都跑，避免把“未跨过判定线”误当成无效。
const profile = process.argv.indexOf('--profile');
const c1 = profile >= 0 && game.K.bShot === .4 && game.K.akRng === 1.8 && game.K.akMul === 1.1;
if (profile >= 0) console.log('配置', process.argv[profile + 1], '跳投封盖系数', game.K.bShot,
  '晃人距离', game.K.akRng, '晃人倍率', game.K.akMul);
const regular = PT.of, teams = {};
const keys = {
  allstar: 'curry', sniper: 'pritchard', creator: 'mccollum', slasher: 'cwhite', playmaker: 'haliburton',
  post: 'sengun', pointC: 'siakam', rim: 'mobley', lockdown: 'white', threeD: 'pgeorge',
  stretch: 'nreid', glass: 'duren', lob: 'jallen', twoway: 'tatum'
};
assert.deepEqual(Object.keys(keys).sort(), Object.keys(PT.types).sort());
for (const ab of T5.teamList()) for (const key of T5.lineup(ab).start) teams[key] = ab;
const near = (a, b, epsilon = 1e-8) => assert(Math.abs(a - b) < epsilon, `${a} != ${b}`);
const modes = ['1V1', '3V3', '大脑', '5V5'];
function setup(mode, id, active, defend, key = keys[id]) {
  const foil = 'giddey';
  PT.of = regular;
  T3.stop(); T5.stop(); M.cancel(); game.seed(17);
  if (mode === '1V1') {
    game.newGame({ mode: '2p', arch0: key, arch1: foil, target: 21 });
    game.introEnd();
    A.checkStep(2);
  } else if (mode === '5V5') {
    T5.start({ home: teams[key] || game.ARCH[key].team, away: 'CHI', human: -1 });
    if (!teams[key]) {
      T5.T.phase = 'dead';
      assert(T5.sub(0, T5.T.tm[0].on[4].key, key));
    }
    Object.assign(T5.T, { phase: 'live', time: 20, off: +defend, gclock: 180, phaseT: 1 });
  } else {
    assert(M.plan({ core: -1, attack: 'auto', defense: 'auto', switchRule: 'auto' }));
    const slots = [key, 'kuminga', 'portis', foil, 'klay', 'nurkic'].map(arch => ({ arch, role: 'cpu' }));
    T3.start({ slots, brain: mode === '大脑', clock: 24, replay: false }, M.begin().bench);
    A.checkStep(2);
    assert.equal(!!T3.T.brain, mode === '大脑');
  }
  const byKey = k => G.players.find(q => q.arch.key === k);
  const p = byKey(key), q = byKey(foil), s = defend ? q : p, d = defend ? p : q, b = G.ball;
  assert.equal(game.ptOf(p), id);
  Object.assign(G, { phase: 'live', time: 20, off: +defend, chk: null, intro: null, needClear: false,
    shotClock: 18, clearOk: null, banner: null, fouls: false });
  for (const x of G.players) Object.assign(x, { x: -6 + x.id * 1.2, y: 1, vx: 0, vy: 0, z: 0, vz: 0, speed: 0,
    cd: 0, hasBall: false, stun: 0, action: null, prev: A.zeroInp(), gather: false, dribDead: false, off: false, noGrabT: 0 });
  Object.assign(s, { x: 0, y: 5, face: Math.PI / 2, opp: d, hasBall: true, gotT: G.time });
  Object.assign(d, { x: 0, y: 10, face: -Math.PI / 2, opp: s });
  Object.assign(b, { state: 'held', holder: s.id, x: s.x, y: s.y, z: 1.2, dead: false, wasShot: false, lastTouch: s.id });
  game.seed(10);
  if (!active) PT.of = arch => arch === p.arch ? null : regular(arch);
  function step(offense = {}, defense = {}, dt = 1 / 60) {
    const input = x => ({ ...A.zeroInp(), ...(x === s ? offense : x === d ? defense : null) });
    if (mode === '1V1') game.tick(dt, input);
    else A.step(G.players.map(input), dt);
  }
  return { p, s, d, b, step };
}

function pair(mode, id, test, defend = false, key) {
  try {
    return [true, false].map(active => test(setup(mode, id, active, defend, key)));
  } catch (error) {
    error.message = mode + ' ' + id + ' ' + error.message;
    throw error;
  } finally {
    PT.of = regular;
  }
}
const move = { a3: true, dx: -1, dy: 0, rsNoFin: true };
function finish({ s, d, step }, lay = false) {
  let a;
  for (let i = 0; i < 120 && !G.stats[s.id].fga; i++) {
    const hold = !a || a.t < a.ideal;
    step(lay ? { a2: hold, my: 1, finishPick: { v: 'normal' } } : { a1: hold, plannedJumper: true });
    a ??= s.action;
  }
  assert.equal(a.type, lay ? 'layup' : 'shot');
  assert.equal(G.stats[s.id].fga, 1);
  assert.equal(G.lastShot.who, s.id);
  return G.lastShot;
}

function shooting(mode) {
  // 取真正离手的绿区，含起手和放球分属不同时窗的反例。
  function green(id, x, y, frames, k, hz = 64) {
    const [on, off] = pair(mode, id, scene => {
      const { s, b, step } = scene;
      Object.assign(s, { x, y, face: Math.atan2(A.HOOP.y - y, -x) });
      Object.assign(b, { x, y });
      for (let i = 0; i < frames; i++) step({}, {}, 1 / hz);
      return finish(scene).gw;
    });
    near(on / off, k);
  }
  green('sniper', 0, 5, 38, 1.08); // 起手 0.59375 秒，放球时已过 0.6 秒
  green('sniper', 0, 5, 39, 1);
  green('sniper', 0, 5, 36, 1, 60);
  green('stretch', 0, 5, 0, 1.05);
  green('pointC', 0, 7.5, 0, 1.05);
  green('pointC', 0, 8.65, 0, 1);
  green('pointC', 0, 5, 0, 1);
  for (const sign of [-1, 1]) {
    green('threeD', sign * 6.8, 11, 0, 1.05);
    green('threeD', sign * 6.1, 7.45, 0, 1);
    green('threeD', sign * 6.4, 11.6, 0, 1);
  }
  for (const delay of [0, 60]) {
    const [on, off] = pair(mode, 'creator', scene => {
      const { s, d, step } = scene;
      d.y = s.y + 1.9;
      step(move);
      assert.equal(s.action.type, 'move');
      for (let i = 0; i < 120 && (s.action || s.cd > 0); i++) step();
      for (let i = 0; i < delay; i++) step();
      d.x = s.x; d.y = s.y + 1.4;
      return finish(scene).contest;
    });
    near(on / off, delay ? 1 : .92);
  }
  // 干扰随防守实时变化。真实收招后，比较 0.9 秒前一帧与刚满 0.9 秒。
  const [recent, usual] = pair(mode, 'creator', ({ s, d, step }) => {
    d.y = 8;
    step(move);
    assert.equal(s.action.type, 'move');
    for (let i = 0; i < 120 && s.action; i++) step();
    const sample = () => {
      d.x = s.x; d.y = s.y + 1.4;
      return A.contestInfo(s, d, 'shot').c;
    };
    for (let i = 0; i < 53; i++) step();
    const before = sample();
    step();
    near(G.time - s.lastMoveT, .9);
    return [before, sample()];
  });
  near(recent[0] / usual[0], .92);
  near(recent[1], usual[1]);
  // 实际碰球的跳投封盖。各模式盖帽系数不同，选择刚好落在额外惩罚区间的种子。
  const half = mode === '3V3' || mode === '大脑';
  const blocks = seed => pair(mode, 'stretch', ({ s, d, b, step }) => {
    s.y = b.y = 6.6;
    Object.assign(d, { x: .24, y: s.y + .8 });
    game.seed(seed);
    let a;
    for (let f = 0; f < 60 && !a?.blockRolls; f++) {
      step({ a1: !a || a.t < a.ideal, plannedJumper: true }, { a1: f === (half ? 28 : 24) });
      a ??= s.action;
    }
    assert(a.F.blk > 1 && a.blockRolls?.[d.id]);
    assert.equal(G.stats[s.id].fga, 1);
    return G.stats[d.id].blk;
  });
  // 同人同位的抽样分别为 3V3 的 21.26% / 19.38%，1V1 和 5V5 的 29.21% / 24.76%。
  const original = blocks(half ? 112593176 : 36), lower = blocks(half ? 6484360 : 2257733);
  assert.deepEqual(c1 ? lower : original, [0, 1], mode + ' 大个出手点惩罚决定是否被盖');
  assert.deepEqual(c1 ? original : lower, c1 ? [0, 0] : [1, 1], mode + ' 空间型内线仍可能被盖');
}

function movement(mode) {
  const [healthy] = pair(mode, 'allstar', ({ p, step }) => { step({ mx: 1 }); return p.vx; });
  const [tired, plain] = pair(mode, 'allstar', ({ p, step }) => { p.stam = 14; step({ mx: 1 }); return p.vx; });
  assert(healthy > tired && tired > plain);
  near((healthy - tired) / (healthy - plain), .5);
  const [start, base] = pair(mode, 'slasher', ({ p, step }) => { step({ mx: 1 }); return p.vx; });
  near(start / base, 1.06);
  const [fast, slow] = pair(mode, 'playmaker', ({ p, step }) => {
    step(move);
    assert.equal(p.action.type, 'move');
    const cd = p.cd;
    let f = 0;
    while ((p.action || p.cd > 0) && f++ < 60) step();
    step(move);
    assert.equal(p.action.type, 'move');
    return { cd, f };
  });
  near(fast.cd / slow.cd, .9);
  assert(fast.f < slow.f);
  const [bump, normal] = pair(mode, 'post', ({ s, d, step }) => {
    Object.assign(s, { y: 9, face: -Math.PI / 2, post: true });
    d.y = 9.8;
    G.postBumpT = 0;
    for (let f = 0; f < 30 && !G.postBumpT; f++) step({ post: true, my: 1 });
    assert(G.postBumpT > 0 && d.seal > G.time);
    return d.vy;
  });
  near(bump - normal, .16);
  // 测第一步与达到限速的横移，避免用转向角变化冒充速度差。
  for (const [id, high, inside, ratio] of [
    ['threeD', false, false, 1.06], ['rim', false, true, 1.10], ['rim', true, true, 1.04],
    ['rim', false, false, 1], ['rim', true, false, 1], ['lockdown', true, false, 1.05]
  ]) {
    const [on, off] = pair(mode, id, ({ s, d, step }) => {
      s.y = 3; d.y = inside ? 10 : 7;
      if (high) d.vx = d.speed = mode === '5V5' ? 5.4 : 4;
      step({}, { mx: 1, a3: id === 'lockdown' }, 1 / 30);
      return d.vx;
    }, true);
    near(on / off, ratio);
  }
}

function contact(mode) {
  const stunned = seed => pair(mode, 'lockdown', ({ d, s, step }) => {
    Object.assign(d, { y: s.y + 1.13, vx: 3, vy: -1 });
    game.seed(seed);
    step(move);
    assert.equal(s.action.type, 'move');
    return d.stun > 0;
  }, true);
  const original = stunned(mode === '1V1' ? 166 : mode === '5V5' ? 102 : 64);
  const lower = stunned(mode === '1V1' ? 2131178 : 6984764);
  assert.deepEqual(c1 ? lower : original, [false, true], mode + ' 防守大闸减小吃晃概率');
  assert.deepEqual(c1 ? original : lower, c1 ? [false, false] : [true, true], mode + ' 对照双方均处在判定线同一侧');
  for (const [id, lay, key] of [['slasher', true], ['twoway', true, 'tatum'], ['twoway', false, 'holland']]) {
    const [on, off] = pair(mode, id, scene => {
      const { s, d, b } = scene;
      if (lay) b.y = s.y = 10.7;
      d.y = s.y + 1.4;
      return finish(scene, lay);
    }, id === 'twoway', key);
    if (id === 'slasher') {
      near(on.contest, off.contest);
      assert(on.prob > off.prob);
    } else assert(on.contest > off.contest);
  }
}

// 找真正被拾起的最远落点，去掉未起跳时的地面缩放，比较基础范围。
function rebounding(mode) {
  for (const shot of [true, false]) {
    const limits = [];
    for (const active of [true, false]) {
      let lo = 0, hi = 2;
      for (let i = 0; i < 16; i++) {
        const { p, b, step } = setup(mode, 'glass', active, false);
        p.hasBall = false; p.y = 7;
        const x = (lo + hi) / 2;
        Object.assign(b, { state: 'loose', x, y: p.y, z: 1.55, wasShot: shot, holder: -1,
          dead: false, vx: 0, vy: 0, vz: 0, lk: null, noPick: 0 });
        step();
        if (p.hasBall) lo = x;
        else hi = x;
      }
      limits.push(lo);
    }
    PT.of = regular;
    near(limits[0] - limits[1], shot ? .3 * game.K.rbGnd : 0, 2 / 65536);
  }
  for (const [key, x, result, z = .58] of [
    ['jallen', 1.2, ['补扣', '补扣']], ['jallen', 1.48, ['补扣', '补篮']], ['jallen', 1.62, ['补篮', '补篮']],
    ['ighodaro', 1.2, ['补扣', '摘板']], ['ighodaro', 1.62, ['摘板', '摘板']],
    ['ighodaro', 1.2, ['摘板', '摘板'], .26]
  ]) {
    const outcomes = pair(mode, 'lob', ({ p, b, step }) => {
      // 顺着起跳惯性扑向篮筐。低板反例仍在下落，不能重新起飞。
      Object.assign(p, { hasBall: false, x, y: A.HOOP.y, z, face: Math.PI, vx: z > .3 ? -5 : 0, vz: z > .3 ? 5 : -.2 });
      Object.assign(b, { state: 'loose', wasShot: true, dead: false, x, y: A.HOOP.y, z: 2.83,
        vx: 0, vy: 0, vz: -.4, lk: null, noPick: 0, holder: -1, lastTouch: p.id });
      step({}, {}, 1 / 120);
      const stats = G.stats[p.id];
      assert.equal(stats.oreb, 1);
      assert.equal(stats.fga, Number(!!b.shot?.pb));
      return b.shot?.name || (p.hasBall && '摘板');
    }, false, key);
    assert.deepEqual(outcomes, result);
  }
}

// 额外从真实电脑入口实跑，既不代按动作，也不把大脑版直接当成原版。
function autonomous(mode) {
  const [on, off] = pair(mode, 'sniper', ({ p, d }) => {
    if (mode === '1V1') p.ctrl = 'cpu';
    G.shotClock = 1.75;
    if (mode === '5V5') Object.assign(T5.T, { sclock: 1.75, possT: 5, holdT: 3 });
    else if (mode !== '1V1') Object.assign(T3.T, { acquired: 20, nextPass: 19.7, nextPick: 19.5 });
    G.players.forEach((q, i) => {
      if (q !== p && q !== d) Object.assign(q, { x: (i % 2 ? -1 : 1) * (3 + i * .24), y: 6 + i * .5 });
    });
    for (let i = 0; i < 160 && G.phase === 'live' && !G.stats.some(st => st.fga || st.tov); i++) {
      if (mode === '1V1') game.tick(1 / 60, () => A.zeroInp());
      else if (mode === '5V5') T5.tick(1 / 60);
      else T3.tick(1 / 60, {});
    }
    assert.equal(G.stats[p.id].fga, 1);
    return G.lastShot.gw;
  });
  near(on / off, 1.08);
  if (mode === '5V5') {
    // 无球防守另有指令加速上限，不能只测满杆速度。
    for (const [id, distance, factor] of [
      ['threeD', 1.925, 1.06], ['rim', 3.475, 1.10], ['rim', 3.525, 1], ['lockdown', 1.925, 1]
    ]) {
      const [fast, base] = pair(mode, id, ({ p, s }) => {
        p.y = A.HOOP.y - distance; s.y = 4;
        p.mark = G.players[8];
        Object.assign(p.mark, { x: 5.8, y: 8.8 });
        T5.tick(1 / 60);
        assert(p.opp === p.mark && p.opp !== s && !p.stance);
        return Math.hypot(p.vx, p.vy);
      }, true);
      near(fast / base, factor);
    }
  }
}

for (const mode of modes) {
  shooting(mode);
  movement(mode);
  contact(mode);
  rebounding(mode);
  autonomous(mode);
  console.log('PASS', mode, Object.keys(keys).length, '种主打法，投篮、脚步、对抗、篮板及电脑入口');
}
