// node qa/brain-trapped-shot.cjs [--profile file] [--form file]
// 经理人 12-29 03:36。录像无进攻钟、随机种子与观察记忆，从假投和收势后两个相邻起点分别放手。
'use strict';
function trappedShot(PH, start) {
  const {game,T3}=PH, {G,t5:A}=game, {T}=T3;
  // 30 Hz 原片。每人依次为 x、y、水平速度、朝向和体力。以第 770 帧换球权推算剩余时间。
  const frames={
    1128:[
      [2.625,12.381,-0.817,0.882,-3.312,42.205],
      [6.223,9.811,-0.332,-0.756,4.342,95.075],
      [1.836,8.468,-2.278,0.22,-3.128,87.051],
      [1.748,11.322,-2.224,5.287,1.786,68.231],
      [5.501,10.694,-1.388,-3.474,-14.517,96.971],
      [2.081,9.479,-3.14,-0.267,-15.623,96.953],
    ],
    1136:[
      [2.617,12.39,0,0,-3.157,49.989],
      [6.479,10.59,1.594,4.662,1.314,94.137],
      [0.748,9.187,-5.069,4.123,-3.764,85.021],
      [1.658,12.247,0.002,0.889,-0.166,69.774],
      [5.477,10.534,1.144,2.014,-13.85,96.949],
      [1.247,9.9,-1.771,3.797,-17.152,96.096],
    ],
  };
  return function run({frame=1136,side=1,shift=0,seed=21,arch='vassell',mode='tape',clock=24-(frame-770)/30}={}){
    start([arch,'mosesmoody','mrobinson','lavine','kmurray','cardwell'],'auto',seed,21);
    A.checkStep(2);
    const P=G.players,[h,m,r,d,b,w]=P,marks=new Map(),got=39.5;
    Object.assign(G,{phase:'live',off:0,score:[2,2],time:frame===1128?41.2:41.467,shotClock:clock,
      chk:null,intro:null,banner:null,needClear:false,clearOk:null,lastShot:null});
    P.forEach((p,i)=>{
      const [x,y,vx,vy,face,stam]=frames[frame][i],opp=P[(i+3)%6];
      Object.assign(p,{x:side*(x+shift),y,vx:side*vx,vy,face:side>0?face:Math.PI-face,speed:Math.hypot(vx,vy),stam,
        stance:i===3,z:0,vz:0,stun:0,cd:0,action:null,hasBall:false,opp,post:false,prev:A.zeroInp(),
        dribDead:false,gather:false,cutUntil:0,screen3:false,off:false});
      if(i>=3)marks.set(p,opp);
    });
    const place=(p,x,y,vx=0,vy=0)=>Object.assign(p,{x:x*side,y,vx:vx*side,vy,speed:Math.hypot(vx,vy)});
    if(mode==='open'){place(d,4.08,7.5);place(r,-2.22,7.96);place(w,-1.98,8.85)}
    if(mode==='blind'){place(d,1.65,12.25);place(w,2.27,11.57);place(m,6.38,11.88);place(b,3.2,7)}
    if(mode==='locked'){
      place(d,1.65,12.25);place(w,2.27,11.57);
      place(m,6.38,11.88);place(b,4.55,12.14);place(r,.75,9.19);
    }
    if(mode==='chase'||mode==='away'){
      place(d,1.65,12.24);place(w,4.11,12.34,mode==='chase'?-5.3:5.3);
      place(m,6.48,10.59);place(b,6.4,11.39);place(r,-1,12.1);
    }
    for(const [p,q] of marks)Object.assign(p.ai,{hx:q.x,hy:q.y});
    Object.assign(G.ball,{x:h.x,y:h.y,z:1.04,state:'loose',holder:-1,dead:false,wasShot:false});
    A.pickup(h);G.needClear=false;
    Object.assign(T,{marks,acquired:29.267,defTeam:1,nextPass:got+.4,nextPick:got-.5,cover:null,swap:null,
      lastPass:{from:r,to:h,at:got,returns:1,fromSpot:{x:3.84*side,y:6.6}},
      pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,screenMarks:new Map()});
    Object.assign(h,{gotT:got,passCatchT:got,gaCatch:got,catchT:got,catchHold:false,catchDribbled:true,gaUsed:true,
      dribDead:true,gather:true,passQuality:.7,fakeRun:1,fakeT:41.2,uuFake:{until:41.2+.26+game.K.uuWin,def:-1,bitUntil:-1}});
    if(frame===1128)h.action={type:'fake',t:0,T:.26,jf:false};
    T.brain.reset();game.seed(seed);
    const row={frame,side,shift,mode,seed,arch,clock};
    let k=0;
    const step=A.step;
    A.step=function(inputs,...args){
      // 双线封死的反例只让其余五人松开按键，持球人仍由大脑处理，接触与出手照常结算。
      if(mode==='locked')for(const p of P)if(p!==h)inputs[p.id]=A.zeroInp();
      if(h.hasBall && !h.action && row.sent==null){
        const o=inputs[h.id];
        if(!h.dribDead || o.a3 || Math.hypot(o.mx,o.my)>.01)row.illegal=k;
      }
      return step.call(this,inputs,...args);
    };
    try{
      for(;k<Math.min(230,clock*60+8)&&G.phase==='live'&&G.off===0;k++){
        const prev=T.pass,ready=h.hasBall&&!h.action;
        T3.tick(1/60,{});
        const c=T.brain.last?.[h.id];
        if(ready && c){
          row.first??=c.kind;
          if(c.kind==='wait')row.wait??=k;
          if(h.action?.type==='shot')row.lift=k;
        }
        if(T.pass?.from===h && row.sent==null){
          const o=c?.options.find(q=>q.kind==='pass' && !q.blocked && q.pass===T.pass.kind && q.to===T.pass.to.id);
          Object.assign(row,{sent:k,to:T.pass.to.id,kind:T.pass.kind,margin:o&&o.passLine-o.passLimit,sight:o?.sight});
        }
        if(T.pass?.from===h && T.pass.t>=0)row.released??=k;
        if(prev?.from===h && prev!==T.pass){
          if(T3.holder()!==prev.to || T.lastPass?.from!==h || T.lastPass.to!==prev.to || prev.to.passCatchT!==T.lastPass.at)break;
          row.caught=k;
        }
        if(k>row.caught){
          const next=T.brain.last?.[row.to];
          if(next && next.kind!=='wait'){row.next??=next.kind;if(clock>3)break}
        }
        if(G.lastShot){row.shot=G.lastShot.who;row.release=k;break}
      }
    }finally{A.step=step}
    row.lost=G.stats[0].tov;
    return row;
  };
}
function checkTrappedShot(run){
  const results=[];
  function verify(r,ok){if(!ok || r.illegal!=null)throw Error(JSON.stringify(r));results.push(r)}
  const delivered=r=>r.sent>r.wait && r.released>r.sent && r.caught>r.released && r.next && !r.lost &&
    r.margin>=0 && ['focus','edge'].includes(r.sight) && r.shot==null;
  for(const side of [1,-1]){
    const trial=opts=>run({side,...opts});
    for(const shift of [0,.03,.04]){
      const r=trial({shift});
      verify(r,r.first==='wait' && delivered(r));
    }
    const pump=trial({frame:1128});
    verify(pump,pump.to===2 && delivered(pump));
    const blind=trial({mode:'blind'});
    verify(blind,blind.first==='wait' && blind.to===1 && delivered(blind));
    const chase=trial({mode:'chase'});
    verify(chase,chase.first==='wait' && delivered(chase));
    for(const opts of [{mode:'open'},{mode:'away'},{clock:.81}]){
      const r=trial(opts);
      verify(r,r.lift===0 && r.shot===0 && r.release<r.clock*60 && r.sent==null);
    }
    for(const arch of ['kyrie','nash','lebron','shaq']){
      const r=trial({arch,seed:3});
      verify(r,delivered(r));
    }
    const denied=trial({mode:'locked'});
    verify(denied,denied.first==='wait' && denied.lift>0 && denied.sent==null &&
      denied.shot===0 && denied.release<180);
    const brake=trial({seed:6});
    verify(brake,delivered(brake));
    const late=trial({seed:6,clock:2.45});
    verify(late,late.sent>late.wait && late.released>late.sent && late.caught>late.released &&
      late.margin>=0 && late.shot===late.to && late.release<late.clock*60 && !late.lost);
  }
  return results;
}
if(typeof module!=='undefined'){
  module.exports={trappedShot,checkTrappedShot};
  if(require.main===module){
    const {start}=require('./brain-teamwork.cjs');
    const form=process.argv.indexOf('--form');
    if(form>=0)require('../js/form.js').apply(PH,JSON.parse(require('node:fs').readFileSync(process.argv[form+1],'utf8')));
    console.log(JSON.stringify(checkTrappedShot(trappedShot(PH,start))));
  }
}
