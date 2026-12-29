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
const seen = Array.from({length:5},()=>new Set()), trios = new Set(), years = new Set();
const byClub = new Map(H.current.map(id=>[id,new Set()]));
let mixed = 0;
M.sync();
let previous;
for (let round=0; round<300; round++) {
  const r=M.get(), clubs=new Set(), used=new Set(['magicjohnson','jordan','shaq']);
  assert.equal(r.rivals.length,5);
  let last=0, withCurrent=false;
  for (const [i,row] of r.rivals.entries()) {
    const logo=H.logo(club(row[0]));
    assert.ok(H.current.includes(logo));
    assert.equal(row.length,3);
    assert.ok(row.every(k=>H.logo(club(k))===logo));
    assert.equal(new Set(row.map(k=>a(k).edition || 'current')).size,3,'三人来自不同赛季，现役占一席或零席');
    for (const [seat,k] of row.entries()) {
      const p=a(k);
      assert.match(p.pos,C.roles[seat].pos);
      if (p.edition) {
        assert.ok(H.eraRoster(p.edition).includes(k));
        years.add(p.year);
      } else {
        assert.equal(p.team,logo);
        mixed++;
        withCurrent=true;
      }
    }
    // 换赛季、换位置均不算新阵容。
    const trio=ids(row).sort().join(',');
    trios.add(trio);
    byClub.get(logo).add(trio);
    assert.equal(clubs.has(logo),false);
    if (previous) assert.notEqual(logo,H.logo(club(previous[i][0])));
    clubs.add(logo);
    seen[i].add(logo);
    assert.ok(Math.abs(M.average(row)-(80+3*i))<=1);
    assert.ok(M.average(row)>last);
    last=M.average(row);
    assert.equal(M.stages[i].name,game.NBA[logo].name);
    for (const k of ids(row)) {
      assert.ok(!used.has(k));
      used.add(k);
    }
  }
  assert.ok(withCurrent,'每届至少一队现役与历史合组');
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
assert.ok(seen.every(s=>s.size>=25));
assert.ok([...byClub.values()].every(s=>s.size>=15),'每支队都应有多组不同球员');
assert.ok(trios.size>1300 && years.size>=75 && mixed>750 && mixed<1400);
console.log('PASS 300 届，五站各抽到的球队数',seen.map(s=>s.size),{trios:trios.size,years:years.size,mixed});
// 旧版按赛季抽出的整届对阵、盯人和队名也要原样保留。
const saved = {team:['curry','giannis','sengun'],reserves:[],pack:null,coachId:6,wins:[],losses:0,lives:3,exhibitions:0,
  rivals:[['jerome','coward','edey'],['cade','drobinson','tolusmith'],['amen','durant','jsmith'],
    ['y1986BOS_hjohnsde01','y1986BOS_bird','y1986BOS_mchale'],['y2005PHO_nash','y2005PHO_hmariosh01','y2005PHO_hstoudam01']],
  plan:{core:2,attack:'auto',defense:'auto',matchups:[2,0,1],switchRule:'stay'}};
disk.setItem(M.key,JSON.stringify(saved));
M.sync();
assert.deepEqual(JSON.parse(JSON.stringify(M.get())),saved);
assert.equal(M.stages[3].name,'86·凯尔特人');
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
