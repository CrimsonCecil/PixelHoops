// 名单与属性复核：游戏实际加载的球员、球队，以及录像里的大空位接投。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {}, addEventListener() {} });
ctx.window = ctx;
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'b5', 'team5', 'team3', 'career-data']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8'), ctx, { filename: name + '.js' });
}
const { game: gm, T3, T5, R5, R2K, measurements, PT } = ctx.PH, { G, ARCH } = gm;
const all = Array.from(gm.ROSTER), legends = all.filter(k => ARCH[k].team === 'LEG');
assert(all.length >= 364 && legends.length >= 28);
assert.equal(new Set(all).size, all.length);
assert.equal(new Set(all.map(k => ARCH[k].full)).size, all.length);
for (const k of all) {
  const a = ARCH[k];
  assert(a.team === 'FA' ? !T5.teamList().includes(a.team) && a.num == null : ctx.PH.RX.teams[a.team], k + ' team');
  assert(measurements[k] && measurements[k][0] > 65 && measurements[k][1] >= 145, k + ' NBA measurements');
  assert(PT.of(a).id);
  assert.equal(R5.P[k].length, 8, k + ' has no pass/shot IQ fallback');
  assert.equal(Math.round(a.ft * 99), R2K.FT[k][0], k + ' free throw uses the published in-game rating');
  for (const [f] of gm.ATTRS) if (a[f] != null && f !== 'ovr') assert(Number.isFinite(a[f]) && a[f] >= 0 && a[f] <= 1, k + ' ' + f);
}
for (const ab of T5.teamList()) {
  const l = T5.lineup(ab), keys = [...l.start, ...l.bench];
  assert.equal(l.start.length, 5);
  assert.equal(new Set(keys).size, keys.length);
  assert(keys.length >= 9 && keys.every(k => ARCH[k].team === ab));
}
for (const [k, ab] of [['ingram', 'LAC'], ['yang', 'POR'], ['jgreen', 'NOP'], ['djmurray', 'PHX']]) {
  const l = T5.lineup(ab);
  assert([...l.start, ...l.bench].includes(k), k + ' in correct 5V5 roster');
}
const versions = all.filter(k => ARCH[k].peakSeason);
assert(versions.length >= 14 && versions.every(k => legends.includes(k)));
assert.equal(new Set(versions.map(k => ARCH[k].pos)).size, 5);
for (const k of versions) {
  const a = ARCH[k], career = ctx.PH.careerData.players[k];
  assert(career.regular.seasons.some(row => row.season === a.peakSeason && row.gp > 0), k + ' chosen season is listed');
  assert(career.postseason.seasons.length > 0 && /^https:\/\/www\.nba\.com\//.test(career.nba), k + ' has verified playoffs and honors');
}
assert.equal(ARCH.dwade.team === 'LEG', false, 'Dwyane Wade is separate from Dean Wade');
assert.equal(ARCH.pippen.team === 'LEG', false, 'Scottie Pippen is separate from Scotty Pippen Jr.');
assert(ARCH.dosunmu.three >= .84 && ARCH.curry.three > ARCH.dosunmu.three && ARCH.gobert.three < .30);
assert(ARCH.reggiemiller.three > ARCH.kareem.three && ARCH.kareem.hook > ARCH.reggiemiller.hook);
assert(ARCH.payton.def > ARCH.reggiemiller.def && R5.P.magicjohnson[2] > R5.P.kareem[2]);
console.log('PASS: %d ratings in range; %d legends; all 30 team lineups, provenance-sensitive role and attribute checks.', all.length, legends.length);

const spot = [
  [.402, 9.911, .8, -.917, 4.671], [3.958, 10.709, -5.804, 2.165, -9.749], [2.536, 10.883, 4.195, -4.184, -19.832],
  [-.106, 5.391, -.289, .543, -.158], [.631, 11.472, -1.24, 1.304, 3.031], [5.96, 7.469, -.456, -2.05, -1.79],
];
function actualCatch({ old = false, tight = false, key = 'dosunmu' } = {}) {
  gm.seed(7);
  const keys = ['wagler', 'julianc', 'queta', key, 'lebron', 'kat'];
  T3.start({ slots: keys.map((arch, i) => ({ arch, role: i === 3 ? 'cpu' : 'human' })), local: 0, replay: false, clock: 24 });
  Object.assign(G, { intro: null, phase: 'live', off: 1, needClear: false, time: 20, shotClock: 15, score: [9, 20] });
  for (const q of G.players) {
    const [x, y, vx, vy, face] = spot[q.id];
    Object.assign(q, { x, y, vx, vy, speed: Math.hypot(vx, vy), face, hasBall: q.id === 3, gotT: 19.98, z: 0, stun: 0, action: null });
  }
  const [def, , , p, from] = G.players;
  if (tight) Object.assign(def, { x: -.106, y: 6.3, vx: 0, vy: -1 });
  p.passCatchT = 19.98; delete p.pose.passHands;  // 手工复现真实接球，清空开球时的接球姿态。
  p.m3 = { on: true, m: 'rim', P: {}, at: G.time }; p.opp = def;
  if (old) Object.assign(p.r, { three: .64, mid: .67 });
  Object.assign(T3.T, { acquired: 19.98, nextPass: 22, nextPick: 22, lastPass: { from, to: p, at: 19.98 }, defTeam: 1,
    marks: new Map([[G.players[0], p], [G.players[1], from], [G.players[2], G.players[5]]]) });
  Object.assign(G.ball, { x: p.x, y: p.y, z: 1, state: 'held', holder: 3, dead: false, wasShot: false });
  T3.tick(1/60, {});
  return p.action?.type === 'shot';
}
function catches(label) {
  assert(!actualCatch({ old: true }), label + ' old three rating passes up the shot');
  assert(actualCatch(), label + ' calibrated Dosunmu shoots at the original 4:50 replay position');
  assert(!actualCatch({ tight: true }), label + ' still reads the defender when swarmed');
  assert(!actualCatch({ key: 'gobert' }), label + ' rim runner still does not launch from the arc');
  console.log('PASS: %s 3V3 replay position, open shot differs from covered shot and a non-shooter.', label);
}
catches('default');
if (process.argv[2]) { ctx.PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))); catches('C1'); }
