// node qa/shot-dish-games.cjs --profile C1.json [--offset 0] [--n 8] [--mode 3]
'use strict';
const arg=(k,v)=>process.argv.includes(k)?Number(process.argv[process.argv.indexOf(k)+1]):v;
const offset=arg('--offset',0), size=arg('--n',1);
const {start,lineups}=require('./brain-teamwork.cjs');
const five=arg('--mode',3)===5;
if(five){ PH.input={endTick(){},read5:()=>({})}; require('../js/team5.js'); }
const {game,T3,T5}=PH,{G}=game;
const teams=[...lineups,['draymond','rsheppard','randle','mccollum','daniels','ejiofor'],
  ['hsloanje01','gordon','gobert','castle','hbarnes','wemby'],
  ['kyrie','durant','shaq','harden','lebron','jokic'],
  ['curry','klay','draymond','luka','kyrie','gobert'],
  ['trae','kobe','giannis','lillard','jjj','bam']];
function run(i) {
  const keys=teams[i%teams.length],seed=19201+i*799;
  if(five){
    const [home,away]=[['LAL','ORL'],['BOS','GSW'],['DEN','DAL'],['PHI','MIL']][i%4];
    T5.stop(); game.seed(seed); T5.start({home,away,human:-1,qlen:300,diff:1});
  }else start(keys,'auto',seed,21);
  const T=five?T5.T:T3.T;
  const v={i,starts:0,arm:0,shown:0,sent:0,caught:0,three:0,tp:0,tov:0,shots:0,fg:0,by:[],type:{}};
  const shots=new Set(),passes=new Set(),arms=new Set();
  for(let n=0;n<150000&&!(five?T.over:G.phase==='over');n++){
    const old=five?T.ps:T.pass;
    if(five)T5.tick(1/60);else T3.tick(1/60,{});
    const p=five?T.ps:T.pass;
    if(old&&p!==old&&passes.has(old)&&old.to.hasBall)v.caught++;
    const h=G.players[G.ball.holder],a=h?.action;
    if(a?.type==='shot'&&!a.ft&&!shots.has(a)){
      shots.add(a);v.starts++;v.type[a.v]=(v.type[a.v]||0)+1;
    }
    if(a?.type==='airPass'&&a.source==='shot'&&!arms.has(a)){
      arms.add(a);v.arm++;
    }
    if(p&&p!==old&&p.from.action?.source==='shot'&&G.ball.state==='pass'){
      passes.add(p);v.sent++;
      if(G.floats.some(f=>f.pid===p.from.id && f.text==='假投真传' && f.prominent && f.t<.1))v.shown++;
      v.by.push([p.from.arch.key,p.to.arch.key]);
    }
  }
  if(!(five?T.over:G.phase==='over'))throw Error('unfinished '+i);
  const stats=five ? G.stats.concat(T.tm.flatMap(m=>m.ros.map(r=>r.st))) : G.stats;
  // 五人制轮换后累积到球员名单的命中数用 fgm、tpm，在场本段用 fg、tp。
  for(const s of stats){
    v.three+=s.tpa; v.tp+=s.tp??s.tpm; v.tov+=s.tov; v.shots+=s.fga; v.fg+=s.fg??s.fgm;
  }
  if(!Number.isFinite(v.tp+v.fg) || v.tp>v.three || v.fg>v.shots)throw Error('invalid shot count '+JSON.stringify(v));
  v.time=Math.round(five?T.time:G.time);
  if(v.shown!==v.sent || v.caught>v.sent)throw Error('invalid pass count '+JSON.stringify(v));
  console.log(JSON.stringify(v));
}
for(let i=offset;i<offset+size;i++)run(i);
