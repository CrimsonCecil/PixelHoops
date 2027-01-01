// node qa/jumper-landing.cjs [--profile 文件] [--report] [--compare]
// 3V3 实际持键、离手、落地。只读画面最终骨架，按绘制身高归一为 mm，时间单位 ms。
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const shots=require('./new-shots.cjs'), moving=require('./expand-moving.cjs');
const report=process.argv.includes('--report'), compare=process.argv.includes('--compare');
const profile=process.argv.indexOf('--profile');
const tune=profile<0 ? null : fs.readFileSync(process.argv[profile+1],'utf8');
const {min,max,hypot,round,ceil}=Math;
const samples=[
  ...['curry','sga','harden','durant','giannis','shaq','wemby'].map(key=>[key,'set']),
  ['curry','stride'],['sga','stride'],['jokic','bow'],['klay','crown'],['harden','sweep'],
  ['durant','fade'],['durant','stepback'],['iverson','fade',1],
  ['durant','fade',0,100],['durant','fade',1,0],['harden','drift',1,160],
  ['durant','fade',0,'jump'],['curry','drift',0,'jump'],
  ...['curry','luka','harden'].flatMap(key=>[[key,'drift',0],[key,'drift',1]])
];
const joints=['pelvis','chest','head','hipL','hipR','kneeL','kneeR','footL','footR','toeL','toeR','handL','handR'];
const distance=(a,b)=>hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const maxBy=(v,score)=>v.reduce((a,b)=>score(b)>score(a)?b:a);
const pretty=m=>JSON.stringify(Object.fromEntries(Object.entries(m).map(([k,v])=>[k,round(v*10)/10])));

// 历史模式仅在加载过程中替换 game/render，配置、球员和输入均相同。
function load(rev) {
  const read=fs.readFileSync;
  try {
    if(rev) fs.readFileSync=function(file,...args) {
      const name=path.basename(file);
      if(!['game.js','render.js'].includes(name)) return read.call(this,file,...args);
      return require('node:child_process').execFileSync('git',['show',rev+':js/'+name],{cwd:__dirname,encoding:'utf8',maxBuffer:8e6});
    };
    const PH=shots.loadVersion();
    if(tune) PH.TUNE.load(JSON.parse(tune));
    return PH;
  } finally { fs.readFileSync=read; }
}

