// 假投抢断：假投中伸手有额外加成（连续假投再叠），掏到算抢断；电脑记你假投次数，越常假投越不跳、越伸手，读得多准看防守意识和抢断
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({ console, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {}, addEventListener() {}, navigator: { getGamepads: () => [] } });
ctx.window = ctx;
vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
for (const name of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'game', 'b5']) {
  let code = fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
  if (name === 'game') code = code.replace('_qa: {', '_qa: { updatePlayer, updateAction, aiInputCore, pumpFake, pumpRead, lnOf,');
  vm.runInContext(code, ctx, { filename: name + '.js' });
}
const gm = ctx.PH.game, { G, K } = gm, Q = gm._qa, K0 = Object.assign({}, K), dt = 1 / 60;
const verbose = process.argv.includes('-v');

function reset(seed, opt = {}) {
  Object.assign(K, K0, opt.K || {});
  gm.newGame({ mode: 'cpu', arch0: 'luka', arch1: 'joe', diff: opt.diff == null ? 1 : opt.diff });
  if (seed != null) gm.seed(seed);
  const p = G.players[0], d = G.players[1];
  Object.assign(G, { phase: 'live', off: 0, needClear: false, time: 1, shotClock: 20, cutin: null });
  for (const q of G.players) Object.assign(q, { hasBall: false, action: null, stun: 0, cd: 0, z: 0, vz: 0, vx: 0, vy: 0, noGrabT: 0 });
  Object.assign(p, { x: 0, y: 6, face: Math.PI / 2, handX: 0.33, hasBall: true, opp: d, ctrl: 'human' });
  Object.assign(d, { x: 0.25, y: 6.75, opp: p, face: -Math.PI / 2, ctrl: 'cpu' });
  p.r.badges = []; d.r.badges = [];
  Object.assign(G.ball, { state: 'held', holder: p.id, dead: false, wasShot: false, poke: null, x: p.x, y: p.y, z: 0.8, noPick: 0 });
  G.learn = {};
  return { p, d };
}

// 1) 判定：假投中伸手 = 正常抢断判定 + 假投加成（连续假投再叠），掏到记一次抢断
function stealRate(state, n = 1500, Kx = {}) {
  let ok = 0, steals = 0;
  gm.seed(100);
  for (let i = 0; i < n; i++) {
    const { p, d } = reset(null, { K: Object.assign({ stlMax: 1 }, Kx) });
    if (state.pick) d.r.badges = ['pick'];
    if (state.fake) { p.action = { type: 'fake', t: K.stlFake0 * 0.26 + 0.03, T: 0.26, jf: false }; p.fakeRun = state.run || 1; }
    const s0 = G.stats[d.id].stl;
    d.action = { type: 'steal', t: K.stlHitT, T: K.stlT };
    Q.updateAction(d, gm.t5.zeroInp(), 0);
    if (!p.hasBall || G.ball.state !== 'held' || G.ball.holder !== p.id) ok++;
    steals += G.stats[d.id].stl - s0;
  }
  return { rate: ok / n, steals };
}
const idle = stealRate({}), fake1 = stealRate({ fake: true }), fake4 = stealRate({ fake: true, run: 4 });
const fake1Old = stealRate({ fake: true }, 1500, { stlFakeB: 0, stlFakeRep: 0 });
console.log('steal rate idle', idle.rate.toFixed(3), '| fake (old rules)', fake1Old.rate.toFixed(3), '| fake', fake1.rate.toFixed(3), '| 4th straight fake', fake4.rate.toFixed(3));
assert(fake1Old.rate > idle.rate, 'fake window already exposes the ball');
assert(fake1.rate > fake1Old.rate + 0.03, 'reaching during a pump fake gets the extra bonus');
assert(fake4.rate > fake1.rate + 0.03, 'repeated pump fakes stack the bonus');
// 掏干净的当场记抢断；拍飞成地板球的抢回来才记（poke-steal.cjs 覆盖）
assert(fake1.steals > 0 && fake1.steals <= Math.round(fake1.rate * 1500), 'a slap during a pump fake is a steal in the box score');

// 2) 连续假投计数：间隔短于 stlFakeRepT 才算连续
{
  const { p } = reset(1);
  for (let i = 0; i < 3; i++) { G.time += 0.8; Q.pumpFake(p, 0.26, false); }
  assert.equal(p.fakeRun, 3, 'quick fakes chain');
  G.time += K.stlFakeRepT + 0.5; Q.pumpFake(p, 0.26, false);
  assert.equal(p.fakeRun, 1, 'a pause resets the chain');
}

