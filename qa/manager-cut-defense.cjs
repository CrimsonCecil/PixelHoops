// node qa/manager-cut-defense.cjs [--profile file]
// 19:00 两次相同开球后的翼侧切入，保留真实碰撞。只给初始站位和速度，不指定后续决策。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
global.window=global;let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require(path.join(root,'js',n+'.js'));
const {manager:m,game,T3}=PH, {G,t5:A}=game, {T}=T3;
const cfg=process.argv.indexOf('--profile');
if(cfg>=0) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[cfg+1],'utf8')));
for(let i=0;i<3;i++)m.choose(m.get().pack[0]);
const H=A.HOOP, dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const round=v=>+v.toFixed(2);
function open({brain=false,n=158,arch='porzingis',off='zubac',plan='cut',side=1,motion=0}={}) {
 T3.stop();m.cancel();game.seed(seed=n);
 assert(m.plan({core:-1,attack:plan,defense:'auto',switchRule:'auto'}));
 const {config,bench}=m.begin();bench.foe.plan={...bench.foe.plan,defense:'auto',attack:'auto',core:-1};
 const keys=['haliburton','jalenslawson',off,'hart','kuminga',arch];
 T3.start({...config,clock:24,target:21,replay:false,brain,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
 A.checkStep(2);const P=G.players,h=P[0],q=P[2],d=P[5];
 Object.assign(G,{time:30,phase:'live',off:0,score:[0,0],shotClock:24,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
 const marks=new Map();
 P.forEach((p,i)=>{
  const opp=P[(i+3)%6],x=[0,-6.8,6.8,0,-6.12,6.12][i]*side,y=[4.65,9,9,7,10.95,10.95][i];
  Object.assign(p,{x,y,opp,vx:0,vy:0,speed:0,face:i>=3?-Math.PI/2:Math.PI/2,stam:90,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
  if(i>=3)marks.set(p,opp);
 });
 Object.assign(q,{vx:-motion*side,vy:motion*.5,speed:Math.hypot(motion,motion*.5)});
 Object.assign(G.ball,{x:0,y:4.65,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
 A.pickup(h);G.needClear=false;
 Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:30,nextPick:32,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
 const a={brain,arch,side,motion,stun:0};
 game.seed(seed=n);
 for(let f=0;f<128&&G.off===0&&G.phase==='live';f++){
  T3.tick(1/60,{});
  if(f===7)a.start=round(6.12-Math.abs(d.x));
  if(f===15){a.cut=round(6.8-Math.abs(q.x));a.adv=round(dist(q,H)-dist(d,H));}
  if(f<36&&!q.hasBall)a.stun=Math.max(a.stun,d.stun);
  if(f===30)a.net=round(dist(q,H)-dist(d,H));
  if(T.pass?.to===q)a.sent??=f;
  if(q.hasBall)a.catch??=f;
  if(q.action?.type==='dunk')a.dunk??=f;
  if(G.stats[q.id].fga>0){a.fga=f;break;}
 }
 return a;
}

const cases=[];
for (const brain of [false,true]) for(const side of [1,-1]) {
  const trial=(arch,motion)=>open({brain,arch,side,motion});
  const big=trial('porzingis'), anchor=trial('gobert'), wing=trial('kawhi'), shooter=trial('strus');
  assert(big.cut>.65 && big.stun===0 && big.net>.35,'切入启动后盯人须实际守到筐侧，避免迎面相撞');
  assert(anchor.start>big.start+.04 && anchor.adv>big.adv+.14,'护筐意识影响第一步和抢位深度');
  assert(wing.start>shooter.start+.06 && wing.adv>shooter.adv+.24,'同样的切入，强弱侧翼预判和脚步不同');
  const run=trial('porzingis',4.8), fade=trial('porzingis',-2.4);
  assert(run.start>fade.start+.13 && run.start>big.start+.1,'防守人应根据进攻人已有的切入速度预判，不提前读指令');
  cases.push(big,anchor,wing,shooter,run,fade);
}
console.log('弧顶开球后的内侧卡位和切入对照通过', {cases:cases.length, catches:cases.filter(v=>v.catch!=null).length,
  shots:cases.filter(v=>v.fga!=null).length});

// 原版经理人近筐交接。协防已分配，手递手在 CPU 移动前出球，此刻场上没有持球人。
function closeout(side,y,guardX){
  T3.stop();m.cancel();game.seed(seed=7181);
  assert(m.plan({attack:'auto',defense:'auto',core:-1}));
  const keys=['robwilliams','jgreen','markkanen','kgeorge','strus','nurkic'];
  const {config,bench}=m.begin();
  T3.start({...config,clock:24,target:21,replay:false,brain:false,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  A.checkStep(2);
  const [h,to]=G.players, marks=new Map();
  const at=[[0,y],[1.42,y],[guardX+1,y+.6],[-1.4,y-1],[5.8,6.5],[guardX,y+.6]];
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:14,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  G.players.forEach((p,i)=>{
    Object.assign(p,{x:side*at[i][0],y:at[i][1],vx:0,vy:0,stun:0,speed:0,opp:G.players[(i+3)%6],action:null,cd:0});
    if(i>=3)marks.set(p,p.opp);
  });
  Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,
    handoff:{h,to,spot:{x:side*1.42,y},until:G.time+.3}});
  assert(h.hasBall);
  T3.tick(1/60,{});
  const helper=T.cover?.helper.id;
  assert(T.pass?.to===to&&!T3.holder(),'递球时有一个双方都未持球的过渡帧');
  for(let i=0;i<40&&!to.hasBall;i++) T3.tick(1/60,{});
  assert(to.hasBall,'交接后接球人要实际拿到球');
  return helper;
}
for(const side of [-1,1])for(const x of [3.6,4.7]){
  assert.equal(closeout(side,10.1,x),5,'协防与手递手同一帧发生');
  assert.equal(closeout(side,8.9,x),undefined,'远离篮筐时保留对位');
}
