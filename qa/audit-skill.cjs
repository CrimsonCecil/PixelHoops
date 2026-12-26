// CPU 3v3 paired trial. Node 22. node qa/audit-skill.cjs /path/to/results 3 4
// Set PH_REV=2d3db1c for the archived engine. PH_REPORT=1 generates the report using existing samples.
// PH_TRACE=1 PH_KEYS=curry,lebron replays those existing on-trials with read-only observations.
// PH_LIVE_ROSTER=1 adds the working roster to a pinned report, verifying changes to trial players.
// PH_COMPARE=<hash> adds a second run's matching first pairing. A current-version test can use:
// node qa/audit-skill.cjs /path/to/results 1 4
// Then use its printed revision hash as PH_COMPARE when generating the pinned report.
// Repeat with PH_KEYS=kobe,nash and PH_OFFSET=3 to sample selected skills on new lineups.
'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {execFile,execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const rev=process.env.PH_REV,trace=process.env.PH_TRACE==='1';
function observe(source){
  // Evaluate only for tracing. Compare to the recorded match to catch any observer side effects.
  const hooks=[
    ["if (skOf(pl, 'curry') && pl.sk.ready && three && d >= K.skCurryD)",`
      if(PH.audit?.key===pl.arch.key){
        const s=pl.arch.skill;
        PH.audit.shots.push({v,d,three,streak:pl.sk.streak,ready:!!pl.sk.ready,
          postOk:postOk(pl),move:gTrig(pl,s,df),zone:gZone(pl,s,three,d),form:!s.v||s.v.includes(v),
          contest:skContest(pl,df)});
      }
    `],
    ["if (df.action.chase && dd < K.bChase)",`
      if(PH.audit?.key===df.arch.key){
        PH.audit.hits.push({chase:!!df.action.chase,dd,kind,chM});
      }
    `]
  ];
  for(const [line,code] of hooks){assert.equal(source.split(line).length,2);source=source.replace(line,code+line);}
  return source;
}
const names=['tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5','team5'];
const hash=crypto.createHash('sha256');
const sources={};
const modules=names.map(name=>{
  const source=process.env.PH_SNAPSHOT?fs.readFileSync(path.join(process.env.PH_SNAPSHOT,name+'.js'),'utf8'):rev
    ? execFileSync('git',['show',rev+':js/'+name+'.js'],{cwd:root,encoding:'utf8',maxBuffer:32*1024**2})
    : fs.readFileSync(path.join(root,'js',name+'.js'),'utf8');
  sources[name]=source;
  hash.update(name).update(source);
  return new Function('window','PH','Math',trace&&name==='game'?observe(source):source);
});
const revision=hash.digest('hex').slice(0,16);
if(process.env.PH_HASH)assert.equal(revision,process.env.PH_HASH,'Engine changed during audit');
const out=path.resolve(process.argv[2] || 'skill-audit');
const count=Number(process.argv[3]||3), jobs=Number(process.argv[4]||4);
const offset=Number(process.env.PH_OFFSET||0);
for(const n of [count,jobs])assert(Number.isSafeInteger(n)&&n>0);
assert(Number.isSafeInteger(offset)&&offset>=0);
function load(seed) {
  const w={ PH:{}, performance, setTimeout(){},clearTimeout(){},addEventListener(){} };
  w.window=w;
  const math=Object.create(Math);
  let z=seed;
  math.random=()=>((z=(Math.imul(z,1664525)+1013904223)>>>0)/4294967296);
  for(const run of modules)run(w,w.PH,math);
  w.PH.game.seed(seed);
  return w.PH;
}
const {game:{ARCH,ROSTER}}=load(1);
const pool='booker bam herb bridges kessler ingram white sga dosunmu kat draymond sengun'.split(' ');
const original='barkley bwallace carter ginobili iverson kobe mutombo nash rallen rip rodman shaq tmac yao'.split(' ');
const keys=process.env.PH_KEYS ? process.env.PH_KEYS.split(',') : ROSTER.filter(k=>ARCH[k].skill);
assert.equal(new Set(keys).size,keys.length);
for(const k of keys)assert(ARCH[k]?.skill,k);
function match(key,pair,side,on){
  // Preserve the old legend benchmark draws except when an active star is already in the pool.
  const i=original.includes(key)?original.indexOf(key):14+Array.from(key).reduce((v,c)=>v+c.charCodeAt(0),0);
  const mix=Array.from({length:5},(_,j)=>pool[(i+pair*7+j*5)%pool.length]).map(k=>k===key?'mobley':k);
  const own=mix.slice(0,2);own.splice(pair%3,0,key);
  const players=side?mix.slice(2).concat(own):own.concat(mix.slice(2));
  const seed=7007+i*397+pair*87;
  const ph=load(seed),{game:g,T3}=ph,{G}=g;
  if(trace)ph.audit={key,shots:[],hits:[],jumps:0,chaseJumps:0};
  T3.start({target:11,diff:1,clock:24,replay:false,local:-1,slots:players.map(arch=>({arch,role:'cpu'}))});
  G.vopt.replay=false;
  g.introEnd();
  const id=players.indexOf(key), p=G.players[id];
  assert.equal(new Set(players).size,6);
  assert.deepEqual(G.players.map(p=>p.arch.key),players);
  // Keep ratings, body, badges, identity, tendencies and normal AI. Lock only the tested player's cooldown.
  if(!on)p.sk.cd=1e6;
  let seen=0,touches=0,holds=0,held=false,ready=0;
  const labels={}, casts=[];
  for(let f=0;f<24000&&G.state!=='over'&&G.phase!=='over'&&G.winner<0;f++) {
    const prev=trace&&p.action;
    T3.tick(1/60,{});
    if(trace&&p.action!==prev&&p.action?.type==='block'){
      ph.audit.jumps++;if(p.action.chase)ph.audit.chaseJumps++;
    }
    if(G.phase==='live') {
      if(p.hasBall&&!held)touches++;
      held=p.hasBall;
      if(held)holds++;
      if(p.sk.hint==='ready')ready++;
    }
    if(G.stats[id].sk>seen){
      const label=p.sk.lastLabel || (G.cutin?.pid===id&&G.cutin.skill) || 'unknown';
      labels[label]=(labels[label]||0)+1;
      casts.push([+G.time.toFixed(2),label,p.action?.v||p.action?.type||'',p.sk.cdMax]);
      seen++;
    }
  }
  const {sk,fga,fg,ast,reb,blk,stl,tov,pts}=G.stats[id];
  assert.equal(seen,sk);
  assert(on||sk===0,'cooldown failed '+key);
  assert([0,1].includes(G.winner),'timeout '+key);
  return {revision,key,pair,side,on,seed,players,audit:ph.audit,score:G.score,winner:G.winner,sk,labels,casts,touches,
    holdSec:+(holds/60).toFixed(2),readySec:+(ready/60).toFixed(2),fga,fg,ast,reb,blk,stl,tov,pts,sec:Math.round(G.time)};
}
const dir=path.join(out,'skill-samples',revision);
fs.mkdirSync(dir,{recursive:true});
function file(key,pair){return path.join(dir,key+'-'+pair+'.jsonl');}
function target(key,pair){return trace?file(key,pair).replace('.jsonl','.trace'):file(key,pair);}
function child(tasks){
  for(const [key,pair] of tasks){
    const f=target(key,pair);
    const rows=[0,1].flatMap(side=>(trace?[true]:[true,false]).map(on=>match(key,pair,side,on)));
    if(trace){
      const old=fs.readFileSync(file(key,pair),'utf8').trim().split('\n').map(x=>JSON.parse(x)).filter(x=>x.on);
      assert.deepEqual(rows.map(({audit,...row})=>JSON.parse(JSON.stringify(row))),old);
    }
    const tmp=f+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,rows.map(a=>JSON.stringify(a)).join('\n')+'\n');
    fs.renameSync(tmp,f);
  }
}
async function run(){
  const queue=[];
  for(let pair=offset;pair<offset+count;pair++)for(const key of keys){
    if(!fs.existsSync(target(key,pair)))queue.push([key,pair]);
  }
  console.log({revision,players:keys.length,remaining:queue.length*(trace?2:4),jobs});
  // Use the source loaded by the parent, even if roster editing continues during the trial.
  const snapshot=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hoops-skill-'));
  for(const [name,source] of Object.entries(sources))fs.writeFileSync(path.join(snapshot,name+'.js'),source);
  const workers=Array.from({length:Math.min(queue.length,jobs)},async()=>{
    while(queue.length){
      const chunk=queue.splice(0,Math.min(10,Math.ceil(queue.length/jobs)));
      await new Promise((resolve,reject)=>execFile(process.execPath,[__filename,out,String(count),'1',JSON.stringify(chunk)],
        {env:{...process.env,PH_SNAPSHOT:snapshot,PH_HASH:revision}}, (err,stdout,stderr)=>err?reject(new Error(stderr+'\n'+err.message)):resolve()));
    }
  });
  const done=await Promise.allSettled(workers);
  fs.rmSync(snapshot,{recursive:true,force:true});
  for(const result of done)if(result.status==='rejected')throw result.reason;
  console.log('Complete',dir);
}
if(process.argv[5]) child(JSON.parse(process.argv[5]));
else if(process.env.PH_REPORT)require('./audit-skill-report.cjs')({PH:load(1),revision,out,file,count,offset});
else run().catch(err=>{console.error(err);process.exitCode=1});
