// 街区之王：每站用普通 3V3 的胜负规则，重开保留冠军纪录。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function load(disk) {
  const ctx = vm.createContext({ localStorage: disk, console, performance: { now: () => 0 }, setTimeout() {} });
  ctx.window = ctx;
  vm.runInContext('let seed = 17; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const n of ['tune', 'ptype', 'courts', 'render', 'roster', 'measurements', 'r5', 'r2k', 'history-data', 'history-skills', 'history', 'game', 'circuit']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', n + '.js'), 'utf8'), ctx, { filename: n + '.js' });
  }
  return ctx.PH;
}
const map = new Map(), disk = { getItem: k => map.get(k) || null, setItem: (k, v) => map.set(k, v) };
let engine = load(disk), C = engine.circuit;
const courts = new Set(['arena', ...engine.COURTS.list.map(s => s.id)]);
const arch = engine.game.ARCH, picks = Array(3);
const draw = (c) => {
  for (const i of [0, 1, 2]) {
    assert.ok(c.openPack(i));
    assert.ok(c.pick(i, c.get().packs[i][0]));
  }
};
assert.equal(C.begin(), null, 'no starting with an empty lineup');
assert.equal(C.openPack(3), false);
assert.equal(C.openPack(1), false, 'cannot skip a seat');
assert.equal(C.coins(C.get()), 3);
for (const i of [0, 1, 2]) {
  assert.equal(C.nextSeat(C.get()), i);
  assert.ok(C.openPack(i));
  const paid = C.get(), pack = paid.packs[i];
  if (i < 2) assert.equal(C.openPack(i + 1), false, 'cannot open the next pack before signing this seat');
  assert.equal(pack.length, 3);
  assert.ok(pack.every(k => C.roles[i].pos.test(arch[k].pos)));
  assert.equal(C.pick(i, paid.rivals[0][0]), false, 'cannot sign a player outside the pack');
  C = load(disk).circuit;
  assert.ok(C.openPack(i), 'resume the opened pack');
  assert.equal(JSON.stringify(C.get()), JSON.stringify(paid), 'reload and reopen neither reroll nor charge again');
  picks[i] = pack[2];
  assert.ok(C.pick(i, picks[i]));
  assert.equal(C.pick(i, pack[0]), false, 'a signed seat stays locked');
  assert.equal(C.begin() === null, i !== 2, 'can only start after all three sign');
}
assert.equal(C.coins(C.get()), 0);
assert.equal(C.nextSeat(C.get()), -1);
const ordered = C.get();
const roster = C.get().rivals.flat().concat(C.get().packs.flat());
assert.equal(new Set(roster).size, 24, 'nine different offers and fifteen opponents');
for (const [i, s] of C.stages.entries()) {
  const { home, away } = C.warmup(C.get(), i);
  assert.deepEqual([...home], picks);
  assert.ok(away.every(k => Object.hasOwn(arch, k)) && courts.has(s.court));
}
let cfg = C.begin();
assert.equal(cfg.slots.filter(p => p.role === 'human').length, 1);
assert.equal(cfg.slots[0].arch, picks[0]);
const lossStats = [{ pts: 2, fg: 1, fga: 5, reb: 4, oreb: 2, ast: 1, lead: 7 }, { fga: 1, reb: 2 }, {}, { pts: 21, oreb: 99 }];
assert.equal(C.finish(0, [20, 0], lossStats), null, 'a big lead below 21 is not a win');
assert.equal(C.finish(0, [21, 20]), null, 'a one-point lead at 21 is not a win');
assert.equal(C.finish(1, [20, 21]), null, 'same rule for the opponent');
assert.equal(C.get().teamTotals.games, 0, 'an invalid result does not count team stats');
assert.equal(C.finish(1, [2, 21], lossStats).win, false);
assert.equal(C.get().stage, 0); assert.equal(C.get().losses[0], 1);
assert.equal(C.finish(1, [2, 21], lossStats), null);
engine = load(disk); C = engine.circuit;
assert.equal(C.get().last.win, false); assert.deepEqual([...C.get().picks], picks);
const fromLoss = C.get().teamTotals;
assert.equal(C.get().lives, 2);
assert.equal(C.begin(), null, '尚未处理本次补强，不能直接开球');
assert.ok(C.replace(null), '保留原阵容再战');
assert.equal(C.replace(null), false);
assert.equal(fromLoss.games, 1);
assert.equal(fromLoss.stats.pts, 2, 'loss data survives reload and counts once');
assert.equal(fromLoss.stats.reb, 6, 'all three teammate rows are summed');
assert.equal(fromLoss.stats.oreb, 2, 'opponent stats are excluded');
assert.equal(fromLoss.stats.lead, undefined, 'single-game records are not summed');
engine.TUNE.load({ circuit1Pts: 7, circuit2Pts: 31, circuit3Sec: 12, circuit4Pts: 13, circuit4Sec: 18, circuit5Pts: 29 });
for (const [i, s] of C.stages.entries()) {
  cfg = C.begin();
  assert.equal(cfg.target, 21, s.name);
  assert.equal(cfg.clock, 24, 'legacy tuning does not change the rules');
  assert.equal(cfg.opening, undefined, 'no preset points');
  const score = i % 2 ? [23, 21] : [21, 19];
  const stats = i === 0 ? [{ pts: 12, fg: 5, fga: 7, reb: 3, oreb: 1, ast: 4 }, { pts: 9, fg: 4, fga: 9 }, { reb: 1, ast: 2 }] : undefined;
  const r = C.finish(0, score, stats);
  assert.ok(r.win && r.stage === i, 'a result can advance even if the box score is unavailable');
  assert.deepEqual(Object.keys(r).sort(), ['score', 'stage', 'win']);
  assert.deepEqual([...r.score], score);
  assert.equal(C.finish(0, score, stats), null, 'repeated settlement does not add a victory');
}
assert.equal(C.begin(), null); assert.equal(C.get().titles, 1);
C = load(disk).circuit; assert.equal(C.get().best.losses, 1); assert.equal(C.get().records.length, 5);
const finished = C.get(), line = finished.teamTotals.stats;
assert.equal(C.gamesPlayed(finished), 6);
assert.equal(finished.teamTotals.games, 2, 'win and loss count, games without stats are excluded');
assert.deepEqual([line.pts, line.fg, line.fga, line.reb, line.oreb, line.ast], [23, 10, 22, 10, 3, 7], 'totals sum counts, not game rates');
C.reset(); assert.equal(C.get().stage, 0); assert.equal(C.get().titles, 1); assert.deepEqual([...C.get().best.players], picks);
assert.equal(C.get().teamTotals.games, 0, 'a new run starts with no team stats');
assert.deepEqual(Object.keys(C.get().teamTotals.stats), []);
assert.equal(C.coins(C.get()), 3);
draw(C);
for (const _ of C.stages) { cfg = C.begin(); assert.ok(C.finish(0, [cfg.target, 15]).win); }
assert.equal(C.get().best.losses, 0, 'best championship is based on fewest losses');
assert.equal(C.get().titles, 2);
const broken = load({ getItem: () => '{bad json', setItem() {} }).circuit;
assert.equal(broken.get().stage, 0);
const noDisk = load({ getItem() { throw Error('disabled'); }, setItem() { throw Error('disabled'); } }).circuit;
draw(noDisk);
cfg = noDisk.begin(); noDisk.finish(0, [cfg.target, 0]);
assert.equal(noDisk.get().stage, 1); assert.equal(noDisk.get().persistent, false);
const legacyResult = { stage: 0, win: true, score: [7, 4], earned: true, value: 1 };
map.set(C.storageKey, JSON.stringify({ version: 1, revision: 13, crew: 1, stage: 1, started: true,
  records: [legacyResult], losses: [0, 1, 0, 0, 0], last: legacyResult, best: { crew: 2, seals: 4, losses: 1 }, titles: 2 }));
