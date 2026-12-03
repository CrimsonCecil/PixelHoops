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
for (const [crew, entry] of C.crews.entries()) {
  assert.equal(C.selectCrew(crew), true);
  for (const s of C.stages) {
    const keys = entry.players.concat(s.rivals);
    assert.equal(new Set(keys).size, 6, 'no mirror player in any matchup');
    assert.ok(keys.every(k => Object.hasOwn(engine.game.ARCH, k)) && courts.has(s.court));
  }
}
assert.equal(C.selectCrew(100), false);
let cfg = C.begin();
assert.equal(cfg.slots.filter(p => p.role === 'human').length, 1);
assert.equal(C.selectCrew(0), false);
assert.equal(C.finish(0, [cfg.target, cfg.target - 1], box()), null, 'one point is not a win');
let rows = box(); rows[0].ast = 3;
assert.equal(C.finish(1, [2, cfg.target], rows).earned, false, 'no medal for a loss, even over the goal');
assert.equal(C.get().stage, 0); assert.equal(C.get().losses[0], 1);
assert.equal(C.finish(1, [2, cfg.target], rows), null);
C = load(disk).circuit;
assert.equal(C.get().last.win, false); assert.equal(C.get().crew, 2);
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
C.reset(1); assert.equal(C.get().stage, 0); assert.equal(C.get().titles, 1); assert.equal(C.get().best.crew, 2);
cfg = C.begin(); C.finish(0, [cfg.target, 0], box()); cfg = C.begin();
rows = box(); rows[3].tp = rows[4].tp = 1; rows[5].tpa = 9;
assert.equal(C.finish(0, [cfg.target, 6], rows).earned, false, 'two makes break the perimeter cap regardless of misses');
const broken = load({ getItem: () => '{bad json', setItem() {} }).circuit;
assert.equal(broken.get().stage, 0);
const noDisk = load({ getItem() { throw Error('disabled'); }, setItem() { throw Error('disabled'); } }).circuit;
cfg = noDisk.begin(); noDisk.finish(0, [cfg.target, 0], box());
assert.equal(noDisk.get().stage, 1); assert.equal(noDisk.get().persistent, false);
engine.TUNE.load({ circuit4Pts: 1, circuit4Sec: -5 });
assert.ok(engine.circuit.stages[3].target > 10 && engine.circuit.stages[3].clock > 0, 'imported config cannot invalidate a chase');
console.log('PASS: all 15 lineups, wins/losses/medals, check-ball restart, local persistence, champion records, replay protection and storage fallback');
