// 5 种起手 × 左右持球手 × 8 个方向。用真实手掌和肩关节验线，不按动作标签计数。
'use strict';
if (typeof window==='undefined') require('./brain-teamwork.cjs');
function checkPassDirection(PH) {
  const {game,AirPass,dishRig,render}=PH, G=game.G;
  const angle=(x,y)=>Math.abs(Math.atan2(Math.sin(x-y),Math.cos(x-y)))*180/Math.PI;
  const round=x=>+x.toFixed(3);
  const rows=[];
  function take(form,hand,degrees,key) {
    const p=game.t5.makePlayer(0,key,'p1'), q=game.t5.makePlayer(1,'klay','cpu');
    const left=hand==='L', ground=form==='gather'||form==='fake';
    const a={type:form==='gather'?'layup':form,inSteps:form==='gather',t:.12,hand:left?-1:1,lefty:left};
    p.tm=q.tm=0;
    Object.assign(p,{x:0,y:7,z:ground?0:.4,vz:ground?0:2.9,face:Math.PI/2,action:a,hasBall:true});
    const dest=p.face+Math.PI*degrees/180;
    const target={x:p.x+5*Math.cos(dest),y:p.y+5*Math.sin(dest)};
    // 预计传向移动中的队友。此刻人和接球点相差约 17 度。
    Object.assign(q,{x:p.x+5*Math.cos(dest+.3),y:p.y+5*Math.sin(dest+.3)});
    const start=dishRig(p)['hand'+hand];
    const b={x:start[0],y:start[1],z:start[2]+.08,state:'held',holder:p.id,dead:false};
    Object.assign(G,{mode:'t3',phase:'live',off:0,players:[p,q],ball:b});
    const act=AirPass.begin(p,q,a,target), row={form,hand,degrees,key};
    let count=0;
    for(let f=1;f<=56 && p.action;f++) {
      if(act.t>=act.T)p.z=0;
      AirPass.step(p,1/60,(action,origin)=>{
        const k=dishRig(p), u=k['hand'+hand], v=k['fg'+hand];
        const shoulder=Math.atan2(k.shR[0]-k.shL[0],k.shL[1]-k.shR[1]);
        const tip=Math.atan2(v[1]-u[1],v[0]-u[0]);
        const gap=Math.hypot(u[0]-origin.x,u[1]-origin.y,u[2]-origin.z);
        Object.assign(row,{f,prep:round(act.releaseAt*1000),shoulder:round(angle(dest,shoulder)),
          finger:round(angle(dest,tip)),eye:round(angle(dest,PH.headYaw(p))),gap:round(gap)});
        if(gap>render.BALL_R || gap<.02 || row.shoulder>6 || row.finger>1 || row.eye>1)
          throw Error(JSON.stringify(row));
        count++; b.state='pass'; b.holder=-1; p.hasBall=false;
      });
    }
    if(count!==1 || p.action || p.pose.passHands?.dish)throw Error('离手或收势异常 '+JSON.stringify(row));
    rows.push(row);
    return row;
  }
  for(const form of ['shot','fake','gather','layup','dunk'])
    for(const side of ['L','R'])for(let deg=-135;deg<=180;deg+=45)take(form,side,deg,'kobe');
  for(const form of ['layup','shot']){
    const grades=['nash','kobe','gobert'].map(k=>take(form,'R',90,k));
    if(!grades.every((r,i)=>i===0 || r.prep>grades[i-1].prep))throw Error(JSON.stringify(grades));
  }
  return rows;
}
if(typeof module!=='undefined'&&require.main===module)console.log(JSON.stringify(checkPassDirection(PH)));
