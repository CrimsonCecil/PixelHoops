// node qa/dunk-slip.cjs [--profile C1.json]。同站位真盖帽及三档脱手。每拍读取画面骨架，不从动作名推断是否伸手。
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const {stage} = require('./dunk-air-contact.cjs');
const ctx = vm.createContext({performance:{now:()=>0},setTimeout(){},clearTimeout(){},navigator:{getGamepads:()=>[]}});
ctx.window = ctx;
ctx.Math = Object.assign(Object.create(Math),{random:()=>.475});
ctx.PH = {input:{endTick(){},read:()=>ctx.PH.game.t5.zeroInp()}};
for (const name of ['tape','tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5']) {
  let src = fs.readFileSync(path.join(__dirname,'..','js',name+'.js'),'utf8');
  if (name==='game') src = src.replace('PH.game = {','PH.airDkQA = { dunkTakeoff, finContact, updateAction, startBlock }; PH.game = {');
  if (name==='render') src = src.replace('PH.dishRig = visualRig;', 'PH.viewQA=camera3; PH.drawQA=displayRig; PH.dishRig = visualRig;');
  vm.runInContext(src,ctx,{filename:name});
}
const P = ctx.PH, profile = process.argv.indexOf('--profile');
if (profile>=0) P.TUNE.load(JSON.parse(fs.readFileSync(process.argv[profile+1],'utf8')));
const gap = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
function trial(seed,jump,shooter='gobert',guard='cmb',capture) {
  const s = stage(P,'arc',seed,false,shooter,{guard,angle:1.34,allowSwitch:true});
  const {p,d,G,a,step,events} = s;
  s.contact();
  const frames = [], samples = [];
  let first = -1, fall = false;
  for (let f=0; f<118; f++) {
    if (f===jump) P.airDkQA.startBlock(d,s.A.zeroInp());
    step();
    if (G.lastShot && first<0) first=f;
    const b=G.ball, ball=[b.x,b.y,b.z], pose=p.pose.dropMiss;
    const k=P.drawQA(p,b.state==='loose'), h=P.drawQA(d,b.state==='loose');
    const replay=G.rec.at(-1);
    if (capture) frames.push({...replay,f,s:{score:G.score.slice(),phase:G.phase,shotClock:G.shotClock,off:G.off}});
    if (p.knock==='fall') fall=true;
    if (pose) {
      if (pose.t<.21) { assert.equal(b.state,'loose'); assert.equal(b.holder,-1); }
      assert(p.z>0 && p.contactFall?.kind==='drop');
      for (const side of ['L','R']) {
        const palm = k['hand'+side];
        assert(palm.every(Number.isFinite));
        if (pose.t>=.075 && pose.t<=.21) {
          const axis=k['fg'+side].map((v,i)=>v-palm[i]);
          const u=Math.max(0,Math.min(1,axis.reduce((n,v,i)=>n+v*(ball[i]-palm[i]),0)/axis.reduce((n,v)=>n+v*v,0)));
          assert(gap(palm.map((v,i)=>v+u*axis[i]),ball)>P.render.BALL_R,'指尖不能穿球');
        }
        const old=P.dishRig(p);
        for (const [from,to] of [['sh','el'],['el','hand']]) {
          const length = r=>gap(r[from+side],r[to+side]);
          assert(Math.abs(length(k)-length(old))<.001,'上臂与前臂不能拉长');
        }
        assert(gap(palm,P.drawQA(replay.p[p.id],true)['hand'+side])<.001,'录像手位');
      }
    }
    // 用比赛机位检查原速下的轮廓。以球直径归一，区分主动探手和球自己掉到手边。
    let motion;
    if (pose?.level===1) {
      P.viewQA(G,1/60);
      const lead=pose.lead, other=lead==='L'?'R':'L', project=P.render.proj;
      const center=project(...ball), hand=project(...k['hand'+lead]), head=project(...k.head);
      const sh=project(...k['sh'+lead]), diameter=2*P.render.BALL_R*center.s;
      motion={lead, gap:gap(k['hand'+lead],ball), far:gap(k['hand'+other],ball),
        lift:(sh.y-hand.y)/diameter, visible:Math.hypot(head.x-hand.x,head.y-hand.y)/diameter,
        separation:Math.hypot(center.x-hand.x,center.y-hand.y)/diameter};
    }
    samples.push({motion,f,t:first<0?-1:f-first,level:pose?.level,left:gap(k.handL,ball),right:gap(k.handR,ball),
      guard:Math.min(gap(h.handL,ball),gap(h.handR,ball)),height:b.z,state:b.state,holder:b.holder,knock:p.knock});
  }
  P.game.setAudioSink(null);
  const sounds=events.filter(x=>x[0]==='play').map(x=>x[1]);
  return {seed,jump,shooter,guard,first,adv:a.stall?.adv,fall,frames,samples,sounds,
    blk:G.stats[d.id].blk,fga:G.stats[p.id].fga,keys:G.players.map(q=>q.arch.key)};
}
module.exports=trial;
if (require.main===module) {
  for (const [seed,jump,level] of [[16011,0,0], [16011,5,profile>=0 ? 0 : 3],[31849,0,1],[8092,0,2],[79363,13,3]]) {
    const r=trial(seed,jump), frames=r.samples.filter(x=>x.level);
    assert.equal(r.blk,level?0:1);
    assert.equal(r.fga,level?0:1);
    assert.equal(r.sounds.filter(k=>k==='dunkDrop').length,level?1:0);
    assert.equal(r.sounds.includes('bigblock'),!level);
    if (!level) { assert.equal(frames.length,0); continue; }
    assert.equal(r.fall,level===3);
    assert(frames.length>=16 && frames.every(x=>x.level===level));
    assert(!r.samples.at(-1).level);
    const mid=frames.filter(x=>x.t>=9 && x.t<=13);
    const best=side=>Math.min(...mid.map(x=>x[side]));
    const retreat=frames.find(x=>x.t===6);
    assert(best('right')<retreat.right-.1 && frames.at(-1).right>best('right')+.3,'先缩回再追球，最后失手');
    assert(level===1 ? best('left')>1 : best('left')<retreat.left-.2,'单手回捞或双手补抓');
    assert(mid.every(x=>Math.min(x.left,x.right,x.guard)>P.render.BALL_R),'追球没有接住或打到球');
    console.log(level,seed,r.adv,best('left'),best('right'));
  }
  // 同时检查 60Hz 及每隔一帧采样的两种起点，不依赖单个闪过的关键帧。
  for (const [seed,key,side] of [[31849,'gobert','R'],[8092,'lebron','L']]) {
    const frames=trial(seed,0,key).samples.filter(x=>x.motion);
    assert(frames.every(x=>x.motion.lead===side));
    const back=frames.find(x=>x.t===5), near=frames.find(x=>x.t===11);
    assert(back.motion.gap>.69 && near.motion.gap<.26);
    assert(near.motion.lift-back.motion.lift>1,'手腕相对同侧肩膀要上提至少一个球径');
    for (const parity of [0,1]) {
      const seq=frames.filter(x=>x.t%2===parity);
      const load=seq.filter(x=>x.t<=8 && x.motion.gap>.5 && x.motion.visible>.8);
      const reach=seq.filter(x=>x.t>=9 && x.t<=15 && x.motion.gap<=.32 &&
        x.motion.separation>.55 && x.motion.visible>.75 && x.motion.far>x.motion.gap+.35);
      const miss=seq.filter(x=>x.t>15 && x.motion.gap>.45);
      assert(load.length>=2 && reach.length>=3 && miss.length>=2, key+' 原速轮廓需能分开收手、回捞和抓空');
    }
  }
  // 换扣将、换对位，验证动画仍由真实结果决定。
  const light=trial(8092,0,'lebron'), made=trial(8092,0,'edwards'), wall=trial(8092,0,'gobert','shaq');
  assert.equal(light.samples[light.first].level,1);
  assert(made.sounds.includes('dunk') && !made.samples.some(x=>x.level));
  if (profile>=0) assert(wall.blk===1 && !wall.samples.some(x=>x.level));
  else assert(wall.fall && wall.samples[wall.first].level===3);
}
