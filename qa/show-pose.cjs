// 固定站位。读取实际比赛骨架、物理球心和录像，不用输入请求代替已画出的动作。
// node qa/show-pose.cjs [调参文件] [改前目录]
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
function load(root) {
  const ctx = vm.createContext({ performance: { now: () => 0 }, setTimeout() {} });
  ctx.window = ctx;
  for (const name of ['tune','ptype','render','roster','measurements','r5','game','tape']) {
    let src = fs.readFileSync(path.join(root,'js',name+'.js'),'utf8');
    if (name==='game') src = src.replace('PH.game = {',
      'PH.fakeQA = { poseTarget, updateBall, updateGrip, snapP, show:typeof showBallPose==="function" && showBallPose }; PH.game = {');
    vm.runInContext(src,ctx,{filename:name+'.js'});
  }
  if (process.argv[2]) ctx.PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
  return ctx.PH;
}
const dt = 1/60, dist = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
const metrics = {frames:0,transfers:0,minShift:1,minLift:1,maxGap:0,minGuard:1,maxStep:0,maxElbow:0,maxHandoff:0,maxPassElbow:0,maxReplay:0,taps:0,maxTapGap:0};
function sample(PH, key, mode, side, high, pass, enabled) {
  const {game,dishRig,AirPass,fakeQA:qa,TAPE} = PH;
  game.newGame({mode:'2p',arch0:key,arch1:'kobe'});
  const G=game.G, [p,to]=G.players, b=G.ball;
  assert.equal(p.arch.key,key);
  const finish=mode==='layup'||mode==='dunk', live=mode==='dribble'||mode==='fallback';
  Object.assign(G,{mode:'t3',phase:'live',off:0,intro:null,tips:null,time:1});
  const a=finish ? {type:mode,hand:-side,v:'normal',inSteps:true,si:0,st:0,t:0,
    wp:[{fx:0,fy:9,x:0,y:10,T:.36,lead:side===1?'L':'R'}]} : null;
  const hand=live?side:-side;
  Object.assign(p,{tm:0,x:0,y:9,z:0,face:Math.PI/2,hasBall:true,action:a,stun:0,
    hand,handX:hand*.33,gather:!live,anim:finish?mode:'run',carryId:mode==='dribble'?'slide':null,
    drib:Math.PI/2,speed:0,vx:0,vy:0,runPh:0});
  Object.assign(to,{tm:0,x:3*side,y:9.5,hasBall:false});
  Object.assign(b,{state:'held',holder:0,cT:0,dead:false,x:-side*.15,y:9.35,z:1.18});
  TAPE.start(G);
  const lead=side>0?'R':'L', guard=side>0?'L':'R', frames=[];
  let prev, saved, priorRig;
  for(let i=0;i<=21;i++) {
    G.time+=dt;
    if(a) a.st=i*dt;
    const w=Math.sin(Math.PI*Math.max(0,(i-3)/18))**2;
    p.showBall=enabled?{x:to.x,y:to.y,w,high}:null;
    const last=p.pose.showBall;
    p.pose=qa.poseTarget(p);
    if (last) p.pose.showBall=last;
    qa.updateGrip(p,a,dt);
    if (qa.show) qa.show(p,dt);
    qa.updateBall(dt);
    const k=dishRig(p), ball=[b.x,b.y,b.z];
    frames.push({ball,footL:Array.from(k.footL),footR:Array.from(k.footR)});
    if (!enabled) continue;
    metrics.frames++;
    const base=dishRig({...p,pose:{...p.pose,showBall:null}});
    for(const s of ['L','R']) {
      assert.equal(dist(k['foot'+s],base['foot'+s]),0);
      if (priorRig) metrics.maxElbow=Math.max(metrics.maxElbow,dist(k['el'+s],priorRig['el'+s]));
      for(const [x,y] of [['sh','el'],['el','hand']])
        assert(Math.abs(dist(k[x+s],k[y+s])-dist(base[x+s],base[y+s])) < 1e-6);
    }
    assert.equal(p.hand,hand); assert.equal(p.gather,!live); assert.equal(p.action,a);
    if (p.pose.showBall) {
      assert.equal(p.pose.showBall.side,side);
      assert.equal(p.pose.showBall.dribble,live);
      const gap=dist(ball,k['hand'+lead]);
      metrics.maxGap=Math.max(metrics.maxGap,gap);
      assert(gap<=PH.render.BALL_R+1e-6,JSON.stringify({key,mode,side,i,high,gap}));
      if(!live) assert(dist(ball,k.ball)<1e-7);
    }
    if(prev) metrics.maxStep=Math.max(metrics.maxStep,dist(prev,ball));
    prev=ball; priorRig=k;
    if (i===(pass||12)) {
      if(i===12) assert.equal(p.pose.showBall.w,1);
      if (!live && i===12) {
        metrics.minShift=Math.min(metrics.minShift,side*(ball[0]-base.ball[0]));
        metrics.minGuard=Math.min(metrics.minGuard,dist(ball,k['hand'+guard]));
        if (high) metrics.minLift=Math.min(metrics.minLift,ball[2]-base.ball[2]);
      }
      const frame=qa.snapP(p);
      TAPE.record(G,{t:G.time,p:[frame],b},{});
      const playback=dishRig(G.tape.frames.at(-1).p[0]);
      for(const n of ['handL','handR','shL','shR',...(live?[]:['ball'])])
        metrics.maxReplay=Math.max(metrics.maxReplay,dist(k[n],playback[n]));
      saved={frame,k};
      for (const block of [{hasBall:false},{stun:1},{post:true},{action:{type:'shot'}},
        {action:{type:'move'}},{handSwap:true},{action:{...a,inSteps:false}},
        ...(live?[{drib:0},{carryHit:true}]:[])]) {
        const test={...p,pose:{...p.pose},...block};
        qa.show(test,dt);
        assert.equal(test.pose.showBall,undefined);
      }
      if (live) {
        // 球已经开始下落，比较推拍的真实手位和不跟压的同帧手位。不能改动合球、换手或触地时点。
        p.drib=Math.asin(.87);
        qa.show(p,dt);
        const highPalm=dishRig(p)['hand'+lead];
        qa.updateBall(dt);
        const tapBall=[b.x,b.y,b.z], tap=dishRig(p)['hand'+lead];
        const gap=dist(tap,tapBall);
        assert(tap[2]<highPalm[2] && tap[2]>=b.z && gap<dist(highPalm,tapBall));
        assert(!p.gather && p.hand===hand);
        metrics.taps++; metrics.maxTapGap=Math.max(metrics.maxTapGap,gap);
        p.drib=Math.PI/2;
        p.pose.showBall=frame.pose.showBall;
        Object.assign(b,{x:ball[0],y:ball[1],z:ball[2]});
      }
      if(pass) {
        const next=AirPass.begin(p,to,a);
        assert.equal(next.side,lead);
        assert.equal(p.pose.showBall,undefined);
        const now=dishRig(p);
        for (const n of ['handL','handR','shL','shR'])
          metrics.maxHandoff=Math.max(metrics.maxHandoff,dist(k[n],now[n]));
        for (const s of ['L','R']) metrics.maxPassElbow=Math.max(metrics.maxPassElbow,dist(k['el'+s],now['el'+s]));
        assert.equal(dist(ball,[b.x,b.y,b.z]),0);
        let releases=0;
        for(let j=0;j<40&&!next.released;j++) {
          AirPass.step(p,dt,()=>{releases++; b.state='pass'; b.holder=-1; p.hasBall=false;});
          const gap=dist(dishRig(p)['hand'+lead],[b.x,b.y,b.z]);
          assert(gap<=PH.render.BALL_R+1e-6,JSON.stringify({key,mode,side,i,j,high,gap}));
        }
        assert.equal(releases,1);
        metrics.transfers++;
        break;
      }
    }
    if(i===21) assert.equal(p.pose.showBall,undefined);
  }
  if(saved) assert.deepEqual(dishRig(saved.frame),saved.k);
  return frames;
}
const current=load(path.join(__dirname,'..')), before=process.argv[3]&&load(process.argv[3]);
for (const key of ['trae','herb','wemby']) for(const side of [-1,1])
  for(const mode of ['layup','dunk','hold','dribble','fallback']) for(const high of [false,true]) {
    const args=[key,mode,side,high];
    const base=sample(before||current,...args,false,false), shown=sample(current,...args,false,true);
    if(before) assert.deepEqual(sample(current,...args,false,false),base);
    for (const i of [0,21]) assert.deepEqual(shown[i],base[i]);
    if(mode==='layup'||mode==='dunk') for (const i of [7,12,19]) sample(current,...args,i,true);
  }
