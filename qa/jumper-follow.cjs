// node qa/jumper-follow.cjs [--compare] [--report] [--profile 文件]
// 三对三真实跑动起手。从第一帧踩地起记录球场坐标和实绘骨架，不通过后摇字段反推位移。
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {loadVersion}=require('./new-shots.cjs'), {stage}=require('./spin-footwork.cjs');
const compare=process.argv.includes('--compare'), report=process.argv.includes('--report');
const at=process.argv.indexOf('--profile'), profile=at<0||require.main!==module?null:fs.readFileSync(process.argv[at+1],'utf8');
const {round,max,min,hypot,abs,ceil}=Math;
const joints=['pelvis','head','chest','kneeL','kneeR','footL','footR','toeL','toeR','handL','handR'];
const distance=(p,q)=>hypot(...p.map((v,i)=>v-q[i]));
const scenes=[
  ['curry','set',{control:true}],['curry','front',{slow:true,control:true}],
  ['curry','back',{still:true,control:true}],['harden','left',{still:true,control:true}],
  ['curry','front'],['sga','front'],['luka','front'],['shaq','front'],
  ['durant','back'],['iverson','back'],['curry','right'],['curry','left'],
  ['harden','right'],['harden','left'],['curry','right',{edge:true,control:true}],
  ['curry','front',{run:true}],['durant','back',{jump:true}],['harden','left',{jump:true}],
  ['kyrie','contact'],['kyrie','contact',{foul:true}],
  ['curry','front',{wall:true,control:true}],['curry','right',{reverse:true,control:true}],
  ['curry','front',{error:0}],['curry','right',{hold:true}],['curry','front',{fga:3}],
  ['curry','set',{range:8.8}],['curry','set',{range:7.7,control:true}]
];

function load(old) {
  const read=fs.readFileSync;
  try {
    if(old) fs.readFileSync=function(file,...args) {
      const name=path.basename(file);
      if(!['game.js','render.js'].includes(name)) return read.call(this,file,...args);
      return require('node:child_process').execFileSync('git',['show','9e3f808:js/'+name],{cwd:__dirname,encoding:'utf8',maxBuffer:8e6});
    };
    const PH=loadVersion();
    if(profile) PH.TUNE.load(JSON.parse(profile));
    return PH;
  } finally {fs.readFileSync=read;}
}

// 沿用 jump-foul-contact 的欧文对布克。始终打开判罚采样，两个种子分别覆盖碰臂未吹和吹罚。
function contact(PH,foul) {
  const {T3,game}=PH,{G}=game;
  T3.stop(); game.seed(foul?87192:13);
  const slots=['kyrie','tatum','queta','edwards','booker','gobert'].map(arch=>({arch,role:'human'}));
  T3.start({slots,local:0,replay:false,target:999,fouls:true});
  Object.assign(T3.T,{acquired:9,nextPick:Infinity,defTeam:1,switchAt:Infinity});
  Object.assign(G,{time:10,phase:'live',intro:null,off:0,needClear:false,shotClock:18,clearOk:null,tape:null,chk:null,illId:-1,foulDrought:0});
  const [p,,,,d]=G.players;
  for(const q of G.players) Object.assign(q,{x:q.id%2?6:-6,y:3+2*Math.floor(q.id/2),hasBall:p===q,stam:100,
    action:null,vx:0,vy:0,vz:0,z:0,speed:0,stun:0,cd:0,stance:false});
  Object.assign(p,{x:0,y:PH.render.HOOP.y-7.1,face:Math.PI/2,gotT:8});
  Object.assign(d,{x:-.05,y:p.y+.9,face:Math.atan2(-.9,.05),stance:true});
  Object.assign(G.ball,{state:'held',holder:p.id,lastTouch:p.id,x:0,y:p.y,z:1.05,dead:false});
  return p;
}

