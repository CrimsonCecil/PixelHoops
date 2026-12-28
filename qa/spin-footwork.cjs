// 正前试探、回中再斜前走真人右摇杆输入；采样同一进度的旋身、轴脚和控球落点。浏览器也可复用场景。
(function (root) {
  function stage(PH, key, options = {}) {
    const gm = PH.game, G = gm.G, A = gm.t5, T = PH.T3, train = !!options.train;
    T.stop(); gm.seed(7);
    if (train) { G.train.role = 'off'; G.train.dummy = 'stand'; gm.newGame({ mode: 'train', arch0: key, arch1: 'white' }); }
    else T.start({ local: 0, replay: false, clock: 24, slots: [key, 'herb', 'jokic', 'white', 'joe', 'kessler'].map(arch => ({ arch, role: 'human' })) });
    if (!train) A.checkStep(2);
    Object.assign(G, { phase: 'live', time: 5, off: 0, intro: null, chk: null, replay: null, tips: null, needClear: false, shotClock: 20 });
    const p = G.players[0], d = G.players[train ? 1 : 3], angle = (options.angle ?? 28) * Math.PI / 180, gap = options.gap ?? 1.12;
    G.players.forEach((q,i) => Object.assign(q, { x: i % 2 ? 6 : -6, y: 9+i/3, vx: 0, vy: 0, speed: 0, z: 0, vz: 0, hasBall: q === p, action: null, cd: 0, stun: 0 }));
    Object.assign(p, { x: 0, y: 5.6, opp: d, face: Math.PI/2, hand: options.hand ?? 1, gather: false, gaUsed: true, dribDead: false, stam: 100 });
    Object.assign(d, { x: gap*Math.sin(angle), y: p.y+gap*Math.cos(angle), face: -Math.PI/2, opp: p, off: false, stun: 1 });
    Object.assign(G.ball, { state:'held', holder:p.id, x:p.x, y:p.y, z:1, lastTouch:p.id, dead:false, cT:0 });
    const dt = options.dt || 1/120, z = A.zeroInp();
    const tick = (down,deg=options.stick||0, more={}) => {
      const rad=deg*Math.PI/180;
      const o = down ? { ...z, rs:true, rsPad:true, a3:true, dx:Math.sin(rad), dy:Math.cos(rad) } : z;
      const inp={...o,...more};
      if (train) gm.tick(dt, q => q === p ? inp : z); else T.tick(dt, {0:inp});
    };
    const start = () => {
      for (let i=0;i<6&&!p.action;i++) tick(i<2);
      if (!p.action || p.action.type !== 'move') throw Error('没有通过运球输入出招：'+key);
      return p.action;
    };
    const takeoff=[0,0];
    const spin = (deg=45) => {
      for(let i=0;i<10&&!p.action;i++) tick(i<2,0);
      if(p.action?.mv!=='prep') throw Error('正前没有原地试探：'+key);
      tick(false);
      for(let i=0;i<75&&p.action?.kind!=='spin';i++){takeoff[0]=p.x;takeoff[1]=p.y;tick(i<2,deg);}
      if(p.action?.kind!=='spin') throw Error('两次快拨没有转身：'+key);
      return p.action;
    };
    return { p, d, G, tick, start, spin, takeoff };
  }
  if (typeof module === 'object') module.exports = { stage }; else root.SpinReview = { stage };
})(typeof window === 'undefined' ? globalThis : window);

