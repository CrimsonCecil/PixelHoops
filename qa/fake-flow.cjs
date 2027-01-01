// 真实轻点投篮后，球在手上时按传球或迈步。位置固定，只记录游戏生成的动作、手球位置和接稳。
function fakeFlow(PH, {arch='luka',step=false,wait=2,side=1,seed=73,draw,input,replay=false}={}) {
  const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
  T3.stop();game.seed(seed);
  T3.start({slots:[arch,'klay','gobert','white','herb','bam'].map(arch=>({arch,role:'human'})),local:0,
    opening:[0,0],target:21,clock:24,replay,fouls:true,travel:true});
  A.checkStep(2);
  Object.assign(G,{off:0,time:30,phase:'live',needClear:false,shotClock:16,chk:null,intro:null,freeze:0,banner:null,lastShot:null});
  const [p,q]=G.players;
  const marks=new Map();
  [[0,6.2],[4.6,7.2],[-5,9.2],[.3,8.2],[5.6,10.5],[-4.2,10.2]].forEach(([x,y],i)=>{
    const h=G.players[i],opp=G.players[(i+3)%6];
    Object.assign(h,{x:x*side,y,z:0,vx:0,vy:0,vz:0,hasBall:false,stun:0,cd:0,speed:0,face:i<3?Math.PI/2:-Math.PI/2,
      ctrl:i?'p2':'p1',prev:A.zeroInp(),action:null,opp,stam:95,post:false,gather:false,dribDead:false});
    if(i>=3)marks.set(h,opp);
  });
  Object.assign(T,{marks,defTeam:1,acquired:29,nextPass:29,nextPick:99,pass:null,lastPass:null,pick:null,switchAt:99});
  const b=G.ball;
  Object.assign(b,{x:p.x,y:p.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(p);G.needClear=false;
  const rows=[],out={arch,step,side,wait,rows};
  for(let f=0;f<85;f++){
    const o=A.zeroInp();
    if(f>=12 && f<16)o.a1=true;
    if(f===16+wait)Object.assign(o,step?{a3:true,dx:side,dy:0}:{pass:true,passKind:'chest',to:q});
    const inputs={0:o};
    input?.(f,inputs);
    T3.tick(1/60,inputs);
    const a=p.action,k=PH.dishRig(p),dist=v=>Math.hypot(v[0]-b.x,v[1]-b.y,v[2]-b.z);
    if(a?.type==='fake')out.fake??=f;
    if(a?.kind==='uu'||a?.type==='airPass')out.change??=f;
    if(T.pass?.from===p){out.sent??=f;out.to=T.pass.to.id;}
    if(q.hasBall)out.caught??=f;
    if(G.floats.some(x=>x.text==='假投真传'))out.label=true;
    rows.push({f,a:a?.type,v:a?.kind,z:+b.z.toFixed(3),shoulder:+k.shR[2].toFixed(3),held:p.hasBall,gap:+Math.min(dist(k.handL),dist(k.handR)).toFixed(3)});
    draw?.(f,G);
  }
  out.fga=G.stats[p.id].fga;
  return out;
}
if(typeof module==='object')module.exports=fakeFlow;
if(typeof require==='function' && require.main===module){
  const assert=require('node:assert/strict'),PH=require('./replay-record.cjs').load(null,()=>.42);
  for(const arch of ['luka','curry'])for(const side of [-1,1])for(const step of [false,true]){
    const r=fakeFlow(PH,{arch,side,step});
    assert(r.fake===16 && r.change===18,'中途接输入，既不等假投结束也不吞键');
    assert(!r.label && !r.fga);
    if(!step)assert(r.sent>r.change && r.caught>r.sent && r.to===1);
    const high=r.rows.filter(x=>x.f>=r.change && x.held && x.z>x.shoulder+.10);
    assert(high.length>=3,'转换后持续举球，不直接落到胸口');
    assert(high.every(x=>x.gap<.22),'举球过程中球跟着手');
    console.log(arch,side,step?'跨步':'改传',r.change,high.length,r.sent,r.caught);
  }
}
