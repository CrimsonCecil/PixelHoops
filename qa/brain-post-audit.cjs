// node qa/brain-post-audit.cjs <输出目录> [场数=36] [代码目录=.] [起始编号=0]
// 使用相同参数和两个输出目录做对照。每场一个独立进程，输出得分、个人统计及连续持球。
// post 只计无动作锁定的实际背身帧。pm 是出球徽章，badgeIn 是接球徽章，assist 是正式记账。
// post 为累计帧，streak 为最长连续帧。push 只计算同一次连续背身内的最大向筐位移。
'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),cp=require('child_process');
// 日志依次列出场次编号、战术、比分、有效持球数、有效背打数、带低位策应徽章的传球数。
// 已传出的球在接球前不再属于持球人，整场失误、投篮和助攻以 stats 为准。
const [dest='post-report',count='36',dir='.',start='0',gameId]=process.argv.slice(2),root=path.resolve(dir);
if(gameId===undefined){
  fs.mkdirSync(dest,{recursive:true});
  let next=+start;
  const job=async()=>{while(next<+start+(+count)){
    const i=next++;
    await new Promise(resolve=>cp.execFile(process.execPath,[__filename,dest,count,dir,start,String(i)],(err,stdout,stderr)=>{
      if(err){console.error('failed',i,stderr.slice(0,570));process.exitCode=1;}
      else console.log(stdout.trim());
      resolve();
    }));
  }};
  Promise.all(Array.from({length:Math.min(6,+count)},job));return;
}
global.window=global;
let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const name of ['tune','ptype','bound-defaults','render','roster','measurements','r5','r2k','history-data','history-skills','history-looks','history','game','b5','team3','brain3','manager','managercoach','managerrotation']){
  require(path.join(root,'js',name+'.js'));
}
const {game,manager:m,T3}=PH, {G,t5:A}=game,{T}=T3;
for(let i=0;i<3;i++)m.choose(m.get().pack[0]);
if(m.get().coachPack)m.hire(m.get().coachPack[0]);
const groups=[
 ['curry','lebron','jokic','holiday','kawhi','embiid'],
 ['mccollum','kawhi','sabonis','klay','lebron','jokic'],
 ['edwards','lebron','shaq','luka','kawhi','sengun'],
 ['klay','kawhi','jokic','curry','lebron','gobert'],
 ['mccollum','hcollido01','robwilliams','devincarter','tatum','queta'],
 ['holiday','strus','jallen','kgeorge','jjj','nurkic']
];
const i=+gameId, keys=groups[i%groups.length],plan=['auto','auto','paint','pick','auto','cut'][Math.floor(i/groups.length)%6];
const gameSeed=431207+193*i;
game.seed(seed=gameSeed);
assert(m.plan({core:-1,attack:plan,defense:'auto',switchRule:'auto'}));
const {config,bench}=m.begin();bench.signature=null;
T3.start({...config,brain:true,clock:24,target:21,replay:false,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
assert.deepEqual(G.players.map(p=>p.arch.key),keys);
const round=x=>Math.round(x*1000)/1000;
const touches=[],mark=new Map();
const postPreference=G.players.map(p=>game.playProfile(p.arch).post);
let cur,flight,frame,prevPass,prevAction,passCount=0,run=0,runDepth;
const close=why=>{if(cur){cur.end=why;cur=null}};

function observation(p){
 if(!cur||cur.id!==p.id){
   close('change');
   prevAction=null;
   cur={id:p.id,key:keys[p.id],start:frame,d:round(game.distHoop(p)),frames:0,post:0,postStep:false,low:false,paint:false,deep:false,moves:0,end:'hold'};
   cur.gap=round(Math.min(...G.players.filter(q=>q.tm!==p.tm).map(q=>Math.hypot(q.x-p.x,q.y-p.y))));
   cur.clock=round(G.shotClock);
   cur.arc=game.isThree(p.x,p.y);
   cur.source=T.lastPass?.to===p && G.time-T.lastPass.at<.2?'catch':'other';
   touches.push(cur);
 }
 const a=p.action,d=game.distHoop(p);
 cur.frames++;
 cur.minD=Math.min(cur.minD??Infinity,round(d));
 if(d<=5.5 && p.y< A.HOOP.y)cur.low=true;
 if(d<=3.95)cur.paint=true;
 if(a!==prevAction && a){
   if(a.type==='move'){if(a.kind?.startsWith('post'))cur.postStep=true;else cur.moves++}
   if(a.type==='shot' || a.type==='layup'||a.type==='dunk'){
     cur.attempt=a.type;cur.shot=a.v;cur.origin=!!a.postOrigin;
   }
   if(a.type==='fake'){
     delete cur.attempt;delete cur.shot;delete cur.origin;
     if(a.postFake)(cur.fakes??=[]).push({at:frame,side:a.side,beat:a.beat,pivot:a.postStep?.pivot,canBite:a.canBite});
   }
   if(a.postUnder)cur.under=true;
 }
 prevAction=a;
}
for(frame=0;frame<72000&&G.phase!=='over';frame++){
 const owner=T3.holder(), before=T.lastPass, stats=G.stats.map(s=>[s.ast,s.fga,s.fg,s.tov,s.tpa]);
 if(G.phase==='live'&&!G.needClear&&owner)observation(owner);else close('loose');
 // 和打法监测一样，在推进前读姿态，只累计比赛时钟确实走过的帧。
 const time=G.time,back=cur && owner.post && !owner.action;
 const d=back&&game.distHoop(owner),x=back&&round(owner.x),y=back&&round(owner.y);
 const gap=back&&!cur.post&&round(Math.min(...G.players.filter(q=>q.tm!==owner.tm).map(q=>Math.hypot(q.x-owner.x,q.y-owner.y))));
 T3.tick(1/60,{});
 if(G.time===time)continue;
 if(back){
   if(!cur.post){cur.startGap=gap;cur.d0=round(d);cur.first=frame;cur.fromX=x;cur.fromY=y}
   if(cur.last!==frame-1){run=0;runDepth=d}
   cur.post++;
   cur.streak=Math.max(cur.streak||0,++run);
   cur.last=frame;cur.push=round(Math.max(cur.push||0,runDepth-d));
   if(cur.push>.45)cur.deep=true;
 }
 if(cur && T.brain.last){
   const c=T.brain.last[owner.id];
   if(c){
     if(!cur.choice && c.kind!=='wait')cur.choice=c.route||c.kind;
     if(c.kind!=='wait')cur.lastChoice=c.route||c.kind;
     if(c.route==='postEntry')cur.entry=(cur.entry||0)+1;
     if(c.options?.some(o=>o.kind==='post'&&!o.blocked))cur.offered=true;
     if(c.kind==='post')cur.selected=(cur.selected||0)+1;
     if(c.kind==='pass')cur.reason=c.why;
   }
   for(const q of G.players)if(owner.post && q!==owner && q.tm===owner.tm){
     const route=T.brain.last[q.id]?.route;
     if(route==='postCut'||route==='postSpace'){
       cur[route]=(cur[route]||0)+1;
       if(T.brain.last[q.id].kind==='move')cur[route+'Move']=(cur[route+'Move']||0)+1;
     }
   }
 }
 if(T.pass && T.pass!==prevPass){
   const pass=T.pass;
   if(cur && pass.from.id===cur.id){
     cur.to=keys[pass.to.id];cur.postOut=!!pass.postOut;cur.pm=pass.badgeState?.postpm||0;cur.inPost=!!back;cur.released=pass.t>=0;
     cur.kind=pass.kind;cur.wait=cur.last==null?null:frame-cur.last;cur.passAt=frame;
     flight=cur;close('pass');
   }else flight=null;
   passCount++;
 }
 if(prevPass&&flight&&prevPass.t>=0)flight.released=true;
 if(T.lastPass&&T.lastPass!==before&&flight&&T.lastPass.from.id===flight.id&&T.lastPass.to.arch.key===flight.to){
   flight.caught=true;flight.arcCatch=game.isThree(T.lastPass.to.x,T.lastPass.to.y);flight.catchAt=frame;flight.badgeIn=T.lastPass.to.b5in?.postpm||0;mark.set(T.lastPass,flight);flight=null;
 }
 if(prevPass && prevPass!==T.pass && !T.pass)flight=null;
 prevPass=T.pass;
 for(let j=0;j<6;j++){
   const s=G.stats[j],was=stats[j];
   if(s.ast>was[0]&&mark.has(before)&&before.from.id===j)mark.get(before).assist=true;
   if(s.fg>was[2] && mark.has(before) && before.to.id===j){
     const from=mark.get(before);
     from.made=true;from.newPost=!!before.post;from.dribbles=before.b;from.rimFeed=!!before.rimFeed;
   }
   if(s.fga>was[1] && cur?.id===j)cur.fga=true;
   if(s.fga>was[1] && mark.has(before) && before.to.id===j){
     const from=mark.get(before);
     from.toFga=true;from.toThree=s.tpa>was[4];from.shotDelay=frame-from.catchAt;
   }
   if(s.tov>was[3] && cur?.id===j)cur.lost=true;
 }
 if(cur&&(!owner?.hasBall||G.phase!=='live'||T3.holder()!==owner))close(cur.fga||cur.attempt?'shot':cur.lost?'lost':'other');
}
assert.equal(G.phase,'over');
const stats=G.stats.map((s,i)=>Object.fromEntries(['pts','fg','fga','tp','tpa','ftm','fta','ast','tov','stl','reb','oreb'].map(k=>[k,s[k]||0])));
const out={i,seed:gameSeed,keys,plan,postPreference,score:G.score,stats,duration:round(G.time),passCount,touches};
fs.writeFileSync(path.join(dest,i+'.json'),JSON.stringify(out));
console.log(i,plan,G.score.join('-'),touches.length,touches.filter(t=>t.post>=6).length,touches.filter(t=>t.pm).length);
