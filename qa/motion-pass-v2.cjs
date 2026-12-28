// 走比赛输入、飞行、交接和持球流程。测量最终画出来的手，不能只测目标位置。
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
// 只读 git 对象对照原分支，不切换工作树。基线只打印采样，正常启动才验收。
const beforeUpgrade = process.argv.includes('--baseline');
function baseline() {
  const vm = require('node:vm'), {execFileSync} = require('node:child_process');
  const c = vm.createContext({performance:{now:()=>0}, setTimeout(){}, clearTimeout(){}, addEventListener(){},
    navigator:{getGamepads:()=>[]}, Math:Object.assign(Object.create(Math),{random:()=>.42})});
  c.window = c;
  c.PH = { input:{endTick(){},read:()=>c.PH.game.t5.zeroInp(),read5:()=>({})} };
  for (const name of ['tape','tune','ptype','render','roster','measurements','r5','r2k','game','team3','b5','team5']) {
    const src = execFileSync('git',['show','ab2be97:js/'+name+'.js'],{cwd:__dirname,encoding:'utf8',maxBuffer:16*1024*1024});
    vm.runInContext(src,c,{filename:name+'.js'});
  }
  return c.PH;
}
const PH = beforeUpgrade ? baseline() : load(null, () => .42);
const { T3, T5, game, dishRig, render: { BALL_R } } = PH;
const { G, t5: A } = game;
const xyz = p => [p.x,p.y,p.z];
const distance = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));
const mid = k => k.handL.map((v,i) => (v+k.handR[i])/2);
const gap = (k, b) => Math.max(distance(k.handL,b), distance(k.handR,b));
const kinds = ['bounce','chest','skip','lob'];

function run(n, kind, { hz = 60, reverse = false, d = 6, run = 0, deny = false, wall = false, stopAtCatch = false, trace = false } = {}) {
  T3.stop(); T5.stop(); game.seed(7);
  const dt = 1/hz, full = n === 5, T = full ? T5.T : T3.T;
  if (full) T5.start({home:'LAL',away:'BOS',human:0});
  else {
    T3.start({slots:['trae','wemby','jokic','edwards','kobe','giannis'].map(arch=>({arch,role:'human'})),clock:24,replay:false});
    A.checkStep(2);
  }
  const pair = full ? ['luka','kessler'].map(key => T.tm[0].on.find(p=>p.key===key)) : G.players.slice(0,2);
  const [p,r] = reverse ? pair.reverse() : pair, b = G.ball;
  if (full) {
    T5.setCtl(p,'manual');
    Object.assign(T,{phase:'live',off:0,time:5,gclock:120,sclock:20});
  }
  Object.assign(G,{phase:'live',off:0,needClear:false,time:5,shotClock:20,chk:null,intro:null});
  for (const q of G.players) {
    Object.assign(q,{hasBall:false,action:null,gather:false,post:false,stun:0,x:-6+q.id*1.2,y:full?-8:11,z:0,vz:0,vx:0,vy:0,speed:0});
    delete q.pose.passHands;
    if (full) q.stun = 4;
  }
  Object.assign(p,{x:-d/2,y:5,face:0,hasBall:true,gather:true,stun:0});
  Object.assign(r,{x:d/2,y:5,face:Math.PI,stun:0});
  if (wall) Object.assign(G.players.find(q=>q.tm!==p.tm),{x:0,y:5,face:0,stun:0});
  Object.assign(b,A.catchPt(p),{holder:p.id,state:'held',dead:false,wasShot:false,cT:0});
  const controls = (input = {}) => ({...A.zeroInp(),...input});
  PH.input.read5 = () => ({lx:0,ly:run,rx:0,ry:0});
  const tick = (input = {}) => full ? T5.tick(dt) : T3.tick(dt,{[p.id]:controls(input),[r.id]:controls({my:run})});
  const active = () => full ? T.ps : T.pass;
  const sounds = [];
  game.setAudioSink((type, name) => { if(type==='play' && ['pass','catch','bounce'].includes(name)) sounds.push(name); });
  if (full) assert(T5.doPass(p,r,kind));
  const frames = [];
  let P, origin, caught = -1, frozen, snapshot;
  for(let i=0;i<3*hz;i++) {
    const before = xyz(b);
    tick(!i ? {pass:true,to:r,passKind:kind} : {});
    if (!P) {
      P = active(); assert.equal(P?.kind,kind); assert.equal(P.to,r); assert(!P.flash);
    }
    if (deny && P.t>0) r.stun = 2;
    if (!origin && P.t>=0) {
      origin = full ? [P.x0,P.y0,P.z0] : xyz(P);
      frozen = p.pose.passHands; snapshot = JSON.stringify(frozen);
    }
    const hands = dishRig(p), receive = dishRig(r);
    const pos = xyz(b);
    if (b.holder===r.id && caught<0) caught = i;
    const f = {i,soundCount:sounds.length,t:P.t,rem:(P.duration??P.T)-P.t, pos, step:distance(pos,before), hand:mid(hands), target:mid(receive),
      release:gap(hands,pos), catch:gap(receive,pos), from:xyz(p), to:xyz(r), follow:!!p.pose.passHands,
      ready:!!r.pose.passHands?.receive, yaw:p.pose.yaw, hold:b.holder, state:b.state};
    frames.push(f);
    if(trace) console.log(i, [f.t,...pos,...f.hand,...f.target,f.release,f.catch].map(v=>v.toFixed(3)).join(' '),b.state);
    if (caught>=0 && (stopAtCatch || i-caught>=hz*.34) || !active() && b.state==='loose') break;
  }
  const release = frames.findIndex(f=>f.t>=0);
  const contact = frames[caught];
  const line = [n,p.arch.key,r.arch.key,kind,hz, P.windup.toFixed(3),origin[2].toFixed(3),
    distance(frames[release].hand,origin).toFixed(3),contact?.pos[2].toFixed(3),contact?.catch.toFixed(3),P.rec?.res || b.state];
  game.setAudioSink(null);
  if (!wall) assert(G.stats.every(s=>!s.stl&&!s.tov),'无防守时不应虚报抢断或失误');
  if (!beforeUpgrade) assert.equal(JSON.stringify(frozen),snapshot,'后摇不得回写离手帧');
  return {frames,release,origin,caught,contact,line,sounds,p,r,P};
}