function trial(PH,replay,hz,key,kind,alt=0,resume=null) {
  const side=(PH.game.ARCH[key].lefty?-1:1)*(alt?-1:1);
  const jump=resume==='jump', run=resume!=null && !jump;
  const delay=jump?round(hz*.13):run?Math.floor(hz*resume/1000):null;
  const group=key+'/'+kind+(kind==='drift'?(side<0?'-X':'+X'):'')+(run?'→'+resume+'ms-run':jump?'→jump':'');
  const label=group+'/'+hz;
  const frames=[],physics=[],legs=[],G=PH.game.G;
  let player,result,land=-1;
  function take({a,p,k}) {
    if(!a) return;
    player=p;
    if(!p.z && frames.at(-1)?.z>0 && land<0) land=frames.length;
    if(land>=0 && frames.length-land>ceil(.65*hz)) return;
    const b=G.ball;
    if(a.released && !result) {
      const {contest,prob,made,green,gw}=G.lastShot;
      result={frame:frames.length,jT:a.jT,ideal:a.ideal,relT:a.relT,contest,prob,made,green,gw};
    }
    if(compare) {
      physics.push([p.x,p.y,p.z,p.vx,p.vy,p.vz,b.x,b.y,b.z,b.vx,b.vy,b.vz,b.state]);
      if(land<0) legs.push(joints.slice(3,11).flatMap(n=>k[n]));
    }
    const body=p.col.body, mm=1000/(1+(body.height*p.h/body.baseHeight/1.95-1)*1.55);
    const local=v=>[(v[0]-p.x)*mm,(v[1]-p.y)*mm,(v[2]-p.z)*mm];
    const feet=['L','R'].map(s=>{
      const foot=k['foot'+s], toe=k['toe'+s];
      return {pos:local(foot),sole:min(foot[2],toe[2])*mm-60,heel:(foot[2]-toe[2])*mm,toe:[toe[0]*mm,toe[1]*mm]};
    });
    const rec=G.rec.at(-1);
    frames.push({z:p.z,anim:p.anim,hip:local(k.pelvis),head:local(k.head),feet,
      root:[p.x*mm,p.y*mm],
      saved:rec?.t===G.time && rec.p[p.id],points:joints.map(n=>[...k[n]])});
  }
  if(['fade','stepback','drift'].includes(kind)) {
    // 小跳可能在原来的 170 ms 采样期内落地。离手即回中，接跑或追板按下方的指定时刻输入。
    const {a}=moving.play(PH,key,kind,alt,hz,take,true);
    assert.equal(a.v,kind,label);
    for(let i=0;i<hz+ceil(.3*hz);i++) {
      const mx=run && land>=0 && frames.length-land>delay ? 1 : 0;
      const a1=jump && land>=0 && frames.length-land===delay;
      PH.T3.tick(1/hz,{0:{...PH.game.t5.zeroInp(),mx,a1}});
      take({a,p:player,k:PH.dishRig(player)});
      if(land>=0 && frames.length-land>ceil(.65*hz)) break;
    }
  } else {
    const {a}=shots.play(PH,kind==='set'?'stride':kind,{key,hz,run:kind==='stride'||kind==='bow',follow:1.3},take);
    assert.equal(kind==='set'?a.v:a.shotVariant,kind,label);
  }
  assert(result && land>result.frame && frames.length-land>ceil(.65*hz),label+' 缺少离手或完整落地记录');
  // 结束后再读取实际录像帧，能同时发现依赖当前动作、速度或被后续帧改写的 pose 数据。
  for(const f of frames.slice(land-ceil(.1*hz))) {
    assert(f.saved,label+' 缺少回放帧');
    const restored=replay.dishRig(f.saved);
    joints.forEach((n,i)=>assert(distance(restored[n],f.points[i])<1e-8,label+' 实绘与回放不一致 '+n));
  }
  if(jump) {
    const at=land+delay;
    assert(frames[at].z>0 && frames[at].anim==='block',label+' 未按输入即时起跳争板');
    const launch=frames.slice(at,at+ceil(.1*hz));
    const delta=n=>max(...launch.map((f,i)=>distance(f.points[n],frames[at+i-1].points[n])))*1000*hz/60;
    const m={hip60:delta(0),head60:delta(2),shoe60:max(delta(7),delta(8))};
    assert(!frames[at+ceil(.13*hz)].saved.pose.shotLand,label+' 二次起跳后落地姿势残留');
    return {label,group,key,kind,hz,jump,m,result,physics,legs};
  }
  const m=measure(frames,land,hz,kind,side,delay);
  return {label,group,key,kind,hz,run,m,result,physics,legs};
}

