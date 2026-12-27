// PIXEL HOOPS - 动作推进：实测机位的空间位移、分层透视、边界、同一触点与一传退镜。
const assert = require('node:assert/strict');
const P=require('./replay-record.cjs').load(null,()=>.36),R=P.render,T=P.TUNE,G=P.game.G;
if(process.argv[2]) T.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
P.game.newGame({mode:'2p',arch0:'zion',arch1:'ad',target:21,fouls:false});
const near=(a,b,e=1e-7)=>assert(Math.abs(a-b)<e,`${a} != ${b}`);
const base={x:0,y:-12,z:6,F:400,ox:0,oy:0,ca:1,sa:0,yaw:0,fy:1,fz:0,uy:0,uz:1};
const q={x:1,y:12,z:3,id:0};
Object.assign(G,{phase:'live',replay:null,hero:null,cutin:null,cz:null,intro:null});G.vopt.close=true;
G.players.forEach((p,i)=>Object.assign(p,{off:i!==0,ring:i===0,x:1,y:12,z:0,h:2,vx:0,vy:0}));
Object.assign(G.ball,{...q,state:'held',holder:0,dead:false,wasShot:false});
function shot(hits,hud,lead=0){
  Object.assign(R.cam,base);G.fx.actionZoom=hits;
  const a=hits[0],x=a.ax??a.x,y=a.ay??a.y,z=a.az??a.z;
  const points=[[x,y,z],[-1,6,0],[2,15,0]],before=points.map(v=>R.proj(...v));
  const active=R.actionCamera(G,null,hud,lead),after=points.map(v=>R.proj(...v)),c=R.cam;
  near(base.F,c.F);near(base.oy,c.oy);near(base.ox,c.ox);near(base.fz,c.fz);
  return {active,distance:Math.hypot(c.x-base.x,c.y-base.y,c.z-base.z),before,after};
}
for(const [mode,prefix] of [['2p','l1_'],['t3','t3_'],['t5','t5_']]){
  G.mode=mode;assert.equal(T.get(prefix+'camDollyOn'),1);
  for(const [kind,d,inT,hold,back] of [['Dunk',3.9,.18,.06,.40],['Block',4.5,.12,.04,.32],['Steal',1.35,.10,0,.24]]){
    near(T.get(prefix+'camDolly'+kind),d);
    const a={...q,kind,t:0,...(kind==='Steal'?{ax:.75,ay:12,az:1.35}:{})};
    near(shot([a]).distance,0);a.t=inT;const peak=shot([a]);near(peak.distance,d);
    near(peak.after[0].x,peak.before[0].x);near(peak.after[0].y,peak.before[0].y);
    assert(peak.after[1].s/peak.before[1].s>peak.after[2].s/peak.before[2].s,'近地面与远地面有真实视差');
    near(shot([{...a,t:inT+hold+back/2}]).distance,d/2);
    near(shot([{...a,t:inT+hold+back}]).distance,0);
    // 远景留足机位空间，实际走满新行程，再按选择的倍率退回。
    const savedY=base.y; base.y=-25;
    for (const pace of [3,6]) {
      T.set(prefix+'camDollyPace',pace);
      T.set(prefix+'camDolly'+kind,18);
      near(shot([{...a,t:inT*pace}]).distance,18);
      near(shot([{...a,t:(inT+hold+back/2)*pace}]).distance,9);
      near(shot([{...a,t:(inT+hold+back)*pace}]).distance,0);
    }
    base.y=savedY;T.reset(prefix+'camDollyPace');
    T.set(prefix+'camDolly'+kind,0);near(shot([a]).distance,0);T.reset(prefix+'camDolly'+kind);
  }
}
const hit={...q,kind:'Block',t:.14},steal={...q,kind:'Steal',t:.10};
G.mode='t3';near(shot([hit,steal]).distance,4.5);
// 抢断触点随球一起靠近左右边线。近景提前收住推进，回到场内仍能走满原行程。
base.F=400*2.87;base.z=q.z;
for(const side of [-1,1]){
  const push=margin=>{
    const x=side*((R.W/2-margin*Math.min(R.W,R.H))*(q.y-base.y)/base.F-R.BALL_R);
    G.ball.x=x;
    return shot([{...steal,x}]).distance;
  };
  near(push(.04),0);near(push(.12),1.35/2);near(push(.20),1.35);
}
G.ball.x=q.x;base.F=400;base.z=6;
near(shot([{...hit,t:0}],null,.14).distance,4.5);near(shot([{...hit,t:0}],null,1.2).distance,0);
near(shot([{...steal,releaseAt:.10,t:.16}]).distance,1.35/2);near(shot([{...steal,releaseAt:.10,t:.221}]).distance,0);
T.set('t3_camDollyPace',1.5);near(shot([{...hit,t:.09}]).distance,2.25);T.reset('t3_camDollyPace');
for(const field of ['replay','intro','cutin']){G[field]={};near(shot([hit]).distance,0);G[field]=null;}
G.hero={winCue:true};near(shot([hit]).distance,0);G.hero=null;
Object.assign(G.ball,{x:-6.6,y:0,z:6});const limited=shot([hit]);
assert(limited.distance<4.5);const edge=R.proj(G.ball.x,G.ball.y,G.ball.z);
assert(edge.x-edge.s*R.BALL_R>=Math.min(R.W,R.H)*.04-.01,'保护边线活球');
Object.assign(G.ball,{x:0,y:0,z:7});const top=shot([hit],{x0:160,x1:320,y1:90});
const bp=R.proj(G.ball.x,G.ball.y,G.ball.z);assert(top.distance<4.5 && bp.y-bp.s*R.BALL_R>=93-.01,'避免把原本可见的球推到比分牌后面');
G.mode='cpu';G.cz={};near(shot([hit]).distance,0);G.cz=null;
// 单挑近机位原本就会把空中封盖的触点切在上沿；推进要把它带回来，而不是被边缘保护整段取消。
Object.assign(base,{x:0,y:0,z:4.84,F:652,oy:10,fy:Math.cos(.36),fz:-Math.sin(.36),uy:Math.sin(.36),uz:Math.cos(.36)});
const high={...hit,x:0,y:11.3,z:3.55};Object.assign(G.ball,high);Object.assign(G.players[0],{x:0,y:11,z:1.1});
const recover=shot([high],{x0:130,x1:350,y1:16});
assert(recover.before[0].y<0 && recover.distance>1 && recover.after[0].y>16,'实际抬升机位，让原本出画的触点回到比分牌下方');
// 街区实战扣篮被盖，主控还在空中。旧构图在这组近景参数下把不同的推进行程都截在不到半米。
G.mode='t3';R.resize(480,300);
const pitch=21.5*Math.PI/180;
Object.assign(base,{x:-.163,y:-7.58,z:9.2,F:400*2.62,oy:10,fy:Math.cos(pitch),fz:-Math.sin(pitch),uy:Math.sin(pitch),uz:Math.cos(pitch)});
const block={kind:'Block',x:-.503,y:11.968,z:2.43,id:1,t:.12};
Object.assign(G.ball,block,{state:'loose',holder:-1});
Object.assign(G.players[0],{x:.126,y:12.045,z:2.496,h:1.753,ring:true});
Object.assign(G.players[1],{x:-1.091,y:11.694,z:1.227,h:2.108,off:false,ring:false});
let previous=0;
for(const meters of [0,1,3,4.5,6,9,12,18]){
  T.set('t3_camDollyBlock',meters);
  const frame=shot([block],{x0:154,x1:326,y1:16});
  if(meters<=6)near(frame.distance,meters,.01);
  assert(frame.distance>=previous-.01 && frame.distance<=meters+.001);
  previous=frame.distance;
  for(const p of G.players) for(const z of [p.z,p.z+p.h]){
    const at=R.proj(p.x,p.y,z);
    assert(at.x>=0 && at.x<=R.W && at.y>=16 && at.y<=R.H,'主控与盖帽人应留在画内');
  }
}
assert(previous>6 && previous<18,'近景推进应越过旧上限，构图不足时仍须收住');
T.load({l1_camImpactOn:0,t3_camDollyOn:0,t5_camDollyDunk:2.75});
assert.equal(T.get('t3_camImpactOn'),1);assert.equal(T.get('l1_camImpactOn'),0);assert.equal(T.get('t3_camDollyOn'),0);
assert.equal(T.get('t5_camDollyOn'),1);near(T.get('t5_camDollyDunk'),2.75);near(T.get('t3_camDollyDunk'),3.9);
console.log('PASS 3 个赛制：三种真实行程和回稳时间、透视、单项关闭、倍率、边线与比分牌保护、快传退出、旧档与赛制隔离。');
