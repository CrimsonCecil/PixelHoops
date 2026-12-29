// node qa/brain-variety.cjs [--games 10] [--start 0] [--seed 431207] [--profile file] [--lineup mixed|ajay|stars|okc|swipe] [--plan auto|pick|iso|paint|cut] [--json]
// 经理人 3v3，逐次拿球到真实离手。只观察动作、位置和记账，不用候选或 AI 文案计数。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
function opt(key, fallback) {
  const i = args.indexOf('--'+key);
  if (i<0) return fallback;
  assert(args[i+1] && !args[i+1].startsWith('--'), '缺少参数 '+key);
  return args[i+1];
}
const sample=opt('lineup','mixed'), plan=opt('plan','auto');
assert(['mixed','ajay','stars','okc','swipe'].includes(sample),'阵容应为 mixed、ajay、stars、okc 或 swipe');
const start=+opt('start',0), count=+opt('games',10), offset=+opt('seed',431207);
assert([start,count,offset].every(Number.isSafeInteger) && start>=0 && count>0);
const root=path.resolve(opt('root',path.join(__dirname,'..')));
global.window = global;
let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require(path.join(root,'js',n+'.js'));
const {manager:m,game,T3}=PH, {G}=game, {T}=T3;
const profile=opt('profile');
if(profile) PH.TUNE.load(JSON.parse(fs.readFileSync(profile,'utf8')));
for(let i=0;i<3;i++) m.choose(m.get().pack[0]);
const teams=sample==='stars'||sample==='okc'?[
  ['kobe','sga','curry'],['trae','brunson','jokic'],['iverson','klay','shaq'],['lebron','curry','jokic'],
  ['sga','iverson','shaq'],['kawhi','luka','wemby'],['holiday','jgreen','giannis']
]:[
  ['jgreen','markkanen','portis'],['holiday','strus','robwilliams'],['iverson','klay','shaq'],['lebron','curry','jokic'],
  ['kgeorge','jjj','nurkic'],['kawhi','klay','wemby']
];
const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y), hoop=game.distHoop;
const gap=p=>Math.min(...G.players.filter(q=>q.tm!==p.tm&&!q.off).map(q=>dist(p,q)));
const round=x=>Math.round(x*1000)/1000;
const sum=(a,k)=>a.reduce((n,x)=>n+(x[k]||0),0);
const running=new Set(), gait=PH.gait.tick;
PH.gait.tick=function(p,dt,sprint){
  if(sprint && p.hasBall)running.add(p);
  return gait.apply(this,arguments);
};

