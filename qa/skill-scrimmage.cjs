// 真实电脑对局，固定随机数与换边。不要用禁用技能的 demo，也不预置必杀蓄力。
// node qa/skill-scrimmage.cjs 12 > samples.jsonl
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[3] || path.join(__dirname, '..'), 'js');
const window = { PH:{}, performance, setTimeout() {}, clearTimeout() {}, addEventListener() {} };
window.window = window;
for(const name of ['tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5','team5']) {
  new Function('window','PH',fs.readFileSync(path.join(root,name+'.js'),'utf8'))(window,window.PH);
}
const {game:g,T3}=window.PH,{G,ARCH}=g;
const legends=g.ROSTER.filter(k=>ARCH[k].team==='LEG'&&ARCH[k].skill&&ARCH[k].skill.type!=='legacy').sort();

function match(players,seed,tm){
  T3.stop();g.seed(seed);const opts={target:11,diff:1,clock:24,replay:false};
  if(tm) T3.start({...opts,local:-1,slots:players.map(arch=>({arch,role:'cpu'}))});
  else {
    g.newGame({...opts,mode:'cpu',arch0:players[0],arch1:players[1]});
    for (const p of G.players)p.ctrl='cpu';
  }
  G.vopt.replay=false;g.introEnd();
  for(let i=0;i<24000 && G.state!=='over' && G.phase!=='over' && G.winner<0;i++) {
    if(tm)T3.tick(1/60,{});else g.tick(1/60);
  }
  const stats=G.stats.map(({sk,fga,fg,tpa,tp,reb,blk,dunk,ast,stl,tov})=>({sk,fga,fg,tpa,tp,reb,blk,dunk,ast,stl,tov}));
  console.log(JSON.stringify({players,seed,tm,score:G.score,winner:G.winner,sec:+G.time.toFixed(1),stats}));
}
const pool=['booker','bam','herb','bridges','kessler','ingram','white','sga','dosunmu','kat','draymond','sengun'].map(k=>ARCH[k]?k:'bam');
const runs=Number(process.argv[2]||2);
for(let n=0;n<runs;n++)for(let i=0;i<legends.length;i++) {
  const k=legends[i], pair=n>>1,arr=Array.from({length:5},(_,j)=>pool[(i+pair*3+5*j)%pool.length]);
  const seed=7007+i*397+pair*87;
  if(k!=='nash')match(n%2?[arr[0],k]:[k,arr[0]],seed,false);
  const own=arr.slice(0,2);own.splice(pair%3,0,k);
  match(n%2?[...arr.slice(2),...own]:[...own,...arr.slice(2)],seed,true);
}