function play(PH,hz,key,dir,opt={}) {
  const {game,T3}=PH,{G}=game, dt=1/hz,z=game.t5.zeroInp();
  const group=[key,dir,...Object.entries(opt).map(([k,v])=>v===true?k:k+v)].join('/'),label=group+'/'+hz;
  const dx=dir==='right'?1:dir==='left'?-1:0,dy=dir==='back'||dir==='contact'?-1:dir==='front'?1:0;
  const hit=dir==='contact',commands=[],prior=[],frames=[];
  let p;
  if(hit) p=contact(PH,opt.foul);
  else {
    const setup=stage(PH,key,{dt,gap:5,angle:0});
    p=setup.p; setup.d.x=dx?-dx*5:5;
    const approach=opt.reverse?-dx:dx;
    if(opt.wall) Object.assign(setup.d,{x:0,y:6.94,stun:2.4});
    const range=opt.range??(dx||!dy||opt.still?6.4:dy<0?4.3:9.7);
    Object.assign(p,{x:opt.still?0:approach*(opt.edge?2.55:-2.1),y:PH.render.HOOP.y-range});
    Object.assign(G.ball,game.t5.catchPt(p));
    if(opt.fga!=null) G.stats[p.id].fga=opt.fga;
    if(!opt.still && (dx||dy)) for(let i=0;i<round((opt.slow ? .1 : .5)*hz);i++) {
      const input={mx:approach,my:dy,sprint:!opt.slow};
      setup.tick(false,0,input);
      commands.push(input);
    }
  }
  const entry=p.speed,delay=round(.13*hz);
  let a,release,air=false,pre;
  for(let n=0;n<3.6*hz;n++) {
    const a1=opt.jump && frames.length===delay || !a || !a.released && (opt.hold || a.t+(hit?1.5:1)*dt<a.ideal+(hit?0:opt.error??.14));
    const mx=opt.run && frames.length>=delay?-1:!a?dx:0, my=!a&&!hit&&dy<0?dy:0;
    const defend=hit&&!!a&&!a.released&&a.ideal-a.t<.10;
    commands.push([mx,my,!!a1,defend]);
    const input={0:{...z,mx,my,a1:!!a1}};
    if(hit) input[4]={...z,a1:defend,a3:!defend};
    T3.tick(dt,input);
    if(!a && p.action?.type==='shot') a=p.action;
    const b=G.ball,physics=[p.x,p.y,p.z,p.vx,p.vy,p.vz,b.x,b.y,b.z,b.vx,b.vy,b.vz,b.state];
    if(a?.released && !release) {
      const {contest,prob,green,gw,made}=G.lastShot;
      release={n,v:a.v,ideal:a.ideal,jT:a.jT,relT:a.relT,contest,prob,green,gw,made,foul:!!a.shootingFoul};
    }
    if(a && p.z>0) air=true;
    if(!air || !frames.length && p.z>0) {
      prior.push(physics);
      if(air && p.vz<0) pre=PH.dishRig(p);
      continue;
    }
    const k=PH.dishRig(p),saved=G.rec.at(-1),body=p.col.body;
    const floor=.06*(1+(body.height*p.h/body.baseHeight/1.95-1)*1.55);
    const feet=['L','R'].map(s=>{
      const shoe=k['foot'+s],toe=k['toe'+s];
      return {sole:(min(shoe[2],toe[2])-floor)*1000,pos:toe.slice(0,2)};
    });
    frames.push({root:[p.x,p.y],feet,physics,points:joints.map(n=>[...k[n]]),bend:bend(k),anim:p.anim,phase:G.phase,
      pos:p.z,reb:!!p.action?.reb,saved:saved?.t===G.time && saved.p[p.id]});
    if(frames.length>ceil((opt.run||opt.jump ? .58 : 1.5)*hz)) break;
  }
  assert(release && frames.length>hz*.5,label+' 未完成跳投');
  if(hit) assert(a.shotTouches?.[4]?.side && !!a.shootingFoul===!!opt.foul,label+' 未复现碰臂判罚');
  // 待动作走完后，用真实录像帧两次还原，查出引用被改写或依赖当前比赛动作的情况。
  for(const f of frames) {
    assert(f.saved,label+' 没有录像帧');
    for(let pass=0;pass<2;pass++) {
      const k=PH.dishRig(f.saved);
      joints.forEach((j,i)=>assert(distance(f.points[i],k[j])<1e-8,label+' 回放关节偏离 '+j));
    }
  }
  const follow=frames[0].saved.pose.shotLand?.follow;
  const m=measure(frames,hz,dx,dir==='set'?1:dy,bend(pre));
  if(opt.jump) assert(frames[delay].pos>0 && frames[delay].reb,label+' 按下争板时未立即起跳');
  if(opt.run) assert(frames[delay+ceil(.2*hz)].anim==='run',label+' 接跑未接管');
  if(opt.jump||opt.run) assert(frames.slice(delay+ceil(.20*hz)).every(f=>!f.saved.pose.shotLand),label+' 接管后有后摇残留');
  const state={commands,prior,release};
  if(opt.control) state.after=frames.map(f=>f.physics);
  return {label,group,key,dir,opt,hz,delay,entry,follow,m,state};
}

