const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ console, performance: { now: () => 0 }, setTimeout() {} });
ctx.window = ctx;
for (const name of ['tune', 'ptype', 'render', 'roster', 'r5', 'r2k', 'game']) {
  let code = fs.readFileSync(path.join(__dirname, '..', 'js', name + '.js'), 'utf8');
  if (name === 'game') code = code
    .replace('PH.game = {', 'PH.ftQA = { finContact, shootingFoul, beginFreeThrow, freeThrowInput, tkStart }; PH.game = {')
    .replace('if (rnd() < p) { a.foulDef = fouler.id;', 'PH.auditRisk?.(p,a,fouler.id); if (rnd() < p) { a.foulDef = fouler.id;')
    .replace('function awardFreeThrows(id, pts, made, attempt) {', '$& PH.auditTrip?.(attempt);');
  vm.runInContext(code, ctx, { filename: name + '.js' });
}
const { game: gm, ftQA: qa, TUNE: tune, R2K } = ctx.PH;
const { ARCH, G, K } = gm;
const dt = 1 / 60;
const seed = (i) => gm.seed(Math.imul(i + 1, 100003));
const zero = gm.t5.zeroInp();
const set = (key, value) => tune.set('l1_' + key, value);

for (const a of Object.values(ARCH)) {
  for (const k of ['ft', 'drawFoul']) assert(a[k] >= 0 && a[k] <= 1, a.key + ' ' + k);
}
for (const [key, [ft, draw]] of Object.entries(R2K.FT)) {
  assert.equal(Math.round(99 * ARCH[key].ft), ft);
  assert.equal(Math.round(99 * ARCH[key].drawFoul), draw);
}
for (const key of ['sga', 'embiid', 'harden']) {
  assert(ARCH[key].drawFoul >= 0.94, 'elite foul drawer: ' + key);
}

function startFT(rating, cpu, i = 0, key = 'curry') {
  gm.newGame({ mode: '2p', arch0: key, arch1: 'curry' });
  const [p] = G.players;
  p.r.ft = rating;
  if (cpu) p.ctrl = 'cpu';
  seed(i);
  G.ft = { id: 0, index: 1, total: 1 };
  qa.beginFreeThrow('防守犯规');
  for (let j = 0; !p.action && j < 180; j++) qa.freeThrowInput(dt, { ...zero, a1: !cpu && j >= 60 });
  assert(p.action?.ft);
  return p.action;
}
function release(a, offset) {
  a.ftCatch.done = true;
  if (offset != null) a.t = a.ideal + offset - dt;
  for (let j = 0; !a.released && j < 180; j++) qa.freeThrowInput(dt, zero);
  assert.equal(G.ball.shot.kind, 'ft');
  return { made: G.ball.shot.made, green: a.meter.color === '#7dff8a' };
}
const hi = ARCH.curry.ft, lo = ARCH.shaq.ft;
const halfWidth = (a) => a.meter.gw * a.meter.span;
const hw = halfWidth(startFT(hi, false)), lw = halfWidth(startFT(lo, false));
assert(hw >= lw * 1.4);
const sameRelease = (hw + lw) / 2;
assert(release(startFT(hi, false), sameRelease).green);
assert(!release(startFT(lo, false), sameRelease).green);
const baseWindow = K.ftGreenBase, ratingWindow = K.ftGreenRating;
set('ftGreenBase', 0.08); set('ftGreenRating', 0.1);
assert(release(startFT(1, false), 0.15).green, 'large tuned windows include offsets beyond 120 ms');
set('ftGreenBase', baseWindow); set('ftGreenRating', ratingWindow);
const cpuError = K.ftCpuError;
const traeSample = () => Array.from({ length: 120 }, (_, i) => release(startFT(ARCH.trae.ft, true, i, 'trae')));
const normalJitter = traeSample();
set('ftCpuError', 0);
assert.deepEqual(traeSample(), normalJitter, 'timing spread must not change the make or green rate');
set('ftCpuError', cpuError);
function checkAutoRates(config) {
  const n = 600;
  const rates = ['curry', 'trae', 'shaq'].map(key => {
    const rating = ARCH[key].ft;
    let makes = 0, greens = 0, early = 0, late = 0;
    for (let i = 0; i < n; i++) {
      const a = startFT(rating, true, i, key), { made, green } = release(a);
      const m = a.meter, d = m.v - m.ideal;
      assert.equal(green, Math.abs(d) <= m.gw, 'meter position and release color agree');
      assert(!green || made, 'a green free throw must go in');
      makes += Number(made);
      greens += Number(green);
      early += Number(d < -m.gw);
      late += Number(d > m.gw);
    }
    const rate = makes / n;
    assert(Math.abs(rate - rating) < 0.025, config + ' CPU FT should match the player rating: ' + rate + ' / ' + rating);
    assert(makes > greens && early > 0 && late > 0, key + ' also makes from outside green and can release early or late');
    return { rate, green: greens / n };
  });
  const [curry, trae, shaq] = rates.map(r => r.green);
  assert(curry > 0.8 && trae > 0.55 && shaq < 0.25 && curry > trae && trae > shaq, 'the meter conveys each shooter\'s consistency');
  console.log('PASS ' + config + ' CPU FT make / green (Curry / Trae / Shaq): ' +
    rates.map(r => r.rate.toFixed(3) + '/' + r.green.toFixed(3)).join(', '));
}
checkAutoRates('default');
gm.newGame({ mode: '2p', arch0: 'shaq', arch1: 'curry' });
const [shaq, curry] = G.players;
qa.tkStart(shaq);
qa.tkStart(curry);
assert.equal(shaq.r.drawFoul, 1, 'Takeover never lowers a 99-rated foul drawer');
assert(curry.r.ft > hi && curry.r.ft <= 1, 'Takeover raises FT rating within the correct scale');
console.log('PASS manual green window and CPU timing spread.');

