// node qa/manager-assist.cjs [每套的种子数] [战术] [首个种子]
// PH_GAME_ROOT 可指向基线版本。用真实的助攻记录，接球间距只衡量空间。
const assert = require('node:assert/strict');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
if (process.argv[2] !== '--game') {
  const count = Number(process.argv[2] || 4), first = Number(process.argv[4] || 101);
  const extended=!!process.env.PH_FLOW;
  const plans = process.argv[3] ? [process.argv[3]] : extended ? ['auto','pick','cut','iso','paint'] : ['auto','pick','cut'];
  const lineups = extended ? [0,1,2,3] : [0,1];
  // game.seed 会将低位置 1。只用奇数，每场独立加载引擎，调换运行顺序也可复现。
  assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(first) &&
    first > 0 && first % 2 === 1 && first+2*(count-1) <= 0x7fffffff);
  for (const plan of plans) for (let i=0; i<count; i++) for (const squad of lineups) {
    execFileSync(process.execPath,[__filename,'--game',plan,String(first+2*i),String(squad)],{stdio:'inherit'});
  }
  return;
}
const root = process.env.PH_GAME_ROOT || path.resolve(__dirname, '..');
global.window = global;
let seed = 83;
Math.random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
const store = new Map();
global.localStorage = { getItem:k=>store.get(k) ?? null, setItem:(k,v)=>store.set(k,v) };
for (const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) {
  require(path.join(root, 'js', n+'.js'));
}
const {manager:m, game, T3:t} = PH, g = game.G;
for (let i=0; i<3; i++) m.choose(m.get().pack[0]);
const squads = [
  ['draymond','rsheppard','diabate','dmitchell','hauser','missi'],
  ['reggiemiller','jdub','mutombo',...m.stages[4].keys],
  ['shaq','curry','kawhi','jokic','kyrie','lebron'],
  ['nash','durant','giannis','curry','kawhi','shaq']
];
function play(attack, start, squad) {
  assert.ok(m.plan({core:0,attack,defense:'auto'}));
  const {config,bench} = m.begin();
  seed = start;
  game.seed(seed);
  const slots = squads[squad].map(arch=>({arch,role:'cpu'}));
  t.start({...config,replay:false,slots},bench);
  const row = {attack,start,squad,catch:0,reverse:0,rim:0,open:0,live:0,chains:0,quick:0,intercept:0};
  const flow = process.env.PH_FLOW && require('./manager-flow.cjs')(PH,row);
  let prev, last, streak=0, attempted;
  for (let f=0; f<60*1200 && g.phase!=='over'; f++) {
    const pass = t.T.pass;
    t.tick(1/60,{});
    if (flow) flow.frame(f);
    if (pass?.from.tm===0 && t.T.pass!==pass && t.holder()?.tm===1) row.intercept++;
    const r = t.T.lastPass;
    if (g.phase!=='live' || g.off!==0) prev = null;
    else {
      row.live++;
      if (r && last!==r && r.from.tm===0) {
        row.catch++;
        // A→B→A 可能是二过一，另外统计连续三传以上的往返。
        if (prev && prev.to===r.from && prev.from===r.to) {
          row.reverse++;
          if (++streak>=2) row.chains++;
        } else streak=0;
        if (game.distHoop(r.to)<3.5) row.rim++;
        if (r.catchGap>=2) row.open++;
        prev = r;
      }
      if (r && attempted!==r && r.shotAt!=null && r.shotAt-r.at<=1 && ['shot','dunk','layup'].includes(r.to.action?.type)) {
        attempted=r;
        row.quick++;
      }
      if (!r && !t.T.pass) prev = null;
    }
    last = r;
  }
  assert.equal(g.phase,'over');
  row.live = Math.round(row.live/60);
  row.points = g.score[0];
  row.allowed = g.score[1];
  for (const key of ['ast','fg','fga','tpa','tov']) {
    row[key] = g.stats.slice(0,3).reduce((s,p)=>s+p[key],0);
  }
  assert.ok(row.ast<=row.fg && row.fg<=row.fga);
  if (flow) flow.end();
  console.log(JSON.stringify(row));
  t.stop();
  m.cancel();
}
play(process.argv[3],Number(process.argv[4]),Number(process.argv[5]));
