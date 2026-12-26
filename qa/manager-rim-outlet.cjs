// 经理人「西摩等 12-26 23:32」录像 03:25.05，最后一次变向结束前的持球帧。
// 录像不含 AI 内部状态。重建盯人和收招，之后用真实攻防、脚步和传球结算。
// node qa/manager-rim-outlet.cjs [--profile 配置.json]
(function () {
const frame = [
  [1.91,8.599,-4.135,8.281,2.036,57.061], [-5.919,10.646,-2.997,3.756,2.242,83.516],
  [2.81,11.403,4.394,.626,6.099,84.022], [1.145,11.798,-2.804,-2.662,-1.336,83.98],
  [1.51,6.581,.404,-.809,-.384,83.887,1.468], [-3.858,11.189,-2.199,2.733,2.248,83.976]
];
function play(PH, {who='hseymopa01', help, mate, mirror=1, seed=101, mode='org'}={}) {
  const {manager:m,game,T3}=PH, {G,t5:A}=game, {T}=T3;
  T3.stop(); m.cancel(); m.plan({core:-1,attack:'auto',defense:'auto'});
  const {config,bench}=m.begin();
  game.seed(seed);
  const slots=[who,'markkanen','hcambyma01','lamelo','edwards','johnibroome'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,replay:false},bench); A.checkStep(2);
  Object.assign(G,{time:221.217,phase:'live',off:0,score:[12,20],shotClock:16,tape:null,chk:null,intro:null,
    banner:null,needClear:false,clearOk:null,lastShot:null});
  const M=G.players,h=M[0];
  M.forEach((p,i)=>{
    const [, , , ,face,stam,stun=0]=frame[i];
    const [x,y,vx,vy]=i===3 && help || i===2 && mate || frame[i];
    Object.assign(p,{x:x*mirror,y,vx:vx*mirror,vy,face:mirror>0?face:Math.PI-face,stam,stun,
      cd:0,z:0,vz:0,speed:Math.hypot(vx,vy),action:null,hasBall:false});
  });
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h); G.needClear=false;
  Object.assign(h,{gather:false,dribDead:false,gotT:G.time-1.25,gaUsed:true,catchDribbled:true,
    lastMove:'hesi',mvEndT:G.time,lastMoveT:G.time,m3:{m:mode,on:true}});
  const marks=new Map([2,0,1].map((v,i)=>[M[i+3],M[v]]));
  marks.forEach((p,q)=>{q.opp=p;p.opp=q;});
  Object.assign(T,{marks,acquired:h.gotT,defTeam:1,nextPass:G.time,nextPick:G.time+3,cover:null,swap:null,pick:null});
  const out={start:game.distHoop(h)};
  for (let i=0;i<125;i++) {
    T3.tick(1/60,{});
    if (['layup','shot','dunk'].includes(h.action?.type))
      out.attack??={tick:i,type:h.action.type,move:h.action.v,dist:game.distHoop(h)};
    if (T.pass?.from===h) out.pass??={tick:i,to:T.pass.to.id};
    if (G.lastShot?.who===0) {out.shot={tick:i,zone:G.lastShot.zone,contest:G.lastShot.contest};break;}
    if (out.pass && T3.holder()) {out.caught=T3.holder().id;break;}
    if (!out.pass && !h.hasBall && !h.action && G.ball.state!=='pass') break;
  }
  return out;
}
function compare(PH) {
  const open={help:[6,11,0,0]};
  return {last:play(PH),mirror:play(PH,{mirror:-1}),clear:play(PH,open),
    power:play(PH,{...open,who:'giannis'}),cut:play(PH,{mate:[3.75,11.7,-5,0]}),
    set:play(PH,{mate:[2.6,11.7,0,0]})};
}
if (typeof module==='object') module.exports={play,compare};
else window.rimCompare=compare;
})();

if (typeof require==='function' && require.main===module) {
  const assert=require('node:assert/strict');
  global.window=global;
  const store=new Map();
  global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  for (const n of ['tune','ptype','bound-defaults','bound-ink','render','roster','measurements','r5','r2k',
    'history-data','history-skills','history-looks','history','game','b5','team3','manager','managercoach','managerrotation'])
    require('../js/'+n+'.js');
  const m=PH.manager;
  for (let i=0;i<3;i++) m.choose(m.get().pack[0]);
  if (process.argv[2]==='--profile') PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[3],'utf8')));
  const r=module.exports.compare(PH);
  console.log(JSON.stringify(r));
  for (const c of [r.last,r.mirror]) {
    assert(!c.pass && c.attack?.dist<c.start-.3 && c.attack.tick<12 && c.shot?.zone==='lay');
  }
  assert(r.clear.attack?.move==='normal' && r.clear.shot?.zone==='lay');
  assert(r.power.attack?.type==='dunk');
  for (const c of [r.cut,r.set]) assert(c.pass?.to===2 && c.caught===2);
  console.log('PASS 西摩推进终结、移开补防、不同持球人、顺下和篮下接应');
}
