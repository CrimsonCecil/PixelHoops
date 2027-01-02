// node qa/float-wrist.cjs [--profile C1.json]，也可在加载了比赛的浏览器内运行 checkFloatWrist(PH)。
function checkFloatWrist(PH, near=true) {
  const {game,T3}=PH, {G,t5:A}=game, rows=[];
  function distance(b,u,v) {
    const d=v.map((x,i)=>x-u[i]), r=[b.x-u[0],b.y-u[1],b.z-u[2]];
    const t=Math.max(0,Math.min(1,r.reduce((a,x,i)=>a+x*d[i],0)/(Math.hypot(...d)**2||1)));
    return Math.hypot(...r.map((x,i)=>x-t*d[i]));
  }
  // 未加载 C1 的基础数值下，原距离会直接晃开或进入贴身保护，用更长的助跑距离验证相同的悬球。
  function play(arch,side,defender='holiday',dx=0,dy=near?5.1:8) {
    const check=(ok,msg)=>{if(!ok)throw Error([arch,side,defender,msg].join(' '))};
    T3.stop(); game.seed(417);
    const keys=[arch,'strus','portis',defender,'jjj','nurkic'];
    const slots=keys.map((arch,i)=>({arch,role:i===3?'cpu':'human'}));
    T3.start({slots,local:3,teamControl:false,clock:24,target:21,diff:1,brain:true,replay:false});
    A.checkStep(2);
    Object.assign(G,{time:30,phase:'live',off:0,shotClock:20,chk:null,intro:null,banner:null,needClear:false,freeze:0});
    const ps=G.players,h=ps[0],b=G.ball,pts=[[0,3],[-5.9,3],[5.9,3],[0,8],[-5.9,12],[5.9,12]];
    for(const p of ps) Object.assign(p,{x:pts[p.id][0],y:pts[p.id][1],vx:0,vy:0,z:0,vz:0,speed:0,
      face:-Math.PI/2,stam:100,stun:0,action:null,cd:0,hasBall:false,opp:ps[(p.id+3)%6],prev:A.zeroInp(),off:false});
    Object.assign(b,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false,noPick:0});
    A.pickup(h);
    const marks=new Map(ps.slice(3).map((p,i)=>[p,ps[i]]));
    Object.assign(T3.T,{marks,defTeam:1,acquired:29,nextPass:31,nextPick:35,cover:null,pass:null,pick:null,handoff:null});
    Object.assign(h,{gotT:29,gather:false,gaUsed:true,dribDead:false,catchDribbled:true,y:3.1,face:Math.PI/2,hand:side});
    G.needClear=false; game.seed(721); b.y=h.y; ps[3].x=dx; ps[3].y=h.y+dy;
    let start,peak=0,top,offset,hit,end,move;
    for(let f=1;f<=74;f++){
      const ins=ps.map(()=>A.zeroInp()), j=f-37;
      Object.assign(ins[0],j<0?{my:.68}:j===0?{a3:true,dribble:true,rsNoFin:true,mx:-side}:
        j<22?{mx:-.82*side,my:.63,sprint:true}:{my:1,sprint:true,mx:.25*side});
      T3.tick(1/60,ins);
      const a=h.action;
      if(!a?.floatCross) {if(start && !end)end=f;continue}
      if(!start){start=f; move=a}
      check(a===move && h.hasBall,'重复起招或掉球');
      if(a.handleHits && !hit){hit=f;check(Math.abs(b.z-.13)<1e-6,'触地球高')}
      if(hit)continue;
      const rig=PH.dishRig(h), s=side>0?'R':'L', palm=rig['hand'+s];
      const gap=Math.min(distance(b,palm,rig['fg'+s]),distance(b,palm,rig['el'+s]));
      check(gap>=PH.render.BALL_R-1e-5,'穿手 '+f);
      if(b.z>peak){peak=b.z;top=f;offset=Math.hypot(b.x-palm[0],b.y-palm[1])}
    }
    check(start===37 && top>start && offset>.09,'高点垂直吸手');
    check(hit-top>=6 && end>hit && move.handleHits===1 && h.hand===-side && h.x*side<-.8,'下拍换手及蹬出');
    rows.push({arch,side,defender,start,top,peak,offset,hit,end,handle:move.handle});
  }
  for(const key of ['kyrie','luka','holiday']) for(const side of [1,-1])play(key,side);
  play('kyrie',1,'caruso',.6,near?4.3:7.5);
  T3.stop();
  return rows;
}
if(typeof module==='object'){
  require('./brain-handles.cjs');
  console.table(checkFloatWrist(global.PH,process.argv.includes("--profile")));
}
