// node qa/motion-block-v2.cjs [--roster] [--base ab2be97]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const all = process.argv.includes('--roster'), base = process.argv.includes('--base') && process.argv[process.argv.indexOf('--base') + 1];
const ctx = vm.createContext({performance:{now:()=>0}, setTimeout(){}, clearTimeout(){}, Math:Object.assign(Object.create(Math), {random:()=>.36})});
ctx.window = ctx;
ctx.PH = {input:{endTick(){}, read:()=>ctx.PH.game.t5.zeroInp()}};
for (const n of ['tune','ptype','bound-defaults','bound-ink','render','roster','measurements','r5','r2k',
    'history-data','history-skills','history-looks','history','game','team3','b5','team5','render5']) {
  const name = 'js/' + n + '.js';
  let js = base && (n === 'game' || n === 'render') ?
    execFileSync('git', ['show', base + ':' + name], {cwd:root, encoding:'utf8', maxBuffer:4e6}) :
    fs.readFileSync(path.join(root, name), 'utf8');
  if (n === 'game') js = js.replace('PH.game = {', 'PH.blockQA = {poseTarget, blockContact}; PH.game = {');
  vm.runInContext(js, ctx, {filename:name});
}
const {PH} = ctx, {game:gm, blockQA:qa} = PH, {G,t5:A} = gm;
const point = p => [p.x,p.y,p.z], dist = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
const round = x => +x.toFixed(3), limit = PH.render.BALL_R + .12, input = A.zeroInp();
const sides = [-1,1], name = s => s < 0 ? 'L' : 'R';
function court(key, seed=7) {
  gm.seed(seed);
  gm.newGame({mode:'2p',arch0:'curry',arch1:key,target:99});
  const [p,d] = G.players, b = G.ball;
  Object.assign(G,{off:0,phase:'live',needClear:false,tips:null,chk:null,intro:null,time:2});
  G.vopt.replay=false;
  Object.assign(p,{hasBall:true,x:0,y:A.HOOP.y-5,vx:0,vy:0,face:Math.PI/2,ctrl:'p1'});
  Object.assign(d,{hasBall:false,x:0,y:p.y+1,vx:0,vy:0,face:-Math.PI/2,ctrl:'p2'});
  // 跳过发球时同时清掉接球手位，否则可见手掌还固定在开球点。
  delete d.pose.passHands; delete p.pose.passHands;
  Object.assign(b,{state:'held',holder:0,x:.1,y:p.y+.3,z:1});
  return {p,d,b};
}
function play({key='holiday',x=.5,y=1,press=-1,stance=true,vy=0,seed=7,hz=60,near=false,shoot=true}={}) {
  const {p,d,b} = court(key,seed), dt = 1/hz, held = {...input,a1:true}, frames = [];
  if (near) { p.y = A.HOOP.y-2.25; b.y = p.y+.3; }
  Object.assign(d,{x,y:p.y+y,vy});
  if (shoot) gm._dbg.startShot(p,held,'a1');
  const a=p.action;
  for (let f=0;f<1.3*hz;f++) {
    const t=G.time;
    gm.tick(dt,q=>q===p ? (a && a.t+1e-9<a.ideal ? held : input) :
      {...input,a3:stance,a1:f===Math.round(press*hz/60),my:Math.sign(vy),sprint:!!vy});
    if (t===G.time) continue;
    const k=PH.dishRig(d), m=d.action, row={f,t:G.time-2,an:d.anim,z:d.z,vz:d.vz,x:d.x,y:d.y,
      L:k.handL[2]-d.z,R:k.handR[2]-d.z,knee:(d.pose.lB+d.pose.rB)/2,hip:k.pelvis[2]-d.z,
      face:d.face,state:b.state,ball:point(b),lead:m?.challenge?.hand,hit:m?.hitArm,style:m?.bst,
      ht:m?.t-m?.hitT,reb:m?.reb,cd:d.cd,roll:!!a?.blockRolls?.[d.id],blk:G.stats[d.id].blk};
    for (const hand of ['L','R']) {
      const h=k['hand'+hand];
      assert(h.every(Number.isFinite));
      row['foot'+hand]=k['foot'+hand];
      row['gap'+hand]=dist(h,row.ball);
      row['angle'+hand]=d.pose['a'+hand+'p'];
      if (m?.type==='block') {
        assert.equal(d.pose['reach'+hand],1);
        assert(!d.armS || d.armS.every(s=>s<=1));
      }
    }
    frames.push(row);
  }
  return frames;
}
const heights = r=>[r.L,r.R].map(round);
const ground = sides.map(s=>play({x:s*.5}));
const close = sides.map(s=>play({key:'wemby',x:s*.4,y:3,stance:false,vy:-4}));
const miss = play({x:.85,y:2.2,stance:false,press:10});
console.log(base || 'worktree', {guard:ground.map(g=>heights(g[18])),run:close.map(g=>heights(g[12])),
  miss:heights(miss[48]), knee:round(miss[48].knee), z:round(miss[48].z)});
