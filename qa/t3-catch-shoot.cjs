// 3V3 无球进攻第 2 期：空位接球就投、喂空切；相关调参设 0 回到旧行为
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function stage(seed, set, human) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext(`let seed = ${seed}; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)`, ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'b5', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  const PH = ctx.PH, GM = PH.game, G = GM.G, T3 = PH.T3, A = GM.t5;
  const over = {}; for (const k in set || {}) over['l1_' + k] = set[k];
  PH.TUNE.load(over);
  GM.seed(seed);
  T3.start({ slots: ['jerome', 'cmartin', 'brazile', 'fox', 'lendeborg', 'rodman'].map((arch, i) => ({ arch, role: i === human ? 'human' : 'cpu' })), target: 21, clock: 24, replay: false, local: human == null ? -1 : human });
  for (let i = 0; i < 200 && G.phase === 'check'; i++) T3.tick(1 / 60, {});
  const P = G.players;
  const put = (i, x, y) => Object.assign(P[i], { x, y, vx: 0, vy: 0, z: 0, action: null, stun: 0 });
  const marker = (o) => [...T3.T.marks].find(([, m]) => m === o)[0];
  T3.T.nextPick = G.time + 99;
  return { G, GM, T3, A, P, put, marker, run: (sec, inputs) => { for (let i = 0; i < Math.round(sec * 60); i++) T3.tick(1 / 60, inputs || {}); } };
}
const OFF = { t3oCS: 0, t3oCutV: 0 };

{
  // 同一记传向底角的球：有一步半距离的正面防守不算空位，真正漏掉射手时仍要果断出手。
  const shoot = (set, tight) => {
    const { G, T3, A, P, put, marker, run } = stage(5, set, 0);
    const h = P[0], sh = P[1], other = P[2];
    sh.r.three = 0.9; sh.tendency.shot = 0.6;
    put(0, 0, 5.2); put(1, 6.9, 12); put(2, -5.9, 7.2);
    put(marker(h).id, 0, 7); put(marker(other).id, -5.2, 8.2);
    const d = marker(sh); d.ctrl = 'p1'; put(d.id, tight ? 5.5 : 3.5, 11.4);
    G.ball.x = h.x; G.ball.y = h.y;
    let pass = null;
    for (let i = 0; i < 40 && !pass; i++) { run(1 / 60, { 0: { ...A.zeroInp(), mx: i > 2 ? 0.71 : 0, my: i > 2 ? 0.7 : 0, pass: i > 2 && i < 6 } }); pass = T3.T.pass; }
    assert(pass && pass.to === sh, '球传向底角的射手');
    let caught = null, shotAt = null, attempt, started;
    for (let i = 0; i < 150 && shotAt == null; i++) {
      run(1 / 60);
      if (caught == null && sh.hasBall) caught = G.time;
      // 假投也会先出现 shot。用离地或离手确认真投，保留从接球到起手的原计时。
      if (caught != null && sh.action?.type === 'shot') {
        if (sh.action !== attempt) { attempt = sh.action; started = G.time; }
        if (sh.z > .01 || sh.action.released) shotAt = started - caught;
      }
      if (caught != null && G.time - caught > 0.6) break;
    }
    assert(caught != null, '射手接到球');
    return shotAt;
  };
  const on = shoot(), off = shoot(OFF);
  assert(on != null && on <= 0.5, '射手接球半秒内出手：' + on);
  assert.equal(shoot({}, true), null, '原来会抢投的正面防守下不再起手');
  assert(off == null || off - on > 0.25, '关闭快投后回到常规持球节奏：' + off);
  assert.equal(shoot(OFF, true), null, '原版开关关闭时同样不抢投半空位');
  console.log(`PASS: 空位射手接球 ${on.toFixed(2)} 秒就出手；t3oCS = 0 回到先拿稳再决定。`);
}
{
  // 队友空切已经甩开防守人、篮下没人：持球人马上把球喂给他；设 0 后这四分之一秒里不传
  const feed = (set) => {
    const { G, T3, P, put, marker, run } = stage(7, set);
    const h = T3.holder(), mates = P.filter((p) => p.tm === h.tm && p !== h), c = mates[0], other = mates[1];
    h.tendency.pass = 0.6; h.tendency.vision = 0.95;   // 传球意识一般：旧逻辑下不会主动找空切的人
    put(h.id, 0, 5.2); put(c.id, 3.4, 8.6); put(other.id, -6.9, 12);
    put(marker(h).id, 0, 6.6); put(marker(other).id, -6.2, 11.6);
    const d = marker(c); d.ctrl = 'p1'; put(d.id, 4.6, 7.4);   // 盯空切人的人被甩在身后
    G.ball.x = h.x; G.ball.y = h.y;
    c.m3 = { m: 'cut', on: false, P: {}, at: G.time }; c.nextCut = G.time + 99; c.cutUntil = G.time + 1.5;
    T3.T.nextPass = G.time; T3.T.acquired = G.time - 1;
    let to = null;
    for (let i = 0; i < 15 && !to && T3.holder() === h; i++) { run(1 / 60); if (T3.T.pass) to = T3.T.pass.to; }
    return to === c;
  };
  assert(feed({ t3oPassEV: 0 }), '持球人把球喂给甩开防守人的空切队友');
  assert(!feed({ ...OFF, t3oPassEV: 0 }), 't3oCutV = 0 时不专门喂空切');
  console.log('PASS: 空切队友甩开防守人会拿到球；t3oCutV = 0 时不喂。');
}
