// node qa/brain-screen-frequency.cjs --profile C1.json --verify [--root <checkout>] [--detail]
// 固定阵容、开局种子与目标分数。每场使用独立进程，避免上场的教练和轮换残留。
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {execFile} = require('node:child_process');
const get = (k,fallback) => process.argv.includes(k) ? process.argv[process.argv.indexOf(k)+1] : fallback;
const root = path.resolve(get('--root',path.join(__dirname,'..')));
const lineups = process.argv.includes('--mixed') ? [
  ['jgreen','markkanen','portis','kgeorge','jjj','nurkic'],
  ['holiday','strus','robwilliams','kawhi','klay','wemby'],
  ['iverson','klay','shaq','lebron','curry','jokic'],
  ['harper','holiday','robwilliams','giddey','cwilson','jalensmith'],
  ['ajay','kuminga','porzingis','mccollum','daniels','ejiofor'],
  ['harden','peterson','jjj','curry','markkanen','gafford']
] : [
  ['haliburton','klay','gobert','kgeorge','strus','nurkic'],
  ['curry','jgreen','markkanen','holiday','lebron','robwilliams'],
  ['nash','portis','porzingis','kgeorge','klay','jjj'],
  ['holiday','strus','robwilliams','lebron','curry','jokic'],
  ['kgeorge','strus','jgreen','holiday','klay','kuminga'],
  ['jgreen','klay','portis','nash','holiday','markkanen']
];
function test(index) {
  const { start } = require(path.join(root,'qa/brain-teamwork.cjs'));
  const {game,T3}=PH, {T}=T3, {G,t5:A}=game, H=A.HOOP;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const attack=index%12<6?'auto':'pick', keys=lineups[index%6], seed=6013+index*47;
  start(keys,attack,seed,21);
  const r={index,attack,calls:0,approach:0,near:0,contact:0,dho:0,early:0,roll:0,pop:0,caught:0,visible:0,
    home:0,away:0,open:0};
  const seen=new Set(), hits=new Set(), paths=new Map(), moves=[];
  let last;
  for(let f=0;f<60*640&&G.phase!=='over';f++){
    const h=T3.holder(),time=G.time,at=T.acquired,wasLive=G.phase==='live'&&!G.needClear;
    T3.tick(1/60,{});
    if(G.time===time)continue;
    const P=T.pick;
    if(P?.contact&&!hits.has(P)){
      hits.add(P);
      if(!P.offball&&P.contact.target===h)r[P.handoff?'dho':'contact']++;
    }
    const c=T.brain.last;
    // 叫挡、上前做挡、身体接触各自计数。跨球权的战术帧号可能重复。
    if(wasLive&&h&&c&&c!==last){
      const handler=c[h.id],link=handler?.link;
      const id=link&&[h.id,at,link.start].join('/');
      if(link&&!link.exchange&&!seen.has(id)){seen.add(id);r.calls++}
      for(const p of G.players){
        const s=c[p.id];
        if(s?.forPlayer!==h.id||p.tm!==h.tm)continue;
        if(s.route==='ballScreen'&&s.kind==='move'){
          let a=paths.get(p);
          if(!a||a.h!==h||a.at!==at||f-a.end>1){
            a={h,at,beg:f,x:p.x,y:p.y};paths.set(p,a);
          }
          a.end=f;
          if(!a.tried&&dist(p,a)>.55){r.approach++;a.tried=true}
          if(!a.near&&a.tried&&dist(p,h)<3.35&&dist(p,G.players[s.mark])<2.75){r.near++;a.near=true}
        }
        if(s.early){
          const path=paths.get(p);r.early++;
          const a=path?.h===h&&path.at===at&&path.end===f-1&&path;
          paths.delete(p);
          const ev={f,who:keys[p.id],player:p.id,owner:h.id,kind:s.route,why:s.why,approach:a?dist(p,a):0,frames:a?f-a.beg:0,
            x:p.x,y:p.y,target:s.target,room:dist(p,H),progress:0,team:p.tm,gap:0};
          if(p.screen3||P?.s===p&&P?.hit)throw Error('提前拆开时发生掩护接触');
          moves.push(ev);
        }
      }
    }
    last=c;
    for(const e of moves){
      if(e.done)continue;
      const p=G.players[e.player];
      if(f-e.f>72||G.phase!=='live'||G.off!==e.team||T.pass&&T.pass.to!==p||
        !p.hasBall&&!G.players[e.owner].hasBall&&!T.pass||
        !p.hasBall&&!T.pass&&c?.[e.player]?.route!==e.kind&&c?.[e.player]?.kind!=='wait'){e.done=true;continue}
      // 只算本人从拆开点向篮筐或该弧外接应点的净推进。传给别人、改跑其他路线就停止。
      e.progress=Math.max(e.progress,e.kind==='roll'?e.room-dist(p,H):dist(e,e.target)-dist(p,e.target));
      if(e.progress>=.8)e.gap=Math.max(e.gap,Math.min(...G.players.filter(q=>q.tm!==p.tm&&!q.off).map(q=>dist(q,p))));
      if(p.hasBall){e.caught=true;e.done=true}
    }
  }
  for(const e of moves){
    if(e.approach>=.55&&e.progress>=.8){
      r.visible++;r[e.kind]++;r[e.team?'away':'home']++;
      if(e.caught)r.caught++;
      if(e.gap>=1.8)r.open++;
    }
  }
  if(G.phase!=='over')throw Error('比赛未完场 '+index);
  r.score=G.score.join('-');r.events=moves;
  return r;
}
if (process.argv.includes('--one')) console.log(JSON.stringify(test(+get('--one'))));
else {
  const count=+get('--games',24), offset=+get('--offset',0), games=[];
  const jobs=+get('--jobs',4);
  assert(Number.isSafeInteger(count)&&count>0&&Number.isSafeInteger(offset)&&offset>=0&&
    Number.isSafeInteger(jobs)&&jobs>0&&Number.isSafeInteger(offset+count),'请指定有效的场次、起始编号和并发数');
  const verify=process.argv.includes('--verify');
  if(verify)assert(count>=24&&count%12===0,'验收需要至少两轮相同阵容、不同种子的完整比赛');
  let next=offset;
  async function worker(){
    while(next<offset+count){
      const i=next++;
      const data=await new Promise((resolve,reject)=>execFile(process.execPath,[__filename,...process.argv.slice(2),'--one',String(i)],
        (err,out)=>err?reject(err):resolve(JSON.parse(out))));
      games.push(data);
      const {events,...brief}=data;
      console.log(JSON.stringify(brief));
      if(process.argv.includes('--detail'))console.log('events',i,events.map(e=>[e.who,e.kind,+e.approach.toFixed(2),+e.progress.toFixed(2),e.why]));
    }
  }
  Promise.all(Array.from({length:Math.min(jobs,count)},worker)).then(()=>{
    assert.equal(games.length,count);
    games.sort((a,b)=>a.index-b.index);
    const out=get('--out');if(out)require('node:fs').writeFileSync(out,JSON.stringify(games));
    for(const k of ['auto','pick','all']){
      const part=games.filter(q=>k==='all'||q.attack===k);
      if(!part.length)continue;
      const totals={};
      for(const key of Object.keys(part[0]))if(typeof part[0][key]==='number'&&key!=='index')totals[key]=part.reduce((s,q)=>s+q[key],0);
      const reached=part.filter(q=>q.visible>=2).length;
      console.log(k,JSON.stringify(totals),part.map(q=>q.visible),'至少两次',reached,'/',part.length);
      if(verify){
        assert(totals.visible>=part.length*(k==='all'?2.5:2),k+' 每场可见假挡数不足');
        assert(totals.contact>=part.length*2 && totals.approach>=part.length*6,k+' 普通挡拆太少');
        assert(totals.roll && totals.pop && totals.home && totals.away,k+' 必须保留两种方向，双方都能发动');
        if(k==='auto'||k==='all')
          assert(reached>=part.length*.75,'至少四分之三的比赛应出现两次以上');
        if(k==='all'){
          assert(totals.contact>totals.visible && totals.dho && totals.caught,'仍需有实挡、手递手和假挡接稳');
        }
      }
    }
  }).catch(error=>{console.error(error);process.exitCode=1});
}
