// 3V3「米切尔等 12-07 19:04」1:08.28，恢复硬直前最后一帧。JS 与浏览器共用同一段比赛推进。
(() => {
  const roster = ['mitchell', 'mcdaniels', 'clingan', 'white', 'zion', 'kessler'];
  const players = [ // x、y、水平速度、朝向、剩余硬直
    [-5.785,7.164,0,0,-3.448,0], [6.734,7.946,0,0,-4.070,0.022], [4.543,7.673,0.251,-2.094,5.496,0],
    [4.066,9.152,0,0,6.772,0.017], [5.854,8.012,4.669,-0.090,-0.019,0], [0.456,7.678,6.378,0.289,0.048,0]
  ];
  function trial(PH, scene = 'race', draw = () => {}, frame) {
    const { game, T3 } = PH, { G, t5: A } = game, dt = 1/60;
    T3.stop(); game.seed(7);
    T3.start({ slots: roster.map((arch, i) => ({ arch, role: i === 2 ? 'human' : 'cpu' })), local: 2, replay: false, clock: 24 });
    Object.assign(G, { time: 74.15, phase: 'live', off: 0, score: [6,6], shotClock: 15, needClear: false, intro: null, chk: null, tape: null });
    Object.assign(G.fx, { hit: 0, slow: 0 });
    const B = G.ball, P = G.players, m = P[1], z = P[4], start = G.time;
    P.forEach((p, i) => {
      const [x,y,vx,vy,face,stun] = players[i];
      Object.assign(p, { x,y,vx,vy,z:0,vz:0,face,stun,speed:Math.hypot(vx,vy),stunK:'daze',stam:100,action:null,hasBall:false,gather:false });
      if (frame) {
        Object.assign(p, JSON.parse(JSON.stringify(frame.p[i])));
        if (p.armS) p.armSv = [0,0];   // 录像保存手臂拉伸量，不保存弹簧速度
      }
    });
    if (!frame) Object.assign(m.pose, {lean:0.10,lA:0.18,lB:0.321,lS:0.12,rA:0.20,rB:0.34,rS:0.13,aLp:0.33,aLq:0.24,aLe:0.60,aRp:0.32,aRq:0.301,aRe:0.35});
    Object.assign(B, { state:'loose',holder:-1,x:7.611,y:8.014,z:0.13,vx:0.429,vy:-0.080,vz:0,dead:false,wasShot:false,noPick:0,
      handleDrop:true,poke:{by:z.id,from:m.id,t:start-0.67},lastTouch:z.id,shot:null });
    if (scene !== 'race') {
      for (const p of P) if (p !== m && p !== z) Object.assign(p, { x:-5+p.id*0.7, y:4, vx:0,vy:0 });
      Object.assign(z, {x:-3,y:10,vx:0,vy:0});
      if (scene === 'hold') Object.assign(m,{x:6.57});
      if (scene === 'defense') Object.assign(z,{x:7.13,y:8.30,face:-0.5});
      if (scene === 'out') Object.assign(B,{x:7.68,vx:3});
    }
    let contact = null, early = null, last = [B.x,B.y,B.z], peak = 0, holdGap = 0, finished = false;
    // 抢断命中有定格和慢放。完整检查原来的 16 / 23 个比赛帧，不能用展示帧提前截断。
    for (let i=1; i<=180 && G.time-start<65*dt; i++) {
      if (scene === 'race') T3.tick(dt, {2:A.zeroInp()});
      else A.step(P.map(p => {
        const inp = A.zeroInp();
        if (scene === 'chase' && p === m) { inp.mx = p.x < 7.30 ? 1 : 0; }
        return inp;
      }),dt);
      const held = B.state === 'held' && !G.chk && G.phase === 'live', p = held ? P[B.holder] : m;
      const k = PH.dishRig(p), gap = Math.min(...[k.handL,k.handR].map(h => Math.hypot(h[0]-B.x,h[1]-B.y,h[2]-B.z)));
      const now = [B.x,B.y,B.z], moved = Math.hypot(...now.map((v,j) => v-last[j]));
      if (i === 2) early = { state:B.state, holder:B.holder, x:B.x, gap };
      if (!contact && held) contact = { frame:i,id:p.id,t:G.time-start,gap,body:Math.hypot(p.x-B.x,p.y-B.y),x:B.x };
      const elapsed = contact ? G.time-start-contact.t : 0;
      if (held && contact && elapsed <= 16*dt+1e-8 && p.id === contact.id) {
        peak = Math.max(peak,moved);
        if (B.scoop) holdGap = Math.max(holdGap,gap);
      }
      if (held && contact && !B.scoop) finished = true;
      draw({ G, i, gap, contact });
      if (G.phase !== 'live' || contact && elapsed >= 23*dt-1e-8) break;
      last = now;
    }
    return { early,contact,peak,holdGap,finished,phase:G.phase,off:G.off,stl:G.stats[z.id].stl,tov:G.stats[m.id].tov };
  }
  if (typeof module === 'object' && module.exports) module.exports = { trial };
  else window.DropContactQA = { trial };
})();
if (typeof require === 'function' && require.main === module) {
  const fs = require('node:fs'), assert = require('node:assert/strict'), { load } = require('./replay-record.cjs');
  const { trial } = module.exports, config = process.argv[2] && JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  for (const c of config ? [null,config] : [null]) {
    const ph = load(null,()=>0.5); if (c) ph.TUNE.load(c);
    const run = mode => trial(ph,mode), [race,hold,chase,defense,out] = ['race','hold','chase','defense','out'].map(run);
    console.log(c ? 'C1' : '默认',JSON.stringify({race,hold,chase,defense,out}));
    assert.equal(race.early.state,'loose','原录像判回的那一帧仍然是自由球');
    assert(race.early.x > 7.611 && race.early.gap > 0.6,'球仍向边线滚，不向未碰球的人回拉');
    assert.equal(hold.contact,null,'站在够不着的地方不获球权');
    for (const r of [race,chase,defense]) {
      assert(r.contact && r.contact.gap <= ph.render.BALL_R + 1e-6,'画出的手先碰到球面');
      assert(r.holdGap <= ph.render.BALL_R + 1e-6 && r.peak < 0.26 && r.finished,'球贴手收稳，没有跨距离跳回');
    }
    assert.equal(chase.contact.id,1); assert.equal(chase.tov,0);
    assert.equal(defense.contact.id,4); assert.equal(defense.stl,1); assert.equal(defense.tov,1);
    assert(!out.contact && out.phase !== 'live' && out.stl === 0,'先出边线时不判捡回，也不记抢断');
  }
}
