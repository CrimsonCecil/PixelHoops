// 3V3 持球 AI：被包夹找空位队友（按传球属性分层）、正常单防不乱甩锅、底角底线被贴死能摆脱 / 出球
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(seed) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout: () => {} });
  ctx.window = ctx;
  vm.runInContext(`let seed = ${seed}; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)`, ctx);
  for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'team3']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
  }
  return ctx;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// 用户放空自己人（open 号位）来包夹持球人：dbl 返回追球输入
const dbl = (hid, side) => (P, G, A) => {
  const h = P[hid], me = P.find((p) => p.ctrl !== 'cpu');
  const dx = h.x + side[0] - me.x, dy = h.y + side[1] - me.y, l = Math.hypot(dx, dy);
  const o = A.zeroInp();
  if (l > 0.15) { o.mx = dx / Math.max(l, 0.5); o.my = dy / Math.max(l, 0.5); }
  return o;
};
const SCN = {
  // 用户（slot 5）放空左底角队友（4.5 米）贴身包夹左弧顶持球人
  doubleN: { slots: ['jerome', 'cmartin', 'brazile', 'fox', 'lendeborg', 'rodman'], human: 5, h: 0, dur: 3, open: 2,
    pos: [[-4.5, 6.5], [5.5, 7.0], [-6.9, 12.0], [-4.1, 7.3], [3.2, 8.5], [-5.6, 9.6]],
    humanInput: dbl(0, [-0.45, 0.75]) },
  // 正常单防、无协防：右弧顶队友只有 2.6 米松散防守，不该触发甩锅式传球
  soft: { slots: ['jerome', 'cmartin', 'brazile', 'fox', 'lendeborg', 'rodman'], human: 2, h: 0, dur: 3,
    pos: [[-4.5, 6.5], [5.5, 7.0], [-6.9, 12.0], [-4.1, 7.25], [3.2, 8.5], [-6.2, 11.6]] },
  // 16:03 录像 26.3 秒：杰罗姆被福克斯钉死在底线篮筐线以下（已强行走突破）
  pinS: { slots: ['jerome', 'cmartin', 'brazile', 'fox', 'lendeborg', 'rodman'], human: 2, h: 0, dur: 4, statue: [3], drive: 1,
    pos: [[-5.45, 12.9], [6.9, 11.9], [-1.5, 3.5], [-4.65, 12.9], [5.9, 11.0], [-1.4, 4.7]] },
  // 16:03 录像 25.3 秒：左底角接球，福克斯在篮筐线上 0.85 米贴着（已强行走突破）
  cornerS: { slots: ['jerome', 'cmartin', 'brazile', 'fox', 'lendeborg', 'rodman'], human: 2, h: 0, dur: 4, statue: [3], drive: 1,
    pos: [[-6.9, 11.9], [6.9, 11.9], [-1.5, 3.5], [-6.05, 11.95], [5.9, 11.0], [-1.4, 4.7]] },
};
function run(seed, scn, lvl) {
  const S = SCN[scn];
  const ctx = load(seed), PH = ctx.PH, GM = PH.game, G = GM.G, T3 = PH.T3, A = GM.t5;
  GM.seed(seed);
  T3.start({ slots: S.slots.map((arch, i) => ({ arch, role: i === S.human ? 'human' : 'cpu' })), target: 21, clock: 24, replay: false, local: S.human });
  for (let i = 0; i < 200 && G.phase === 'check'; i++) T3.tick(1 / 60, {});
  const P = G.players;
  S.pos.forEach((xy, i) => Object.assign(P[i], { x: xy[0], y: xy[1], vx: 0, vy: 0, z: 0, action: null, stun: 0, hasBall: false, stance: false }));
  const h = P[S.h];
  for (const p of P) Object.assign(p.ai, { t: 0, su: null, plan: null, iso: null, om: null, dm: null, cb: null, stuck: 0, resetT: 0, comboAt: -1 });
  Object.assign(G.ball, { state: 'loose', x: h.x, y: h.y, z: 1, vx: 0, vy: 0, vz: 0, holder: -1, dead: false, wasShot: false });
  A.pickup(h);
  if (S.statue) for (const i of S.statue) P[i].ctrl = 'p1';
  if (S.drive) { h.ai.su = { t0: G.time, end: 0, st: 'simple', nm: 9, mx: 1 }; h.ai.plan = 'drive'; h.ai.t = 1.2; h.ai.om = { agg: 1, sh: 1, iso: 1 }; }
  if (lvl != null) Object.assign(h.tendency, { pass: lvl, passIQ: lvl, vision: lvl });
  G.shotClock = 24; T3.T.nextPass = G.time; T3.T.acquired = G.time; T3.T.nextPick = G.time + 99;
  const log = { pass: null, passOpen: false, shot: false, lost: false, moves: 0, stuckT: 0, baseT: 0 };
  let lastAct = null;
  const N = Math.round(S.dur * 60);
  for (let i = 0; i < N; i++) {
    const inputs = {};
    if (S.humanInput) inputs[S.human] = S.humanInput(P, G, A);
    T3.tick(1 / 60, inputs);
    if (G.ball.state === 'pass') {
      const tp = T3.T.pass; let to = tp && tp.to ? tp.to.id : null;
      if (to == null) { const bx = G.ball.x + G.ball.vx * 0.5, by = G.ball.y + G.ball.vy * 0.5; to = P.filter((p) => p !== h && p.tm === h.tm).sort((a, b) => Math.hypot(a.x - bx, a.y - by) - Math.hypot(b.x - bx, b.y - by))[0].id; }
      log.pass = true; log.passOpen = to === S.open; log.feed = !!(tp && tp.to && tp.to.cutUntil > G.time); break;
    }
    if (G.ball.state === 'shot' || (h.action && /shot|layup|dunk/.test(h.action.type))) { log.shot = true; break; }
    if (!h.hasBall) { log.lost = true; break; }
    if (h.action && h.action !== lastAct && h.action.type === 'move') log.moves++;
    lastAct = h.action;
    const dd = P.filter((p) => p.tm !== h.tm).reduce((m, q) => Math.min(m, dist(q, h)), 9);
    const sp = Math.hypot(h.vx, h.vy);
    if (sp < 0.5 && dd < 0.95) log.stuckT += 1 / 60;
    if (h.y > 12.8 && dd < 1.0) log.baseT += 1 / 60;
  }
  return log;
}
function agg(scn, lvl, seeds) {
  const t = { n: 0, pass: 0, passOpen: 0, feed: 0, shot: 0, lost: 0, moves: 0, stuckT: 0, baseT: 0 };
  for (let s = 1; s <= seeds; s++) {
    const L = run(s * 7919 + 13, scn, lvl);
    t.n++; t.moves += L.moves; t.stuckT += L.stuckT; t.baseT += L.baseT;
    if (L.pass) { t.pass++; if (L.passOpen) t.passOpen++; if (L.feed) t.feed++; } else if (L.shot) t.shot++; else if (L.lost) t.lost++;
  }
  return { feedPct: (100 * t.feed) / t.n, passPct: (100 * t.pass) / t.n, openPct: (100 * t.passOpen) / t.n, stuckSec: t.stuckT / t.n, baseSec: t.baseT / t.n, movesPer: t.moves / t.n };
}
const SEEDS = 100;
{
  const low = agg('doubleN', 0.51, SEEDS), mid = agg('doubleN', 0.625, SEEDS), high = agg('doubleN', 0.805, SEEDS);
  assert(low.passPct >= 60, '低传球被包夹分球率至少 60%：' + low.passPct.toFixed(1));
  assert(mid.passPct >= 75, '中传球被包夹分球率至少 75%：' + mid.passPct.toFixed(1));
  assert(high.passPct >= 78, '高传球被包夹分球率至少 78%：' + high.passPct.toFixed(1));
  assert(high.passPct >= low.passPct, '传球属性越高被包夹越爱分球');
  assert(high.openPct >= 55, '高传球大多传给被放空的队友：' + high.openPct.toFixed(1));
  console.log(`PASS: 被包夹分球率 低/中/高传球 = ${low.passPct.toFixed(0)}%/${mid.passPct.toFixed(0)}%/${high.passPct.toFixed(0)}%，传给空位比例 ${low.openPct.toFixed(0)}%/${mid.openPct.toFixed(0)}%/${high.openPct.toFixed(0)}%。`);
}
{
  const s = agg('soft', 0.805, SEEDS);
  // 喂给已经甩开防守人的空切队友是读到了机会，不算甩锅
  assert(s.passPct - s.feedPct <= 5, '正常单防不乱甩锅（<=5%）：' + (s.passPct - s.feedPct).toFixed(1));
  console.log(`PASS: 正常单防出球率 ${(s.passPct - s.feedPct).toFixed(1)}%（<=5%，另有喂空切 ${s.feedPct.toFixed(1)}%），不会一靠近就甩锅。`);
}
{
  const p = agg('pinS', null, SEEDS), c = agg('cornerS', null, SEEDS);
  assert(p.stuckSec < 1.0, '底线被贴死不再死站（stuck<1.0s，旧版 1.56s）：' + p.stuckSec.toFixed(2));
  assert(p.baseSec < 1.0, '不再被钉在篮筐线以下（baseline<1.0s，旧版 1.60s）：' + p.baseSec.toFixed(2));
  assert(c.movesPer > 0.3 || c.stuckSec < 0.3, '底角被贴能出摆脱动作或快速处理');
  console.log(`PASS: 底线被贴死 stuck ${p.stuckSec.toFixed(2)}s / 篮筐线下 ${p.baseSec.toFixed(2)}s（旧版 1.56s / 1.60s），底角场均摆脱动作 ${c.movesPer.toFixed(2)} 次。`);
}
