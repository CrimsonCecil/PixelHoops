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
const ph = load(disk);
const {manager:M, game, T3, history:H, circuit:C} = ph;
const a = k => game.ARCH[k], base = k => a(k).baseKey || k;
const club = k => a(k).edition || a(k).team;
const ids = row => row.map(base);
const preview = C.scout(C.get(),0).rivals;
const seen = Array.from({length:5},()=>new Set()), trios = new Set(), years = new Set();
const byClub = new Map(H.current.map(id=>[id,new Set()]));
const points = row => row.reduce((n,k)=>n+a(k).ovr,0);
const high = row => row.filter(k=>a(k).ovr>=80).length;
const targetRatings = [76,78,86,89,92], floors = [0,0,80,83,86];
function checkLate(row,i) {
  assert.ok(row.every(k=>a(k).ovr>=floors[i]), JSON.stringify({i,row,ratings:row.map(k=>a(k).ovr)}));
  assert.ok(Math.abs(points(row)-targetRatings[i]*3)<=1,JSON.stringify({i,row,total:points(row)}));
}
let mixed = 0;
const exact=[0,0], margins=[0,0];
function checkOpening(r,i) {
  const row=r.rivals[i], margin=points(r.team)-points(row), target=[6,3][i];
  if (margin===target) exact[i]++;
  else {
    // 低分首发可能无法再降足目标分。独立核实对手已选到该队现役与两张历史卡的最低总分。
    const clubId=H.logo(club(row[0]));
    const excluded=new Set(ids([...r.team,...r.reserves,...r.rivals.filter((_,j)=>j!==i).flat(),
      'magicjohnson','jordan','shaq']));
    const current=game.ROSTER.filter(k=>a(k).team===clubId && !excluded.has(base(k)));
    const past=H.clubIds.filter(id=>H.logo(id)===clubId).flatMap(id=>ph.historyData.clubs[id]
      .filter(card=>!excluded.has(card[0])).map(card=>H.editionPreview(game.ARCH,id,card,'ovr').ovr));
    assert.equal(row.filter(k=>H.active(a(k))).length,1);
    assert.equal(points(row),Math.min(...current.map(k=>a(k).ovr))+2*Math.min(...past));
  }
  margins[i]+=margin;
  assert.ok(margin>0 && Math.abs(margin-target)<=3,JSON.stringify({i,row,team:r.team,margin}));
  assert.ok(high(row)<=high(r.team));
  assert.ok(Math.max(...row.map(k=>a(k).ovr))<=Math.max(...r.team.map(k=>a(k).ovr))+2,JSON.stringify({i,row,team:r.team}));
}
const played = new Set();
M.sync();
let previous, currentCards=0, historicalCards=0, nonLegend=0;
// 按三位二进制记录每席是否现役，分别核对选秀和补强的保底与位置分布。
const patterns = {draft:Array(8).fill(0), reward:Array(8).fill(0)};
const mask = (ph,pack) => pack.reduce((bits,k)=>bits*2+Number(ph.history.active(ph.game.ARCH[k])),0);
const positions=[/后卫/,/前锋|得分后卫/,/中锋|大前锋/];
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
    assert.equal(M.average(row),targetRatings[i]);
    if (i>=2) checkLate(row,i);
    assert.ok(M.average(row)>last);
    last=M.average(row);
    assert.equal(M.stages[i].name,game.NBA[logo].name);
    for (const k of ids(row)) {
      assert.ok(!used.has(k));
      used.add(k);
    }
  }
  assert.ok(withCurrent,'每届至少一队现役与历史合组');
  const late = r.rivals.slice(2).map(row=>row.slice());
  const schedule = r.rivals.map(row=>H.logo(club(row[0])));
  // 定站后对照实际名单，不能拿已释放的预选卡或遗漏新对手来校验。
  const checkPack=()=>{
    const pattern=mask(ph,r.pack);
    assert.notEqual(pattern,0,'选秀、再战和晋级补强均须有现役');
    patterns[r.team.length<3?'draft':'reward'][pattern]++;
    r.pack.forEach((k,i)=>{
      const p=a(k);
      assert(positions[r.team.length<3?r.team.length:i].test(p.pos));
      assert.notEqual(p.team,'FA');
      if(H.active(p)) currentCards++;
      else {
        assert.equal(p.team,'LEG');
        historicalCards++;
        if (!H.legend(p)) nonLegend++;
      }
    });
    const all = [...r.rivals.flat(),...r.team,...r.reserves,...r.pack,'magicjohnson','jordan','shaq'];
    assert.equal(new Set(ids(all)).size,all.length);
  };
  for (let i=0;i<3;i++) {
    checkPack();
    assert.ok(r.pack.every(k=>Math.abs(a(k).ovr-76)<=2));
    assert.ok(M.choose(r.pack[i]));
  }
  checkOpening(r,0);
  const first=M.begin().other;
  assert.equal(high(first.keys),0);
  assert.ok(M.finish(1,[12,21]));
  checkPack();
  assert.ok(M.choose(r.pack[0],round%2===0?'reserve':0));
  for (let i=0;i<5;i++) {
    const {config,other}=M.begin();
    if (i===0) assert.deepEqual(other,first,'再战补强不触发对手重抽');
    const row=other.keys;
    played.add(ids(row).sort().join(','));
    assert.ok(row.every((k,j)=>H.logo(club(k))===schedule[i] && C.roles[j].pos.test(a(k).pos)));
    assert.equal(new Set(row.map(k=>a(k).edition || 'current')).size,3);
    if (i>=2) {
      checkLate(row,i);
      assert.deepEqual(row,late[i-2],'晋级不会把达标的强队重新压到首发均分');
    } else if (i===1) checkOpening(r,1);
    assert.deepEqual(config.slots.slice(3).map(s=>s.arch),r.rivals[i]);
    if (round===0) {
      T3.start({...config,local:0,replay:false});
      assert.deepEqual(game.G.players.slice(3).map(p=>p.arch.key),r.rivals[i]);
      T3.stop();
    }
    assert.ok(M.finish(0,[21,18]).win);
    checkPack();
    const target = [80,83,86,89,92][i]+1;
    r.pack.forEach((k,seat)=>{
      const delta = key=>Math.abs(a(key).ovr-target);
      if (delta(k)<=1) return;
      // 例如目标 93 时，现役内线没有 92–94 分的卡。核实同年代同位置确实缺档，且取到最近档。
      const unavailable = new Set(ids([...r.team,...r.reserves,...r.rivals.flat(),...r.pack.filter(key=>key!==k),
        'magicjohnson','jordan','shaq']));
      const eligible = game.ROSTER.filter(key=>!unavailable.has(base(key)) && a(key).team!=='FA' &&
        H.active(a(key))===H.active(a(k)) && positions[seat].test(a(key).pos));
      assert.equal(delta(k),Math.min(...eligible.map(delta)),JSON.stringify({round,seat,k,target}));
    });
    const locked=row.slice();
    if (round%3===0) assert.ok(M.choose(null));
    else if (round%3===1) assert.ok(M.choose(r.pack[i%3],i%3));
    else {
      const lowest = r.team.map(k=>a(k).ovr).indexOf(Math.min(...r.team.map(k=>a(k).ovr)));
      assert.ok(M.choose([...r.pack].sort((x,y)=>a(y).ovr-a(x).ovr)[0],lowest));
    }
    assert.deepEqual(r.rivals[i],locked,'已过关阵容不变');
  }
  assert.equal(M.begin(),null);
  assert.equal(M.begin(true).other.name,'传奇明星队');
  assert.ok(M.finish(1,[7,12],true).exhibition);
  assert.equal(M.begin(true),null);
  previous=r.rivals;
  assert.ok(M.reset());
}
assert.equal(currentCards+historicalCards,8100);
for (const [kind,counts] of Object.entries(patterns)) {
  const packs=kind==='draft'?900:1800;
  assert.equal(counts.reduce((a,b)=>a+b),packs);
  // 每种单现役排列占 3/16，双现役占 2/16，三现役占 1/16。
  assert.equal(counts[0],0);
  for(let i=1;i<8;i++){
    const p=[0,3,3,2,3,2,2,1][i]/16;
    assert.ok(Math.abs(counts[i]-packs*p)<4*Math.sqrt(packs*p*(1-p)),kind+' '+counts);
  }
}
assert(nonLegend>0);
console.log({currentCards,historicalCards,nonLegend,patterns});
assert.ok(played.size>1300,'匹配后仍须保留对手多样性');
console.log('PASS 1500 组实际对手去除重复球员组合后',played.size);
assert.ok(exact.every(n=>n>=300*.98),'前两站各至少 98% 的对手命中降档目标 '+exact);
console.log('PASS 前两站各 300 组，精确命中',exact,'人均低于我方',margins.map(n=>n/900),'后三站 900 组逐人达标');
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

