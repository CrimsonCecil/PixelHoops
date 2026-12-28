// node qa/motion-feet-v2.cjs [--root <旧版目录> --report] [--profile C1.json]
// 固定相对身位，逐拍累加真实移动量。脚底滑移取平稳段、鞋底在地面附近的帧。
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const arg = flag => process.argv.includes(flag) && process.argv[process.argv.indexOf(flag)+1];
const PH = require(path.resolve(arg('--root') || path.join(__dirname, '..'), 'qa/replay-record.cjs')).load(null, () => .36);
if (arg('--profile')) PH.TUNE.load(JSON.parse(fs.readFileSync(arg('--profile'),'utf8')));
const { game:g, dishRig, gait } = PH, { G } = g, report = process.argv.includes('--report');
const round = v => Math.round(1000*v)/1000;
function court(key) {
  g.seed(123);
  g.newGame({mode:'2p',arch0:'curry',arch1:key,replay:false,clock:24});
  g.introEnd();
  g.t5.checkStep(2);
  Object.assign(G,{phase:'live',off:0,time:30,shotClock:20,needClear:false,chk:null,freeze:0});
  const [h,p] = G.players;
  for (const q of [h,p]) Object.assign(q,{x:0,y:q===h?8.5:6,z:0,face:q===h?-Math.PI/2:Math.PI/2,
    hasBall:q===h,vx:0,vy:0,vz:0,speed:0,stam:100,stun:0,action:null,gotT:28});
  Object.assign(G.ball,{state:'held',holder:h.id,x:.1,y:8.5,z:1,dead:false,noPick:0,wasShot:false,cT:0});
  return p;
}
function sample(key,hz,x,y,distance=2.5,stam=100) {
  const p=court(key), dt=1/hz, hh=1+(p.col.body.height*p.h/p.col.body.baseHeight/1.95-1)*1.55;
  p.stam = stam;
  let last, first, floor=0, slip=0, gap=Infinity, jump=0, lift=0, strike=0, stride=0, lowest=100, standing;
  const peaks = {L:0,R:0}, anim=distance>3.5?'run':'def';
  for(let i=0;i<3*hz;i++){
    const go=i<2*hz;
    p.x=0; p.y=8.5-distance; p.face=Math.PI/2;
    g.tick(dt,q=>({...g.t5.zeroInp(),mx:q===p&&go?x:0,my:q===p&&go?y:0}));
    assert(!p.hasBall && !p.action && !p.stance && !p.stun && G.phase==='live');
    const k=dishRig(p), current={};
    if (go && i>hz/3) assert.equal(p.anim,anim);
    gap=Math.min(gap,(k.footR[0]-k.footL[0])/hh);
    if (i>=2*hz) lowest=Math.min(lowest,k.pelvis[2]);
    if (i===hz) {
      // 回放不保留动作或步频状态，只存面朝方向与本地关节值。
      const frame=G.rec.at(-1)?.p[p.id];
      if (frame) {
        assert(!frame.trackStep);
        for(const foot of ['footL','footR','toeL','toeR']) assert.deepEqual(dishRig(frame)[foot],k[foot]);
      }
    }
    for(const s of ['R','L']){
      const f=k['foot'+s], a=current[s]=[f[0]-p.x,f[1]-p.y,f[2]-0.06*hh];
      assert(a.every(Number.isFinite));
      if(!first && a[2]>0.013*hh) first=s;
      if (last) {
        const d=a.map((v,j)=>v-last[s][j]);
        if(i>hz/3 && go) {
          if(a[2]<0.008*hh && last[s][2]<0.008*hh) {
            floor+=Math.hypot(p.x,p.y-8.5+distance);
            slip+=Math.hypot(p.x+d[0],p.y-8.5+distance+d[1]);
          }
          if(a[2]>0.035*hh && last[s][2]<=0.035*hh) strike++;
          peaks[s]=Math.max(peaks[s],a[2]/hh);
          if(a[2]>0.035*hh) {stride+=d[0]*x+d[1]*y; lift++;}
        }
        if(i>hz/3) jump=Math.max(jump,Math.hypot(...d)*hz/hh);
      }
    }
    last=current; standing=k.pelvis[2];
  }
  const stats={first,step:strike,lift:round(Math.min(peaks.L,peaks.R)),gap:round(gap),slip:round(slip/(floor||1)),peak:round(jump),brake:round((standing-lowest)/hh)};
  if (report) return stats;
  const msg=JSON.stringify({key,hz,x,y,distance,stam,...stats});
  if(x && !y) assert.equal(first,x>0?'R':'L',msg);
  assert(lift && stride>0 && stats.lift>.052 && strike>=4,msg);
  assert(gap>.235 && jump<8.5,msg);
  assert(floor>1 && slip/floor<.63,msg);
  assert(!p.trackStep && !p.pose.footGlide && Math.abs(last.R[2])+Math.abs(last.L[2])<.005,msg);
  if(anim==='def') assert(stats.brake>.015,msg);
  return stats;
}
let count=0, worst=0;
for(const key of ['trae','herb','wemby']) for(const hz of [30,60,120]){
  for(const [x,y,distance,stam] of [[.55,0],[-.55,0],[0,.5],[0,-.55],[-.37,-.37,2.5,12],[.55,0,4],[0,-.55,4]]){
    const stats=sample(key,hz,x,y,distance,stam); count++;
    worst=Math.max(worst,stats.slip);
    if (key==='herb' && hz===60) console.log(x,y,distance||2.5,JSON.stringify(stats));
  }
}
if(!report) {
  const p=court('herb');
  Object.assign(p,{anim:'def',vx:2,vy:0,speed:2});
  for(const special of [{action:{type:'steal'}},{hasBall:true},{z:.2},{catchIn:G.time+1},{pose:{passHands:{send:'lob'}}},{anim:'box'},{stance:true},{stun:.2}]){
    const q={...p};
    gait.slide(q,1/60); assert(q.trackStep);
    Object.assign(q,special); gait.slide(q,1/60); assert(!q.trackStep);
  }
}
console.log({count,worst});
