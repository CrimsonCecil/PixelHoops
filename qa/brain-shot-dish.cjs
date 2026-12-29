// node qa/brain-shot-dish.cjs [--profile C1.json]。只布置起投和防守移动，出球、接稳和记账走完整比赛。
const assert=require('node:assert/strict'),{start}=require('./brain-teamwork.cjs');
const {game:g,T3}=PH,{G,t5:A}=g;
function play(scene='open',key='luka',seed=88){
  const ks=[key,'klay',key==='gobert'?'hartenstein':'gobert','white','herb','bam'];
  start(ks,'auto',seed,11);A.checkStep(2);
  const {T}=T3,P=G.players,[h,q]=P;
  Object.assign(G,{time:30,phase:'live',off:0,shotClock:scene==='late'?1.7:14,chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
  const slots=[[0,5.32],[4.6,7.12],[-4.4,9],[0,7.81],[2.11,7.32],[-4.35,9.63]];
  const primary=scene.startsWith('mark');
  if(primary) {
    slots[4]=[-2.8,10];
    if(scene==='markCovered')slots[5]=[4.62,7.8];
  }
  if(scene==='covered') slots[5]=[4.7,7.92];
  if(scene==='solo') slots[3]=[-4,10.42];
  const marks=new Map();
  P.forEach((p,i)=>{
    const [x,y]=slots[i],opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx:0,vy:0,speed:0,face:i>=3?-Math.PI/2:Math.PI/2,stam:92,stun:0,z:0,vz:0,opp,action:null,post:false,cd:0,prev:A.zeroInp(),gather:false,dribDead:false,off:false,hasBall:false,ctrl:i?'p2':'cpu'});
    if(i>=3)marks.set(p,opp);
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',dead:false,holder:-1,wasShot:false});
  A.pickup(h);
  Object.assign(T,{marks,acquired:29.5,defTeam:1,nextPass:29.75,nextPick:29.5,cover:null,swap:null,lastPass:null,pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null});
  Object.assign(h,{gotT:29.5,catchDribbled:true,passCatchT:null,gaUsed:true,gather:false,dribDead:false,post:false,cd:0});
  G.needClear=false;g.seed(seed);
  g._dbg.startShot(h,{...A.zeroInp(),a1:true},'a1',scene==='brake'?'pullup':'set');
  const a=h.action,z=A.zeroInp(),row={scene,key,seed,v:a.v};
  for(let f=0;f<100&&G.phase==='live';f++){
    const help=!primary && scene!=='stay' && f<=18;
    T3.tick(1/60,{3:{...z,my:primary && scene!=='markStay' ? -1 : 0,sprint:true},
      4:{...z,mx:help?-1:0,my:help?-.38:0,sprint:true}});
    if(h.action?.type==='airPass')row.arm??=f;
    if(T.pass?.from===h&&G.ball.state==='pass'){
      if(row.sent==null)assert(G.floats.some(x=>x.pid===h.id && x.text==='假投真传' && x.prominent),'实战必须显示假投真传');
      row.sent??=f;row.to=T.pass.to.id;
    }
    if(q.hasBall){row.caught=f;break}
    if(a.released){row.shoot=f;break}
  }
  return {...row,fga:G.stats[0].fga}
}

const fs=require('node:fs');
let rng=83;
const five=require('./replay-record.cjs').load(null,()=> (rng=(Math.imul(rng,1664525)+1013904223)>>>0)/2**32);
const profile=process.argv.indexOf('--profile');
if(profile>=0)five.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8')));
function play5(seed,scene='open'){
  const {T5,game}=five,{G,t5:A}=game,{T}=T5;
  T5.stop();game.seed(rng=seed);
  T5.start({home:'LAL',away:'ORL',human:-1,diff:1});
  Object.assign(T,{phase:'live',time:20,phaseT:1.2,off:0,possT:17,holdT:1.2,gt:18,trans:false,plOff:0,plUsed:true,ps:null,help:null,tipAt:-9,uDef:{1:'man'}});
  Object.assign(G,{phase:'live',time:20,off:0,needClear:false,intro:null,shotClock:scene==='late'?1.7:14,lastShot:null});
  const [h,q]=G.players;
  const slots=[[0,5.32],[4.6,7.12],[-6.88,10.6],[-4.9,5.1],[2.1,4.4],
    [0,7.81],scene==='stay'?[4.25,7.64]:[1.98,7.53,-6.6,-1.6],[-5.99,10.93],[-4.23,5.96],[-2.37,5.33]];
  if(scene==='covered')slots[9]=[4.95,7.28];
  G.players.forEach((p,i)=>{
    const [x,y,vx=0,vy=0]=slots[i];
    Object.assign(p,{x,y,vx,vy,speed:Math.hypot(vx,vy),stam:92,stun:0,cd:0,z:0,vz:0,
      action:null,hasBall:false,prev:A.zeroInp(),face:i?Math.atan2(5.32-y,-x):Math.PI/2});
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h);
  Object.assign(h,{gotT:18.8,gaUsed:true,catchDribbled:true,gather:false,dribDead:false});
  Object.assign(T,{phase:'live',off:0,holdT:1.2,possT:17,trans:false});
  for(const m of G.players.slice(1,5)){
    m.f5.opn=G.players.slice(5).every(d=>Math.hypot(d.x-m.x,d.y-m.y)>=1.8);
    m.f5.opS=19.65;
  }
  game.seed(rng=seed);
  game._dbg.startShot(h,{...A.zeroInp(),a1:true},'a1','set');
  const a=h.action,row={scene,seed};
  for(let f=0;f<90&&G.phase==='live';f++){
    T5.tick(1/60);
    if(h.action?.type==='airPass')row.arm??=f;
    if(T.ps?.from===h&&G.ball.state==='pass'&&T.ps.t>=0){row.sent??=f;row.to=T.ps.to.id}
    if(q.hasBall){row.caught=f;break}
    if(a.released){row.shoot=f;break}
  }
  return {...row,fga:G.stats[0].fga};
}
const caught=r=>r.arm>=6&&r.arm<r.sent&&r.sent<r.caught&&r.to===1&&!r.fga;
const hold=r=>r.arm==null&&r.shoot>0&&r.fga===1;
const yes=[play('open'),play('brake'),play('mark')];
const no=['stay','covered','late','solo','markCovered','markStay'].map(m=>play(m)).concat(play('open','gobert'));
const batch=Array.from({length:8},(_,k)=>play5(k+1));
const counter=['stay','late','covered'].map(m=>play5(5,m));
console.table([...yes,...no,...batch,...counter]);
assert(yes.every(caught));
assert(no.every(hold));
assert(batch.some(caught)&&batch.every(r=>caught(r)||hold(r)));
assert(counter.every(hold));
T3.stop();PH.manager.cancel();five.T5.stop();
