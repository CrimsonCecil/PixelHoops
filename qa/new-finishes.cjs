'use strict';
(() => {
// 在浏览器内用 NewFinishes.scene(PH, kind) 单帧推进，Node 使用相同脚本。
function scene(PH,kind,{hz=60,side=1,key='jgreen',seed=17,steer,short=false,timing=0,clutch=false,distance=3.35,speed=4.8}={}) {
  const {game:gm,render:{HOOP:H}}=PH, {G}=gm, dt=1/hz, dunk=kind==='behind';
  gm.newGame({mode:'2p',arch0:key,arch1:'white',target:99});
  gm.seed(seed);
  Object.assign(G,{time:10,phase:'live',off:0,chk:null,intro:null,needClear:false,forceDunk:null,forceSty:null});
  G.vopt.replay=false;
  const [p,d]=G.players,b=G.ball,zero=gm.t5.zeroInp();
  Object.assign(p,{x:0,y:H.y-distance,vx:0,vy:speed,speed,face:Math.PI/2,hasBall:true,
    z:0,vz:0,hand:side,ctrl:'p1',sk:{...p.sk,ready:false}});
  Object.assign(d,{x:6,y:5,off:true,stun:0,hasBall:false});
  Object.assign(b,{state:'held',holder:0,x:p.x+.2*side,y:p.y,z:1.12,dead:false});
  const dir=steer??(kind==='halo'?side:-side);
  let i=0,a;
  function step() {
    const inp=i===0?{...zero,my:1,a1:true,sprint:dunk}:
      {...zero,mx:a.inSteps&&(!short||i===1)?dir:0,
        a1:!dunk&&(a.inSteps||a.t+dt<a.ideal+timing)&&!(clutch&&!a.inSteps&&a.t<.055)};
    gm.tick(dt,q=>q===p?inp:zero);
    i++;
    a??=p.action;
    if(!a||p.action!==a||i>3*hz)return null;
    const u=a.inSteps?-1:a.t/(a.type==='dunk'?.8*a.T:a.ideal);
    return {i,a,u,inp,done:!!(a.done||a.released)};
  }
  return {G,p,b,dt,step};
}
function loadVersion(before=false) {
  const load=()=>require('./replay-record.cjs').load(null,()=>.36,true);
  if(!before)return load();
  const fs=require('node:fs'), path=require('node:path'), read=fs.readFileSync;
  const game=require.resolve('../js/game.js');
  const source=require('node:child_process').execFileSync('git',['show','699544c:js/game.js'],
    {cwd:__dirname,encoding:'utf8',maxBuffer:4*1024*1024});
  try {
    fs.readFileSync=(file,...args)=>typeof file==='string'&&path.resolve(file)===game?source:read(file,...args);
    return load();
  } finally {fs.readFileSync=read;}
}
function inspect(PH,kind,options) {
  const {p,b,G,step,dt}=scene(PH,kind,options), H=PH.render.HOOP;
  const side=options.side??1, dist=(v,w)=>Math.hypot(...v.map((x,i)=>x-w[i]));
  const held=[],inputs=[];
  let a,f,prev,release,peak=0,gap=0,head=1,follow=0,seen;
  while(f=step()){
    a=f.a;
    const {u,inp}=f;
    if (!release) inputs.push([inp.mx,inp.my,inp.a1,inp.sprint]);
    seen??=a.finishMove;
    if(f.done){
      release??={i:f.i,d:Math.hypot(b.x-H.x,b.y-H.y),z:b.z-H.z};
      follow=Math.max(follow,p.pose[a.hand>0?'flR':'flL']);
      continue;
    }
    const k=PH.dishRig(p),c=[b.x,b.y,b.z], replay=PH.dishRig({...p,action:null});
    if(b.holder!==p.id||!p.hasBall||b.state!=='held'||dist(c,k.ball)>1e-6||dist(c,replay.ball)>1e-6)
      throw Error('球权、持球或回放球心不一致');
    if(prev)peak=Math.max(peak,dist(c,prev)/dt);
    prev=c;
    gap=Math.max(gap,Math.min(dist(c,k.handL),dist(c,k.handR)));
    if(u<0)continue;
    head=Math.min(head,dist(c,k.head));
    held.push({u,lat:side*(b.x-p.x),y:b.y-p.y,z:b.z-p.z,w:side>0?p.grip.right:1-p.grip.right,
      knees:side*(p.pose.rA-p.pose.lA)});
  }
  const shot=G.lastShot;
  return {a,seen,held,inputs,release,peak,gap,head,follow,shot,land:!p.action&&!p.grip&&!p.z,
    result:[a.v,a.sty,a.T,a.ideal,release?.i,shot?.e,shot?.prob,shot?.made]};
}
function test() {
  const assert=require('node:assert/strict'), now=loadVersion(), old=loadVersion(true);
  const stats={positive:0,negative:0,held:0,peak:0,gap:0,head:1,back:1,dip:1,arc:1};
  const near=(r,u)=>r.held.reduce((x,y)=>Math.abs(x.u-u)<Math.abs(y.u-u)?x:y);
  function pair(kind,opts) {
    const r=inspect(now,kind,opts), b=inspect(old,kind,opts);
    const tag=kind+' '+JSON.stringify(opts);
    assert.deepEqual(r.inputs,b.inputs,tag+' 起手至出球的输入');
    assert.deepEqual(r.result,b.result,tag+' 路线、出手时刻与命中');
    assert(r.release && r.land && Number.isFinite(r.shot?.prob) && !b.a.finishMove,tag);
    return {r,b,tag};
  }
  // 档案仅作不同尺寸与扣篮包的固定样本。种子用于复现单手分支，未强制任何扣法。
  const samples=[['jgreen',17],['morant',17],['iverson',1],['wemby',1],['yao',1],
    ['shaq',7],['zion',1],['y2009SAS_hparketo01',1]];
  for(const kind of ['switch','halo','behind'])for(const [key,seed] of samples)
    for(const side of [-1,1])for(const hz of [30,60,120]) {
      const {r,b,tag}=pair(kind,{key,side,hz,seed:kind==='behind'?seed:17});
      const at=u=>near(r,u), was=u=>near(b,u);
      assert.equal(r.a.finishMove,kind,tag);
      assert.notEqual(r.shot.name,b.shot.name,tag);
      assert(r.follow>.15 && r.gap<now.render.BALL_R+.001 && r.head>.25 && r.peak<24,
        tag+' 随挥、手球间距、头球间距、峰速 '+[r.follow,r.gap,r.head,r.peak]);
      if(kind==='switch') {
        const dip=at(.26).z-at(.52).z;
        assert(dip>.3 && at(.26).knees>.75 && at(.79).knees<-.75,tag+' 先举再收与换膝');
        assert(at(.26).w>.95 && at(.73).w<.05 && at(.73).lat<-.21 && was(.73).lat>.1,tag+' 换手');
        stats.dip=Math.min(stats.dip,dip);
      } else if(kind==='halo') {
        const arc=at(.76).lat-at(.26).lat;
        assert(at(.26).lat<-.23 && was(.26).lat>-.2 && at(.45).w===.5 && at(.76).lat>.14 && at(.9).w>.95,
          tag+' 两手绕肩到单手托出');
        stats.arc=Math.min(stats.arc,arc);
      } else {
        assert(at(.2).lat>.32 && at(.4).y<-.2 && at(.63).lat<-.35 && at(.63).w<.05 && was(.63).w>.95,
          tag+' 背后交接');
        assert(r.shot.made && r.release.d<.23 && r.release.z>=0,tag+' 压筐');
        stats.back=Math.min(stats.back,-at(.4).y);
      }
      if(key==='jgreen' && side===1 && hz===60) {
        const report=x=>[x.shot.name,...[.26,.4,.52,.73].map(u=>{
          const {lat,y,z,w}=near(x,u);
          return [lat,y,z,w].map(n=>+n.toFixed(3));
        }),x.result];
        console.log(kind,JSON.stringify({before:report(b),after:report(r)}));
      }
      stats.positive++;stats.held+=r.held.length;stats.peak=Math.max(stats.peak,r.peak);
      stats.gap=Math.max(stats.gap,r.gap);stats.head=Math.min(stats.head,r.head);
    }
  for(const [kind,opts] of [['halo',{timing:.11}],['switch',{timing:-.12}]]) {
    const {r}=pair(kind,opts);
    assert(r.seen===kind && r.shot.prob<1);
  }
  const miss=pair('behind',{seed:9}).r;
  assert(miss.seen==='behind' && !miss.shot.made && !miss.a.hang && !miss.follow,'扣失保留原结果，不挂筐压腕');
  for(const [kind,opts] of [
    ['switch',{steer:0}],['halo',{steer:.5}],['switch',{short:true}],['switch',{speed:0,distance:1.8}],
    ['behind',{steer:1}],['behind',{short:true}],['behind',{key:'zion'}],['behind',{key:'curry'}],
    ['behind',{seed:41}],['switch',{clutch:true}]
  ]) {
    const {r,b,tag}=pair(kind,opts);
    assert(!r.a.finishMove && r.shot.name===b.shot.name,tag);
    if(opts.clutch)assert(r.seen===kind && r.a.clutchT!=null,tag+' 空中再次按键仍可拉杆');
    else assert.deepEqual(r.held,b.held,tag+' 未触发时原动作逐帧不变');
    stats.negative++;
  }
  console.log('PASS',stats,'+ early / late / missed dunk');
}
if(typeof module==='object'&&module.exports) {
  module.exports={scene,loadVersion,inspect};
  if(require.main===module)test();
} else window.NewFinishes={scene,inspect};
})();
