// node qa/auto-look.cjs [--profile C1.json]。--report 对照旧版，同一个场景不要求旧版已具备新动作。
'use strict';
const assert=require('node:assert/strict');
const {stage}=require('./brain-teamwork.cjs');
const {T3,game}=PH,{T}=T3,{G,t5:A}=game;
const angle=(p,q)=>Math.atan2(q.y-p.y,q.x-p.x);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const deg=a=>+(wrap(a)*180/Math.PI).toFixed(2);
function trial({mode='still',side=1,ctrl='p1',guard='holiday',trace}={}) {
  // 弧顶持球，左翼接应。静止组不传任何输入，让角色自己看场。
  const asks=mode==='ask' || mode==='covered';
  const at=[[0,5.55],[-6,9],[6.2,9],[0,7.55],[-4.9,10.45],[5.8,10.2]];
  if (asks) at[4]=mode==='ask'?[-2,10.45]:[-5.4,10];
  if (mode==='near') at[1]=[-3.8,9.35];
  if (mode==='far') at[1]=[-6.66,8.13];
  if (mode==='seam') {at[0]=[-5,7.9];at[1]=[-5,10.1];at[3]=[-4.6,6.4];at[4]=[-3,9];}
  return stage({keys:['harden','klay','markkanen','mccollum',guard,'jjj'],side,at,run(){
    const [h,w,,,d]=G.players;
    for (const p of G.players) p.ctrl='p1';
    d.ctrl=ctrl;
    if (mode==='blind') d.face=angle(h,d);
    if (asks) w.ctrl='cpu';
    const frames=[];
    for(let i=0;i<108;i++){
      const input={};
      if (mode==='cut' && i>=42) input[1]={...A.zeroInp(),mx:.9,my:.42,sprint:true};
      if (mode==='drive' && i>=42) input[0]={...A.zeroInp(),mx:.5,my:.85,sprint:true};
      if (mode==='shot') input[0]={...A.zeroInp(),a1:i<29};
      if (mode==='pass') input[0]={...A.zeroInp(),pass:i===32,passKind:'chest',to:w};
      if (mode==='switch') d.ctrl=i<17 || i>=29 && i<45?'cpu':'p1';
      T3.tick(1/60,input);
      const e=T.brain.guardEyes?.[d.id], f=PH.headYaw(d), snap=G.rec.at(-1)?.p[d.id];
      const ball=angle(d,h), mark=angle(d,w), gap=wrap(ball-mark);
      const row={i,head:deg(f),body:deg(d.face),toward:deg(f-mark-gap/2)*Math.sign(gap),
        man:Math.abs(deg(f-mark)),ball:Math.abs(deg(f-ball)),flight:Math.abs(deg(f-angle(d,G.ball))),
        view:e && Math.abs(deg(f-e.angle)),x:d.x,y:d.y,v:d.speed,watch:e?.watch?.side,
        ctrl:d.ctrl,read:e?.ctrl,humanTask:!!(e?.help||e?.recover||e?.glance||e?.seek),
        turn:Math.abs(deg(f-(frames.at(-1)?.f??f))),f,neck:d.pose.neckYaw,shoulder:d.pose.lookTwist,
        replay:!!snap && Math.abs(wrap(PH.headYaw(snap)-f))<1e-6,
        call:G.teamAsk?.kind,holder:deg(PH.headYaw(h)-angle(h,A.HOOP))*side,
        icon:!!T.brain.iconLook,moving:!!T.board?.flight,state:G.ball.state,held:h.hasBall,catch:w.hasBall,
        shown:!!(e && e.seen[w.id]?.at===e.at && e.seen[h.id]?.at===e.at)};
      frames.push(row);
      if (trace) trace(row,d,h,w);
    }
    return frames;
  }});
}
module.exports={trial};
if(require.main===module){
  const configs=[{}, {side:-1}, {ctrl:'cpu'}, {guard:'gobert',ctrl:'cpu'}, {mode:'near'}, {mode:'far'},
    {mode:'seam'},{mode:'drive'},{mode:'cut'},{mode:'switch'},{mode:'ask'},{mode:'covered',ctrl:'cpu'},
    {mode:'pass'},{mode:'shot'},{mode:'ask',side:-1},{mode:'blind'},{mode:'blind',side:-1}];
  const runs=configs.map(trial);
  console.table(runs.map((r,i)=>({case:configs[i].mode||'still',control:r[0].ctrl,
    side:configs[i].side||1,guard:configs[i].guard||'holiday',at28:r[28].toward,at44:r[44].toward,
    at50:r[50].toward,at70:r[70].toward,at82:r[82].toward,look:r[35].holder,
    call:r[35].call,flight:r[50].flight})));
  if(process.argv.includes('--report')) process.exit(0);
  const [left,right,cpu,big,near,far,seam,drive,cut,sw,ask,covered,pass,shot,again]=runs;
  for(const r of [left,right,cpu,big]){
    const stable=r.slice(23);
    assert(stable.every(f=>f.held && !f.icon && f.replay && f.shown && f.view<1 && Math.abs(f.neck)<=1.36));
    assert(stable.some(f=>f.toward>10) && stable.some(f=>f.toward<-10));
    assert(stable.every(f=>Math.abs(f.toward)<18 && f.turn<8));
  }
  for(const r of [left,right]){
    assert(r.every(f=>f.v===0 && f.x===r[0].x && f.y===r[0].y && !f.humanTask));
    assert(r[28].ball<30 && r[82].man<30 && r[44].toward===0);
  }
  assert(left.every((f,i)=>Math.abs(f.toward-right[i].toward)<.1));
  assert(near.slice(5).every(f=>f.man<1 && f.ball<1 && !f.watch));
  assert(far[44].toward===left[44].toward && Math.abs(far[44].ball-left[44].ball)<.01);
  assert(seam.slice(12).every(f=>Math.abs(f.head)>159 && f.turn<8));
  assert(drive[50].toward>9 && cut[50].toward<-9 && Math.abs(left[50].toward)<1);
  assert(sw.every(f=>f.ctrl===f.read && (f.ctrl==='cpu'||!f.humanTask) && f.turn<8));
  for(const r of [ask,again]) assert(r[35].call==='open' && r[35].holder>30 && Math.abs(r[55].holder)<1);
  assert(covered.every(f=>!f.call && Math.abs(f.holder)<1));
  for(const r of [ask,covered]) assert(r.every(f=>!f.icon && f.held));
  for(const r of runs.slice(-2)){
    const seen=r.findIndex(f=>f.shown),watch=r.findIndex(f=>f.watch!=null);
    assert(seen>0 && watch>=seen && watch<35);
    assert(r.every(f=>!f.humanTask && f.v===0 && f.turn<8 && f.view<1 && (f.watch==null || f.shown)));
  }
  assert(pass.some(f=>f.state==='pass' && f.flight<5) && pass.some(f=>f.catch));
  assert(shot.slice(43,61).every(f=>f.moving && f.flight<3 && f.shoulder==null && f.replay));
  assert(shot.every(f=>f.turn<8),'追球到死球时头向应当连续');
  T3.stop();PH.manager.cancel();
}
