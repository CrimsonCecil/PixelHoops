// 经理人「哈登等」12-27 23:19，录像 52.30 秒，防板落地面向底线，两个队友已在弧外。
'use strict';
const assert=require('node:assert/strict');
global.window=global;
let seed=83;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history','game','b5','team3','brain3','manager','managercoach','managerrotation']) require('../js/'+n+'.js');
const {manager:m,game,T3}=PH, {G,t5:A}=game,{T}=T3;
const profile=process.argv.indexOf('--profile');
if (profile>=0) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[profile+1],'utf8')));
for(let i=0;i<3;i++)m.choose(m.get().pack[0]);
function trial(key,mode,n,mirror=1){
  T3.stop();m.cancel();game.seed(seed=n);
  m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'});
  const {config,bench}=m.begin();bench.signature=null;
  const slots=['harden','mccollum',key,'scoot','avdija','clingan'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,clock:24,target:21,replay:false,brain:true},bench);
  A.checkStep(2);
  Object.assign(G,{time:55.4,phase:'live',off:1,score:[6,5],shotClock:20,chk:null,tape:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  const at=[[-.157,5.543,-.03,-1.312,4.69,96.09],[-3.523,6.545,0,0,-4.917,96.534],[-.498,13.751,-.151,2.204,1.679,95.221],[-.14,9.012,.155,-5.109,-1.54,96.396],[1.565,7.362,-4.692,1.602,2.813,96.575],[-.983,9.949,2.032,6.298,1.259,91.473]];
  if(mode==='lane')at[4]=[-2.1,9.96,0,0,0,90];
  if(mode==='close')at[4]=[-3.5,7.42,0,0,0,90];
  if(mode==='cross')at[4]=[-.9,9.96,-5,0,0,90];
  const P=G.players,[,q,h]=P;
  at.forEach(([x,y,vx,vy,face,stam],j)=>Object.assign(P[j],{x:x*mirror,y,vx:vx*mirror,vy,face:mirror===1?face:Math.PI-face,stam,speed:Math.hypot(vx,vy),z:0,vz:0,cd:0,stun:0,hasBall:false,action:null,prev:{}}));
  Object.assign(G.ball,{state:'loose',holder:-1,x:h.x,y:h.y,z:1,wasShot:true,dead:false});
  A.pickup(h);G.time=56.1;
  Object.assign(h,{landT:G.time,landS:'two',rebLandEnd:G.time+.1,cd:.1});
  Object.assign(T,{nextPass:0,nextPick:60});
  assert(G.needClear&&h.ai.boardOut&&T.brain);
  const r={}; game.seed(seed=n);
  let window, sight, choice;
  for(let i=0;i<140 && G.phase==='live' && G.off===0;i++){
    T3.tick(1/60,{});
    const w=h.ai.ballRead?.windows?.[1];
    if(w&&window===undefined){window=w;sight=w.sight;choice=w.choice;r.seen=w.seen}
    if(w&&w===window){
      assert(w.sight===sight && w.choice===choice,'同一接应机会重复抽取');
      if(w.seen&&!r.seen)r.found=true;
    }
    if(T.pass?.from===h&&r.to==null){r.to=T.pass.to.id;r.sent=i;}
    if(G.ball.state==='pass'&&T.pass?.from===h&&r.to===1)r.flight=true;
    if(q.hasBall&&r.to===1&&r.caught==null){
      r.caught=i;
      r.outside=game.isThree(q.x,q.y)&&!G.needClear&&T.lastPass?.to===q;
      r.gap=Math.min(...P.slice(3).map(d=>Math.hypot(q.x-d.x,q.y-d.y)));
    }
    if(q.action?.type==='shot')assert(!G.needClear);
    if(G.lastShot){const {who,pts,made}=G.lastShot;Object.assign(r,{who,pts,made});break;}
    if(mode!=='open'&&i===9)break;
  }
  return r;
}
for(const mirror of [1,-1]){
  const run=(key,mode='open',count=24)=>Array.from({length:count},(_,i)=>trial(key,mode,101+7919*i,mirror));
  for(const mode of ['lane','close','cross']){
    assert(run('hbeatyze01',mode,6).every(r=>r.to!==1),'中段堵线、贴防或横穿时不硬传');
  }
  const [beaty,nash,robinson]=['hbeatyze01','nash','mrobinson'].map(key=>{
    const list=run(key);
    const caught=list.filter(r=>r.flight&&r.outside&&r.sent<42);
    const shot=caught.filter(r=>r.gap>=2.35&&r.who===1&&r.pts===3);
    const result={early:caught.filter(r=>r.sent<10).length,caught:caught.length,
      turned:caught.filter(r=>r.found).length,three:shot.length,made:shot.filter(r=>r.made).length};
    console.log(mirror,key,result);
    return result;
  });
  assert(beaty.caught>=18 && beaty.turned>=3 && beaty.three>=3,'转身后重新看到弧外空位，真正传到并投出三分');
  assert(nash.early>robinson.early && nash.three>robinson.three && nash.made>0,'视野、决策和出球速度仍有差别');
}
