// node qa/motion-handles-v2.cjs [--table]。3V3 实际输入，角度以右手为例，0° 指向进攻半场。
'use strict';
const assert = require('node:assert/strict');
const PH = require('./replay-record.cjs').load(null, () => .36, true);
const { stage } = require('./spin-footwork.cjs');
const { game: gm } = PH, catalog = new Map(gm.handleCatalog.map(m => [m.id, m]));
const table = [], seen = new Set();
const round = v => Math.round(v * 1000)/1000;
const pos = b => [b.x,b.y,b.z];
const gap = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
const radius = PH.render.BALL_R;
const xy = (p,b,h) => {
  const x = b.x-p.x, y = b.y-p.y, c = Math.cos(p.face), s = Math.sin(p.face);
  return [(x*s-y*c)*h, x*c+y*s, b.z];
};
const palm = (p,b,k) => gap(k[p.hand > 0 ? 'handR' : 'handL'],pos(b));
const metrics = { plays:0, hits:0, changes:0, entry:0, exit:0, catchError:0, midError:0, free:0 };
const scripted = [
  // id、球员、拨角、初速、正面距离、输入前置
  ['front','joe',-90,4], ['pushCross','joe',-45], ['scissor','joe',-45,0,1.22],
  ['rockCross','luka',-45], ['killer','kyrie',-90,4], ['counter','joe',-90,0,5,'counter'],
  ['rockBack','shaq',-135], ['powerCross','shaq',-90],
  ['split','joe',-90], ['reverseLeg','joe',-90,0,1.22], ['boxLeg','curry',-90],
  ['strideLeg','curry',-90,4], ['dragLeg','kyrie',-90], ['wrap','kyrie',-45],
  ['hipWrap','kyrie',-45,0,1.22], ['shieldBack','joe',-90,4,1.22], ['escapeBack','joe',-135],
  ['shoulder','lebron',45], ['shield','lebron',45,0,1.22], ['bump','lebron',90,4],
  ['hang','joe',90], ['drag','joe',90,4,5,'drag'],
  ['retreat','shaq',180], ['sideRetreat','shaq',135], ['hop','joe',180],
  ['sideHop','joe',135], ['pull','kobe',135], ['backHop','curry',-135],
  ['snatch','kyrie',135,0,5,'combo'], ['twice','kyrie',-90,0,5,'combo'],
  ['throughBack','curry',90], ['sham','kyrie',45,0,5,'combo'], ['go','kyrie',45,0,5,'go'],
  ['twinLeg','kyrie',90,0,5,'RF'], ['crossWrap','kyrie',-90,0,5,'RF'],
  ['twinWrap','kyrie',90,0,5,'RB'], ['wrapCross','kyrie',-90,0,5,'RB'],
  ['crossLeg','kyrie',90,0,5,'FB'], ['legCross','kyrie',90,0,5,'BF'],
  ['probePull','kyrie',180,0,5,'FR'], ['wrapLeg','kyrie',180,0,5,'BR'],
  ['braceOut','kyrie',180,0,5,'RF'], ['hipShift','kyrie',-90,0,5,'FR'],
  ['rockSwitch','kyrie',-90,0,5,'BR'], ['gatePull','kyrie',180,0,5,'RL'],
];
const paths = {};
function play([id,key,angle,speed=0,dist=5,pre], h, hz, phase=0, facing=0) {
  const s = stage(PH,key,{hand:h,dt:1/hz,stick:h*angle,gap:dist,angle:facing});
  const {p,d,G,tick} = s, b = G.ball, label = [id,key,h,hz,phase,facing].join('/');
  Object.assign(p,{vy:speed,speed,handX:.33*h,drib:phase});
  Object.assign(b,{x:p.x+.34*h,y:p.y+.33,z:.13+.65*Math.sin(phase)});
  d.stun = 0;
  if (pre?.length===2 && pre!=='go') {
    for (const k of pre) for (let i=0;i<Math.ceil(.055*hz);i++) tick(false,0,{mx:k==='R'?h:k==='L'?-h:0,my:k==='F'?1:k==='B'?-1:0});
  } else if (pre==='combo') {
    for (const side of [-h,h]) for(let i=0;i<Math.ceil(.03*hz);i++) tick(false,0,{mx:side});
  } else if (pre==='go') {
    tick(true,90*h); for(let i=0;i<Math.ceil(.11*hz);i++)tick(false);
  } else if (pre==='counter') {
    for(let i=0;i<Math.ceil(.2*hz);i++)tick(false,0,{a3:true,hesi:true});
  }
  const prev = pos(b), start = [p.x,p.y], sounds = [], spec = catalog.get(id);
  gm.setAudioSink((type,name)=>{ if(type==='play' && name==='bounce') sounds.push({z:b.z,u:p.action.t/p.action.T}); });
  if(pre==='counter') tick(false,0,{mx:-h});
  else if(pre==='drag') tick(false,0,{a3:true,dx:h,dy:.23,rsNoFin:true,dragStep:true});
  else tick(true,angle*h);
  const a = p.action;
  assert.equal(gm.handleId(p),id,label);
  assert(a.type==='move' && a.h0===h && p.hand===h,label+' 按真实持球手起招');
  // 第一帧已选定路线；移开对手测完整步法，另测真实接触中断。
  d.x=6; d.y=12;
  const entry=gap(prev,pos(b));
  let last,catchError,frame=0,hand=h,change=0,midError=9;
  const trace=[], floor=[];
  while (a===p.action && ++frame<hz) {
    assert(p.hasBall && b.holder===p.id && b.state==='held' && b.z>=.13-1e-7,label+' 持球/穿地');
    assert.equal(gm.handleId(p),id,label+' 出手后不换变体');
    const u=a.t/a.T,k=PH.dishRig(p),local=xy(p,b,h);
    const fore=part=>(k[part][0]-p.x)*Math.cos(p.face)+(k[part][1]-p.y)*Math.sin(p.face);
    const sample=[...local,p.pose.lean,h*p.pose.yaw,h*p.pose.tilt,k.pelvis[2],
      fore(h===1?'footR':'footL'), fore(h===1?'footL':'footR'),gap(k.footR,k.footL)];
    assert(sample.every(Number.isFinite),label+' 实际球/脚/髋/肩');
    const norm=1.95/p.h;
    trace.push({u,sample:sample.map((v,i)=>i<3 || i>=6 ? v*norm : v)});
    if (sounds.length>floor.length) floor.push(local);
    if (p.hand!==hand) {
      assert(Math.abs(u-spec.hits[change])<=1/(hz*a.T)+1e-6,label+' 换手须过线');
      hand=p.hand;change++;
    }
    catchError=Math.abs(palm(p,b,k)-radius);
    if(u>.39&&u<.62) midError=Math.min(midError,catchError);
    last=pos(b);tick(false);
  }
  gm.setAudioSink(null);
  const exit=gap(last,pos(b)), travel=gap(start,[p.x,p.y]);
  assert(frame<hz && !p.action && p.hasBall && p.hand===a.h1,label+' 收招交还');
  assert.equal(sounds.length,spec.hits.length,label+' 拍数');
  const oneHand = ['probePull','braceOut','hipShift'].includes(id);
  assert.equal(change,oneHand?0:spec.hits.length===2 ? 2 : Number(h!==a.h1),label+' 换手数');
  if (oneHand) assert(trace.every(f=>f.sample[0]>0), label+' 同手两拍始终走持球侧');
  const lanes={twinLeg:'LL',crossWrap:'FB',twinWrap:'BB',wrapCross:'BF',crossLeg:'FL',legCross:'LF',probePull:'FB',wrapLeg:'BL',
    braceOut:'LF',hipShift:'FL',rockSwitch:'FF',gatePull:'LL'};
  if (lanes[id]) {
    assert.equal(floor.map(([,y])=>y>.2?'F':y<-.16?'B':'L').join(''),lanes[id],label+' 两拍通道');
    assert.equal(a.cb,id,label+' 独立连招');
  }
  for (let i=0;i<sounds.length;i++) {
    assert.equal(sounds[i].z,.13,label+' 声画同步');
    assert(Math.abs(sounds[i].u-spec.hits[i])*a.T<=.5/hz+1e-6,label+' 最近触地帧');
  }
  if (spec.family==='背后'||id==='backHop') assert(floor[0][1]<-.17,label+' 绕背');
  if (spec.family==='胯下') assert(Math.abs(floor[0][1])<.21,label+' 裆下');
  if (spec.family==='体前') assert(floor[0][1]>.18,label+' 身前');
  if (id==='throughBack') assert(Math.abs(floor[0][1])<.18 && floor[1][1]<-.21,label+' 前剪后背');
  if (hz===120) {
    if (phase===0 && h===1) {
      const at=t=>trace.reduce((a,b)=>Math.abs(a.u-t)<Math.abs(b.u-t)?a:b).sample;
      paths[id]=Array.from({length:17},(_,i)=>at(.1+i*.05));
      table.push({id,key,angle,travel:round(travel),enter:round(entry),exit:round(exit),gap:round(catchError),hit:floor.map(x=>x.slice(0,2).map(round).join('/')).join(' → ')});
    }
    for (const [name,value] of Object.entries({entry,exit,catchError,midError:spec.hits.length===2?midError:0})) metrics[name]=Math.max(metrics[name],round(value));
  }
  metrics.plays++;metrics.hits+=sounds.length;metrics.changes+=change;seen.add(id);
  return {a,entry,exit,catchError,midError,travel,trace};
}
for (const row of scripted) for (const h of [-1,1]) for (const hz of [120,60,30]) {
  const {a,entry,exit,catchError,midError,travel,trace}=play(row,h,hz);
  const label=[row[0],h,hz].join('/');
  assert(entry<.04+10/hz && exit<.055+15/hz,label+' 前摇接球或后摇跳球 '+entry+'/'+exit);
  assert(catchError<.02 && (a.handleHits!==2 || midError<.035),label+' 收拍时掌心贴球面');
  assert(travel>.28 && trace.some(f=>f.u<.2) && trace.some(f=>f.u>.82),label+' 起、落都有脚步');
  assert(Math.max(...trace.map(f=>f.sample[2]))>.4,label+' 有回升');
  if(a.h0===a.h1 && a.handleHits===1) assert(trace.every(f=>f.sample[0]>-.04),label+' 假晃不偷换手');
}