if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict'), PH = require('./replay-record.cjs').load(), gm = PH.game, { stage } = module.exports;
  if (process.argv[2]) PH.TUNE.load(JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8')));
  // 不同起拍相位都从最后一次护球连回常规运球，不能一帧跳回地板。
  for (const key of ['kyrie','luka','shaq','joe']) for (const phase of [0,Math.PI/2]) {
    const {p,d,G,tick,spin}=stage(PH,key,{angle:28,hand:1,dt:1/120});
    p.drib=phase;
    const a=spin(-45); d.x=6; d.y=12;
    const pos=()=>[G.ball.x,G.ball.y,G.ball.z];
    let prev=pos();
    for(let i=0;i<210 && p.action===a;i++){ prev=pos(); tick(false); }
    assert(!p.action && p.hasBall,key);
    for(let i=0;i<12;i++){
      const now=pos();
      assert(Math.hypot(...now.map((v,j)=>v-prev[j]))<.16,key+' 转身收球跳位');
      prev=now;tick(false);
    }
  }
  const result = {};
  for (const [key, style] of [['kyrie','quick'],['luka','pause'],['shaq','power'],['joe',undefined]]) {
    const shots = [];
    for (const mirror of [1,-1]) {
      const {p,d,G,tick,spin,takeoff} = stage(PH,key,{angle:28*mirror,hand:mirror});
      const a = spin(-45*mirror); assert.equal(a.kind,'spin'); assert.equal(a.spin,style); assert.equal(p.hand,mirror,'起转时球还在原手');assert.equal(a.h1,-mirror);
      assert.ok(Math.abs(a.dx+Math.SQRT1_2*mirror)<1e-8 && Math.abs(a.dy-Math.SQRT1_2)<1e-8); assert.equal(gm.spinRead(p),''); assert.equal(gm.spinCue(p),null,'比赛中不出训练提示');
      // 第一帧判完动作后移走防守人，只测步法，不把身体碰撞误记作转身脚滑。
      d.x = 6; d.y = 12;
      let held=0, slip=0, yaw36, yaw69, lastFace=a.f0, rot=0, minZ=9, footFrames=0, bounces=0, caught=0, wrap=0;
      gm.setAudioSink((kind,name) => { if (kind==='play' && name==='bounce') bounces++; });
      while (p.action===a && held++<220) {
        const u=a.t/a.T, delta=Math.atan2(Math.sin(p.face-lastFace),Math.cos(p.face-lastFace));rot+=Math.abs(delta);lastFace=p.face;
        wrap=Math.max(wrap,-mirror*((p.x-takeoff[0])*a.dy-(p.y-takeoff[1])*a.dx));
        if (u>=.36 && yaw36==null) yaw36=rot;
        if (u>=.69 && yaw69==null) yaw69=rot;
        minZ=Math.min(minZ,G.ball.z);assert.ok(Number.isFinite(G.ball.x+G.ball.z+p.x+p.face+p.pose.lean));
        const top=style==='quick'?.54:style==='pause'?.48:.52;
        if (style && (Math.abs(u-top)<.016 || u>.975)) {
          const rig=PH.dishRig(p), b=G.ball;
          const gap=Math.min(...['L','R'].map(sd=>Math.hypot(rig['hand'+sd][0]-b.x,rig['hand'+sd][1]-b.y,rig['hand'+sd][2]-b.z)));
          assert.ok(gap<.23,'接回球时应够到球面：'+key+' '+gap); caught++;
        }
        if (Math.abs(p.pose.spinW)>.998 && u>.05) {
          const side=a.h0>0?'R':'L', foot=PH.footTarget(p,side);footFrames++;
          slip=Math.max(slip,Math.hypot(foot[0]-a.pivotX,foot[1]-a.pivotY));
          const old=PH.footTarget({...p,action:null,pose:{...p.pose}},side);
          assert.ok(Math.hypot(...foot.map((v,i)=>v-old[i]))<.001,'只有姿势的录像帧仍钉在同一落点');
        }
        tick(false);
      }
      assert.equal(p.hand,-mirror,'绕行结束后接到出口侧的手');
      assert.ok(held<220 && held>10 && !p.pose.spinW, '动作结束清除支撑脚');
      assert.ok(wrap>.12 && Math.abs((p.x-takeoff[0])*a.dy-(p.y-takeoff[1])*a.dx)<.015 && p.y>5.9, '保留弧线，落点沿第二拨');
      assert.ok(a.spin ? footFrames>=5 && slip<.085 : !footFrames, '轴脚稳定：'+key+' '+slip);
      if(a.spin) { assert.ok(minZ<.24 && caught>0, '控球有真实落地和回手：'+key+' '+minZ); assert.equal(bounces,2,'两次低拍各响一声'); }
      gm.setAudioSink(null);
      shots.push({ yaw36, yaw69, slip, dist:Math.hypot(p.x,p.y-5.6), minZ, footFrames });
    }
    assert.ok(Math.abs(shots[0].dist-shots[1].dist)<.13,'左右出转位移对称');
    result[key]=shots[0];
  }
  assert.ok(result.kyrie.yaw36>result.luka.yaw36+.7 && result.shaq.yaw36>result.luka.yaw36+.28,'欧文先转髋，东契奇先卖肩，力量包稳步转');
  assert.ok(result.luka.yaw69-result.luka.yaw36>1.8,'停顿后确实加速转过来');
  for(const [key,opts,want] of [
    ['kyrie',{gap:1,angle:0},'prep'],['kyrie',{gap:4},'prep'],['shaq',{gap:1,angle:155},'prep'],
    ['kyrie',{gap:2.3,stick:48,hand:-1},'btbx'],['kobe',{gap:2.3,stick:48,hand:-1},'spin']]) {
    const {p,start,tick}=stage(PH,key,{...opts,train:true});
    assert.equal(gm.spinCue(p),null,'静止时不因有人贴近就画出口');const a=start();assert.equal(a.mv||a.kind,want);
    if(want==='prep'){assert.match(gm.spinRead(p),/撤脚犹豫/);tick(false);assert.equal(gm.spinCue(p).choices.length,2);}
    else if(want==='spin'){assert.match(gm.spinRead(p),/招牌斜前/);assert.ok(gm.spinCue(p).x>p.x);}
    else assert.match(gm.spinRead(p),/单拨斜前/);
  }
  PH.TUNE.set('l1_spinNear',.8);
  for(const gap of [.95,3.5]){const s=stage(PH,'joe',{gap,train:true});Object.assign(s.p.r,{hnd:.35,str:.55});assert.equal(s.spin(-45).kind,'spin');}
  assert.match(gm.spinHelp(),/回中/);assert.match(gm.moveSet({r:gm.ARCH.kobe,arch:gm.ARCH.kobe}).pk.spin,/非持球手斜前/);
  const interrupted=stage(PH,'kyrie',{gap:1}), cut=interrupted.spin(45);
  while (cut.t/cut.T<.12) interrupted.tick(false);
  PH.T3.tick(1/60,{0:{...gm.t5.zeroInp(),a1:true}});
  assert.equal(interrupted.p.action?.type,'shot');assert.ok(!interrupted.p.pose.spinW,'干拔取消后不留支撑脚');
  const gathered=stage(PH,'kyrie',{gap:1,train:true});gathered.p.gather=true;
  assert.equal(gm.spinCue(gathered.p),null);assert.equal(gathered.start().kind,'jab');assert.match(gm.spinRead(gathered.p),/合球/);
  assert.equal(PH.TUNE.meta('l1_spinNear').cat,'drib');
  // 全场的比赛输入同样进入共享的 A.step；切回放机位相当于把位置和面向一起旋转。
  PH.T3.stop();
  for (const [home,key,style] of [['GSW','curry','quick'],['LAL','luka','pause'],['LAL','kessler','power']]) {
    PH.T5.start({home,away:'BOS',human:0});
    const G=gm.G,P=G.players,p=P.find(q=>q.arch.key===key),d=P.find(q=>q.tm!==p.tm),A=gm.t5;
    Object.assign(G,{phase:'live',off:p.tm,needClear:false,chk:null}); P.forEach(q=>Object.assign(q,{off:q!==p&&q!==d,hasBall:q===p}));
    Object.assign(p,{x:0,y:6,opp:d,z:0,speed:0,vx:0,vy:0,face:Math.PI/2,hand:1,action:null,stun:0,cd:0,ctrl:'p1',gather:false});
    Object.assign(d,{x:.4,y:7,stun:1,opp:p});Object.assign(G.ball,{state:'held',holder:p.id,dead:false,cT:0});
    const step=(x,y)=>A.step(P.map(q=>q===p&&y?{...A.zeroInp(),rs:true,rsPad:true,a3:true,dx:x,dy:y}:A.zeroInp()),1/120);
    step(0,1);step(0,0);
    for(let i=0;i<65&&p.action?.kind!=='spin';i++)step(i<2?.707:0,i<2?.707:0);
    for(let i=0;i<6;i++)step(0,0);
    assert.equal(p.action?.spin,style);const side=p.action.h0>0?'R':'L', foot=PH.footTarget(p,side);
    const turned=PH.footTarget({...p,x:p.y,y:-p.x,face:p.face-Math.PI/2,action:null,pose:{...p.pose}},side);
    assert.ok(Math.hypot(turned[0]-foot[1],turned[1]+foot[0],turned[2]-foot[2])<.001,'全场换机位仍踩同一点');
    PH.T5.stop();
  }
  console.table(result);
  console.log('PASS: three spin styles, standard spin, mirrored exits, pivot and replay pose, practice setup, explicit spins and independent contact.');
}
