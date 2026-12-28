// node qa/motion-finish-v2.cjs [--roster]    --report 输出片段，--compare 对照 ab2be97
'use strict';
const assert = require('node:assert/strict');
const load = () => require('./replay-record.cjs').load(null, () => .36, true);
const PH = load();
const dist = (a,b) => Math.hypot(...a.map((x,i)=>x-b[i]));
const xyz = b => [b.x,b.y,b.z], round = n => +n.toFixed(4);
const report = process.argv.includes('--report') || process.argv.includes('--compare');
const stats = {trials:0,held:0,gap:0,maxPerSecond:0,minHead:Infinity,rim:0};
function play(key, kind, side=1, hz=120, guard='open', timing=0, missSeed=0, engine=PH) {
  const {game:gm,render:{HOOP:H,BALL_R}} = engine, {G,t5:A,_dbg:dbg} = gm;
  const label = [key,kind,side,hz,guard,timing,missSeed].join(' ');
  const stand = kind==='stand', power = kind==='power', reverse = kind==='reverse';
  const dunk = ['stand','one','two','auto','windmill','tomahawk'].includes(kind);
  const dt=1/hz, speed=power||stand?0:4.8, dx=side*(reverse?1.8:power?.9:0);
  const dy=reverse?.32:Math.sqrt((power?1.8:stand?.8:3.35)**2-dx*dx);
  const face=Math.atan2(dy,-dx), fx=Math.cos(face), fy=Math.sin(face);
  gm.newGame({mode:'2p',arch0:key,arch1:'white',target:99});
  gm.seed(missSeed || 17);
  // 强制扣法只在起跳时生效，不绕过起扣资格。auto 和所有上篮均由游戏自行选招。
  Object.assign(G,{time:10,phase:'live',off:0,chk:null,intro:null,needClear:false,
    forceDunk:dunk && kind!=='auto' ? stand?'two':kind : null});
  G.vopt.replay=false;
  const [p,d]=G.players, b=G.ball, zero=A.zeroInp();
  Object.assign(p,{x:dx,y:H.y-dy,vx:fx*speed,vy:fy*speed,speed,face,hasBall:true,
    z:0,vz:0,hand:side,ctrl:'p1',sk:{...p.sk,ready:false}});
  const forward=guard==='behind'?-1.35:1.35;
  const lateral=side*(guard==='ball'?.66:guard==='front'?0:-.66);
  Object.assign(d,{x:dx+fx*forward+fy*lateral,y:p.y+fy*forward-fx*lateral,
    off:guard==='open',stun:0,hasBall:false,face:face+Math.PI});
  Object.assign(b,{state:'held',holder:0,x:p.x+fy*.2*side,y:p.y-fx*.2*side,z:1.12,dead:false});
  const frames=[];
  let a, prev=xyz(b), peak=0, gap=0, minHead=Infinity, held=0;
  for(let i=0;i<3*hz;i++) {
    const input = i===0 ? {...zero,a1:true,sprint:dunk,my:stand?0:fy,mx:stand?0:fx} :
      {...zero,a1:a.inSteps || a.t+dt<a.ideal+timing};
    if (!i && kind==='hop') assert(dbg.startFinish(p,{...input,dx:side,dy:0},'stick','a1'),label);
    gm.tick(dt,q=>q===p?input:zero);
    if(!i) {
      a=p.action;
      assert(a,label+' 未起手');
      if(kind==='auto')return a.type;
      // 跑扣只比较起手来人方向，后续移走防守人以隔离撞停、改招和盖帽。强起保留防守人。
      if(dunk && guard!=='open')d.off=true;
      assert.equal(a.type,dunk?'dunk':'layup',label);
    }
    if(p.action!==a)break;
    const P=p.pose, k=engine.dishRig(p), c=xyz(b), s=a.hand<0?'L':'R', g=s==='R'?'L':'R';
    const u=a.inSteps?-1:a.t/(dunk?.8*a.T:a.ideal);
    const done=!!(a.done||a.released);
    const f={u,t:a.t,done,z:p.z,x:p.x,y:p.y,lat:side*((b.x-p.x)*fy-(b.y-p.y)*fx),
      height:b.z-p.z,forward:(b.x-p.x)*fx+(b.y-p.y)*fy,head:dist(k.head,c),
      knee:P[s.toLowerCase()+'A'],other:P[g.toLowerCase()+'A'],bend:P[s.toLowerCase()+'B'],
      wrist:P['fl'+s],offWrist:P['fl'+g],hand:k['hand'+s][2]-p.z,guide:k['hand'+g][2]-p.z,
      guideGap:dist(c,k['hand'+g]),radial:Math.hypot(b.x-H.x,b.y-H.y),above:b.z-H.z};
    frames.push(f);
    if(!report) assert(Object.values(f).every(n=>Number.isFinite(n)||typeof n==='boolean'),label+' 非有限坐标');
    if(done)continue;
    if(!report)assert(p.hasBall && b.state==='held' && b.holder===0,label+' 球权跳变');
    held++;
    peak=Math.max(peak,dist(c,prev));prev=c;
    gap=Math.max(gap,dist(c,k['hand'+s]));
    if(p.grip?.right===.5)gap=Math.max(gap,f.guideGap);
    if(!a.inSteps)minHead=Math.min(minHead,f.head);
    if(!report) {
      // 回放不携带 action。实际渲染的手、球心和无抓球约束时的臂长逐帧对照。
      const replay=engine.dishRig({...p,action:null}), free=engine.dishRig({...p,grip:null,hasBall:false});
      assert(dist(k.ball,c)<1e-6 && dist(replay.ball,c)<1e-6,label+' 球心不一致');
      for(const arm of ['L','R']) {
        const length=r=>dist(r['sh'+arm],r['el'+arm])+dist(r['el'+arm],r['hand'+arm]);
        assert(Math.abs(length(k)-length(free))<.001 && dist(k['hand'+arm],replay['hand'+arm])<.001,label+' 肢长或回放手位');
      }
    }
  }
  const take=frames.find(f=>f.u>=0), mid=frames.find(f=>f.u>=.40);
  const last=frames.filter(f=>!f.done).at(-1), release=frames.find(f=>f.done), land=frames.at(-1);
  const wrist=Math.max(...frames.map(f=>f.wrist)), offWrist=Math.max(...frames.map(f=>f.offWrist));
  const shot=G.lastShot, result={label,a,take,mid,last,release,land,wrist,offWrist,minHead,gap,peak,shot,frames};
  if(report)return result;
  assert.equal(a.v,stand?'two':kind==='lay'?'normal':kind,label);
  assert(take && mid && release && held && shot?.who===0 && Number.isFinite(shot.prob),label+' 未完成');
  assert(!p.action && !p.grip && p.z===0 && land.z===0,label+' 未落地');
  assert(gap<BALL_R+.001 && peak*hz<24,label+' 手球脱节或球位突变 '+JSON.stringify({gap,peak}));
  assert((missSeed?wrist===0:wrist>.12) && land.wrist<.18,label+' 随挥时序');
  if(dunk) {
    assert(shot.prob>0 && shot.made===!missSeed,label+' 扣篮结算');
    if(!missSeed) {
      assert(release.above>-.08 && release.radial<.24,label+' 未从框沿上方压筐 '+JSON.stringify(release));
      stats.rim=Math.max(stats.rim,release.radial);
    }
    if(a.v==='one'||a.v==='two'||a.v==='tomahawk') {
      assert(minHead>.245,label+' 正面扣篮球心过近 '+minHead);
      stats.minHead=Math.min(stats.minHead,minHead);
    }
    assert((a.v==='two')===(offWrist>.3),label+' 单双手压筐');
  }
  if(power || dunk)assert(land.bend>.72 && land.knee<.56 && land.hand<p.h*.7,label+' 收臂屈膝缓冲');
  stats.trials++;stats.held+=held;stats.gap=Math.max(stats.gap,gap);
  stats.maxPerSecond=Math.max(stats.maxPerSecond,peak*hz);
  return result;
}

