// 5V5 本地队友通讯：由真实比赛 tick 产生消息，不能改变同种子同输入的比赛。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
function match(human = 0, quiet = false) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {}, addEventListener() {}, navigator: { getGamepads: () => [] } });
  ctx.window = ctx;
  vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);', ctx);
  for (const name of ['tune', 'ptype', 'render', 'input', 'roster', 'measurements', 'r5', 'game', 'b5', 'team5']) {
    let src = fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
    if (quiet && name === 'team5') src = src.replace('function courtCallTick() {', 'function courtCallTick() { return;');
    vm.runInContext(src, ctx, { filename: name + '.js' });
  }
  const { T5, game } = ctx.PH, G = game.G, T = T5.T;
  game.seed(7); T5.start({ home: 'LAL', away: 'BOS', human });
  const home = T.tm[0].on, away = T.tm[1].on, h = home[0];
  Object.assign(T, { phase: 'live', time: 4, phaseT: 3, holdT: 2, off: 0, trans: false });
  Object.assign(G, { phase: 'live', time: 4, off: 0, shotClock: 22 });
  const put = (p, x, y) => Object.assign(p, { x, y, vx: 0, vy: 0, speed: 0, stun: 0, action: null });
  const spots = [[0, 5], [6.9, 12], [-4, 8], [2, 11], [-3, 10]];
  home.forEach((p, i) => { put(p, ...spots[i]); p.hasBall = p === h; p.f5.cutNext = 100; });
  away.forEach((p, i) => put(p, i === 1 ? -6 : spots[i][0], i === 1 ? 2 : spots[i][1] + 1.2));
  Object.assign(G.ball, { state: 'held', holder: h.id, x: h.x, y: h.y, z: 1.2, dead: false, wasShot: false });
  T5.setCtl(h); const run = (n = 1) => { for (let i = 0; i < n; i++) T5.tick(1 / 60); };
  return { T5, G, T, h, home, away, put, run };
}
{
  const f = match(), m = f.home[1], no = match(0, true); let first = null;
  for (let i = 0; i < 180; i++) { f.run(); no.run(); if (!first && f.T.courtCall) first = { ...f.T.courtCall }; }
  assert(first && first.kind === 'corner', 'the unguarded corner shooter calls for the pass');
  assert.equal(first.from, m.id); assert.equal(first.to, f.h.id); assert.equal(first.holder, f.h.id);
  assert(first.x > 10 && first.y < -5.5, 'target is on the correct side in broadcast world coordinates');
  assert.equal(f.T.courtSeq, 1, 'four teammates share one speaking channel');
  assert.deepEqual(JSON.parse(JSON.stringify(f.T5.state())), JSON.parse(JSON.stringify(no.T5.state())), 'decisions, positions, ball and stats are identical with the observer off');
}
{
  const f = match(), s = f.home[3];
  f.put(s, 0.8, 6); f.put(f.away[0], 0, 6.4);
  f.T5.callPick(f.h, true); assert.equal(f.T.pick.s, s);
  let msg;
  for (let i = 0; i < 140 && !msg; i++) { f.run(); if (f.T.courtCall) msg = f.T.courtCall; }
  assert.equal(msg?.kind, 'screen', 'a screen is announced when set, not while approaching');
  assert.equal(msg?.from, s.id); assert.equal(f.T.pick.ph, 'set');
  assert(f.T5.doPass(f.h, f.home[1], 'chest'));
  assert(!f.T.courtCall, 'pass/switch immediately ends this request');
  f.T5.stop(); assert(!f.T.courtCall);
}
{
  const f = match(), m = f.home[2];
  m.f5.cut = { tx: -0.9, ty: 11.4, until: f.T.time + 1.25 };
  f.run();
  assert.equal(f.T.courtCall?.kind, 'cut', 'the runner announces an active cut before arriving');
  assert.equal(f.T.courtCall.from, m.id);
  assert.equal(f.T.courtCall.x, 11.4); assert.equal(f.T.courtCall.y, 0.9);
  m.f5.cut = null; f.run(9); assert(!f.T.courtCall, 'abandoned cut is cleared instead of waiting out the bubble');
}
{
  const f = match();
  assert(f.T5.plStart('horns', f.h.tm, false));
  const m = f.T.play.R.s1;
  f.T5.setCtl(m); f.put(m, 1, 7); f.h.f5.dec = f.T.time + 2;
  f.run();
  assert.equal(f.T.courtCall?.kind, 'goCorner', 'CPU handler calls only the corner assigned to this off-ball human');
  assert.equal(f.T.courtCall.from, f.h.id); assert.equal(f.T.courtCall.to, m.id);
  f.put(m, f.T.play.sd * 6.8, 12.4); f.run(9);
  assert(!f.T.courtCall, 'voice message clears when the requested spot is reached');
}
for (const pop of [false, true]) {
  const f = match();
  f.put(f.home[3], 1.8, 7); f.put(f.away[0], 0, 6.4);
  f.T5.callPick(f.h, false); const pk = f.T.pick; pk.pop = pop;
  f.T.courtNext = f.T.time + 5;   // 普通报点冷却尚未结束
  f.run(); const coming = f.T.courtCall;
  assert(coming?.kind === 'pickComing' && pk.ph === 'go' && !pk.hum);
  for (let i = 0; pk.ph === 'go' && i < 100; i++) f.run();
  assert.equal(f.T.courtCall?.kind, 'screen'); assert.equal(f.T.courtCall.id, coming.id);
  for (let i = 0; pk.ph === 'set' && i < 100; i++) f.run();
  const next = f.T.courtCall;
  assert.equal(next?.kind, pop ? 'pop' : 'roll'); assert.notEqual(next.id, coming.id);
  assert.equal(next.at, pk.t0); assert.equal(next.x, pop ? 7.6 : 11.2);
  assert.equal(next.y, pk.side * (pop ? 5.4 : 0.9));
}
for (const human of [-1, 1]) {
  const f = match(human); f.run(45);
  assert(!f.T.courtSeq, 'no opposition or spectator chatter');
}
console.log('PASS 5V5: live open-corner, screen, cut and off-ball play calls; world coordinates, correct speaker and recipient, stale requests cleared, neutral simulation.');
