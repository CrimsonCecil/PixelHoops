// node qa/manager-jump.cjs [--profile C1.json] [--json]。固定站位对照，不能用来估算自然争球频率。
'use strict';
const assert = require('node:assert/strict');
const { start } = require('./brain-teamwork.cjs');
require('../js/managerjump.js');
require('../js/tape.js');
const { game, T3 } = PH,
  { G, t5: A } = game,
  { T } = T3;
const base = ['curry', 'jgreen', 'markkanen', 'holiday', 'lebron', 'robwilliams'];
let frame, events, scene;
const sounds = [], sfx = A.sfx;
A.sfx = (name, level) => {
  if (['reboundGood','reboundBad','whistle'].includes(name)) sounds.push({ frame, name, level });
  sfx(name, level);
};
T3.onJump = (type, data) => {
  const at = type === 'catch' ? G.players.map(p => [p.x, p.y, p.stam]) : undefined;
  events.push({ frame, type, ...data, at });
};
const step = () => {
  frame++;
  T3.tick(1 / 60, {});
  const duel = T.jump.scene();
  if (!duel) return;
  assert(events.some((e) => e.type === 'held'), '开场和争球未成立时不演出');
  if (!duel.actors) return;
  const b = G.ball;
  scene ??= { clock: G.shotClock, score: [...G.score], pulls: [], zoom: 0 };
  assert.equal(G.shotClock, scene.clock);
  assert.deepEqual(G.score, scene.score);
  assert.equal(G.phase, duel.call ? 'whistle' : 'grip');
  assert.equal(new Set(duel.lines).size, 2);
  scene.zoom = Math.max(scene.zoom, duel.zoom);
  scene.pulls.push((b.x - duel.x) * duel.dx + (b.y - duel.y) * duel.dy);
  for (const { p } of duel.actors) {
    const k = PH.dishRig(p);
    assert([k.handL, k.handR].some(([x, y, z]) =>
      Math.hypot(x - b.x, y - b.y, z - b.z) <= PH.render.BALL_R + 1e-5), '拉扯时双方必须有手触球');
  }
};
function finish() {
  while (T.jump.active() && frame < 700) step();
  assert(!T.jump.active(), '跳球必须结束');
  if (events.at(-1)?.type !== 'restart') return;
  const last = events.at(-1),
    catcher = events.find((e) => e.type === 'catch');
  const cues = sounds.filter(s => s.name.startsWith('rebound'));
  assert.deepEqual(cues, [{ frame: catcher.frame, name: catcher.tm ? 'reboundBad' : 'reboundGood', level: 2 }]);
  assert.equal(G.phase, 'live');
  assert(!G.chk && !G.needClear && !G.banner);
  assert.equal(last.frame, catcher.frame);
  assert.equal(G.ball.holder, catcher.id);
  assert.equal(T3.holder(), G.players[catcher.id]);
  assert.deepEqual(G.players.map(p => [p.x,p.y,p.stam]), catcher.at);
  assert(game.distHoop(T3.holder()) > 6.75, '跳球接应点应在弧外');
  const pair = events.findLast(e => e.type === 'setup').ids.map(i => G.players[i]);
  assert(pair.every(p => !p.z && p.y > T3.holder().y), '两名跳球人落地后应已往篮下回收');
  assert.equal(T.marks.size, 3);
  assert(G.players.every(p => p.opp && p.opp.tm !== p.tm));
  assert.equal(last.tm, G.off);
  assert.equal(catcher.tm, G.off);
  assert(catcher.two >= 0.08 && catcher.dist <= PH.render.BALL_R);
  assert(events.find((e) => e.type === 'tap').dist <= PH.render.BALL_R);
  assert(!G.jumpRef && G.players.every((p) => !p.pose.board && !p.pose.scoopHand && !p.pose.passHands?.pressBall));
  const tape = PH.TAPE.current().frames;
  assert(tape.filter((f) => f.jumpRef).length >= 45 && tape.every((f, i) => !i || f.t > tape[i - 1].t));
}
function open(keys, seed, intro = false) {
  frame = 0;
  scene = null;
  events = [];
  sounds.length = 0;
  start(keys, 'auto', seed, 21);
  if (intro) {
    game.introStart();
    game.introEnd();
  }
  assert.equal(G.phase, 'tip');
  finish();
  assert.equal(events.filter((e) => e.type === 'restart').length, 1);
  assert.equal(G.shotClock, 24);
  assert(G.stats.every((s) => !s.stl && !s.blk && !s.reb && !s.tov));
  return { keys, seed, events, off: G.off };
}
const opening = [],
  fixed = [];