const old = load(disk).circuit, oldRun = old.get();
assert.equal(oldRun.stage, 1);
assert.deepEqual([...oldRun.picks], ['edwards', 'hart', 'mobley']);
assert.deepEqual([...oldRun.records[0].score], [7, 4], 'legacy short games stay in the archive');
assert.equal(oldRun.titles, 2);
assert.equal(oldRun.teamTotals.games, 0);
assert.equal(oldRun.best.name, '外线引力');
cfg = old.begin();
assert.deepEqual(Array.from(cfg.slots.slice(3), s => s.arch), ['klay', 'drobinson', 'horford']);
assert.equal(cfg.target, 21, 'legacy saves resume with the new rules');
assert.ok(old.finish(0, [cfg.target, 2]).win);
const v2 = load(disk).circuit.get();
delete v2.teamTotals;
map.set(C.storageKey, JSON.stringify(v2));
const preTotals = load(disk).circuit;
assert.equal(preTotals.get().stage, 2);
assert.equal(preTotals.get().teamTotals.games, 0);
cfg = preTotals.begin();
assert.ok(preTotals.finish(0, [cfg.target, 2], [{ pts: 21 }, {}, {}]).win);
assert.equal(preTotals.gamesPlayed(preTotals.get()), 4, 'v2 save keeps the untracked games in the coverage count');
assert.equal(load(disk).circuit.get().teamTotals.games, 1, 'v2 save starts tracking future games');

let previewSave = JSON.stringify({ ...v2, playerTotals: { games: 1,
  players: Object.fromEntries(v2.picks.map((k, i) => [k, [{ pts: 8, oreb: 3 }, { pts: 11, reb: 3 }, { pts: 2, reb: 4 }][i]])) } });