// 旧版种子 705991 的弱首发与低分预选队。保持已确定的第二站，跳过补强也要升级后三站。
const team=['shead','oliviermaxenceprosper','mwagner'];
const oldRivals=[
  ['y2026TOR_gdick','y1996TOR_hpincked01','traycejacksondavis'],
  ['y2002LAC_hmaggeco01','y2010LAC_houtlatr01','y2022LAC_hwinslju01'],
  ['y2008LAL_hcrittja01','y1997LAL_hkerseje01','laravia'],
  ['y1978KCK_hmccaran01','y1982KCK_hgrunfer01','y1973KCO_hrileyro01'],
  ['y1953PHW_hmccloja01','y2014GSW_draymond','y2010GSW_hrandoan01']
];
disk.setItem(M.key,JSON.stringify({...saved,team,rivals:oldRivals,wins:[{score:[21,18],team}]}));
assert.ok(M.sync());
assert.deepEqual([...M.opponent(M.get()).keys],oldRivals[1]);
for (let i=2;i<5;i++) {
  assert.ok(M.begin());
  assert.ok(M.finish(0,[21,18]).win);
  assert.ok(M.choose(null));
  const row=M.opponent(M.get()).keys;
  checkLate(row,i);
  assert.equal(H.logo(club(row[0])),H.logo(club(oldRivals[i][0])));
  if (i===2) {
    assert.ok(M.begin());
    assert.ok(M.finish(1,[10,21]));
    assert.ok(M.choose(M.get().pack[0],0));
    assert.deepEqual(M.opponent(M.get()).keys,row,'后三站失败补强不改变当前对手');
  }
}
console.log('PASS 旧档保留已锁定对手，后续三站保留球队并提升评分');