function run(i,observe){
  T3.stop(); m.cancel();
  const gameSeed=offset+193*i, keys=sample==='swipe'?
    (i%2 ? ['harden','peterson','jjj','curry','markkanen','gafford'] : ['harden','klay','clingan','peterson','holiday','gafford']):
    sample==='ajay'?['ajay','kuminga','porzingis','mccollum','daniels','ejiofor']:
    sample==='okc'?['sga','jdub','chet',...teams[[1,2,3,5,6][i%5]]]:
    sample==='stars'?[...teams[i%5],...teams[5+(Math.floor(i/5)%2)]]:i%5===4
    ? ['harper','holiday','robwilliams','giddey','cwilson','jalensmith']
    : [...teams[i%5],...teams[4+(Math.floor(i/5)%2)]];
  game.seed(seed=gameSeed);
  assert(m.plan({core:-1,attack:plan,defense:'auto',switchRule:'auto'}));
  const {config,bench}=m.begin();
  T3.start({...config,brain:true,clock:24,target:21,replay:false,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  const M=G.players, touches=[], shots=[], hits=new Set(), attempts=new Map();
  assert.deepEqual(M.map(p=>p.arch.key),keys);
  let cur, track, arrival, flight, frame, calls, phase=0, side, lastSprint=0, offHits=0;
  const step=T.brain.step;
  T.brain.step=h=>{assert.equal(++calls,1,'同帧重复决策');return step(h)};
  T.decisionTest=e=>assert(!e.legal,'旧持球决策抢占');
  function begin(p){
    const from=arrival?.to===p.id ? arrival : null;
    arrival=null; lastSprint=0;
    cur={phase,frame,id:p.id,key:keys[p.id],from:from?.id??null,dho:!!from?.exchange,fromKick:!!from?.kick,held:0,
      d:round(hoop(p)),min:round(hoop(p)),moves:[],fake:0,uu:0,sprint:0,burst:0,screens:[],end:'other'};
    touches.push(cur);
    track={guard:null,mates:M.filter(q=>q.tm===p.tm&&q!==p).map(q=>({p:q,x:q.x,y:q.y,d:hoop(q),gap:gap(q)}))};
    cur.cuts=[]; cur.spaces=[];
    if(p.action?.alley){cur.start=0;cur.kind=p.action.type;cur.alley=true}
  }
  function motion(p){
    const d=hoop(p);
    cur.min=Math.min(cur.min,round(d));
    // 固定最初正面领防人，持球人真实向内推进并取得身位才记过人。
    if(!track.guard){
      track.guard=M.filter(q=>q.tm!==p.tm&&!q.off&&hoop(q)<d&&dist(p,q)<2.25)
        .sort((a,b)=>dist(p,a)-dist(p,b))[0];
      track.depth=d;
    } else if(track.depth-d>=1.15 && hoop(track.guard)-d>0.4)cur.beat=true;
    for(const q of track.mates){
      const depth=hoop(q.p);
      if(q.d>=4.5 && depth<3.5 && q.d-depth>=2 && !cur.cuts.includes(q.p.id))cur.cuts.push(q.p.id);
      if(q.d>=5 && depth>=5 && dist(q,q.p)>=2 && gap(q.p)>q.gap+0.6 && !cur.spaces.includes(q.p.id))cur.spaces.push(q.p.id);
    }
  }
  observe?.(0,0);
  for(frame=0;frame<72000&&G.phase!=='over';frame++){
    const live=G.phase==='live'&&!G.needClear, h=live?T3.holder():null, time=G.time;
    const pass=T.pass, pick=T.pick, old=h?.action, last=G.lastShot;
    const before=G.stats.map(s=>[s.fga,s.fg,s.ast||0]), dribble=h?.catchDribbled, room=h?round(gap(h)):null;
    if(!live || side!==G.off){cur=arrival=flight=null;side=live?G.off:null;if(live)phase++}
    running.clear(); calls=0;
    if(h && (!cur || cur.id!==h.id))begin(h);
    T3.tick(1/60,{});
    observe?.(frame+1,calls);
    if(G.time===time)continue;
    if(h){
      // 记录实际位移和发生时间。仅有指令不算顺下或外弹，核对后续是否接稳、是否实际记出手。
      for(const m of track.mates) {
        const q=m.p, route=T.brain.last?.[q.id]?.route;
        if(!['pop','roll','relocate'].includes(route)){m.path=null;continue;}
        if(m.path?.route!==route)m.path={route,at:cur.held,x:q.x,y:q.y,d:hoop(q)};
        const length=dist(q,m.path), gain=m.path.d-hoop(q);
        if(length>=.8 && (route!=='roll'||gain>=.65) && (route!=='pop'||gain<=-.34)) {
          (cur.routes??={})[route]={id:q.id,start:m.path.at,end:cur.held,run:round(length),gain:round(gain)};
        }
      }
      if(old?.kind==='uu'&&!h.action){
        const ds=M.filter(q=>q.tm!==h.tm).sort((a,b)=>dist(a,h)-dist(b,h));
        cur.land=[cur.held,round(dist(h,ds[0])),round(ds[0].z),round(dist(h,ds[1])),round(hoop(h)),ds[0].id];
      }
      cur.held++;
      if(running.has(h)){
        cur.sprint++;cur.burst=Math.max(cur.burst,++lastSprint);
        for(const e of cur.screens)e.burst=Math.max(e.burst,Math.min(lastSprint,cur.held-e.at));
      }else lastSprint=0;
      const a=h.action;
      // 动作帧采用 tick 后的 60 Hz 序号（首帧 1）。只关联同一次举球，不能把二次假投算在第一次虚脚上。
      if(a?.type==='shot' && old!==a) {
        const mark=M.filter(q=>q.tm!==h.tm && !q.off).sort((a,b)=>dist(h,a)-dist(h,b))[0];
        track.raise={start:frame+1,mark:mark?.id,initialZ:round(mark?.z||0)};
      }
      if(h.pose.stepFake && track.raise) {
        const j=PH.jabPose(h),k=PH.rig(h),foot=k['foot'+j.ss];
        const u=track.raise.probe??={start:frame+1,x:foot[0],y:foot[1],ux:j.dx,uy:j.dy,back:0};
        const back=(foot[0]-u.x)*u.ux+(foot[1]-u.y)*u.uy;
        if(back>u.back){u.back=round(back);u.peak=frame+1;}
        if(u.back>.08 && j.e>.35){cur.stepFake=true;cur.probe=u;}
      }
      const raise=track.raise;
      if(a?.type==='fake' && old!==a && !a.postFake && raise) {
        if(raise.probe!==cur.probe)delete raise.probe;
        (cur.pivots??=[]).push(Object.assign(raise,{pump:frame+1,d:round(hoop(h))}));
      }
      if(raise && !raise.stop && (a?.type==='shot' || a?.type==='fake' || a?.kind==='uu' || old?.kind==='uu')) {
        const mark=M[raise.mark];
        if(mark?.z>.08 && mark.action?.type==='block') {
          raise.air??=frame+1;
          if(raise.initialZ<=.05)raise.jump??=frame+1;
        }
        if(a?.kind==='uu' && a!==old)
          Object.assign(raise,{step:frame+1,mv:a.mv,x:round(h.x),y:round(h.y),arc:a.arc?.side});
        if(old?.kind==='uu' && a!==old)
          Object.assign(raise,{stop:frame+1,advance:round(Math.hypot(h.x-raise.x,h.y-raise.y)),rim:round(hoop(h)),
            held:!!(h.hasBall&&h.gather&&h.uuShot),left:round(dist(h,M[raise.mark]))});
      }
      if(raise?.stop && a?.type==='layup' && a.stepScoop && a.sty==='scoop') {
        raise.scoop??=frame+1;
        if(!a.inSteps && h.z>.02)raise.lift??=frame+1;
        if(a.released)raise.release??=frame+1;
      }
      if(a&&a!==old){
        if(a.type==='move'){
          if(a.kind==='uu'){cur.uu++;cur.step=a.mv;cur.stepDepth=round(hoop(h));}
          else cur.moves.push([cur.held,a.kind,h.combo,a.mv,round(h.x),round(h.y),!!a.dragStep]);
        }
        if(a.type==='fake'){
          cur.fake++;
          delete cur.kind;delete cur.start;delete cur.variant;
        }
        if(['shot','layup','dunk'].includes(a.type)){
          cur.start??=cur.held;cur.kind=a.type;cur.variant=a.v;cur.gap=room;
          cur.dribble=!!dribble;cur.quick=!!a.catchShot;
        }
      }
      if(!['shot','layup','dunk'].includes(old?.type))motion(h);
    }
    for(const P of [pick,T.pick])if(live&&P?.contact&&!hits.has(P)){
      hits.add(P);
      if(P.contact.target!==h)offHits++;
      else if(cur)cur.screens.push({at:cur.held,s:P.s.id,dho:!!P.handoff,burst:0});
    }
    // 起传时 G.ball 已改为 pass，P.t<0 的收球动画仍算持球，飞行时间不算。
    if(cur && T.pass && T.pass!==pass && T.pass.from.id===cur.id){
      flight=cur;cur=null;
      flight.pass=T.pass.kind; if (T.pass.oop) flight.oop=true;
      Object.assign(flight,{end:'pass',released:T.pass.t>=0,start:flight.held,to:T.pass.to.id,exchange:!!T.pass.route?.handoff,
        kick:flight.d>=4.5&&flight.min<=3.8&&flight.d-flight.min>=1.5&&hoop(T.pass.to)>flight.min+1.5});
    }
    if(pass&&flight){
      if(!flight.released)flight.held++;
      if(pass.t>=0)flight.released=true;
      if(T.pass!==pass){
        if(T3.holder()===pass.to){flight.caught=true;arrival=flight}
        flight=null;
      }
    }
    for(const p of M){
      const row=G.stats[p.id];
      if(row.fga>before[p.id][0]){
        const info=G.lastShot!==last&&G.lastShot?.who===p.id?G.lastShot:null;
        const touch=cur?.id===p.id?cur:null;
        if(touch)touch.end='shot';
        const zone=info?.zone||(touch?.kind==='shot'?'mid':'lay'), jump=zone!=='lay';
        const source=!touch?'other':!jump?'rim':touch.uu?'step':touch.fake?'fake':
          touch.moves.length?'move':touch.quick && touch.from!=null&&!touch.dribble?'catch':touch.dribble?'dribble':'set';
        const shot={id:p.id,frame,source,zone,variant:touch?.variant,fromKick:!!touch?.fromKick,contest:info?round(info.contest):null,made:false,
          close:round(gap(p)),pull:jump&&touch?.variant==='pullup'&&touch.dribble};
        shots.push(shot);attempts.set(p.id,shot);
        if(touch)touch.shot=shot;
      }
      if(row.fg>before[p.id][1]){
        const shot=attempts.get(p.id);assert(shot&&!shot.made,'得分缺少对应出手');shot.made=true;
        // 只有得分帧同步记到助攻才算，传球后出手自身不能代替助攻。
        const assist=G.stats.findIndex((r,j)=>(r.ast||0)>before[j][2]);
        if(assist>=0)shot.assist=assist;
      }
    }
    if(cur&&(!h||T3.holder()!==h||cur.shot))cur=null;
  }
  assert.equal(G.phase,'over');
  assert.equal(sum(G.stats,'pts'),G.score[0]+G.score[1]);
  assert.equal(shots.length,sum(G.stats,'fga'));
  assert.equal(sum(shots,'made'),sum(G.stats,'fg'));
  assert.equal(shots.filter(s=>s.assist!=null).length,sum(G.stats,'ast'));
  assert.equal(shots.filter(s=>s.zone==='three').length,sum(G.stats,'tpa'));
  const box=G.stats.map((s,j)=>({key:keys[j],fg:s.fg,fga:s.fga,ast:s.ast||0,tov:s.tov,
    alleyPass:s.alleyPass||0,alleyCatch:s.alleyCatch||0,alleyFga:s.alleyFga||0,alleyDunk:s.alleyDunk||0,alleyLay:s.alleyLay||0}));
  return {i,seed:gameSeed,keys,score:G.score.slice(),box,touches,shots,offHits};
}

function times(frames) {
  if(!frames.length)return null;
  const a=frames.slice().sort((a,b)=>a-b), at=q=>round(a[Math.ceil(q*a.length)-1]/60);
  return {n:a.length,mean:round(a.reduce((u,v)=>u+v,0)/a.length/60),p50:at(.5),p90:at(.9),max:at(1)};
}
function fg(shots) {
  return {fg:sum(shots,'made'),fga:shots.length};
}
// 普通有球掩护以实际接触为零点，手递手以接稳为零点。后续起手与离手分别统计。
function continuation(touches, handoff) {
  // 已经起手才撞上掩护，不倒算成借挡出手。手递手独立归类。
  const first=t=>t.screens.find(e=>!e.dho&&e.at<=(t.start??t.held));
  const start=t=>handoff?0:first(t)?.at;
  const rows=touches.filter(t=>handoff?t.dho:!t.dho&&start(t)!=null);
  const passes=rows.filter(t=>t.end==='pass'), shots=rows.filter(t=>t.shot);
  const latency=a=>({begin:times(a.filter(t=>t.start!=null).map(t=>t.start-start(t))),release:times(a.map(t=>t.held-start(t)))});
  return {n:rows.length,burst:rows.filter(t=>(handoff?t:first(t)).burst>=6).length,pass:latency(passes),shot:latency(shots),...fg(shots.map(t=>t.shot)),
    earlyPass:passes.filter(t=>t.start-start(t)<=30).length,screenPass:passes.filter(t=>t.to===(handoff?t.from:first(t).s)).length};
}
function describe(ts){
  const pass=ts.filter(t=>t.end==='pass'), attacks=ts.filter(t=>t.moves.length), beaten=ts.filter(t=>t.beat);
  const shots=a=>fg(a.filter(t=>t.shot).map(t=>t.shot));
  const probes=ts.filter(t=>t.stepFake), through=probes.filter(t=>t.pivots?.some(e=>e.probe&&e.mv==='uuForward'&&e.advance>.1));
  const finishes=ts.filter(t=>t.pivots?.some(e=>e.lift));
  const moves=ts.flatMap(t=>t.moves), landed=ts.filter(t=>t.land && t.land[2]>.05 && t.land[1]>=1.5 && t.land[3]>=1.95);
  return {touches:ts.length,held:times(ts.map(t=>t.held)),over3:ts.filter(t=>t.held>=180).length,
    over7:ts.filter(t=>t.held>420).length,passes:pass.length,caught:sum(pass,'caught'),
    moves:moves.length,moveTouches:attacks.length,drag:moves.filter(m=>m[6]).length,
    basicCross:moves.filter(m=>m[1]==='cross'&&!m[3]).length,
    landedWithSpace:{n:landed.length,...shots(landed),pass:landed.filter(t=>t.end==='pass').length},
    twoMoves:ts.filter(t=>t.moves.length>=2).length,threeMoves:ts.filter(t=>t.moves.length>=3).length,
    combo2:ts.filter(t=>t.moves.some(m=>m[2]>=2)).length,combo3:ts.filter(t=>t.moves.some(m=>m[2]>=3)).length,
    stepFake:{touches:probes.length,forward:through.length,shot:shots(through),
      pass:through.filter(t=>t.end==='pass').length,caught:sum(through,'caught')},
    stepScoop:{attempts:ts.filter(t=>t.pivots?.some(e=>e.scoop)).length,lifts:finishes.length,
      fromProbe:finishes.filter(t=>t.pivots.some(e=>e.lift&&e.probe)).length,
      released:finishes.filter(t=>t.pivots.some(e=>e.release)).length,shot:shots(finishes)},
    stepDirections:Object.fromEntries(['uuForward','uuBack','uuLeft','uuRight'].map(v=>[v,ts.filter(t=>t.step===v).length])),
    layups:Object.fromEntries(['normal','power','euro','hop','spin','floater','reverse','back'].map(v=>
      [v,shots(ts.filter(t=>t.kind==='layup' && t.variant===v))])),
    fake:sum(ts,'fake'),step:sum(ts,'uu'),stepPass:pass.filter(t=>t.uu).length,
    stepCatch:pass.filter(t=>t.uu&&t.caught).length,stepShot:shots(ts.filter(t=>t.uu)),afterMove:shots(attacks),moveRim:shots(attacks.filter(t=>t.shot?.zone==='lay')),
    beaten:beaten.length,beatRim:shots(beaten.filter(t=>t.shot?.zone==='lay')),beatPass:beaten.filter(t=>t.end==='pass').length,
    kick:sum(pass,'kick'),kickCaught:pass.filter(t=>t.kick&&t.caught).length,
    screens:continuation(ts,false),handoffs:continuation(ts,true)};
}
// 各种跳投来源互斥。运后急停另按引擎动作类型和运球标记双重确认，可与来源相交。
function shooting(ss){
  const jumps=ss.filter(s=>s.zone==='mid'||s.zone==='three'), measured=jumps.filter(s=>s.contest!=null);
  const split=f=>Object.fromEntries(['mid','three'].map(z=>[z,fg(jumps.filter(s=>s.zone===z&&f(s)))]));
  return {jump:fg(jumps),catchShoot:split(s=>s.source==='catch'),pullup:split(s=>s.pull),
    assisted:split(s=>s.assist!=null),kickShot:fg(ss.filter(s=>s.fromKick)),
    variants:Object.fromEntries(['set','pullup','drift','stepback','fade'].map(v=>[v,fg(jumps.filter(s=>s.variant===v))])),
    created:split(s=>['step','fake','move','dribble'].includes(s.source)),
    contest:measured.length?round(sum(measured,'contest')/measured.length):null,
    contested:fg(measured.filter(s=>s.contest>=.5)),close:fg(jumps.filter(s=>s.close<1.2))};
}
function summary(games){
  const ts=games.flatMap(g=>g.touches), ss=games.flatMap(g=>g.shots), box=games.flatMap(g=>g.box);
  const sources={};
  for(const k of ['rim','catch','step','fake','move','dribble','set','other']){
    const rows=ss.filter(s=>s.source===k);sources[k]=fg(rows);
  }
  return {games:games.length,phases:games.reduce((a,g)=>a+new Set(g.touches.map(t=>t.phase)).size,0),
    ...fg(ss),three:fg(ss.filter(s=>s.zone==='three')),ast:sum(box,'ast'),tov:sum(box,'tov'),...describe(ts),sources,
    ...shooting(ss),
    alley:{pass:sum(box,'alleyPass'),catch:sum(box,'alleyCatch'),fga:sum(box,'alleyFga'),fg:sum(box,'alleyDunk')+sum(box,'alleyLay')},
    offScreen:sum(games,'offHits'),contacts:ts.flatMap(t=>t.screens).filter(e=>!e.dho).length,
    handoffHits:ts.filter(t=>t.dho&&t.screens.some(e=>e.dho)).length,
    cuts:ts.reduce((n,t)=>n+t.cuts.length,0),cutCatch:ts.filter(t=>t.caught&&t.cuts.includes(t.to)).length,
    relocations:ts.reduce((n,t)=>n+t.spaces.length,0),relocationCatch:ts.filter(t=>t.caught&&t.spaces.includes(t.to)).length};
}
if(require.main!==module){module.exports={run,start,count};return;}
const games=Array.from({length:count},(_,i)=>run(start+i)), total=summary(games);
const players=Object.fromEntries([...new Set(games.flatMap(g=>g.keys))].map(key=>{
  const box=games.flatMap(g=>g.box).filter(s=>s.key===key);
  return [key,{games:box.length,fg:sum(box,'fg'),fga:sum(box,'fga'),ast:sum(box,'ast'),tov:sum(box,'tov'),
    ...shooting(games.flatMap(g=>g.shots.filter(s=>g.keys[s.id]===key))),
    ...describe(games.flatMap(g=>g.touches).filter(t=>t.key===key))}];
}));
assert.equal(sum(Object.values(total.sources),'fga'),total.fga);
assert(total.touches>0&&total.fga>0&&total.held.max<=25,'无有效触球或超过进攻时钟');
if(args.includes('--json'))console.log(JSON.stringify({total,players,games}));
else console.log(JSON.stringify(total,null,2));