// 每两条线路隐去名称、归一化时间和身高、按起手侧翻回，球与身体都要有独立空间变化。
let minBall=9,minBody=9,comparisons=0;
for (const [i,[a]] of scripted.entries()) for (const [b] of scripted.slice(0,i)) {
  const maxDist=(l,r)=>Math.max(...paths[a].map((v,i)=>gap(v.slice(l,r),paths[b][i].slice(l,r))));
  const ball=maxDist(0,3),body=maxDist(3,10);
  assert(ball>.14 && body>.15,[a,b,ball,body].join('/'));
  minBall=Math.min(ball,minBall); minBody=Math.min(body,minBody);comparisons++;
}
console.log({minBall,minBody,comparisons});

// 仅推左杆。先摆接近腰高的一拍，后续不写球、手、速度或运球相位。
const ordinary = [
  ['pound','joe'],['sideV','kyrie'],['rocker','luka'],['pocket','kyrie',0,0,true],
  ['probe','joe',0,1],['lead','joe',0,1,false,true],['slide','joe',1,0],['escape','joe',0,-1],
  ['fend','lebron',.8,.6,true],['carryX','joe',-1,0],['carryLeg','joe',-1,0,true],
  ['carryBack','joe',-.8,-.6],
];
function free([id,key,mx=0,my=0,tight=false,sprint=false],h,hz) {
  const {p,d,G,tick} = stage(PH,key,{hand:h,dt:1/hz,angle:0,gap:6});
  const input = {mx:h*mx,my,sprint}, b=G.ball, label=[id,key,h,hz].join('/');
  const v = sprint ? 6.5 : 2.7;
  Object.assign(p,{vx:v*input.mx,vy:v*my,speed:v*Math.hypot(mx,my),drib:mx<0?.65:1.62,handX:h*.33,sprW:sprint?1:0});
  d.stun=0;
  if (tight) Object.assign(d,{x:input.mx*.6,y:p.y+1.09});
  let switches=0, last=h, started=false, ground, palmError=9, at=0, high=0, low=9;
  for (let i=0;i<hz*1.45;i++) {
    tick(false,0,input);
    if (p.hand!==last) {
      assert(Math.abs(p.handX)<.14 && b.z<.44,label+' 过中线时才换手');
      switches++;last=p.hand;
    }
    assert(!p.action && !p.dribbleCombo?.count && p.hasBall && b.holder===p.id,label+' 不创建运招');
    if (!sprint) assert.equal(p.stam,100,label+' 不收费');
    if (gm.handleId(p)===id) {
      started=true;
      if (p.drib >= Math.PI/2) { d.x=6; d.y=12; }
      const cur=xy(p,b,h);
      assert(cur.every(Number.isFinite) && b.z>=.13,label);
      high=Math.max(high,b.z);low=Math.min(low,b.z);
      if (p.carryHit) { ground=cur;at=i; }
    }
    if (ground && i>at && Math.abs(Math.sin(p.drib))>.984) {
      palmError=Math.abs(palm(p,b,PH.dishRig(p))-radius);
      break;
    }
  }
  assert(started && ground,label+' 未在实际回合完成触地 '+gm.handleId(p));
  assert.equal(switches,id.startsWith('carry')?1:0,label+' 恰好一次');
  assert.equal(low,.13,label);
  assert(high>.36 && palmError<.045,label+' 掌面误差 '+palmError);
  if(h===1 && hz===120) table.push({id,key,hit:ground.slice(0,2).map(round).join('/'),gap:round(palmError)});
  metrics.free++;seen.add(id);return ground;
}
for(const row of ordinary) for(const h of [-1,1]) for(const hz of [30,60,120]) {
  const [x,y]=free(row,h,hz),id=row[0];
  if(id==='carryLeg') assert(Math.hypot(x,y)<.11);
  if(id==='carryBack') assert(y<-.26);
  if(id==='carryX') assert(y>.32);
  if(id==='slide') assert(x>.5);
  if(id==='escape') assert(y<-.1);
  if(id==='probe') assert(y>.35 && y<.68);
  if(id==='lead') assert(y>.7);
  if(id==='fend'||id==='pocket') assert(x>.34 && y<.22);
}
// 同一块空场，原地横向/前后单手拉球的两个回弹高点必须真的错开。
for(const key of ['joe','luka','kyrie']) {
  const {p,G,tick}=stage(PH,key,{gap:5});
  const top=[];
  for(let i=0;i<180;i++) {
    tick(false);
    if(Math.abs(Math.sin(p.drib))>.999)top.push(xy(p,G.ball,1));
  }
  const range=i=>Math.max(...top.map(v=>v[i]))-Math.min(...top.map(v=>v[i]));
  assert(top.length>=2 && (key==='joe' ? range(0)<.08 && range(1)<.08 :
    key==='luka' ? range(1)>.3 : range(0)>.3),key+' 同侧手回球高点');
}

