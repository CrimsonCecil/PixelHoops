const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const root = path.join(__dirname, '..');
const baseline = process.argv.includes('--baseline');
const ctx = vm.createContext({ console, performance: { now: () => 0 }, setTimeout() {}, clearTimeout() {} });
ctx.window = ctx;
vm.runInContext('let seed = 7; Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)', ctx);
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team5','team3']) {
  const file = 'js/' + name + '.js';
  let code = baseline ? execFileSync('git',['show','ab2be97:'+file],{cwd:root, encoding:'utf8',maxBuffer:4e6}) : fs.readFileSync(path.join(root,file),'utf8');
  if (name === 'game') code = code.replace('_qa: {', '_qa: { startSteal, updatePlayer, updateBall, updateAction,');
  if (name === 'team5') code = code.replace('PH.T5 = {', 'PH.T5 = { passUpdate,');
  vm.runInContext(code, ctx, {filename:file});
}
const PH = ctx.PH, {game:gm,T5} = PH, {G,K,_qa:Q,t5:A} = gm;
const dist = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
const xyz = () => [G.ball.x,G.ball.y,G.ball.z];
function setup({def='djmurray',off='lyles',side=1,range=1.01,hz=60,phase=1,lateral=.6,force='clean'}={}) {
  gm.seed(77);
  gm.newGame({mode:'2p',arch0:off,arch1:def,target:999});
  const [p,d] = G.players, dt=1/hz;
  Object.assign(G,{time:0,phase:'live',needClear:false,off:0});
  Object.assign(p,{x:0,y:5,face:Math.PI/2,hand:side,handX:side*.33,hasBall:true,action:null,opp:d});
  Object.assign(d,{x:side*range*lateral,y:5+range*Math.sqrt(1-lateral*lateral),hasBall:false,face:-Math.PI/2,action:null,opp:p});
  Object.assign(G.ball,{state:'held',holder:p.id,dead:false});
  delete p.pose.passHands; delete d.pose.passHands;
  const step=()=>{ G.time+=dt; Q.updatePlayer(p,A.zeroInp(),dt); Q.updatePlayer(d,A.zeroInp(),dt); Q.updateBall(dt); };
  for(let i=0;i<hz/2;i++) step();
  p.drib=phase; Q.updateBall(0);
  gm.CFG.stealMul=force==='miss'?0:100;
  Object.assign(K,{stlMax:1,stlCl0:force==='clean'?1:0,stlClS:0,stlClTm:0});
  Q.startSteal(d);
  const a=d.action, s=a.swipe>0?'R':'L';
  return {p,d,dt,a,s,step};
}
const radius = PH.render.BALL_R;
const round = n => +n.toFixed(4);
const check = (condition, message) => { if (!baseline) assert(condition,message); };
function onBall(opts) {
  const {p,d,a,s,step,dt}=setup(opts);
  const origin=[d.x,d.y,d.z], shots=G.stats[p.id].fga;
  const hand=()=>PH.dishRig(d)['hand'+s], palm0=hand(), poses=[];
  let at, before, hit, maxWrist=0, maxElbow=0, peak=0, early=0, throughPickup=0;
  for(let f=1;f<opts.hz;f++){
    const wrist=hand(), elbow=PH.dishRig(d)['el'+s], b=xyz();
    step();
    const rig=PH.dishRig(d), palm=hand();
    assert([...palm,...rig['el'+s],...xyz()].every(Number.isFinite));
    if (!at && !a.done) {
      assert(p.hasBall && G.stats[d.id].stl===0 && !G.ball.poke);
      poses.push(dist(palm,palm0));
    }
    if (!at && a.done) {
      at=f; before=b;
      hit={f,side:s,path:a.path,sv:a.sv,contact:dist(palm,b),jump:dist(xyz(),b),
        gap:dist(palm,xyz()),result:a.poked?(G.ball.poke?'poke':'clean'):'miss'};
      check(hit.result===opts.force, JSON.stringify({opts,hit}));
      assert.deepEqual([d.x,d.y,d.z],origin);
      assert.equal(G.stats[p.id].fga,shots);
      if (opts.force!=='miss') {
        check(a.touched && hit.gap<=radius+1e-6 && hit.jump<1e-7,JSON.stringify(hit));
        const dot=G.ball.vx*(p.x-d.x)+G.ball.vy*(p.y-d.y);
        check(opts.force==='poke'?dot>0:dot<0,'切离方向');
        assert.equal(G.stats[d.id].stl,+(opts.force==='clean'));
        assert.equal(G.stats[p.id].tov,+(opts.force==='clean'));
      } else assert(p.hasBall && !a.poked && G.ball.state==='held');
      if (opts.trace) console.log(opts,hit);
    }
    if (at && f>at) peak=Math.max(peak,palm[2]);
    // 额外观察触球后 190 毫秒，散球拾取接管的手位由拾球动作负责。
    if (!at || f<=at+.19*opts.hz) {
      const delta=dist(palm,wrist);
      throughPickup=Math.max(throughPickup,delta);
      if(!at || f<=at+.09*opts.hz) early=Math.max(early,delta);
      if(!d.pose.scoopHand && !d.hasBall && !d.grip) {
        maxWrist=Math.max(maxWrist,delta);
        maxElbow=Math.max(maxElbow,dist(rig['el'+s],elbow));
      }
    }
    if (at && f>at+.28*opts.hz && !d.action && !d.stealFoot) break;
  }
  check(Math.max(...poses)>.12,'前摇应实际伸手');
  assert.equal(at,Math.ceil((K.stlHitT-1e-9)/dt));
  check(peak>.45*d.h,JSON.stringify({opts,peak}));
  assert(!d.action && !d.pose.stealHand && !d.stealFoot);
  return {...hit,peak,maxWrist,maxElbow,early,throughPickup,z:before[2],hz:opts.hz};
}
const results=[];
for (const hz of [30,60,120]) for(const side of [-1,1]) for(const force of ['clean','poke','miss']) {
  for(const phase of [0,1,2,3]) results.push(onBall({hz,side,phase,force,range:.94}));
}
const wins=results.filter(r=>r.result!=='miss');
console.log('on-ball',results.length,'won',wins.length,'missing palm',wins.filter(r=>r.contact>radius).length,
  'max pre-flight gap',round(Math.max(...wins.map(r=>r.contact))),'max ball jump',round(Math.max(...wins.map(r=>r.jump))));
