// 两个独立页面共享本机赛程：查看/续打不抢占，过期的开赛、重开和赛果不能覆盖更新的战绩。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'r2k', 'history-data', 'history-skills', 'history', 'game', 'circuit'].map(n =>
  new vm.Script(fs.readFileSync(path.join(__dirname, '../js', n + '.js'), 'utf8'), { filename: n + '.js' }));
function tab(storage) {
  const c = vm.createContext({ localStorage: storage }); c.window = c;
  for (const s of src) s.runInContext(c);
  return c.PH.circuit;
}
function fill(c) {
  for (const i of [0, 1, 2]) { assert.ok(c.openPack(i)); assert.ok(c.pick(i, c.get().packs[i][0])); }
}
function disk() {
  let value = null, writes = 0;
  return { getItem: () => value, setItem: (k, v) => { value = v; writes++; }, writes: () => writes };
}
const d = disk(), a = tab(d), b = tab(d), c = tab(d);
assert.equal(d.writes(), 0);
assert.ok(a.openPack(0));
assert.equal(b.openPack(0), false, 'stale tab observes another tab already paid');
assert.ok(b.openPack(0));
assert.equal(d.writes(), 1, 'reopening pays nothing');
assert.equal(JSON.stringify(a.get().packs[0]), JSON.stringify(b.get().packs[0]));
const offered = a.get().packs[0];
fill(a);
assert.equal(b.pick(0, offered[1]), false, 'late pick does not overwrite signed player');
assert.equal(b.get().picks[0], offered[0]);
const writes = d.writes();
const cfg = a.begin();
assert.equal(b.begin(), null, '旧路线不能不经预览就上场');
assert.equal(c.openPack(2), false, '旧的阵容选择不能改掉已开赛的队伍');
assert.ok(b.begin());
assert.equal(d.writes(), writes + 1, '再次打开相同赛前点不抢占也不写盘');
const stats = [{ pts: cfg.target, oreb: 5 }, {}, {}];
assert.ok(a.finish(0, [cfg.target, 0], stats).win);
const won = d.getItem();
assert.equal(c.reset(), false, '另一个页面赢球后，过期的重开被拒绝');
assert.equal(b.finish(1, [0, cfg.target], [{ oreb: 99 }, {}, {}]).conflict, true);
assert.equal(b.finish(1, [0, cfg.target], stats), null);
assert.equal(d.getItem(), won);
assert.equal(b.get().stage, 1);
assert.equal(b.get().teamTotals.games, 1);
assert.equal(b.get().teamTotals.stats.oreb, 5, '过期窗口的技术统计也不能写入');

// 同一站重开，也必须识别为另一届。
assert.equal(a.reset(), true);
fill(a);
const fresh = a.begin(), old = tab(d);
assert.ok(old.begin());
assert.equal(a.reset(), true); fill(a); assert.ok(a.begin());
old.sync();
assert.equal(old.finish(0, [fresh.target, 0]).conflict, true);
assert.equal(JSON.parse(d.getItem()).stage, 0);

for (const store of [
  { getItem: () => { throw Error('read'); }, setItem: () => { throw Error('write'); } },
  { getItem: () => null, setItem: () => { throw Error('quota'); } },
]) {
  const offline = tab(store);
  fill(offline);
  for (let i = 0; i < 5; i++) { const g = offline.begin(); assert.ok(offline.finish(0, [g.target, 0]).win); }
  assert.equal(offline.get().titles, 1); assert.equal(offline.get().persistent, false);
}
console.log('PASS: 双窗口不抢占、过期写入与同队重开保护；禁止存储时仍可打完五站。');

// 一届五站共用三条命。输球发一包、只换一人，刷新不能重抽，两窗不能各签一人。
{
  const store = disk(), first = tab(store);
  fill(first);
  const original = first.get(), match = first.begin();
  assert.equal(original.lives, 3);
  assert.equal(first.finish(1, [20,21]), null);
  assert.equal(first.get().lives, 3);
  assert.equal(first.finish(1, [15,21]).win, false);
  assert.equal(first.finish(1, [15,21]), null);
  const cards = first.get().offer;
  assert.equal(cards.length, 3);
  assert.equal(new Set([...cards, ...original.packs.flat(), ...original.rivals.flat()]).size, 27);
  const other = tab(store);
  assert.equal(other.get().lives, 2);
  assert.deepEqual([...other.get().offer], [...cards]);
  assert.equal(other.begin(), null);
  assert.equal(first.replace(cards[0], 3), false);
  assert.equal(first.replace(original.picks[2], 1), false);
  assert.ok(first.replace(cards[0], 1));
  assert.equal(first.replace(cards[2], 0), false);
  assert.equal(other.replace(cards[1], 2), false);
  const retry = other.begin(1);
  assert.equal(retry.slots[1].role, 'human');
  assert.equal(retry.slots[1].arch, cards[0]);
  assert.deepEqual(retry.slots.map(x=>x.arch).join(),match.slots.map((x,i)=>i===1?cards[0]:x.arch).join());
  assert.ok(other.finish(0,[21,19]).win);
  assert.equal(other.get().offer, null);
  assert.equal(other.get().lives, 2);
  assert.ok(other.begin());
  assert.equal(other.finish(1,[19,21]).win, false);
  const last = tab(store);
  assert.equal(last.get().stage, 1);
  assert.equal(last.get().lives, 1);
  assert.ok(last.replace(last.get().offer[2], 1));
  const resumed = tab(store);
  assert.equal(resumed.get().picks[1], last.get().picks[1]);
  assert.ok(resumed.begin());
  assert.equal(resumed.finish(1,[13,21]).win, false);
  const out = tab(store);
  assert.equal(out.get().lives, 0);
  assert.equal(out.get().offer, null);
  assert.equal(out.begin(), null);
  assert.equal(out.get().stage, 1);
  assert.ok(out.reset());
  assert.equal(out.get().lives,3);
  assert.equal(out.coins(out.get()),3);
  assert.equal(out.get().stage,0);
  console.log('PASS: 三命跨站，重载同包，双窗只换一人，原站再战，零命止步，新届重置。');
}
