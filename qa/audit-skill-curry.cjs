// node qa/audit-skill-curry.cjs /tmp/curry 24 4
// Each pair alternates sides. Model the old defect, correct counting, and a separate two-point miss experiment.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
const out=path.resolve(process.argv[2]||'curry-trial'),pairs=+(process.argv[3]||24),jobs=+(process.argv[4]||4);
const variants=['before','count','forgive'];
const pool='booker bam herb bridges kessler ingram white sga dosunmu kat draymond sengun'.split(' ');
function run(){
  const {sources,indices}=workerData;
  const modules=Object.entries(sources).map(([k,source])=>{
    if(k==='game'){
      // Reconstruct the old team-scoring defect only in the 'before' branch.
      const teamCall='    consumeShotSkill(pl, pts);';
      assert.equal(source.split(teamCall).length,2);
      source=source.replace(teamCall,"    if (PH.mode === 'before') G.ball.lastSk = null; else consumeShotSkill(pl, pts);");
      assert(source.includes('cold(s.shooter);'));
      source=source.replace('cold(s.shooter);',"cold(s.shooter, PH.mode === 'forgive' && G.mode === 't3' && s.pts === 2 && G.players[s.shooter].arch.key === 'curry');");
    }
    return new Function('window','PH','Math',source);
  });
  function match(pair,side,mode){
    const i=14+Array.from('curry').reduce((n,c)=>n+c.charCodeAt(0),0);
    const mix=Array.from({length:5},(_,j)=>pool[(i+pair*7+j*5)%pool.length]);
    const own=mix.slice(0,2);own.splice(pair%3,0,'curry');
    const players=side?mix.slice(2).concat(own):own.concat(mix.slice(2));
    const seed=7007+i*397+pair*87;
    const w={PH:{mode}, performance, setTimeout(){},clearTimeout(){},addEventListener(){}};
    w.window=w;
    const math=Object.create(Math);
    let z=seed;
    math.random=()=>((z=(Math.imul(z,1664525)+1013904223)>>>0)/4294967296);
    for(const f of modules)f(w,w.PH,math);
    const {game:g,T3}=w.PH,{G}=g;
    g.seed(seed);T3.start({target:11,diff:1,clock:24,replay:false,local:-1,slots:players.map(arch=>({arch,role:'cpu'}))});
    G.vopt.replay=false;g.introEnd();
    const id=players.indexOf('curry'),p=G.players[id];
    let charged=false,max=0,ready=false;
    for(let f=0;f<24000&&G.state!=='over'&&G.phase!=='over'&&G.winner<0;f++){
      T3.tick(1/60,{});
      max=Math.max(max,p.sk.streak);
      charged ||= p.sk.streak>0;
      ready ||= p.sk.ready;
    }
    assert([0,1].includes(G.winner));
    const {sk,tp,tpa,pts}=G.stats[id];
    if(mode==='before')assert(!charged&&!sk);
    if(mode!=='before')assert.equal(charged,tp>0);
    assert(!sk||ready);
    return {mode,pair,side,seed,players,charged,max,ready,sk,tp,tpa,pts,score:G.score,winner:G.winner};
  }
  for(const pair of indices)parentPort.postMessage([0,1].flatMap(side=>variants.map(mode=>match(pair,side,mode))));
}
if(!isMainThread)run();
else {
  const names=['tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5','team5'];
  const sources=Object.fromEntries(names.map(k=>[k,fs.readFileSync(path.join(__dirname,'../js/'+k+'.js'),'utf8')]));
  fs.mkdirSync(out,{recursive:true});
  const dest=path.join(out,'curry-trials.jsonl');
  fs.writeFileSync(dest,'');
  const rows=[];
  Promise.all(Array.from({length:jobs},(_,i)=>new Promise((resolve,reject)=>{
    const indices=Array.from({length:pairs},(_,j)=>j).filter(j=>j%jobs===i);
    new Worker(__filename,{workerData:{sources,indices}}).on('message',batch=>{
      fs.appendFileSync(dest,batch.map(x=>JSON.stringify(x)).join('\n')+'\n');
      rows.push(...batch);
    }).on('error',reject).on('exit',code=>code===0?resolve():reject(new Error('worker '+code)));
  }))).then(()=>{
    assert.equal(rows.length,pairs*6);
    for(const mode of variants){
      const s=rows.filter(x=>x.mode===mode);
      const add=f=>s.reduce((n,x)=>n+Number(f(x)),0);
      console.log({mode,games:s.length,first:add(x=>x.charged),ready:add(x=>x.ready),casts:add(x=>x.sk),seen:add(x=>x.sk>0),wins:add(x=>x.winner===x.side)});
    }
  }).catch(e=>{console.error(e);process.exitCode=1});
}
