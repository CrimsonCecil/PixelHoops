// node qa/manager-roll-stats.cjs 10 [配置.json]，每组阵容十场，共 60 场。PH_GAME_ROOT 可指向对照版本。
// 同一阵容独立加载。统计双方实际启动的传球，不把空接意愿、候选数或顺下次数当作传球数。
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFile } = require('node:child_process');
const squads = [
  ['jerome','jbrown','wilt','magicjohnson','jordan','shaq'],
  ['nash','durant','giannis','curry','kawhi','shaq'],
  ['trae','edwards','duren','booker','kawhi','ad'],
  ['iverson','carter','shaq','magicjohnson','jordan','wilt'],
  ['curry','jbrown','bwallace','trae','zion','duren'],
  ['herro','kawhi','mutombo','dmitchell','hauser','missi']
];
const n = Number(process.argv[2] || 2), profile = process.argv[3], index = process.argv[4];
assert(Number.isInteger(n) && n > 0 && n <= 100);
if (index == null) {
  const run = require('node:util').promisify(execFile);
  Promise.all(squads.map((_,i) => run(process.execPath,[__filename,String(n),profile || '',String(i)])))
    .then(rows => {
      const games = rows.flatMap(r=>JSON.parse(r.stdout));
      const total = k => games.reduce((sum,g)=>sum+g[k],0);
      const passes = games.flatMap(g=>g.passes);
      const count = list => {
        const kinds = {};
        for (const p of list) kinds[p.kind] = (kinds[p.kind] || 0) + 1;
        return { attempts:list.length, kinds, caught:list.filter(p=>p.caught).length };
      };
      console.log(JSON.stringify({games:games.length, all:total('all'), alley:total('alley'),
        rolls:total('rolls'), feeds:count(passes), afterHandoff:count(passes.filter(p=>p.handoff)),
        byAbility:Object.fromEntries(['low','mid','high'].map(level=>[level,count(passes.filter(p=>p.level===level))]))},null,2));
    }).catch(e=>{console.error(e);process.exitCode=1;});
  return;
}
const root = process.env.PH_GAME_ROOT || path.resolve(__dirname,'..');
global.window=global;
let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for (const file of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation'])
  require(path.join(root,'js',file+'.js'));
const {manager:m,game,T3} = PH, {T}=T3, {G}=game;
for (let i=0;i<3;i++) m.choose(m.get().pack[0]);
if (profile) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(profile,'utf8')));

function play(i) {
  const attack = i%2 ? 'auto' : 'pick';
  assert(m.plan({core:0,attack,defense:'auto'}));
  const {config,bench}=m.begin();
  game.seed(seed=101+2*(i+Number(index)*100));
  const slots = squads[index].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,replay:false,slots},bench);
  const row = {all:0,alley:0,rolls:0,passes:[]};
  let previous, pass, pending;
  for (let f=0; f<60*1200 && G.phase!=='over'; f++) {
    T3.tick(1/60,{});
    const P=T.pick, Q=T.pass, L=T.lastPass;
    if (P?.phase==='roll' && !P.pop && P!==previous) { row.rolls++; previous=P; }
    if (pending && !Q) {
      pending.caught = L?.from===pass.from && L.to===pass.to;
      pending=null;
    }
    if (Q && Q!==pass) {
      pass=Q; row.all++;
      if (Q.kind==='alley') row.alley++;
      if (P?.phase==='roll' && !P.pop && P.h===Q.from && P.s===Q.to) {
        // 按原始传球能力分组，避免按防守压力将同一传手分到不同档。
        const {vision,accuracy,passIQ}=Q.from.tendency;
        const grade=0.5*accuracy + 0.3*passIQ + 0.2*vision;
        const level=grade>=.85?'high':grade<=.75?'low':'mid';
        pending={kind:Q.kind,handoff:!!P.handoff,caught:false,level};
        row.passes.push(pending);
      }
    }
  }
  assert.equal(G.phase,'over');
  T3.stop(); m.cancel();
  return row;
}
console.log(JSON.stringify(Array.from({length:n},(_,i)=>play(i))));
