// node qa/weight-closeout.cjs [C1.json]。也可在测试页面运行 WeightCloseout.run(PH)。
(function(root) {
'use strict';
function run(PH,baseline=false) {
  const {game,T3,render}=PH,{G,t5:A}=game;
  const check=(ok,msg)=>{if(!ok) throw Error(msg)};
  function scene(key,mode,pace=false) {
    const tag=key+'/'+mode, y=render.HOOP.y-7.8;
    let seed=727;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    T3.stop(); PH.T5.stop(); game.seed(1000);
    T3.start({slots:['trae','curry','og',key,'joe','ausar'].map(arch=>({arch,role:'human'})),clock:24,replay:false});
    A.checkStep(2);
    Object.assign(G,{phase:'live',off:0,needClear:false,time:5,shotClock:20,chk:null,intro:null,tips:null});
    const [a,h,c,d,e,f]=G.players;
    T3.T.marks=new Map([[d,h],[e,a],[f,c]]);
    for(const p of G.players) Object.assign(p,{x:p.id%2?6:-6,y:10+p.id*.5,z:0,vz:0,vx:0,vy:0,speed:0,
      stun:0,cd:0,action:null,post:false,hasBall:false,gather:false});
    Object.assign(h,{x:0,y,face:Math.PI/2,hand:1,hasBall:true});
    Object.assign(d,{x:0,y:y+1.8,face:-Math.PI/2});
    Object.assign(G.ball,A.catchPt(h),{holder:h.id,state:'held',dead:false,cT:0,lastTouch:h.id});
    const r={key,mode,commit:0,sink:0};
    for(let i=-72;i<=76;i++){
      const p=A.zeroInp(),u=A.zeroInp();
      if(i>=-39&&i<0)p.my=1;
      // 普通后撤贴防有停顿，原第 32 拍截招会缩短后撤。固定回扑距离用可直转投篮的右杆。
      // 另用原输入核对提前收球后的真实碰撞，原五组的制动、间距与出手断言保持不变。
      if(i>=0&&i<4){p.dy=-1;p.a3=true;if(!pace)p.rs=true}
      p.a1=i>=32&&i<76;
      u.a3=i<12;
      if(i>=-33&&i<(mode==='early'?4:12))u.my=1;
      if(i>=12&&i<70){u.sprint=true;if(mode==='side')u.mx=1;else u.my=-1}
      if(i===12&&mode==='switch')T3.T.marks=new Map([[d,a],[e,h],[f,c]]);
      T3.tick(1/120,{1:p,3:u});
      if(pace && i===1)check(h.action?.pace?.label==='stepback' && h.action.pace.extra>0,tag+' 普通后撤丢失节奏');
      if(pace && i===75){
        check(d.stun>0 && d.ctT===G.time && !d.action && h.hasBall && Math.abs(Math.hypot(d.x-h.x,d.y-h.y)-.8)<.001,tag+' 提早截招应在离手前接触');
        return;
      }
      check(!d.stun && !d.action,tag+' 意外硬直或动作 '+i);
      if(i>=-33&&i<12)check(d.opp===h && d.stance && d.anim==='def' && Math.sin(d.face)<-.98,tag+' 退防朝向 '+i);
      if(i===11) r.retreat=d.vy;
      if(i===12) check(d.vy<r.retreat,tag+' 首拍没刹车');
      if(i>=12){
        r.commit=Math.max(r.commit,d.loadShift?.closeout||0);
        r.sink=Math.max(r.sink,d.pose.weightShift?.sink||0);
        if(d.vy<0)r.forward??=i-11;
        if(d.vy<=-1.5)r.push??=i-11;
      }
      if(i===47)r.speed300=-d.vy;
      if(i===32)check(h.action?.v==='stepback',tag+' 未进入后撤跳投');
      if(i===75)check(h.hasBall,tag+' 提早离手');
    }
    check(!h.hasBall&&G.lastShot,tag+' 出手帧异常');
    r.gap=Math.hypot(d.x-h.x,d.y-h.y); r.contest=G.lastShot.contest;
    if(!baseline)check(mode==='side'||mode==='switch'? r.commit===0:r.commit>.5,tag+' 回扑触发范围 '+r.commit);
    return r;
  }
  const random=Math.random;
  try {
    if(!baseline)scene('kyrie','back',true);
    const k=scene('kyrie','back'),j=scene('jokic','back'),early=scene('jokic','early');
    check(early.gap<j.gap && early.contest>j.contest,'提前收脚应当能更早封住投篮');
    if(!baseline){
      check(j.push-k.push>=9 && j.gap-k.gap>.6 && j.sink>k.sink,'深退后换脚差异不足');
      check(j.push<=36 && k.push<=25,'回扑过慢');
    }
    return [k,j,early,scene('jokic','side'),scene('jokic','switch')];
  } finally {Math.random=random;T3.stop()}
}
if(typeof module==='object'){
  const path=require('node:path'),fs=require('node:fs');
  global.window=global;
  const dir=process.env.PH_BASE || path.join(__dirname,'..');
  for(const n of ['tape','tune','ptype','bound-defaults','bound-ink','render','roster','measurements','r5','r2k','history-data',
    'history-skills','history-looks','history','game','b5','team5','team3'])require(path.join(dir,'js',n+'.js'));
  const preset=JSON.parse(fs.readFileSync(process.argv[2]||path.join(__dirname,'sprint-drive-c1.json'),'utf8'));
  PH.TUNE.load(preset.data||preset);
  console.log(JSON.stringify(run(PH,!!process.env.PH_BASE),null,2));
} else root.WeightCloseout={run};
})(typeof window==='undefined'?globalThis:window);