assert.deepEqual(open(base, 31047), open(base, 31047, true));
for (const [x, y] of [
  ['markkanen', 'robwilliams'],
  ['wemby', 'robwilliams'],
  ['markkanen', 'wemby'],
  ['wemby', 'gobert'],
]) {
  for (let seed = 31047; seed < 31055; seed++) {
    const keys = base.slice();
    keys[2] = x;
    keys[5] = y;
    opening.push(open(keys, seed));
  }
}
assert.equal(new Set(opening.map((x) => x.off)).size, 2);
function test(type, a, b, d, trail, clock = 9, poke, variant, seed = 41412, keys = base) {
  open(keys, seed);
  events = [];
  sounds.length = 0;
  frame = 0;
  G.phase = 'live';
  G.off = 0;
  G.shotClock = clock;
  G.time = 5;
  G.chk = null;
  const p = G.players[a],
    q = G.players[b],
    board = type === 'board';
  const o = (G.ball = {
    state: 'loose',
    holder: -1,
    x: 0,
    y: 8,
    z: board ? 2.03 : 1.24,
    vx: 0,
    vy: 0,
    vz: -2,
    spin: 0,
    wasShot: board,
    dead: false,
    poke,
  });
  for (const r of G.players) {
    r.hasBall = r.gather = false;
    r.action = r.grip = null;
    r.pose = { ...r.pose };
    for (const key of ['board', 'passHands', 'scoopHand', 'stealHand']) delete r.pose[key];
  }
  for (const r of [p, q]) {
    r.face = r === p ? 0 : Math.PI;
    r.x = (r === p ? -1 : 1) * d;
    r.y = 8;
    r.z = board ? 0.12 : 0;
    r.vz = board ? -1.5 : 0;
    if (board) r.action = { type: 'block', reb: true, t: 0.5 };
    if (type === 'drop' || type === 'chase') {
      r.pose.scoopHand = { side: 'R', local: A.scoopLocal(r, [type === 'chase' ? (r === p ? -.1 : .22) : o.x, o.y, o.z]) };
    } else A.reachBoard(r, o);
    if (r.pose.board && board) r.pose.board.trail = trail;
  }
  if (['swipe', 'clasp', 'layup'].includes(type)) {
    p.hasBall = p.catchHold = p.gather = true;
    p.passCatchT = G.time - 0.12;
    p.catchDribbled = false;
    if (p.pose.board) p.pose.board.held = true;
    if (type === 'swipe') q.action = { type: 'steal', done: true, t: 0.19 };
    else {
      p.action = type === 'layup' ? { type, t: .1, inSteps: true, ...variant } : { type: 'fake', t: 0.1 };
      delete q.pose.board;
    }
    o.state = 'held';
    o.holder = p.id;
  }
  const hands = [p, q].flatMap((r) => {
    const k = PH.dishRig(r);
    return ['L', 'R']
      .map((side) => {
        const [x, y, z] = k['hand' + side];
        return { p: r, d: Math.hypot(x - o.x, y - o.y, z - o.z), side, pose: r.pose.board };
      })
      .filter((h) => h.d <= PH.render.BALL_R);
  });
  if (type === 'swipe') {
    if (hands.some((h) => h.p === q)) {
      T.jump.consider(q, p);
      T.jump.settle(1 / 60);
    }
  } else if (type === 'chase') {
    o.passTip = true;
    q.pose.scoopHand.local = A.scoopLocal(q, [.22, o.y, o.z]);
    const k = PH.dishRig(q).handR;
    const rival = { p:q, side:'R', d:Math.hypot(k[0],k[1]-o.y,k[2]-o.z) };
    const first = hands.find(h => h.p === p);
    if (first && rival.d > PH.render.BALL_R) T.jump.chaseDrop(o, first, rival, () => A.pickup(p));
  } else if (type === 'clasp' || type === 'layup') {
    for (let i = 0; i < 16 && !T.jump.active(); i++) {
      G.time += 1 / 60;
      T.jump.settle(1 / 60);
    }
  } else T.jump.probe(type, o, hands, p);
  finish();
  const held = events.some((e) => e.type === 'held');
  assert.equal(
    held,
    events.some((e) => e.type === 'restart'),
  );
  assert.equal(!!scene, held);
  const calls = events.filter((e) => e.type === 'whistle');
  assert.equal(calls.length, Number(held));
  if (held) {
    const lines = events.filter(e => e.type === 'line');
    assert.deepEqual(lines.map(e => e.id), [a, b]);
    assert(lines[1].frame - lines[0].frame >= 46 && calls[0].frame - lines[1].frame >= 46);
    assert.equal(lines[1].clip, lines[0].clip+1);
    assert.equal(sounds.filter(s => s.frame === calls[0].frame && s.name === 'whistle').length, 1);
    assert(G.stats.every(s => !s.fga && !s.pf));
    const lock = events.find((e) => e.type === 'held');
    const setup = events.find((e) => e.type === 'setup');
    assert.deepEqual(setup.ids, lock.ids);
    assert(calls[0].frame - lock.frame >= 96 && setup.frame - calls[0].frame >= 60);
    assert(scene.zoom === 1 && Math.min(...scene.pulls) < -0.12 && Math.max(...scene.pulls) > 0.12);
    assert.equal(G.ball.state, 'held');
    const last = events.at(-1);
    assert(!last.opening && last.clock < clock);
    assert.equal(G.shotClock, G.off === 1 ? 24 : board ? 14 : last.clock);
    const loss = G.off === 1 && type !== 'board' && (!['drop','chase'].includes(type) || poke?.self || poke?.t === 5);
    assert.equal(
      G.stats.reduce((n, s) => n + s.tov, 0),
      loss ? 1 : 0,
    );
    assert.equal(
      G.stats.reduce((n, s) => n + s.stl, 0),
      loss && poke?.t === 5 ? 1 : 0,
    );
    assert(G.stats.every((s) => !s.blk && !s.reb));
  }
  if (clock < 0.32 || d > 1.2) assert(!held);
  if (!held) {
    assert(!sounds.length);
    assert(!events.some(e => e.type === 'line'));
    if (type === 'layup') assert(p.hasBall && p.action.type === 'layup');
  }
  if (variant) assert(!held, JSON.stringify(variant));
  fixed.push({ seed, keys, variant, type, a, b, d, trail, clock, poke, hands: hands.length, held, off: G.off, events });
}
for (const [a, b] of [
  [2, 5],
  [0, 5],
  [2, 3],
  [0, 3],
])
  for (const d of [0.44, 0.65, 0.82, 1.35]) {
    test('board', a, b, d, 1);
    test('board', a, b, d, 0);
    test('swipe', a, b, d, 0);
    test('swipe', a, b, d, 0, 0.16);
    test('clasp', a, b, d, 0);
    test('layup', a, b, d, 0);
    test('chase', a, b, d, 0);
    for (const t of [-10, 5]) test('drop', a, b, d, 0, 9, { by: b, from: a, t });
  }
