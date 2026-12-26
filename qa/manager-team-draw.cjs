// 真实球员库，固定随机种子，独立内存存档。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function load(disk) {
  const ctx = vm.createContext({ localStorage: disk, console, performance: { now: () => 0 }, setTimeout() {} });
  ctx.window = ctx;
  vm.runInContext('let seed = 17; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
  for (const n of ['tune', 'ptype', 'courts', 'render', 'roster', 'measurements', 'r5', 'r2k', 'history-data', 'history-skills', 'history', 'game', 'tape', 'team3', 'circuit', 'manager']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', n + '.js'), 'utf8'), ctx, { filename: n + '.js' });
  }
  return ctx.PH;
}
const map = new Map(), disk = { getItem: k => map.get(k) || null, setItem: (k, v) => map.set(k, v) };
const {manager:M, game, T3, history:H, circuit:C} = load(disk);
const a = k => game.ARCH[k], base = k => a(k).baseKey || k;
const club = k => a(k).edition || a(k).team;
const ids = row => row.map(base);
const preview = C.scout(C.get(),0).rivals;
const seen = Array.from({length:5},()=>new Set());
M.sync();
let previous;
for (let round=0; round<300; round++) {
  const r=M.get(), clubs=new Set(), used=new Set(['magicjohnson','jordan','shaq']);
  assert.equal(r.rivals.length,5);
  let last=0;
  for (const [i,row] of r.rivals.entries()) {
    const id=club(row[0]), logo=H.logo(id);
    assert.ok((i<3 ? H.current : H.featured).includes(id));
    assert.ok(row.every(k=>club(k)===id));
    assert.equal(clubs.has(logo),false);
    if (previous) assert.notEqual(logo,H.logo(club(previous[i][0])));
    clubs.add(logo);
    seen[i].add(id);
    assert.ok(M.average(row)>last);
    last=M.average(row);
    assert.ok(M.stages[i].name.includes(game.NBA[id].name));
    for (const k of ids(row)) {
      assert.ok(!used.has(k));
      used.add(k);
    }
  }
  const checkPack=()=>assert.ok(r.pack.every(k=>!used.has(base(k))));
  for (let i=0;i<3;i++) {
    checkPack();
    assert.ok(M.choose(r.pack[i]));
  }
  const first=M.begin().other;
  assert.ok(M.finish(1,[12,21]));
  checkPack();
  assert.ok(M.choose(r.pack[0],'reserve'));
  for (let i=0;i<5;i++) {
    const {config,other}=M.begin();
    if (i===0) assert.deepEqual(other,first);
    assert.deepEqual(config.slots.slice(3).map(s=>s.arch),r.rivals[i]);
    if (round===0) {
      T3.start({...config,local:0,replay:false});
      assert.deepEqual(game.G.players.slice(3).map(p=>p.arch.key),r.rivals[i]);
      T3.stop();
    }
    assert.ok(M.finish(0,[21,18]).win);
    checkPack();
    assert.ok(M.choose(null));
  }
  assert.equal(M.begin(),null);
  assert.equal(M.begin(true).other.name,'传奇明星队');
  assert.ok(M.finish(1,[7,12],true).exhibition);
  assert.equal(M.begin(true),null);
  previous=r.rivals;
  assert.ok(M.reset());
}
assert.deepEqual(C.scout(C.get(),0).rivals,preview);
assert.ok(seen.every(s=>s.size>=5));
console.log('PASS 300 届，五站各抽到的球队数',seen.map(s=>s.size));
// 已过第一站的旧档，有替补和未领取的补强包。迁移不能清空或重新发包。
const old={team:['curry','giannis','sengun'],reserves:['naw','yao'],pack:['kyrie','kawhi','ad'],
  wins:[{score:[22,20],team:['curry','giannis','sengun']}],losses:1,lives:2,exhibitions:0,
  plan:{core:1,attack:'cut',defense:'arc',matchups:[2,1,0],switchRule:'stay'}};
disk.setItem(M.key,JSON.stringify(old));
M.sync();
const migrated=JSON.parse(disk.getItem(M.key)), {rivals,...rest}=migrated;
assert.deepEqual(rest,{...old,plan:{...old.plan,matchups:null}});
assert.equal(M.stages[0].name,'巷口新秀');
assert.deepEqual(rivals[0],['dmitchell','hauser','missi']);
assert.ok(!ids(rivals.flat()).some(k=>[...old.team,...old.reserves,...old.pack].includes(k)));
const next=load(disk).manager;
assert.deepEqual(JSON.parse(JSON.stringify(next.get())),migrated);
assert.ok(next.useProfile('second'));
assert.notDeepEqual(JSON.parse(JSON.stringify(next.get().rivals)),rivals);
assert.ok(next.useProfile('local'));
assert.deepEqual(JSON.parse(JSON.stringify(next.get())),migrated);
console.log('PASS 同关再战、旧档迁移、重载、切换档案与街区之王隔离');