function whistleRate(draw, discipline, { contest = 0.65, contact = false, drought = 0, trips = 0, fouls = true } = {}) {
  gm.newGame({ mode: '2p', fouls, arch0: 'harden', arch1: 'bridges' });
  gm.t5.checkStep(9);
  G.phase = 'live';
  const [p, d] = G.players;
  p.r.drawFoul = draw; d.r.dcon = discipline;
  Object.assign(p, { x: 0, y: contact ? 10 : 7, face: Math.PI / 2, vx: 0, vy: contact ? 5 : 0 });
  if (contact) {
    Object.assign(p, { z: .3 });
    Object.assign(d, { x: 0, y: 10.35, face: -Math.PI / 2, stance: true });
    assert(gm._dbg.startFinish(p, zero, 'lay'));
    p.action.inSteps = false;
    gm.seed(1);
    qa.finContact(p, d);
    assert(p.action.cAir && p.action.foulContact === d.id, '实际冲筐碰撞');
  } else {
    // 哈登左手投篮。旧站位横偏 -.35 米先碰球，布里奇斯向内挪 10 厘米才碰到投篮臂。
    const a = require('./t3-free-throws.cjs').contestedJump(ctx.PH, p, d,
      { side: contest ? -.25 : -.35, gap: contest ? .8 : 4, before: 5 });
    if (fouls) assert.equal(a.shotTouches?.[d.id]?.side, contest ? 'L' : undefined, '左臂打手与远扑无接触');
  }
  const ci = gm.contestInfo(p, d, contact ? 'in' : 'shot');
  let whistles = 0;
  for (let i = 0; i < 1500; i++) {
    seed(i);
    G.foulDrought = drought; G.ftTrips = trips;
    if (qa.shootingFoul(p, d, { ...p.action }, ci, contact ? 'lay' : 'shot')) whistles++;
  }
  return whistles / 1500;
}
const specialist = ARCH.harden.drawFoul, ordinary = ARCH.bridges.drawFoul;
const strong = whistleRate(specialist, 0.65), regular = whistleRate(ordinary, 0.65);
assert(strong > 2 * regular && regular > 0, 'same contested jump shot: ' + strong + ' / ' + regular);
assert(whistleRate(specialist, 0.65, { contact: true }) > 2 * whistleRate(ordinary, 0.65, { contact: true }), 'contact finish');
assert(whistleRate(specialist, 0.9) < strong, 'disciplined defenders foul less');
assert(whistleRate(ordinary, 0.65, { drought: 10 }) > regular, 'legit contact during a whistle drought is more likely to be called');
assert.equal(whistleRate(ordinary, 0.65, { drought: 10, trips: 2 }), regular);
assert(whistleRate(specialist, 0.65, { trips: 6 }) < strong, 'after many trips the odds taper without removing the rating effect');
assert.equal(whistleRate(specialist, 0.65, { contest: 0, drought: 10 }), 0, 'no phantom foul even after a drought');
assert.equal(whistleRate(specialist, 0.65, { contact: true, fouls: false }), 0);
const weight = K.foulRating;
set('foulRating', 0);
assert.equal(whistleRate(specialist, 0.65), whistleRate(ordinary, 0.65));
set('foulRating', weight);
console.log('PASS draw foul: ' + strong.toFixed(3) + ' vs ' + regular.toFixed(3) + ' on matched contests, with discipline and no-contact guards');

