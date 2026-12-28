// node qa/motion-board-v2.cjs 逐帧测比赛实际绘制的手掌，含历史球员。
const assert = require('node:assert/strict');
const PH = require('./replay-record.cjs').load(null, () => 0.36, true);
const { game: gm, T3, T5 } = PH, { G, t5: A } = gm;
const point = p => [p.x,p.y,p.z];
const dist = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));
const R = PH.render.BALL_R + 1e-7;
const gaps = (k,b) => [dist(k.handL,point(b)),dist(k.handR,point(b))];
const len = (k,s) => dist(k['hand'+s],k['el'+s]) + dist(k['el'+s],k['sh'+s]);
const total = { boards:0, frames:0, maxGap:0, maxDeltaArm:0, maxSpeed:0 };

function solo(arch0, off = 1) {
  gm.newGame({ mode:'2p', arch0, arch1:'jokic', target:999 });
  gm.introEnd();
  Object.assign(G,{ time:50, phase:'live', off, needClear:false, intro:null, chk:null });
  const [p,o] = G.players;
  Object.assign(p,{ x:0,y:8,z:0,vx:0,vy:0,vz:0,face:Math.PI/2,hasBall:false,gather:false,stun:0,action:null });
  Object.assign(o,{ off:true,hasBall:false,x:4,y:2 });
  return p;
}
function loose(p, x, y, z, wait = 0, vz = 0) {
  Object.assign(G.ball,{ x:p.x+x,y:p.y+y,z:p.z+z,vx:0,vy:0,vz,state:'loose',wasShot:true,dead:false,
    holder:-1,lastTouch:1,noPick:wait,lk:null,shot:null });
  return G.ball;
}
for (const key of ['luka','trae','wemby','jokic','shaq']) {
  const p = solo(key), b = loose(p,.10,.13,p.h*.69);
  for (let i=0;i<22;i++) gm.tick(1/60,()=>A.zeroInp());
  assert(p.hasBall && p.gather,key);
  let low = b.z;
  for (let i=0;i<35;i++) {
    gm.tick(1/60,q=>({...A.zeroInp(),my:q===p?1:0}));
    if (b.z>low+.01) break;
    low = Math.min(low,b.z);
  }
  assert(low<.25,key+' 摘板后第一拍应落地 '+low);
}
function roster() {
  const result = { players:0, highWait:0, highCaught:0, chestCaught:0, early:0, maxFirstGap:0 };
  for (const key of Object.keys(gm.ARCH)) {
    const p = solo(key), b = loose(p,0,0.08,p.h*1.208);
    assert.equal(p.arch.key,key);
    result.players++;
    function step() {
      gm.tick(1/60, A.zeroInp);
      const d = Math.min(...gaps(PH.dishRig(p),b));
      if (!p.hasBall) {
        assert.equal(b.lastTouch,1);
        assert.equal(G.stats[0].reb,0);
        return false;
      }
      assert.equal(G.stats[0].dreb,1);
      result.maxFirstGap = Math.max(result.maxFirstGap,d);
      if (d > R) result.early++;
      return true;
    }
    if (step()) result.highCaught++;
    else {
      result.highWait++;
      // 原地球员不变，移到胸前比较。高球和胸前球各自只给一步。
      loose(p,0.1,0.13,p.h*0.69);
      if (step()) result.chestCaught++;
    }
  }
  console.log('原地高板与胸前球',result);
  assert.equal(result.early,0);
  assert.equal(result.highWait,result.players);
  assert.equal(result.highWait,result.chestCaught);
}
if (!process.argv.includes('--quick')) roster();

