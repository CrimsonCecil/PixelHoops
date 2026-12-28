// node qa/brain-advantage.cjs [0..29] [--profile C1] [--form 当期近况.json]
// 每局独立进程。只观察比赛执行与记账，不改决策与随机序列。
'use strict';
const {start}=require('./brain-teamwork.cjs'),{game,T3}=PH,{G}=game,{T}=T3;
const form=process.argv.indexOf('--form');
if(form>=0)require('../js/form.js').apply(PH,JSON.parse(require('fs').readFileSync(process.argv[form+1],'utf8')));
const idx=Number(process.argv[2]||0), group=idx<6?0:idx<18?1:2,n=idx-[0,6,18][group];
const keys=[
 [['harden','klay','markkanen','haliburton','strus','porzingis'],['jgreen','mccollum','portis','harden','klay','jokic'],['harden','klay','gafford','haliburton','strus','embiid']],
 [['jgreen','mccollum','markkanen','harden','klay','portis'],['haliburton','klay','jokic','curry','strus','embiid'],['harden','markkanen','porzingis','haliburton','mccollum','jokic']],
 [['markkanen','jgreen','mccollum','portis','harden','klay'],['jokic','haliburton','klay','embiid','curry','strus'],['porzingis','harden','markkanen','jokic','haliburton','mccollum']]
][group][n%3];
const plan=group||n%2?'auto':'pick',seed=[19201,26391,44767][group]+799*n;
const d=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y),rnd=n=>+n.toFixed(2),depth=p=>rnd(game.distHoop(p));
const guards=p=>G.players.filter(q=>q.tm!==p.tm&&!q.off);
const gap=p=>Math.min(...guards(p).map(q=>d(q,p)));
start(keys,plan,seed,15);T.manager.foe.plan.attack=plan;
const report={idx,plan,seed,keys,events:[],drives:[],starts:[],retreats:[],winded:[],touches:[]};
// 离手后的盖帽会修改原出手对象。终场再读取最终命中和盖帽判定。
const outcomes=[];
const nearby=p=>guards(p).filter(q=>!q.stun&&d(p,q)<2.25).length;
let checking,first,ball,move,retreat,cold,touch;
let prev,ev,src,prior,drive,attacker,finish,dish,flight,watch;
for(let i=0;i<56000&&G.phase!=='over';i++){
 const pass=T.pass,tm=G.time,h=T3.holder(),prevShot=G.lastShot,a=h?.action;
 if(checking&&G.phase==='live'&&h){
   first={f:i,key:h.arch.key};report.starts.push(first);
 }
 checking=G.phase==='check';
 if(h!==ball){
   ball=h;touch=move=retreat=cold=null;
 }
 // 篮板手自己运出去清球时持球人没有变。等取得合法进攻权再计这段持球。
 if(h&&!touch&&G.phase==='live'&&!G.needClear){
   touch={f:i,key:h.arch.key,at:depth(h),moves:0};report.touches.push(touch);
 }
 if(h&&touch&&h.stam<=15&&!cold){
   cold={f:i,key:h.arch.key,stam:rnd(h.stam)};report.winded.push(cold);
 }
 const gather=h&&a&&!a.alley&&['layup','dunk'].includes(a.type)&&PH.AirPass.timing(h)>0;
 // 同一次起跳由扣改上，沿用一个终结记录，按改传时正在执行的动作分类。
 if(gather&&h===attacker&&drive&&!dish&&drive.kind==='dunk'&&a.type==='layup'){
   finish=a;drive.converted=i;drive.kind=a.type;
 }
 if(gather&&a!==finish){
   finish=a;attacker=h;dish=flight=null;
   drive={f:i,key:h.arch.key,kind:a.type,at:depth(h),kick:rnd(game.playProfile(h.arch).kick)};
   report.drives.push(drive);
 }
 if(gather&&drive){
   if(!a.inSteps&&h.z>0)drive.lift??=i;
   const count=nearby(h);
   if(count>=2)drive.two=true;
   if(count>=2&&G.players.some(q=>q.tm===h.tm&&q!==h&&!q.off&&gap(q)>2&&depth(q)>depth(h)+1.35&&depth(q)<8.2))drive.open=true;
 }
 T3.tick(1/60,{});
 if(G.time===tm)continue;
 const W=T.pick,c=T.brain?.last;
 if(first){
   if(h&&i===first.f){
     first.choice=c?.[h.id]?.kind;first.why=c?.[h.id]?.why;
   }
   if(!h||G.phase!=='live'||h.action||T.pass||i-first.f>=60){
     if(T.pass?.from===h){
       first.sent=i;first.to=T.pass.to.arch.key;first.gap=rnd(gap(T.pass.to));
     }
     first=null;
   }
 }
 if(h&&touch){
   const act=h.action;
   if(act?.type==='move'&&move!==act){
     move=act;touch.moves++;
     if(act.kind==='stepback'){
       retreat={f:i,key:h.arch.key,start:depth(h),outside:game.isThree(h.x,h.y)};
       report.retreats.push(retreat);
     }
   }
   touch.low=Math.min(touch.low??touch.at,depth(h));
   if(act&&['layup','dunk'].includes(act.type))touch.finish??=i;
   if(T.pass?.from===h){touch.pass=i;touch.to=T.pass.to.arch.key;}
   if(prevShot!==G.lastShot&&G.lastShot?.who===h.id){touch.shot=G.lastShot.zone;touch.contest=G.lastShot.effectiveContest??G.lastShot.contest;}
   if(cold){
     if(T.pass?.from===h)cold.sent=i;
     cold.held=i-cold.f;
   }
   if(retreat&&(act!==move || move?.kind!=='stepback')){
     if(retreat.end==null){
       retreat.end=i;retreat.arc=game.isThree(h.x,h.y);retreat.depth=depth(h);
     }
     if(!retreat.next && act?.type==='shot' && !act.released && retreat.jump==null){
       retreat.jump=i;retreat.style=act.v;
     }
     if(depth(h)<retreat.depth-1)retreat.forward??=i;
     if(act?.type==='move')retreat.next??=act.kind;
     if(touch.shot){retreat.shot=touch.shot;retreat.release=i;retreat.contest=touch.contest;
       outcomes.push([retreat,G.lastShot]);
       retreat.pullThree=retreat.arc && retreat.style==='stepback' && i-retreat.end<50 && touch.shot==='three';}
   }
 }
 if(drive){
   const action=attacker.action;
   if(!dish&&action?.type==='airPass'&&action.source===drive.kind){
     dish=action;drive.commit=i;drive.startAir=!!dish.fromAir;drive.target=G.players[dish.targetId]?.arch.key;
   }
   // 同一动作送出并生成传球，不能把中断后重新得球的普通传球算进来。
   if(!flight&&dish&&action===dish&&dish.released&&T.pass?.air&&T.pass.from===attacker){
     flight=T.pass;
     const q=flight.to;drive.to=q.arch.key;drive.sent=i;drive.out=depth(q)>drive.at+1.35;
     drive.fromAir=dish.fromAir;drive.height=attacker.z;drive.airRelease=!!dish.fromAir&&attacker.z>0;drive.atPass=nearby(attacker);
   }
   if(flight&&pass===flight&&flight!==T.pass){
     drive.end=i;
     drive.ok=pass.to.hasBall&&T.lastPass?.from===attacker&&T.lastPass?.to===pass.to&&T.lastPass.at===pass.to.passCatchT;
     if(drive.ok)watch={p:pass.to,at:i,record:drive};
     drive=null;
   }else if((dish&&!flight&&action!==dish)||(prevShot!==G.lastShot&&G.lastShot)||G.phase!=='live'||i-drive.f>130||(!gather&&!dish&&action!==finish)){
     drive.end=i;
     if(dish&&!flight)drive.interrupted=true;
     if(G.lastShot?.who===attacker.id&&prevShot!==G.lastShot){
       drive.shot=G.lastShot.zone;outcomes.push([drive,G.lastShot]);
     }
     drive=null;
   }
 }
 if(watch){
   const {p,at,record}=watch;
   if(!p.hasBall||G.phase!=='live'||i-at>50)watch=null;
   else {
     const n=nearby(p);
     record.catchGuards??=n;record.maxGuards=Math.max(n,record.maxGuards||0);
   }
 }
 if(W&&!W.offball&&(W.contact||W.handoff)&&W!==prev){
   prev=src=W;const s=W.s;
   ev={f:i,k:W.handoff?'dho':'pnr',s:s.arch.key,h:W.h.arch.key,px:s.x,py:s.y,hit:!!W.contact,
     range:rnd(Math.max(s.r.three,s.r.mid)),route:[],eligible:s.r.three>=.73||s.r.mid>=.76};
   report.events.push(ev);
 }
 if(!ev)continue;
 const s=src.s,b=src.h;
 if(src.contact&&!ev.hit){ev.hit=true;ev.px=s.x;ev.py=s.y;}
 const phase=i-ev.f;
 if(G.off!==s.tm||phase>182||G.phase!=='live'){ev=null;continue}
 if(ev.sent==null){
   if(b.hasBall&&c?.[s.id]&&prior!==c){
     const cs=c[s.id],cb=c[b.id];
     if(cs.options?.some(q=>q.route==='pop'&&!q.blocked))ev.offered=true;
     if(ev.route.at(-1)?.[1]!==(cs.route||cs.kind))ev.route.push([phase,cs.route||cs.kind,depth(s)]);
     if(cs.route==='pop'){
       ev.pop??=phase;
       const moved=Math.hypot(s.x-ev.px,s.y-ev.py);
       ev.max=Math.max(ev.max||0,rnd(moved));
       const options=cb?.options?.filter(q=>q.to===s.id&&q.kind==='pass')||[];
       if(options.some(q=>!q.blocked))ev.seen=true;
       if(moved>1.5&&depth(s)>=4){
         ev.out=true;
         if(gap(s)>2&&d(b,s)>2){
           ev.open??=phase;
           if(options.some(q=>!q.blocked))ev.safe=true;
           ev.stop=[cb?.route||cb?.kind,options[0]?.blocked||(!options.length?'no offer':'lower')];
         }
       }
     }
   }
   if(T.pass?.from===b){ev.to=T.pass.to.arch.key;ev.sent=phase;ev.back=T.pass.to===s;if(!ev.back)ev=null;}
   else if(!b.hasBall||G.lastShot!==prevShot)ev=null;
 }else if(pass?.to===s&&pass!==T.pass){
   ev.ok=!!(s.hasBall&&T.lastPass?.from===b&&T.lastPass?.to===s&&s.passCatchT===T.lastPass.at);
   if(ev.ok){ev.caught=phase;ev.at=depth(s);ev.moved=rnd(Math.hypot(s.x-ev.px,s.y-ev.py));ev.gap=rnd(gap(s));ev.speed=rnd(Math.hypot(s.vx,s.vy));}else ev=null;
 }else if(ev.ok){
   ev.next??=c?.[s.id]?.why;
   if(G.lastShot&&G.lastShot!==prevShot&&G.lastShot.who===s.id){ev.end=phase;ev.shot=G.lastShot.zone;ev.ct=G.lastShot.effectiveContest??G.lastShot.contest;outcomes.push([ev,G.lastShot]);ev=null}
   else if(!s.hasBall||phase-ev.caught>68)ev=null;
 }
 prior=c;
}
if(G.phase!=='over')throw Error('比赛未打完 '+idx);
for(const [entry,shot] of outcomes){
 entry.made=!!shot.made;
 entry.blocked=!!shot.blocked;
}
report.stats=G.stats.map(({pts,tpa,fga,blk,ast,tov})=>({pts,tpa,fga,blk,ast,tov}));
report.tpa=G.stats.reduce((s,a)=>s+(a.tpa||0),0);report.score=G.score;report.tov=G.stats.reduce((s,a)=>s+(a.tov||0),0);
console.log(JSON.stringify(report));