// 3) 电脑读假投：随假投次数上升，看防守意识（def + dcon）和抢断，人类防守不读，久了会忘
function readAfter(n, rate = {}, opt = {}) {
  const { p, d } = reset(1, opt);
  Object.assign(d.r, rate);
  for (let i = 0; i < n; i++) { G.time += 1; Q.pumpFake(p, 0.26, false); }
  return { r: Q.pumpRead(p, d), p, d };
}
const r1 = readAfter(1).r, r3 = readAfter(3).r, r6 = readAfter(6).r;
const lowIq = readAfter(6, { def: 0.3, dcon: 0.3, stl: 0.3 }).r, hiIq = readAfter(6, { def: 0.95, dcon: 0.95, stl: 0.95 }).r;
const loStl = readAfter(4, { def: 0.7, dcon: 0.7, stl: 0.2 }).r, hiStl = readAfter(4, { def: 0.7, dcon: 0.7, stl: 0.95 }).r;
console.log('CPU read after 1/3/6 fakes', r1.toFixed(2), r3.toFixed(2), r6.toFixed(2), '| low IQ', lowIq.toFixed(2), 'high IQ', hiIq.toFixed(2), '| steal 20/95', loStl.toFixed(2), hiStl.toFixed(2));
assert.equal(r1, 0, 'one fake is not a pattern');
assert(r3 > 0 && r6 > r3, 'more fakes, stronger read');
assert(hiIq > lowIq * 1.5, 'defensive IQ and steal scale the read');
assert(hiStl > loStl, 'steal rating scales the read');
assert(r6 <= K.aiPumpMax + 1e-9, 'read is capped');
{ const { p, d } = readAfter(6); const a = Q.pumpRead(p, d); p.r.badges = ['fakes']; assert(Q.pumpRead(p, d) < a, 'fakes badge is harder to read'); }
{ const base = stealRate({ fake: true, run: 1 }, 600); const st = stealRate({ fake: true, run: 1, pick: true }, 600); assert(st.rate > base.rate, 'pick badge scales the fake bonus'); }
{ const { p, d } = readAfter(1); p.r.badges = ['fakes']; const k0 = K.bgFakesBite; K.bgFakesBite = 0; const v = Q.pumpRead(p, d); K.bgFakesBite = k0; assert(Number.isFinite(v), 'zero fakes-badge tuning keeps the read finite'); }
{ const { p, d } = readAfter(6); d.ctrl = 'human'; assert.equal(Q.pumpRead(p, d), 0, 'human defenders read for themselves'); }
{ const { p, d } = readAfter(6); const a = Q.pumpRead(p, d); G.time += K.aiLnPumpHalf; assert(Q.pumpRead(p, d) < a, 'the CPU forgets fakes over time'); }
{ const { p, d } = readAfter(6, {}, { K: { aiLnOn: 0 } }); assert.equal(Q.pumpRead(p, d), 0, 'learning switch turns the read off'); }