function scene(key, off = 0) {
  T3.stop();
  T3.start({ slots:['flagg','edgecombe','duren','herro','mpj',key].map(arch=>({ arch,role:'human' })),local:2,replay:false });
  Object.assign(G,{ time:50,phase:'live',intro:null,chk:null,off,needClear:false });
  G.players.forEach((p,i) => Object.assign(p,{ x:-5+i*2,y:3,z:0,vx:0,vy:0,vz:0,action:null,hasBall:false,gather:false,stun:0 }));
  const p = G.players[5], input = G.players.map(()=>A.zeroInp());
  Object.assign(p,{ x:0,y:9.6,face:Math.PI/2 });
  gm.seed(42*7919);
  return { p,input,step:dt=>T3.tick(dt,input) };
}
function jump(p,z=0.7) {
  Object.assign(p,{ z,vz:1,anim:'block',action:{type:'block',t:0.26,rel:1,reb:true,zmax:0.78} });
}
function collect(key,hz,side,kind,attack=false,pressure=false) {
  const { p,step,input } = scene(key,Number(attack)), dt = 1/hz;
  const floor = kind==='scoop', center = kind==='two';
  const label = [key,hz,side,kind,attack,pressure].join(' ');
  if (!floor) jump(p);
  if (pressure) {
    const q = G.players[0];
    Object.assign(q,{x:side*1.22,y:p.y,face:Math.PI});
    jump(q,0.36);
  }
  const b = loose(p,side*(center?0.035:floor?0.24:0.32),0.14,floor?0.13:2.86,floor?0:0.06,floor?0:-2.4);
  const initial = PH.dishRig(p), arm = len(initial,'R');
  let approach = false, caught, single = false, both = false, previous, secured, maxLean=0;
  for (let i=0;i<0.72*hz;i++) {
    const before = point(b), vz=b.vz;
    step(dt);
    const k = PH.dishRig(p), distances = gaps(k,b);
    const near = Math.min(...distances), far = Math.max(...distances);
    for (const s of ['L','R']) {
      const delta = Math.abs(len(k,s)-arm);
      total.maxDeltaArm = Math.max(total.maxDeltaArm,delta);
      assert(delta < 0.001,label+' 臂长');
    }
    if (!p.hasBall) {
      assert(!caught && !G.stats[p.id].reb && b.lastTouch===1 && b.state==='loose',label+' 触球前无归属');
      if (p.pose.board && near>R) approach=true;
      maxLean=Math.max(p.pose.lean,maxLean);
      continue;
    }
    if (!caught) {
      caught = G.time;
      assert(approach,label+' 有可见迎球');
      assert.equal(p.boardGather?.style,kind,label);
      assert.equal(G.needClear,!attack,label+' 前后场清球');
      assert(dist(point(b),[before[0],before[1],Math.max(.13,before[2]+vz*dt)])<1e-6,label+' 首帧不挪球');
      // 同一个蹲姿对博格斯和波尔的绝对下降量不同，按本人身高测量。
      if (floor) assert(maxLean>0.4 && k.chest[2]<initial.chest[2]-0.2*p.h,label+' 屈膝坐髋');
      if (pressure) assert.equal(p.boardGather.away,-side,label+' 护球侧');
      total.boards++;
    }
    assert.equal(b.holder,p.id,label);
    assert.equal(G.stats[p.id][attack?'oreb':'dreb'],1);
    assert.equal(G.stats[p.id].fga,0);
    if (previous) {
      const speed = dist(previous,point(b))/dt;
      total.maxSpeed = Math.max(total.maxSpeed,speed);
      assert(speed < 14,label+' 回收轨迹');
    }
    previous = point(b);
    assert(near<=R,label+' 持球手脱球 '+near);
    total.maxGap = Math.max(total.maxGap,near);
    total.frames++;
    if (near<=R && far>R+.15 && distances[side>0?1:0]===near) single=true;
    if (far<=R && dist(k.handL,k.handR)>0.18 && (floor || p.z>0.08)) both=true;
    if (p.action && p.z>0.08 && G.time-caught>0.24) secured={ height:b.z-p.z, x:b.x-p.x };
  }
  assert(caught && both && !p.boardGather && !p.action && !p.z,label+' 合球落稳');
  if (kind==='one') assert(single,label+' 侧手先到');
  if (pressure) assert(secured.x*side < -0.065,label+' 收向远侧');
  input[p.id].mx=side;
  for(let i=0;i<0.25*hz;i++) step(dt);
  assert(p.hasBall && !p.pose.board && !p.gather && !G.stats[p.id].tov,label+' 带球起步');
  return secured;
}
for (const hz of [30,60,120]) for (const side of [-1,1]) {
  const high=collect('giannis',hz,side,'two',true);
  const normal=collect('giannis',hz,side,'two');
  assert(high.height-normal.height>0.14,'前场板留高准备二次进攻');
  collect('giannis',hz,side,'one');
  collect('giannis',hz,side,'rip',false,true);
  for (const key of ['hboguemu01','curry','giannis','hbolma01']) collect(key,hz,side,'scoop');
}
console.log('高低、攻防、侧手、保护和起步',total);

