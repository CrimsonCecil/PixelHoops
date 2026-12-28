// 3V3 追身封盖。在已清球的攻筐起点重置一次场上几何，之后只按普通游戏输入推进。
// node qa/chase-drill.cjs [--root DIR] [--profile FILE] [--samples 8] [--out FILE]
// --observe 仅用于记录旧版本，保留动作、计分和罚球一致性检查，跳过跨场景验收。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const opt=(k,d)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:d;
const root=path.resolve(opt('--root',path.join(__dirname,'..'))),file=k=>path.join(root,'js',k+'.js');
global.window=global;
let seed=1;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
const store=new Map();
global.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
for(const n of ['tune','ptype','render','roster','measurements','r5','r2k','game','b5','team3','brain3'])require(file(n));
const {game:gm,T3}=PH,{G,t5:A}=gm,{T}=T3,H=A.HOOP;
const profile=opt('--profile'); if(profile) PH.TUNE.load(JSON.parse(fs.readFileSync(profile,'utf8')));
const round=v=>Math.round(v*1000)/1000;
function trial({key='lebron',sh='curry',side=1,depth=2.95,lag=.8,lat=1.4,speed=6.4,pace=4.1,press=4,delay=null,sd=82131,trace=false,wings=['holiday','jjj']}={}){
  T3.stop(); gm.seed(seed=sd);
  const slots=[sh,'klay','markkanen',key,...wings].map((arch,i)=>({arch,role:i===3&&delay===null?'cpu':'human'}));
  T3.start({slots,clock:24,brain:true,target:21,replay:false}); A.checkStep(2);
  Object.assign(G,{time:30,phase:'live',off:0,score:[2,2],shotClock:14,tape:null,chk:null,intro:null,banner:null,needClear:false,clearOk:null});
  const P=G.players,h=P[0],d=P[3],marks=new Map();
  const fx=-.28*side,fy=Math.sqrt(1-fx*fx),x=H.x-depth*fx,y=H.y-depth*fy;
  const at=[[x,y,fx*pace,fy*pace],[-6.5*side,9],[6.5*side,9],[x-lag*fx+side*lat*fy,y-lag*fy-side*lat*fx,fx*speed,fy*speed],[-5.5*side,9],[5.5*side,9]];
  P.forEach((p,i)=>{
    const [x,y,vx=0,vy=0]=at[i],opp=P[(i+3)%6];
    Object.assign(p,{x,y,vx,vy,speed:Math.hypot(vx,vy),stam:82,stun:0,cd:0,z:0,vz:0,action:null,hasBall:false,
      opp,post:false,prev:A.zeroInp(),dribDead:false,gather:false,cutUntil:0,screen3:false,off:false,face:Math.atan2(fy,fx)});
    if(i===3&&lag<0)p.face=Math.atan2(h.y-p.y,h.x-p.x);
    if(i>=3)marks.set(p,opp);
  });
  assert.equal(h.arch.key,sh);assert.equal(d.arch.key,key);
  assert(T.brain);assert.equal(d.ctrl==='cpu',delay===null);
  Object.assign(G.ball,{x:h.x,y:h.y,z:1,state:'loose',holder:-1,dead:false,wasShot:false});
  A.pickup(h); G.needClear=false;
  Object.assign(T,{marks,acquired:30,defTeam:1,nextPass:29.7,nextPick:29.5,cover:null,swap:null,lastPass:null,
    pass:null,request:null,passQueue:null,handoff:null,pick:null,manualRoll:null,guardFrames:[],screenMarks:new Map()});
  Object.assign(h,{gotT:30,catchDribbled:true,gaUsed:true,gather:false,dribDead:false});
  gm.seed(seed=sd);
  const row={key,sh,side,sd,lag,lat,speed,pace,depth,press,delay};
  let shot,attempt;
  for(let f=1;f<=150;f++){
    const hold=f>=press&&(!attempt||attempt.inSteps||attempt.t+1e-8<attempt.ideal);
    const ins={0:{...A.zeroInp(),mx:fx,my:fy,sprint:f<press,a1:hold}};
    if(delay!==null) ins[3]={...A.zeroInp(),mx:fx,my:fy,sprint:true,a1:f===delay};
    const ball=G.ball,s=ball.shot,late=s&&s.t>=s.T;
    if(late&&!row.rim){row.rim=f-1;row.bank=s.mk?.ty==='bank';}
    if(trace&&s) console.log('shot',f,round(s.t),round(s.T),s.mk?.ty,s.mk?.i,round(ball.z),round(ball.vz));
    T3.tick(1/60,ins);
    const a=h.action,b=d.action;
    const gap=round(Math.hypot(d.x-h.x,d.y-h.y)),lead=round((d.x-h.x)*fx+(d.y-h.y)*fy);
    if(trace&&f<70) console.log(f,a?.type,a?.v,round(h.z),round(h.y),round(d.y),gap,lead,b?.type,round(d.z),b?.rel,b?.bst,G.ball.state,G.phase);
    if(!attempt&&a&&['layup','shot','dunk'].includes(a.type)){
      attempt=a;Object.assign(row,{action:a.type,variant:a.v,start:f,startGap:gap});
    }
    if(attempt&&!attempt.inSteps&&h.z>.01&&!row.air) row.air=f;
    if(b?.type==='block'&&!row.jump)Object.assign(row,{jump:f,reb:!!b.reb,jumpGap:gap,jumpLead:lead,rel:round(b.rel)});
    if(attempt?.blockRolls?.[3]&&!row.touch)Object.assign(row,{touch:f,touchLead:lead,touchGap:gap,lateTouch:!!late});
    if(attempt?.foulContact===d.id&&!attempt.thru&&(attempt.cAir||attempt.cHit))row.bodyAt??=f;
    const hit=attempt?.shotTouches?.[d.id];
    // 同次出手第一次触到举球手臂时留下的证据，先碰球则不能改为打手。
    if(hit?.ball)row.ballFirst??=f;
    if(hit?.side&&Number.isFinite(hit.c))row.armAt??=f;
    if(attempt?.shootingFoul&&attempt.foulDef===d.id&&!row.whistle){
      row.whistle=f;
      row.contact=row.bodyAt?'body':row.armAt&&hit?.side?'arm':null;
    }
    if(G.lastShot?.who===0&&!shot){shot=G.lastShot;row.resolved=f;row.resolveGap=gap;}
    if(G.ball.state==='shot'&&!row.release)row.release=f;
    if(shot?.blocked){
      const label=G.floats.findLast(v=>v.pid===d.id&&v.prominent)?.text;
      Object.assign(row,{block:f,style:b?.bst,blockLead:lead,skill:!!b?.chase,ball:G.ball.state,
        pursuit:!!b?.pursuit,pin:!!b?.pinQ,label});
      break;
    }
    if(G.ft || shot&&G.ball.state!=='shot' || G.phase!=='live') break;
  }
  return {...row,made:G.score[0]>2,foul:G.stats[3].pf||0,ft:G.ft?.total||0,and:G.ft?.and||0,reason:shot?.reason,fg:G.stats[0].fga,blk:G.stats[3].blk,phase:G.phase};
}
module.exports={trial};

