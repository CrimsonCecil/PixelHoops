// 经理人 12-26 22:43，3:01.85 波蒂斯递给格林。录像只存画面，防守指派按巴雷特领防重建。
// 同站位改变接球人或补防位置，记录送进物理引擎的加速输入、实际位移、离手和接应人。
function trial(PH,{who='jgreen', mirror=1, guard='barrett', shotClock=12}={}) {
  const {manager:m,game,T3}=PH, {G,t5:A}=game, {T}=T3;
  const tick=()=>T3.tick(1/60,{});
  const pos=[
    [5.334,7.768,0,0,-3.353,86.444],[-0.716,5.393,5.078,-0.423,6.19,85.319],[-0.833,6.244,0,0,-2.32,62.952],
    [4.269,8.753,0.593,-1.036,-7.03,85.716],[-1.181,7.655,1.045,-0.457,-7.108,86.083],[-0.71,7.008,0,0,-1.699,65.824]
  ];
  T3.stop(); m.cancel(); m.plan({core:0,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin(); game.seed(77);
  const slots=['sexton',who,'portis','quickley','barrett','traycejacksondavis'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,replay:false},bench); A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[15,14],shotClock,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const M=G.players, h=M[1], s=M[2];
  M.forEach((p,j)=>{
    const [x,y,vx,vy,face,stam]=pos[j];
    Object.assign(p,{x:x*mirror,y,vx:vx*mirror,vy,face:mirror>0?face:Math.PI-face,stam,stun:0,cd:0,z:0,vz:0,speed:Math.hypot(vx,vy),action:null,hasBall:false});
  });
  const put=(i,x,y)=>Object.assign(M[i],{x:x*mirror,y,vx:0,vy:0,speed:0});
  if (guard==='trail') put(5,-1.7,7);
  if (guard==='drop') { put(4,-3,9); put(5,4.5,9); }
  if (guard==='block') put(4,0.62,5.97);
  Object.assign(G.ball,{x:s.x,y:s.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(s); G.needClear=false;
  Object.assign(s,{gather:false,dribDead:false,gotT:G.time-0.52,gaUsed:true,catchDribbled:true,m3:{m:'org',on:true}});
  const marks=new Map((guard==='switch'?[0,2,1]:[0,1,2]).map((id,j)=>[M[j+3],M[id]]));
  marks.forEach((p,q)=>{q.opp=p;p.opp=q;});
  Object.assign(T,{marks,acquired:s.gotT,defTeam:1,nextPass:G.time+1.1,nextPick:G.time+3,cover:null,swap:null});
  const point=A.catchPt(h);
  s.hasBall=false; Object.assign(G.ball,point,{holder:-1,state:'pass'});
  T.pass={from:s,to:h,kind:'chest',fromSpot:{x:s.x,y:s.y},route:{spot:{x:h.x,y:h.y},exchange:true,handoff:mirror},
    error:0,t:.22,duration:.22,faced:true,miss:0,ext:{...point,t:0,T:1/60}};
  tick();
  if (!h.hasBall || shotClock>2.3 && !T.pick?.handoff) throw Error('手递手未完成');
  let input;
  const step=A.step, start=game.distHoop(h);
  const r={who,guard,mirror,fast:0,gain:0,hit:false};
  A.step=(o,...args)=>{input=o[h.id];return step(o,...args)};
  try {
    for (let i=1;i<=135 && G.phase==='live';i++) {
      input=null;
      tick();
      if (i===1) r.sprint=!!input?.sprint;
      if (input?.sprint) r.fast++;
      if (T.pick?.hit) r.hit=true;
      if (T.pick?.read?.closed) r.closed=true;
      if (i===8) r.speed=h.speed;
      if (h.action && ['shot','layup','dunk'].includes(h.action.type) && !r.action) {
        r.action=h.action.type; r.start=i;
      }
      r.gain=Math.max(r.gain,start-game.distHoop(h));
      if (!h.hasBall) {
        r.frame=i; r.pass=T.pass?.to.id; r.ball=G.ball.state;
        break;
      }
    }
    return r;
  } finally { A.step=step; }
}
module.exports=trial;
if (require.main===module) {
  const assert = require('node:assert/strict');
  global.window=global;
  let seed=83;
  Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
  const store=new Map();
  global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation']) require('../js/'+n+'.js');
  const m=PH.manager;
  for(let i=0;i<3;i++) m.choose(m.get().pack[0]);
  if (process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
  const run=opt=>trial(PH,opt);
  for (const mirror of [1,-1]) {
    const jump=run({mirror}), drive=run({mirror,guard:'trail'});
    for (const r of [jump,drive]) {
      assert(r.sprint && r.fast>=8 && r.speed>4 && r.hit && r.pass==null,JSON.stringify(r));
    }
    assert(jump.action==='shot' && jump.ball==='shot' && jump.start<=20,JSON.stringify(jump));
    assert(['dunk','layup'].includes(drive.action) && drive.gain>4 && drive.frame,JSON.stringify(drive));
  }
  const shooter=run({who:'curry'}), slasher=run({who:'morant'});
  assert(shooter.action==='shot' && shooter.ball==='shot' && slasher.gain>1.5,'同站位保留射手和突破手的差异');
  assert(run({guard:'block'}).closed,'出口站住人时放弃绕肩');
  const help=run({guard:'switch'});
  assert(help.closed && help.pass===2,'换防封路仍可回传外弹人');
  for (const r of [run({guard:'drop'}),run({shotClock:1.2})])
    assert(r.start===1 && r.ball==='shot' && !r.sprint,'大空位和读秒直接出手');
  console.log('PASS 波蒂斯手递手后格林加速，绕肩急停、直攻、封路回传、左右镜像、换人和读秒。');
}
