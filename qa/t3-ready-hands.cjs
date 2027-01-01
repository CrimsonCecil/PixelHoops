// node qa/t3-ready-hands.cjs [--profile C1.json]
// 原片第 27 场 F10831。只还原送球当拍，之后由比赛推进，含回放记录。
'use strict';
if (typeof window==='undefined') require('./brain-teamwork.cjs');
function checkReady(PH,stage,trace) {
  const {game,T3}=PH,{G,t5:A}=game,{T}=T3;
  const angle=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
  const rows=[];
  for (const side of [1,-1]) for (const [key,move,guard] of [
    ['jwells',false,false],['klay',false,false],['jwells',true,false],['jwells',true,true]]) {
    const keys=['jerome',key,'edey','lebron','curry','jokic'];
    stage({keys,side,seed0:7282,
      at:[[-3,9.38],[-3.4,6.32],[5,9],[0,11],guard?[-3.15,7.75]:[-6,10],[6,11]],
      run(){
        const [from,p]=G.players,b=G.ball;
        for (const q of G.players) q.ctrl='p1';
        p.face=side===1?4.42:Math.PI-4.42;
        Object.assign(p.pose,{neckYaw:-1.36*side,lookTwist:-.98*side,yaw:0});
        from.hasBall=false;
        Object.assign(b,{holder:-1,state:'pass',lastTouch:0,x:-3*side,y:9.38,z:1.78});
        const aim=A.catchPt(p);
        T.pass={from,to:p,kind:'chest',air:true,finishFeed:true,x:b.x,y:b.y,z:b.z,t:0,windup:0,
          tx:aim.x,ty:aim.y,tz:aim.z,duration:.26,ap:.08,error:0,fromSpot:{x:from.x,y:from.y}};
        let prev=PH.headYaw(p),last=prev;
        const row={side,key,move,guard,turn:0,replay:0,peak:0,travel:0,away:0};
        for(let i=0; i<50 && (T.pass || i<row.end+6); i++){
          T3.tick(1/60,{1:{...A.zeroInp(),mx:move ? .65*side : 0}});
          const snap=G.rec.at(-1).p[1],head=PH.headYaw(p),rec=PH.headYaw(snap),k=PH.rig(p);
          row.turn=Math.max(row.turn,angle(prev,head));
          row.replay=Math.max(row.replay,angle(last,rec));
          // 只看最大角速度会漏掉匀速转错方向。移动时也须沿短弧朝向来球侧。
          const origin=Math.atan2(9.38-p.y,-3*side-p.x);
          if(i<6 && T.pass) {
            row.away=Math.max(row.away,angle(head,origin),angle(rec,origin));
            if(i===4) row.aligned=angle(head,origin);
          }
          prev=head;last=rec;
          if(T.pass && p.pose.passHands?.receive){
            row.first??=i;
            row.peak=Math.max(row.peak,(k.handL[2]+k.handR[2])/2);
            row.travel=Math.max(row.travel,Math.abs(p.x+3.4*side));
          }
          if(!T.pass && row.end==null) {
            row.end=i;
            row.caught=p.hasBall;
            row.state=b.state;
            if(p.hasBall)row.gap=Math.max(...[k.handL,k.handR].map(h=>Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z)));
          }
          if(trace)trace(i,row,keys);
        }
        rows.push(row);
      }});
  }
  return rows;
}
// 接球手势消失后立即转背身。保留背身控制，检查接球后的头部和回放。
function checkPost(PH,stage) {
  const {game,T3}=PH,{G,t5:A}=game,rows=[];
  const gap=(a,b)=>Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)));
  for(const side of [-1,1]) stage({
    keys:['jokic','curry','lebron','edey','jerome','jwells'],side,
    at:[[3.2,12.2],[0,5],[5,6],[2.3,12.3],[0,7],[6,9]],
    run(){
      const p=G.players[0];
      p.post=true;p.passCatchT=G.time-.016;
      p.face=side===1?0:Math.PI;
      Object.assign(p.pose,{neckYaw:-1.2*side,lookTwist:0,yaw:0});
      const from=PH.headYaw(p);
      T3.tick(1/60,{0:{...A.zeroInp(),post:true}});
      rows.push({side,post:p.post,gap:gap(from,PH.headYaw(p)),replay:gap(from,PH.headYaw(G.rec.at(-1).p[0]))});
    }});
  return rows;
}
if(typeof module!=='undefined'&&require.main===module){
  const rows=checkReady(PH,require('./brain-teamwork.cjs').stage);
  const assert=require('node:assert/strict');
  for(const r of rows){
    const msg=JSON.stringify(r);
    assert(r.away<.72 && r.aligned<.25,msg);
    assert(r.turn<.42 && r.replay<.42,msg);
    assert(r.first<r.end-3 && r.peak>1.2,msg);
    if(r.guard) assert(!r.caught && r.state==='loose',msg);
    else {
      assert(r.caught && r.gap<.15,msg);
      if(r.move)assert(r.travel>.5,msg);
    }
  }
  for (const r of checkPost(PH,require('./brain-teamwork.cjs').stage))
    assert(r.post && r.gap<.25 && r.replay<.25,JSON.stringify(r));
  console.log(JSON.stringify(rows));
}