if(require.main===module){
  const count=Number(opt('--samples',8)),out=opt('--out'),observe=process.argv.includes('--observe');
  assert(Number.isInteger(count)&&count>0);
  const rows=[],summary={};
  // 追击点相对冲筐方向分解为落后距离 lag 与垂直侧距 lat。两队各两人守在翼侧，无人补位。
  const scenes=[
    ['close',{}],['trailing',{lag:1.3}],['far',{lag:3.7}],['slow',{speed:0}],
    ['inside',{lat:-1.4}],['body',{lag:.4,lat:.72}],
  ];
  for(const [scene,base] of scenes){
    for(const key of ['lebron','wemby','kgeorge']){
      for(const side of [-1,1])for(let i=0;i<count;i++){
        rows.push({scene,...trial({...base,key,side,sd:82131+971*i})});
      }
    }
  }
  // 正面迎击对照。相同球员、同一组左右侧和种子，不给防守人预置封盖动作。
  // 沿直线迎上去产生身体接触，侧移半步则可能在封盖时碰到举球手臂。
  // C1 手臂相交的落点比默认参数靠近半步，同时保留原来的三个迎击站位。
  for(const [scene,lag,lat,speed] of [['frontArm',-1.3,.11,-1.6],['front',-1.8,.05,-2.4],['swipe',-1.45,.48,-1.4],['crowd',-1.15,.35,-1.7]])
    for(const key of ['lebron','kgeorge','holiday'])for(const side of [-1,1])for(let i=0;i<count;i++)
      rows.push({scene,...trial({key,lag,lat,speed,side,sd:82131+971*i})});
  // 同人同速度仅换人控起跳按键帧，区分决策与物理。攻方第4帧按键，通常第30或35帧离手，外部参数会影响球员起步和步幅。
  for(const delay of [8,20,25,44])for(const side of [-1,1])for(let i=0;i<Math.min(count,3);i++)
    rows.push({scene:'key'+delay,...trial({key:'wemby',lag:1.8,lat:.72,delay,side,sd:82131+971*i})});
  for(const side of [-1,1])
    rows.push({scene:'bank',...trial({key:'wemby',lag:.8,lat:-1,side,delay:34,sd:82131})});
  for(const side of [-1,1])
    rows.push({scene:'bank',...trial({key:'wemby',lag:1.8,lat:-1,side,delay:39,sd:82131})});
  for(const x of rows){
    const v=summary[x.scene+'/'+x.key]??={n:0,jump:0,behind:0,touch:0,block:0,chase:0,L:0,R:0,late:0,made:0,foul:0,and1:0};
    // 已触板/筐后的误盖单列。技能标记、动画名和真实追防都不能代替触球和盖帽记账。
    x.valid=!!(x.block&&x.touch&&x.blk&&!x.lateTouch);
    x.trail=!!(x.valid&&!x.reb&&x.jumpLead<0&&x.rel<-.3);
    v.n++;v.jump+=!!x.jump&&!x.reb;v.behind+=x.jumpLead<0&&x.rel<-.3&&!x.reb;
    v.touch+=!!x.touch&&!x.lateTouch;v.block+=x.valid;v.chase+=x.trail;
    v[x.side===-1?'L':'R']+=x.trail;
    v.late+=!!x.block&&!!x.lateTouch;v.made+=x.made;v.foul+=x.foul;v.and1+=!!x.and;
  }
  const hashes=Object.fromEntries(['game','team3','brain3'].map(k=>[k,crypto.createHash('sha1').update(fs.readFileSync(file(k))).digest('hex')]));
  console.log(hashes);console.table(summary);
  if(out)fs.writeFileSync(out,JSON.stringify({hashes,profile,count,summary,rows},null,2)+'\n');
  for(const x of rows){
    const msg=JSON.stringify(x);
    assert.equal(x.action,'layup',msg);assert.equal(x.start,x.press,msg);
    assert(x.air&&x.resolved&&x.fg+x.foul>=1,msg);
    assert.equal(!!x.block,!!x.blk,msg);
    if(x.block)assert(x.touch&&x.jump&&x.jump<=x.touch&&x.touch===x.block&&!x.made&&!x.foul,msg);
    if(x.foul)assert(x.ft===(x.made?1:2)&&x.and===(x.made?2:0)&&x.fg===+x.made,msg);
  }
  if(observe)process.exit(0);
  for(const x of rows)if(x.pursuit){
    assert(x.jumpLead<0&&x.style==='chase'&&x.blk,'追身提示必须来自后方起跳并实记封盖 '+JSON.stringify(x));
    assert.equal(x.label,x.pin?'追身钉板':'追身大帽');
  }
  for(const x of rows)if(x.foul){
    assert(x.whistle&&x.contact&&x.whistle<=x.resolved,'投篮犯规须有该防守人的真实接触 '+JSON.stringify(x));
    if(x.contact==='arm')assert(x.armAt>=x.start&&x.armAt<=x.whistle&&!x.ballFirst,'仅允许本次出手且未先触球的击臂接触');
  }
  assert(rows.some(x=>x.scene==='bank'&&x.bank&&x.rim&&x.jump>x.release),'未覆盖离手后防守人跳起且随后碰板');
  assert(!rows.some(x=>x.lateTouch),'打板或触筐后不可追帽');
  assert(!rows.some(x=>x.scene==='far'&&x.block),'落后太远不可凭空盖帽');
  const s=(scene,k)=>summary[scene+'/'+k];
  const timed=Math.max(s('key20','wemby').chase,s('key25','wemby').chase);
  assert(timed>s('key8','wemby').chase&&timed>s('key44','wemby').chase,'起跳时机应有区别');
  if(count>=8){
    const front=rows.filter(x=>x.lag<0);
    assert(front.some(x=>x.bodyAt)&&front.some(x=>x.armAt),'正面防守必须覆盖身体和举球手臂接触');
    assert(front.some(x=>x.foul&&x.and)&&front.some(x=>x.foul&&!x.and),'正面防守须保留真实接触的两罚和加罚');
    const total=(k,metric)=>['close','trailing'].reduce((a,n)=>a+s(n,k)[metric],0);
    for(const k of ['wemby','lebron']){
      assert(total(k,'L')&&total(k,'R'),'两侧均应能追帽 '+k);
      assert(total(k,'chase')>total('kgeorge','chase'),'强追防需与普通后卫有区别 '+k);
    }
    assert(total('wemby','behind')>total('kgeorge','behind'),'文班不能与普通后卫共用低概率起跳');
    assert(rows.some(x=>x.foul&&x.and)&&rows.some(x=>x.foul&&!x.and),'必须保留投篮犯规与 2+1');
  }
}