// 4) 实战：你在电脑防守面前一直假投，前几次它会跳，之后更多是不跳、伸手掏球
function fakeSpam(seed, opt = {}) {
  const { p, d } = reset(seed, opt);
  Object.assign(d.r, opt.r || {});
  const log = [];
  let cur = null, n = 0, frames = 0;
  const every = 0.9, total = opt.fakes || 12;
  const t0 = G.time;
  while (frames++ < 60 * (every * total + 1)) {
    const u = G.time - t0, k = Math.floor(u / every), lt = u - k * every;
    Object.assign(G, { shotClock: 20 });
    if (!p.hasBall) break;
    d.x = p.x + 0.25; d.y = p.y + 0.75; d.vx = d.vy = 0;
    gm.tick(dt, () => ({ ...gm.t5.zeroInp(), a1: k < total && lt < 0.06 }));
    const a = p.action;
    if (a && a.type === 'fake' && a !== cur) { cur = a; log.push({ i: n++, jump: false, reach: false }); }
    const e = log[log.length - 1];
    if (e && cur && p.action === cur) { if (d.z > 0.05) e.jump = true; if (d.action && d.action.type === 'steal') e.reach = true; }
  }
  return { log, stl: G.stats[d.id].stl };
}
function tally(opt) {
  const early = { n: 0, jump: 0, reach: 0 }, late = { n: 0, jump: 0, reach: 0 };
  let stl = 0;
  for (let s = 0; s < 80; s++) {
    const r = fakeSpam(300 + s, opt); stl += r.stl;
    for (const e of r.log) { const b = e.i < 2 ? early : e.i >= 6 ? late : null; if (!b) continue; b.n++; b.jump += e.jump; b.reach += e.reach; }
  }
  const pc = (b, k) => b.n ? b[k] / b.n : 0;
  return { early: { jump: pc(early, 'jump'), reach: pc(early, 'reach'), n: early.n }, late: { jump: pc(late, 'jump'), reach: pc(late, 'reach'), n: late.n }, stl };
}
const smart = { diff: 2, r: { def: 0.85, dcon: 0.85, stl: 0.85 } };
const now = tally(smart);
const off = tally({ ...smart, K: { aiPumpRead: 0 } });
const dumb = tally({ diff: 2, r: { def: 0.35, dcon: 0.35, stl: 0.35 } });
// 不跳：电脑已经决定要跳、正好到起跳时机，对面在假投；读过假投的电脑更常忍住
function jumpRate(fakes, Kx = {}) {
  let j = 0; const n = 600;
  gm.seed(9);
  for (let i = 0; i < n; i++) {
    const { p, d } = reset(null, { diff: 2, K: Object.assign({ aiLnFakeK: 0 }, Kx) });
    Object.assign(d.r, smart.r);
    for (let k = 0; k < fakes; k++) { G.time += 1; Q.pumpFake(p, 0.26, false); }
    // 从实际举球第一拍观察到反应截止，不能在收势末尾凭空加入一次起跳。
    Object.assign(d.ai, { willJump: true, jumpAt: G.time - 0.001, seenAct: null, stealCd: 9 });
    const first=Q.aiInputCore(d, dt);
    G.time+=.16;p.action.t=.16;
    if (first.a1 || Q.aiInputCore(d, dt).a1) j++;
  }
  return j / n;
}
const jFresh = jumpRate(1), jSpam = jumpRate(8), jSpamOff = jumpRate(8, { aiPumpRead: 0 });
// 刚才的封盖还在空中，又看见下一次举球。不能排第二次跳，也不能多记一次吃晃。
let grounded = 0;
for (let seed=1;seed<65;seed+=2) for (const airborne of [false,true]) {
  const { p,d }=reset(seed);
  Q.pumpFake(p,0.26,false);
  if (airborne) {
    gm._dbg.startBlock(d,gm.t5.zeroInp());
    Q.updatePlayer(d,gm.t5.zeroInp(),dt);
    assert(d.action?.type==='block' && d.z>0.05);
  }
  G.time+=0.12;
  Q.pumpFake(p,0.26,false);
  Object.assign(d.ai,{willJump:true,jumpAt:G.time-0.001,stealCd:9});
  const before=Q.lnOf(p.id).fake;
  const jump=Q.aiInputCore(d,dt).a1;
  if (!airborne) grounded+=Number(!!jump);
  else {
    assert(!jump);
    assert.equal(Q.lnOf(p.id).fake,before);
  }
}
assert(grounded>0,'相同位置已落地的防守人有机会吃第二次假投');
const f = (x) => `jump ${(x.jump * 100).toFixed(0)}% reach ${(x.reach * 100).toFixed(0)}% (n=${x.n})`;
console.log('smart CPU  fakes 1-2:', f(now.early), '| fakes 7+:', f(now.late), '| steals', now.stl);
console.log('no read    fakes 1-2:', f(off.early), '| fakes 7+:', f(off.late), '| steals', off.stl);
console.log('low-IQ CPU fakes 1-2:', f(dumb.early), '| fakes 7+:', f(dumb.late), '| steals', dumb.stl);
console.log('CPU jumps at a fake: 1st fake', (jFresh * 100).toFixed(0) + '%', '| 8th fake', (jSpam * 100).toFixed(0) + '%', '| 8th fake, read off', (jSpamOff * 100).toFixed(0) + '%');
assert(now.late.n > 50 && now.early.n > 50, 'enough fakes sampled');
assert(now.late.reach > now.early.reach + 0.1, 'the CPU reaches more once you keep faking');
assert(now.late.reach > off.late.reach + 0.08, 'reaching comes from the read');
assert(now.stl > off.stl * 2, 'fake spam gets punished by steals');
assert(now.stl > dumb.stl, 'a smart defender turns more fakes into steals');
assert(jSpam < jFresh * 0.75 && jSpam < jSpamOff * 0.75, 'reading fakes keeps the CPU down');
console.log('PASS pump-fake steals: bonus, chain, box score, CPU read scaling and stay-down/reach behaviour');