if (base) process.exit(0);
for (const [i,s] of sides.entries()) {
  const hand=name(s), other=name(-s), g=ground[i], run=close[i];
  assert(g[18][hand]-g[18][other]>.45 && g[18].hip>g[1].hip+.08,'原地沉髋再举近手');
  for (const foot of ['footL','footR']) for (const r of g.slice(3,19))
    assert(dist(g[2][foot],r[foot])<.001,'站定举手不拖脚');
  assert(g.slice(0,20).every(r=>r.z===0 && !r.blk && r.an==='def'),'站防不冒领盖帽');
  assert(run[12].an==='run' && run[12][hand]-run[12][other]>.65 && run[12].y<run[0].y-1,'快扑举手');
  // 当前两侧都在 F23 触球。逐侧核对首触和实记帧，另用不同种子查随挥与未盖成。
  const original=play({x:s*.5,y:.84,press:12,seed:21});
  assert(original.some(r=>r.roll) && original.every(r=>r.blk<=1));
  assert.equal(original.find(r=>r.roll).f,23,'原站位首次触球时机');
  assert.equal(original.find(r=>r.blk)?.f,23,'原站位两侧同帧实记');
  const hit=play({x:s*.5,y:.84,press:12,seed:12}), first=hit.find(r=>r.blk);
  assert(first && first.style==='swat' && first.hit===s && first.lead===s && first.roll && first.state==='loose');
  assert(first['gap'+hand]<=limit && first['gap'+other]>limit,'实记触球手');
  const freeze=hit.find(r=>r.ht>.02), down=hit.find(r=>r.ht>=.18);
  assert.equal(freeze['angle'+hand], first['angle'+hand]);
  assert(down['angle'+hand]<first['angle'+hand]-.5 && down['angle'+hand]>down['angle'+other],'触球手顺势下压，另一只手配平');
  assert(hit.every(r=>r.blk<=1) && dist(first.ball,down.ball)>.1);
  const failed=play({x:s*.5,y:.84,press:12,seed:7});
  assert(failed.some(r=>r.roll) && failed.every(r=>!r.blk && !r.hit),'同一次伸手触球，判定未通过不做成功挥臂');
  console.log(hand,'swat',first.f,round(first['gap'+hand]),'m',round(first['angle'+hand]),'->',round(down['angle'+hand]),'rad');
}
const wall=play({x:0,near:true}), ordinary=play({x:0,shoot:false});
assert(Math.min(wall[18].L,wall[18].R)>1.55 && Math.abs(wall[18].L-wall[18].R)<.07,'近筐双臂');
for (const g of [ordinary,play({x:0,y:-1}),play({x:0,y:3.5})])
  assert(g[18].knee>1.7 && g[18].R>g[18].L+.4,'运球、身后、远端维持原站姿');
const late=play({x:1,y:2.4,press:29});
assert(late.some(r=>r.reb) && late.every(r=>!r.lead && !r.hit && !r.blk),'离手后的争板跳不接管');
{
  const {p,d,b}=court('mutombo');
  Object.assign(p,{y:A.HOOP.y-2.3});
  Object.assign(d,{x:.38,y:p.y+1,stance:true,anim:'def'});
  Object.assign(b,{x:p.x,y:p.y+.3});
  gm._dbg.startShot(p,{...input,a1:true},'a1');
  p.action.t=.25;
  d.tm=p.id;
  assert(qa.poseTarget(d).lB>1.7,'队友投篮不举手干扰');
  d.tm=d.id;
  gm._dbg.startBlock(d,input);
  assert(d.action.verticalArm && !d.action.challenge && !d.vx && !d.vy,'垂直起跳优先');
  Object.assign(d,{z:d.action.zmax,vz:0,anim:'block',animT:.3});
  d.action.t=.3;
  d.pose=qa.poseTarget(d);
  const k=PH.dishRig(d);
  for (const s of sides) {
    const [x,y,z]=k['hand'+name(s)];
    assert.equal(qa.blockContact(d,{x,y,z}),s===d.action.verticalArm,'垂直封盖只有指定手有效');
  }
}
for (const hz of [30,60,120]) for (const key of ['curry','holiday','shaq','wemby']) {
  // 原测试的 0.85 米侧距已在长臂球员的触球范围。保留该站位，另做所有身材都够不到的对照。
  const edge=play({key,hz,x:.85,y:2.2,stance:false,press:10});
  assert(edge.every(r=>!r.blk && !r.hit) && edge.some(r=>r.roll)===(key==='wemby'||key==='shaq'&&hz!==30),key+' 临界伸手');
  const rows=play({key,hz,x:1.55,y:2.2,stance:false,press:10});
  const air=rows.filter(r=>r.an==='block'), up=air.find(r=>r.z>.3), top=air.reduce((a,b)=>a.z>b.z?a:b);
  const low=air.findLast(r=>r.z>0), plant=rows.find(r=>r.t>low.t && r.an!=='block'), end=rows.at(-1);
  assert(up && up.vz>0 && up.z<top.z && low.vz<0 && low.z<.2 && plant.cd>0 && !end.cd,key+' 起落时序');
  assert(air.every(r=>r.lead===1 && !r.reb && !r.roll && !r.blk),'超距不可盖');
  assert(top.R>top.L+.38 && low.R<top.R-.15 && plant.knee>.76 && end.knee<.6,key+' 降手、屈膝、站稳 '+hz);
}
console.log('PASS 30/60/120 Hz 扑空与落地，近筐、快扑、超距、身后、触球未盖与争板跳');

