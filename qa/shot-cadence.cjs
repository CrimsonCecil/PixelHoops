// node qa/shot-cadence.cjs [profile.json]。浏览器里先加载 qa/new-shots.cjs。
(function (root) {
'use strict';
const dist = (a,b) => Math.hypot(...a.map((x,i) => x-b[i]));
function toSegment(p,a,b) {
  const v=b.map((x,i)=>x-a[i]), u=p.map((x,i)=>x-a[i]);
  const dot=q=>q.reduce((acc,x,i)=>acc+x*v[i],0);
  const t=Math.max(0,Math.min(1,dot(u)/(dot(v)||1)));
  return dist(p,a.map((x,i)=>x+t*v[i]));
}
function elbow(k,s) {
  const h=k['hand'+s], e=k['el'+s], sh=k['sh'+s];
  const a=dist(e,h), b=dist(e,sh), c=dist(sh,h);
  return Math.acos(Math.min(1,Math.max(-1,(a*a+b*b-c*c)/(2*a*b))))*180/Math.PI;
}

function run(PH,shots) {
  const rows=[], gm=PH.game;
  const keys=['curry','herb','jordan','trejones','harden','randle','jokic','shaq'];
  function trial(key,kind,guard,error,hz=120) {
    const label=[key,kind,guard?'贴防':'空位',error].join('/');
    const check=(ok,msg) => { if (!ok) throw Error(label+' '+msg); };
    const arch=gm.ARCH[key], style=gm.personalShot(arch);
    let air,clear,heldYaw,minFinger=Infinity,forearm=Infinity,mainStep=0,prev;
    // 模拟找人时头已转到颈部极限的起手，左右手和贴防两向都要回到当前篮筐。
    const neck=(guard ? -1 : 1)*1.36;
    let event,flight,peak=-1,peakAt,releaseAngle,minAngle=180,held;
    const {a,when,done}=shots.play(PH,kind==='catch'?'crown':kind==='bounce'?'sweep':'stride',{
      key,run:kind==='brake',guard,error,hz,neck,follow:.40
    },({n,k,p,a,b,G,done,when})=>{
      if (!a) return;
      const main=a.lefty?'L':'R', guide=a.lefty?'R':'L';
      if (n===when) {
        // 在物理离手时读掌心。末帧的球还在上一拍，首帧的球已沿弹道飞行。
        let value=a.released;
        Object.defineProperty(a,'released',{configurable:true,get(){return value;},set(v){
          if (!value && v) {
            const K=PH.dishRig(p), hand=K['hand'+main];
            const pos=hand.map((x,i)=>.86*x+.14*K['hand'+guide][i]+(i===2?.12:0));
            event={pos,guideTip:dist(K['fg'+guide],pos),height:pos[2]-K.head[2],palm:hand[2]-K.head[2]};
            releaseAngle=elbow(K,main);
          }
          value=v;
        }});
      }
      if (p.z>peak) {peak=p.z;peakAt=n;}
      if (air==null && p.z>0) air=n;
      const body=p.col.body, sole=.06*(1+(body.height*p.h/body.baseHeight/1.95-1)*1.55);
      if (clear==null && Math.min(k.toeL[2],k.toeR[2],k.footL[2],k.footR[2])-sole>.012) clear=n;
      if (p.hasBall && !a.released) {
        held=n;
        if (!p.pose.shotGather) for(const side of [main,guide])
          forearm=Math.min(forearm,toSegment(k.head,k['el'+side],k['hand'+side]));
        const delta=PH.headYaw(p)-Math.atan2(PH.render.HOOP.y-p.y,PH.render.HOOP.x-p.x);
        heldYaw=Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)));
      }
      const el=k['el'+main].map((v,i)=>v-k.chest[i]);
      if(done>=0 && n-done<=hz*.10){
        minFinger=Math.min(minFinger,toSegment([b.x,b.y,b.z],k['hand'+guide],k['fg'+guide]));
        if(prev) mainStep=Math.max(mainStep,dist(prev,el));
      }
      prev=el;
      if (done===n) {
        check(event && b.state==='shot' && held===n-1,'持球末帧与飞行首帧');
        const t=b.shot.t, air=b.shot.air||b.shot.mk?.ty==='bank';
        const origin=[b.x-b.vx*t,b.y-b.vy*t,b.z-b.vz*t-12.5*t*t*(air?.5:1)];
        const delta=dist(origin,event.pos);
        check(delta<1e-7,'球没有从松手位置出发 '+delta);
        const {contest,prob,green,made}=G.lastShot;
        flight={contest,prob,green,made,delta};
      }
      if (done>=0 && n-done<=hz/15) minAngle=Math.min(minAngle,elbow(k,main));
    });
    check(when>=0 && done>when && flight && event.height>0,'离手球心应高于头部中心');
    const beats=a.meter.beats, pause=beats.push-beats.set;
    check(beats.stages===style.parts && beats.jump===a.jT,'场上节奏与球员包');
    check(style.parts===1 ? pause===0 : style.parts===1.5 ? pause>=.03 && pause<.045 : pause>.085 && pause<=.127,'停顿 '+pause);
    check(Math.abs(a.relT-a.ideal-error)<=1/hz+1e-6,'松手时钟');
    if (kind==='set') check(gm.standingShotMs(arch)===Math.round(a.ideal*1000),'详情时钟');
    if ((kind==='set' || kind==='bounce') && hz===120) {
      check(minFinger>PH.render.BALL_R && mainStep<.10,'提前松键时辅手穿球或肘部突跳');
      check(forearm>.10,'持球时前臂遮脸 '+forearm);
    }
    if (!error) {
      check(event.palm>0 && peakAt+2>=done,'举球或腾空时机');
      if(kind==='set' || kind==='catch') {
        check(air<=clear && clear<done,'应先离地后出手');
        check(heldYaw<.12,'松手前仍在看向队友 '+heldYaw);
        check(event.guideTip>PH.render.BALL_R && minFinger>PH.render.BALL_R,'辅手指尖粘球');
        check(mainStep<.10,'随挥主肘突跳 '+mainStep);
      }
      if (['curry','herb','jordan','trejones'].includes(key) && kind!=='brake')
        check(releaseAngle-minAngle<6,'随挥先回折 '+(releaseAngle-minAngle));
    }
    const row={key,kind,guard,error,hz,parts:style.parts,ideal:a.ideal,relT:a.relT,pause,
      air,clear,held,done,peakAt,heldYaw,guideTip:event.guideTip,minFinger,forearm,mainStep,height:event.height,palm:event.palm,releaseAngle,minAngle,...flight};
    rows.push(row);
    return row;
  }
  for (const key of keys) {
    const a=trial(key,'set',false,0), b=trial(key,'set',true,0);
    if (a.ideal!==b.ideal || a.relT!==b.relT || a.parts!==b.parts || b.contest<=a.contest)
      throw Error(key+' 贴防应改变干扰，保留个人节奏');
    trial(key,'brake',false,0);
    trial(key,'brake',true,-.075);
    trial(key,'catch',false,0);
  }
  for(const key of ['tatum','hnachbbo01','harden','hboguemu01','kat','stirtz','hoaklech01']) {
    trial(key,'set',false,-.075);
    trial(key,'set',false,0);
  }
  // 低位来球提前约 75 毫秒松手时，首个飞行步就应脱离整段辅掌和指尖。
  for(const guard of [false,true]) {
    trial('trejones','bounce',guard,-.075-1/240);
    // 低接提前放球，覆盖蹬地前和刚蹬地两侧，检查首个飞行步至随挥的完整辅掌。
    for(const hz of [60,120]) for(const error of [-.095,-.075-1/240]) {
      const r=trial('stirtz','bounce',guard,error,hz);
      if(!(r.minFinger>PH.render.BALL_R)) throw Error('低接提前松键时辅手穿球 '+JSON.stringify(r));
    }
  }
  // 在假投保护窗的第一个可投拍强行出手。此时可能还没到计划起跳点，
  // 必须从实际掌位撤手，不能等待额前定球或把早放改判为绿窗。
  for(const key of ['isaac','kat','mpj','lillard','tatum','harden']) for(const hz of [60,120]) {
    const opts={key,run:false,hz,follow:.14}, K=gm.K;
    let min=Infinity,frames=0,green;
    const r=shots.play(PH,'stride',opts,({when,n,a,b,k,done,G})=>{
      if(!a)return;
      if(n===when){
        const window=Math.max(K.fkFloor,Math.min(a.ideal-a.meter.gw*a.meter.span-K.fkGap,Math.max(K.fkMin,K.fkFrac*a.ideal)));
        opts.error=(Math.ceil(window*hz+1e-10)-.5)/hz-a.ideal;
      }
      if(done<0 || n-done>.12*hz)return;
      const side=a.lefty?'R':'L';
      min=Math.min(min,toSegment([b.x,b.y,b.z],k['hand'+side],k['fg'+side]));
      frames++;
      if(n===done)green=G.lastShot.green;
    });
    if(r.done<0 || frames<7 || green!==false || !(min>PH.render.BALL_R))
      throw Error(key+' '+hz+' Hz 极早放球未正确离手 '+min);
    rows.push({key,kind:'firstLegal',hz,done:r.done,minFinger:min,green,ideal:r.a.ideal,relT:r.a.relT});
  }
  const lead=key=>{const r=rows.find(x=>x.key===key && x.kind==='set');return (r.done-r.clear)/r.hz;};
  if(!(lead('curry')+.05<lead('herb') && lead('herb')+.04<lead('jordan')))
    throw Error('三类起跳没有在实际脚底离地帧拉开');
  // 经理人实战中提前不到一帧松手也曾使肘部回折十四度。按原仿真频率复测。
  const early=trial('tatum','set',false,-1/60,60);
  if (early.relT>=early.ideal || early.releaseAngle-early.minAngle>6)
    throw Error('提前一帧松开后主臂回折 '+JSON.stringify(early));
  return rows;
}
if (typeof module!=='object') {root.ShotCadence={run};return;}
module.exports={run};
if (require.main!==module) return;
const shots=require('./new-shots.cjs'), PH=shots.loadVersion();
if (process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8')));
const rows=run(PH,shots);
console.log('PASS',rows.length,'次离手、随挥与同站位换防守，最小球心净高',Math.min(...rows.filter(r=>r.height!=null).map(r=>r.height)),
  '最大弹道起点误差',Math.max(...rows.filter(r=>r.delta!=null).map(r=>r.delta)));
})(typeof window==='undefined'?globalThis:window);
