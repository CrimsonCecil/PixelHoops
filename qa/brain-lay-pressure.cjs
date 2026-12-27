// node qa/brain-lay-pressure.cjs [--root DIR] [--profile FILE] [--json] [--observe]
// 大脑 3v3，清球后的几何设置沿用 chase-drill。进攻人只按方向和投篮，领防 CPU 自主起跳。
// --observe 可对照改动前引擎，仍核对动作、封盖、罚球、记账和空篮。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const opt=(k,d)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:d;
const root=path.resolve(opt('--root',path.join(__dirname,'..'))),file=k=>path.join(root,'js',k+'.js');
global.window=global;
let seed=1;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','brain3'])require(file(n));
const {game:gm,T3}=PH,{G,t5:A}=gm,{T}=T3,H=A.HOOP;
const profile=opt('--profile'); if(profile) PH.TUNE.load(JSON.parse(fs.readFileSync(profile,'utf8')));
const round=v=>Math.round(v*1000)/1000;
function trial(sh,key,scene,side,sd){
  const floater=scene==='floater',pace=scene==='drive'?3.8:0;
  const depth=floater?3.1:scene==='drive'?1.24:1.12;
  const lag=scene==='open'?4.5:floater?-1.7:-.82;
  T3.stop(); gm.seed(seed=sd);
  const slots=[sh,'klay','markkanen',key,'holiday','jjj'].map((arch,i)=>({arch,role:i===3?'cpu':'human'}));
  T3.start({slots,clock:24,brain:true,target:21,replay:false}); A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:14,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const P=G.players,h=P[0],d=P[3],marks=new Map();
  const fx=-.28*side,fy=Math.sqrt(1-fx*fx),x=H.x-depth*fx,y=H.y-depth*fy;
  const at=[[x,y,fx*pace,fy*pace],[-6.5*side,9],[6.5*side,9],[x-lag*fx,y-lag*fy],[-5.5*side,9],[5.5*side,9]];
  P.forEach((p,i)=>{
    const [x,y,vx=0,vy=0]=at[i],opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx,vy,speed:Math.hypot(vx,vy),stam:82,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,face:Math.atan2(fy,fx)});
    if(i===3&&lag<0)p.face=Math.atan2(h.y-p.y,h.x-p.x);
    if(i>=3)marks.set(p,opp);
  });
  assert.equal(h.arch.key,sh);assert.equal(d.arch.key,key);
  assert(T.brain);assert.equal(d.ctrl,'cpu');
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h); G.needClear=false;
  Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
  gm.seed(seed=sd);
  // 只调整初始站位和速度。未调用动作调试入口、未改球员属性、未关闭盖帽。
  const row={sh,key,scene,side,sd,lay:h.r.lay,close:h.r.close};
  let a,info;
  for(let f=1;f<=150;f++){
    const dir=floater?-1:1,hold=!a||a.inSteps||a.t+1e-8<a.ideal;
    T3.tick(1/60,{0:{...A.zeroInp(),mx:fx*dir,my:fy*dir,a1:hold}});
    if(!a&&h.action){
      a=h.action; Object.assign(row,{type:a.type,variant:a.v,start:f});
    }
    if(a&&h.z>.05)row.air??=f;
    if(d.action?.type==='block'&&!d.action.reb)row.jump??=f;
    if(G.ball.state==='shot')row.release??=f;
    if(!info&&G.lastShot?.who===0){
      info=G.lastShot;
      Object.assign(row,{tk:round(a.tk),raw:round(info.contest),prob:round(info.prob),green:!!info.green});
    }
    if(info&&(G.ball.state!=='shot'||G.ft||G.phase!=='live')){
      const s=G.stats[0],q=G.stats[3];
      Object.assign(row,{end:f,fga:s.fga,fg:s.fg,pts:G.score[0]-2,blk:q.blk||0,pf:q.pf||0,and:G.ft?.and||0,ft:G.ft?.total||0});
      break;
    }
  }
  assert(info&&row.end&&row.air,'终结须实际离地并结算');
  assert.equal(row.type,'layup');
  assert.equal(row.variant,floater?'floater':scene==='drive'?'normal':'power');
  if(scene==='drive')assert(row.tk>0&&row.tk<1.4,'应进入非强起的贴筐样本');
  assert(row.release||row.blk,'必须实际离手或在手中被盖');
  assert.equal(row.pts,2*row.fg);
  assert.equal(row.fga,Number(!row.pf||row.fg>0));
  assert.equal(row.blk,Number(!!info.blocked));
  if(row.blk)assert(row.jump&&row.jump<row.end&&!row.pf&&!row.fg,'封盖应来自真实起跳并排除进球与罚球');
  if(row.pf)assert(row.ft===(row.fg?1:2)&&row.and===(row.fg?2:0),'犯规后核对罚球与 2+1');
  if(row.release)assert(row.prob>=0&&row.prob<=1);
  return row;
}
function summarize(a){
 const sum=k=>a.reduce((s,x)=>s+(x[k]||0),0),released=a.filter(x=>x.release);
 const mean=k=>round(released.reduce((s,x)=>s+x[k],0)/released.length);
 return {n:a.length,actions:[...new Set(a.map(x=>x.variant))],fga:sum('fga'),fg:sum('fg'),pf:sum('pf'),blk:sum('blk'),release:released.length,
   jump:a.filter(x=>x.jump).length,contest:mean('raw'),prob:mean('prob'),tk:mean('tk')};
}
const rows=[],summary={};
const samples=16;
for(const [sh,key,scene] of [
 ['nurkic','robwilliams','power'],['jokic','robwilliams','power'],['jalensmith','robwilliams','power'],
 ['nurkic','strus','power'],['nurkic','robwilliams','open'],
 ['nurkic','robwilliams','drive'],['kyrie','robwilliams','drive'],
 ['curry','robwilliams','floater'],['curry','strus','floater']
]){
 const a=[];
 for(let i=0;i<samples;i++)for(const side of [-1,1])a.push(trial(sh,key,scene,side,(82131+Math.imul(i,2654435761))>>>0));
 summary[[sh,key,scene].join('/')]=summarize(a);rows.push(...a);
}
const [weak,strong,similar,small,open,close,guard,floatBig,floatSmall]=Object.values(summary);
// 按能力分别形成不同干扰；另对同侧、同种子、都迎着重干扰真实离手的成对样本检查上限。
const paired=[];
for(let i=0;i<2*samples;i++){
  const a=rows[i],b=rows[i+2*samples];
  if(a.release&&b.release&&a.raw>=.5&&b.raw>=.5)paired.push([a,b]);
}
assert(weak.contest>.65&&weak.jump&&strong.jump&&paired.length>=6,'正面领防应实际形成压力');
const matched=round(paired.reduce((n,[a,b])=>n+b.prob-a.prob,0)/paired.length);
assert(weak.contest>small.contest+.2&&small.prob>weak.prob,'换较小防守人必须重新读干扰');
assert(open.contest<.10&&open.prob>.94&&open.fg>weak.fg,'空篮应正常终结');
assert(close.blk+guard.blk>0&&close.release>0&&guard.release>0,'覆盖贴筐离手和真实封盖');
assert(floatBig.release&&floatSmall.release&&floatSmall.prob>floatBig.prob,'抛投仍受实际防守影响');
if(!process.argv.includes('--observe')){
  // 比较真实离手时的得分概率，避免小样本进球数倒挂。实际得分和被盖已逐球核对。
  assert(strong.prob>weak.prob+.06&&matched>.06,'近投高、上篮弱者在强干扰下不应压过全面终结者');
  assert(similar.prob>=weak.prob-.05,'近投与上篮接近的球员不应额外吃亏');
  assert(close.prob<guard.prob-.05,'贴筐非强起也必须体现上篮能力');
}
if(process.argv.includes('--json'))console.log(JSON.stringify({summary,matched,nPairs:paired.length,rows}));
else console.table(summary);