function measure(frames,land,hz,kind,side,delay) {
  // 胜利庆祝会接管动作。采样和回放仍查满 650ms，节奏只算收步本身。
  const rows=frames.slice(land), win=rows.findIndex(f=>f.anim==='win');
  if(win>=0) rows.length=win;
  const first=rows[0], last=rows.at(-1);
  const ms=f=>1000*rows.indexOf(f)/hz;
  function rhythm(part) {
    const height=f=>f[part][2]-last[part][2];
    const low=maxBy(rows.slice(0,ceil(.17*hz)),f=>-height(f));
    const high=maxBy(rows.slice(rows.indexOf(low),ceil(.47*hz)),height);
    const tail=maxBy(rows.slice(rows.indexOf(high)),f=>-height(f));
    return {low:height(low),lowAt:ms(low),high:height(high),highAt:ms(high),tail:height(tail),tailAt:ms(tail)};
  }
  // 相对球员根节点计算收步方向，防止将物理惯性滑行误判成迈步。支撑鞋滑移用球场坐标。
  const dx=kind==='drift'?side:0,dy=dx?0:['fade','stepback'].includes(kind)?-1:1;
  const advance=(a,b)=>(a[0]-b[0])*dx+(a[1]-b[1])*dy;
  const speed=diff=>max(...rows.map((f,i)=>diff(f,frames[land+i-1])*hz/60));
  const jumps={hip60:speed((f,g)=>distance(f.hip,g.hip)),head60:speed((f,g)=>distance(f.head,g.head)),
    shoe60:speed((f,g)=>max(...f.feet.map((a,i)=>distance(a.pos,g.feet[i].pos))))};
  if(delay!=null) {
    // 输入到恢复跑姿的时间。双脚此后按跑步检查，不能继续要求单脚着地。
    const clear=f=>f.saved.pose.shotLand==null && f.saved.pose.shotExit==null;
    const ready=rows.findIndex((f,i)=>i>delay && f.anim==='run' && clear(f));
    const shift=ready<0?0:last.root[0]-rows[ready].root[0];
    return {...jumps,shift,takeover:(ready-delay)*1000/hz,residue:rows.slice(ready).filter(f=>!clear(f)).length};
  }
  const feet=[0,1].map(i=>{
    const foot=f=>f.feet[i], shoe=foot(first);
    const top=maxBy(rows,f=>foot(f).sole);
    const reach=max(...rows.map(f=>advance(foot(f).pos,shoe.pos)));
    const world=max(...rows.map(f=>advance(foot(f).toe,shoe.toe)));
    // 两帧都贴地才算滑动，抬脚后主动跟步的距离不算。两脚分别在场地平面累计。
    const skid=rows.slice(1).map((f,j)=>{
      const a=foot(f),b=foot(rows[j]);
      return max(a.sole,b.sole)>8?0:hypot(a.toe[0]-b.toe[0],a.toe[1]-b.toe[1]);
    });
    return {i,lift:foot(top).sole,liftAt:ms(top),reach,world,end:foot(last).sole,
      skid:skid.reduce((a,b)=>a+b,0),slip:max(...skid)*hz/60};
  });
  const step=maxBy(feet,f=>f.lift),support=feet[1-step.i];
  const sole=rows.map(f=>min(...f.feet.map(v=>v.sole)));
  const body=max(...rows.map(f=>advance(f.hip,first.hip)));
  const held=rows.filter(f=>f.feet[step.i].sole>8);
  const slipFromStart=f=>{
    const a=f.feet[support.i].toe,b=first.feet[support.i].toe;
    return hypot(a[0]-b[0],a[1]-b[1]);
  };
  const plant=max(...held.filter(f=>ms(f)<=step.liftAt).map(slipFromStart),0);
  const slip=max(step.slip,support.slip);
  const hip=rhythm('hip'),head=rhythm('head');
  // 只量回升时仍有前掌支撑的鞋，不把迈步或刚触地的抬跟当成弹性回升。
  const heel=max(0,...rows.filter(f=>ms(f)>hip.lowAt && ms(f)<=hip.highAt+35)
    .flatMap(f=>f.feet.map(a=>a.sole<5?a.heel:0)));
  return {...hip,headLow:head.low,headHigh:head.high,body,step:step.reach,world:step.world,lift:step.lift,liftAt:step.liftAt,
    heel,plant,support:support.lift,supportAt:support.liftAt,air:max(...sole),sink:min(...sole),end:max(...feet.map(f=>f.end)),
    stepSkid:step.skid,supportSkid:support.skid,slip,...jumps};
}

