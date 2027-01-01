// node qa/jump-foul-contact.cjs [profile.json]
// 弧顶按投篮键，防守人保持举手或按封盖。用同一随机种子对照远扑、打手和干净封盖。
'use strict';
const assert = require('node:assert/strict');
const { loadVersion } = require('./new-shots.cjs');
const profile = process.argv[2] && JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'));
const dt = 1 / 60;

function pointArm(h, a, b) {
  const v = b.map((x, i) => x - a[i]), w = h.map((x, i) => x - a[i]);
  const dot = (x, y) => x.reduce((s, n, i) => s + n * y[i], 0);
  const t = Math.max(0, Math.min(1, dot(w, v) / (dot(v, v) || 1)));
  return Math.hypot(...w.map((x, i) => x - v[i] * t));
}

// 独立找出实际相交的点。手掌至前臂前 20% 用 12.6 cm，其余前臂用 10.6 cm。
// 只在首次打手记录时沿防守前臂取样，不给半径加容差。投篮侧上臂也能被碰到。
function armHit(f, s, side, hands) {
  if (s['hand'+side][2] < s.chest[2]) return false;
  for (const hand of hands) {
    const h = f['hand'+hand], e = f['el'+hand];
    for (let n = 0; n <= 100; n++) {
      const q = h.map((v, i) => v + (e[i] - v) * n / 100);
      const r = n < 20 ? .126 : .106;
      if (pointArm(q, s['hand'+side], s['el'+side]) <= r ||
          pointArm(q, s['el'+side], s['sh'+side]) <= r) return true;
    }
  }
  return false;
}