function compare(engine) {
  for(const [key,kind,side] of [['zion','power',-1],['jgreen','one',1],['zion','two',1],['shaq','stand',1],['wemby','stand',1]]) {
    const r=play(key,kind,side,120,'open',0,0,engine), {take:t,mid:m,last:l,land:z}=r;
    console.log(key,kind,JSON.stringify({load:r.a.rimLoad,takeHeight:t.height,midLat:m.lat,
      guideGap:l.guideGap,minHead:r.minHead,wrist:r.wrist,landKnee:z.knee,landHand:z.hand,
      landGuide:z.guide,peak:r.peak,prob:r.shot.prob,made:r.shot.made},(k,v)=>typeof v==='number'?round(v):v));
  }
}

function compareBase() {
  // 仅在本进程的第二次同步载入中换入旧 game.js，保持球员、骨架、随机种子与输入一致。
  const fs=require('node:fs'), path=require('node:path'), read=fs.readFileSync;
  const game=require.resolve('../js/game.js');
  const source=require('node:child_process').execFileSync('git',['show','ab2be97:js/game.js'],
    {cwd:__dirname,encoding:'utf8',maxBuffer:4*1024*1024});
  let before;
  try {
    fs.readFileSync=(file,...args)=>typeof file==='string' && path.resolve(file)===game ? source : read(file,...args);
    before=load();
  } finally { fs.readFileSync=read; }
  console.log('ab2be97');compare(before);
  console.log('current');compare(PH);
  let count=0, oldPeak=0, peak=0;
  const sample=r=>[r.a.hand,r.a.tk,r.a.T??r.a.ideal,r.shot.prob,r.shot.made];
  for(const hz of [30,60,120])for(const key of ['iverson','harden','morant','jgreen','zion','wemby','shaq','yao','y2009SAS_hparketo01']) {
    const moves=['lay','power'];
    if(!['iverson','harden','y2009SAS_hparketo01'].includes(key))moves.push('one','two');
    if(['zion','wemby','shaq','yao'].includes(key))moves.push('stand');
    for(const kind of moves) {
      const old=play(key,kind,1,hz,'open',0,0,before), next=play(key,kind,1,hz);
      assert.deepEqual(sample(next),sample(old),next.label);
      oldPeak=Math.max(oldPeak,old.peak*hz);peak=Math.max(peak,next.peak*hz);count++;
    }
  }
  console.log('PASS open',count,{oldPeak,peak});
}

