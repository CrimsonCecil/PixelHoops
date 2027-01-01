// node qa/jumper-rhythm.cjs [--compare] [--report] [--forms] [--timing] [--base=79aeda3]。用真实 3V3 输入和画面最终骨架量下肢，不把动作字段当结果。
'use strict';
const assert = require('node:assert/strict');
const shots = require('./new-shots.cjs'), moving = require('./expand-moving.cjs');
const report = process.argv.includes('--report'), compare = process.argv.includes('--compare');
const rev=process.argv.find(s=>s.startsWith('--base='))?.slice(7)??'79aeda3';
assert(/^[0-9a-f]{7,40}$/i.test(rev),'--base 需要 Git 提交哈希');
const {min,max,abs,round} = Math;
const sides=['L','R'];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const samples = [
  ...['curry','sga','harden','durant','giannis','shaq','wemby'].map(key=>[key,'set']),
  ['curry','stride'], ['sga','stride'], ['jokic','bow'], ['klay','crown'], ['harden','sweep'],
  ['durant','fade'], ['curry','drift'], ['durant','stepback']
];

// 与同一套输入下的旧动作对照，只换两份实现。普通验收不依赖 Git 历史。
function baseline() {
  const fs=require('node:fs'), path=require('node:path'), {execFileSync}=require('node:child_process');
  const read=fs.readFileSync;
  try {
    fs.readFileSync=function(file,...args) {
      const name=path.basename(file);
      if(!['game.js','render.js'].includes(name)) return read.call(this,file,...args);
      return execFileSync('git',['show',rev+':js/'+name],{cwd:__dirname,encoding:'utf8',maxBuffer:8e6});
    };
    return shots.loadVersion();
  } finally {fs.readFileSync=read;}
}

// 每边分别求屈膝角，伸直为 0°。距离按绘制时的身高比例归一化为毫米。
function measure(p,k) {
  const body=p.col.body, scale=1+(body.height*p.h/body.baseHeight/1.95-1)*1.55, mm=1000/scale;
  const bend=sides.map(s=>{
    const hip=k['hip'+s], knee=k['knee'+s], shoe=k['foot'+s], a=dist(hip,knee), b=dist(knee,shoe);
    return Math.acos(min(1,max(-1,(dist(hip,shoe)**2-a*a-b*b)/(2*a*b))))*180/Math.PI;
  });
  const foot=sides.map(s=>{
    const f=k['foot'+s];
    return [(f[0]-p.x)*mm,(f[1]-p.y)*mm,(f[2]-p.z)*mm];
  });
  const toe=sides.map(s=>k['toe'+s].map((v,i)=>v*mm-(i===2?60:0)));
  const sole=min(k.footL[2],k.footR[2],k.toeL[2],k.toeR[2])*mm-60;
  return {z:p.z*mm, hip:k.pelvis[2]*mm, head:k.head[2]*mm, trunk:dist(k.pelvis,k.chest)*mm, sole, bend, foot, toe};
}