function shoot(PH, mode, { x = 0, y = 2.1, lead = .12, guard = 'mcdaniels', shooter = 'chazlanier', seed = 87192, drought = 0, fouls = true } = {}) {
  const { game, T3 } = PH, { G, t5: A } = game;
  T3.stop(); game.seed(seed);
  if (mode === 3) {
    const slots = [shooter, 'tatum', 'queta', 'edwards', guard, 'gobert'].map(arch => ({ arch, role: 'human' }));
    T3.start({ slots, local: 0, replay: false, target: 999, fouls });
    Object.assign(T3.T, { acquired: 9, nextPick: Infinity, defTeam: 1, switchAt: Infinity });
  } else {
    game.newGame({ mode: '2p', arch0: shooter, arch1: guard, target: 999, fouls });
    A.checkStep(9);
  }
  const p = G.players[0], d = G.players[mode === 3 ? 4 : 1];
  Object.assign(G, { time: 10, phase: 'live', intro: null, off: 0, needClear: false, shotClock: 18,
    clearOk: null, tape: null, chk: null, illId: -1, foulDrought: drought });
  G.vopt.replay = false;
  for (const q of G.players) Object.assign(q, { x: q.id % 2 ? 6 : -6, y: 3 + 2 * Math.floor(q.id / 2),
    hasBall: q === p, stam: 100, action: null, vx: 0, vy: 0, vz: 0, z: 0, speed: 0, stun: 0, cd: 0, stance: false });
  Object.assign(p, { x: 0, y: A.HOOP.y - 7.1, face: Math.PI / 2, gotT: 8 });
  Object.assign(d, { x, y: p.y + y, face: Math.atan2(-y, -x), stance: true });
  Object.assign(G.ball, { state: 'held', holder: p.id, lastTouch: p.id, x: 0, y: p.y, z: 1.05, dead: false });
  const button = q => {
    const o = A.zeroInp(), a = p.action;
    if (q === p) o.a1 = !a || !a.released && a.t + 1.5 * dt < a.ideal;
    if (q === d) { o.a1 = !!a && !a.released && a.ideal - a.t < lead; o.a3 = !o.a1; }
    return o;
  };
  // 持球帧直接读场上球心。松键时引擎已更新伸臂姿势，球还没进入弹道，
  // 按 heldShotPos 的右手定点跳投分支重建这一瞬的球心。
  function gaps(releasing, touch) {
    const s = PH.dishRig(p), f = PH.dishRig(d), arm = d.action?.verticalArm;
    const hands = arm ? [arm < 0 ? 'L' : 'R'] : ['L', 'R'], palms = hands.map(h => f['hand'+h]);
    const b = !releasing ? [G.ball.x, G.ball.y, G.ball.z] : s.ball && p.pose.shotGather ? s.ball :
      s.handR.map((x, i) => .86*x + .14*s.handL[i] + (i === 2 ? .12 : 0));
    const hand = Math.min(...palms.map(h => pointArm(h, s.elR, s.handR)));
    const ball = Math.min(...palms.map(h => Math.hypot(...h.map((v, j) => v - b[j]))));
    if (touch) {
      assert.equal(!!touch.ball, ball <= PH.render.BALL_R + .12, '首次碰球按该拍的手球距离判定');
      if (!touch.ball) assert(armHit(f, s, touch.side, hands), '首次打手时可见手臂必须相交');
    }
    return { hand, ball, t: action.t };
  }
  let action, hand, ball, release, firstAt;
  for (let i = 0; i < 180; i++) {
    if (!G.lastShot && p.action?.type === 'shot') {
      if (!action) {
        action = p.action;
        // 每名防守人只记最先碰到的部位。松键时双方手位可能已经分离或交错。
        assert(!action.shotTouches?.[d.id]);
        action.shotTouches = new Proxy(action.shotTouches || {}, {
          set(log, id, touch) {
            if (id === String(d.id)) {
              assert(!firstAt && !action.released, '接触只登记一次且在球离手前');
              firstAt = gaps(action.relT != null, touch);
            }
            return Reflect.set(log, id, touch);
          }
        });
        let old = action.released;
        Object.defineProperty(action, 'released', { configurable: true, get() { return old; }, set(v) {
          if (v && !old) release = gaps(true);
          old = v;
        } });
      }
      ({ hand, ball } = gaps(false));
    }
    if (mode === 1) game.tick(dt, button);
    else T3.tick(dt, Object.fromEntries(G.players.map(q => [q.id, button(q)])));
    if (G.lastShot && (G.ft || G.ball.state !== 'shot')) break;
  }
  assert(action && G.lastShot?.who === p.id && action.pts === 3 && action.v === 'set');
  assert(!action.lefty, '此组量右侧投篮前臂');
  const st = G.stats[p.id];
  assert.equal(!!firstAt, !!action.shotTouches?.[d.id]);
  return { hand, ball, release, firstAt, foul: !!action.shootingFoul, by: action.foulDef, defender: d.id, pf: G.stats[d.id].pf || 0,
    first: action.shotTouches?.[d.id], attempts: [st.fga, st.tpa, st.fg, st.tp], blocks: G.stats[d.id].blk,
    last: G.ball.lastTouch, holder: G.ball.holder, dead: G.ball.dead, phase: G.phase, free: G.ft?.id,
    trip: G.ft?.total || 0, and: G.ft?.and || 0, points: G.score[0], blocked: !!G.lastShot.blocked,
    contest: G.lastShot.contest, drought: G.foulDrought };
}

function checkThree(PH, r, andOne, tipped = false) {
  const { game, T3 } = PH, { G, t5: A } = game;
  assert.deepEqual(r.attempts, [1,1,1,1]);
  assert(r.dead && r.holder === -1 && r.last === 0 && !r.blocks && !r.blocked && r.points === 3);
  if (andOne) {
    assert(r.first?.side === 'R' && !r.first.ball && r.foul && r.by === r.defender && r.pf === 1);
    assert(r.phase === 'foul' && r.free === 0 && r.and === 3 && r.trip === 1, '投手获得一次加罚');
  } else {
    if (tipped) assert(r.first?.ball && !r.first.side, '球曾被触及，未形成封盖');
    else assert(!r.first, '无接触三分');
    assert(!r.foul && !r.pf && !r.trip && r.phase === 'dead', '三分入账，无犯规');
    // 继续走到发球，不从最后触球人猜下一回合的球权。
    for (let i=0; i<600 && G.phase==='dead'; i++) {
      if (G.mode==='t3') T3.tick(dt,{}); else game.tick(dt,A.zeroInp);
    }
    assert(G.phase === 'check' && G.off === 1, '正常三分后换防守方发球');
  }
}

