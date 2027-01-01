// node qa/motion-shoot-v2.cjs [--compare]。传入 --compare 时在内存中读起点，工作树不切分支。
'use strict';
const assert = require('node:assert/strict');
const { load } = require('./replay-record.cjs');
const { stage } = require('./spin-footwork.cjs');
const { trial } = require('./motion-release.cjs');
const dist = (a,b) => Math.hypot(...a.map((x,i)=>x-b[i]));
const close = (a,b,msg) => assert(Math.abs(a-b)<1e-8, msg+' '+a+' / '+b);
const PH = load(null,()=>.36,true), gm = PH.game, { G, ARCH, SF, t5:A } = gm;
const report = { forms:0, shots:0, frames:0, maxStep:0, minFace:1, maxPalm:0, maxOrigin:0, minSplit:1 };
const frames = [];
PH.render.init({getContext:()=>({fillRect(x,y,w,h){ frames.push({x,y,w,h,c:this.fillStyle}); }})});

// 采样真正传给画布的矩形。小远景与近景都不能把略早、略晚四舍五入进绿区。
function pixels(a, scale=60) {
  frames.length = 0;
  PH.render.drawMeter({action:a},{x:100,y:120,s:scale});
  const track = frames[1], tip = frames.find(f=>f.c==='#ffffff'), green = frames.find(f=>f.c==='#1f8a3c');
  const marks = frames.filter(f=>f.c==='#e3d6b9');
  assert(track && green && marks.length===2 && marks[0].w===2 && marks[1].w===4 && (a.meter.beats.jump>a.meter.beats.push ? marks[0].y<marks[1].y : marks[0].y>marks[1].y), '起跳 / 送球刻度');
  assert(marks.every(f=>a.lefty ? f.x+f.w===track.x : f.x===track.x+track.w),'惯用手刻度');
  return { height:tip ? track.y+track.h-tip.y : 0, inGreen:!!tip && tip.y<green.y+green.h, marks };
}

