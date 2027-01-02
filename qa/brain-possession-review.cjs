// node qa/brain-possession-review.cjs <0..159> --profile C1.json [--root 版本目录]
// 每场独立进程。与 brain-screen-frequency 的 A/B 组同阵容、同战术、同开局。另列两个用户阵容。
'use strict';
function reviewGame(PH,start,index,draw) {
  if (!Number.isInteger(index)||index<0||index>=160) throw Error('场次超出范围');
  const sets=[
    ['haliburton','klay','gobert','kgeorge','strus','nurkic'],
    ['curry','jgreen','markkanen','holiday','lebron','robwilliams'],
    ['nash','portis','porzingis','kgeorge','klay','jjj'],
    ['holiday','strus','robwilliams','lebron','curry','jokic'],
    ['kgeorge','strus','jgreen','holiday','klay','kuminga'],
    ['jgreen','klay','portis','nash','holiday','markkanen'],
    ['jgreen','markkanen','portis','kgeorge','jjj','nurkic'],
    ['holiday','strus','robwilliams','kawhi','klay','wemby'],
    ['iverson','klay','shaq','lebron','curry','jokic'],
    ['harper','holiday','robwilliams','giddey','cwilson','jalensmith'],
    ['ajay','kuminga','porzingis','mccollum','daniels','ejiofor'],
    ['harden','peterson','jjj','curry','markkanen','gafford'],
    ['vassell','lendeborg','mrobinson','jmurray','hopkins','jokic'],
    ['vassell','lendeborg','mrobinson','cade','drobinson','tolusmith']
  ];
  const group=index<72?'A':index<144?'B':'C',keys=sets[index>=144?12+index%2:index%6+(index>=72?6:0)];
  const attack=index>=144||index%12<6?'auto':'pick',seed=6013+index*47;
  const {game,T3}=PH,{G}=game,{T}=T3;
  const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),range=p=>game.distHoop(p),round=n=>+n.toFixed(4);
  const gap=p=>Math.min(...G.players.filter(q=>q.tm!==p.tm&&!q.off).map(q=>d(p,q)));
  const charges=[],P=[],shots=[],screens=[],drives=[],moves=[],losses=[],rounds=[],dish=[],attempts=[],touches=[];
  start(keys,attack,seed,21);
  const M=G.players;
  if(!T.brain||M.some((p,j)=>p.arch.key!==keys[j]))throw Error('阵容或模式错误');
  let R,ft,adv,cur,guard,flight,shotAt,dishAt,run,ball,near;
  // 近身人数是几何观察，不推断持球人一定看见，也不代替传线和投篮干扰。
  function pressure(h,depth){
    const two=M.filter(p=>p.tm!==h.tm&&!p.off&&!p.stun&&d(p,h)<2.25).length>=2;
    if(two)run.two=true;
    if(two&&M.some(p=>p!==h&&p.tm===h.tm&&!p.off&&gap(p)>2&&range(p)<8.2&&range(p)>depth+1.35))run.open=true;
  }
  const hits=new Set(), passId=new Map(),info=[],box=G.stats;
  const ensure=x=>{if(!x)throw Error('计账不符 '+index)};
  for(let f=0;f<72000&&G.phase!=='over';f++){
    const h=T3.holder(),t=G.time,team=G.off, live=G.phase==='live',ready=live&&!G.needClear;
    const old=T.pass,prevPhase=G.phase,miss=T.missedPass,a=h?.action,s=G.lastShot,prior=T.lastPass;
    const before=box.map(p=>[p.fga,p.fg,p.ast,p.tov,p.stl]);
    if(live&&h&&!R){
      if(ft!=null&&rounds.at(-1)?.team===team)R=rounds.at(-1);
      ft=null;
      if(!R){
        R={n:rounds.length+1,f,t:round(t),team,sec:0,passes:0};rounds.push(R);
      }
    }
    if(R&&ready&&R.ready==null)R.ready=t;
    if(h&&ready){
      if(!cur||ball!==h){
        cur={id:h.id,n:R.n,f,t:round(t),start:round(range(h)),min:range(h),moves:[]};
        touches.push(cur);ball=h;guard=null;run=null;shotAt=null;
      }
      const depth=range(h);
      if(!['shot','layup','dunk','airPass'].includes(a?.type)){
        cur.min=Math.min(cur.min,depth);
        if(!guard){
          guard=M.filter(p=>p.tm!==h.tm&&!p.off&&range(p)<depth&&d(p,h)<2.25).sort((x,y)=>d(x,h)-d(y,h))[0];
          near=depth;
        }else if(near-depth>=1.15&&range(guard)-depth>.4)cur.beat=true;
        if(cur.start>=4.5&&depth<=3.8&&cur.start-depth>=1.5&&!run){
          run={f,id:h.id,n:R.n,depth:round(depth),beat:!!cur.beat};
          drives.push(run);
        }
        if(run){
          run.beat||=!!cur.beat;
          pressure(h,depth);
        }
      }else if(run&&(a?.type==='layup'||a?.type==='dunk')){
        pressure(h,depth);
      }
    }else if(!h||!live)cur=run=ball=guard=shotAt=null;
    const prevStop=G.foulStop;
    T3.tick(1/60,{});
    if(G.foulStop?.charge && G.foulStop!==prevStop){
      const {offender,id}=G.foulStop;
      charges.push({f,t:round(G.time),n:R?.n,offender,defender:id});
    }
    if(prevStop?.charge && !G.foulStop){
      const c=charges.at(-1);
      ensure(c && G.phase==='check' && G.off===M[c.defender].tm && box[c.offender].tov===before[c.offender][3]+1);
      c.restart=f;
    }
    if(draw)draw(f,G);
    const play=T.pick,now=G.time,lp=T.lastPass;
    if(now===t)continue;
    if(h&&cur){cur.end=f;cur.sec=round(now-cur.t)}
    if(R&&live)R.sec+=now-t;
    if(ready&&h&&cur&&h.action&&h.action!==a){
      const A=h.action,k=A.type;
      if(k==='move'||k==='fake'){
        const kind=k==='fake'?'fake':A.kind==='uu'?'uu':A.kind;
        moves.push({f,id:h.id,n:R.n,kind,mv:A.mv});cur.moves.push(kind);
      }
      if(['layup','dunk','shot'].includes(k)){
        shotAt={f,id:h.id,n:R.n,kind:k,v:A.v,depth:round(range(h)),gap:round(gap(h)),catch:!!A.catchShot,post:!!h.post};
        attempts.push(shotAt);if(run&&k!=='shot')run.gather=f;
      }
      if(k==='airPass'){
        dishAt={f,id:h.id,n:R.n,source:A.source,inGather:!!A.inGather,fromAir:!!A.fromAir,drive:!!run,depth:round(range(h))};
        dish.push(dishAt);
      }
    }
    if(play?.contact&&!hits.has(play)){
      hits.add(play);
      if(!play.offball&&play.contact.target===h&&!play.handoff){
        adv={f,n:R?.n,h:h.id,s:play.s.id,x:play.s.x,y:play.s.y,depth:range(play.s),owner:range(h),near:d(play.s,h),gain:0,roll:0,pop:0,
          plan:(h.tm?T.manager.foe:T.manager).plan.attack};screens.push(adv);
      }
    }
    if(adv){
      const b=M[adv.h],q=M[adv.s];
      if(f-adv.f>85||G.phase!=='live'||G.off!==b.tm||!b.hasBall&&T.pass?.from!==b)adv=null;
      else{
        if(b.hasBall){adv.gain=Math.max(adv.gain,adv.owner-range(b));adv.near=Math.min(adv.near,d(b,adv))}
        adv.roll=Math.max(adv.roll,adv.depth-range(q));adv.pop=Math.max(adv.pop,range(q)-adv.depth);
      }
    }
    if(T.pass&&T.pass!==old){
      const p=T.pass,u=p.from,v=p.to;
      flight={f,t:round(now),from:u.id,to:v.id,n:R?.n,kind:p.kind,ex:!!p.route?.exchange,air:!!p.air,depth:round(range(u)),target:round(range(v)),gap:round(gap(v)),clear:!ready};
      if(p.air&&u.action?.type==='airPass'&&u.action.released&&dishAt?.id===u.id){
        ensure(dishAt.source===u.action.source);
        flight.source=u.action.source;flight.lift=!!u.action.fromAir&&u.z>0;
        flight.inGather=!!u.action.inGather;
        dishAt.sent=f;dishAt=null;
      }
      if(run&&u.id===run.id){run.pass=f;run.out=range(v)>range(u)+1.35;flight.drive=true}
      if(cur)cur.pass=f;
      if(R&&!R.first)R.passes++;
      if(p.t>=0)flight.release=f;
      P.push(flight);
    }
    if(old&&flight){
      if(old.t>=0&&flight.release==null)flight.release=f;
      if(T.pass!==old){
        if(lp?.from===old.from&&lp.to===old.to&&old.to.hasBall){
          flight.caught=f;flight.room=round(gap(old.to));flight.catchTime=round(now);passId.set(lp,flight);
        }
        flight=null;
      }
    }
    if(G.lastShot!==s&&G.lastShot?.id!=null&&!G.lastShot.dropped){
      const L=G.lastShot;
      info.push(L);
    }
    let lost=false,attempt=false;
    for(let j=0;j<6;j++){
      const p=box[j],q=M[j];
      if(p.fga>before[j][0]){
        const L=G.lastShot?.who===j&&G.lastShot!==s?G.lastShot:null;
        const prep=shotAt?.id===j?shotAt:null;
        const shot={f,t:round(now),n:R?.n,id:j,clock:round(G.shotClock),d:round(range(q)),gap:round(gap(q)),name:L?.name,zone:L?.zone,
          kind:prep?.kind,v:prep?.v,quick:prep?.catch,moves:cur?.id===j?cur.moves:[],contest:L?.effectiveContest??L?.contest,ref:L};
        if(prior?.to===q&&passId.has(prior))shot.via=passId.get(prior).f;
        shots.push(shot);attempt=true;
        if(cur&&cur.id===j)cur.shot=f;
        if(run&&run.id===j)run.shot=f;
        shotAt=null;
      }
      if(p.fg>before[j][1]){
        const x=shots.findLast(z=>z.id===j);ensure(x&&!x.made);x.made=true;
        const by=box.findIndex((b,k)=>b.ast>before[k][2]);
        if(by>=0){
          const v=passId.get(prior);
          ensure(v&&v.to===j&&v.from===by&&v.caught!=null&&!v.assist);
          v.assist=f;x.by=by;x.via=v.f;
        }
      }
      if(p.tov>before[j][3]){
        lost=true;
        const pick=box.some((b,k)=>b.stl>before[k][4]);
        losses.push({f,n:R?.n,id:j,cause:old?.from===q&&pick?'intercept':old?.from===q||miss===q?'miss':'other'});
      }
    }
    if(R&&(attempt||lost||G.phase!=='live'||G.off!==team)&&!R.first){
      R.first=attempt?'shot':lost?'loss':'stop';R.firstSec=round(now-R.t);R.readySec=R.ready==null?null:round(now-R.ready);
    }
    if(R&&(G.phase!=='live'||G.off!==team)){R.sec=round(R.sec);R=null}
    if(prevPhase==='ft'&&G.phase==='live')ft=now;
    else if(G.phase!=='live')ft=null;
  }
  const sum=k=>box.reduce((n,r)=>n+(r[k]||0),0);
  ensure(G.phase==='over'&&sum('ast')===P.filter(p=>p.assist!=null).length&&sum('fg')===shots.filter(p=>p.made).length&&
    sum('fga')===shots.length&&sum('tov')===losses.length&&sum('pts')===G.score[0]+G.score[1]);
  ensure(P.filter(p=>p.source).length===dish.filter(x=>x.sent!=null).length);
  for(const z of shots){z.blocked=!!z.ref?.blocked;delete z.ref}
  const actual=info.filter(l=>Number.isFinite(l.effectiveContest??l.contest));
  return {index,seed,keys,lineup:keys.join('/'),group,attack,score:G.score.join('-'),time:round(G.time),
    box:M.map((p,i)=>({key:keys[i],name:p.arch.name,...Object.fromEntries(['pts','fga','fg','tpa','tp','ast','tov','stl','blk','oreb','fta','ftm'].map(k=>[k,box[i][k]||0]))})),
    tov:sum('tov'),contact:screens.length,actual:actual.length,hard:actual.filter(l=>(l.effectiveContest??l.contest)>.7).length,
    charges,screens,passes:P,shots,drives,moves,dish,attempts,touches,losses,rounds};
}
if(typeof module!=='undefined'&&require.main===module){
  const path=require('node:path'),pos=process.argv.indexOf('--root');
  const root=path.resolve(pos>0?process.argv[pos+1]:path.join(__dirname,'..'));
  const {start}=require(path.join(root,'qa/brain-teamwork.cjs'));
  const jump=path.join(root,'js/managerjump.js');
  if(require('node:fs').existsSync(jump))require(jump);
  const jumps=[];
  PH.T3.onJump=(type,data)=>jumps.push({type,time:PH.game.G.time,...data});
  console.log(JSON.stringify({...reviewGame(PH,start,Number(process.argv[2])),jumps}));
}
if(typeof module!=='undefined')module.exports={reviewGame};
