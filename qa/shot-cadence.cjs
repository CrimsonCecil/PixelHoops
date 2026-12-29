// node qa/shot-cadence.cjs [profile.json]。浏览器里先加载 qa/new-shots.cjs。
(function (root) {
'use strict';
const dist = (a,b) => Math.hypot(...a.map((x,i) => x-b[i]));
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
    let event,flight,peak=-1,peakAt,releaseAngle,minAngle=180,held;
    const {a,when,done}=shots.play(PH,kind==='catch'?'crown':'stride',{
      key,run:kind==='brake',guard,error,hz,follow:.40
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
            event={pos,height:pos[2]-K.head[2],palm:hand[2]-K.head[2]};
            releaseAngle=elbow(K,main);
          }
          value=v;
        }});
      }
      if (p.z>peak) {peak=p.z;peakAt=n;}
      if (p.hasBall && !a.released) held=n;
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
    if (!error) {
      check(event.palm>0 && peakAt+2>=done,'举球或腾空时机');
      if (['curry','herb','jordan','trejones'].includes(key) && kind!=='brake')
        check(releaseAngle-minAngle<6,'随挥先回折 '+(releaseAngle-minAngle));
    }
    const row={key,kind,guard,error,hz,parts:style.parts,ideal:a.ideal,relT:a.relT,pause,
      held,done,peakAt,height:event.height,palm:event.palm,releaseAngle,minAngle,...flight};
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
console.log('PASS',rows.length,'次离手、随挥与同站位换防守，最小球心净高',Math.min(...rows.map(r=>r.height)),
  '最大弹道起点误差',Math.max(...rows.map(r=>r.delta)));
})(typeof window==='undefined'?globalThis:window);