for (const type of ['board', 'swipe', 'clasp', 'drop', 'layup', 'chase']) {
  const r = fixed.filter((e) => e.type === type);
  console.error(
    type,
    r.filter((e) => e.held).length,
    r.length,
    'escape',
    r.filter((e) => e.events.some((x) => x.type === 'escape')).length,
  );
}
for (const type of ['board', 'swipe', 'clasp', 'drop', 'layup', 'chase']) {
  const group = fixed.filter((r) => r.type === type);
  assert(group.some((r) => r.held) && group.some((r) => !r.held), type);
}
for (const age of [5, -10]) assert(fixed.some((x) => x.type === 'drop' && x.held && x.off === 1 && x.poke.t === age));
assert(fixed.some((x) => x.events.some((e) => e.type === 'escape')));
for (const v of [{released:true}, {inSteps:false}, {alley:true}, {foulContact:3},
  {shotTouches:{3:{side:'L'}}}, {blocked:true}, {shootingFoul:true}]) test('layup', 2, 3, .44, 0, 9, null, v);
// 快投后进攻方赢得篮板争球，即使停表时还超过 14 秒也要回到 14。
test('board', 2, 5, .44, 1, 17, null, null, 41418);
assert(fixed.at(-1).held && G.off === 0 && events.at(-1).clock > 14);
assert.equal(G.shotClock, 14);
// 两档各跑原来的两次争球。核对实际接稳者、换权全钟和原攻方回表。
const fastJump = game.K.bkVz0 > 5;
for (const [seed, id, clock] of [[41420,4,24],[41418,0,14]]) {
  test('board', 2, 5, .44, 1, 9, null, null, seed);
  assert(fixed.at(-1).held && T3.holder().id === id);
  assert.equal(G.off, G.players[id].tm);
  assert.equal(G.shotClock, clock);
}
{
  // 局中争球与开场一样，接稳后第一帧要么继续跟球，要么把手交给下一动作。
  const receiver = T3.holder(), grip = receiver.pose.passHands;
  assert(grip?.secured);
  step();
  assert.notEqual(receiver.pose.passHands, grip, '争球后不能保留固定手位');
}
// 相同的球位和双手接触，控球、终结与防守手位各自影响能否形成持续僵持。
for (const type of ['clasp', 'layup']) {
  for (const [off, def, outcome] of [
    ['trae', 'y1995SEA_hkempsh01', 'protect'],
    ['ginobili', 'y2022OKC_dort', 'protect'],
    ['giannis', 'holiday', 'protect'],
    ['nurkic', 'y1995SEA_hkempsh01', 'held'],
    ['nurkic', 'robwilliams', 'escape'],
  ]) {
    test(type, 0, 3, .44, 0, 9, null, null, 41412, [off, 'jgreen', 'chet', def, 'lebron', 'jjj']);
    assert.equal(events.filter(e => e.type === outcome).length, 1, [type, off, def, outcome].join(' '));
    if (outcome === 'protect') {
      const h = G.players[0];
      assert.equal(G.ball.holder, h.id);
      assert.equal(G.phase, 'live');
      assert(!events.some(e => e.type === 'contact'));
      // 同一持球段，即使先假投再上篮且防守人已过伸手冷却，也不能重复判定。
      h.action = { type:'layup', t:.1, inSteps:true };
      G.time += .8;
      for (let i = 0; i < 16; i++) {
        G.time += 1 / 60;
        T.jump.settle(1 / 60);
      }
      assert.deepEqual(events.map(e => e.type), ['protect']);
    }
  }
}
// C1 用 a4a73d3 的左翼站位和离手速度重放两条球路。只固定输入，不指定接球人。
const record = T3.onJump;
function leftWing(vx, vy, vz) {
  Object.assign(G.players[3], {x:-2.85, y:5.46502});
  Object.assign(G.players[4], {x:2.85, y:3.567518});
  Object.assign(G.ball, {vx, vy, vz});
}
// 原站位下侧翼可立即推进，防守人有回位距离。
if (fastJump) T3.onJump = (type, data) => {
  record(type, data);
  if (type === 'tap') leftWing(-4.32599512, -.05190426, .87926923);
};
const breakaway = open(['trae','ginobili','kat','y2022OKC_dort','y1995SEA_hkempsh01','chet'], 6530);
T3.onJump = record;
const receiver = T3.holder();
assert.equal(receiver.id, 3);
const startY = receiver.y;
for (let i = 0; i < 30; i++) {
  step();
  assert(!['layup','dunk'].includes(receiver.action?.type));
}
assert(receiver.y > startY && G.shotClock < 24 && G.phase === 'live');
breakaway.advance = receiver.y - startY;
// 新站位下保留自然开局，再还原 a4a73d3 C1 的同帧贴球输入，检查真实掌距和肩高破平。
const contested = ['trae','ginobili','istewart','y2022OKC_dort','y1995SEA_hkempsh01','chet'];
const natural = open(contested, 6295);
assert.equal(natural.events.find(e => e.type === 'catch').id, 4);
// 默认档原来是前拨。自然站位改成回拨被抢，用 1fadd75 受压站位和离手初速保留原接球对照。
if (!fastJump) T3.onJump = (type, data) => {
  record(type,data);
  if (type === 'tap') Object.assign(G.ball, {vx:4.40207212, vy:1.85288313, vz:1.65346932});
  if (type === 'setup') Object.assign(G.players[4], {x:-2.32, y:3.95, face:Math.atan2(.55,2.32)});
};
let sameFrame = false;
if (fastJump) T3.onJump = (type, data) => {
  record(type, data);
  const b = G.ball;
  if (type === 'tap') leftWing(-4.02887688, -.63768436, 1.33518789);
  if (type === 'touch') {
    const distances = [0,3].map(id => {
      const p = G.players[id], k = PH.dishRig(p);
      const hand = Math.min(...[k.handL,k.handR].map(([x,y,z]) => Math.hypot(x-b.x,y-b.y,z-b.z)));
      assert(hand <= PH.render.BALL_R);
      return {hand, stretch:Math.hypot(p.x-b.x, p.y-b.y, .82*p.h-b.z)};
    });
    const [a,c] = distances;
    assert(Math.abs(a.hand-c.hand) <= 1e-6 && a.stretch < c.stretch);
    sameFrame = true;
  }
};
const tie = open(contested, 6295);
T3.onJump = record;
if (fastJump) assert(sameFrame);
assert.equal(tie.events.find(e => e.type === 'catch').id, fastJump ? 0 : 1);
if (process.argv.includes('--json')) console.log(JSON.stringify({ opening, fixed, breakaway, tie }));