function trial(PH,key,kind,hz,error=0) {
  const label=[key,kind,hz].join('/')+(error?'/guard'+(error<0?'-':'+')+'75ms':''), rows=[], held=[];
  let result, player;
  function take({a,p,k,G}) {
    if(!a) return;
    player=p;
    if(!a.released && p.hasBall) {
      const ball=[G.ball.x,G.ball.y,G.ball.z], guide=a.lefty?k.handR:k.handL;
      if(!p.pose.shotGather) assert(dist(k.head,ball)>.21 && dist(k.head,guide)>.165,label+' 球与头部净空');
    }
    if(!report && p.pose.shotPhase!=null) assert(compareReplay(PH,p,k),label+' 回放骨架不一致');
    rows.push(measure(p,k));
    const b=G.ball;
    if(compare && !a.released && p.hasBall)
      held.push({frame:rows.length,ball:[b.x,b.y,b.z],left:[...k.handL],right:[...k.handR]});
    if(a.released && !result) {
      const {contest,prob,made,green,gw}=G.lastShot;
      result={jT:a.jT,ideal:a.ideal,relT:a.relT,gw,contest,prob,made,green,
        ball:[b.x,b.y,b.z],velocity:[b.vx,b.vy,b.vz]};
    }
  }
  if(['fade','drift','stepback'].includes(kind)) {
    // 小跳可能在原来的 170 ms 采样期内落地。离手即回中，接跑或追板按下方的指定时刻输入。
    const {a}=moving.play(PH,key,kind,0,hz,take,true);
    assert.equal(a.v,kind,label);
    // 移动投原场景在离手后约 170 ms 结束，继续跑到收步，包含 shoot 切回 run 的第一帧。
    for(let i=0;i<hz;i++) {
      PH.T3.tick(1/hz,{0:PH.game.t5.zeroInp()});
      rows.push(measure(player,PH.dishRig(player)));
    }
  } else {
    const {a}=shots.play(PH,kind==='set'?'stride':kind,{key,hz,run:kind==='stride'||kind==='bow',guard:!!error,error,follow:1.13-min(error,0)},take);
    if(kind==='set') assert.equal(a.v,'set',label);
    else assert.equal(a.shotVariant,kind,label);
  }
  const t=rows.findIndex(f=>f.z>0), l=rows.findIndex((f,i)=>i>t && f.z===0);
  assert(result && t>0 && l>t && rows.length-l>=.44*hz,label+' 未完成离手与落地');
  if(error) assert(result.contest>0 && !result.green && (result.relT-result.ideal)*error>0,label+' 未触发贴防下的早放或晚放');
  const plant=rows.slice(Math.floor(t*.32),t), last=plant.at(-1);
  const low=plant.reduce((a,b)=>a.hip<b.hip?a:b);
  // 小跳可能全程低于 250 mm。覆盖整个腾空段，剔除起落的过渡帧。
  const airborne=rows.slice(t,l), threshold=min(250,max(...airborne.map(f=>f.z))*.45);
  const air=airborne.filter(f=>f.z>threshold);
  const settle=rows.slice(l,l+Math.ceil(.44*hz)), impact=settle.slice(0,Math.ceil(.14*hz));
  const flex=f=>(f.bend[0]+f.bend[1])/2;
  const step=(start,end,diff)=>max(...rows.slice(start,end).map((f,j)=>max(...[0,1].map(i=>diff(f,rows[start+j-1],i)))));
  const angle=(a,b,i)=>abs(a.bend[i]-b.bend[i]), slide=(a,b,i)=>dist(a.foot[i],b.foot[i]);
  // 只计空中两侧都有伸展的屈膝峰。单调收腿或为着地渐屈不会被当成再蹬一次。
  const cycle=max(...[0,1].map(i=>{
    const v=air.map(f=>f.bend[i]);
    return max(...v.map((x,j)=>x-max(min(...v.slice(0,j+1)),min(...v.slice(j)))));
  }));
  // 收步初段另查贴地滑动。仅计两端鞋尖都在地面 1 cm 内的位移，按每 1/60 s 换算，包含正常制动移步。
  const skid60=step(1,t,(a,b,i)=>{
    const x=a.toe[i], y=b.toe[i];
    if(max(abs(x[2]),abs(y[2]))>=10) return 0;
    return Math.hypot(x[0]-y[0],x[1]-y[1])*hz/60;
  });
  // 脚踝相对鞋尖的高度用于读抬跟。定点投末段漂移按场地坐标直接计算。
  const push=rows.slice(Math.floor(t*.55),t);
  const heel=max(...last.toe.map((v,i)=>abs(v[2])<10 ? last.foot[i][2]-60-v[2] : 0));
  const drift=max(...push.flatMap(f=>f.toe.map(([x,y],i)=>Math.hypot(x-push[0].toe[i][0],y-push[0].toe[i][1]))));
  // 脚位按相对于球员的坐标量，去掉正常前冲和垂直位移。触地前后各 100 ms，三档帧率都能整帧采样。
  const start=max(1,t-1), span=round(.10*hz), drop=l-span+1, end=l+span+1;
  // 躯干长度取髋胸三维距离，排除单纯前倾。检查髋开始蹬伸后，头是否仍明显下沉。
  const shot=rows.slice(0,l), lengths=shot.map(f=>f.trunk);
  const apex=shot.reduce((a,b)=>a.z>b.z?a:b);
  const m={
    trunk:max(...lengths)-min(...lengths), headRise:last.head-low.head,
    headPop:max(...shot.slice(shot.indexOf(apex)).map(f=>f.head))-apex.head,
    depth:rows[0].hip-low.hip, rise:last.hip-low.hip, drive:flex(low)-flex(last), heel, drift, skid60,
    support:max(...plant.map(f=>abs(f.sole))), launch:step(start,t+Math.ceil(.09*hz),angle), cycle,
    impact:step(drop,end,angle), snap:step(drop,end,slide),
    absorb:rows[l].hip-min(...impact.map(f=>f.hip)), rebound:max(...settle.map(f=>f.sole))
  };
  assert(Object.values(m).every(Number.isFinite),label+' 非有限骨架');
  return {key,kind,hz,label,result,held,m};
}

// 回放不提供原始动作或竖直速度，验证关键点只依赖帧内保存的数据。
function compareReplay(PH,p,k) {
  const restored=PH.dishRig({...p,action:null,vz:undefined,pose:{...p.pose}});
  return ['pelvis','chest','head','kneeL','kneeR','footL','footR','toeL','toeR','handL','handR']
    .every(n=>dist(k[n],restored[n])<1e-8);
}