console.log('60Hz force clean gaps',results.slice(36,40).map(r=>round(r.contact)));

for(const hz of [30,60,120]) {
  const rows=results.filter(r=>r.hz===hz);
  const wrist=Math.max(...rows.map(r=>r.maxWrist)),elbow=Math.max(...rows.map(r=>r.maxElbow));
  console.log(hz,'Hz  peak wrist / elbow step',round(wrist),round(elbow));
  console.log(hz,'Hz  wrist incl. pickup at +90 / +190 ms',round(Math.max(...rows.map(r=>r.early))),round(Math.max(...rows.map(r=>r.throughPickup))));
  check(Math.max(...rows.map(r=>r.throughPickup)) < 11.2/hz,'转身拾球时手腕跳帧');
  check(wrist<11/hz && elbow<({30:.36,60:.21,120:.16})[hz],'手肘或手腕跳帧');
}

// 一样的人距，近侧碰球触发技能，隔身挥空既不消耗冷却也不记抢断。
if (!baseline) for (const lateral of [-.95,.6]) {
  const {p,d,a,step}=setup({def:'draymond',lateral,range:1.15,phase:1});
  gm.CFG.stealMul=1;
  for(let i=0;i<30&&!a.done;i++)step();
  const hit=+(lateral>0);
  assert.deepEqual([+a.touched,G.stats[d.id].sk,G.stats[d.id].stl,G.stats[p.id].tov,+!!d.sk.cd],[hit,hit,hit,hit,hit]);
}