function contested(hz,side) {
  const dt=1/hz;
  for (const key of ['hboguemu01','curry','giannis','hbolma01']) {
    const {p,step}=scene(key,1);
    jump(p);
    const b=loose(p,side*.20,.08,p.h*1.30+.08,0,1);
    const initial=point(b);
    G.needClear=true;
    step(dt);
    // 已在旧的高度、水平半径内，但即便抬肩也碰不到；球继续上行。
    assert(b.z<p.z+p.h*gm.K.rbReachA+.12);
    assert(Math.min(...gaps(PH.dishRig(p),b))>R);
    assert(b.state==='loose' && b.lastTouch===1 && !p.hasBall && !G.stats[p.id].reb && G.needClear);
    assert(dist(point(b),[initial[0],initial[1],initial[2]+dt])<1e-6);
  }
  {
    // 赫罗离球近且在名义范围内，手没到；更远的波尔能从侧方单手摘到。
    const {p,step}=scene('hbolma01'), near=G.players[3];
    Object.assign(near,{x:-side*.12,y:p.y,face:Math.PI/2});
    const b=loose(p,0,.06,2.26);
    p.x=side*.58;
    step(dt);
    assert(Math.abs(p.x)>Math.abs(near.x) && Math.min(...gaps(PH.dishRig(near),b))>R);
    assert.equal(G.stats[near.id].reb,0);
    assert.equal(b.holder,p.id);
    assert.equal(p.boardGather.style,'one');
    assert(Math.min(...gaps(PH.dishRig(p),b))<=R);
  }
  {
    const {p,step,input}=scene('curry'), foe=G.players[0];
    Object.assign(foe,{x:side*.36,y:p.y-.72});
    const y=foe.y;
    input[p.id].a3=true;
    loose(p,0,2.1,4);
    for(let i=0;i<.12*hz;i++) step(dt);
    assert.equal(p.boxMark,foe.id);
    assert(foe.y<y-.1 && p.pose.lB>1.2 && p.pose.tilt*side<-.02,'卡住换防的人后压髋、向另一侧探肩');
    Object.assign(foe,{x:side*.92,y:p.y,vx:0,vy:0});
    step(dt);
    assert(!p.boxT && p.boxMark==null,'绕到侧面当帧脱离');
    const x=foe.x;
    step(dt);
    assert(Math.abs(foe.x-x)<1e-6,'侧面不继续推人');
    input[p.id].a3=false;
    input[p.id].a1=true; step(dt);
    assert(p.action?.reb && !p.box && p.z>0,'松卡位起跳');
  }
  {
    const {p,step}=scene('curry',1), foe=G.players[0];
    jump(p);
    Object.assign(foe,{x:-side*1.17,y:p.y});
    jump(foe,.36);
    const b=loose(p,side*.18,.14,2.2,.08,-1);
    G.needClear=true;
    for(let i=0;i<.3*hz && !p.action?.rbS;i++) step(dt);
    assert.equal(p.action.rbS,'tip');
    assert(Math.min(...gaps(PH.dishRig(p),b))<=R,'触球才拨球');
    assert(b.lastTouch===p.id && b.noPick>0 && b.vz>0);
    assert(b.state==='loose' && !p.hasBall && G.needClear && !G.stats[p.id].reb && !G.stats[p.id].fga);
  }
  T3.stop();
  {
    const p=solo('white'), b=loose(p,side*.3,2.4,.2);
    let got=false;
    for(let i=0;i<2*hz;i++) {
      gm.tick(dt,()=>({...A.zeroInp(),a2:i===0}));
      if (!p.hasBall) {
        assert(!got && !G.stats[0].reb);
        continue;
      }
      if (!got) assert(p.action?.type==='dive' && p.action.got && b.scoop);
      got=true;
      assert(Math.min(...gaps(PH.dishRig(p),b))<=R,'鱼跃抢板到起身始终贴球');
      if (!p.action && !b.scoop) break;
    }
    assert(got && G.stats[0].dreb===1 && !p.action && !b.scoop);
  }
  {
    // 防守篮板触发全场坐标翻转。即使跨越正负半场，录像仍只需读取相对手位。
    T5.start({home:'CLE',away:'BOS',human:-1});
    Object.assign(T5.T,{phase:'live',time:20,off:1,gclock:180,phaseT:1});
    Object.assign(G,{phase:'live',time:20,off:1,gclock:180,shotClock:16,chk:null,replay:null});
    G.players.forEach((p,i)=>Object.assign(p,{x:i-5,y:4,z:0,vz:0,vx:0,vy:0,action:null,hasBall:false,stun:0}));
    const p=G.players[4], input=G.players.map(()=>A.zeroInp());
    Object.assign(p,{x:1,y:9.6,face:Math.PI/2});
    jump(p);
    const b=loose(p,side*.32,.14,2.8,.06,-2.4);
    for(let i=0;i<.65*hz;i++) {
      A.step(input,dt);
      if (!p.hasBall) continue;
      assert(G.off===0 && p.y<0 && b.y<0 && G.stats[p.id].dreb===1);
      assert(Math.min(...gaps(PH.dishRig(p),b))<=R,'换向后手球连续');
    }
    assert(p.hasBall && !p.action && !p.boardGather);
    T5.stop();
  }
}
for (const hz of [30,60,120]) for (const side of [-1,1]) contested(hz,side);
console.log('PASS 近者够不到、换防卡位与绕出、触球拨出、鱼跃回收、5V5 换向');