// 由实绘大腿和小腿夹角得屈膝角，完全伸直为 0 度。
function bend(k) {
  return ['L','R'].map(s=>{
    const hip=k['hip'+s],knee=k['knee'+s],foot=k['foot'+s];
    const a=distance(hip,knee),b=distance(knee,foot);
    return Math.acos(min(1,max(-1,(distance(hip,foot)**2-a*a-b*b)/(2*a*b))))*180/Math.PI;
  });
}
function measure(frames,hz,dx,dy,pre) {
  // 罚球站位重置及收步完成后的庆祝不计入后摇，但仍要能回放。
  const stop=frames.findIndex(f=>f.phase==='ft' || f.anim==='win' && !f.saved.pose.shotLand);
  if(stop>=0) frames=frames.slice(0,stop);
  const start=frames[0],last=frames.at(-1),relative=f=>f.root.map((v,i)=>v-start.root[i]);
  const along=v=>(dx*v[0]+dy*v[1])*1000;
  const path=frames.map(f=>along(relative(f)));
  const steps=[];
  for(const i of [0,1]) {
    let lift=-1;
    for(const [j,f] of frames.entries()) {
      const shoe=f.feet[i];
      if(shoe.sole>12 && lift<0) lift=j;
      if(shoe.sole>6 || lift<0) continue;
      const from=frames[max(0,lift-1)].feet[i].pos;
      const travel=along(shoe.pos.map((v,k)=>v-from[k]));
      steps.push({i,lift,down:j,travel});
      lift=-1;
    }
  }
  steps.sort((a,b)=>a.lift-b.lift);
  const peak=max(...path),advance=along(relative(last));
  const turn=max(...frames.map(f=>abs(relative(f)[0]*dy-relative(f)[1]*dx)*1000));
  const lastLand=frames.findLastIndex(f=>f.saved.pose.shotLand);
  const delta=(f,g)=>max(...f.bend.map((v,i)=>abs(v-g[i])));
  const impact=max(...frames.slice(0,ceil(.1*hz)+1).map((f,j)=>delta(f,j?frames[j-1].bend:pre)));
  const flex=max(...frames.slice(1).map((f,j)=>delta(f,frames[j].bend)))*hz/60;
  const snap=max(...frames.slice(1).map((f,i)=>distance(f.root,frames[i].root)*1000*hz/60));
  const air=max(...frames.map(f=>min(...f.feet.map(s=>s.sole))));
  const low=min(...frames.map(f=>f.points[0][2]*1000));
  const support=min(...frames.flatMap(f=>f.points.slice(-2).map(h=>h[2]*1000)));
  const speed=(...ids)=>max(...frames.slice(1).map((f,i)=>max(...ids.map(j=>distance(f.points[j],frames[i].points[j])))*1000*hz/60));
  const skid=max(...frames.slice(1).flatMap((f,i)=>f.feet.map((s,j)=>{
    const p=frames[i].feet[j];
    return max(p.sole,s.sole)<6?distance(p.pos,s.pos)*1000*hz/60:0;
  })));
  return {advance,peak,turn,ms:1000*lastLand/hz,snap,air,low,support,steps,skid,impact,flex,
    hip:speed(0),head:speed(1),knee:speed(3,4),foot:speed(5,6),hand:speed(9,10),
    endX:last.root[0],endY:last.root[1],end:last.anim,phase:last.phase};
}

// 无人操作时，用固定落点隔离篮板半径。前移约一米后，不能原地吸入原本够不到的球。
// 固定球位发生在完整比赛轨迹及回放采样之后，避免影响原出手或干预命中判定。
function checkBoard(PH,row) {
  const {hz,label,m}=row,{G,t5}=PH.game,p=G.players[0],b=G.ball;
  assert(G.phase==='live' && !p.hasBall && m.advance>760,label+' 篮板场景缺少足够位移');
  Object.assign(b,{state:'loose',wasShot:true,dead:false,noPick:0,holder:-1,vx:0,vy:0,vz:0,shot:null,
    x:p.x,y:p.y-m.advance/1000+1.12,z:.9});
  const tick=my=>PH.T3.tick(1/hz,{0:{...t5.zeroInp(),my}});
  for(let i=0;i<.1*hz;i++) {
    tick(0);
    assert.equal(b.holder,-1,label+' 自动收步扩大了捡球范围');
  }
  for(let i=0;i<.55*hz && !p.hasBall;i++) tick(i<.17*hz ? .55 : 0);
  assert.equal(b.holder,p.id,label+' 主动前移后仍未拿到篮板');
  tick(0);
  assert(!p.followOffset,label+' 拿球后还保留收步距离');
}