const preview = load({ getItem: () => previewSave, setItem: (_, raw) => { previewSave = raw; } }).circuit;
assert.deepEqual([preview.get().teamTotals.games, preview.get().teamTotals.stats.pts, preview.get().teamTotals.stats.oreb], [1, 21, 3]);
assert.ok(preview.begin());
assert.ok(preview.finish(0, [21, 0], [{ pts: 21 }, {}, {}]).win);
assert.equal(JSON.parse(previewSave).teamTotals.stats.pts, 42, 'preview data stays in the team sum');
assert.equal(JSON.parse(previewSave).playerTotals, undefined, 'the next save only retains the team sum');

// 旧试玩版允许先开后面的五张卡，续选收为三张且保留已签的人。
const seen = new Set(roster);
const oldPack = (i) => {
  const [a, b, c] = ordered.packs[i], extra = engine.game.ROSTER.filter(k => !seen.has(k) && C.roles[i].pos.test(arch[k].pos)).slice(0, 2);
  extra.forEach(k => seen.add(k));
  assert.equal(extra.length, 2);
  return [a, extra[0], b, extra[1], c];
};
const oldWing = oldPack(1), oldBig = oldPack(2);
let oldDraftSave = JSON.stringify({ ...ordered, started: false, packs: [null, oldWing, oldBig], picks: [null, null, oldBig[1]] });
const resumed = load({ getItem: () => oldDraftSave, setItem: (_, raw) => { oldDraftSave = raw; } }).circuit;
assert.equal(resumed.nextSeat(resumed.get()), 0);
assert.equal(resumed.coins(resumed.get()), 1);
assert.ok(resumed.openPack(0) && resumed.pick(0, resumed.get().packs[0][0]));
assert.equal(resumed.nextSeat(resumed.get()), 1);
assert.ok(resumed.openPack(1));
assert.deepEqual([...resumed.get().packs[1]], [...ordered.packs[1]]);
assert.deepEqual([...resumed.get().packs[2]], [oldBig[0], oldBig[1], oldBig[4]]);
assert.equal(resumed.coins(resumed.get()), 0);
assert.ok(resumed.pick(1, ordered.picks[1]) && resumed.complete(resumed.get()));
assert.equal(resumed.get().picks[2], oldBig[1]);

let tierSave = null;
const strength = load({ getItem: () => tierSave, setItem: (_, raw) => { tierSave = raw; } }), D = strength.circuit;
const ovr = ks => ks.reduce((n, k) => n + arch[k].ovr, 0) / ks.length;
const teamsSeen = D.stages.map(() => new Set());
function tier(n) {
  assert.ok(D.reset());
  strength.TUNE.set(D.strength.key, n);
  assert.equal(D.level(), n);
  const scouting = D.stages.map((_, i) => D.scout(D.get(), i).rivals);
  assert.ok(D.openPack(0));
  assert.equal(D.setLevel(n + 1), false);
  strength.TUNE.set(D.strength.key, n === 72 ? 94 : 72);
  draw(D);
  const s = D.get();
  assert.equal(s.level, n);
  assert.equal(JSON.stringify(s.rivals), JSON.stringify(scouting));
  const id = k => arch[k].baseKey || k, club = k => arch[k].edition || arch[k].team;
  assert.equal(new Set([...s.rivals.flat(), ...s.packs.flat()].map(id)).size, 24);
  assert.equal(new Set(s.rivals.map(row => engine.history.logo(club(row[0])))).size, 5);
  for (const [i, ks] of s.rivals.entries()) {
    const team = club(ks[0]);
    assert((i < 3 ? engine.history.current : engine.history.featured).includes(team));
    assert(ks.every((k, j) => club(k) === team && D.roles[j].pos.test(arch[k].pos)));
    assert(!i || ovr(ks) > ovr(s.rivals[i - 1]));
    if (n === D.strength.base) teamsSeen[i].add(team);
  }
  return [ovr(s.packs.flat()), ovr(s.rivals.flat())];
}
// 同队三人组的上限受真实名单限制。多届比较调档的影响，避免拿一支球队代表整档。
function average(n) {
  const samples = Array.from({length: 30}, () => tier(n));
  return [0, 1].map(i => samples.reduce((sum, v) => sum + v[i], 0) / samples.length);
}
const low = average(72), normal = average(86), high = average(94);
assert.ok(low[0] + 6 < normal[0] && normal[0] + 4 < high[0], 'draft strength');
assert.ok(low[1] + 6 < normal[1] && normal[1] + 1.5 < high[1], 'same-team opponent strength');
assert.ok(teamsSeen.every(teams => teams.size >= 4), 'a new run draws fresh clubs at every stage');
for (let n = 72; n <= 94; n++) tier(n);
assert.ok(D.reset() && D.setLevel(83));
assert.equal(strength.TUNE.get(D.strength.key), 72, 'pre-run slider does not alter the active profile');
assert.ok(D.openPack(0));
assert.equal(D.get().level, 83);
console.log('PASS: all stations use 21 / win by 2, score-only progression, draft persistence, legacy migration and championship records');