if (process.env.FT_PROFILE) {
  const data = JSON.parse(fs.readFileSync(process.env.FT_PROFILE, 'utf8'));
  for (const [k, v] of Object.entries(data)) if (tune.meta(k)) tune.set(k, v);
  checkAutoRates('loaded profile');
}
const pairs = [['bridges', 'white'], ['luka', 'lebron'], ['kyrie', 'curry'], ['sga', 'embiid'], ['harden', 'gobert'], ['lebron', 'giannis'], ['tatum', 'booker'], ['gobert', 'shaq'], ['maxey', 'kyrie'], ['embiid', 'wemby'], ['harden', 'bridges'], ['reaves', 'butler']];
// 21 分对局没有保底哨。每一趟罚球都要回到真实接触，样本总量与合格动作的概率核对。
let expected = 0, variance = 0, confirmed = 0;
const coverage = new Set(), sources = new Set();
let matchup;
ctx.PH.auditRisk = (p, a, id) => {
  assert(p > 0 && p <= 1);
  if (a.foulContact === id) sources.add('body');
  if (a.shotTouches?.[id]?.side) sources.add('arm');
  assert(a.foulContact === id || a.shotTouches?.[id]?.side, '无真实接触不能参与投篮犯规抽签');
  coverage.add(matchup);
  expected += p; variance += p * (1 - p);
};
ctx.PH.auditTrip = a => {
  const id = a.foulDef;
  assert(Number.isInteger(id) && (a.foulContact === id || a.shotTouches?.[id]?.side), '每趟罚球都要有对应防守人的接触');
  if (a.airBody?.blocking) expected++;
  confirmed++;
};
const games = pairs.map(([arch0, arch1], i) => {
  matchup = i;
  gm.seed(i + 1);
  gm.newGame({ mode: 'cpu', arch0, arch1, target: 21, diff: 1 });
  G.players[0].ctrl = 'cpu';
  G.vopt.replay = false;
  let trips = 0;
  // 长时间的拉锯也要打到目标分；此上限仅用于防止测试挂住。
  for (let f = 0; f < 108000 && G.phase !== 'over'; f++) {
    const phase = G.phase;
    gm.tick(dt);
    if (phase !== 'ft' && G.phase === 'ft') trips++;
  }
  assert.equal(G.phase, 'over');
  assert.equal(trips, G.ftTrips);
  return trips;
});
const mean = games.reduce((sum, trips) => sum + trips, 0) / games.length;
assert.equal(confirmed, games.reduce((a, b) => a + b, 0));
assert(coverage.size >= 8 && sources.has('body') && sources.has('arm'), '合格机会覆盖 ' + coverage.size + ' 组对位，含 ' + [...sources]);
assert(expected > 0 && confirmed > 0 && mean <= 5, 'ordinary 21-point games: ' + games);
assert(Math.abs(confirmed - expected) <= 3 * Math.sqrt(variance), '实际与接触后期望罚球趟数 ' + confirmed + ' / ' + expected);
console.log('PASS 21-point pacing: ' + mean.toFixed(2) + ' FT trips per game (' + games.join(', ') + ')');
