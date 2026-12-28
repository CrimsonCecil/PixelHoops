// Run with node qa/audit-skill-rules.cjs. The probes only add read access inside this Node process.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=name=>fs.readFileSync(path.resolve(__dirname,'../js/'+name+'.js'),'utf8');
const w={PH:{},performance,setTimeout(){},clearTimeout(){},addEventListener(){}};
w.window=w;
for(const name of ['tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5','team5']){
  const text=name!=='game'?src(name):src(name)
    .replace('PH.game = {','PH.probe={tryBlock,gTrig,HOOP,zeroInp,startFinish,releaseShot,dunkTakeoff,updateAction}; PH.game = {')
    .replace('const c = SK ? 0 : shotContest;', '$& PH.probe.release={c,shotContest,SK};');
  new Function('window','PH',text)(w,w.PH);
}
const {game:g,probe:q,PT,RX}=w.PH,{G,K,ARCH,ROSTER}=g;
function init(key) {
  g.seed(17);g.newGame({mode:'2p',arch0:key,arch1:'bam',target:11});
  G.phase='live';G.time=2;
  const [p,d]=G.players;
  Object.assign(p,{x:0,y:q.HOOP.y-1.8,hasBall:true,lastMoveT:1.5,face:Math.PI/2});
  Object.assign(d,{x:0,y:p.y+.6,hasBall:false,stance:true,face:-Math.PI/2});
  return [p,d];
}
for(const k of ROSTER) {
  const a=ARCH[k];assert(PT.of(a),k+' missing passive');
  if(a.skill){assert.equal(a.skill.id,k);assert(a.skill.cond&&a.skill.eff,k);}
}
for(const k of Object.keys(RX.skill5))assert(ARCH[k],k);
for(const k of ['jbrown','sga','trae']){
  const [p,d]=init(k),s=p.arch.skill;
  assert.match(s.cond,/0\.85 秒/);
  p.lastMoveT=G.time-.84;assert.equal(q.gTrig(p,s,d),true);
  p.lastMoveT=G.time-.86;assert.equal(q.gTrig(p,s,d),false);
}
for(const k of ['jbrown','cade']){
  const [p,d]=init(k);
  assert.match(p.arch.skill.eff,/无视干扰/);
  assert(q.startFinish(p,q.zeroInp(),'lay','a2',false));
  assert.equal(p.action.skill,k);
  q.releaseShot(p,0,'lay');
  assert(q.release.shotContest>0);assert.equal(q.release.c,0);assert.equal(q.release.SK,k);
  assert.equal(G.stats[0].sk,1);
}
for(const gap of [1.59,1.6,1.61]){
  const [p,d]=init('edwards');
  assert.match(p.arch.skill.cond,/小于 1\.6 米/);
  d.x=gap;d.y=p.y;
  p.action={type:'dunk',stand:true,stick:'stand',run0:0};
  q.dunkTakeoff(p,p.action);
  assert.equal(G.stats[0].sk,+(gap<1.6));
}
for(const [gap,guard] of [[1.39,''],[1.4,''],[1.35,'chin'],[1.35,'dunk'],[1.35,'layup']]) {
  const [p,d]=init('draymond');
  assert(p.arch.skill.cond.includes('小于 '+K.stlR+' 米')&&p.arch.skill.cond.includes('护球'));
  d.x=gap;d.y=p.y;d.hasBall=true;p.hasBall=false;p.face=0;
  Object.assign(G.ball,{x:d.x-.47,y:d.y,z:1.12,holder:d.id,state:'held'});
  if(guard==='chin')d.chinT=G.time+1;
  else if(guard)d.action={type:guard,t:0,vt:0,T:.4,inSteps:true};
  p.action={type:'steal',t:K.stlHitT,T:.6};
  q.updateAction(p,q.zeroInp(),1/60,false);
  assert.equal(G.stats[0].sk,+(gap<K.stlR&&!guard),gap+' '+guard);
}
// An actual hand contact still goes through the chase-chance roll (unlike the separate rim skill).
for(const k of ['ad','lebron'])for(const chance of [0,1]){
  const [d,p]=init(k);
  assert.match(d.arch.skill.cond,/1\.4 米/);
  assert.match(d.arch.skill.eff,/对抗/);
  Object.assign(d,{hasBall:false,z:.6,action:{type:'block',risen:true,t:.25,zmax:.7}});
  p.hasBall=true;
  const [x,y,z]=w.PH.rig(d).handR;
  const result=q.tryBlock(p,d,'lay',1,chance,{x,y,z},{type:'layup',chaseD:K.skChaseD},0);
  assert.equal(d.action.chase,true);
  assert.equal(result,!!chance);
}
const help=src('main');
assert(help.includes('特雷·杨：运球动作后 0.85 秒内'));
assert(help.includes('追梦格林：抢断判定时距持球人小于 1.4 米'));
console.log({players:ROSTER.length,skill:ROSTER.filter(k=>ARCH[k].skill).length,team:Object.keys(RX.skill5).length,probes:20});
