// node qa/dunk-slip.cjs [--profile C1.json]。同站位换人、换起跳时机，区分手中封盖、上升段封盖与碰筐投失。
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const {stage} = require('./dunk-air-contact.cjs');
const ctx = vm.createContext({performance:{now:()=>0},setTimeout(){},clearTimeout(){},navigator:{getGamepads:()=>[]}});
ctx.window = ctx;
ctx.Math = Object.assign(Object.create(Math),{random:()=>.475});
ctx.PH = {input:{endTick(){},read:()=>ctx.PH.game.t5.zeroInp()}};
for (const name of ['tape','tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5']) {
  let src = fs.readFileSync(path.join(__dirname,'..','js',name+'.js'),'utf8');
  if (name==='game') src = src.replace('PH.game = {','PH.airDkQA = { dunkTakeoff, finContact, d2l, updateAction, startBlock }; PH.game = {');
  vm.runInContext(src,ctx,{filename:name});
}
const P = ctx.PH, profile = process.argv.indexOf('--profile');
if (profile>=0) P.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8')));
function trial(seed,jump,shooter='gobert',guard='cmb',capture) {
  const s = stage(P,'arc',seed,false,shooter,{guard,angle:1.34,allowSwitch:true});
  const {p,d,G,a,step,events} = s;
  s.contact();
  const frames = [], samples = [];
  let first=-1, blocked=-1, fall=false, release, shot;
  for (let f=0; f<118; f++) {
    if (f===jump) P.airDkQA.startBlock(d,s.A.zeroInp());
    step();
    const b=G.ball, replay=G.rec.at(-1);
    if (capture) frames.push({...replay,f,s:{score:G.score.slice(),phase:G.phase,shotClock:G.shotClock,off:G.off}});
    if (p.knock==='fall') fall=true;
    if (G.lastShot && first<0) {
      first=f; shot=G.lastShot;
      if (shot.forcedRim) {
        assert.equal(b.shot.attempt,a);
        assert.equal(b.shot.info,shot);
        assert.equal(b.shot.kind,'lay');
        assert.equal(shot.prob,0);
        assert(b.vz>0 && p.z>0 && !p.hasBall && !shot.made);
        release={vz:b.vz,rolled:!!a.blockRolls?.[d.id]};
      }
    }
    if (shot?.blocked && blocked<0) blocked=f;
    if (shot && b.state==='shot' && b.shot.info===shot) {
      assert(!p.pose.dropMiss && !d.pose.dropMiss && b.dunkDropFrom==null);
      assert(Math.abs(b.z-replay.b.z)<.001);
    }
    samples.push({f,height:b.z,state:b.state,holder:b.holder,x:p.x,y:p.y,z:p.z});
  }
  P.game.setAudioSink(null);
  const sounds=events.filter(x=>x[0]==='play').map(x=>x[1]);
  return {seed,jump,shooter,guard,first,blocked,release,shot,adv:a.stall?.adv,fall,frames,samples,sounds,
    blk:G.stats[d.id].blk,fga:G.stats[p.id].fga,ina:G.stats[p.id].ina,tov:G.stats[p.id].tov,keys:G.players.map(q=>q.arch.key)};
}
module.exports=trial;
if (require.main===module) {
  // 同一收球随机数可使普通扣篮掉球。受阻或改上篮后到期的延迟检查不能取消出手。
  for (const path of ['plain','stall','switch']) {
    const s=stage(P,'arc',8092,false,'gobert',{guard:'cmb',angle:1.34,allowSwitch:true});
    const {p,d,a,G}=s;
    if (path==='stall') { s.contact(); assert.equal(a.stall.defender,d.id); }
    if (path==='switch') {
      a.blockRolls={[d.id]:true};
      assert(P.airDkQA.d2l(p,a,.3,true));
      assert.equal(p.action.blockRolls,a.blockRolls);
    }
    P.game.seed(Math.imul(35,2654435761)>>>0);
    p.action.vt=P.game.K.stlFumT;
    P.airDkQA.updateAction(p,s.A.zeroInp(),0);
    assert.equal(G.ball.state,path==='plain'?'loose':'held');
    if (path!=='plain') assert(p.action.fumbleChecked && p.hasBall);
    P.game.setAudioSink(null);
  }
  const c1=profile>=0;
  for (const [seed,jump,outcome,key,guard] of [
    [16011,0,'hand'],[16011,5,c1?'hand':'miss'],[31849,0,'miss'],[8092,0,'miss'],[79363,13,'miss'],
    [8092,0,'miss','lebron'],[8092,0,'made','edwards'],[8092,0,c1?'hand':'miss','gobert','shaq'],
    [c1?123:8092,17,'flight','gobert',c1?'cmb':'shaq']
  ]) {
    const r=trial(seed,jump,key,guard), block=outcome==='hand'||outcome==='flight';
    console.log(r.shooter,r.guard,seed,jump,outcome,r.first,r.blocked,r.release);
    assert.equal(r.blk,+block);
    assert.equal(r.fga,1);
    assert.equal(r.ina,1);
    assert.equal(r.tov,0);
    assert.equal(!!r.shot.made,outcome==='made');
    assert.equal(!!r.shot.blocked,block);
    assert(!r.shot.dropped && !r.sounds.includes('dunkDrop'));
    if (outcome==='hand') assert(r.blocked===r.first && !r.release);
    if (outcome==='flight') assert(r.blocked>r.first && !r.release.rolled && !r.fall);
    if (outcome==='miss') {
      assert(r.release && r.samples[r.first+2].height>r.samples[r.first].height);
      assert(r.sounds.includes('rim')||r.sounds.includes('board'));
      assert.equal(r.fall,r.adv<=-.25);
      if (key==null && (seed===31849||seed===8092)) assert(r.release.rolled,'手中封盖判过后不可重抽');
    }
  }
}