function motion(key, kind='set', hz=120, opts={}) {
  const dt=1/hz, {p,d,tick} = stage(PH,key,{dt,angle:0,gap:5}), b=G.ball;
  const catchBall=kind==='catch', pulling=kind==='pullup', sign=ARCH[key].lefty?-1:1;
  const label=[key,kind,hz,JSON.stringify(opts)].join(' ');
  Object.assign(p,{x:0,y:PH.render.HOOP.y-5.6,vy:pulling?4.8:0,speed:pulling?4.8:0,hand:-sign,
    sk:{...p.sk,ready:false},passCatchT:catchBall?G.time-.12:null,passQuality:.92,catchDribbled:!catchBall});
  if(opts.form) p.arch={...p.arch,form:opts.form};
  Object.assign(b,{x:sign*(opts.side??-.2),y:p.y+.3,z:opts.z??1});
  d.off=true;
  const guard=()=>Object.assign(d,{off:false,x:.18,y:p.y+.9,stun:1,stance:true});
  if(opts.guard==='front') guard();
  gm.seed(17);
  gm._dbg.startShot(p,{...A.zeroInp(),a1:true},'a1',catchBall?'set':kind);
  const a=p.action, m=a.meter, beats=m.beats, main=sign>0?'R':'L', guide=sign>0?'L':'R';
  if(opts.buffer) a.vh=1.2;
  assert(a.type==='shot' && a.lefty===(sign<0) && beats.left===a.lefty,label);
  assert(beats.lift<beats.jump && beats.jump===a.jT && beats.jump<a.ideal && beats.lift<beats.set && beats.set<=beats.push && beats.push<a.ideal,label);
  assert.equal(beats.set<beats.push, a.F.two, label);
  close(m.ideal*m.span+m.t0,a.ideal,label);
  // 结算把 released 置真前取最后一次可见骨架，独立从首帧弹道回推球心。
  let released=false, launch, launchZ, jumpT, freeze, last, height=0, setHeight, launchHand, pocket, framesAfter=0;
  Object.defineProperty(a,'released',{configurable:true,get(){return released},set(value){
    if(value && !released){
      const k=PH.dishRig(p), hand=k['hand'+main], side=k['hand'+guide];
      launch=hand.map((v,i)=>.86*v+.14*side[i]+(i===2?.12:0));
      launchZ=launch[2]-p.z; launchHand=hand[2]-p.z;
      close(opts.buffer ? a.ideal : a.t,a.relT,label);
      assert(p.pose.shotSupport===sign && p.pose['fl'+main]===0,label+' 离手前不得压腕');
    }
    released=value;
  }});
  const target=a.ideal+(opts.error||0);
  for(let n=0;n<2*hz && p.action===a;n++){
    const down=!opts.buffer && a.t+dt<target;
    if(!down && !a.released && opts.guard==='closeout') guard();
    tick(false,0,{a1:down});
    const k=PH.dishRig(p), hand=k['hand'+main], side=k['hand'+guide];
    if(!jumpT && a.jumped) jumpT=a.t;
    const ui=pixels(a);
    if(!a.released){
      const pos=[b.x,b.y,b.z], local=[b.x-p.x,b.y-p.y,b.z-p.z];
      if(!p.pose.shotGather) {
        const palm=Math.max(dist(pos,hand),dist(pos,side)),face=dist(pos,k.head);
        const step=last?dist(last,local):0;
        assert(palm<=PH.render.BALL_R+1e-6 && face>.21 && dist(side,k.head)>.165,label+' 贴球和面部净空');
        report.maxPalm=Math.max(report.maxPalm,palm); report.minFace=Math.min(report.minFace,face);
        if(hz===120) {
          report.maxStep=Math.max(report.maxStep,step);
          assert(step<.10,label+' 收稳后相邻帧球位 '+step);
        }
        const replay=PH.dishRig({...p,action:null,pose:{...p.pose}});
        close(dist(replay['hand'+main],hand),0,label+' 回放主手');
        close(dist(replay['hand'+guide],side),0,label+' 回放辅手');
        last=local; report.frames++;
        if(pocket==null && a.t>=a.jT*.72) pocket=sign*local[0];
        if(a.t<=beats.push) setHeight=hand[2]-p.z;
      }
      if(a.t<=a.ideal) assert(ui.height>=height,label+' 指针逆行');
      height=ui.height;
      continue;
    }
    const l=G.lastShot;
    if(!freeze) {
      assert(launch && b.state==='shot' && !l.blocked && m.done && jumpT<=a.relT,label);
      assert(a.relT>=target-1e-8 && a.relT<target+dt+1e-8,label+' 输入松手帧');
      close(m.v*m.span+m.t0,a.relT,label+' 冻结时钟');
      close((a.relT-a.ideal)/.2,l.e,label+' 判定误差');
      close(m.gw*m.span,l.gw*.2,label+' 真实判定窗');
      assert.equal(ui.inGreen,l.green,label+' 指针');
      assert.equal(pixels(a,28).inGreen,l.green,label+' 小投篮条');
      // 30 Hz 下第一个过点帧可能已经错过窄窗，不能为了显示绿色把它吸回理想点。
      if(opts.error) assert(!l.green && Math.sign(l.e)===Math.sign(opts.error),label+' 早晚反例');
      else if(hz===120) assert(l.green,label+' 命中时机');
      assert.equal(l.green,Math.abs(a.relT-a.ideal)<=l.gw*.2,label+' 实际离手时机');
      const t=b.shot.t, air=b.shot.air||b.shot.mk?.ty==='bank';
      const from=[b.x-b.vx*t,b.y-b.vy*t,b.z-b.vz*t-12.5*t*t*(air?.5:1)];
      const gap=dist(launch,from);
      report.maxOrigin=Math.max(report.maxOrigin,gap);
      assert(gap<1e-7,label+' 弹道起点 '+gap);
      freeze={v:m.v,gw:m.gw,relT:a.relT,ideal:a.ideal,contest:l.contest,prob:l.prob,made:l.made,
        width:l.gw,plant:a.plant,high:!!a.highCatch,beats,jumpT,launchZ,stroke:launchHand-setHeight,
        pocket,travel:p.y-(PH.render.HOOP.y-5.6),trace:[]};
      for(const scale of [28,60]){
        for(const offset of [-1.01,-.99,0,.99,1.01]){
          const copy={...a,meter:{...m,v:m.ideal+offset*m.gw}};
          assert.equal(pixels(copy,scale).inGreen,Math.abs(offset)<=1,label+' 绿区边界 '+offset);
        }
      }
      for(let j=0;j<=100;j++) freeze.trace.push(pixels({...a,meter:{...m,v:m.ideal*j/100}}).height);
      assert(freeze.trace.every((v,i)=>!i || v>=freeze.trace[i-1]) && freeze.trace[100]===44,label+' 全程可读');
    }
    close(m.v,freeze.v,label+' 离手后指针冻结');
    close(m.gw,freeze.gw,label+' 离手后判定窗冻结');
    if(framesAfter===0 && !opts.buffer) assert.equal(p.pose['fl'+main],0,label+' 避免提前压腕');
    if(framesAfter++*dt>=.13){
      const split=hand[2]-side[2];
      assert(split>.09 && k['fg'+main][2]<hand[2]-.025 && p.pose['fl'+guide]===0,label+' 压腕与撤手 '+split);
      report.minSplit=Math.min(report.minSplit,split);
      break;
    }
  }
  assert(freeze && framesAfter>1 && Number.isFinite(freeze.prob),label+' 未完成投篮');
  report.shots++;
  return freeze;
}