// 目录也列出已有的四种内外晃、三种招牌转身、两种犹豫。只走原入口，不写动作标志。
for (const [id,key,deg,dist,speed] of [
  ['snap','kyrie',45],['lift','luka',45],['sweep','joe',45],['guard','kyrie',45,1.17],
  ['quick','kyrie',0,5,4],['pause','luka',0,5,4],['power','shaq',0,5,4],
  ['prep','kyrie',0],['hesi','joe',null]
]) {
  const {p,d,tick,start}=stage(PH,key,{stick:deg,gap:dist||5,angle:0});
  d.stun=0; if(speed) Object.assign(p,{speed,vy:speed});
  if(deg==null) tick(false,0,{a3:true,hesi:true});else start();
  assert.equal(gm.handleId(p),id);seen.add(id);
}
// 旧 62 条与新 4 条连招独立覆盖，另查 360 条单拍的实际触发和目录集合。
assert.equal(seen.size,66);
for (const id of require('./expand-handles.cjs').run(PH)) seen.add(id);
assert.deepEqual([...seen].sort(),[...catalog.keys()].sort());
assert.equal(catalog.size,gm.handleCatalog.length);

// 反例与同位对照。站位不变只换人、换防守方向或失衡状态。真实碰撞打断前摇不能提前倒手或产生拍地事件。
for (const h of [-1,1]) {
  const common={hand:h,stick:-45*h,gap:1.22};
  for(const angle of [0,180]) {
    const {p,d,start}=stage(PH,'joe',{...common,angle});
    d.stun=0;start();assert.equal(gm.handleId(p),angle?'pushCross':'scissor');
  }
  const stagger=stage(PH,'joe',{...common,angle:0});stagger.start();
  assert.equal(gm.handleId(stagger.p),'pushCross','失衡的防守人不能强制收球路');
  const {p,d,G,start,tick}=stage(PH,'joe',{...common,angle:0,gap:1.15});
  d.stun=0;Object.assign(p,{speed:4,vy:4});
  const a=start();let n=0;
  while(p.action===a && ++n<100)tick(false);
  assert(a.t<a.T && !a.handleHits && p.stun>0 && p.hand===h && p.action!==a && !p.carryId && p.hasBall && G.ball.state==='held','真实碰撞中断');
  const weak=stage(PH,'shaq',{hand:h,gap:5,stick:-135*h});weak.start();
  assert.equal(gm.handleId(weak.p),'rockBack','无背运的大个回到体前');
  free(['carryX','shaq',-1,0,true],h,120);
  free(['carryX','shaq',-.8,-.6],h,120);
  // 16% 输入先缓存，过 30% 死区才执行。此时已经过了 25% 的第一拍。
  for(const [phase,expected] of [[.16,-h],[.45,-h],[.83,h]]) {
    const {p,tick,start,G}=stage(PH,'curry',{hand:h,gap:5,stick:h*90});
    const a=start();tick(false);while(p.action===a&&a.t/a.T<phase)tick(false);
    tick(true,-90*h);
    for(let i=0;i<90&&p.action===a;i++)tick(false);
    assert.equal(p.action?.h0,expected,'两拍之间用刚接球的手接下一招');
    assert.equal(p.dribbleCombo.count,2);
    assert.equal(G.ball.holder,p.id);
  }
}
// 全员逐一核对基础入口，另跑最矮、最高、赛季卡从掌边起招，按真实体型骨架接回。
const keys=Object.keys(gm.ARCH).concat(PH.history.clubIds.flatMap(PH.history.eraRoster));
assert.equal(new Set(keys).size,Object.getOwnPropertyNames(gm.ARCH).length);
let small,tall;
for(const key of keys) {
  const arch=gm.ARCH[key], player={arch,r:arch};
  if(!small||arch.h<small.h)small=arch;
  if(!tall||arch.h>tall.h)tall=arch;
  for(const slot of ['H','Hs','Hm','S','Ss','St','FD','FX','B','BD','BX','F','RF','FS']){
    const id=gm.dribbleSlot(player,slot);
    assert(gm.MVX[id] || ['cross','legs','behind','hesi','spin','inout','stepback'].includes(id),key+'/'+slot);
  }
}
for(const key of [small.key,tall.key,'y2008BOS_rallen']) for(const h of [-1,1]) {
  const {entry,exit,catchError}=play(['pushCross',key,-45],h,120,Math.PI/2);
  assert(entry<.12 && exit<.17 && catchError<.02,key);
}

// 同一个拖拽输入还必须由真实经理人自己选出来。
const {trial} = require('./brain-handles.cjs');
const iso = trial({arch:'luka',y:1.6,vx:-2.2,pace:3});
assert(iso.moves[0]?.drag && iso.moves[0].dx>.5 && iso.moves[0].duration>5 && iso.commands>0);

if(process.argv.includes('--table')) console.table(table);
console.log('PASS', {catalog:seen.size,scripted:scripted.length,ordinary:ordinary.length,cards:keys.length,
  heights:[small.h,tall.h],...metrics});