function run(PH,current=false) {
  const rows=[];
  for(const hz of [30,60,120]) for(const args of scenes) {
    const row=play(PH,hz,...args);
    if(current && row.group==='curry/front') checkBoard(PH,row);
    rows.push(row);
  }
  for(let i=1;i<7;i++) if(i!==3) rows.push(play(PH,60,'curry','front',{fga:i}));
  const repeat=play(PH,60,'curry','front',{fga:3});
  assert.deepEqual(repeat,rows.find(r=>r.group===repeat.group && r.hz===60),'相同出手序号重复跑动发生变化');
  return rows;
}
function show(r) {
  const {label,follow,m,hz,entry}=r;
  const steps=m.steps.map(s=>(s.i?'R':'L')+round(s.travel)+'@'+round(s.down*1000/hz));
  const data=Object.fromEntries(Object.entries(m).filter(([k])=>k!=='steps').map(([k,v])=>[k,typeof v==='number'?round(v*100)/100:v]));
  console.log(label,entry.toFixed(2),follow||'-',JSON.stringify(data),steps.join(' '));
}
function check(rows) {
  for(const r of rows) {
    const {opt,m,label,dir,hz,follow}=r,detail=label+' '+JSON.stringify(m);
    const lateral=dir==='right'||dir==='left';
    assert(Object.values(m).every(v=>typeof v!=='number'||Number.isFinite(v)),detail);
    assert(m.impact<({30:24,60:15,120:10})[hz],'触地前后膝角突变 '+detail);
    if(opt.control) {
      assert(!follow && m.peak<125,'低速、反推或受阻时误触发 '+detail);
      if(opt.edge) assert(m.endX<=7.36,'侧漂越界 '+detail);
      continue;
    }
    assert(follow,label+' 缺少惯性动作');
    if(opt.run||opt.jump) {
      assert(m.ms<=1000*r.delay/hz+160,'动作未及时交还控制 '+detail);
      if(opt.run) assert(m.endX<-1 && m.peak<200,'推杆接跑受阻 '+detail);
      else assert(m.head<340 && m.knee<310 && m.foot<270 && m.hand<850,'追板接管关节跳变 '+detail);
      continue;
    }
    assert(m.peak-m.advance<35 && m.advance>360 && m.advance<1100 && m.turn<65,'收步方向或场地位移异常 '+detail);
    assert(m.air<10 && m.skid<45 && m.snap<50,'支撑脚离地或贴地滑移 '+detail);
    assert(m.flex<35 && m.hip<125 && m.head<160 && m.knee<130 && m.foot<145 && m.hand<440,'关节跳变 '+detail);
    if(dir==='contact') {
      if(opt.foul) assert(follow==='fall' && m.low<220 && m.support<95 && m.ms>780,'未下沉撑地 '+detail);
      else assert(follow==='stagger' && m.low>270 && m.low<550 && m.ms>550,'碰臂后失衡程度异常 '+detail);
      continue;
    }
    assert((follow==='step'||follow==='stride') && m.low>550 && m.ms>=500 && m.ms<=930,'无接触时失衡 '+detail);
    // 一大步也有后脚收拢。连续跨步时纵向三枚脚印，横向由外脚先开再并，左右各两枚。
    const marks=m.steps.filter(s=>s.travel>130);
    assert(marks.length===(follow==='step'?2:lateral?4:3),'脚印数不符 '+detail);
    if(lateral) assert(marks[0].i===Number(dir==='right'),'横漂内侧脚抢先 '+detail);
    assert(marks.every((s,i)=>!i || s.i!==marks[i-1].i && s.lift>=marks[i-1].down),'双脚未交替承重 '+detail);
    for(const side of [0,1]) {
      const total=marks.filter(s=>s.i===side).reduce((a,s)=>a+s.travel,0);
      assert(total>.65*m.advance && total<1.25*m.advance,'脚印和身体脱节 '+detail);
    }
  }
  for(const hz of [30,60,120]) {
    const get=group=>rows.find(r=>r.hz===hz && r.group===group);
    for(const key of ['curry','harden']) {
      const a=get(key+'/left'),b=get(key+'/right');
      assert(a.follow===b.follow && abs(a.m.advance-b.m.advance)<40,key+' 左右镜像不一致');
    }
    const light=get('curry/front'),heavy=get('shaq/front');
    assert(abs(light.m.ms-heavy.m.ms)>40 || abs(light.m.advance-heavy.m.advance)>100,'不同球员的步幅和节奏缺少差异');
  }
  const sequence=rows.filter(r=>r.hz===60 && (r.group==='curry/front' || r.group.startsWith('curry/front/fga')));
  assert(new Set(sequence.map(r=>r.follow)).size>=2,'多次出手没有出现单步和连续跨步的变化');
}
module.exports={contact};
if(require.main===module) {
  const now=run(load(),true);
  if(report) now.forEach(show);
  check(now);
  if(compare) {
    const old=run(load(true));
    now.forEach((r,i)=>assert.deepEqual(r.state,old[i].state,r.label+' 输入、离手或物理轨迹与 9e3f808 不一致'));
  }
  console.log('3V3 后摇与回放通过',now.length,'次');
}