function suite() {
  const {BALL_R}=PH.render;
  for(const hz of [30,60,120])for(const side of [-1,1]) {
    for(const key of ['iverson','harden','zion','shaq','wemby','yao','y2009SAS_hparketo01']) {
      const power=play(key,'power',side,hz), running=play(key,'lay',side,hz);
      assert.equal(power.a.hand,side);
      assert(power.last.guideGap>.5 && power.mid.height>power.take.height+.15,power.label+' 先合再分');
      assert(running.mid.knee>running.mid.other+.2 && running.release.y>running.take.y,running.label+' 提膝前送');
    }
    for(const key of ['morant','jgreen','zion','wemby','shaq','yao']) {
      const one=play(key,'one',side,hz), two=play(key,'two',side,hz);
      assert(one.mid.guideGap>.35 && two.mid.guideGap<=BALL_R && one.mid.lat>two.mid.lat+.12,one.label+' 肩外单手与正面双手');
      if (key==='jgreen'||key==='morant'||key==='wemby') {
        const axe=play(key,'tomahawk',side,hz);
        assert(axe.mid.forward<one.mid.forward-.18,axe.label+' 战斧后引');
      }
      const hang=two.frames.find(f=>f.t>two.a.doneT+two.a.hang/2);
      assert(two.a.hang && !one.a.hang && hang.hand>two.land.hand+.3 && hang.wrist>.8,two.label+' 挂筐后收手');
      if(['zion','wemby','shaq','yao'].includes(key)) {
        const stand=play(key,'stand',side,hz);
        assert(Math.abs(stand.mid.knee-stand.mid.other)<.03 && stand.a.wp[0].lead==='B',stand.label+' 双脚起跳');
      }
    }
    const reverse=play('jgreen','reverse',side,hz,'open',.11), early=play('jgreen','reverse',side,hz,'open',-.10);
    assert(reverse.release.x*side<0 && reverse.a.reverseTurn>.5,reverse.label+' 过筐反手');
    assert(early.release.x*side>0 && early.a.reverseTurn<.1,early.label+' 同侧早放不提前翻身');
    const hop=play('zion','hop',side,hz);
    assert(hop.a.wp.at(-1).lead==='B' && hop.take.x*side>.8 && hop.last.guideGap>.5,hop.label+' 横向跳步再分手');
  }
  const high=play('wemby','stand'), dip=play('shaq','stand');
  assert(high.take.height/2.24 > dip.take.height/2.16+.05,'长臂高收和宽架沉髋');
  const plain=play('jgreen','one'), axe=play('jgreen','tomahawk'), wheel=play('carter','windmill');
  assert(plain.mid.forward>axe.mid.forward+.18 && plain.mid.height>wheel.mid.height+.35,'单手、战斧、风车保留不同球路');
  for (const side of [-1,1]) {
    const open=play('zion','power',side), left=play('zion','power',side,120,'weak'), right=play('zion','power',side,120,'ball');
    const front=play('zion','power',side,120,'front'), trail=play('zion','power',side,120,'behind');
    assert(left.a.hand===side && right.a.hand===-side && left.take.lat>.16 && right.take.lat<-.16,'来人换边后球留在远侧');
    assert(front.take.height>open.take.height+.18 && Math.abs(trail.take.height-open.take.height)<.01,'迎面高收，身后不触发');
    const keep=play('jgreen','one',side,120,'ball'), protect=play('jgreen','one',side,120,'weak');
    assert(keep.a.hand===side && protect.a.hand===side && protect.take.lat>keep.take.lat+.13,'收步护球不改跑扣指定手');
    assert(plain.a.T===keep.a.T && plain.shot.prob===keep.shot.prob,'空中空位相同则时钟与命中一致');
  }
  assert.equal(play('curry','auto'),'layup','跑扣资格不足');
  assert.equal(play('jgreen','auto'),'dunk','冲刺投篮进入跑扣');
  const miss=play('morant','one',1,60,'open',0,41);
  assert(!miss.a.hang && !miss.offWrist && !miss.shot.made,'扣失不挂筐、不做压腕成功动作');
  console.log('PASS',stats);
}
function roster() {
  const {game:gm,render:{HOOP:H}}=PH, {G,t5:A,_dbg:dbg}=gm;
  gm.newGame({mode:'2p',arch0:'curry',arch1:'white',target:99});
  Object.assign(G,{phase:'live',time:10,off:0,chk:null,intro:null,needClear:false,forceDunk:null});
  G.players[1].off=true;
  const loads={lay:{},power:{},dunk:{}}, keys=Object.getOwnPropertyNames(gm.ARCH);
  for (const key of keys) {
    const p=G.players[0]=A.makePlayer(0,key,'p1');
    assert.equal(p.arch.key,key);
    for (const move of Object.keys(loads)) {
      const stand=move==='power', speed=stand?0:4.8;
      Object.assign(p,{y:H.y-(stand?1.8:3.35),speed,vy:speed,action:null,hasBall:true,stam:100});
      gm.seed(17);
      if (move==='dunk' && !dbg.finPlan(p).dunk) continue;
      assert(dbg.startFinish(p,A.zeroInp(),move==='dunk'?'auto':'lay'),key);
      const a=p.action;
      assert.equal(a.type==='dunk'?'dunk':a.v,move==='lay'?'normal':move,key);
      assert(a.rimLoad && Math.abs(a.hand)===1 && a.wp.length && a.wp.every(w=>Number.isFinite(w.T+w.x+w.y)),key);
      if (move==='lay') assert(a.rimControl>=0 && a.rimControl<=1,key);
      const count=loads[move];
      count[a.rimLoad]=(count[a.rimLoad]||0)+1;
    }
  }
  console.log('PASS roster',keys.length,loads);
}
if(process.argv.includes('--compare'))compareBase();
else if(report)compare(PH);
else {
  suite();
  if(process.argv.includes('--roster'))roster();
}
