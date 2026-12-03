// 街区之王：胜负与队章分开结算，重载从本站开球，重开保留冠军纪录。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function load(disk) {
  const ctx = vm.createContext({ localStorage: disk, console, performance: { now: () => 0 }, setTimeout() {} });
  ctx.window = ctx;
  for (const n of ['tune', 'ptype', 'courts', 'render', 'roster', 'measurements', 'r5', 'r2k', 'game', 'circuit']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', n + '.js'), 'utf8'), ctx, { filename: n + '.js' });
  }
  return ctx.PH;
}
const map = new Map(), disk = { getItem: k => map.get(k) || null, setItem: (k, v) => map.set(k, v) };
const box = () => Array.from({ length: 6 }, () => ({ tp: 0, tpa: 0, pts: 0, ast: 0 }));
let engine = load(disk), C = engine.circuit;
const courts = new Set(['arena', ...engine.COURTS.list.map(s => s.id)]);
const arch = engine.game.ARCH, picks = Array(3);
const draw = (c) => {
  for (const i of [2, 0, 1]) {
    assert.ok(c.openPack(i));
    assert.ok(c.pick(i, c.get().packs[i][0]));
  }
};
assert.equal(C.begin(), null, 'no starting with an empty lineup');
assert.equal(C.openPack(3), false);
assert.equal(C.coins(C.get()), 3);
for (const i of [2, 0, 1]) {
  assert.ok(C.openPack(i));
  const paid = C.get(), pack = paid.packs[i];
  assert.equal(pack.length, 5);
  assert.ok(pack.every(k => C.roles[i].pos.test(arch[k].pos)));
  assert.equal(C.pick(i, paid.rivals[0][0]), false, 'cannot sign a player outside the pack');
  C = load(disk).circuit;
  assert.ok(C.openPack(i), 'resume the opened pack');
  assert.equal(JSON.stringify(C.get()), JSON.stringify(paid), 'reload and reopen neither reroll nor charge again');
  picks[i] = pack[2];
  assert.ok(C.pick(i, picks[i]));
  assert.equal(C.pick(i, pack[0]), false, 'a signed seat stays locked');
  assert.equal(C.begin() === null, i !== 1, 'can only start after all three sign');
}
assert.equal(C.coins(C.get()), 0);
const roster = C.get().rivals.flat().concat(C.get().packs.flat());
assert.equal(new Set(roster).size, 30, 'no duplicate offer and no mirror opponent in any matchup');
for (const [i, s] of C.stages.entries()) {
  const { home, away } = C.warmup(C.get(), i);
  assert.deepEqual([...home], picks);
  assert.ok(away.every(k => Object.hasOwn(arch, k)) && courts.has(s.court));
}
let cfg = C.begin();
assert.equal(cfg.slots.filter(p => p.role === 'human').length, 1);
assert.equal(cfg.slots[0].arch, picks[0]);
assert.equal(C.finish(0, [cfg.target, cfg.target - 1], box()), null, 'one point is not a win');
let rows = box(); rows[0].ast = 3;
assert.equal(C.finish(1, [2, cfg.target], rows).earned, false, 'no medal for a loss, even over the goal');
assert.equal(C.get().stage, 0); assert.equal(C.get().losses[0], 1);
assert.equal(C.finish(1, [2, cfg.target], rows), null);
C = load(disk).circuit;
assert.equal(C.get().last.win, false); assert.deepEqual([...C.get().picks], picks);
cfg = C.begin();
assert.equal(C.finish(0, [cfg.target, 0], box()).earned, false);
assert.equal(C.get().stage, 1, 'no seal is needed to advance');
C = load(disk).circuit; cfg = C.begin(); rows = box();
rows[0].tp = 3; rows[0].tpa = 4;
assert.equal(C.finish(0, [cfg.target, 0], rows).earned, true, 'denying all opponent attempts earns the perimeter seal');
cfg = C.begin(); rows = box(); rows[0].tp = rows[2].tp = 1;
assert.equal(C.finish(0, [cfg.target, 4], rows).earned, true, 'teammate makes count');
cfg = C.begin(); assert.deepEqual(Array.from(cfg.opening), [8, 10]);
rows = box(); rows[3].pts = 4; rows[1].pts = cfg.target - 8;
assert.equal(C.finish(0, [cfg.target, 10], rows).earned, false, 'inherited points and the opposing team do not add scorers');
cfg = C.begin(); rows = box(); rows[0].pts = 5; rows[1].pts = 6; rows[2].pts = 4;
assert.equal(C.finish(0, [cfg.target, 9], rows).earned, true);
assert.equal(C.finish(0, [cfg.target, 9], rows), null);
assert.equal(C.begin(), null); assert.equal(C.get().titles, 1);
C = load(disk).circuit; assert.equal(C.get().best.seals, 3); assert.equal(C.get().records.length, 5);
C.reset(); assert.equal(C.get().stage, 0); assert.equal(C.get().titles, 1); assert.deepEqual([...C.get().best.players], picks);
assert.equal(C.coins(C.get()), 3);
draw(C);
cfg = C.begin(); C.finish(0, [cfg.target, 0], box()); cfg = C.begin();
rows = box(); rows[3].tp = rows[4].tp = 1; rows[5].tpa = 9;
assert.equal(C.finish(0, [cfg.target, 6], rows).earned, false, 'two makes break the perimeter cap regardless of misses');
const broken = load({ getItem: () => '{bad json', setItem() {} }).circuit;
assert.equal(broken.get().stage, 0);
const noDisk = load({ getItem() { throw Error('disabled'); }, setItem() { throw Error('disabled'); } }).circuit;
draw(noDisk);
cfg = noDisk.begin(); noDisk.finish(0, [cfg.target, 0], box());
assert.equal(noDisk.get().stage, 1); assert.equal(noDisk.get().persistent, false);
engine.TUNE.load({ circuit4Pts: 1, circuit4Sec: -5 });
assert.ok(engine.circuit.stages[3].target > 10 && engine.circuit.stages[3].clock > 0, 'imported config cannot invalidate a chase');
const legacyResult = { stage: 0, win: true, score: [7, 4], earned: true, value: 1 };
map.set(C.storageKey, JSON.stringify({ version: 1, revision: 13, crew: 1, stage: 1, started: true,
  records: [legacyResult], losses: [0, 1, 0, 0, 0], last: legacyResult, best: { crew: 2, seals: 4, losses: 1 }, titles: 2 }));
