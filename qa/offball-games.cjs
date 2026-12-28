// node qa/offball-games.cjs [--root 旧引擎目录] [--profile C1.json] [--seed 19201] [--compare baseline.json]
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const arg = k => process.argv.includes(k) ? process.argv[process.argv.indexOf(k)+1] : null;
const {start,lineups} = require(path.resolve(arg('--root') || __dirname+'/..','qa/brain-teamwork.cjs'));
const {game:g,T3} = PH, {G,t5:{HOOP:H}} = g;
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
function segment(a,b,p) {
  const x=b.x-a.x,y=b.y-a.y;
  const t=Math.min(1, Math.max(0, ((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)));
  return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y);
}
// 只用实际位置计数。盯住同一持球人和接球人，连续 18 帧可传，必须由不空到空且本人移动了至少 0.8 米。
function game(keys,seed){
  start(keys,'auto',seed,11);
  const r={live:0,poss:0,frames:0,open:0,created:0,crowd:0,clog:0,flips:0,passes:0,caught:0};
  let prev,states=[],off=-1;
  for(let f=0;f<72000 && G.phase!=='over';f++){
    const pass=T3.T.pass;
    T3.tick(1/60,{});
    if(!pass && T3.T.pass)r.passes++;
    if(pass && !T3.T.pass && pass.to.hasBall)r.caught++;
    if(G.phase!=='live'){prev=null;off=-1;continue;}
    r.live++;
    if(G.off!==off){r.poss++;off=G.off;}
    const h=T3.holder();
    if(!h || G.needClear || h.action){prev=null;continue;}
    if(prev!==h)states=[];
    prev=h;
    const defs=G.players.filter(p=>p.tm!==h.tm&&!p.off);
    const mates=G.players.filter(p=>p.tm===h.tm&&!p.off);
    for(const p of mates)if(p!==h){
      const s=states[p.id]??={n:0,rev:-100};
      const d=dist(p,h), depth=dist(p,H);
      const close=mates.some(m=>m!==p && dist(m,p)<1.65);
      const clog=dist(h,H)>3 && segment(h,H,p)<1.25;
      const open=!close && !clog && d>2.25 && d<10 && depth<7.65 &&
        (depth<3 || g.isThree(p.x,p.y) && p.r.three>=.67 || depth<5.8 && p.r.mid>=.7) &&
        defs.every(q=>dist(q,p)>1.9 && segment(h,p,q)>.75);
      r.frames++;r.crowd+=+close;r.clog+=+clog;r.open+=+open;
      if(!open){if(!s.start||s.n>=18)s.start={x:p.x,y:p.y};s.n=0;}
      else if(++s.n===18 && s.start && dist(p,s.start)>=.8)r.created++;
      if(f%12===0){
        const dir=Math.atan2(p.vy,p.vx), moving=Math.hypot(p.vx,p.vy)>1.6;
        if(moving&&s.moving&&Math.cos(dir-s.dir)<-.55){
          if(f-s.rev<=36)r.flips++;
          s.rev=f;
        }
        s.dir=dir;s.moving=moving;
      }
    }
  }
  assert.equal(G.phase,'over');
  for(const key of ['fg','fga','tp','tpa','ina','blk','tov'])r[key]=G.stats.reduce((a,s)=>a+s[key],0);
  return {keys,seed,score:[...G.score],r};
}
const sets=[['rsheppard','draymond','gobert','mccollum','daniels','ejiofor'],...lineups];
const seed=Number(arg('--seed')??19201);
// 两批各自在新进程重建场次。也可用 --join 合并两份独立报告，复验同一组阈值。
const games=arg('--join') ? arg('--join').split(',').flatMap(file=>
  JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')).games
) : Array.from({length:8},(_,i)=>game(sets[i%4],seed+i*799));
assert(games.length && new Set(games.map(g=>g.seed)).size===games.length,'不能重复计入同一场');
const total=games.reduce((a,{r})=>{for(const k in r)a[k]=(a[k]||0)+r[k];return a;},{});
const byMin=k=>total[k]*3600/total.live, pct=k=>100*total[k]/total.frames;
const metrics={created:byMin('created'),open:pct('open'),crowd:pct('crowd'),clog:pct('clog'),
  flips:byMin('flips'),tov:100*total.tov/total.poss,passes:byMin('passes'),caught:byMin('caught'),shots:byMin('fga')};
console.log(JSON.stringify({games,total,metrics}));
if(arg('--compare')){
  const {games:old,metrics:b}=JSON.parse(fs.readFileSync(arg('--compare'),'utf8').replace(/^\uFEFF/,''));
  assert.deepEqual(games.map(({keys,seed})=>[keys,seed]),old.map(({keys,seed})=>[keys,seed]));
  assert(metrics.created>=1.1*b.created,'新增持续空位/分钟至少提升 10%');
  assert(metrics.open>=b.open,'可传空位时间占比不能下降');
  for(const k of ['crowd','clog'])assert(metrics[k]<=b[k]+.5,k+' 占比最多增加 0.5 个百分点');
  assert(metrics.flips<=b.flips+.2,'每分钟反复急转最多增加 0.2 次');
  assert(metrics.tov<=b.tov+1,'每百回合失误最多增加 1 次');
}