// 同一套按键，固定站位和手球起点。极端概率仅用于隔离接触门槛。
function hold({def='daniels',side=1,ball=[.24,.44,.94],change,preference,trace=false}={}) {
  const {p,d,dt}=setup({def,side,range:1.1,lateral:0,phase:1});
  d.action=null;
  if (preference!=null) d.arch={...d.arch,tend:{...d.arch.tend,stl:preference}};
  const place=([x,y,z])=>Object.assign(G.ball,{x:d.x-x*side,y:d.y-y,z});
  place(ball);
  Q.startSteal(d);
  const a=d.action, arm=a.swipe===1?'R':'L', hand=()=>PH.dishRig(d)['hand'+arm];
  const frames=[];
  while(!a.done && a.t<.5){
    G.time+=dt;
    if (a.t+dt>=K.stlHitT && change) place(change);
    Q.updatePlayer(d,A.zeroInp(),dt);
    frames.push(hand());
  }
  const ctr=xyz(), hit=dist(hand(),ctr);
  const pull=dist(frames.at(-1),frames[2]), result={def,side,path:a.path,sv:a.sv,arm,gap:round(hit),pull:round(pull),touched:!!a.touched,won:!!a.poked};
  const state=G.ball.state;
  for(let i=0;i<50;i++) {
    G.time+=dt; Q.updatePlayer(d,A.zeroInp(),dt);
    assert.equal(G.ball.state,state);
  }
  assert(!d.action && !d.pose.stealHand && !d.stealFoot);
  if(trace) console.log(result);
  return result;
}
if(!baseline) {
  for(const side of [-1,1]){
    const run=options=>hold({side,...options,trace:process.argv.includes('--trace')});
    const front=run({}), over=run({ball:[.1,.6,2.7]}), behind=run({ball:[.15,1.5,.95]});
    const cross=run({change:[-.46,.48,1.1]}), down=run({ball:[.20,.47,1.47]}), low=run({ball:[.17,.48,.39]});
    const short=run({ball:[.15,.3,1.03]}), lane=run({ball:[.63,.42,.93]});
    const stay=run({ball:[.12,.60,.86],preference:.25}), reach=run({ball:[.12,.60,.86],preference:1});
    assert.equal(front.arm,side>0?'R':'L');
    for(const r of [front,down,low,short,lane,stay,reach]) assert(r.won&&r.touched&&r.gap<=radius,JSON.stringify(r));
    for(const r of [cross,behind,over]) assert(!r.won&&!r.touched&&r.gap>radius,JSON.stringify(r));
    assert.equal(cross.arm,front.arm);
    assert.deepEqual([down.path,low.path,short.path,lane.path,stay.path,reach.path],['down','lift','dig','rake','jab','rake']);
    assert(Math.abs(stay.pull-reach.pull)>.025);
  }
}

// 同一露球点覆盖全名单。每人跑完整前摇，逐帧对比实际骨架的上臂、前臂长度。
function roster() {
  const paths={}, sizes=[], gaps=[];
  let worst=0,frames=0;
  gm.seed(75);
  gm.newGame({mode:'2p',arch0:'lyles',arch1:'joe',target:999});
  Object.assign(G,{time:1,phase:'live',needClear:false,off:0});
  const [p]=G.players, dt=1/60;
  gm.CFG.stealMul=100; K.stlB0=100; K.stlMax=K.stlCl0=1;
  for(const [i,key] of gm.ROSTER.entries()) {
    const side=i%2?-1:1, d=G.players[1]=A.makePlayer(1,key,'p2');
    assert.equal(d.arch.key,key);
    Object.assign(p,{x:0,y:5,hasBall:true,action:null,face:Math.PI/2,opp:d,handX:.33*side,stun:0});
    Object.assign(d,{x:.42*side,y:6,face:-Math.PI/2,opp:p,hasBall:false,action:null});
    delete d.pose.passHands;
    Object.assign(G.ball,{x:.20*side,y:5.42,z:.90,state:'held',holder:0,dead:false});
    Q.startSteal(d);
    const a=d.action, s=a.swipe<0?'L':'R', k0=PH.dishRig(d);
    assert.equal(s,side<0?'L':'R');
    for(let j=0;j<8;j++) {
      G.time+=dt; Q.updatePlayer(d,A.zeroInp(),dt);
      const k=PH.dishRig(d);
      for(const [x,y] of [['sh','el'],['el','hand']]) {
        worst=Math.max(worst,Math.abs(dist(k[x+s],k[y+s])-dist(k0[x+s],k0[y+s])));
      }
      frames++;
    }
    const gap=dist(PH.dishRig(d)['hand'+s],xyz());
    sizes.push(d.h);
    if(a.poked)gaps.push(gap);
    assert(a.done && Number.isFinite(gap) && (!a.poked || a.touched && gap<=radius+1e-6),key);
    paths[a.path]=(paths[a.path]||0)+1;
  }
  console.log('roster',sizes.length,'frames',frames,'range',Math.min(...sizes),Math.max(...sizes),
    'touch + win',gaps.length,'max gap',round(Math.max(...gaps)),'arm error',worst,paths);
  assert(worst<1e-5 && gaps.length===sizes.length);
}
if(!baseline && !process.argv.includes('--quick')) roster();

