// node qa/expand-jumper.cjs。实战逐人起投，再固定骨架、时钟与其余层，量每个已分配动作。
'use strict';
const assert = require('node:assert/strict');
const {stage} = require('./spin-footwork.cjs');
const {loadVersion,sameRelease,tempoRelease} = require('./new-shots.cjs');
const PH = loadVersion(), gm = PH.game, {ARCH, SF, personalShot, personalShotCatalog:C} = gm;
const cadence=loadVersion('306fd33');
const players = Object.values(ARCH), groups = {};
for (const field of ['base','plant','drive','air','upper','finish','id','form']) {
  const map = groups[field] = new Map();
  for (const a of players) {
    const s = personalShot(a), id = s[field];
    if (!map.has(id)) map.set(id,a);
    if (C[field]) assert(C[field][id],a.key+' '+field);
  }
  if (C[field]) assert.equal(map.size,Object.keys(C[field]).length,field+' 未落地条目');
}
groups.upperPair=new Map(players.map(a=>{ const s=personalShot(a); return [s.upper+'/'+s.finish,a]; }));
const count = Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.size]));
assert.equal(count.form,40);
assert(count.base>=1000 && count.id>=count.base && count.upper>=20 && count.finish>=12);
const distance = (p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
const stats = {players:players.length,editions:0,left:0,shots:0,minFace:1,minGuide:1,maxPalm:0,minSplit:1};
function prep(P,key,opts={}) {
  const {p,d,tick,G} = stage(P,key,{train:!opts.catch,dt:1/(opts.hz||30),angle:0,gap:5}), {game:g}=P;
  const side=p.arch.lefty?-1:1, speed=opts.speed||0;
  Object.assign(p,{x:0,y:P.render.HOOP.y-5.6,vy:speed,speed,hand:side,sk:{...p.sk,ready:false}});
  if(opts.catch) Object.assign(p,{passCatchT:G.time-.12,passQuality:.92,catchDribbled:false});
  Object.assign(d,{off:!opts.guard,x:.16,y:p.y+1.05,stance:true,stun:1});
  Object.assign(G.ball,{x:side*(opts.side??.2),y:p.y+.3,z:opts.height??1});
  g._dbg.startShot(p,{...g.t5.zeroInp(),a1:true},'a1',opts.type||'set');
  return {p,G,tick,a:p.action};
}

// 固定一个中性右手骨架。只替换待检层，轨迹中不含球员标识、外观、动作编号或时钟。
const brake=process.argv[2]==='--brake';
let clock;
function isolate(layer,source,screen=false) {
  const init=brake?{type:'pullup',speed:4.8}:{};
  const {p,tick,a,G}=prep(PH,'white',init), s=personalShot(source);
  // 复用原先中性人的整套旧时钟，避免因本人换速而让离手后帧混入举球样本。
  if(!clock) {
    const {a:b}=prep(cadence,'white',init);
    clock={ideal:b.ideal,jT:b.jT,t:b.t,meter:b.meter};
    assert.equal(clock.ideal,.520);
  }
  Object.assign(a,clock,{meter:{...clock.meter,beats:{...clock.meter.beats}}});
  const body=['base','plant','drive','air'];
  const keys=layer==='base'?body:layer==='id'?[...body,'upper','finish']:layer==='upperPair'?['upper','finish']:[layer];
  if(brake) {
    // 高速制动保留同一套脚步，只换实际送入举球线的个人动作包。
    assert(a.shotVariant && a.routeStyle && !a.personalShot && layer==='id');
    a.routeStyle=s;
  } else a.personalShot={...a.personalShot,...Object.fromEntries(keys.map(k=>[k,s[k]]))};
  const out=[];
  for(let n=1;n<=(screen?23:20);n++) {
    tick(false,0,{a1:a.t+1/30+1e-9<a.ideal});
    if(screen && n<=15)assert(p.hasBall && !a.released && G.ball.state==='held','离手前样本混入飞行帧');
    if(screen && n===16)assert(!p.hasBall && a.released && G.ball.state==='shot','第16帧应已出手');
    if(screen ? n<2 : ![4,6,8,10,12,15,18,20].includes(n)) continue;
    const k=PH.dishRig(p);
    const legs=['footL','footR','kneeL','kneeR','head','shR','shL'], arms=['handR','handL','elR','elL'];
    const joints=layer==='base'?legs:layer==='id'?[...legs,...arms]:arms;
    for(const name of joints) out.push(...k[name]);
  }
  assert(a.released && out.every(Number.isFinite));
  return out;
}
function separate(layer) {
  const rows=[...groups[layer].values()].map(card=>isolate(layer,card));
  // 逐对排除近似重复。至少一帧、一个骨骼点相差 5 cm 才保留为另一姿势。
  const distinct=[];
  function different(a,b){
    for(let i=0;i<a.length;i+=3){
      const x=a[i]-b[i],y=a[i+1]-b[i+1],z=a[i+2]-b[i+2];
      if(x*x+y*y+z*z>=.05**2)return true;
    }
    return false;
  }
  for(const r of rows)if(distinct.every(q=>different(q,r)))distinct.push(r);
  const unique=new Set(rows.map(r=>r.map(v=>Math.round(v*100)).join(','))).size;
  console.log(layer,{assigned:rows.length,cm:unique,apart5cm:distinct.length});
  assert.equal(unique,rows.length,layer+' 相同骨架');
  assert.equal(distinct.length,rows.length,layer+' 实际差异不足');
}

// --screen C1.json 另测经理人固定机位。体型、服装、时钟和左右手都不参与区分。
if (process.argv[2]==='--screen' || brake) {
  const profile=JSON.parse(require('node:fs').readFileSync(process.argv[3],'utf8'));
  for(const P of [PH,cadence]) P.TUNE.load(profile.tune || profile,profile.cur);
  const R=PH.render, c=Object.fromEntries(PH.MANAGER_CAM.map(d=>[d.f,PH.TUNE.get(d.k)]));
  const a=c.pitch*Math.PI/180, top=R.HOOP.y-6.75, py=R.HOOP.y-5.6;
  const poses=[...groups.id.values()].map(card=>Float32Array.from(isolate('id',card,true)));
  Object.assign(R.cam,{x:0,y:top+(py-top)*c.depth-c.dist,z:c.height,F:400*c.lens,
    fy:Math.cos(a),fz:-Math.sin(a),uy:Math.sin(a),uz:Math.cos(a)});
  const tracks=poses.map(row=>{
    const clip=new Float32Array(22*11*2);
    for(let i=0,j=0;i<row.length;i+=3){
      const {x,y}=R.proj(row[i],row[i+1],row[i+2]);
      assert(x>=0 && x<R.W && y>=0 && y<R.H,'关节超出屏幕');
      clip[j++]=x; clip[j++]=y;
    }
    return clip;
  });
  const order=[7,8,9,10,5,6,4,0,1,2,3];
  function differs(p,q,min2,joints,n) {
    for(const j of joints) {
      let frames=0;
      for(let i=2*j;i<n*22;i+=22){
        const dx=p[i]-q[i],dy=p[i+1]-q[i+1];
        frames=dx*dx+dy*dy>=min2 ? frames+1 : 0;
        if(frames>=3)return true;
      }
    }
    return false;
  }
  // 依原名单顺序贪心保留。每个新增样本都要和此前所有保留样本有一处持续差异。
  function compare(joints,frames,px) {
    const keep=[];
    for(const row of tracks) if(keep.every(q=>differs(row,q,px*px,joints,frames)))keep.push(row);
    return keep.length;
  }
  const all=compare(order,22,4), pre={}, arm={};
  for(const px of [3,4,5,6]) {
    pre[px]=compare(order,14,px);
    arm[px]=compare(order.slice(0,7),14,px);
  }
  const handsAndElbows=compare(order.slice(0,4),14,4), hands=compare(order.slice(0,2),14,4);
  console.log('同体型 30Hz 连续三帧',R.W,R.H,c,tracks.length,{all,pre,upper:arm,handsAndElbows,hands});
  if(brake) {
    const strict=[5,6].map(px=>compare(order.slice(0,4),14,px));
    console.log('急停双掌和双肘，5 与 6 像素',strict);
    assert(handsAndElbows>=2000 && hands>=600 && strict[0]>=800,'高速急停的双手和立肘差异不足');
  }
  assert(all>=2000,'4 像素持续差异不足 2000 组');
  assert(pre[4]>=2000 && arm[4]>=2000,'离手前全身与上身单独计数均应超过 2000 组');
  return;
}

const marks=[];
PH.render.init({getContext:()=>({fillRect(x,y,w,h){ if(this.fillStyle==='#e3d6b9') marks.push(y); }})});
function actual(card) {
  const {p,tick,a,G}=prep(PH,card.key), s=personalShot(card), label=card.key+' '+s.id;
  assert.equal(a.personalShot?.id,s.id,label);
  assert.equal(a.F,SF[card.form],label+' 基础包');
  assert.equal(gm.standingShotMs(card),Math.round(a.ideal*1000),label+' 详情和场上时钟');
  if(s.tempo!==1)assert(Math.abs(a.ideal*60-Math.round(a.ideal*60))<1e-8,label+' 不能按帧到达理想点');
  assert.equal(!!a.lefty,!!card.lefty,label+' 惯用手');
  if(a.lefty)stats.left++;
  const main=a.lefty?'L':'R', guide=a.lefty?'R':'L';
  let done=0,frames=0;
  for(let n=1;n<40;n++){
    tick(false,0,{a1:a.t+1/30+1e-9<a.ideal});
    if(!a.released){
      if(p.pose.shotGather)continue;
      const k=PH.dishRig(p), b=G.ball, pos=[b.x,b.y,b.z];
      const palm=Math.max(distance(k.handL,pos),distance(k.handR,pos));
      const head=distance(k.head,pos), side=distance(k.head,k['hand'+guide]);
      assert(head>.21 && side>.165 && palm<=PH.render.BALL_R+1e-6,label+' 净空 '+[head,side,palm]);
      stats.maxPalm=Math.max(stats.maxPalm,palm);stats.minFace=Math.min(stats.minFace,head);stats.minGuide=Math.min(stats.minGuide,side);
      if(!frames){
        const replay=PH.dishRig({...p,action:null,pose:{...p.pose}});
        for(const name of ['footL','footR','handL','handR'])assert(distance(k[name],replay[name])<1e-7,label+' 回放');
      }
      frames++;
    } else if(!done){
      done=n;
      marks.length=0;
      PH.render.drawMeter(p,{x:100,y:120,s:28});
      assert(marks.length===2 && marks[0]>marks[1],label+' 远景投篮条刻度');
      assert(a.meter.done && Math.abs(a.meter.v*a.meter.span+a.meter.t0-a.relT)<1e-8,label+' 停表');
      assert.equal(G.lastShot.green,Math.abs(a.relT-a.ideal)<=G.lastShot.gw*.2,label+' 绿窗');
    } else if(n===done+4) {
      const k=PH.dishRig(p), split=k['hand'+main][2]-k['hand'+guide][2];
      assert(split>.09 && k['fg'+main][2]<k['hand'+main][2]-.025,label+' 撤手 '+split);
      stats.minSplit=Math.min(stats.minSplit,split);
      break;
    }
  }
  assert(done && frames>1,label+' 离手');
  stats.shots++;
}
console.log(count);
for(const layer of ['upper','finish','upperPair','base','id']) separate(layer);
for(const card of players) actual(card);
for(const club of PH.history.clubIds) for(const key of PH.history.eraRoster(club)){
  const a=ARCH[key],s=personalShot(a);
  assert.equal(s,personalShot(ARCH[a.baseKey]),key+' 跨赛季身份');
  assert.equal(s.form,a.form,key+' 旧时钟继承');
  stats.editions++;
}
console.log(stats);

// 与首次提供四套情境投篮的后续稳定版对照，固定相同球员、输入、防守和随机数。
const prev=loadVersion('1cec278'), planted=loadVersion('944a624');
const pixels=[];
for (const P of [PH,prev,planted,cadence]) P.render.init({getContext:()=>({fillRect(x,y,w,h){pixels.push([this.fillStyle,y,h]);}})});
function sample(P,key,opts={}) {
  const {a,p,tick,G}=prep(P,key,{hz:120,...opts}),dt=1/120;
  const pose=[],meter=[],upper=[];
  for(let n=0;n<130;n++){
    tick(false,0,{a1:a.t+dt+1e-9<a.ideal+(opts.error||0)});
    pixels.length=0;
    P.render.drawMeter(p,{x:100,y:120,s:60});
    const tip=pixels.find(f=>f[0]==='#ffffff'), green=pixels.find(f=>f[0]==='#1f8a3c');
    if(a.released){
      const {prob,made,green:hit,gw,e,contest}=G.lastShot;
      assert.equal(hit,tip[1]<green[1]+green[2],key+' 表针与判定');
      const {ideal,jT,relT}=a;
      return {a,pose,meter,upper,result:{prob,made,hit,gw,e,contest,ideal,jT,relT,n}};
    }
    meter.push(tip?.[1]||0);
    const k=P.dishRig(p);
    pose.push([k.footL,k.footR,k.head,k.handR,k.handL]);
    if(a.shotVariant && P!==prev) {
      // 同一输入的未校正姿势仍须保留原头和手。最终头部只许随躯干垂直移动。
      const raw=P.dishRig({...p,pose:{...p.pose,shotPhase:undefined}});
      upper.push([raw.head,raw.handR,raw.handL]);
      const z=n=>k[n][2]-raw[n][2];
      const follows=(top,bottom)=>z(top)*z(bottom)>=-1e-12 && Math.abs(z(top))<=Math.abs(z(bottom))+1e-9;
      assert(follows('head','chest') && follows('chest','pelvis'),key+' 躯干与髋反向或过冲');
      const ratio=distance(k.chest,k.pelvis)/distance(raw.chest,raw.pelvis);
      assert(ratio>.88 && ratio<1.12,key+' 躯干比例 '+ratio);
      if(!p.pose.shotGather) {
        const ball=[G.ball.x,G.ball.y,G.ball.z], guide=a.lefty?k.handR:k.handL;
        assert(distance(k.head,ball)>.21 && distance(k.head,guide)>.165,key+' 急停头部净空');
      }
    }
  }
  throw Error(key+' 未离手');
}
const delta=(a,b)=>Math.max(...a.pose.slice(0,b.pose.length).map((row,i)=>Math.max(...row.map((v,j)=>distance(v,b.pose[i][j])))));
const needle=(a,b)=>Math.max(...a.meter.slice(0,b.meter.length).map((v,i)=>Math.abs(v-b.meter[i])));
function paired(key,opts={}) {
  const a=sample(prev,key,opts), b=sample(PH,key,opts);
  const prior=sample(cadence,key,opts);
  sameRelease(a.result,prior.result,key+' '+JSON.stringify(opts));
  tempoRelease(prior.result,b.result,b.a,personalShot(ARCH[key]),120,opts.error);
  const move=delta(a,b), meter=needle(a,b);
  if(b.a.shotVariant) {
    assert.equal(a.a.shotVariant,b.a.shotVariant);
    // 保留旧版原始肩手/计时回归。新姿势随腿部发力上提，检查球和手同时提高且时钟同步。
    const old=sample(planted,key,opts);
    assert.deepEqual(old.result,a.result,key+' 原脚步版计时');
    const s=b.a.lefty?4:3, wrist=r=>r.pose.at(-1)[s][2]-r.pose.at(-1)[2][2];
    assert(wrist(b)>wrist(old)+.025 && meter>=1,key+' 提肘和投篮条 '+[wrist(b),wrist(old),meter]);
    let feet=0;
    for(let i=0;i<a.pose.length;i++){
      for(const j of [2,3,4])assert.equal(distance(old.upper[i][j-2],a.pose[i][j]),0,key+' 原始头和双手');
      for(const axis of [0,1])assert.equal(old.pose[i][2][axis],a.pose[i][2][axis],key+' 头部水平位置');
      for(const j of [3,4])assert.equal(distance(old.pose[i][j],a.pose[i][j]),0,key+' 最终双手');
      for(const j of [0,1])feet=Math.max(feet,distance(b.pose[i][j],a.pose[i][j]));
    }
    assert(feet>.05,key+' 急停脚步应与旧版有差异');
    assert.equal(needle(a,old),0);
  } else {
    assert.equal(b.a.personalShot?.id,personalShot(ARCH[key]).id);
    assert(move>.05,key+' 新旧关节差 '+move);
  }
  return {...b,move,meterDelta:meter};
}
const keys=['curry','harden','sga','shaq','klay','hboguemu01','hbolma01'];
for(const key of keys){
  const open=paired(key), guard=paired(key,{guard:true});
  assert(open.meterDelta>=1,key+' 投篮条未变化');
  assert(guard.result.contest>open.result.contest && guard.result.gw<open.result.gw && guard.result.ideal===open.result.ideal);
  for(const error of [-.065,.065]) assert(!paired(key,{error}).result.hit);
  const cross=paired(key,{side:-.37}), chest=paired(key,{catch:true,height:ARCH[key].h*.61});
  const stop=paired(key,{type:'pullup',speed:3.45});
  assert(cross.a.meter.beats.cross>0 && !open.a.meter.beats.cross && delta(open,cross)>.08);
  assert.equal(chest.a.plant,'catch');
  assert.equal(stop.a.plant,'brake');
  assert(delta(open,chest)>.05 && delta(open,stop)>.05);
  const fast=paired(key,{type:'pullup',speed:4.8});
  assert.equal(fast.a.shotVariant,open.a.F.two?'bow':'stride');
  console.log(key,open.a.personalShot.id,open.move.toFixed(3),open.meterDelta,open.result.ideal,guard.result.contest.toFixed(3));
}
