// 经理人「追梦等 12-28 11:55」。录像第 458 帧，埃乔佛封堵后刚落地。
// 从记录的站位重建滚筐、弹出速度，之后完全走比赛输入、对抗和记账。--report 可跑未修改的基线。
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const arg = name => process.argv.includes(name) && process.argv[process.argv.indexOf(name) + 1];
const root = path.resolve(arg('--root') || path.join(__dirname, '..')), report = process.argv.includes('--report');
global.window = global;
let seed = 83;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const storage = new Map();
global.localStorage = { getItem:k => storage.get(k) ?? null, setItem:(k,v) => storage.set(k,v) };
for (const name of ['tune','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history',
  'game','b5','team3','brain3','manager','managercoach','managerrotation']) require(path.join(root,'js',name+'.js'));
const {game:gm, manager:m, T3} = PH, {G,K,t5:A} = gm;
if (arg('--profile')) PH.TUNE.load(JSON.parse(fs.readFileSync(arg('--profile'),'utf8')));
for (let i = 0; i < 3; i++) m.choose(m.get().pack[0]);
const tape = [
  [4.505,6.32,0,0,-16.645,98.554], [-.274,11.911,.531,.056,-11.592,79.047],
  [-1.116,7.182,0,0,-4.944,94.95,.053], [3.519,7.587,-.925,-1.321,-10.346,92.962],
  [-.594,8.24,-1.913,-1.816,1.428,98.689], [.033,11.173,.631,-.292,-4.763,94.307]
];
function start({side=1, key='ejiofor', rival='rsheppard', off=0, spots=tape, n=101, brain=true}={}) {
  T3.stop(); m.cancel();
  const {config,bench} = m.begin();
  gm.seed(n);
  const keys = [spots===tape?'draymond':'sga',rival,'diabate','mccollum','daniels',key];
  T3.start({...config,slots:keys.map(arch => ({arch,role:'cpu'})),replay:false,brain},bench);
  A.checkStep(2);
  Object.assign(G,{phase:'live',time:18.633,off,shotClock:16,chk:null,needClear:false,score:[0,0],lastShot:null,tape:null,intro:null});
  G.players.forEach((p,i) => {
    const [x,y,vx=0,vy=0,face=0,stam=96,stun=0] = spots[i];
    Object.assign(p,{x:x*side,y,vx:vx*side,vy,face:side>0?face:Math.PI-face,stam,stun,speed:Math.hypot(vx,vy),
      cd:0,hasBall:false,prev:{},action:null,z:0,vz:0});
  });
  Object.assign(G.ball,{state:'loose',holder:-1,dead:false,wasShot:true,lastTouch:off?4:1,shot:null,noPick:.18});
  return G.players[5];
}
function run(trace=false,hz=60) {
  const p = G.players[5], b = G.ball, out = {jump:null,tap:null,won:null,tips:[],jumps:[]};
  const seen = new WeakSet(), waiting = new Set();
  const off = G.off, x = p.x, y = p.y;
  let tipsHeard=0, resultsHeard=0, deflections=0;
  if (!report) gm.setAudioSink((type,name)=>{
    if (type==='play' && name==='reboundTip') tipsHeard++;
    if (type==='rebound') resultsHeard++;
  });
  for (let i=0;i<hz*4;i++) {
    const ball = [b.x,b.y,b.z,b.vx,b.vy,b.vz], startTime = G.time;
    T3.tick(1/hz,{});
    assert(Number.isFinite(b.x+b.y+b.z+p.x+p.y+p.z));
    if (b.state==='loose' && out.release==null) {
      out.release = i;
      out.y = +p.y.toFixed(3);
    }
    if (p.action?.reb && p.z>0 && out.jump==null) {
      out.jump=i; out.move=+Math.hypot(p.x-x,p.y-y).toFixed(3);
    }
    for (const q of G.players) {
      if (q.z<=0) waiting.delete(q.id);
      if (q.action?.reb && q.z>0 && !seen.has(q.action)) {
        assert(!waiting.has(q.id),'同一球员必须先落地才能再跳');
        seen.add(q.action);
        out.jumps.push([i,q.id]);
      }
      if (waiting.has(q.id)) assert(!q.hasBall,'点板同一跳不得直接收球');
    }
    if (b.boardTip!=null && (b.boardTips || 1)>out.tips.length) {
      if (out.tap==null) { out.tap = b.boardTip; out.tipFrame = i; }
      assert.equal(b.boardTips || 1,out.tips.length+1);
      assert(!waiting.has(b.boardTip),'同一跳不能连续点球');
      waiting.add(b.boardTip);
      out.tips.push([i,b.boardTip]);
      assert(out.tips.length<=(K.t3RebChain ?? 1),'同一投失点板超上限');
      const q = G.players[b.boardTip], k = PH.dishRig(q), side = q.action.tipSide>0 ? 'R' : 'L';
      const gap = h=>Math.hypot(h[0]-b.x,h[1]-b.y,h[2]-b.z);
      if (q.action.tipFinger) {
        assert(gap(k['hand'+side])>PH.render.BALL_R,'指尖救球必须超出手掌范围');
        assert(Math.abs(gap(k['fg'+side])-PH.render.BALL_R)<=1e-7,'指尖恰好贴在球面');
      } else assert(gap(k['hand'+side])<=PH.render.BALL_R+1e-7,'点板帧手掌必须接触到球');
      assert.equal(b.state,'loose'); assert.equal(b.holder,-1); assert.equal(b.lastTouch,q.id);
      assert(b.wasShot && b.vz>0 && b.noPick>0 && ball[5]<0);
      assert.equal(G.off,off);
      assert(G.players.every(z=>!z.hasBall) && G.stats.every(s=>!s.reb && !s.oreb && !s.dreb));
      const delta = G.time - startTime;
      if (delta>0) {
        const x=ball[0]+ball[3]*delta, y=ball[1]+ball[4]*delta, z=ball[2]+ball[5]*delta;
        // 先沿来球线段求球面和篮板相交时的位置，点球本身不得再移动球心。
        const glass=PH.render.BOARD_Y-PH.render.BALL_R;
        const t=ball[4]>0?(glass-ball[1])/ball[4]:Infinity;
        const bx=ball[0]+ball[3]*t, bz=ball[2]+ball[5]*t;
        const bank=t>=0 && t<=delta && bz>2.8 && bz<4 && Math.abs(bx)<.95;
        if (bank) assert(G.fx.board>0,'必须真实触发擦板');
        assert(Math.hypot(b.x-(bank?bx:x),b.y-(bank?glass:y),b.z-(bank?bz:z))<.00001,'点板不能平移球心');
      }
    }
    if (out.tap!=null) {
      if (b.boardTip!=null) assert.equal(b.boardTip,out.tips.at(-1)[1]);
      if (p.action?.rodSecond) out.second=true;
      if (p.action?.tipSide) assert(!p.hasBall,'点板同一跳不得直接收球');
    }
    if (trace && !(i%3)) console.log(i,b.state,[b.x,b.y,b.z,p.x,p.y,p.z,p.cd,G.players[1].z].map(v=>v.toFixed(2)).join(' '),
      T3.T.board?.defend?.id,T3.T.board?.attack?.id,p.action?.rbS);
    const winner = G.stats.findIndex(s=>s.reb>0);
    if (!report) {
      // draymond,85 第 24 帧点板，二跳第 67 帧又因抓不稳拨出。后者由 rebStyle
      // 记录收臂时间，不增加战术点板计数。两次真实触球应逐帧各验证一次。
      const hand=G.players[b.lastTouch]?.action;
      if (hand?.rbS==='tip' && hand.rcv!=null && hand.rbT===hand.t && !hand.tipReason) {
        assert(b.state==='loose' && b.holder===-1 && b.wasShot && b.noPick>0 && b.vz>0,'抓不稳时应实际把球拨出');
        deflections++;
      }
      assert.equal(tipsHeard,out.tips.length+deflections,'每次点板或拨球仅在触球帧发一次中性音，包括连续点板');
      assert.equal(resultsHeard,+(winner>=0),'收板记账时才发一次归属音');
    }
    if (winner>=0) {
      out.won=winner; out.frame=i;
      const stat = G.stats[winner];
      assert.equal(G.stats.reduce((sum,s)=>sum+s.reb,0),1);
      assert.equal(stat.oreb+stat.dreb,1);
      assert.equal(stat.oreb,Number(G.players[winner].tm===off));
      if (out.tap!=null) assert(i>out.tips.at(-1)[0] && b.boardTip==null && !b.boardTips);
      assert(!waiting.has(winner),'点球之后不许同跳补篮记板');
      break;
    }
    if (G.phase!=='live') break;
  }
  if (!report) gm.setAudioSink(null);
  return out;
}
function replay(side,brain) {
  const p = start({side,brain});
  p.cd=.16;
  const angle = a => side>0 ? a : Math.PI-a;
  Object.assign(G.ball,{state:'shot',wasShot:false,x:.184*side,y:12.294,z:3.161,vx:1.271*side,vy:.91,vz:-2,noPick:0,
    shot:{kind:'lay',shooter:1,d:1.4,t:1,T:.5,made:false,mk:{miss:true,
      seg:[[{roll:true,a0:angle(-.65),a1:angle(4.25)},.547,0]],
      out:{hs:Math.hypot(.222,1.55),an:Math.atan2(-1.55,side*.222),vz:1.32}}}});
  return run(process.argv.includes('--trace') && side===1 && brain);
}
for (const brain of [true,false]) for (const side of [1,-1]) {
  const r = replay(side,brain);
  console.log('封堵落地',brain,side,r);
  if (!report) {
    assert(r.jump!=null && r.jump>=r.release && r.jump<r.frame,'滚筐时保持站位，弹出后中锋必须有实际起跳');
    assert(r.y>=tape[5][1] && (r.jump-r.release)/60<=.18,'不能退回固定远板位置再错过时机');
    assert([1,5].includes(r.won));
  }
}
// 攻防各半，前后站位、左右弹框、远近落点轮换。相同编号只换 5 号位的球员卡。
function sample(key,i,trace=false) {
  const off=i%2, side=i%4<2?1:-1, j=Math.floor(i/4), near=j%3;
  // 保留原 192 次篮下球，再加 96 次从更远的弱侧冲抢，覆盖尚未靠近篮筐的普通球员。
  const x = (i<192?[.36,.64,1.18]:[1.45,1.8,2.2])[near], y = [11.42,11.97,10.85,11.72][Math.floor(j/3)%4];
  const spots = [[-4,6],[-.57,11.66,0,0,1.2],[-5,7],[5,6],[4,7],[x,y,0,0,1.97]];
  start({key,n:13+7919*i,off,side,spots,rival:'ejiofor'});
  const u = Math.floor(j/12)%4;
  Object.assign(G.ball,{x:.12*side,y:12.28,z:3.15,vx:[-.83,.3,1.67,-1.54][u]*side,
    vy:[-1.22,-2.04,-.82,-1.86][(j+u)%4],vz:[1.27,2.46,1.85,2.2][(near+u)%4]});
  return run(trace);
}
if (arg('--case')) {
  const [key,i]=arg('--case').split(',');
  console.log(sample(key,+i,true));
  process.exit();
}
// 侧伸只够到一只手。改变弱侧协防站位，必须允许原防守方二跳抢回，也允许对手截走。
function finger(key,side=1,dx=.58,rivalX=1.42) {
  const spots = [[-4,6],[rivalX,9.8,0,0,1.2],[-5,7],[5,6],[4,7],[0,9.6,0,0,Math.PI/2]];
  const p = start({key,side,spots,rival:'ejiofor'});
  Object.assign(p,{z:.82,vz:.45,anim:'block',action:{type:'block',t:.32,rel:1,reb:true,zmax:.86,targetId:1}});
  Object.assign(G.players[1],{z:.57,vz:-2.3,anim:'block',action:{type:'block',t:.49,rel:1,reb:true,zmax:.84,targetId:5}});
  Object.assign(G.ball,{x:dx*side,y:9.74,z:p.z+1.87,vx:0,vy:0,vz:-1,noPick:0});
  return p;
}
// 每种弹法都交换两名中锋、攻守和左右。含贴身起跳、一方占住内侧、冲抢长板。
function contest(key,rival,i,trace=false,hz=60) {
  const side=i%2 ? -1 : 1, off=(i>>1)%2, swap=!!(i&4), u=i>>3;
  const [x,y,s,t] = [[.365,11.9,-.365,11.9],[.59,11.5,-.59,11.5],
    [.36,11.97,-1.18,10.85],[1.25,10.8,-.46,11.65]][u%4];
  const spots=[[-4,6],[s,t,0,0,1.16],[-5,7],[5,6],[4,7],[x,y,0,0,Math.PI-1.16]];
  start({key:swap?rival:key,rival:swap?key:rival,side,off,spots,n:1+71*u});
  const [vx,vy]=[[.66,-1.22],[-.66,-1.67],[1.65,-2.04],[-1.54,-.82]][(u>>2)%4];
  // 追加近篮板两种短弹，左右、攻守及站位仍然成对交换。
  const [bx,by,dx,dy,dz]=i<256?[.12,12.28,vx,vy,[1.27,2.36][(u>>4)%2]]:
    i<288?[-.15,12.59,.23,-.74,1.77]:[.25,12.62,.12,-1.11,1.74];
  Object.assign(G.ball,{x:bx*side,y:by,z:3.15,vx:side*dx,vy:dy,vz:dz});
  const result=run(trace,hz);
  return {...result,i,id:swap?1:5,opp:swap?5:1,off:off===(swap?0:1)};
}
function repeat(side=1,hz=60,trace=false) {
  const p=finger('rodman',side,.58,1.32);
  Object.assign(p,{vx:-1.7*side,z:.58,vz:3.2});
  Object.assign(G.players[1],{x:side*1.18*Math.cos(.85),y:9.6+1.18*Math.sin(.85),vx:1.1*side});
  G.ball.z=p.z+1.89;
  return run(trace,hz);
}
// 同一跳抓不稳才拨。分别从地面同时追板、落点偏在身侧、夹击下被反抢开始。
function looseSide(c1,stolen=false) {
  const [x,y]=stolen?[-.69,11.43]:[-.59,11.5];
  const spots=[[-4,6],[x,y,0,0,1.16],[-5,7],[5,6],[4,7],[.59,11.5,0,0,Math.PI-1.16]];
  start({key:stolen?'shaq':'rodman',rival:stolen?'rodman':'shaq',off:+stolen,spots,n:stolen?1137:72});
  const [bx,by,vx,vy,vz]=stolen?[.1,12.6,-.3,-.95,1.8]:
    c1?[-.15,12.59,.23,-.74,1.77]:[.25,12.62,.12,-1.11,1.74];
  Object.assign(G.ball,{x:bx,y:by,z:3.15,vx,vy,vz});
  return run();
}
function duels() {
  const details = {}, summary = {};
  for (const rival of ['shaq','barkley']) {
    const rows = Array.from({length:320},(_,i)=>contest('rodman',rival,i));
    const wins = rows.filter(r=>r.won===r.id), other = rows.filter(r=>r.won===r.opp);
    const taps = rows.map(r=>r.tips.filter(t=>t[1]===r.id).length);
    summary[rival] = {wins:wins.length,other:other.length,oreb:wins.filter(r=>r.off).length,
      tipped:taps.filter(Boolean).length,repeat:taps.filter(n=>n>=2).length,triple:taps.filter(n=>n===3).length};
    if (!report) {
      assert(rows.every(r=>r.won!=null),'每一球必须有实际归属');
      assert(wins.length>other.length && other.length>0,'读板占优，仍保留对手先占位的收益');
      assert(other.some(r=>r.off) && other.some(r=>!r.off),'两端都要有对手抢到的回合');
    }
    details[rival]=rows;
  }
  console.table(summary);
  if (!report) assert(Object.values(summary).some(s=>s.repeat>0),'从地面起跳也能出现连续点板');
  if (arg('--details')) fs.writeFileSync(arg('--details'),JSON.stringify({summary,details}));
}
if (process.argv.includes('--duels')) {
  duels();
  process.exit();
}
function edges() {
  // 同一对位、相同来球。只有迎面冲量足够大且双手未夹稳，才需要点高自保。
  for (const side of [1,-1]) for (const speed of [0,2]) for (const stable of [false,true]) {
    const p=finger('rodman',side,stable ? .11 : .32,.76), q=G.players[1], b=G.ball;
    Object.assign(p,{vx:speed*side,vy:0}); Object.assign(q,{vx:-speed*side,vy:0,y:p.y});
    b.z=p.z+(stable?1.9:2.08);
    T3.tick(1/60,{});
    assert.equal(p.action.bumpUntil>G.time,!!speed);
    if (stable || !speed) assert.equal(b.holder,p.id,'稳拿优先');
    else {
      assert.equal(p.action.tipReason,'bump');
      assert.equal(b.holder,-1); assert.equal(G.stats[p.id].reb,0);
      assert(b.vx*side<0 && b.vz>0,'球拨向远离对手一侧');
    }
  }
  const base=finger('draymond');
  assert.equal(PH.B5.tier(base,'chaser')+gm.btier(base,'pogo'),0);
  T3.tick(1/60,{});
  assert.equal(G.ball.boardTip,base.id,'无相关徽章也可在单手够球时点起');
  // 同一球员、同一对手，只移动来球，正面摘稳与侧手点起都须成立。
  for (const key of ['daniels','horford']) for (const side of [1,-1]) {
    for (const dx of [.10,.58]) for (const prior of [0,1,2,3]) {
      const p=finger(key,side,dx), b=G.ball;
      assert(A.boardRead(p)<.58 && !PH.B5.tier(p,'chaser') && !gm.btier(p,'pogo'));
      if (prior) Object.assign(b,{boardTip:1,boardTips:prior});
      T3.tick(1/60,{});
      if (dx===.58 && !prior) {
        assert.equal(b.boardTip,p.id);
        assert.equal(b.holder,-1); assert.equal(G.stats[p.id].reb,0);
        assert.equal(p.action.tipReason,'contest');
      } else {
        assert.equal(b.holder,p.id,'别人点过的球不需要连点徽章也可接住');
        assert.equal(G.stats[p.id].reb,1);
        if (dx===.10) assert(p.action.braced);
      }
    }
  }
  for (const key of ['curry','rsheppard']) {
    const p=finger(key,1,.10);
    G.ball.z=p.z+1.76;
    T3.tick(1/60,{});
    assert(p.hasBall && p.action.braced && G.stats[p.id].reb===1,'双掌接稳不能被失手拨球打断');
  }
  // 两人在空中迎面相撞时只消去法向相对速度，侧向同速保留，已经分开也不能再拉回。
  for (const vx of [3,-.4]) {
    const p=finger('barkley',1,.58,.7), q=G.players[1];
    Object.assign(p,{vx,vy:.6,y:9.6}); Object.assign(q,{vx:-vx,vy:.6,y:9.6});
    Object.assign(G.ball,{z:3.7,noPick:.4});
    T3.tick(1/60,{});
    assert(q.x-p.x>=K.bdR-1e-6 && !p.stun && !q.stun);
    assert(p.vy>.5 && Math.abs(p.vy-q.vy)<1e-6);
    if (vx>0) assert(Math.abs(p.vx-q.vx)<1e-6 && p.vx>0);
    else assert(p.vx<0 && q.vx>0);
  }
  for (const key of ['rodman','barkley']) for (const side of [1,-1]) for (const hz of [30,60,120]) {
    for (const weak of [false,true]) {
      finger(key,side,.58,1.52);
      if (weak) Object.assign(G.players[2],{x:-.9*side,y:9.62,face:side>0?.07:Math.PI-.07,stun:0});
      const r = run(false,hz), label = [key,side,hz,weak,JSON.stringify(r)].join(' ');
      assert.equal(r.tap,5,label);
      assert.equal(r.won,weak?2:5,label);
      assert.equal(G.needClear,!weak,label);
      if (key==='rodman' && !weak) {
        assert(r.second,label);
        assert.equal(G.stats[5].sk,1,label);
      }
    }
  }
  const check = (reason,setup,holder) => {
    const p = finger('rodman'), b = G.ball;
    setup(p,b,G.players[1]);
    T3.tick(1/60,{});
    assert(b.boardTip==null && !p.action?.tipSide,reason);
    if (holder!=null) assert.equal(b.holder,holder,reason);
  };
  check('空位直接摘板',(p,b,q)=>{q.x=3;},5);
  check('对手处于禁抢期',(p,b,q)=>{q.noGrabT=G.time+1;},5);
  check('对手落地恢复中够不到高球',(p,b,q)=>{Object.assign(q,{z:0,vz:0,action:null,cd:.35});},5);
  check('对手刚出手未落地',(p,b,q)=>{
    gm._dbg.startShot(q,A.zeroInp(),'a1');
    Object.assign(q.action,{released:true,t:.18,relT:.14});
  },5);
  check('正面夹稳',(p,b)=>{b.x=.1;},5);
  check('超出实际臂长',(p,b,q)=>{b.x=1.04;q.x=3;},-1);
  check('伸手够不到时对手可接球',(p,b)=>{b.x=1.04;},1);
  check('封锁期',(p,b)=>{b.lk={id:p.id,t:G.time+.4};},-1);
  check('未开放拾取',(p,b)=>{b.noPick=.15;},-1);
  check('空接掉球',(p,b)=>{b.looseAlley=true;});
  check('普通散球',(p,b)=>{b.wasShot=false;});
  check('死球',(p,b)=>{b.dead=true;});
  check('已经有人摘到',(p,b,q)=>{
    Object.assign(q,{x:.92,y:9.78,z:.72,vz:0,action:{type:'block',reb:true,t:.33,zmax:.78}});
  },1);
  // 二跳时，即使球已落到肩旁，也不能隔着一米多直接吸到手上或消耗专属技能。
  for (const z of [1.79,1.87]) for (const tapped of [true,false]) {
    const p=finger('rodman',1,1.16,3);
    Object.assign(p.action,{rodSecond:true,rodStick:{x:0,y:0}});
    p.vz=0;
    Object.assign(G.ball,{z:p.z+z,boardTip:tapped?p.id:null,boardTips:+tapped,lastTouch:tapped?p.id:1});
    T3.tick(1/60,{});
    assert.equal(G.ball.holder,-1);
    assert.equal(G.stats[p.id].reb+G.stats[p.id].sk,0);
    assert(!p.action.rodTapped && G.ball.vz<0);
  }
  // 相同的侧球，降低读板不能把抓不牢变成一次轻松摘板。
  for (const rating of [.99,.83]) {
    const p=finger('rodman',1,.50,1.4);
    p.r={...p.r,dreb:rating}; G.players[1].y=9.6; G.ball.z=2.79;
    T3.tick(1/60,{});
    assert.equal(G.ball.holder,-1);
    if (rating===.99) assert.equal(G.ball.boardTip,5);
  }
  const tip = K.t3RebTip;
  try { K.t3RebTip=0; check('关闭点板',()=>{},5); } finally { K.t3RebTip=tip; }
  // 原先的连点回合现在第二跳已能接稳。另用持续贴防的侧球逐档验证上限。
  const c1 = process.argv.includes('--c1-cases'), limit = K.t3RebChain;
  if (!arg('--profile') || c1) {
    try {
      for (const cap of [1,2,3]) {
        K.t3RebChain = cap;
        const row = looseSide(c1);
        assert.equal(row.tips.length,cap);
        assert(row.tips.every(t=>t[1]===5));
        assert.equal(row.won,5); assert.equal(G.stats[5].sk,1);
        assert(row.jumps.filter(j=>j[1]===5).length>=cap+1);
        console.log('触球与收板',row.tips.map(t=>t[0]),row.frame);
      }
      const secure=c1?sample('rodman',164):repeat();
      assert.equal(secure.tips.length,1);
      assert.equal(secure.won,5,'二次起跳能拿稳时必须结束点板');
      if (c1) {
        const pressure=contest('rodman','shaq',99);
        assert.equal(pressure.tips.length,1);
        assert.equal(pressure.won,5);
        const stolen=looseSide(true,true);
        assert.equal(stolen.tips.length,3);
        assert(stolen.tips.every(t=>t[1]===1));
        assert.equal(stolen.won,5,'对手能拿走第三次点出的球');
      }
    } finally { K.t3RebChain=limit; }
  }
  // 起跳只由当前弹道触发。不利用未揭晓的弹出方向，不能无视体力、硬直、禁抢或在地板球上空跳。
  const p=start({key:'rodman'}), b=G.ball;
  const jump=()=>A.aiInput(p,1/60,{noBox:true}).a1;
  Object.assign(b,{x:p.x+.4,y:p.y+.3,z:3.2,vx:.15,vy:-1.3,vz:1.7,noPick:.18});
  assert(jump(),'读准弹法时上升段就能起跳');
  for (const [obj,values] of [[b,{x:p.x+3}],[b,{z:5}],[b,{z:.15,vz:0}],[b,{vx:12}],[b,{lk:{id2:5,t2:G.time+1}}],
    [p,{cd:.18}],[p,{stun:.4}],[p,{stam:0}],[p,{noGrabT:G.time+1}]]) {
    const saved={...obj};
    Object.assign(obj,values);
    assert(!jump(),JSON.stringify(values));
    for (const k of Object.keys(values)) obj[k]=saved[k];
  }
  Object.assign(b,{state:'shot',shot:{kind:'lay',d:1.2,made:false,mk:{out:{an:.3}}}});
  const short=A.rebSpot(b);
  b.shot.made=true; b.shot.mk.out.an=-2;
  assert.deepEqual(A.rebSpot(b),short);
  Object.assign(b.shot,{kind:'shot',d:6});
  assert(A.rebSpot(b).y<short.y-.8);
  console.log('点板双侧 30/60/120 Hz、弱侧反抢、未触球、禁抢、体力、落点与空跳检查通过');
}
if (!report) edges();
if (process.argv.includes('--short')) process.exit();
const total = Number(arg('--count') || 288);
const results = {}, details = {};
for (const key of ['rsheppard','draymond','barkley','rodman','gobert','shaq']) {
  const rows = Array.from({length:total},(_,i)=>sample(key,i));
  details[key]=rows;
  const wins = rows.filter(r=>r.won===5), jumps = rows.filter(r=>r.jump!=null), taps = rows.filter(r=>r.tap===5);
  results[key] = {wins:wins.length,oreb:rows.filter((r,i)=>r.won===5 && i%2).length,jumps:jumps.length,
    first:+(jumps.reduce((s,r)=>s+r.jump,0)/jumps.length).toFixed(2),tips:taps.length,
    own:taps.filter(r=>r.won===5).length,second:taps.filter(r=>r.second).length,
    loose:rows.filter(r=>r.won==null).length};
  if (taps.length) console.log(key,'点板样本',taps.slice(0,10).map(r=>rows.indexOf(r)));
}
console.table(results);
if (arg('--details')) fs.writeFileSync(arg('--details'),JSON.stringify({summary:results,details}));
if (!report && total===288) {
  const {rsheppard,draymond,rodman,barkley,gobert,shaq} = results;
  assert(Object.values(results).every(r=>r.loose===0));
  for (const elite of [rodman,barkley]) {
    assert(elite.wins>draymond.wins && elite.oreb>draymond.oreb && elite.first<draymond.first);
    assert(elite.tips>0 && elite.own>0 && elite.wins<total);
  }
  assert(rodman.second>0 && !barkley.second && !rsheppard.tips);
  assert(gobert.wins>draymond.wins && shaq.wins>draymond.wins);
  for (const other of [shaq,gobert,barkley]) assert(rodman.wins>other.wins,'最高读板能力在同组来球应领先');
}