// 直接喂给正式 5V5 传球更新。拦截意愿固定为 1，检验线路变动或球高能否让防守落空。
function lane5(side,hz,kind) {
  T5.start({home:'LAL',away:'BOS',human:-1});
  const {T,TV}=T5, dt=1/hz;
  Object.assign(G,{time:3,phase:'live',off:0,needClear:false});
  Object.assign(T,{time:3,phase:'live',off:0});
  const [from,to]=G.players, d=G.players.find(q=>q.tm===1);
  const x=(kind==='far'?1.18:.28)*side,z=kind==='lob'?2.65:1.14;
  for (const p of G.players) {
    Object.assign(p,{hasBall:false,action:null,z:0,vx:0,vy:0,vz:0,stun:0,speed:0});
    delete p.pose.passHands;
  }
  Object.assign(from,{x,y:3,face:Math.PI/2});
  Object.assign(to,{x,y:9,face:-Math.PI/2});
  Object.assign(d,{x:0,y:6,face:Math.PI/2,stun:kind==='stun'?1:0});
  const P=T.ps={from,to,kind:'chest',t:.18,T:.6,x0:x,y0:3,z0:z,tx:x,ty:9,ex:x,ey:9,ez:z,ap:.02,er:0,
    int:{u:.5,ch:1,d,done:false}};
  Object.assign(G.ball,T5.passPoint(P),{state:'pass',holder:-1,lastTouch:from.id,dead:false,wasShot:false});
  Object.assign(TV,{t5_int_grab:kind==='tip'?0:1.6,t5_int_deflD:1.3,t5_int_defl:1});
  let prepared=0;
  while(!P.int.done && P.t<.4) {
    G.time+=dt;
    T5.passUpdate(dt);
    if (!P.int.done) {
      assert.equal(G.stats[d.id].stl,0);
      if(d.pose.passHands?.lane5) prepared++;
    }
  }
  const k=PH.dishRig(d), gap=Math.min(dist(xyz(),k.handL),dist(xyz(),k.handR));
  const result={kind,hz,side,state:G.ball.state,stl:G.stats[d.id].stl,gap:round(gap),prepared};
  if (process.argv.includes('--trace')) console.log(result);
  if (baseline) return result;
  if(kind==='tip'||kind==='catch'){
    assert(prepared>0 && gap<=radius,JSON.stringify(result));
    assert.equal(G.ball.state,kind==='tip'?'loose':'held');
    assert.equal(kind==='tip'?G.ball.lastTouch:G.ball.holder,d.id);
  } else assert.equal(G.ball.state,'pass',JSON.stringify(result));
  assert.equal(G.stats[d.id].stl,+(kind==='catch'));
  assert.equal(G.stats[from.id].tov,G.stats[d.id].stl);
  if(kind==='tip'||kind==='catch'){
    PH.input={read5:()=>({lx:0,ly:0,rx:0,ry:0}),endTick(){}};
    if(kind==='catch'){T.hum=1;T5.setCtl(d,'manual');}
    let held=0,peak=0;
    for(let i=0;i<Math.ceil(hz*(kind==='tip'?1.5:.32));i++){
      T5.tick(dt);
      if(G.ball.state!=='held')continue;
      const carrier=G.players[G.ball.holder],body=PH.dishRig(carrier);
      if(kind==='catch')assert.equal(carrier,d);
      const h=Math.min(dist(xyz(),body.handL),dist(xyz(),body.handR));
      assert(h<=radius+1e-6,JSON.stringify({kind,hz,side,i,h}));
      held++;peak=Math.max(peak,h);
      if(kind==='tip')break;
    }
    assert(held>0,JSON.stringify(result));
    if(kind==='catch')assert(held>=hz*.3);
    assert.equal(G.stats[d.id].stl,G.stats[from.id].tov);
    assert.equal(G.stats[d.id].stl,+(G.players[G.ball.holder].tm===d.tm));
    result.hold=round(peak);
  }
  return result;
}
const lanes=[];
for (const hz of [30,60,120]) for (const side of [-1,1]) for (const kind of ['catch','tip','far','lob','stun']) lanes.push(lane5(side,hz,kind));
if(!baseline)console.log('5v5 max palm gap, settle / tip pickup',...['catch','tip'].map(k=>Math.max(...lanes.filter(r=>r.kind===k).map(r=>r.hold))));
console.log('5v5',lanes.length,'unreachable steals',lanes.filter(r=>['far','lob','stun'].includes(r.kind)&&r.stl).length,
  'max catch/tip gap',Math.max(...lanes.filter(r=>['catch','tip'].includes(r.kind)).map(r=>r.gap)));