const old = load(disk).circuit, oldRun = old.get();
assert.equal(oldRun.stage, 1);
assert.deepEqual([...oldRun.picks], ['edwards', 'hart', 'mobley']);
assert.equal(oldRun.records[0].earned, true);
assert.equal(oldRun.titles, 2);
assert.equal(oldRun.best.name, '外线引力');
cfg = old.begin();
assert.deepEqual(Array.from(cfg.slots.slice(3), s => s.arch), ['klay', 'drobinson', 'horford']);
assert.ok(old.finish(0, [cfg.target, 2], box()).win);
assert.equal(load(disk).circuit.get().stage, 2);

let tierSave = null;
const strength = load({ getItem: () => tierSave, setItem: (_, raw) => { tierSave = raw; } }), D = strength.circuit;
const ovr = ks => ks.reduce((n, k) => n + arch[k].ovr, 0) / ks.length;
function tier(n) {
  assert.ok(D.reset());
  strength.TUNE.set(D.strength.key, n);
  assert.equal(D.level(), n);
  const scouting = D.stages.map((_, i) => D.scout(D.get(), i).rivals);
  D.openPack(1);
  assert.equal(D.setLevel(n + 1), false);
  strength.TUNE.set(D.strength.key, n === 72 ? 94 : 72);
  D.openPack(0); D.openPack(2);
  const s = D.get();
  assert.equal(s.level, n);
  assert.equal(JSON.stringify(s.rivals), JSON.stringify(scouting));
  assert.ok(s.rivals.every((ks, i) => !i || ovr(ks) > ovr(s.rivals[i - 1])), 'station progression is preserved');
  return [ovr(s.packs.flat()), ovr(s.rivals.flat())];
}
const low = tier(72), normal = tier(86), high = tier(94);
assert.ok(low.every((v, i) => v + 6 < normal[i] && normal[i] + 4 < high[i]), 'one knob shifts both draft and opponents materially');
assert.ok(D.reset() && D.setLevel(83));
assert.equal(strength.TUNE.get(D.strength.key), 72, 'pre-run slider does not alter the active profile');
assert.ok(D.openPack(0));
assert.equal(D.get().level, 83);
console.log('PASS: 15 unique offers, coins and reload, three picks and five opponents, strength tiers, legacy migration, championships and storage fallback');