if (beforeUpgrade) {
  for(const n of [3,5]) for(const reverse of [false,true]) for(const kind of kinds) {
    console.log(run(n,kind,{reverse}).line.join(' '));
  }
  return;
}
const peak = { release:0, catch:0, hold:0, flight:0, recoil:0 };
function check(row,hz,moving = false) {
  const {frames:F,release:i,origin,caught:j,contact,P,p,r,sounds,line} = row, label = line.join(' ');
  const k = P.kind, sent = F[i], after = F[i+Math.round(hz/30)];
  assert(i>0 && j>i && contact.hold===r.id,label);
  assert(F.slice(0,i).every(f=>f.t<0 && f.state==='pass' && f.hold===-1),label);
  assert.equal(i+1, Math.ceil(P.windup*hz-1e-8),label);
  assert.equal(sent.t,0); assert(distance(sent.pos,origin)<1e-8);
  assert(sent.follow && after.follow && !F.at(-1).follow,label);
  assert(F[i+1].step>.01 && F[i+1].t>0,'离手下一帧就开始飞行 '+label);
  assert(sent.release<=BALL_R && contact.catch<=BALL_R,label);
  assert(F[j-1].ready && F[j-1].hold===-1 && F[j-1].state==='pass','先伸手，后接稳 '+label);
  assert.deepEqual(sounds.slice(0,contact.soundCount),k==='bounce'?['pass','bounce','catch']:['pass','catch'],label);
  // 起运从压腕开始，移动接球者会在观察期内真正落第一拍。只容许该拍在地面响一次。
  const carry = F.slice(j+1).filter((f,i)=>f.soundCount>F[j+i].soundCount);
  assert.deepEqual(sounds.slice(contact.soundCount),carry.map(()=> 'bounce'),label);
  assert(carry.length<=1 && carry.every(f=>moving && f.pos[2]<.30),label);
  const flight = F.slice(i+1,j+1), held = F.slice(j,j+Math.ceil(hz*.1));
  const floor = Math.min(...flight.map(f=>f.pos[2]));
  assert(k==='bounce' ? floor<.29 && floor>.125 : floor>.70,label);
  assert(flight.every(f=>f.pos.every(Number.isFinite) && f.step*hz<26),label);
  assert(k==='skip' ? F.slice(0,i).some(f=>Math.abs(f.yaw)>.31) : !F.slice(0,i).some(f=>Math.abs(f.yaw)>.31),label);
  if (k==='bounce') assert(after.hand[2]<sent.hand[2]-.025,'击地压腕 '+label);
  if (k==='lob') assert(after.hand[2]>sent.hand[2]+.01,'高吊上送 '+label);
  if (k==='chest') assert(after.hand[0]>sent.hand[0]+.015,'胸前伸臂 '+label);
  if (moving) assert(distance(F[0].to,contact.to)>.8,'移动接应 '+label);
  else {
    assert(held.every(f=>f.catch<=BALL_R),'卸力时仍握球 '+label);
    assert(held.slice(1).every(f=>f.step*hz<8),'触球后不跳位 '+label);
    peak.hold = Math.max(peak.hold,...held.map(f=>f.catch));
    peak.recoil = Math.max(peak.recoil,...held.slice(1).map(f=>f.step*hz));
  }
  peak.release = Math.max(peak.release,sent.release);
  peak.catch = Math.max(peak.catch,contact.catch);
  peak.flight = Math.max(peak.flight,...flight.map(f=>f.step*hz));
  assert(!p.hasBall);
}
for(const n of [3,5]) {
  for(const hz of [30,60,120]) for(const reverse of [false,true]) {
    const rows = kinds.map(kind=>run(n,kind,{hz,reverse,trace:process.argv.includes('--trace')}));
    for (const row of rows) {
      if(hz===60) console.log(row.line.join(' '));
      check(row,hz);
    }
    for(let i=1;i<rows.length;i++) {
      const a = rows[i-1], b = rows[i];
      assert(b.origin[2]-a.origin[2]>.065,'四种离手高度应依次抬高 '+b.line);
      assert(b.contact.pos[2]-a.contact.pos[2]>.1,'四种接球高度应依次抬高 '+b.line);
      assert(b.frames[b.caught-1].target[2]>a.frames[a.caught-1].target[2]+.07,'球到前已有不同手位 '+b.line);
    }
    assert(rows[1].P.windup<rows[2].P.windup && rows[2].P.windup<rows[3].P.windup);
  }
  for(const kind of kinds) {
    check(run(n,kind,{run:.8}),60,true);
    const denied=run(n,kind,{deny:true});
    assert(!denied.contact && denied.frames.at(-1).state==='loose' && !denied.sounds.includes('catch'),'未准备好不能吸球 '+denied.line);
    if (kind==='lob'||kind==='skip') {
      const near=run(n,kind,{d:2.5}),far=run(n,kind,{d:10});
      assert(near.P.windup<far.P.windup && near.contact && far.contact,'短传缩小蓄力 '+far.line);
    }
  }
  // 接球动作的最后一拍、合球等球和第一拍直接投必须连续，特别是背向篮筐接偏球。
  for (const reverse of [false,true]) for (const kind of kinds) {
    const next = (p,r,shoot) => {
      if(n===3) T3.tick(1/60,{[p.id]:A.zeroInp(),[r.id]:{...A.zeroInp(),a1:shoot}});
      else {
        const old=PH.input.read5;
        PH.input.read5=()=>({X:shoot,lx:0,ly:0,rx:0,ry:0});
        try { T5.tick(1/60); } finally { PH.input.read5=old; }
      }
    };
    for(const shoot of [false,true]) {
      const {r,p}=run(n,kind,{reverse,stopAtCatch:true});
      for(let i=0;i<(shoot?1:42);i++){
        const before=xyz(G.ball),label=[n,r.arch.key,kind,i,shoot].join('/');
        next(p,r,shoot);
        const pos=xyz(G.ball);
        assert.equal(G.ball.holder,r.id,label);
        assert(gap(dishRig(r),pos)<=BALL_R+1e-6,'接后双掌脱球 '+label);
        if(shoot){
          assert(r.action?.type==='shot' && !r.pose.passHands?.receive,'新动作接管 '+label);
          assert(distance(pos,before)<.09,'接投首拍不跳位 '+label);
        }
      }
    }
  }
  const {r,p,contact} = run(n,'lob',{stopAtCatch:true});
  assert(contact && r.hasBall);
  if (n===3) T3.tick(1/60,{[r.id]:{...A.zeroInp(),pass:true,to:p,passKind:'chest'}});
  else { assert(T5.doPass(r,p,'chest')); T5.tick(1/60); }
  const back = n===3 ? T3.T.pass : T5.T.ps;
  assert(back?.from===r && back.to===p && back.t<0 && !r.pose.passHands?.receive,'接稳第一拍能直接回传');
  for(let i=0;i<120 && G.ball.state==='pass';i++) {
    if (n===3) T3.tick(1/60,{}); else T5.tick(1/60);
  }
  assert.equal(G.ball.holder,p.id,'回传应真正到手');
}
for(const reverse of [true,false]) for(const kind of kinds){
  const {p,r}=run(3,kind,{reverse,stopAtCatch:true});
  for(let i=0;i<40;i++) T3.tick(1/60,{[p.id]:A.zeroInp(),[r.id]:{...A.zeroInp(),post:true}});
  assert(r.post && r.gather && gap(dishRig(r),xyz(G.ball))<=BALL_R,'接球后背身合球 '+r.arch.key);
}
for(const key of ['shaq','luka','trae','wemby']){
  const {p,tick}=require('./spin-footwork.cjs').stage(PH,key,{train:true,dt:1/60,angle:0,gap:6});
  for(let i=0;i<55;i++) tick(false,0,{a1:i<2});
  assert(p.gather && gap(dishRig(p),xyz(G.ball))<=BALL_R,'假投后三威胁 '+key);
}
const blocked=run(3,'bounce',{wall:true}), over=run(3,'lob',{wall:true});
assert(!blocked.contact && blocked.frames.at(-1).state==='loose' && !blocked.sounds.includes('catch'));
assert(over.contact && over.frames.some(f=>Math.abs(f.pos[0])<.3 && f.pos[2]>2.3),'同位置高吊实际越过挡线人');
// 同一接应者、同一朝向，左右两侧的来球分别由近球手先探出。居中时两手同步。
for (const x of [-1,0,1]) {
  const p=A.makePlayer(0,'jokic','p1'), c=xyz(A.catchPt(p,'chest'));
  Object.assign(G.ball,{x,y:2,z:1.2});
  p.pose.passHands=PH.PassMotion.receive(p,'chest',c,.5);
  const k=dishRig(p), distanceL=distance(k.handL,c), distanceR=distance(k.handR,c);
  assert(x===0 ? Math.abs(distanceR-distanceL)<.05 : x*(distanceL-distanceR)>.08,'侧向迎球先后手 '+x);
}
console.log('PASS 3v3 / 5v5 • 30/60/120 Hz • stationary, moving, late, short/long, lane occupied',peak);