const rows = [];
for(const id of Object.keys(SF)) {
  const key=Object.values(ARCH).find(a=>a.form===id).key;
  const x=motion(key);
  assert(x.stroke>.035,id+' 定球后没有伸臂 '+x.stroke);
  rows.push(x); report.forms++;
}
for(const hz of [30,60,120]) for(const key of ['hboguemu01','curry','harden','durant','shaq','hbolma01']) {
  for(const error of [-.075,0,.075]) motion(key,'set',hz,{error});
}
// 小跳急停可先送球后离地。两种刻度顺序都要在远、近景真实绘制并检验。
for (const key of ['jokic','shaq']) {
  const r=motion(key,'pullup');
  assert(r.beats.push<r.beats.jump && r.jumpT<=r.relT,key+' 低跳送球与离地');
}
const base=motion('sga'), brake=motion('sga','pullup'), tight=motion('sga','set',120,{guard:'front'});
const late=motion('sga','set',120,{guard:'closeout'});
assert.equal(brake.plant,'brake');
assert(brake.beats.lift>base.beats.lift && brake.travel>base.travel && brake.ideal===base.ideal);
for(const r of [tight,late]){
  assert(r.contest>base.contest && r.width<base.width && r.relT===base.relT,'贴防改变干扰，保留出手钟');
  assert.deepEqual(r.beats,base.beats);
}
const high=motion('knueppel','catch',120,{z:1.7}),low=motion('knueppel','catch',120,{z:1.1});
assert(high.high && !low.high && high.beats.lift<low.beats.lift && high.ideal===low.ideal,'接球高度触发');
assert(!high.beats.cross && low.beats.cross>0,'高接球绕过弱侧低收');
for(const key of ['harden','curry']){
  const weak=motion(key,'set',120,{side:-.37}), strong=motion(key,'set',120,{side:.37});
  assert(weak.beats.cross && !strong.beats.cross && weak.pocket<strong.pocket-.06,key+' 按来球侧收球');
  assert.equal(weak.relT,strong.relT);
  close(weak.launchZ,strong.launchZ,key+' 同侧出手点');
}
const buffered=motion('shaq','set',30,{buffer:true});
assert.equal(buffered.relT,buffered.ideal,'长按缓冲按预定时间离手');
const same=values=>Math.max(...values)-Math.min(...values);
const slow=motion('knueppel','set',120,{form:'kobe'}), pause=motion('knueppel','set',120,{form:'jordan'});
assert.equal(slow.ideal,pause.ideal);
assert.equal(slow.prob,pause.prob);
const diff=Math.max(...slow.trace.map((v,i)=>same([v,pause.trace[i]])));
assert(diff>=2 && pause.beats.set<slow.beats.set,'同出手时长也要看得出举球和停球的区别');
const short=motion('hboguemu01'), tall=motion('hbolma01');
assert(tall.launchZ-short.launchZ>.4 && tall.launchZ>2,'高矮出手点');
for(const key of ['curry','harden']) {
  const {p,d,tick}=stage(PH,key,{dt:1/120,gap:5,angle:0});
  d.off=true;
  for(let n=0;n<55;n++)tick(false,0,{a1:n<6});
  assert(p.hasBall && !p.action?.meter && !p.pose.shotLine && !G.stats[0].fga,key+' 点按不能出手');
}
console.log('PASS',report,{diff,short:short.launchZ,tall:tall.launchZ,brake:brake.travel,
  open:base.contest,front:tight.contest,closeout:late.contest,forms:new Set(rows.map(r=>r.trace.join(','))).size});

if(process.argv.includes('--compare')) {
  const fs=require('node:fs'), path=require('node:path'), {execFileSync}=require('node:child_process');
  const read=fs.readFileSync;
  let before;
  try {
    fs.readFileSync=function(file,...args){
      const name=path.basename(file);
      if (!['game.js','render.js'].includes(name)) return read.call(this,file,...args);
      return execFileSync('git',['show','ab2be97:js/'+name],{cwd:__dirname,encoding:'utf8',maxBuffer:8e6});
    };
    before=load(null,()=>.36,true);
  } finally { fs.readFileSync=read; }
  function sample(runtime,key,kind,gap){
    let z0, z1, step=0, last;
    const r=trial(runtime,stage,key,kind,120,gap,({p,b,a,done})=>{
      if(done!=null || p.pose.shotGather) return;
      const pos=[b.x-p.x,b.y-p.y,b.z-p.z];
      if(last)step=Math.max(step,dist(pos,last));
      last=pos;
      if(a.t<=a.ideal-.085)z0=pos[2];
      z1=pos[2];
    });
    return {z:z1-z0,step,prob:r.prob,ideal:r.ideal,made:r.made,contest:r.contest};
  }
  for(const key of ['curry','durant','harden','giannis','shaq']) for(const kind of ['set','pullup']) for(const gap of [5,.9]){
    const a=sample(before,key,kind,gap), b=sample(PH,key,kind,gap);
    for(const name of ['prob','ideal','contest','made'])assert.equal(a[name],b[name],key+' '+kind+' '+name);
    if(gap===5)console.log(key,kind,...[a.z,b.z,a.step,b.step,a.ideal,a.prob].map(v=>v.toFixed(4)),b.made);
  }
}
