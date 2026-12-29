// node qa/brain-contested.cjs [--profile file] [--n 24] [--offset 0] [--mixed | --even] [--detail]
'use strict';
const {start,play,lineups}=require('./brain-teamwork.cjs');
const {game,T3}=PH, {G}=game, {T}=T3;
const option=(k,d)=>process.argv.includes(k)?Number(process.argv[process.argv.indexOf(k)+1]):d;
const size=option('--n',24),offset=option('--offset',0),detail=process.argv.includes('--detail');
const fixed=['hsloanje01','gordon','gobert','castle','hbarnes','wemby'];
const even=process.argv.includes('--even');
const mirror=[['rsheppard','randle','gobert'],['mccollum','daniels','ejiofor'],['hsloanje01','gordon','gobert'],
  ['curry','lebron','jokic'],['jgreen','markkanen','portis'],['holiday','strus','robwilliams'],
  ['haliburton','strus','jjj'],['kgeorge','hbarnes','nurkic']];
const teams=even?mirror.map(team=>team.concat(team)):
  process.argv.includes('--mixed')?[['draymond','rsheppard','randle','mccollum','daniels','ejiofor'],...lineups]:[fixed];
const sum={games:0,seconds:0,tov:0,ast:0,fg:0,fga:0,blk:0,passes:0,caught:0,shots:0,hard:0,first:0,firstHard:0,firstPass:0,firstCatch:0};
const round=x=>x==null?null:Math.round(x*100)/100;
Object.assign(sum,{cutOff:0,missed:0,tipped:0,other:0,lead:0,leadCaught:0,runCaught:0,paintOut:0,
  paintLead:0,paintRun:0,spread:0,spreadCatch:0});
