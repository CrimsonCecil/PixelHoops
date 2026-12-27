// 经理人录像 12-27 02:49 和 00:02，30fps。复位站位、速度、体力和硬直，
// 重新指定战术与防守，之后逐帧跑真实输入、碰撞、接球和出手统计。
function trial(PH,{scene='seal',mirror=1,who,seed=72,defense,slide}={}) {
  const {manager:m,game,T3}=PH,{G,t5:A}=game,{T}=T3;
  // 依次为罗威第 4290 帧、斯特鲁斯第 5270 帧、霍勒迪第 6060 帧和琼斯第 9068 帧。
  const frames={
    rim:[
      [6.914,11.917,0,0,-3.156,87.664,0],
      [-0.111,5.327,0,0,1.592,88.68,0],
      [-0.498,11.484,1.025,0.218,6.263,68.77,0],
      [6.003,12.402,0,0,-1.369,88.202,0],
      [-0.178,6.707,0,0,12.004,87.992,0],
      [0.087,12.556,-0.973,-2.215,4.213,57.533,0]
    ],
    wing:[
      [-5.171,7.511,-1.647,1.246,2.494,84.688,0],
      [-0.986,10.33,0.18,4.204,-4.402,74.787,0],
      [1.133,9.644,0,0,-3.047,82.782,0],
      [-4.136,8.278,-2.638,1.939,-10.059,85.406,0],
      [-0.314,11.244,-0.823,2.46,-8.488,85.146,0],
      [0.887,10.416,0,0,-1.904,85.459,0]
    ],
    seal:[
      [1.884,4.553,5.275,0.686,0.194,63.063,0],
      [-5.929,9.041,-2.303,6.366,1.91,81.357,0],
      [2.477,11.329,0,0,3.58,80.45,0],
      [1.09,5.674,2.556,-3.362,-0.954,79.548,0],
      [-4.98,9.238,-1.198,3.62,-3.119,82.998,0],
      [2.094,12.04,0,0,-1.259,83.355,0]
    ],
    open:[
      [-3.681,8.719,-6.327,3.589,2.04,7.277,0],
      [-0.089,5.38,0,0,8.005,81.841,0],
      [3.507,9.174,5.263,4.259,0.691,79.219,0],
      [2.539,9.662,3.315,2.396,6.435,75.674,0],
      [-0.076,8.636,0.028,-0.015,2.507,76,0.485],
      [0.001,6.341,-0.921,-2.381,-1.94,74.275,0]
    ],
  };
  const shot=['open','close'].includes(scene), feed=['seal','front'].includes(scene);
  const id=['rim','help','tired'].includes(scene)?2:scene==='wing'?1:0;
  const keys=shot?['tyusjones','dbrooks','pgeorge','trejohnson','kyshawn','ad']:
    ['holiday','strus','robwilliams','giddey','cwilson','jalensmith'];
  if (who) {
    const old=keys.indexOf(who);
    if (old>=0) keys[old]=keys[id];
    keys[id]=who;
  }
  T3.stop(); m.cancel(); m.plan({core:0,attack:feed?'paint':'auto',defense:'auto'});
  const {config,bench}=m.begin();
  game.seed(seed);
  T3.start({...config,replay:false,slots:keys.map(arch=>({arch,role:'cpu'}))},bench); A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:14,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const M=G.players,h=M[id];
  const place=(i,x,y,vx=0,vy=0)=>Object.assign(M[i],{x:x*mirror,y,vx:vx*mirror,vy,speed:Math.hypot(vx,vy)});
  (shot?frames.open:id===2?frames.rim:id===1?frames.wing:frames.seal).forEach(([x,y,vx,vy,face,stam,stun],i)=>{
    place(i,x,y,vx,vy);
    Object.assign(M[i],{face:mirror>0?face:Math.PI-face,stam,stun,cd:0,z:0,vz:0,action:null,hasBall:false});
  });
  if (scene==='front') place(5,2.68,10.47);
  if (scene==='guard') { place(0,3.8,5); place(3,3.45,6.48,1.4,0); }
  if (slide!=null) {
    M[3].ctrl='p1';
    place(3,3.45,6.48,slide*2.7,slide*1.37);
  }
  if (defense==='trap') place(4,3,5.4);
  if (defense==='trail') place(3,4.5,4.1,-1.15,1.4);
  if (scene==='tired') h.stam=0;
  if (scene==='help') place(4,-1.42,11.58);
  if (scene==='close') { place(4,-3.45,10.1,0,-4); M[4].stun=0; }
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h); G.needClear=false;
  Object.assign(h,{gather:false,dribDead:false,gotT:slide!=null?G.time:G.time-2,gaUsed:true,catchDribbled:true,m3:{m:'org',on:true}});
  if (shot) Object.assign(h,{lastMove:'spin',lastMoveT:G.time-.35,mvEndT:G.time-.03,cd:.075});
  h.ai.ballRead={at:h.gotT,since:h.gotT};
  if (feed && M[2].m3?.m!=='seal') throw Error('主攻内线必须由场上战术实际分配要位人');
  const marks=new Map((shot?[2,0,1]:[0,1,2]).map((n,j)=>[M[j+3],M[n]]));
  marks.forEach((p,q)=>{q.opp=p;p.opp=q;});
  Object.assign(T,{marks,acquired:h.gotT,defTeam:1,nextPass:G.time-.1,nextPick:G.time+3,cover:null,swap:null});
  const out={scene,mirror,who:keys[id],path:[],moves:0,dribbles:[],linked:false};
  let frame,last;
  T.decisionTest=v=>{
    if(v.player===id && out.path.at(-1)?.[1]!==v.reason)out.path.push([frame,v.reason]);
  };
  try {
    for(frame=1;frame<=240;frame++){
      T3.tick(1/60,slide==null?{}:{3:{...A.zeroInp(),mx:slide*mirror*.89,my:slide*.45}});
      const a=h.action;
      if(a!==last && a?.type==='move'){
        out.moves++;out.moveAt??=frame;
        if (!a.postOrigin && !['uu','jab','jabgo'].includes(a.kind)) {
          out.dribbles.push(a.kind);
          if(h.dcn>0)out.linked=true;
        }
      }
      last=a;
      if(['layup','dunk','shot'].includes(a?.type)){out.action??=a.type;out.at??=frame;}
      if(T.pass?.from===h){out.pass=T.pass.to.id;out.sent??=frame;}
      if(out.pass!=null && M[out.pass].hasBall){
        out.caught=frame;
        break;
      }
      if(G.stats[id].fga){out.zone=G.lastShot?.zone;out.fga=G.stats[id].fga;out.release=frame;break;}
      if(!h.hasBall&&!T.pass && !a)break;
    }
  } finally {T.decisionTest=null;}
  return out;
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
    const rim=run('rim'), wing=run('wing'), help=run('help'), tired=run('tired');
    for(const r of [rim,wing]) assert(!r.moves && r.fga && r.at<90 && r.zone==='lay',JSON.stringify(r));
    assert(help.pass===1 && help.caught && !help.moves,JSON.stringify(help));
    assert((tired.caught || tired.fga) && !tired.moves,JSON.stringify(tired));
    const seal=run('seal'), front=run('front');
    assert(seal.pass===2 && seal.sent<10 && seal.caught,JSON.stringify(seal));
    assert(!(front.pass===2 && front.sent<15),JSON.stringify(front));
    assert(front.moves>0 && (front.caught || front.fga),'绕前后要换角度找到接应或自己打完');
    const guard=run('guard'), big=run('guard','robwilliams');
    assert(guard.moveAt===1 && !(big.moveAt<=30),JSON.stringify({guard,big}));
    const open=run('open'), close=run('close'), nonShooter=run('open','robwilliams');
    assert(open.at<15 && open.fga && open.zone==='mid',JSON.stringify(open));
    for(const r of [close,nonShooter]) assert(!(r.at<15 && r.zone==='mid'),JSON.stringify(r));
  }
  // 同一位置、同一组织任务。按动作系统实际接上的连段比较，不把上下步计成过人。
  const samples=(who,defense)=>[1,-1].flatMap(mirror=>Array.from({length:12},(_,i)=>
    trial(PH,{scene:'guard',who,mirror,seed:i?777+i*598:72,defense})));
  const guards=samples('holiday'), creator=samples('kyrie'), rim=samples('robwilliams');
  const links=r=>r.filter(x=>x.linked).length;
  assert(guards.every(x=>x.moveAt===1) && links(guards)>0 && links(guards)<links(creator),
    JSON.stringify({guard:links(guards),creator:links(creator)}));
  assert(rim.every(x=>x.moveAt!==1) && !links(rim));
  for (const defense of ['trap','trail']) {
    const r=samples('holiday',defense);
    assert(r.every(x=>x.moveAt!==1) && r.some(x=>x.caught),defense);
  }
  for (const mirror of [1,-1]) {
    // 领防退开直接给了三分时，收球投篮优先。两侧横移都要比对手站稳时更快抓住机会。
    const play=slide=>trial(PH,{scene:'guard',mirror,slide});
    const set=play(0),left=play(-1),right=play(1);
    assert(set.fga && left.fga && right.fga && left.moveAt<set.moveAt,JSON.stringify({mirror,set,left,right}));
    if (right.moveAt==null) assert(right.zone==='three' && right.at<set.moveAt,JSON.stringify(right));
    else assert(right.moveAt<set.moveAt && left.moveAt!==right.moveAt,JSON.stringify(right));
  }
  console.log('组织任务下的实际连招', {holiday:links(guards),kyrie:links(creator),robwilliams:links(rim)});
  console.log('PASS 低位终结、协防出球、要位与绕前、外线变向和大空位急停');
}