// 同一份完整球员库另开内存档，覆盖重抽与重载。重抽的年代不受原包约束，重载保留已发的牌。
{
  const state=new Map(), storage={getItem:k=>state.get(k)??null,setItem:(k,v)=>state.set(k,v)};
  const ph=load(storage), m=ph.manager;
  ph.managerSkills={get:()=>({redraw:true}),valid:()=>true,create:()=>null};
  const redrawn=new Set();
  let repeatedCount=false;
  for(let n=0;n<300;n++) {
    const run=m.get();
    while(run.team.length<3) assert(m.choose(run.pack[0]));
    assert(m.begin());
    assert(m.finish(0,[21,17]).win);
    const old=run.pack.slice();
    assert(m.redraw());
    assert.notEqual(mask(ph,run.pack),0,'重抽也须有现役');
    redrawn.add(mask(ph,run.pack));
    const activeCount=pack=>pack.filter(k=>ph.history.active(ph.game.ARCH[k])).length;
    if(activeCount(old)===activeCount(run.pack)) repeatedCount=true;
    assert(!run.pack.some(k=>old.includes(k)));
    assert(!m.redraw());
    if(!n) {
      const reloaded=load(storage).manager.get();
      assert.deepEqual([...reloaded.pack],[...run.pack]);
      assert.ok(!('nextMajority' in reloaded));
    }
    assert(m.reset());
  }
  assert.ok(repeatedCount);
  assert.equal(redrawn.size,7);
  console.log('PASS 300 次重抽覆盖七种含现役的排列、原包去重、重载续档');
}