// 主动截传在两帧之间穿过掌面。手侧取自真的跨步方案，再给同一只手喂两个平行球路。
function sweep(side,gap) {
  T5.start({home:'LAL',away:'BOS',human:-1});
  const [from,to]=G.players, d=G.players.find(p=>p.tm===1);
  Object.assign(G,{phase:'live',time:4,off:0});
  Object.assign(T5.T,{phase:'live',time:4,off:0});
  Object.assign(d,{x:0,y:6,face:Math.PI/2,action:null,stun:0,hasBall:false,z:0});
  const P=T5.T.ps={from,to,kind:'chest',x0:side*.6,y0:3,z0:1.18,tx:side*.6,ty:9,ez:1.16,ap:.03,t:.20,T:.60};
  Object.assign(G.ball,T5.passPoint(P),{holder:-1,state:'pass',dead:false});
  Q.startSteal(d,true);
  const a=d.action, q=a.passSteal;
  assert(q && q.side===side);
  for(let i=0;i<7;i++) Q.updatePlayer(d,A.zeroInp(),1/60);
  const h=PH.dishRig(d)[side<0?'handL':'handR'];
  const old={x:h[0],y:h[1]-.22,z:h[2]+gap};
  Object.assign(G.ball,old,{y:h[1]+.22});
  gm.seed(77); gm.CFG.stealMul=100;
  const hit=A.passStealHit(P,old,1/60);
  assert.equal(G.stats[d.id].stl,0);
  if (!baseline) {
    assert.equal(!!hit,gap<radius);
    if(hit) {
      assert(Math.abs(hit.u-.5)<1e-6 && Math.abs(hit.d-gap)<1e-6);
      assert.equal(A.passStealHit(P,old,1/60),null);
    } else assert(!q.result);
  }
  return !!hit;
}
console.log('active sweeps L/R at 8cm and 20cm',[-1,1].map(side=>[sweep(side,.08),sweep(side,.20)]));

// 走原版大脑实战回合，检查实际显示的那一只手，换队后复核相同的输入时刻。
if(!baseline) {
  const {run}=require('./brain-layup-strip.cjs');
  const live=global.PH, tick=live.T3.tick, game=live.game.G, measured=[];
  let lastHand,peak=0;
  live.T3.tick=function(...args) {
    const value=tick.apply(this,args);
    for (const p of game.players) {
      const a=p.action;
      if(a?.type==='steal' && p.arch.key==='caruso' && a.t < .16){
        const k=live.dishRig(p), hand=k[a.swipe<0?'handL':'handR'];
        if(lastHand)peak=Math.max(peak,dist(hand,lastHand));
        lastHand=hand;
      }
      if (a?.type==='steal' && a.poked && a.cutAt===game.time && a.release?.at===game.time) {
        const k=live.dishRig(p), ball=game.ball;
        const gap=dist(k[a.swipe<0?'handL':'handR'],[ball.x,ball.y,ball.z]);
        assert(gap<=radius+1e-6);
        measured.push(gap);
      }
    }
    return value;
  };
  for(const reverse of [false,true]) for(const at of [10,12,13,14,15,16]) {
    lastHand=null;
    const r=run({off:'gafford',def:'caruso',mode:'manual',reverse,dx:.17,dy:1.9,at});
    assert.equal(r.hit,at+3);
    if(at===10 || at===16){assert(!r.touched && !r.struck && !r.stl && !r.blk);continue;}
    assert(r.touched && r.struck && r.handGap<=PH.render.BALL_R+1e-6,JSON.stringify(r));
    assert.deepEqual([r.stl,r.tov,r.fga,r.blk],at<15?[1,1,0,0]:[0,0,1,1]);
  }
  for(const reverse of [false,true]){
    lastHand=null;
    const r=run({off:'gafford',def:'caruso',mode:'manual',reverse,dx:.17,dy:1.52,at:0,delay:8});
    assert(!r.touched&&!r.stl&&!r.blk&&r.fg===1);
  }
  live.T3.tick=tick;
  assert.equal(measured.length,8);
  console.log('60 Hz cut wrist step',round(peak));
  assert(peak<=.2,'换队、切中、切空均不能跳腕');
  console.log('layup gather / lift',8,'negative',6,'max gap',round(Math.max(...measured)));
}
