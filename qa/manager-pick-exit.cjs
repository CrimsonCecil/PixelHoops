// 经理人 塞克斯顿等 12-26 22:54，视频 4:04.45、4:27.58 与 3:50.72。
// 录像只存动作和位置。按掩护站定帧重建对位和持球，出口、碰撞及攻防随后均由引擎选择。
(function(){
const scenes=[
[[6.88,11.982,0,0,-2.979,81.481],[-4.082,6.918,-1.351,4.513,-4.504,83.834],[-3.801,8.409,0,0,-13.499,80.346],[4.766,12.592,0,0,-1.083,79.989],[-2.767,10.176,1.112,-1.414,5.379,80.085],[-3.039,7.831,-0.617,1.766,3.861,79.711]],
[[-6.921,11.921,0,0,-0.147,80.143],[4.157,6.998,-5.371,-0.068,3.084,94.692],[2.773,7.674,0,0,0.725,78.696],[3.442,8.365,-1.943,-0.057,-7.372,78.525],[1.765,9.325,2.684,2.568,7.046,78.496],[-5.004,12.498,0,0,-8.324,77.978]],
[[-6.888,11.989,0,0,6.129,82.45],[4.555,6.845,-4.703,0.261,9.35,97.666],[3.632,7.695,0,0,-1.101,76.683],[-4.799,12.551,0,0,4.215,80.96],[2.543,9.675,0,0,-7.309,81.165],[4.395,7.936,-0.208,0.292,-1.309,73.59]]
];
function play(PH,{scene=0,who='jgreen',mirror=1,defense,seed=101,clock=16,offset=0}={}) {
  const {manager:m,game,T3}=PH, {G,t5:A}=game, {T}=T3;
  T3.stop(); m.cancel(); m.plan({core:1,attack:'pick',defense:'auto'});
  const {config,bench}=m.begin(); game.seed(seed);
  const slots=['sexton',who,'portis','kgeorge','jjj','nurkic'].map(arch=>({arch,role:'cpu'}));
  T3.start({...config,slots,replay:false},bench); A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[[14,17],[14,18],[11,17]][scene],shotClock:clock,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const M=G.players,h=M[1],s=M[2],d=M[scene===1?3:5];
  M.forEach((p,j)=>{
    const [x,y,vx,vy,face,stam]=scenes[scene][j];
    Object.assign(p,{x:x*mirror,y:y+offset,vx:vx*mirror,vy,face:mirror>0?face:Math.PI-face,stam,stun:0,cd:0,z:0,vz:0,speed:Math.hypot(vx,vy),action:null,hasBall:false});
  });
  if(defense) Object.assign(M[4],{x:defense[0]*mirror,y:defense[1],vx:0,vy:0,speed:0});
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h); G.needClear=false;
  Object.assign(h,{gather:false,dribDead:false,gotT:G.time-(scene===0?1.9:.62),gaUsed:true,catchDribbled:true,m3:{m:'pnr',on:true}});
  const marks=new Map((scene===1?[1,2,0]:[0,2,1]).map((id,j)=>[M[j+3],M[id]]));
  marks.forEach((p,q)=>{q.opp=p;p.opp=q;});
  const P={h,s,d,offball:false,phase:'set',at:G.time-.16,side:s.x<d.x?-1:1,planted:{x:s.x,y:s.y}};
  s.screen3=true; s.vx=s.vy=0;
  Object.assign(T,{marks,acquired:h.gotT,defTeam:1,nextPass:0,nextPick:G.time+3,cover:null,swap:null,pick:P});
  const out={};
  for (let i=0;i<160;i++) {
    T3.tick(1/60,{});
    if (P.hit) out.hit??=i;
    if (h.action?.type==='move') out.move??=i;
    if (P.read?.passed) out.passed??=i;
    if (h.action && ['shot','layup','dunk'].includes(h.action.type)) out.attack??=h.action.type;
    if (i===21) out.loc=[h.x*mirror,h.y];
    if (T.pass?.from===h) out.pass??=[i,T.pass.to.arch.key];
    if (G.lastShot?.who===1) { out.shot=[i,G.lastShot.zone,G.lastShot.contest]; break; }
    if (out.pass && T3.holder()) { out.caught=T3.holder().arch.key; break; }
    if (!out.pass && !h.hasBall && !h.action && G.ball.state!=='pass') break;
  }
  return out;
}
if(typeof module==='object')module.exports=play;else window.pickExit=play;
})();

if (typeof require==='function' && require.main===module) {
  const assert=require('node:assert/strict');
  global.window=global;
  const store=new Map();
  global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  for (const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','manager','managercoach','managerrotation'])
    require('../js/'+n+'.js');
  const m=PH.manager;
  for (let i=0;i<3;i++) m.choose(m.get().pack[0]);
  const run=opt=>module.exports(PH,opt);
  for (const mirror of [1,-1]) {
    const clips=[0,1,2].map(scene=>run({scene,mirror}));
    for (const r of clips) {
      assert(r.hit===1 && r.loc && r.passed && (r.move??Infinity)>21 && (r.pass?.[0]??Infinity)>21,JSON.stringify(r));
      assert(r.shot || r.attack && r.caught===r.pass?.[1],JSON.stringify(r));
    }
    assert(clips[0].loc[0]<-4.5 && clips[0].loc[1]>8.4 && clips[0].shot?.[1]==='lay');
    assert(clips[1].loc[0]<2.5 && clips[2].loc[0]<2.8);
    console.log('格林绕过波蒂斯',mirror,clips);
  }
  const drop={scene:2,defense:[0,12.5]};
  const green=run(drop), curry=run({...drop,who:'curry'}), driver=run({...drop,who:'morant'});
  const arc=run({...drop,defense:[0,14.5],offset:-2});
  for (const r of [green,curry,arc]) assert(r.hit && r.move==null && r.shot?.[2]<.35,JSON.stringify(r));
  assert(green.shot[1]==='mid' && curry.shot[1]==='mid' && arc.shot[1]==='three');
  assert(driver.attack==='dunk' && driver.shot?.[1]==='lay');
  const switchOut=run({defense:[-5.7,10.3]});
  assert(switchOut.hit && switchOut.pass?.[1]==='portis' && switchOut.caught==='portis');
  assert(run({scene:2,clock:1.2}).shot?.[0]<25);
  console.log('PASS 沉退挡投、换防外弹、突破手攻筐、读秒', {green,curry,driver,arc,switchOut});
}
