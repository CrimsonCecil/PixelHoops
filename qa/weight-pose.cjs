// 对照同一帧的原始跑姿和承重姿势。测量画出来的骨架和球，不用移动参数推算关节位置。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({ console, performance: { now: () => 0 }, setTimeout() {} });
ctx.window = ctx;
for (const name of ['tune', 'ptype', 'render', 'roster', 'measurements', 'r5', 'game', 'tape']) {
  let src = fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8');
  if (name === 'game') src = src.replace('PH.game = {', 'PH.poseQA = { poseTarget, groundWeightPose, updateBall, snapP }; PH.game = {');
  vm.runInContext(src, ctx, { filename: name + '.js' });
}
const { game, gait, poseQA, dishRig, TAPE } = ctx.PH;
const dt = 1/60;
const dist = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
const res = { frames:0, maxFoot:0, maxReplay:0, minHip:Infinity, minShoulder:Infinity, minDrop:Infinity, maxHandError:0 };
for (const key of ['trae', 'herb', 'wemby']) {
  game.newGame({ mode:'2p', arch0:key, arch1:'kobe' });
  const G = game.G, [p,opp] = G.players;
  assert.equal(p.arch.key, key);
  Object.assign(G,{ phase:'live', intro:null, tips:null });
  TAPE.start(G);
  for (const mode of ['dribble', 'sprint', 'fallback', 'track', 'stance', 'free']) for (const side of [-1,1]) {
    const ball = ['dribble','sprint','fallback'].includes(mode);
    const speed = ['free','sprint','fallback'].includes(mode) ? 7 : 3;
    Object.assign(p,{ x:0,y:5,z:0,face:Math.PI/2,hasBall:ball,hand:side,handX:side*.33,action:null,stun:0,
      gather:false,stance:mode==='stance',anim:ball||mode==='free'?'run':'def',
      carryId:mode==='sprint'?'lead':mode==='dribble'?'slide':null,
      sprW:speed===7?1:0,trackStep:null,slide:null,speed,
      vx:mode==='free'?0:side*speed,vy:mode==='free'?speed:0 });
    opp.hasBall = !ball;
    Object.assign(G.ball,{ state:'held', holder:ball?0:1, cT:0 });
    p.loadShift = { x:side,y:0,plant:side,turn:1 };
    let saved;
    for (let i=0;i<120;i++) {
      p.sq = mode==='stance' ? 1 : 1+.09*Math.sin(i*.2);
      p.drib = i%2?Math.PI/2:0; p.runPh = i*Math.PI/30;
      gait.slide(p,dt);
      const prev = p.pose.weightShift;
      p.pose = poseQA.poseTarget(p);
      const base = dishRig(p);
      if (prev) p.pose.weightShift=prev;
      poseQA.groundWeightPose(p,dt);
      assert(p.pose.weightShift);
      const {front,side:lateral} = p.pose.weightShift, f=p.face+(p.pose.yaw||0);
      assert(Math.abs(front*Math.cos(f)+lateral*Math.sin(f)-side)<1e-8);
      assert(Math.abs(front*Math.sin(f)-lateral*Math.cos(f))<1e-8);
      const k = dishRig(p), frame = poseQA.snapP(p);
      res.frames++;
      const hip = side*(k.pelvis[0]-base.pelvis[0]);
      const shoulder = side*(k.chest[0]-base.chest[0]);
      const drop = base.pelvis[2]-k.pelvis[2];
      res.minHip = Math.min(res.minHip,hip);
      res.minShoulder = Math.min(res.minShoulder,shoulder);
      res.minDrop = Math.min(res.minDrop,drop);
      assert(hip>.033 && shoulder>hip+.04 && drop>.019, JSON.stringify({key,mode,side,i,hip,shoulder,drop}));
      for (const s of ['L','R']) {
        for (const part of ['foot','toe']) res.maxFoot = Math.max(res.maxFoot,dist(base[part+s],k[part+s]));
        assert(dist(k['knee'+s],k['hip'+s]) > .27);
        assert(Math.abs(dist(k['knee'+s],k['hip'+s])-dist(k['knee'+s],k['foot'+s]))<1e-7);
      }
      if (ball) {
        poseQA.updateBall(0);
        const b = G.ball;
        if (!p.drib) assert.equal(b.z,.13);
        else {
          const gap = dist(k[side>0?'handR':'handL'],[b.x,b.y,b.z]);
          // 常规高点刚好贴球面。按键过渡时，原球路为掌心往前 6 厘米、往下 10 厘米。
          const expected = mode==='fallback' ? Math.hypot(.06,.1) : ctx.PH.render.BALL_R;
          res.maxHandError = Math.max(res.maxHandError,Math.abs(gap-expected));
          assert(gap < .14,JSON.stringify({key,mode,side,i,gap}));
        }
      }
      assert.deepEqual(dishRig(frame),k);
      if (i===24) {
        saved = { frame,k };
        TAPE.record(G,{t:G.time,p:[frame],b:G.ball},{});
        const tapeRig = dishRig(G.tape.frames.at(-1).p[0]);
        for (const n in k) res.maxReplay = Math.max(res.maxReplay, dist(k[n],tapeRig[n]));
        TAPE.record(G,{t:G.time,p:[frame],b:G.ball},{});
      }
    }
    p.loadShift.x = -side; p.loadShift.plant = -side;
    poseQA.groundWeightPose(p,dt);
    assert.deepEqual(dishRig(saved.frame),saved.k,'后续换脚不能改动之前的录像');
    for (const skip of [{z:.3},{stun:1},{gather:true},{action:{type:'shot'}},{anim:'post'},{pose:{...p.pose,shotPhase:0}}]) {
      const q = {...p,pose:{...p.pose},...skip};
      poseQA.groundWeightPose(q,dt);
      assert.equal(q.pose.weightShift,undefined);
    }
    p.loadShift=null;
    for (let i=0;i<10;i++) poseQA.groundWeightPose(p,dt);
    assert.equal(p.pose.weightShift,undefined);
  }
}
console.log('weight pose (metres)',res);
assert(res.maxFoot<1e-7,'承重不得改动落脚或鞋尖位置');
assert(res.maxHandError<1e-7,'运球最高点必须贴合当前骨架手掌');
assert(res.maxReplay<.01,'存盘回放应在量化误差内');

// 三对三实机输入。持球横跑、反向制动，在尚未卸力时直接起投。
const {stage} = require('./spin-footwork.cjs');
const PH = require('./replay-record.cjs').load();
for (const key of ['trae','wemby']) for (const gap of [1.5,5]) {
  const {p,tick} = stage(PH,key,{dt,gap,angle:0});
  let airborne = 0, brake = 0;
  for (let i=0;i<100;i++) {
    tick(false,0,{mx:i<25 ? 1 : i<33 ? -1 : 0,my:0,a1:i>=33 && i<60});
    if (i===32) {
      assert(p.loadShift.turn>.1 && p.pose.weightShift.sink>.04);
      const k = PH.dishRig(p);
      const base = PH.dishRig({...p,pose:{...p.pose,weightShift:null}});
      brake = base.pelvis[2]-k.pelvis[2];
      assert(brake>.025 && k.chest[0]>base.chest[0],'反向制动应沉髋且仍向原侧承重');
    }
    if (i===33) assert.equal(p.action?.type,'shot','制动中按下投篮，当帧要能起投');
    if (p.action?.type==='shot' || p.z>.01) {
      assert(!p.pose.weightShift,'起投和空中由投篮动作接管');
      if (p.z>.01) airborne++;
    }
  }
  assert(airborne>0);
  console.log('3V3 shot', {key,gap,brake,airborne});
}
