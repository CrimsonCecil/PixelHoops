// 12-08 13:17 最后吹杨给小贾的空接：接稳后人还在上升，球不能缩回胸前才突然向上飞。
const assert = require('node:assert/strict'), fs = require('node:fs');
const PH = require('./replay-record.cjs').load(null, () => 0.42);
if (process.argv[2]) PH.TUNE.load(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
const { game: gm, T3 } = PH, { G, t5: A } = gm;
const spots = [[-5.060,10.412,-1.723,5.612,-10.67],[3.507,5.955,0,0,3.615],[-2.975,9.183,.936,5.957,-4.933],
  [-3.174,7.58,-.356,2.165,-4.249],[-2.174,8.984,.712,5.23,1.877],[3.194,7.286,0,0,9.893]];
const stick = [[.139,.89],[.105,.903],[.075,.873],[.317,.796],[.526,.716],[.687,.642],[.879,.477]];
const modes = ['trae','reggiemiller','jjj','white','zion','kessler'];
for (const dt of [1/30,1/60,1/120]) for (const mirror of [-1,1]) {
  T3.stop(); gm.seed(41); T3.start({ local:2, replay:false, slots:modes.map(arch=>({arch,role:'human'})) }); A.checkStep(2);
  Object.assign(G,{phase:'live',time:54.933,off:0,intro:null,replay:null,chk:null,needClear:false,shotClock:18});
  for (const [i,p] of G.players.entries()) {
    const [x,y,vx,vy,face]=spots[i]; Object.assign(p,{x:mirror*x,y,vx:mirror*vx,vy,face:mirror===1?face:Math.PI-face,
      speed:Math.hypot(vx,vy),z:0,vz:0,cd:0,stun:0,action:null,hasBall:i===0,gather:i===0,prev:{},cutUntil:0});
  }
  Object.assign(G.ball,{state:'held',holder:0,lastTouch:0,x:mirror*-5.416,y:10.789,z:.27,dead:false,wasShot:false});
  Object.assign(T3.T,{acquired:G.time-.7,nextPass:G.time-.1,nextPick:99,k3:{2:{prev:{B:true}}}}); gm.seed(10*7919);
  const p=G.players[2], b=G.ball;
  let peak=0,dip=0,gap=0,hold=0,flight=0,prior;
  for (let j=0;j*dt<1.1 && flight<5;j++) {
    const t=j*dt,u=Math.min(stick.length-1,t*10),a=stick[Math.floor(u)],z=stick[Math.ceil(u)],w=u%1;
    T3.tick(dt,{0:{...A.zeroInp(),...(j===0?{pass:true,passKind:'alley',to:p}:{})},
      2:{...A.zeroInp(),mx:mirror*(a[0]+(z[0]-a[0])*w),my:a[1]+(z[1]-a[1])*w,sprint:true,k3:{B:t<.284,LT:t>=.534,X:t>=.634}}});
    if (b.state==='held' && b.holder===2 && p.action?.alley) {
      assert.equal(p.action.type,'layup');assert.equal(p.action.alley.grade,'save');
      const side=mirror===1?'L':'R',h=PH.dishRig(p)['hand'+side];
      gap=Math.max(gap,Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z));hold++;
      if (p.vz>0) { peak=Math.max(peak,b.z);dip=Math.max(dip,peak-b.z); }
    } else if (b.state==='shot' && hold) {
      if (prior) assert(Math.hypot(b.x-prior.x-prior.vx*dt,b.y-prior.y-prior.vy*dt)<1e-6,'出手后沿自己的弹道飞行');
      prior={x:b.x,y:b.y,vx:b.vx,vy:b.vy};flight++;
    }
  }
  assert(hold>=4 && flight===5,'真实接到并出手');
  assert(gap<=PH.render.BALL_R+.002,'同侧手掌持续接触球面');
  assert(dip<.045,'上升过程中球不折回：'+dip.toFixed(3)+' m');
}
console.log('PASS: 13:17 alley layup, both hands at 30/60/120 Hz; lifting ball, visible palm contact and independent release.');
