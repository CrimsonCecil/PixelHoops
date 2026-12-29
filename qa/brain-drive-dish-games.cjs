// node qa/brain-drive-dish-games.cjs 0 --profile C1.json
// 每场独立进程，经理人 21 分 AI 大脑。只认实际动作、球离手、接稳及原比赛记账。
'use strict';
function driveGame(PH,start,index,draw,probe) {
  const sets=[
    ['iverson','klay','shaq','lebron','curry','jokic'],
    ['kyrie','durant','shaq','harden','lebron','jokic'],
    ['curry','klay','draymond','luka','kyrie','gobert'],
    ['trae','kobe','giannis','lillard','jjj','bam'],
    ['nash','durant','wemby','lebron','klay','shaq'],
    ['harden','curry','giannis','kyrie','kawhi','jokic'],
    ['cade','kobe','wemby','luka','klay','giannis'],
    ['haliburton','kawhi','bam','curry','durant','lebron']
  ];
  const keys=sets[index%sets.length],seed=6013+47*index;
  const {game,T3}=PH,{G}=game,{T}=T3;
  start(keys,'auto',seed,21);
  const M=G.players,round=n=>+n.toFixed(3),depth=p=>round(game.distHoop(p));
  if(!T.brain || !T.manager || M.some((p,j)=>p.arch.key!==keys[j]))throw Error('模式或阵容错误 '+M.map(q=>q.arch.key));
  const plays=[],shots=[],passes=[],box=G.stats, fin=new Map(), links=new Map(),arms=new Map();
  let live=0, f=0;
  for(;f<96000&&G.phase!=='over';f++){
    const h=T3.holder(),a=h?.action,old=T.pass,prior=T.lastPass;
    const before=box.map(s=>[s.ast,s.fga,s.fg]);
    const pos=h&&{x:h.x,y:h.y},now=G.time;
    if(G.phase==='live')live++;
    T3.tick(1/60,{});
    if(draw)draw(f,G);
    if(probe)probe(f,h,a,fin.get(a));
    const b=h?.action;
    const previous=fin.get(a);
    if(previous && b?.type==='layup'&&a.type==='dunk'){
      previous.change=f;fin.set(b,previous);
    }else if(b && b!==a && h.hasBall && (b.type==='layup'||b.type==='dunk') && !b.alley && !b.postUnder){
      const e={f,t:round(now),id:h.id,k:b.type,v:b.v,d:depth(pos),speed:round(h.speed),stand:!!b.stand,scoop:!!b.stepScoop,planned:b.wp?.length,steps:0,why:T.brain.last?.[h.id]?.why};
      plays.push(e);fin.set(b,e);
    }
    const e=fin.get(a);
    if(e && !e.arm){
      e.steps=Math.max(e.steps,a.si||0);
      e.final=a.v;
      if(e.release==null&&(a.type==='dunk'?a.done:a.released))e.release=f;
      if(!a.inSteps && a===b && h.z>.10 && e.lift==null){e.lift=f;e.takeoff=depth(pos);}
    }
    if(e && b?.type==='airPass' && b.source===a.type && b!==a){
      Object.assign(e,{arm:f,source:b.source,fromAir:b.fromAir,inGather:b.inGather,reason:T.brain.last?.[h.id]?.why,at:depth(pos)});
      arms.set(b,e);
    }
    const P=T.pass;
    if(P&&P!==old){
      const x=arms.get(P.from.action);
      if(x&&P.air&&P.from.action.released&&G.ball.state==='pass'){
        Object.assign(x,{sent:f,to:P.to.id,z:round(P.from.z),kind:P.kind});links.set(P,x);
      }
      passes.push({f,by:P.from.id,to:P.to.id,d:depth(P.from),arm:x?.arm});
    }
    if(old&&P!==old&&links.has(old)&&old.to.hasBall&&T.lastPass?.to===old.to&&T.lastPass.from===old.from){
      const x=links.get(old);x.caught=f;x.room=round(T.lastPass.catchGap);x.catchD=depth(old.to);links.set(T.lastPass,x);
    }
    for(let i=0;i<6;i++){
      const s=box[i],r=before[i],x=links.get(prior);
      if(s.fga>r[1]){
        const own=e&&h.id===i?e:null;
        if(own)own.fga=f;
        if(x&&x.to===i){x.next=f;x.shot=G.lastShot?.name;x.contest=G.lastShot?.effectiveContest??G.lastShot?.contest;}
        shots.push({f,id:i,via:x?.sent,k:own?.k,v:own?.v});
      }
      if(s.fg>r[2]){
        const shot=shots.findLast(q=>q.id===i);if(shot)shot.made=f;
        if(x&&x.to===i)x.made=f;
      }
      if(s.ast>r[0]&&x){
        if(x.id!==i||!x.caught||prior.to.id!==x.to||box[x.to].fg<=before[x.to][2])throw Error('助攻归属不符');
        x.ast=f;
      }
    }
  }
  if(G.phase!=='over')throw Error('未完赛');
  const sum=k=>box.reduce((n,b)=>n+b[k],0);
  return {index,keys,seed,score:G.score.slice(),frames:f,live,ast:sum('ast'),tov:sum('tov'),fg:sum('fg'),fga:sum('fga'),plays,passes,shots};
}
if(typeof module==='object')module.exports={driveGame};
if(typeof require==='function'&&require.main===module){
  const {start}=require((process.env.ROOT||__dirname+'/..')+'/qa/brain-teamwork.cjs');
  console.log(JSON.stringify(driveGame(PH,start,+process.argv[2])));
}
