// node qa/paint-reach.cjs [--profile C1.json]。锁定动作相位和对位，检查实际手掌、球心及一次触球判定。
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const ctx = vm.createContext({performance:{now:()=>0},setTimeout(){},clearTimeout(){}});
ctx.window=ctx;
for (const file of ['tune','ptype','render','roster','measurements','r5','r2k','game','team3']) {
  let src=fs.readFileSync(__dirname+'/../js/'+file+'.js','utf8');
  if (file==='game') src=src.replace('PH.game = {','PH.probe = { updateGrip, dunkGrip, tryBlock }; PH.game = {')
    .replace('const dx_ = dg &&', 'PH.odds=chance; $&');
  vm.runInContext(src,ctx,{filename:file});
}
const {game,probe,dishRig,render,TUNE}=ctx.PH, {G}=game;
if (process.argv.includes('--profile')) TUNE.load(JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('--profile')+1],'utf8')));
function pair(attacker,defender='sengun') {
  game.newGame({mode:'2p',arch0:attacker,arch1:defender});
  const [p,d]=G.players;
  Object.assign(G,{mode:'t3',phase:'live',time:10,needClear:false});
  Object.assign(p,{hasBall:true,grip:null,stam:100,tm:0});
  Object.assign(d,{hasBall:false,stam:100,tm:1});
  G.ball.state='held'; G.ball.holder=p.id;
  return [p,d];
}
const gap=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
function checkArm(p,k,s) {
  const raw=dishRig({...p,grip:null});
  for(const [a,b] of [['sh','el'],['el','hand']])
    assert(Math.abs(gap(k[a+s],k[b+s])-gap(raw[a+s],raw[b+s]))<.001);
  assert(gap(k['hand'+s],k.ball)<=render.BALL_R+.001);
  const replay=dishRig({...p,action:null,grip:{...p.grip}});
  assert(gap(k.ball,replay.ball)<1e-6);
}
// 01-02 14:30 上篮离手前一帧。保持原来的收肘、朝向和重心高度，换人验证。
function lay(key,extra={}) {
  const [p]=pair(key);
  Object.assign(p,{x:.942,y:11.878,z:.639,face:-9.954,brPh:46.824,exr:.463,sq:1.1,anim:'layup'});
  Object.assign(p.pose,{tilt:.153,lean:-.211,lA:.453,lB:1.14,rA:.904,rB:1.291,aLp:1.264,aLq:-.052,aLe:1.59,aRp:1.424,aRq:-.085,aRe:1.51,yaw:-.178,reachR:1,reachL:1});
  const a=p.action={type:'layup',v:'normal',hand:1,ideal:.34,t:.30,cv:'dunk2lay',...extra};
  p.grip={right:1,dunk:false,fade:1,rim:0};
  probe.updateGrip(p,a,1/60);
  const k=dishRig(p), old=dishRig({...p,grip:{...p.grip,high:0}});
  if (p.grip.high) checkArm(p,k,'R');
  return [old.ball[2],k.ball[2],k.ball[2]-old.ball[2]];
}
const layups=['curry','sengun','edey','gobert'].map(key=>[key,...lay(key)]);
console.table(layups.map(([key,before,after,gain])=>({key,before,after,gain})));
assert(layups[2][3]>.16 && layups[3][3]>.12 && layups[2][3]>layups[1][3] && layups[0][3]===0);
assert(lay('edey',{cv:null,v:'power',rimLoad:'chin'})[2]>.1);
assert(lay('edey',{cv:null,sty:'strong'})[2]>.1);
for(const extra of [{cv:null,sty:'scoop'},{cv:'scoop'},{cv:null,v:'reverse'},{cv:null,v:'floater'},{cv:null,side:1},{t:.10},{alley:{}},{clutchT:.08}])
  assert.equal(lay('edey',extra)[2],0);
// 同场末次补扣。两手、球心均由比赛骨架算出，拿掉近沿目标还原原来的筐心瞄准。
function dunk(key,extra={},back=0,rise=0,turn=0) {
  const [p]=pair(key);
  Object.assign(p,{x:.082,y:12.204-back,z:.978+rise,face:1.942+turn,brPh:555.205,exr:.078,sq:1.046,anim:'dunk'});
  Object.assign(p.pose,{tilt:0,lean:-.03,lA:.944,lB:.6,rA:.867,rB:.589,aLp:2.866,aLq:-.189,aLe:.405,aRp:2.866,aRq:-.187,aRe:.405,bob:0,yaw:0,reachR:1,reachL:1});
  const a=p.action={type:'dunk',v:'two',hand:1,t:.4,T:.5,...extra};
  probe.updateGrip(p,a,1/60);
  const k=dishRig(p),now=probe.dunkGrip(p,a),old=probe.dunkGrip({...p,grip:{...p.grip,near:0}},a);
  if(now.reaches) for(const side of ['L','R']) checkArm(p,k,side);
  if (old.reaches) assert(now.reaches, key+' 原来能抓筐的动作不能失去球权');
  assert(now.z >= old.z-1e-8);
  return [key,old.z,now.z,Math.hypot(now.x,now.y-render.HOOP.y),now.reaches];
}
const dunks=['edey','gobert','sengun','curry'].map(k=>dunk(k));
console.table(dunks.map(([key,before,after,radius,reaches])=>({key,before,after,radius,reaches})));
assert(dunks[0][1]<3.05 && dunks[0][4] && dunks[0][3]<.23);
assert(!dunks[3][4] && !dunk('edey',{},1)[4]);
for (const extra of [{stall:{}},{alley:{}},{oopAir:{}}]) assert(!dunk('edey',extra)[4]);
const recovered=new Set();
let samples=0, improved=0;
for (const key of ['edey','gobert','porzingis','sengun','jokic','giannis','shaq']) {
  for (const back of [0,.08,.2,.45]) for (const rise of [-.06,0,.04,.08,.12,.16,.20]) for (const turn of [-.32,0,.32]) {
    const [,before,,,ok]=dunk(key,{},back,rise,turn);
    samples++;
    if (before<render.HOOP.z && ok) { improved++; recovered.add(key); }
  }
}
console.log({samples,improved,recovered});
assert(recovered.size>=3);
// 相同起跳高度和正面手球接触，改变防守人或距离，不改任何球员能力。
function odds(key,dist,kind='lay') {
  const [p,d]=pair('edey',key);
  Object.assign(p,{x:0,y:11,z:.55});
  Object.assign(d,{x:0,y:11+dist,z:.72,face:-Math.PI/2,action:{type:'block',rel:1,zmax:.8}});
  const [x,y,z]=dishRig(d).handR,att={type:kind==='lay'?'layup':kind,released:true};
  const tryAt=point=>probe.tryBlock(p,d,kind,.35,null,point,att,0);
  ctx.PH.odds=null;
  assert(!tryAt({x,y,z:z+2}) && ctx.PH.odds===null);
  tryAt({x,y,z});
  const chance=ctx.PH.odds;
  assert(chance>0 && chance<1);
  ctx.PH.odds=null;
  assert(!tryAt({x,y,z}) && ctx.PH.odds===null);
  return chance;
}
for(const kind of ['lay','dunk']) {
  const rows=['curry','sengun','kessler'].map(key=>[key,...[.22,.45,.8].map(d=>odds(key,d,kind))]);
  console.log(kind,rows);
  assert(rows[0][1]<rows[1][1] && rows[1][1]<rows[2][1]);
  assert(Math.abs(rows[1][1]-rows[1][2])<1e-6 && rows[1][2]>rows[1][3]);
}