function check({label,kind,hz,m}) {
  const info=label+' '+JSON.stringify(pretty(m));
  if(kind==='set') {
    assert(m.depth>20,'定点投先压低髋部 '+info);
    assert(m.drift<15,'定点投末段鞋尖滑移 '+info);
  }
  // 接球、后撤可在低位进入投篮，不强求再压一次。30 Hz 的最后一帧支撑可能早了近 33 ms。
  assert(m.rise>=20 && m.drive>=5,'双脚离地前已蹬伸 '+info);
  assert(m.headRise>15 && m.headPop<15,'躯干随蹬伸上升，顶点后不二次上冲 '+info);
  assert(m.trunk<(kind==='stepback'?125:90),'胸髋距离变化过大 '+info);
  if(kind==='stride' || kind==='bow') assert(m.skid60<65,'急停入步贴地拖鞋 '+info);
  assert(m.support<10 && m.heel>=(hz===30?5:10) && m.heel<50,'蹬地前脚尖支撑和抬跟 '+info);
  assert(m.launch<({30:30,60:18,120:12})[hz],'起跳膝角跳变 '+info);
  assert(m.cycle<12,'空中二次屈伸 '+info);
  assert(m.impact<({30:24,60:15,120:10})[hz],'落地膝角跳变 '+info);
  assert(m.snap<({30:120,60:70,120:40})[hz],'落地脚位跳变 '+info);
  assert(m.absorb>20 && m.rebound<15,'触地后的缓冲和回弹 '+info);
}
const pretty=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,round(v*10)/10]));
function run(PH) {
  const profile=process.argv.indexOf('--profile');
  if(profile>=0) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[profile+1],'utf8')));
  const rows=[];
  for(const hz of [30,60,120]) for(const [key,kind] of samples) rows.push(trial(PH,key,kind,hz));
  if(process.argv.includes('--forms')) {
    const cards=Object.values(PH.game.ARCH), forms=Object.keys(PH.game.SF);
    for(const form of forms) {
      const card=cards.find(a=>a.form===form);
      assert(card,form+' 缺少实际使用者');
      rows.push(trial(PH,card.key,'set',60));
    }
    console.log('基础投篮包逐套定点样本',forms.length);
  }
  if(process.argv.includes('--timing')) {
    // 让同一动作实际偏早或偏晚离手，覆盖被干扰、未绿和打铁，不依赖固定的离手到落地间隔。
    const guarded=samples.filter(([key,kind])=>kind==='set' ? ['curry','sga','giannis','wemby'].includes(key) : ['stride','bow','crown','sweep'].includes(kind));
    for(const [key,kind] of guarded) for(const hz of [30,60,120]) for(const e of [-.075,.075])
      rows.push(trial(PH,key,kind,hz,e));
    console.log('贴防提前和延后 75 ms 出手样本',guarded.length*6);
  }
  const keys=Object.keys(rows[0].m);
  if(report) {
    for(const r of rows) console.log(r.label,JSON.stringify(pretty(r.m)));
    console.log('分组极值（膝角为 °，距离按身高归一为 mm，skid60 为 mm/60Hz 帧）');
    for(const [group,kinds] of Object.entries({定点:['set'],急停:['stride','bow'],接球:['crown','sweep'],移动:['fade','drift','stepback']})) {
      const groupRows=rows.filter(r=>kinds.includes(r.kind));
      console.log(group,groupRows.length,'次');
      for(const k of keys) {
        const sorted=[...groupRows].sort((a,b)=>a.m[k]-b.m[k]);
        const tag=r=>r.m[k].toFixed(1)+' '+r.label;
        console.log(' ',k,tag(sorted[0]),'~',tag(sorted.at(-1)));
      }
    }
  }
  const extremes=Object.fromEntries(keys.map(k=>{
    const dir=['depth','rise','drive','absorb','heel','headRise'].includes(k)?min:max;
    const standing=['depth','rise','drive','heel','drift','support','headRise'].includes(k);
    const values=rows.filter(r=>!standing || r.kind==='set').map(r=>r.m[k]);
    return [k,dir(...values)];
  }));
  console.log(rows.length+' shots（depth/rise/drive/heel/drift/support/headRise 仅定点，其余全组）',pretty(extremes));
  return rows;
}
if(compare) console.log('基线',rev);
const before=compare && run(baseline());
if(compare) console.log('当前版本');
const after=run(shots.loadVersion());
if(compare) {
  after.forEach((row,i)=>{
    assert.equal(row.label,before[i].label);
    const ref=before[i];
    assert(row.held.length>0,row.label+' 缺少持球样本');
    assert.equal(row.held.length,ref.held.length,row.label+' 持球帧数改变');
    for(const [j,f] of row.held.entries())
      assert.deepEqual(f,ref.held[j],row.label+' 第 '+f.frame+' 帧持球球心或手位改变');
    assert.deepEqual(row.result,ref.result,row.label+' 计时、绿窗、干扰、结果或离手球位置与球速改变');
  });
  console.log('与',rev,'逐项一致',after.length,'对，持球',after.reduce((n,r)=>n+r.held.length,0),'帧');
}
if(!report) {
  after.forEach(check);
  console.log('PASS',after.length,'次实战跳投，30/60/120 Hz，地面发力、空中屈伸、落地缓冲');
}