const d=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const tick=T3.tick;
let index,actors,leadPass,flight;
T3.tick=function(...args){
  const last=G.lastShot,old=T.pass,h=T3.holder(),before=h?.action;
  const missed=T.missedPass,tov=G.stats.map(p=>p.tov),steals=G.stats.map(p=>p.stl);
  const speed=old&&Math.hypot(old.to.vx,old.to.vy);
  tick(...args);
  // 断线后的活球可能隔几拍才判失误。记住第一次触球，己方抢回不算丢球。
  if(old && old!==T.pass && T.missedPass===old.from && flight)flight.tip=!!G.ball.passTip;
  for(let i=0;i<tov.length;i++)if(G.stats[i].tov>tov[i]){
    const stolen=G.stats.some((p,j)=>p.stl>steals[j]);
    const cause=old?.from.id===i&&stolen?'cutOff':missed?.id===i||old?.from.id===i?'missed':'other';
    sum[cause]++;
    if(cause==='missed' && flight?.tip)sum.tipped++;
    if(detail)console.log(JSON.stringify({game:index,loss:cause,t:round(G.time),player:i,stolen,
      ...(cause!=='other'?flight:{action:before?.type,clock:round(G.shotClock)})}));
  }
  const s=G.lastShot;
  if(T.pass&&T.pass!==old){
    sum.passes++;
    const {from,to,delivery}=T.pass;
    leadPass=delivery && d(delivery,to)>.65 && Math.hypot(to.vx,to.vy)>1.5 &&
      (delivery.x-to.x)*to.vx+(delivery.y-to.y)*to.vy>0 ? T.pass : null;
    if(leadPass)sum.lead++;
    const out=game.distHoop(from)<4.5 && game.distHoop(to)>game.distHoop(from)+1.3;
    if(out){sum.paintOut++;if(leadPass)sum.paintLead++}
    const line=T.brain.last?.[from.id]?.options.find(o=>o.kind==='pass'&&o.to===to.id&&o.pass===T.pass.kind);
    flight={out,kind:T.pass.kind,air:T.pass.air,lead:!!leadPass,dist:round(d(from,to)),
      gap:round(Math.min(...G.players.filter(p=>p.tm!==to.tm).map(p=>d(p,to)))),
      space:round(line?.receiveSpace),line:round(line?.passLine),cost:round(line?.cost),
      risk:line?.riskLevel,tip:false,route:T.brain.last?.[to.id]?.route};
    if(flight.route==='spread')sum.spread++;
    if(T.pass.from.id===0)sum.firstPass++;
  }
  if(old&&old!==T.pass&&T3.holder()===old.to&&T.lastPass?.from===old.from&&T.lastPass.to===old.to){
    sum.caught++;
    if(leadPass===old){sum.leadCaught++;if(speed>1.5){sum.runCaught++;if(flight.out)sum.paintRun++}}
    if(flight.route==='spread')sum.spreadCatch++;
    if(old.from.id===0)sum.firstCatch++;
  }
  if(detail&&h?.action&&h.action!==before&&['shot','dunk','layup'].includes(h.action.type)){
    const c=T.brain.last?.[h.id],a=h.action;
    const opts=(c?.options||[]).filter(o=>!o.blocked).sort((x,y)=>y.value-x.value);
    const guards=G.players.filter(q=>q.tm!==h.tm);
    const pass=opts.find(o=>o.kind==='pass');
    const chosen=opts.find(o=>o.kind===c.kind && o.route===c.route);
    actors[h.id]={game:index,who:h.id,t:round(G.time),clock:round(G.shotClock),d:round(game.distHoop(h)),v:a.v,type:a.type,
      why:c?.why,dead:h.dribDead,run:round(h.speed),gap:round(Math.min(...guards.map(q=>d(q,h)))),
      prep:round(G.time-h.gotT),forecast:['releaseGap','likelyGap','releaseTime','closeRisk','pressureCost'].map(k=>round(chosen?.[k])),
      pass:round(pass?.value),to:pass?.to,top:opts.slice(0,3).map(o=>[o.route||o.kind,round(o.value)]),
      wp:a.wp?.map(w=>[w.x,w.y,w.T].map(round)),
      players:G.players.map(p=>[p.x,p.y,p.vx,p.vy,p.face,p.stam,p.stun,p.z].map(round))};
  }
  // 补扣准备中尚未分配正式编号，脱手掉球也没有投出。只计算引擎最终发布的出手。
  if(!s||s===last||s.who==null||s.id==null||s.dropped)return;
  const contest=s.effectiveContest??s.contest,hard=contest>.7;
  // 仍以有效干扰严格超过 70% 为复盘阈值，正式命中与出手另取赛后统计。
  if(!Number.isFinite(contest))throw Error('缺少干扰值 '+index);
  sum.shots++;sum.hard+=+hard;
  if(s.who===0){sum.first++;sum.firstHard+=+hard}
  if(detail){
    const a=actors[s.who],p=G.players[s.who],guard=G.players[s.contestBy];
    console.log(JSON.stringify({...a,game:index,who:s.who,end:round(G.time),name:s.name,by:s.contestBy,
      contest:round(contest),hard,made:s.made,pos:[round(p.x),round(p.y)],releaseGap:guard?round(d(guard,p)):null}));
    actors[s.who]=null;
  }
};
for(index=offset;index<offset+size;index++){
  actors=[];leadPass=flight=null;
  start(teams[index%teams.length],'auto',19201+index*799,11);
  if(even)for(let i=0;i<3;i++)for(const k of Object.keys(G.players[i].r)){
    const v=G.players[i].r[k];
    if(typeof v==='number' && v!==G.players[i+3].r[k])throw Error('镜像属性不一致 '+k);
  }
  const result=play(72000);
  if(result.phase!=='over')throw Error('未完赛 '+index);
  sum.games++;sum.seconds+=G.time;
  for(const p of G.stats)for(const k of ['tov','ast','fg','fga','blk'])sum[k]+=p[k];
}
sum.rate=round(60*sum.shots/sum.seconds);
console.log(JSON.stringify(sum));