// 用已知的上升球单独对照钉板。球心从当前可见手位构造，此后完全走比赛步进。
let pinGap=0, pins=0;
for (const hz of [30,60,120]) for (const side of sides) for (const seed of [21,12]) {
  const {p,d,b}=court('gobert',seed), hand=name(side);
  Object.assign(p,{hasBall:false,x:.4*side,y:11,z:.2});
  Object.assign(d,{x:.4*side,y:12.12,z:1.12,vy:.1,vz:1.4,face:Math.PI/2,anim:'block',
    action:{type:'block',t:.25,rel:1,zmax:1.24}});
  Object.assign(d.pose,{['a'+hand+'p']:2.69,['a'+hand+'q']:.08,['a'+hand+'e']:.18,reachR:1,reachL:1});
  const [x,y,z]=PH.dishRig(d)['hand'+hand], info={who:p.id,made:true};
  const attempt={type:'shot',t:.5,V:{blk:1,name:'test'}};
  G.lastShot=info;
  Object.assign(b,{state:'shot',holder:-1,x,y,z:z+.07,vx:0,vy:0,vz:1,
    shot:{t:0,T:1,shooter:p.id,kind:'shot',made:true,attempt,info}});
  let board=false, away=false;
  for (let i=0;i<2*hz;i++) {
    const t=G.time;
    gm.tick(1/hz,()=>input);
    if (G.time===t) continue;
    if (seed===21) {
      assert(info.blocked && d.action.bst==='catch' && !b.pin && b.holder===d.id && G.stats[d.id].blk===1);
      break;
    }
    if (!b.pin) { away=true; break; }
    assert(d.action.hitArm===side && d.action.pin.T===b.pin.T && b.state==='loose' && info.blocked);
    const gap=dist(PH.dishRig(d)['hand'+hand],point(b));
    assert(gap<=limit,'钉板过程脱离手掌 '+hz+' '+gap);
    pinGap=Math.max(pinGap,gap);
    if (G.time-b.pin.t0>=b.pin.T) {
      assert(Math.abs(b.y+PH.render.BALL_R-PH.render.BOARD_Y)<1e-8);
      board=true;
      assert.deepEqual(point(b),point(b.pin.p));
    }
  }
  if (seed===21) continue;
  assert(away && board && b.vy<0 && G.stats[d.id].blk===1);
  pins++;
}
assert.equal(pins,6);
console.log('PASS 钉板',pins,'手球最大间距',round(pinGap),'m');

// 全卡只测姿态、有效手和物理接触边界。上面的完整回合另查输入、记账和时序。
if (all) {
  const {p,b}=court('holiday');
  gm._dbg.startShot(p,{...input,a1:true},'a1');
  p.action.t=.25;
  Object.assign(b,{x:0,y:p.y+.28,z:2.25});
  const keys=Object.keys(gm.ARCH).concat(PH.history.clubIds.flatMap(PH.history.eraRoster));
  assert.equal(new Set(keys).size,Object.getOwnPropertyNames(gm.ARCH).length);
  let lo=Infinity,hi=0;
  for (const [i,key] of keys.entries()) {
    const d=A.makePlayer(1,key,'p2'), side=sides[i%2], hand=name(side);
    G.players[1]=d;
    Object.assign(d,{x:.8*side,y:p.y+1.9,face:-Math.PI/2,stance:true,anim:'def'});
    d.pose=qa.poseTarget(d);
    assert(d.pose['a'+hand+'p']>2.5,key+' 举手');
    gm._dbg.startBlock(d,input);
    assert(!d.action.reb && d.action.challenge?.hand===side,key+' 起跳');
    Object.assign(d,{z:d.action.zmax,vz:0,anim:'block',animT:.3});
    d.action.t=.3;
    d.pose=qa.poseTarget(d);
    const k=PH.dishRig(d), [x,y,z]=k['hand'+hand];
    assert(k['hand'+name(-side)][2]+.25<z && !d.armS && d.pose['reach'+hand]===1,key+' 伸展');
    assert(qa.blockContact(d,{x,y,z:z+limit-.001}) && !qa.blockContact(d,{x,y,z:z+limit+.001}),key+' 接触边界');
    lo=Math.min(lo,d.h); hi=Math.max(hi,d.h);
  }
  console.log('PASS 球员卡',keys.length,'身高范围',lo,hi,'m');
}
