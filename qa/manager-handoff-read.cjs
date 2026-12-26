// 经理人整场模拟中波蒂斯递给格林的交接点。重建绕肩后的相对站位，
// 同一位置改变防守、接球人和进攻方向。继续跑物理，核对动作、离手和接稳。
function trial(PH,{scene='pop',who='jgreen',mirror=1,seed=72}={}) {
  const {manager:m,game,T3}=PH,{G,t5:A}=game,{T}=T3;
  const tick=()=>T3.tick(1/60,{}), after=['pull','close','lane','help'].includes(scene);
  const pop=scene==='pop' || after;
  T3.stop(); m.cancel(); m.plan({core:1,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin(); game.seed(seed);
  const slots=['markkanen',who,'portis','kgeorge','jjj','nurkic'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,replay:false},bench); A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:14,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const M=G.players,h=M[1],s=M[2];
  const place=(i,x,y,vx=0,vy=0)=>Object.assign(M[i],{x:x*mirror,y,vx:vx*mirror,vy,speed:Math.hypot(vx,vy)});
  const pre=pop ? [
    [-3.742,10.828,-6.33,2.277,9.079,83],[.738,3.147,5.019,.882,-6.26,78],[.584,3.932,0,0,-2.25,57],
    [.248,6.048,3.535,-1.502,12.165,93],[-1.719,11.22,-4.833,1.193,-3.384,93],[.425,5.025,.139,2.471,3.717,57]
  ] : [
    [-5.216,9.144,3.524,-5.73,-1.02,90],[2.538,6.613,4.633,2.123,.419,93],[2.008,7.46,0,0,-1.7,93],
    [1.161,8.01,1.778,-.824,5.486,93],[-5.031,10.772,2.33,-4.202,11.502,93],[1.563,8.701,-.261,.264,-1.224,94]
  ];
  pre.forEach(([x,y,vx,vy,face,stam],i)=>{
    place(i,x,y,vx,vy);
    Object.assign(M[i],{face:mirror>0?face:Math.PI-face,stam,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false});
  });
  Object.assign(G.ball,{x:s.x,y:s.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(s); G.needClear=false;
  Object.assign(s,{gather:false,dribDead:false,gotT:G.time-.52,gaUsed:true,catchDribbled:true,m3:{m:'org',on:true}});
  const marks=new Map([1,0,2].map((id,j)=>[M[j+3],M[id]]));
  marks.forEach((p,q)=>{q.opp=p;p.opp=q;});
  Object.assign(T,{marks,acquired:s.gotT,defTeam:1,nextPass:G.time+.25,nextPick:G.time+3,cover:null,swap:null});
  const point=A.catchPt(h);
  s.hasBall=false; Object.assign(G.ball,point,{holder:-1,state:'pass'});
  T.pass={from:s,to:h,kind:'chest',fromSpot:{x:s.x,y:s.y},route:{spot:{x:h.x,y:h.y},exchange:true,handoff:mirror},
    error:0,t:.22,duration:.22,faced:true,miss:0,ext:{...point,t:0,T:1/60}};
  tick();
  const P=T.pick;
  if (!h.hasBall || !P?.handoff) throw Error('手递手未接稳');
  const age=after ? 44/60 : pop ? .383 : .69;
  T.acquired=T.lastPass.at=G.time-age; T.nextPass=G.time-.5;
  Object.assign(h,{gotT:T.acquired,passCatchT:T.acquired,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,catchHold:false});
  Object.assign(P,{phase:'roll',pop,spot:pop?{x:-4.3*mirror,y:6.7}:{x:0,y:12.1},
    at:G.time-(pop ? .13 : .39),until:G.time+1.5,nextLook:G.time+1,popThree:pop,popMid:pop});
  Object.assign(P.read,{at:T.acquired,closed:true,turned:true,passed:false,trapped:false});
  s.screen3=false;
  if (after) {
    // #528 自动模拟种子 119076，第 16586 帧波蒂斯递球，44 帧后格林刚变向完成。
    // 左右镜像，并固定同一收招时间分别测试沉退、扑防、空侧和夹击。
    P.planted={x:-1.011*mirror,y:5.263};
    place(0,5.407,7.751); place(1,2.688,6.606,4.54,3.835); place(2,-1.845,5.648,-4.293,1.982);
    place(3,1.094,7.368,3.101,2.506); place(4,3.901,9.513); place(5,-.994,7.742,-1.956,2.564);
    Object.assign(h,{face:mirror>0?1.368:Math.PI-1.368,cd:.081,lastMove:'cross',lastMoveT:G.time,mvEndT:G.time});
    if (scene==='pull') place(3,1.2,11);
    if (scene==='lane') place(3,.6,10.2);
    if (scene==='close') place(3,1.2,8.85,3.2,-5);
    if (scene==='help') { place(3,2,7.55); place(5,3.4,7.4); }
  } else if (pop) {
    place(0,-5.896,11.603,-4.521,1.626); place(1,2.439,3.9,1.562,3.436); place(2,-.047,4.32,-5.41,3.326);
    place(3,1.927,5.448,5.011,-2.183); place(4,-3.645,11.726,-4.595,1.404); place(5,1.043,5.089,1.606,.982);
  } else {
    place(1,3.033,7.591); place(0,-3.358,6.122); place(4,-3.013,7.476);
    place(2,.65,9.38,-.75,4.2); place(3,4.05,8.8); place(5,4.13,6.6);
    if (scene==='cross') {
      place(2,.664,10.912,-4.341,3.317); place(3,2.237,9.684,-.214,-1.15); place(5,3.028,9.564,.27,2.162);
    }
    if (scene==='trap' || scene==='drop') {
      place(2,-2.8,6.1); place(0,-5.9,9.7); place(4,-6,10.4);
      if (scene==='trap') { place(3,3.923,9.041); place(5,2.143,9.041); }
      else { place(3,6.8,5.2); place(5,.1,12.25); }
    }
  }
  const start=game.distHoop(h), x=h.x, r={scene,who,mirror,gain:0,width:0};
  for(let frame=1;frame<=180 && G.phase==='live';frame++){
    tick();
    if (h.action?.type==='shot') r.jump??=frame;
    if (h.action?.type==='move') r.move=h.action.kind;
    r.gain=Math.max(r.gain,start-game.distHoop(h));
    r.width=Math.max(r.width,mirror*(h.x-x));
    if (!h.hasBall){
      r.frame=frame; r.ball=G.ball.state;
      const to=T.pass?.to;
      if(to){
        r.pass=to.id;
        for(let j=0;j<80 && T.pass && G.phase==='live';j++) tick();
        r.caught=to.hasBall;
      }
      break;
    }
  }
  r.fga=G.stats[h.id].fga;
  return r;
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
  for (const mirror of [1,-1]) {
    const run=(scene,who)=>trial(PH,{scene,who,mirror});
    const probe=run('pop'), slash=run('pop','morant');
    assert(probe.move && probe.gain>.7 && probe.frame>12, JSON.stringify(probe));
    assert(slash.move && slash.gain>1.5, JSON.stringify(slash));
    for (const who of ['jgreen','morant','klay']) {
      const roll=run('roll',who);
      assert(roll.frame===1 && roll.pass===2 && roll.caught, JSON.stringify(roll));
    }
    const pull=run('pull'), lane=run('lane'), organizer=run('pull','nash');
    assert(pull.fga===1 && pull.pass==null, JSON.stringify(pull));
    assert(lane.fga===1 || lane.gain>2, JSON.stringify(lane));
    assert(organizer.pass===2 && organizer.caught, JSON.stringify(organizer));
    for (const pressure of [run('help'),run('close')])
      assert(pressure.frame<=6 && pressure.caught && !pressure.fga, JSON.stringify(pressure));
    const trap=run('trap'), drop=run('drop'), blocked=run('cross');
    assert(trap.frame===1 && trap.caught, JSON.stringify(trap));
    assert(drop.ball==='shot' && drop.frame<45, JSON.stringify(drop));
    assert(blocked.move && !(blocked.pass===2 && blocked.frame<8), JSON.stringify(blocked));
  }
  console.log('PASS 手递手后先攻空侧，沉退急停，顺下传到，封线不硬塞，夹击出球。');
}