console.log(metrics);
assert(metrics.minShift>.35 && metrics.minGuard>.45 && metrics.minLift>.20);
assert(metrics.maxStep<.25 && metrics.maxReplay<.01 && metrics.maxHandoff<.005);
assert(metrics.maxElbow<.2 && metrics.maxPassElbow<.1 && metrics.taps===24);

// 复现长臂球员低拍转高举同帧叠加的问题。只在收步开始时指定亮球意图，
// 余下部分走完整三对三循环。这组不计入 AI 自然亮球次数。
require('./brain-teamwork.cjs');
const {driveTrial}=require('./t3-board-kick.cjs');
const {game,T3}=global.PH, {G}=game, {T}=T3;
if (process.argv[2]) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
function drive(key,offer) {
  let prev, began=false, frame=0, lift, peak=0, maxStep=0;
  const fixture={...PH,T3:{...T3,tick(dt,input) {
    const [h,q]=G.players, a=h.action;
    if (a?.inSteps && !began) {
      const now=G.time;
      began=true;
      if (offer) T.brain.offer={owner:h,ctrl:h.ctrl,got:T.acquired,x:q.x,y:q.y,high:true,startAt:now,end:now+.34};
    }
    T3.tick(dt,input);
    frame++;
    if (!began || lift) return;
    if (!h.action?.inSteps) {lift=frame; return;}
    const p=h.pose.showBall, b=G.ball, pos=[b.x-h.x,b.y-h.y,b.z-h.z];
    if (prev) maxStep=Math.max(maxStep,dist(pos,prev));
    if (p) {
      assert(!h.grip.gather);
      assert(dist([b.x,b.y,b.z],PH.dishRig(h)[p.side>0?'handR':'handL'])<=PH.render.BALL_R);
      peak=Math.max(peak,p.w);
    }
    prev=pos;
  }}};
  const result=driveTrial(fixture,'open',1,key);
  assert(lift && result.who===0);
  return {lift,peak,maxStep};
}
for(const key of ['nash','lebron','shaq','wemby']) {
  const plain=drive(key,false), shown=drive(key,true);
  console.log(key,{plain,shown});
  assert.equal(plain.peak,0);
  assert.equal(shown.peak,1);
  assert.equal(plain.lift,shown.lift);
  assert(shown.maxStep<=Math.max(plain.maxStep,.25));
}
