// node qa/t3-outlet-attack.cjs [调参文件]
function trial(PH,{who='jgreen',guard='actual',mirror=1,scene='catch',core=0,attack='auto',seed=1,shotClock=17}={}) {
  const {manager:m,game,T3}=PH, {G,t5:A}=game, {T}=T3;
  const tick=()=>T3.tick(1/60,{});
  // 23:10 第 6212 帧、23:18 第 1482 帧。录像只提供站位、朝向、速度和体力，动作历史按回合重建。
  const pos=[
    [[-5.31,7.614,0,0,-6.045,84.105],[0.13,5.4,2.151,-1.13,5.308,71.428],[5.285,7.667,0,0,-3.16,84.33],[0.149,6.808,-0.291,-4.933,-1.63,81.649],[-4.036,8.669,0,0,-2.45,84.617],[5.055,8.458,-1.152,0.005,-1.778,71.981]],
    [[-4.881,7.669,-4.156,-0.036,3.15,92.55],[1.326,6.987,-1.796,7.368,1.883,85.251],[-1.641,11.259,3.912,-0.872,-6.423,96.121],[2.533,6.469,-3.519,1.2,2.813,79.746],[-2.607,9.221,0.168,3.81,-5.301,94.439],[-1.514,12.072,1.525,0.27,0.349,94.408]]
  ][scene==='beat'?1:0];
  T3.stop(); m.cancel(); m.plan({core,attack,defense:'auto'});
  const {config,bench}=m.begin(); game.seed(seed);
  const slots=['markkanen',who,scene==='beat'?'hcambyma01':'portis','kgeorge','jjj','nurkic'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,replay:false},bench); A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[14,17],shotClock,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const M=G.players, h=M[1], s=M[2];
  M.forEach((p,j)=>{
    const [x,y,vx,vy,face,stam]=pos[j];
    Object.assign(p,{x:x*mirror,y,vx:vx*mirror,vy,face:mirror>0?face:Math.PI-face,stam,stun:0,cd:0,z:0,vz:0,speed:Math.hypot(vx,vy),action:null,hasBall:false});
  });

  const from=scene==='beat'?M[0]:s;
  const put=(j,x,y)=>Object.assign(M[j],{x:mirror*x,y,vx:0,vy:0,speed:0});
  if(guard==='space')put(3,0,9.8);
  Object.assign(G.ball,{x:from.x,y:from.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(from); G.needClear=false;
  Object.assign(from,{gather:false,dribDead:false,gotT:G.time-0.52,gaUsed:true,catchDribbled:true,m3:{m:'org',on:true}});
  const marks=new Map([1,0,2].map((id,j)=>[M[j+3],M[id]]));
  marks.forEach((p,q)=>{q.opp=p;p.opp=q;});
  Object.assign(T,{marks,acquired:from.gotT,defTeam:1,nextPass:G.time+.25,nextPick:G.time+3,cover:null,swap:null});
  const point=A.catchPt(h);
  from.hasBall=false; Object.assign(G.ball,point,{holder:-1,state:'pass'});
  T.pass={from,to:h,kind:'chest',fromSpot:{x:from.x,y:from.y},
    error:0,t:.22,duration:.22,faced:true,miss:0,ext:{...point,t:0,T:1/60}};

  tick();
  if(!h.hasBall)throw Error('未接稳');
  Object.assign(T.steps,{count:2,last:G.time-4});
  if(scene==='beat'){
    const at=G.time-2.4;
    Object.assign(h,{gotT:at,passCatchT:at,catchDribbled:true,gaUsed:true,gather:false,dribDead:false,lastMove:'cross',lastMoveT:G.time-.58,mvEndT:G.time-.32});
    T.acquired=at; T.nextPass=0; T.lastPass={from:s,to:h,at,fromSpot:{x:-.1,y:5.5}};
    M.forEach((p,j)=>{const [x,y,vx,vy]=pos[j];Object.assign(p,{x:x*mirror,y,vx:vx*mirror,vy,speed:Math.hypot(vx,vy)})});
    if(guard==='help')put(4,1,8.9);
    if(guard==='fall')M[3].stun=.62;
  }
  const r={combo:0,gain:0};
  const d=game.distHoop(h);
  let prev;
  for(let i=1;i<=180&&G.phase==='live';i++){
    tick();
    const a=h.action;
    if(a&&a!==prev){
      prev=a;
      if(a.type==='move'&&a.kind!=='uu'){r.combo=Math.max(r.combo,h.dribbleCombo?.count||0)}
      if(['layup','dunk','shot'].includes(a.type))r.shot=a.type;
    }
    r.gain=Math.max(r.gain,d-game.distHoop(h));
    if(!h.hasBall){r.end=i;r.pass=T.pass?.to.id;r.ball=G.ball.state;break}
  }
  return r;
}
// 防板刚落地。使用比赛自己的 pickup、起传、拦截、接球和投篮结算。
function board(PH,{scene='run',mirror=1,seed=101,who='portis',manager=true}={}) {
  const {game,T3,manager:m}=PH, {G,t5:A}=game, {T}=T3;
  T3.stop(); m.cancel(); m.plan({core:1,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin();
  game.seed(seed);
  const air=scene==='rebound';
  const slots=[air?'markkanen':'curry','jgreen',who,'kgeorge','jjj','nurkic'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,replay:false},manager?bench:null);
  A.checkStep(2);
  const offense=scene==='front';
  Object.assign(G,{phase:'live',time:40,off:offense?0:1,shotClock:16,chk:null,needClear:false,
    score:[4,7],lastShot:null,tape:null,intro:null,banner:null,clearOk:null});
  const p=G.players[2];
  // 23:10 第 1441 帧，波蒂斯在空中拿到防守篮板。保留落地和防守人追赶过程。
  const xy=air ? [
    [4.138,9.051,.233,.397,.996,95.954],[-.902,10.985,3.155,2.713,.867,95.347],
    [.331,11.723,2.169,1.076,-.47,84.986],[5.548,8.306,.187,.221,2.516,96.017],
    [6.334,8.156,-.105,.168,2.556,96.381],[-.096,11.032,2.704,2.016,13.205,96.229]
  ] : [[6.9,11.92],[-5.75,7.21],[.15,11.04],[.35,8.9],[-5.35,8.26],[-1.34,12.35]];
  if(scene==='run'||scene==='steal') xy[0]=[4.55,8.63,3.7,-2.7];
  if(scene==='long'){xy[2]=[-2,11.35];xy[5]=[-2.4,12.65];}
  if(scene==='lane') xy[3]=[3.2,11.46];
  if(scene==='covered') xy[3]=[6.45,11.17];
  if(scene==='cross'||scene==='crossRun') xy[3]=[3.6,9.45,0,4.6];
  if(scene==='crossRun') xy[0]=[5.84,11.5,4.4,.7];
  G.players.forEach((pl,i)=>{
    const [x,y,vx=0,vy=0,face=Math.atan2(A.HOOP.y-y,-x),stam=88]=xy[i];
    Object.assign(pl,{x:x*mirror,y,vx:vx*mirror,vy,face:mirror>0?face:Math.PI-face,stam,
      speed:Math.hypot(vx,vy),cd:0,hasBall:false,prev:{},stun:0,action:null,z:0,vz:0});
  });
  if (!air) G.time-=.65;
  Object.assign(G.ball,{state:'loose',holder:-1,x:p.x,y:p.y,z:1,wasShot:scene!=='steal',dead:false});
  if (air) {
    const z=.398, vz=(.564-z)*30+.32;
    Object.assign(p,{z,vz,action:{type:'block',t:.16,rel:0,reb:true,zmax:z+vz*vz/36,rbS:'two',rbT:.16,rcv:game.K.rbCvTwo}});
    G.ball.z=p.h+z;
  }
  A.pickup(p);
  G.time=40;
  if (!air && scene!=='crossRun') Object.assign(p,{landT:40,landS:'two',rebLandEnd:40.22,cd:.22});
  if (air || scene==='crossRun') T.nextPass=0;
  T.nextPick=45;
  const r={clear:G.needClear};
  for(let i=0;i<155 && G.phase==='live' && G.off===0;i++) {
    const before=G.needClear;
    T3.tick(1/60,{});
    if(before && T.pass?.from===p && r.to==null) {
      r.to=T.pass.to.id; r.at=i; r.kind=T.pass.kind; r.early=!game.isThree(T.pass.to.x,T.pass.to.y); r.z=p.z;
    }
    const target=G.players[r.to];
    if(target?.hasBall && r.outside==null) r.outside=game.isThree(target.x,target.y) && !G.needClear && !!T.lastPass;
    if(G.lastShot){r.three=G.lastShot.who===0 && G.lastShot.pts===3;r.illegal=G.needClear;break;}
    if(scene==='crossRun' && i===42) break;
    if(i===9 && ['covered','lane','cross','steal','front'].includes(scene)) break;
  }
  return r;
}

module.exports={trial,board};
if (require.main===module) {
  const assert = require('node:assert/strict');
  global.window=global;
  let seed=83;
  Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
  const store=new Map();
  global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history','game','b5','team3','manager','managercoach','managerrotation']) require('../js/'+n+'.js');
  const m=PH.manager;
  for(let i=0;i<3;i++) m.choose(m.get().pack[0]);
  if (process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
  for (const mirror of [1,-1]) {
    const runs=(fn,options)=>Array.from({length:12},(_,i)=>fn(PH,{mirror,seed:1117*(1+i),...options}));
    const count=(rows,test)=>rows.filter(test).length;
    const catchBall=runs(trial,{}), beat=runs(trial,{scene:'beat'});
    console.log('guard',mirror,count(catchBall,r=>r.combo>=2),count(catchBall,r=>r.combo>=3),count(beat,r=>r.gain>1.5));
    assert(count(catchBall,r=>r.combo>=2)>=5);
    assert(count(beat,r=>r.gain>1.5)>=10);
    assert(runs(trial,{guard:'space'}).every(r=>r.ball==='shot'&&!r.combo));
    assert(runs(trial,{scene:'beat',guard:'fall'}).every(r=>r.ball==='shot'));
    assert(count(runs(trial,{scene:'beat',guard:'help'}),r=>r.pass===0 && r.end<=2)>=8);
    const rebounds=runs(board,{scene:'rebound'});
    console.log('rebound',mirror,count(rebounds,r=>r.to===1 && r.early && r.outside),count(rebounds,r=>r.outside));
    assert(rebounds.every(r=>r.to==null || r.z<.05));
    assert(rebounds.some(r=>r.to===1 && r.early && r.outside));
    for(const scene of ['run','long','lane','covered','cross','crossRun','front','steal']) {
      const list=runs(board,{scene});
      const clean=list.filter(r=>r.to===0 && r.at<10 && r.outside);
      console.log(scene,mirror,clean.length,count(clean,r=>r.three));
      assert(list.every(r=>!r.illegal && r.clear===(scene!=='front')));
      if(scene==='run'||scene==='long') {
        assert(clean.length>=6 && clean.every(r=>scene==='run'?r.early:r.kind==='skip'));
        assert(clean.some(r=>r.three));
      } else assert(list.every(r=>r.to!==0));
    }
  }
}
