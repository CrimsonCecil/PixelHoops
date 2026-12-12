// Same active supporting casts and opponents, alternating sides and ball handler slots.
// Every match starts with fresh module state, including team AI memory. JSONL, one player/game per line.
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(process.argv[3] || path.join(__dirname,'..'), 'js');
const modules = ['tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5','team5'].map(name =>
  new Function('window','PH','Math',fs.readFileSync(path.join(root, name+'.js'), 'utf8')));
function load(seed) {
  const w = { PH:{}, performance, setTimeout(){}, clearTimeout(){}, addEventListener(){} };
  w.window=w;
  const math=Object.create(Math);
  let z=seed;
  math.random=()=>((z=(Math.imul(z,1664525)+1013904223)>>>0)/4294967296);
  for(const run of modules) run(w,w.PH,math);
  w.PH.game.seed(seed);
  return w.PH;
}
const {ARCH,ROSTER}=load(1).game;
const pool='booker bam herb bridges kessler ingram white sga dosunmu kat draymond sengun'.split(' ');
const original='barkley bwallace carter ginobili iverson kobe mutombo nash rallen rip rodman shaq tmac yao'.split(' ');
const keys=process.env.PH_KEYS ? process.env.PH_KEYS.split(',') :
  original.concat(ROSTER.filter(k=>ARCH[k].team==='LEG' && !original.includes(k)).sort());
const games=Number(process.argv[2]||16);
if (!Number.isInteger(games) || games < 1) throw Error('games must be positive');
if (games>64) {
  for(let offset=0;offset<games;offset+=64) {
    const args=process.argv.slice(1);
    args[1]=String(Math.min(64,games-offset));
    const start=Number(process.env.PH_OFFSET||0)+offset/2;
    require('node:child_process').execFileSync(process.execPath,args,{stdio:'inherit',env:{...process.env,PH_OFFSET:String(start)}});
  }
  process.exit(0);
}
if (keys.length*games>64) {
  // Avoid retaining all engine closures while V8 optimizes a long series.
  const size=Math.max(1,Math.floor(64/games));
  if (keys.length>1) {
    for (let i=0;i<keys.length;i+=size) require('node:child_process').execFileSync(process.execPath,process.argv.slice(1),
      {stdio:'inherit',env:{...process.env,PH_KEYS:keys.slice(i,i+size).join(',')}});
    process.exit(0);
  }
}
for (let n=0;n<games;n++) for(const key of keys) {
  if (!ARCH[key]) throw Error(key);
  const i=original.includes(key) ? original.indexOf(key) : 14 + Array.from(key).reduce((v,c)=>v+c.charCodeAt(0),0);
  const pair=(n>>1)+Number(process.env.PH_OFFSET||0), side=n%2;
  const mix=Array.from({length:5},(_,j)=>pool[(i+pair*7+j*5)%pool.length]);
  const own=mix.slice(0,2);own.splice(pair%3,0,key);
  const players=side ? mix.slice(2).concat(own) : own.concat(mix.slice(2));
  const seed=7007+i*397+pair*87;
  const {game:g,T3}=load(seed), {G}=g;
  T3.start({target:11,diff:1,clock:24,replay:false,local:-1,slots:players.map(arch=>({arch,role:'cpu'}))});
  G.vopt.replay=false;g.introEnd();
  if (players.some((k,id)=>G.players[id].arch.key!==k)) throw Error('roster mismatch '+key);
  const id=players.indexOf(key), labels={};
  let seen=0;
  for(let f=0;f<24000 && G.state!=='over' && G.phase!=='over' && G.winner<0;f++){
    T3.tick(1/60,{});
    if (G.stats[id].sk>seen) {
      const label=G.players[id].sk.lastLabel || (G.cutin?.pid===id && G.cutin.skill) || 'unknown';
      labels[label]=(labels[label]||0)+1;
      seen++;
    }
  }
  const {sk,fga,fg,ast,reb,blk,stl,tov}=G.stats[id];
  if (seen!==sk || G.winner<0) throw Error('unfinished or uncounted game '+key+' '+seed);
  console.log(JSON.stringify({key,n:pair*2+side,seed,side,players,score:G.score,winner:G.winner,sk,labels,
    fga,fg,ast,reb,blk,stl,tov,sec:Math.round(G.time)}));
}