// 全员另做定姿检查，不把它当成回合样本。不可枚举的赛季卡由现有历史阵容入口显式加载。
if (process.argv.includes('--roster')) {
  const roster = load(null,()=>.42,true), {game:gm,PassMotion:M} = roster;
  const keys = [...Object.keys(gm.ARCH),...roster.history.clubIds.flatMap(roster.history.eraRoster)];
  assert.equal(new Set(keys).size,Object.getOwnPropertyNames(gm.ARCH).length);
  gm.G.ball = {x:0,y:6,z:1};
  const stats = Object.fromEntries(kinds.map(k=>[k,{release:0,catch:0}]));
  let left=0;
  for(const key of keys) {
    const p=gm.t5.makePlayer(0,key,'p1'), pose0={...p.pose};
    if (p.arch.lefty) left++;
    for (const kind of kinds) {
      const P={kind,from:p,to:{x:0,y:6},pose0}, row=stats[kind];
      p.pose={...pose0};
      if (kind==='skip') {
        M.send(P,.55);
        assert(p.pose.yaw*(p.arch.lefty?-1:1)>.3,'长传引肩跟随惯用手 '+key);
      }
      const out=M.send(P,1);
      p.pose.passHands=M.receive(p,kind,out,1);
      row.release=Math.max(row.release,gap(roster.dishRig(p),out));
      p.pose={...pose0,lean:M.styles[kind].lean};
      const target=xyz(gm.t5.catchPt(p,kind));
      p.pose.passHands=M.receive(p,kind,target,1);
      row.catch=Math.max(row.catch,gap(roster.dishRig(p),target));
      assert(row.release<=BALL_R && row.catch<=BALL_R,kind+' '+key+' '+JSON.stringify(row));
    }
  }
  assert(left>0 && left<keys.length);
  console.log('PASS roster',{cards:keys.length,left,stats});
}