function run(PH,rev,replay=PH) {
  const rows=[];
  for(const hz of [30,60,120]) for(const sample of samples) rows.push(trial(PH,replay,hz,...sample));
  if(report) {
    console.log(rev||'当前','髋低点/峰值/二次低点及时间，头部低峰，沿惯性方向的髋/鞋位移，鞋底高度，60Hz 最大单帧位移（mm、ms）');
    for(const r of rows) console.log(r.label,pretty(r.m));
  }
  return rows;
}
function check(rows) {
  const span=values=>max(...values)-min(...values);
  for(const {label,m,kind,run,jump} of rows) {
    const info=label+' '+pretty(m);
    assert(Object.values(m).every(Number.isFinite),'非有限值 '+info);
    if(jump) {
      assert(m.hip60<240 && m.head60<290 && m.shoe60<250,'二次起跳瞬移 '+info);
      continue;
    }
    assert(m.hip60<60 && m.head60<(run?95:70) && m.shoe60<(run?85:60),'瞬时位移过大 '+info);
    if(run) {
      assert(m.takeover>0 && m.takeover<=200 && m.shift>500 && m.residue===0,'接跑迟滞或落地动作残留 '+info);
      continue;
    }
    assert(m.low<-80 && m.low>-190 && m.lowAt>=40 && m.lowAt<=160,'触地未及时沉髋 '+info);
    assert(m.high>12 && m.high<50 && m.highAt>=170 && m.highAt<=410,'回升不足或过猛 '+info);
    assert(m.heel>10 && m.heel<35,'回升时前掌滚动异常 '+info);
    assert(m.tail<-5 && m.tail>-.35*(m.high-m.low) && m.tailAt>m.highAt+40 && m.tailAt<580,'回落未衰减 '+info);
    assert(m.headLow<-70 && m.headHigh-m.headLow>90 && m.headHigh<70,'头部未随髋起落 '+info);
    assert(m.air<10 && m.sink>-10 && m.end<10,'落地后失去支撑或鞋底穿地 '+info);
    assert(m.slip<20 && m.supportSkid<80 && m.stepSkid<65,'贴地滑移 '+info);
    if(['set','crown','sweep'].includes(kind)) {
      assert(m.body<25 && m.lift<10 && m.step<35,'静止时多迈了一步 '+info);
      continue;
    }
    const retreat=kind==='stepback';
    assert(m.body>30 && m.step>(retreat?30:70) && m.world>(retreat?35:75),'迈步与重心未顺着来势 '+info);
    assert(m.plant<12 && m.lift>(retreat?10:22) && m.lift<105 && m.liftAt>=75 && m.liftAt<=260,'支撑或抬脚节奏异常 '+info);
    if(kind==='fade' || kind==='drift')
      assert(m.support>(kind==='fade'?15:5) && m.supportAt>m.liftAt+50,'没有先落稳再跟进 '+info);
  }
  for(const hz of [30,60,120]) {
    const group=rows.filter(r=>r.hz===hz && r.kind==='set');
    const get=key=>group.find(r=>r.key===key).m;
    assert(get('shaq').highAt-get('curry').highAt>=55 && span(group.map(r=>r.m.low))>=15,
      hz+'Hz 不同球员的缓冲深度和回升时机缺少差异');
  }
  for(const r of rows.filter(r=>r.hz===60 && !r.run && !r.jump)) {
    const same=rows.filter(t=>t.group===r.group);
    const delta=k=>span(same.map(t=>t.m[k]));
    assert(delta('lowAt')<55 && delta('highAt')<65 && delta('low')<25 && delta('step')<35,r.label+' 帧率间动作差异过大');
  }
}
const PH=load(),now=run(PH);
check(now);
if(compare) {
  // 上一版的真实录像用当前渲染器再次还原，不依赖旧录像没有记录的速度和动作对象。
  const prev=run(load('8038eb1'),'8038eb1',PH),original=run(load('79aeda3'),'79aeda3');
  now.forEach((r,i)=>{
    assert.deepEqual(r.result,prev[i].result,r.label+' 离手或投篮结果变化');
    assert.deepEqual(r.physics,prev[i].physics,r.label+' 球员或球的物理轨迹变化');
    assert.deepEqual(r.legs,prev[i].legs,r.label+' 落地前双腿变化');
  });
  console.log('60Hz 髋部低点@时间 / 峰值@时间 / 二次低点（mm @ ms），依次为早期、上一版、当前');
  for(const [i,r] of now.entries()) if(r.hz===60 && !r.run && !r.jump) console.log(r.label,...[original,prev,now].map(list=>{
    const m=list[i].m;
    return round(m.low)+'@'+round(m.lowAt)+'/'+round(m.high)+'@'+round(m.highAt)+'/'+round(m.tail);
  }));
}
console.log('落地与回放通过',now.length,'次，30/60/120 Hz');