// 固定种子的整段电脑比赛，包含真正出手、打铁和补篮。独立加载普通名单，避免受前面的定点回合影响。
if (process.argv.includes('--games')) {
  const ph=require('./replay-record.cjs').load(null,()=>.36), game=ph.game, match=game.G;
  for (const keys of [['curry','hart','clingan','lebron','white','giannis'],['jokic','sga','duren','kyrie','tatum','turner']]) {
    game.seed(73);
    ph.T3.start({slots:keys.map(arch=>({arch,role:'cpu'})),replay:false,target:999,clock:24});
    match.tape=null;
    let boards=0, air=0, putbacks=0, recovery=0, maxGap=0;
    for (let i=0;i<60*105;i++) {
      const prev=match.stats.map(st=>st.reb);
      ph.T3.tick(1/60);
      for (const p of match.players) {
        const got=match.stats[p.id].reb>prev[p.id];
        if (!got && !(p.hasBall && p.boardGather)) continue;
        const d=Math.min(...gaps(ph.dishRig(p),match.ball));
        assert(d<=R,[keys[0],i,p.arch.key,d].join(' '));
        maxGap=Math.max(d,maxGap);
        if (got) {
          boards++;
          if (p.z>.1) air++;
          if (match.ball.shot?.pb) putbacks++;
        } else recovery++;
      }
    }
    assert(boards && air && recovery);
    console.log(keys.join(' '),{boards,air,putbacks,recovery,maxGap});
    ph.T3.stop();
  }
}