function run(PH, legacy, raised = false, stature = false, lift = false, personal = false, air = false) {
  if (profile) PH.TUNE.load(profile);
  const { game } = PH, radius = PH.render.BALL_R + .12;
  assert.equal(radius, .255, '跳投封盖使用 13.5 cm 球半径和 12 cm 触球余量');
  const c1 = game.K.shotJump === .15 && game.K.foulJump === .08;
  const take = shoot.bind(null, PH), madeThree = checkThree.bind(null, PH);
  const oldStrike = { guard: 'booker', x: -.05, y: .9, lead: .10 };
  const framesBeforeRelease = r => Math.round((r.release.t - r.firstAt.t) / dt);
  const oldBlock = { x: -.25, y: 1.05, lead: .12 };
  const gaps = r => [r.hand.toFixed(4), r.ball.toFixed(4)];
  function cleanBlock(clean) {
    assert(clean.release.ball <= PH.render.BALL_R + .12 && clean.release.hand > .126);
    assert(clean.blocked && !clean.foul && !clean.pf && !clean.trip, '手先碰球仍可完成干净封盖');
    assert(clean.first?.ball && clean.blocks === 1 && !clean.points && clean.last === clean.defender);
    assert(!clean.dead && clean.phase === 'live' && clean.holder === -1, '封盖后活球待争抢');
    assert.deepEqual(clean.attempts, [1,1,0,0]);
  }

  // 先回放 306fd33 原站位、原阈值、原计分和球权断言。
  function previous(mode) {
    // 306fd33 的拉尼尔原站位只在 C1 的 3V3 擦到右臂。
    const edge = take(mode, oldStrike);
    assert(edge.ball > .35 && edge.hand > .11 && edge.hand < .16);
    const graze = edge.hand <= .126; // armOverlap 的手掌半径，只用于复核原站位的边缘接触
    if (!profile) assert(!graze, '默认参数下两种模式均未碰到前臂');
    if (c1)
      assert.equal(graze, mode === 3, 'C1 只有 3V3 擦到前臂');
    madeThree(edge, graze);
    const oldOff = take(mode, { ...oldStrike, fouls:false });
    assert(!oldOff.foul && !oldOff.pf && !oldOff.trip);

    // 布克站位、按键和随机种子不变。换成欧文的个人包，右前臂确实进入深接触范围。
    const original = { ...oldStrike, shooter: 'kyrie' };
    const grazeArm = take(mode, original);
    assert(grazeArm.hand < .126 && grazeArm.release.hand < .126 && grazeArm.ball > PH.render.BALL_R + .12);
    madeThree(grazeArm, true);
    // 保留深打手阈值。向投篮侧横移六厘米，持球末帧和松键瞬间都要在九厘米内。
    const strike = { ...original, x: -.11 };
    const touch = take(mode, strike);
    for (const f of [touch, touch.release])
      assert(f.hand < .09 && f.ball > PH.render.BALL_R + .12, '防守手碰到投篮前臂、没碰球');
    madeThree(touch, true);
    for (const pos of [original, strike]) {
      const off = take(mode, { ...pos, fouls: false });
      assert(!off.foul && !off.pf && !off.trip, '关闭犯规时不送罚球');
    }

    // 原 1.05 米边界在松手帧跨过碰撞半径，分别锁定两种模式和两套参数的实际结果。
    const boundary = take(mode, oldBlock);
    assert(boundary.ball > PH.render.BALL_R + .12, '最后持球帧还没碰球');
    const hit = boundary.release.ball <= PH.render.BALL_R + .12;
    if (!profile) assert.equal(hit, mode === 1);
    if (c1) assert.equal(hit, mode === 3);
    if (hit) cleanBlock(boundary); else madeThree(boundary, false);
    cleanBlock(take(mode, { ...oldBlock, y: .95 }));
    const miss = take(mode, { ...oldBlock, y: 1.15 });
    for (const f of [miss, miss.release])
      assert(f.ball > .30 && f.hand > .31, '出手前后既未碰球也没碰手臂');
    madeThree(miss, false);
    const clean = take(mode, { ...oldBlock, x: -.27, y: 1 });
    assert(clean.ball <= PH.render.BALL_R + .12 && clean.hand > .25, '干净封盖先碰球，未碰投篮前臂');
    cleanBlock(clean);
    console.log('306fd33', mode+'v'+mode, '前臂 / 球心距离 (m)', {
      oldStrike:gaps(edge), strike:gaps(touch), boundary:gaps(boundary.release), miss:gaps(miss), block:gaps(clean)
    });
  }

  function airContact(mode) {
    const solo = mode === 1, kyrie = { ...oldStrike, shooter: 'kyrie' };
    const old = [oldStrike, kyrie, {...kyrie,x:-.11}, oldBlock, {...oldBlock,y:.95}, {...oldBlock,y:1.15},
      {...oldBlock,x:-.27,y:1}, {shooter:'durant',guard:'giannis',x:.22,y:1.127,lead:.08},
      {shooter:'lebron',x:.15,y:c1?1.11:1.177,lead:.14},
      {shooter:'banchero',guard:!c1&&solo?'giannis':'mcdaniels',x:!c1&&solo?.15:.16,
        y:c1?(solo?1.044:1.034):(solo?1.092:1.017),lead:!c1&&!solo?.15:.13}];
    const contact=[];
    for(const pos of old){
      const r=take(mode,pos), first=r.first;
      contact.push(first ? (first.ball?'球':first.side)+framesBeforeRelease(r) : '无');
      if(solo && pos===kyrie){
        assert(r.blocked&&first.ball&&!r.foul&&r.blocks===1&&!r.points);
        assert.deepEqual(r.attempts,[1,1,0,0]);
      } else madeThree(r, !!first?.side, !!first?.ball);
    }
    assert.deepEqual(contact,solo ? ['R3','球2','R3','球4','球4','球3','球4',c1?'无':'R1',c1?'球4':'球3','R4'] :
      ['R3','R3','R3','球3','球3','球3','球3','无','球3',c1?'R3':'R5']);
    const light={shooter:'durant',guard:'giannis',x:.22,y:solo?(c1?1.08:1.10):(c1?1.08:1.06),lead:.08};
    const deep={...light,x:solo?.09:.22,y:solo?(c1?1.04:1.08):(c1?1.04:1.02)};
    for(const pos of [light,deep]){
      const r=take(mode,pos);
      for(const f of [r.firstAt,r,r.release]){
        assert(f.ball>radius && f.hand<.126);
        assert(pos===deep ? f.hand<.09 : f.hand>.09,'同一对位复核擦臂与深打手');
      }
      madeThree(r,true);
    }
    for(const pos of [...old.slice(0,3),old[7],light,deep]){
      const off=take(mode,{...pos,fouls:false});
      assert(!off.first && !off.foul && !off.pf && !off.trip);
    }
    const clean=take(mode,solo ?
      {shooter:'durant',guard:c1?'lebron':'giannis',x:c1?.12:.22,y:c1?.86:.94,lead:.12} :
      {shooter:'banchero',guard:'mcdaniels',x:.16,y:c1?1.09:1.12,lead:.12});
    assert(clean.firstAt.ball<=radius && clean.firstAt.hand>.126 && clean.hand>.25 && clean.ball<=radius);
    cleanBlock(clean);
    const pos=solo ? {shooter:'banchero',guard:'giannis',x:.15,y:c1?1.178:1.13,lead:.10} :
      c1 ? {shooter:'lebron',guard:'booker',x:.11,y:1.12,lead:.1} :
        {shooter:'banchero',guard:'mcdaniels',x:.16,y:1.15,lead:.11};
    const edge=take(mode,pos),outside=take(mode,{...pos,y:pos.y+.01});
    assert(edge.ball>radius && edge.firstAt.t===edge.release.t);
    cleanBlock(edge);
    assert(outside.ball>radius&&outside.release.ball>radius);
    madeThree(outside,false);
    const miss=take(mode,{...pos,y:1.6});
    for(const f of [miss,miss.release])assert(f.ball>.30 && f.hand>.31);
    madeThree(miss,false);
    console.log('跨动作复核',mode,contact,gaps(edge.release),gaps(outside.release));
  }
  function current(mode) {
    // 原回合仍跑一遍。拉尼尔、欧文先有接触，松键时手臂已离开原位。
    const kyrie = { ...oldStrike, shooter: 'kyrie' };
    const oldArm = [oldStrike, kyrie, { ...kyrie, x: -.11 }];
    const oldTimes = [];
    for (const pos of oldArm) {
      const r = take(mode, pos);
      assert(r.firstAt.t < r.release.t && r.release.ball <= radius, '先发生接触，松键时防守手也够到球');
      const ballFirst = (personal ? c1 : raised || c1) && mode === 1 && pos === kyrie;
      assert.equal(framesBeforeRelease(r), ballFirst ? 2 : 3, '旧打手站位首触距松键帧数');
      // 同一站位下，起跳抬高后默认单挑也先碰球，并形成干净封盖。
      if (raised && !c1 && ballFirst) cleanBlock(r);
      else madeThree(r, !ballFirst, ballFirst);
      oldTimes.push([r.first.side || 'ball', framesBeforeRelease(r), ...gaps(r.firstAt)]);
    }
    for (const pos of [oldBlock, { ...oldBlock, y: .95 }, { ...oldBlock, y: 1.15 }, { ...oldBlock, x: -.27, y: 1 }]) {
      const r = take(mode, pos);
      assert(r.firstAt.t < r.release.t && r.firstAt.ball <= radius, '原封盖位在上升时先碰球');
      for (const f of [r, r.release]) assert(f.ball > .30 && f.hand > .31, '松键前双方已经分离');
      assert.equal(framesBeforeRelease(r), mode === 1 && pos.y !== 1.15 ? 4 : 3, '旧封盖站位首触距松键帧数');
      madeThree(r, false, true);
      oldTimes.push(['ball', framesBeforeRelease(r), ...gaps(r.firstAt)]);
    }

    if (personal) {
      // 旧的极限封盖点，低跳后防守手更早经过球或手臂，保留原坐标检查首触与结算。
      const oldClean=take(mode,{shooter:'lebron',x:.15,y:c1?1.11:1.177,lead:.14});
      assert.equal(framesBeforeRelease(oldClean),c1?4:3);
      madeThree(oldClean,false,true);
      const oldEdge=take(mode,{shooter:'banchero', guard:!c1&&mode===1?'giannis':'mcdaniels',
        x:!c1&&mode===1?.15:.16, y:c1?(mode===1?1.044:1.034):(mode===1?1.092:1.017), lead:!c1&&mode===3?.15:.13});
      assert.equal(framesBeforeRelease(oldEdge),!c1&&mode===3?5:4);
      madeThree(oldEdge,true);
      const pair={shooter:'durant',guard:'giannis',x:.22,y:1.127,lead:.08};
      const edge=take(mode,pair);
      assert(edge.ball>.35 && edge.hand>.11 && edge.hand<.16);
      madeThree(edge,!c1&&mode===1);
      const light={...pair,y:mode===1?(c1?1.08:1.12):(c1?1.1:1.08)};
      const deep={...pair,x:mode===1?.09:.22,y:c1?1.06:mode===1?1.08:1.04};
      for(const pos of [light,deep]){
        const r=take(mode,pos);
        for(const f of [r.firstAt,r,r.release]) {
          assert(f.ball>radius && f.hand<.126);
          assert(pos===deep ? f.hand<.09 : f.hand>.09,'核对擦臂与深打手');
        }
        madeThree(r,true);
      }
      for(const pos of [...oldArm,pair,light,deep]){
        const off=take(mode,{...pos,fouls:false});
        assert(!off.first && !off.foul && !off.pf && !off.trip);
      }
      const block={shooter:'lebron',x:.15,lead:.1,y:c1?(mode===1?1.27:1.2875):1.29};
      const clean=take(mode,{...block,y:block.y-.01});
      assert(clean.firstAt.ball<=radius && clean.firstAt.hand>.126 && clean.hand>.25 && clean.ball<=radius);
      cleanBlock(clean);
      const boundary=take(mode,block);
      assert(boundary.ball>radius && boundary.firstAt.t===boundary.release.t);
      cleanBlock(boundary);
      const outside=take(mode,{...block,y:block.y+.01});
      assert(outside.ball>radius && outside.release.ball>radius);
      madeThree(outside,false);
      const miss=take(mode,{...block,y:1.48});
      for(const f of [miss,miss.release])assert(f.ball>.30 && f.hand>.31);
      madeThree(miss,false);
      console.log('个人起跳',mode,oldTimes,gaps(boundary.release),gaps(outside.release));
      return;
    }

    // 同一对位、同一按键时机，依次测边缘、擦臂、深打手。每次均核实接触、末帧和松键。
    const pair = { shooter: 'durant', guard: 'giannis', x: .22, y: 1.13, lead: .08 };
    if (raised) {
      // 旧版站位也逐个保留。默认 3V3 的擦臂发生在持球末帧，出球时双方已经分开。
      const original = take(mode, pair);
      assert.equal(original.hand <= .126, !c1 && mode === 1);
      madeThree(original, !c1 && mode === 1);
      for (const pos of [{...pair,y:1.08}, {...pair,x:.09,y:1}]) {
        const r = take(mode, pos);
        // 默认三对三老站位的防守前臂先擦到，掌心还在 12.6 厘米外。gaps 对实际接触逐点核验。
        if (stature && !c1 && mode === 3 && pos.y === 1.08) {
          if (lift) {
            assert(!r.firstAt && r.hand > .126 && r.release.hand > .126);
            madeThree(r, false);
            continue;
          }
          assert(r.firstAt.hand > .126 && r.firstAt.ball > radius && r.first.side === 'R');
        } else assert(r.firstAt.hand < .126 && r.firstAt.ball > radius && !r.first.ball);
        madeThree(r, true);
      }
      pair.y = 1.127;
    }
    if (stature && !c1 && mode === 3) {
      const prior = take(mode, pair);
      assert(prior.ball > .35 && prior.hand > .16);
      madeThree(prior, false);
      pair.y = 1.115;
    }
    const edge = take(mode, pair);
    assert(edge.ball > .35 && edge.hand > .11 && edge.hand < .16);
    const graze = edge.hand <= .126;
    assert.equal(graze, !c1 && mode === 1, '只有默认单挑在末帧擦到前臂');
    madeThree(edge, graze);
    const light = { ...pair, y: raised && !c1 && mode === 3 ? 1.05 : 1.08 };
    const deep = raised && !c1 && mode === 3 ? { ...pair, x: .08, y: .94 } : { ...pair, x: .09, y: 1 };
    if (stature && !c1 && mode === 3) {
      const original = take(mode, deep);
      if (lift) assert(original.firstAt.hand > .09 && original.firstAt.hand < original.release.hand && original.release.hand < .126);
      else assert(original.firstAt.hand < .09 && original.release.hand > .09 && original.release.hand < .126);
      madeThree(original, true);
      // 字母哥在松键时已退至擦臂区。另测詹姆斯提前起跳，三拍都深触前臂。
      Object.assign(deep, { guard:'lebron', x:.12, y:.94, lead:.10 });
    }
    if (lift && mode === 3) {
      // 原位仍打手，但松键时手掌已离开。另取三拍均擦臂的对照点。
      const prior = take(mode, light);
      assert(prior.firstAt.hand < .126 && prior.release.hand > .126);
      madeThree(prior, true);
      light.y = c1 ? 1.06 : 1.02;
    }
    const grazeArm = take(mode, light);
    for (const f of [grazeArm.firstAt, grazeArm, grazeArm.release])
      assert(f.hand > .09 && f.hand < .126 && f.ball > radius, '擦臂，手掌未碰球');
    madeThree(grazeArm, true);
    const strike = take(mode, deep);
    for (const f of [strike.firstAt, strike, strike.release])
      assert(f.hand < .09 && f.ball > radius, '深打手，手掌未碰球');
    madeThree(strike, true);
    for (const pos of [...oldArm, pair, light, deep]) {
      const off = take(mode, { ...pos, fouls: false });
      assert(!off.first && !off.foul && !off.pf && !off.trip, '关闭犯规后不登记打手和罚球');
    }

    const block = { shooter: 'lebron', x: .15, y: 1.11, lead: .14 };
    if (raised && !c1) {
      cleanBlock(take(mode, block));
      block.y = 1.15;
      if (stature) {
        const prior = take(mode, block);
        assert(prior.ball <= radius && prior.hand > .126 && prior.hand < .25);
        cleanBlock(prior);
        block.y = 1.17;
        if (lift) {
          const same = take(mode, block);
          assert(same.hand > .24 && same.hand < .25 && same.ball <= radius);
          cleanBlock(same);
          block.y = 1.177;
        }
      }
    }
    const clean = take(mode, block);
    assert(clean.firstAt.ball <= radius && clean.firstAt.hand > .126, '首次触球时手掌与投篮前臂也分开');
    assert(clean.ball <= radius && clean.hand > .25, '干净封盖先碰球，未碰投篮前臂');
    cleanBlock(clean);
    const miss = take(mode, { ...block, y: 1.31 });
    for (const f of [miss, miss.release])
      assert(f.ball > .30 && f.hand > .31, '出手前后既未碰球也没碰手臂');
    madeThree(miss, false);

    // 两套参数、两种模式均要跨过碰撞半径，并与同一人后退一厘米的未触球回合对照。
    const pos = { shooter: 'banchero', x: .16, y: c1 ? 1.12 : mode === 1 ? 1.063 : 1.045, lead: .13 };
    if (raised) {
      for (const y of [pos.y, pos.y+.01]) {
        const old = take(mode, {...pos,y});
        assert(!old.first && old.ball > radius && old.release.ball > radius, '原边界站位已经够不到球');
        madeThree(old, false);
      }
      // 重新从实际手球距离定位松键当拍的边界，同一防守人只后退 1 cm。
      if (c1) pos.y = mode === 1 ? 1.095 : 1.091;
      else if (mode === 3) Object.assign(pos, { y:1.055, lead:.15 });
      else Object.assign(pos, { x:.15, y:1.135, guard:'giannis' });
    }
    if (stature) {
      // 原两点逐一保留。球抬高后两处均未触及，向投手移近再做同一厘米的正反对照。
      for (const y of [pos.y, pos.y+.01]) {
        const prior = take(mode, {...pos,y});
        assert(!prior.first && prior.ball > radius && prior.release.ball > radius);
        madeThree(prior, false);
      }
      pos.y = c1 ? (mode === 1 ? 1.081 : 1.074) : (mode === 1 ? 1.122 : 1.043);
    }
    if (lift) {
      // 原来恰能盖到的两处也逐帧核实。只移动防守人重测新的触球边界。
      for (const y of [pos.y, pos.y+.01]) {
        const prior = take(mode, {...pos,y});
        assert(!prior.first && prior.ball > radius && prior.release.ball > radius);
        madeThree(prior, false);
      }
      pos.y = c1 ? (mode === 1 ? 1.044 : 1.034) : (mode === 1 ? 1.092 : 1.017);
    }
    const boundary = take(mode, pos);
    assert(boundary.ball > radius && boundary.firstAt.t === boundary.release.t, '松手这一拍首次碰球');
    cleanBlock(boundary);
    const outside = take(mode, { ...pos, y: pos.y + .01 });
    assert(outside.ball > radius && outside.release.ball > radius, '后退一厘米始终够不到球');
    madeThree(outside, false);
    console.log(lift ? '当前版' : stature ? 'b40d748' : raised ? '8bcf2ec' : '6f288f8', mode+'v'+mode, '首触部位 / 提前帧 / 掌心距投篮前臂和球心 (m)', oldTimes, {
      edge: gaps(edge), graze: gaps(grazeArm), deep: gaps(strike), clean: gaps(clean),
      boundary: [gaps(boundary), gaps(boundary.release)], outside: gaps(outside.release), miss: gaps(miss)
    });
  }

  for (const mode of [1, 3]) {
    const far = take(mode), dry = take(mode, { seed: 61, drought: 7 });
    assert(far.hand > .65 && far.ball > .65 && far.contest > .3, '远扑真实干扰但没接触');
    assert(!far.first && !far.foul && !far.trip && !far.pf && far.points === 3, '远扑不送加罚');
    assert(!dry.first && !dry.foul && dry.drought === 7, '无接触不累计罚球荒');

    const short = take(mode, { x: .58, y: 1 });
    assert(!short.first && short.ball > PH.render.BALL_R + .12 && !short.blocked && !short.foul, '没够到球或手臂不能判封盖或打手');
    if (legacy) previous(mode); else if (air) airContact(mode); else current(mode);
  }
  const contest = take(1, { lead: 0, seed: 2494568, y: 1.85 });
  assert(!contest.first && contest.contest > .2 && !contest.foul && !contest.trip, '一对一原地举手不会隔空犯规');
}

run(loadVersion('306fd33'), true);
run(loadVersion('6f288f8'), false);
run(loadVersion('8bcf2ec'), false, true);
run(loadVersion('b40d748'), false, true, true);
run(loadVersion('e4d01d9'), false, true, true, true);
run(loadVersion('51f5501'), false, true, true, true, true);
run(require('./replay-record.cjs').load(), false, true, true, true, true, true);
console.log('PASS 1v1 and 3v3 jump-shot contact, legal block and and-one');
