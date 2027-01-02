// PIXEL HOOPS - 3V3 电脑球员攻防。每人独立观察、比较机会，再提交一份输入。
(function () {
  'use strict';
  const PH = window.PH;
  // 观察层。每帧锁定同一份站位，余光间隔采样，看不见的人只保留短期记忆。

  const H = PH.game.t5.HOOP;
  const limit = (v, l, h) => Math.max(l, Math.min(v, h));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const point = (p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy });
  const fix = (src, fields) => Object.freeze(Object.fromEntries(fields.split(' ').map((k) => [k, limit(src[k] ?? 0, 0, 1)])));
  // 发起排序与外围持球意愿分开。高位策应者可以主动拿球而不爱运过人，低位核心照常在禁区要球。
  const leadRating = (r, play) => .46*play.initiate + .32*r.hnd + .22*play.create;
  const support = play => clamp((.54-play.create)/.4)*clamp((.65-play.initiate)/.4)*
    clamp((play.relay-.46)/.28)*clamp((.85-play.spot)/.3);
  const organizer = q => q.r.hnd >= .62 && q.lead >= .49;
  // 与普通场开球代接共用控球和发起优势。终结者自己清球或轮到接开球时，第二持球点也可以接手。
  const leadEdge = (q,base,lead=q.lead) => q.r.hnd>=.62 && lead>base+.14;
  const relayTarget = (p,q) => leadEdge(q,p.lead) && (organizer(q) || p.restart && p.lastFrom==null);
  // 自行清球、接开球都没有本方来球人，不虚构回传或接投状态。
  const resetTouch = p => p.lastFrom!=null || p.restart;
  // 自动战术沿用原来的分工。其他战术保留点名核心和已启动的配合。
  const relayRole = (view,p) => p.support>.35 && (view.signal==='auto' ||
    resetTouch(p) && p.id!==view.core && !view.pick && (!view.link || view.link.returnBall));
  function profile(p, GM) {
    const play = GM.playProfile(p.arch);
    return Object.freeze({
      id: p.id,
      tm: p.tm,
      pos: p.arch.pos,
      style: GM.styOf(p),
      type: GM.ptOf(p),
      catchZone: p.arch.catchZone,
      play, lead:leadRating(p.r,play), support:support(play),
      kit: handleKit(p, GM, play),
      h: p.h,
      r: fix(p.r, 'hnd spd three mid close lay dunk str post hook fade sdunk oreb blk intD'),
      t: fix(p.tendency, 'pass passIQ vision accuracy shot iq move')
    });
  }
  // 只取前一拍已表现的髋肩偏向，不看对手摇杆、下一招或防守计划。
  function visibleLean(p) {
    const w = p.pose.weightShift;
    if (!w || p.action || p.z > 0 || p.stun || p.recT > PH.game.G.time) return null;
    const yaw = p.face+(p.pose.yaw || 0), c = Math.cos(yaw), s = Math.sin(yaw);
    return {x:w.front*c+w.side*s, y:w.front*s-w.side*c};
  }
  function eyes() {
    return { gaze: undefined, look: null, seen: new Map() };
  }
  // 扭头到极限后还可以斜眼看。无球跑位能侧开肩回看，带球时要给运球手留空间。
  const neckLimit = 1.36, eyeLimit = .5;
  const peripheralAngle = vision => ((89 + vision * 37) * Math.PI) / 180;
  const shoulderLimit = p => p.hasBall ? .76 : .98;
  const canTurn = p => !p.stun && !p.action && !p.post && !p.screen3 && !p.pose.passHands &&
    !p.pose.laneTwist && !p.pose.stealTwist && p.z<.05;
  function sight(axis, goal, shoulders=0) {
    const span = neckLimit + eyeLimit + shoulders;
    return wrap(axis + limit(wrap(goal - axis), -span, span));
  }
  function trackPoint(p, gaze, target, vision, dt) {
    if (p.fixedLook!=null) return p.fixedLook;
    const aim = target ? Math.atan2(target.y - p.y, target.x - p.x) : p.face;
    const turn = (3.6 + 2.4 * vision) * dt;
    return wrap(gaze + limit(wrap(aim - gaze), -turn, turn));
  }
  function turnGaze(p, gaze, target, vision, dt) {
    return sight(PH.torsoYaw(p),trackPoint(p,gaze,target,vision,dt));
  }
  // 抛投在落脚后仍会向前滑行。起步、收步和腾空沿用比赛的空气阻力及各自剩余的飞行时间。
  function floatPoint(plant,speed,travel) {
    // 运动中接球沿用 layJump 的默认滑行速度，原地起跳的零速度仍是零。
    return offset(plant,axis(plant,H),(speed ?? 2.4)*travel);
  }
  function makeSnapshot({ G, A, GM, T, jumperDelay }, profiles, checkOwner) {
    return Object.freeze(
      G.players.map((p) => {
        const afterClear = p.hasBall && G.clearOk != null && G.clearOk >= p.gotT;
        const ready = !!(!T.pass && p.hasBall && !p.action && !p.off && p.stun <= 0 && p.z <= 0.05);
        // 摘板后脚已落地也可能还在恢复。与 tryStart 共用落地限制，此时仍能按传球规则出球。
        const recovering = !T.pass && p.hasBall && !p.action && !p.off && p.stun>0;
        const canAct = ready && !A.landLocked(p);
        const canDribble = canAct && p.cd <= 0 && !p.dribDead && !p.prev.a3 && p.stam > GM.ST.act;
        const shotDelay = jumperDelay(p);
        const plan = canAct && (p.cd <= 0 || p.uuShot && shotDelay <= 0) && !p.prev.a2 ? A.finPlan(p) : null;
        const finishPick = plan && !p.uuShot && legalFinish(A, p, profiles[p.id], plan);
        const step = p.hasBall && GM.K.uuCpu > 0 && A.hasUpStep(p);
        const a = p.action,
          pull = PH.AirPass.readingShot(a,true),
          postStep = a?.type === 'move' && a.kind?.startsWith('post'),
          dribble = p.hasBall && a?.type === 'move' && !postStep && !p.post && !p.gather && !p.dribDead,
          timing = p.hasBall && !G.needClear && !p.stun && !a?.alley && !a?.postUnder &&
            (pull || a?.type === 'layup' || a?.type === 'dunk') && PH.AirPass.timing(p);
        const float = dribble && !T.pass && A.floatWindow(p);
        const chain =
          dribble &&
          a.T > 0 &&
          // 等第一步重心和换手落下再接反向手势，不在蹬出前截断。
          a.t >= a.T * Math.max(GM.K.mvDead, a.cw || 0.55, 0.54) &&
          (p.hand === a.h1 || a.t > a.T * 0.68) &&
          a.t < a.T * 0.87 &&
          !p.buf &&
          !p.prev.a3 &&
          p.stam > GM.ST.act &&
          p.stun <= 0 &&
          p.z < 0.05;
        return Object.freeze({
          ...profiles[p.id],
          ...point(p),
          face: p.face,
          torso: PH.torsoYaw(p),
          canTurn: canTurn(p),
          fixedLook: p.pose.dishLook!=null || p.pose.stripLook!=null || p.pose.shotLook!=null ? PH.headYaw(p) : null,
          body: A.powOf(p),
          stance: !!p.stance,
          lean: visibleLean(p),
          post: !!p.post,
          postReady: canAct && !p.postFaceLock,
          postFakes: p.postFakeN || 0,
          pushed: p.hasBall && p.post && p.sealT >= p.gotT && G.time-p.sealT < .36,
          postStep,
          stun: p.stun || 0,
          down: p.stunK === 'fall' && p.stun > 0,
          screened: Math.max(0, (p.screenSlow3 || 0) - G.time),
          hasBall: p.hasBall,
          gaze:PH.headYaw(p),
          shown:p.pose.showBall?.w || 0,
          highPickup:a?.type==='layup' && p.hasBall && !p.grip?.gather && G.ball.z>p.z+.8*p.h,
          boardWait: ready && !G.needClear && p.rebLandEnd > G.time ? p.rebLandEnd - G.time : 0,
          human: p.ctrl !== 'cpu',
          // 已经运过球，底线假投时队友就能看到他收球，接应不必等举球动作结束。
          gathered: p.hasBall && (!!p.dribDead || !!p.uuShot) && (!a || a.type === 'fake' && deepSide(p)),
          // 按本人投篮动作和接球准备估算起手时间，不能把所有运球和接球都算成同一拍。
          driftSpan: canAct && p.speed > 3 ? A.driftSpan3(p) : 0,
          jumpLead: ready || float?.pull || a?.type === 'fake' ? A.jumpLead3(p, 1 / 60, false, ready ? shotDelay : 0) : 0,
          catchLead: ready && !p.catchDribbled && p.passCatchT != null ? A.jumpLead3(p, 1 / 60, true) : 0,
          range: ready || dribble || a?.type === 'fake' ? A.deepStart(p) : 0,
          stam: p.stam,
          fatigue: clamp((GM.ST.fat0-p.stam)/Math.max(1,GM.ST.fat0-GM.ST.low)),
          z: p.z,
          // 滞空中的人不能立即再次蹬地，只把可见的高度和速度换算成预计落地时间。
          flight: p.z > 0.05 ? A.airTimeLeft(p) : 0,
          jump: A.alleyProfile(p),
          foot: p.hasBall
            ? {
                willing: !p.post && !p.dribDead && p.stam > GM.ST.act && GM.K.aiFake0 > 0,
                // 停球仍能原地举球，不能恢复运球或接上篮脚步。
                retry: !p.post && !p.uuShot && p.stam > GM.ST.act && GM.K.aiFake0 > 0
                  ? GM.styK(p, 'mP') * Math.sqrt(GM.K.aiFake0 / 0.06) : 0,
                bias:
                  limit(0.08 * Math.log(Math.max(0.001, (GM.K.aiFake0 * GM.K.uuCpu) / 0.015)), -0.35, 0.15) -
                  0.2 * limit(1 - (G.time - (p.fakeT ?? -60)) / 40, 0, 1),
                pumpBias: 0.065 * Math.log(Math.max(0.001, GM.K.aiFake0 / 0.06)) -
                  0.15 * limit(1 - (G.time - (p.fakeT ?? -60)) / 15, 0, 1),
                usedDribble: p.catchDribbled || p.gaUsed,
                badge: GM.btier(p, 'fakes') / 4,
                quality: A.uuQuality(p),
                duration: A.upStepTime(p),
                span: step ? A.upStepSpan(p, 'uuLeft') : 0,
                forward: step ? A.upStepSpan(p, 'uuForward') : 0,
                back: step ? A.upStepSpan(p, 'uuBack') : 0,
                edge: GM.K.mvEdge,
                radius: GM.K.bdR,
                scoop: step ? A.stepScoopRange() : 0,
                probe: step ? A.stepFakeReach(p) : 0,
                elapsed: a?.type === 'fake' ? a.t : 0,
                stepFake: a?.type === 'fake' && !!a.stepFake,
                pivot:
                  a?.type === 'fake' && a.t >= 0.08 && !a.postFake && p.gather && !p.prev.a3 &&
                  (!a.stepFake || G.time + 1 / 60 >= a.stepFake.at + a.stepFake.T) && A.canUpStep(p, G.time + 1 / 60)
              }
            : null,
          afterClear,
          restart: afterClear || p===checkOwner && profiles[p.id].support>.35,
          finishFeed: T.lastPass?.to===p && !!T.lastPass.finishFeed,
          lastFrom: T.lastPass?.to === p ? T.lastPass.from.id : null,
          tightCatch: T.lastPass?.to===p && T.lastPass.catchGap<1.2,
          fromPost: T.lastPass?.to === p && !!T.lastPass.postOut,
          recentCatches: T.lastPass?.to===p && G.time-T.lastPass.at<3
            ? T.lastPass.recentCatches?.filter(t=>G.time-t.at<6) : null,
          // 传球的两人记得出球位置。空中改手、球权变化或下一次接稳后不沿用旧位置。
          fromSpot: T.lastPass && (T.lastPass.to === p || T.lastPass.from === p) && G.time - T.lastPass.at < 2.4
            ? T.lastPass.fromSpot : null,
          returns: T.lastPass?.to === p && G.time - T.lastPass.at < 2.4 ? T.lastPass.returns || 0 : 0,
          exchange: T.lastPass?.to === p && T.lastPass.exchange && G.time - T.lastPass.at < 0.62,
          ready: !p.stun && !p.off && !p.action && p.z < 0.1,
          receiving: !!(
            p.hasBall &&
            !p.dribDead &&
            !p.catchDribbled &&
            p.passCatchT != null &&
            G.time - p.passCatchT <= 0.6 &&
            !(G.clearOk != null && G.clearOk > p.passCatchT)
          ),
          chain: !!chain,
          moveToken: dribble ? p.lastMoveT : null,
          hand: p.hand || 1,
          handleEnd:
            p.hasBall && !a && p.catchDribbled && !p.gather && p.mvEndT >= p.gotT && p.lastMove !== 'uu'
              ? G.time - p.mvEndT
              : Infinity,
          dribble: dribble
            ? {
                mv: a.kind, variant: a.mv, float,
                side: Math.sign(a.ix || a.dx), dx: a.ix ?? a.dx, dy: a.iy ?? a.dy
              }
            : null,
          // 已经跨步的接球人只保留投传，不能把接球时尚未下球当成跨步后再运的理由。
          dead: !!p.dribDead || !!p.uuShot,
          stepped: !!p.uuShot && G.time < p.uuShot.until,
          cooldown: shotDelay,
          busy: p.action?.type || (p.stun > 0 ? 'stun' : p.z > 0.05 ? 'air' : null),
          canPass: (ready || recovering || timing || dribble && A.canPassFromMove(p)) && !!A.passRecoveryReady(p),
          canShoot: canAct && !p.prev.a1 && shotDelay <= 0 && !G.needClear,
          canHandle: canDribble && !p.gather,
          canProbe: canDribble && p.gather && !p.gaUsed && !p.catchDribbled && !p.post && !p.uuShot &&
            !p.boardGather && !p.alleyGather && !p.blockGather && (p.passCatchT != null || p===checkOwner),
          canStartDribble: canDribble && p.gather && !p.gaUsed && !p.catchDribbled && p.passCatchT != null,
          // 低位顶着人起跳也得有合法脚步。已运球再合球时不能借试探重获运球权。
          canLay: !!finishPick && A.canFinish3(p, plan, 'normal'),
          canPower: !!finishPick && A.canFinish3(p, plan, 'power'),
          // 只把本人已经选定的脚步、合法出球窗口带入观察，不读取对方的战术或按键。
          gathering: timing ? { pull, postShot:pull && (a.v==='hook' || a.stride?.kind==='Back'),
            stepping:pull && a.stride && a.t<a.stride.T, three:pull && a.jumped ? a.pts===3 : null,
            release:a.stepScoop || a.v==='floater' ? (!a.inSteps ?
              project(p,A.airTravel(Math.max(0,a.ideal-a.t))) : a.stepScoop ?
              A.stepScoopLift(p,a.scoopSide).release :
              floatPoint(a.wp.at(-1),a.floatSpeed,A.airTravel(GM.K.floTi))) : null,
            scoopTime:a.stepScoop ? Math.max(0,a.ideal-a.t) : null,
            left:a.inSteps ? a.wp.slice(a.si).reduce((s,w)=>s+w.T,0)-a.st : 0,
            hand:a.hand || p.hand, starting:a.inSteps && a.si===0 && a.st<.11, twoSteps:a.wp?.length===2,
            remaining:pull ? Math.max(0,a.ideal-a.t) : 0, step:a.v, airborne:!a.inSteps && p.z>0, set:pull && a.v==='set', late:timing === 2, foot:a.inSteps && a.wp?.at(-1) } : null,
          finishPlan: plan,
          finishPick
        });
      })
    );
  }
  function observe(world, id, E, f, clock, signal) {
    const self = world[id],
      t = self.t,
      up = t.vision;
    const half = ((48 + up * 26) * Math.PI) / 180,
      wide = peripheralAngle(up);
    // 跑动中切换支撑脚时不要丢掉原本想看的点。只用肩颈实际上能到达的方向更新记忆。
    E.goal = trackPoint(self, (self.hasBall ? E.gaze : E.goal) ?? E.gaze ?? self.face, E.look, up, 1 / 60);
    // 上身有专属动作时按实际肩向观察。其余时候只允许本拍已打开的角度再加一帧转肩行程。
    E.gaze = self.fixedLook ?? sight(self.torso, E.goal, self.canTurn ? .1 : 0);
    const others = [];
    for (const q of world) {
      if (q.id === id) continue;
      const dx = q.x - self.x,
        dy = q.y - self.y,
        d = Math.hypot(dx, dy),
        a = Math.abs(wrap(Math.atan2(dy, dx) - E.gaze));
      // 一步内的逼抢不因转头找队友消失。更远处仍按正面和余光观察。
      // 快下时能感到从侧肩逼近的追兵。正后方、已停步和远端的人仍只靠视野与记忆。
      const pursuit = self.hasBall && q.tm!==self.tm && d<2.35 && a<wide+.45 &&
        dist(self,H)<4 && scalar(self,axis(self,H))>3 && scalar(q,axis(q,H))>3.5;
      const near = pursuit || d < (self.hasBall && self.tm !== q.tm ? 1.85 : 1.02),
        center = near || a <= half,
        peripheral = a <= wide;
      const sample = center || (peripheral && f % Math.max(2, Math.round(7 - 5 * up)) === 0);
      if (sample)
        E.seen.set(q.id, {
          f,
          data: {
            id: q.id,
            tm: q.tm,
            pos: q.pos,
            face: q.face, gaze:q.gaze,
            ...point(q),
            hasBall: q.hasBall,
            gathered: q.gathered,
            shooting:q.hasBall && q.busy==='shot',
            finishing:q.hasBall && (q.busy==='layup'||q.busy==='dunk'),
            ...(q.tm === self.tm && {lead:q.lead, support:q.support, rimFinisher:rimFinisher(q), post:q.post, postBias:postBias(q), screen:q.play.screen, spotArc:spotArc(q), fatigued:q.fatigue>0, lastFrom:q.lastFrom, restart:q.restart}),
            r: q.r,
            catchZone: q.catchZone,
            h: q.h,
            body: q.body,
            stance: q.stance,
            lean: q.lean,
            z: q.z,
            flight: q.flight,
            stun: q.stun,
            down: q.down,
            screened: q.screened,
            ready: q.ready,
            jump: q.jump,
            hands: q.jump.hands,
            lift: q.jump.lift,
            move: q.t.move,
            passIQ: q.t.passIQ,
            tired: q.stam < 7,
            winded: q.fatigue >= 1
          }
        });
      const last = E.seen.get(q.id);
      if (!last) continue;
      const age = f - last.f;
      if (age > Math.round(12 + 18 * t.iq)) {
        E.seen.delete(q.id);
        continue;
      }
      others.push(Object.freeze({ ...last.data, human: q.human, age, sight: age ? 'memory' : center ? 'focus' : 'edge' }));
    }
    const facingRim = Math.abs(wrap(Math.atan2(H.y - self.y, H.x - self.x) - E.gaze)) < half;
    return { self, f, clock, signal, hoop: H, others, facingRim };
  }
  // 选择层。只读本人所见，不查询全场，不使用其他人的内部意图。

  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const len = (x, y) => Math.hypot(x, y);
  const dist = (a, b) => len(b.x - a.x, b.y - a.y);
  const xy = (p) => ({ x: p.x, y: p.y });
  const safe = (x, y) => ({ x: clamp(x, -6.92, 6.92), y: clamp(y, 0.65, 13.4) });
  function axis(a, b) {
    const n = dist(a, b) || 1;
    return { x: (b.x - a.x) / n, y: (b.y - a.y) / n };
  }
  const offset = (a, u, d, w = 0) => safe(a.x + d * u.x - w * u.y, a.y + d * u.y + w * u.x);
  const project = (p, t) => ({ x: p.x + p.vx * t, y: p.y + p.vy * t });
  const speed = (p) => len(p.vx, p.vy);
  const scalar = (p, u) => p.vx * u.x + p.vy * u.y;
  function nearest(ps, point) {
    let best,
      gap = Infinity;
    for (const p of ps) {
      const d = dist(p, point);
      if (d < gap) {
        gap = d;
        best = p;
      }
    }
    return best;
  }
  function room(ps, point, t = 0, lobArrival = 0) {
    let gap = 8;
    for (const p of ps) {
      const at = project(p,t);
      // 空接时，已经高速冲过起跳点的人按到球时刻判断。其余人各自保留原来的观察提前量。
      const crossing = lobArrival && p.visible && speed(p)>3.5 && dist(at,point)<1.4 &&
        scalar(p,axis(point,at))>1.2;
      gap = Math.min(gap,dist(crossing ? project(p,lobArrival) : at,point) - .42*(1-p.certainty));
    }
    return gap;
  }
  function lane(a, b, ps, flight, wind = 0.06) {
    let space = 8;
    for (const p of ps) {
      const s = project(p, wind),
        x = s.x - a.x,
        y = s.y - a.y;
      const dx = b.x - a.x - p.vx * flight,
        dy = b.y - a.y - p.vy * flight;
      const at = clamp((x * dx + y * dy) / (dx * dx + dy * dy + 0.001), 0.035, 0.97);
      space = Math.min(space, len(x - dx * at, y - dy * at) - 0.3 * (1 - p.certainty));
    }
    return space;
  }
  // 靠近底线的长两分和底角共用同一个判断，左右场镜像。
  const deepSide = p => Math.abs(p.x) > 4.35 && p.y > H.y - 1.35;
  const skill = (r, d) => (d < 2.45 ? Math.max(r.lay, r.dunk, r.sdunk || 0) : d >= 6.73 ? r.three : r.mid);
  const rimFinisher = q => q.r.three<.62 && q.r.mid<.68 && skill(q.r,1)>.68 &&
    q.play.roll>.6 && q.play.roll>q.play.spot+.2 && !organizer(q);
  // 分开看中投和三分。空位不能补出射程，勉强能投时还要和本人更擅长的得分方式比较。
  const jumpTouch = (r, arc) => arc ? r.three : r.mid;
  const canJumpShoot = touch => touch >= .58;
  // 三分偏好只参与创造和利用窗口。仍由场上能力、落脚点、传球线及对手能否追回来决定窗口大小。
  const arcPreference = p => clamp((p.play.threeShot-.56)/.38)*clamp((p.r.three-.70)/.14);
  // 定点接应看投射、接投及顺下分工。不会把拉开空间的内线一并变成持球干拔手。
  const spotArc = p => p.catchZone==='mid' ? 0 : clamp((p.r.three-.73)/.10)*clamp((p.play.spot-.60)/.29)*
    clamp((p.play.spot-Math.max(p.play.drive,p.play.roll))/.34);
  function rangeValue(r, d, gap, arc, close = false) {
    const ability = close ? skill(r, d) : jumpTouch(r, arc);
    const best = Math.max(r.lay, r.dunk, r.mid, r.three);
    const fit = close ? 1 : !canJumpShoot(ability) ? 0 :
      1 - clamp((.73-ability)/.15) * clamp((best-ability)/.2);
    const space = clamp((gap - (close ? 0.42 : 0.88)) / (close ? 1.25 : 1.58));
    return (
      0.08 +
      0.48 * ability +
      0.43 * space * fit +
      (close ? 0.21 : arc ? 0.065 : 0) -
      0.22 * Math.max(0, d - 6.92 - 0.8 * clamp((r.three - 0.65) / 0.3)) -
      0.17 * (1 - space)
    );
  }
  // 对比本人和队友在预计出手点的投篮机会。只用于选招，不改变出手结算。
  function shotThreat(r, depth, arc, gap, range) {
    const pressure = clamp((range-gap)/Math.max(1,range-1));
    return rangeValue(r,depth,gap,arc) * (arc ? 1.1 : 1) * (1-.43*pressure);
  }

  // 持球、举球沿用一次传球观察误差，连续换传法不能重抽。传球智商越高，越能分辨接近的机会。
  function readMargin(view) {
    const {t,play}=view.self;
    return .045 + .30*(1-t.passIQ) + .12*(1-t.vision) + (.5-play.relay)*.09 +
      (view.passRoll-.5)*(.06+.42*(1-t.passIQ));
  }

  // 防守扑到时，能自己突破的接应人仍有下一拍价值。少了投篮或速度，防守就能留出一步。
  const creator = (r) =>
    clamp((r.hnd - 0.62) / 0.19) * clamp((r.spd - 0.57) / 0.25) * clamp((Math.max(r.three, r.mid) - 0.6) / 0.17);
  // 攻守都估算接应人的威胁，用各自观察到的空间与速度。分值仅用于排序。
  function receiveThreat(r, depth, gap, arc, cut, run, move, read, passIQ, catchGap = gap) {
    const gravity = clamp((r.three - 0.75) / 0.2) * clamp((gap - 0.68) / 1.2);
    const skill = 0.62 * Math.max(r.dunk, r.lay) + 0.23 * move + 0.15 * r.spd;
    const score = arc
      ? rangeValue(r, depth, gap, true) + 0.18 * gravity * (0.55 + 0.45 * read)
      : rangeValue(r, depth, gap, false, depth < 2.45) +
        (cut && depth < 3.2 ? 0.19 * clamp(run / 4) * skill * clamp((read - 0.4) / 0.5) : 0);
    // 投、突、接稳再传取最有把握的一项。能策应的内线即使没有三分，接球后仍有用球空间。
    if (depth < 4.1 || depth > 8.4 || catchGap <= 1) return score;
    const create = creator(r) * clamp((catchGap - 1) / 0.95) * (0.8 + 0.2 * read);
    const relay = (.5*r.hnd + .5*passIQ) * clamp((catchGap-1.45)/1.6);
    return Math.max(score, 0.34 + 0.68 * create, 0.34 + 0.4 * relay);
  }
  // 接空接的人要先穿过卡位者，再起跳。领防和切入人一起冲向篮筐时，
  // 不能把领防按全程匀速推到篮板后面，误判成已经让开了接球点。
  function crowdedCut(p, q, foot, defs, time, oop) {
    const path = axis(q, foot);
    const length = dist(q, foot);
    for (const g of defs) {
      if (g.stun > 0.12 || g.screened > 0.12 || g.age > 8) continue;
      const x = g.x - q.x, y = g.y - q.y;
      // 弱侧空接的起跳点在护筐人身前。人还在篮下、收一步仍能干扰时，不能按全程匀速预测他已离开。
      if (oop && p.x*q.x<0 && dist(p,H)<5.5 && dist(q,H)>2.6 && dist(g,H)<1.65 && !g.flight) {
        const reach = 1.45+.4*g.r.blk+.36*clamp((g.h-1.9)/.24);
        if (dist(g,foot)<reach && dist(project(g,Math.min(time,.14)),foot)<reach) return true;
      }
      // 近身交叉时，切入人可能在起跳前先撞上防守人，不能只看空接落点。
      if (oop && len(x, y) < 1.5) {
        const gap = dist(project(g, 0.08), project(q, 0.08));
        if (gap < 0.79 && len(x, y) - gap > 0.24) return true;
      }
      const ahead = x * path.x + y * path.y;
      // 并跑时，先到空接点的防守人能收脚起跳。用最近一次交会和剩余时间估算他能覆盖的范围，
      // 避免把长人一路推到篮架后。已落在身后、横移离开或只能在外肩追赶的人不算。
      const pace = scalar(g, path);
      if (oop && ahead > 0 && ahead < length && len(x, y) < 1.6 && pace > 2.3 && dist(g, H) < dist(q, H)) {
        const meet = clamp(((foot.x - g.x) * g.vx + (foot.y - g.y) * g.vy) / speed(g) ** 2, 0, time + 0.1);
        // 贴着内肩并跑的人若先到半步，可以在接球点正前方收脚。只认此刻看得见的对位。
        if (g.visible && !g.flight && !g.stun && !g.screened && pace>=scalar(q,path) &&
            ahead>.3 && meet+.04<time && dist(project(g,meet),foot)<1.1) return true;
        const span = clamp((g.h - 1.9) / 0.28) * g.r.blk;
        // 看见吊球后还能收一步。反应和蹬地各留出时间，补位估计只取最初一小步。
        const adjust = clamp(meet - 0.16, 0, 0.2);
        const reach = 0.82 + span * (0.42 + 3.8 * adjust ** 2 + 1.2 * clamp(time - meet, 0, 0.22));
        if (dist(project(g, meet), foot) < reach) return true;
      }
      if (ahead < 0.18 || ahead > length + 0.48 || Math.abs(x * path.y - y * path.x) > 0.86) continue;
      // 只看起跳前一小段。守方确实在横移让路或已被甩在身后时，保留空接。
      const step = project(g, Math.min(time, 0.18));
      const side = Math.abs((step.x - q.x) * path.y - (step.y - q.y) * path.x);
      if (side < 0.95 && dist(step, foot) < 1.16 &&
          (oop || (speed(g) > 2 && lane(p, foot, [g], 0.12) < 0.76))) return true;
    }
    return false;
  }

  // 只从连续跑动推测外撤。给底角留刹车距离，不能把还赶不到三分线的人直接摆在线外。
  function arcMeet(q, arrival, vision, F) {
    if (!q.visible || q.human || q.r.three < .67 || F.isThree(q.x,q.y) ||
        dist(q,H)<3.45 || scalar(q,axis(H,q))<2.1) return;
    const lead = Math.min(.72,arrival) * (.82+.18*vision);
    const foot = safeCatch(q,lead);
    if (F.isThree(foot.x,foot.y) && dist(foot,H)<7.65) return foot;
  }
  function safeCatch(q,lead) {
    const foot=project(q,lead);
    return {x:clamp(foot.x,-7.14,7.14),y:clamp(foot.y,.65,13.2)};
  }

  // 防守人扑向球的一步内，弱侧可以往底线走，不能切过持球人的起跳点。
  // 护筐者离地后横向速度会骤降。看他还要多久才落地、落地前能否回到接应人一侧。
  function committed(g,p,q) {
    if (!(g.flight>.18) || dist(g,p)>1.52 || dist(g,q)<dist(g,p)+.58) return false;
    const dt = Math.min(.27,g.flight);
    return dist(project(g,dt),project(q,dt))>1.66;
  }
  function weakSide(p,q,defs) {
    if (p.x*q.x>=0 || Math.abs(p.x)<.65 || dist(p,H)>4.05 || dist(q,H)>3.55 ||
        dist(p,q)<2 || scalar(q,axis(H,q))>1.25) return;
    return defs.find(g=>g.visible && g.stun<.1 && g.screened<.1 && dist(g,p)<2.45 &&
      dist(g,q)<3.7 && dist(g,q)>1.15 && dist(g,H)<dist(p,H)+.42 &&
      (scalar(g,axis(g,p))>1.25 && scalar(g,axis(q,g))>1.1 || committed(g,p,q)));
  }
  const rimPocket = q => ({x:Math.sign(q.x)*1.02,y:H.y+.12});

  // 终结者冲过禁区时，朝筐的瞬时分速度会接近零。看刹车后所在的一侧，
  // 让跑位、传球各自从看见的脚步估算同一个可接可攻的点，不读取队友按键。
  function rollPocket(q) {
    const side = Math.sign(q.x + .23*q.vx) || Math.sign(q.x) || 1;
    const cross = clamp((Math.abs(q.vx)-2)/2)*clamp(q.vy/2)*clamp((H.y-q.y)/1.1);
    const start = clamp((3-speed(q))/1.8);
    return {x:side*(1.28+.35*cross),y:H.y-clamp(H.y-q.y+.36,.42,1.05)+.62*cross-.25*start};
  }
  function rollLead(q, eta) {
    const point = rollPocket(q), dir = axis(q,point), step = Math.max(0,scalar(q,dir));
    // 从横切中收步需要距离，起速时则多领半步，不能把接应人叫到身后。
    const reach = Math.min(6.4*eta, (step+Math.min(1.9,4*eta))*eta);
    return offset(q,dir,Math.min(dist(q,point),reach));
  }

  function knownPlayers(view) {
    const p=view.self;
    const mates = [],
      defs = [];
    for (const q of view.others) {
      const frames = q.age || 0;
      const certainty = clamp(1 - frames / 45);
      if (!certainty) continue;
      const dt = Math.min(frames / 60, 0.3);
      const known = {
        ...q,
        ...project(q, dt),
        vx: q.vx * certainty,
        vy: q.vy * certainty,
        certainty,
        visible: q.sight !== 'memory' && frames === 0
      };
      (q.tm === p.tm ? mates : defs).push(known);
    }
    return {mates,defs};
  }

  // 清球交回、传出球和高位挡拆后共用的回位路线。直达短角会与队友相撞时，
  // 沿来球人身侧先绕回线内，再由本人根据下一帧视野判断是否能继续顺下。
  function returnInside(p, ball, mates, defs) {
    const side=Math.sign(p.x) || -Math.sign(ball?.x || 0) || 1;
    const path = Math.min(.86,room(mates,p)-.12);
    const aim = {x:side*3.7,y:10.55};
    const safe = target => room(mates,target,.26)>1.85 && (!ball || dist(ball,target)>2.1) &&
      lane(p,target,mates,.4)>path;
    if (safe(aim)) return aim;
    const forward=axis(p,H);
    let best, score=-Infinity;
    for (const across of [0,1.9,-1.9,3,-3]) {
      const target=offset(p,forward,Math.min(3,dist(p,H)-3.5),across);
      if (!safe(target) || dist(target,H)>dist(p,H)-.5 || Math.abs(target.x)>7.05 || target.y>13.25) continue;
      const value=Math.min(2,room(defs,target,.3))+.65*clamp(lane(p,target,defs,.38))-.25*Math.abs(across);
      if (value>score) { score=value; best=target; }
    }
    return best;
  }

  // 只看自己眼里的持球人和防守脚步。领防还在追，另一人已向突破线收缩。
  function driveHelp(h, defs) {
    if (dist(h,H)>4.6 || scalar(h,axis(h,H))<2.15) return false;
    const next = project(h,.2);
    let near = 0, closing = false;
    for (const g of defs) {
      if (!g.visible || g.stun>.1 || g.screened>.1) continue;
      const gap = dist(g,h), future = dist(project(g,.2),next);
      if (gap>3.45 || gap>2.3 && future>2.12) continue;
      near++;
      if (scalar(g,axis(g,next))>1.35 && future<gap-.24) closing=true;
    }
    return near>1 && closing;
  }

  // risk 是可比较的危险度，不是失误率。冒险意愿只调决策代价，实际球速、偏差、碰撞和抢断由比赛结算。
  function pricePass(view, laneRisk, error, pinch, traffic, body) {
    const {self:p, physics:F} = view, {t} = p;
    const late = p.gathering?.late ? .11 + .19*(1-t.accuracy) : 0;
    const danger = laneRisk + pinch + .23*traffic + late;
    // 预计直接打到躯干的近球，即使高手也更愿多运一拍等夹缝打开。
    const contact = .45*clamp((.46-body)/.4)**2;
    const risk = danger + error + contact;
    const riskLevel = risk < .22 ? 1 : risk < .5 ? 2 : risk < .85 ? 3 : 4;
    // 一次持球共用一个样本，不能切换传法或连续读帧来反复抽取。低准度也有敢传的一拍。
    const confidence = clamp(.35*t.accuracy + .23*t.passIQ + .13*t.vision + .12*F.needle +
      .17*(p.gathering || p.dribble ? p.play.kick : p.play.relay));
    const bold = clamp(danger/.7) * (confidence-.52 + .58*(.5-view.passRoll));
    // 动作途中更难兼顾自身误差，普通站定传球则有时间比较难度，优先选择容易掌握的传法。
    const miss = p.gathering || p.dribble ? .23 + .12*error : .28 + .25*error;
    const cost = danger * (1 - .52*bold) + Math.min(error,miss) + contact;
    return {risk, riskLevel, cost};
  }

  // 等反应、刹车、再起步。沿用投篮追防对加速度和最高速度的估计。
  function stopGap(g, target, delay, run) {
    const top = 3.7 + 3.2 * g.r.spd;
    const ramp = Math.min(run,top/28);
    return dist(project(g,delay+speed(g)/56),target) - 14*ramp*ramp - top*(run-ramp);
  }

  // 传线能通过，未必已把守将甩到身后。看跟防人刹住后能否守在接球点与筐之间。
  // 跑在内肩的守将既可跟到底，也可收步；从另一侧赶来的补防仍由原有回扑判断。
  function insideMark(q, foot, defs, arrival) {
    const front = offset(foot,axis(foot,H),Math.min(.84,dist(foot,H)*.7));
    let cover=0;
    for (const g of defs) {
      if (g.age>4 || g.down || g.flight || g.stun>.08 || g.screened>.08 ||
          dist(g,q)>1.85 || dist(g,H)>=dist(q,H)) continue;
      const run=arrival-.13-speed(g)/28;
      const coast=dist(project(g,arrival),front);
      const separation=run<0 ? coast : Math.min(coast,stopGap(g,front,.13,run));
      cover=Math.max(cover,clamp((1.52-separation)/.76)*clamp((1.85-dist(g,q))/.57));
    }
    return cover;
  }

  // 按到球时刻比较接球价值和线路。读取的坐标都来自传球人当前的观察与短期记忆。
  // 飞行时间、球高来自比赛的无误差弹道，预判不会抽走真实传球或防守用的随机数。
  const rimGuarded = (defs, foot) => defs.some((g) => dist(g, H) < 1.45 && dist(g, foot) < 2.5 && g.r.blk > 0.73);
  function deliveries(view, q, defs, requested, attack) {
    const { self: p, hoop: H, physics: F, clock } = view;
    const t = p.t,
      length = dist(p, q),
      depth = dist(q, H),
      towards = axis(q, H),
      run = scalar(q, towards);
    const read = 0.5 * t.vision + 0.35 * t.passIQ + 0.15 * t.iq;
    // 远处仍按原有跑速领传。护筐人还在筐下时，不把他身旁的点当成新空位。
    const roller = q.rimFinisher && !q.human && !requested && !p.gathering && q.visible &&
      q.ready && depth>1.65 && depth<3.55 && q.y<H.y+.12 &&
      (depth<2.45 || !defs.some(g=>!g.down && dist(g,H)<1.05));
    const crossing = roller && depth<2.5 && speed(q)>3 && run>-.35 && q.vy>1;
    const cut = (run > 1.25 && depth < 5.7) || crossing;
    const ability = Math.max(q.r.lay, q.r.dunk, 0.96 * q.r.sdunk);
    const finish = 0.48 * ability + 0.27 * q.lift + 0.25 * q.hands;
    const leading = clamp((read - 0.4) / 0.5);
    // 远端高速直切时，能看清线路的传球人可多领一步。不给横切、背筐或手控接球人改线。
    const sprintCut = !p.gathering && !requested && !q.human && q.visible && q.ready &&
      depth >= 3.55 && depth < 5.7 && run > 4 && run > .91 * speed(q) && q.y < H.y;
    const leadSkill = sprintCut ? clamp((Math.min(read,t.accuracy)-.67)/.22) : 0;
    const pocket = depth < 3.65 && length > 3.1;
    const front =
      pocket &&
      !cut &&
      defs.find(
        (g) => dist(g, q) < 2.6 && dist(g, H) > depth + 0.36 && dist(g, p) < length - 0.28 && lane(p, q, [g], 0.18, 0) < 0.89
      );
    const ground = lane(p, q, defs, 0.18, 0);
    // 只从眼下的速度判断跑动方向，不读取队友的决策或目标点。
    const opening = view.signal==='auto' && !requested && !cut && q.visible && q.ready && !q.human &&
      depth>3.25 && depth<7.8 && speed(q)>2.1 && scalar(q,axis(p,q))>1.4 && length<7.8 &&
      (attack?.trapped || driveHelp(p,defs));
    const trapped = p.dead && !p.gathering && !requested && (view.closedShot || !p.stepped && deepSide(p));
    const options = [];
    function route(kind, leadCut=false) {
      const oop = kind === 'alley',
        lob = kind === 'lob',
        bounce = kind === 'bounce',
        skip = kind === 'skip';
      let wind = p.gathering ? F.dishWind(q) : F.groundWindup(t.accuracy, kind, length);
      let { duration, ap } = F.passFlight(t, length, kind);
      if (oop) {
        duration = Math.max(duration, 0.44);
        // 预留接球手提前碰到球的时间，仍要按实际速度能跑到，球飞行全程重新验线。
        if (leadSkill) duration += leadSkill*clamp((depth-1.35)/run+.06-wind-duration,0,.14);
        ap = F.alleyArc(ap, duration);
      }
      let arrival = wind + duration, eta = Math.min(arrival, 0.78), turnLead = 0;
      // 强传手能更早读出切入的方向。接球点不能从跑动者身后穿过篮架。
      const lead = p.gathering ? Math.min(.4, eta*(.55+.4*t.vision)) :
        Math.min(eta * (0.51 + 0.43 * leading), 2.85 / Math.max(1, speed(q)));
      const beyond = !cut && !lob && arcMeet(q,arrival,t.vision,F);
      let foot = beyond || offset(project(q, lead), towards, oop ? 0.17 : lob ? 0.43 : 0);
      // 击地球要留出绕开防守人的横距。偏离攻筐轴超过 20 度的斜切仍按来球时的跑向领球。
      if (leadSkill && (oop || bounce && run>Math.cos(Math.PI/9)*speed(q))) {
        const travel = Math.min(depth-(oop?1.25:1.8), run*eta);
        const aim = offset(q,towards,travel);
        foot = {x:foot.x+(aim.x-foot.x)*leadSkill, y:foot.y+(aim.y-foot.y)*leadSkill};
      }
      // 向底角横跑时，常规提前量可能刚好落在线内。沿实际跑向多领半步，
      // 只在可达且传线、接应空间足够时才送到弧外，继续由接球队员自己配步。
      if (!beyond && !cut && !lob && !oop && !requested && q.visible && q.ready && !q.human &&
          depth>5.62 && depth<6.85 && run<1.2 && q.x*q.vx>0 && speed(q)>2.1 &&
          !F.isThree(foot.x,foot.y) && q.spotArc>.5 && clock>arrival+1.2) {
        const edge=offset(H,axis(H,foot),7.02);
        const v=speed(q), along=scalar(q,axis(q,edge));
        const turn=Math.sqrt(Math.max(0,2*v*(v-along)))/28;
        if (along>v*.74 && turn<eta && dist(q,edge)+.5*turn*(v-along)<=v*eta &&
            F.isThree(edge.x,edge.y) && room(defs,edge,eta)>2.1 &&
            lane(q,edge,defs,eta,0)>.78 && lane(p,edge,defs,duration,wind)>=lane(p,foot,defs,duration,wind)) foot=edge;
      }
      // 侧翼接投不能只顺着外撤速度把人领出射程。落点能沿弧线接上，且避开回扑才用外侧。
      if (p.receiving && !cut && !lob && !oop && !p.gathering && !requested && !q.human && q.visible && q.r.three>=.67 &&
          dist(foot,H)>7.55 && depth<7.5 && q.vx*Math.sign(q.x)>2 && q.y<H.y && !F.isThree(q.x,q.y)) {
        const x = clamp(q.x+Math.sign(q.x)*speed(q)*Math.min(eta*(.82+.18*t.vision),.46),-7.14,7.14);
        const wing = {x,y:H.y-Math.sqrt(7.5**2-x*x)};
        // 外撤转横跑时，来速不能全部用在沿线移动上。按回追估算同样的转向加速度，
        // 算出转向损失的路程，最多在送臂里多留一小步。转得太慢就用原落点。
        const v = speed(q), along = scalar(q,axis(q,wing));
        const turn = Math.sqrt(Math.max(0,2*v*(v-along)))/28;
        const extra = Math.max(0,(dist(q,wing)+.5*turn*(v-along))/v-eta);
        if (turn<=eta && extra<=.06 && along>1.4 && F.isThree(wing.x,wing.y) &&
            room(defs,wing,eta+extra)>Math.max(2,room(defs,foot,eta)+.2) && lane(p,wing,defs,duration,wind+extra)>.92) {
          foot=wing;
          turnLead=extra;
          wind+=extra; arrival+=extra; eta=Math.min(arrival,.78);
        }
      }
      // 斜向外撤或沿线横移也可以领传。落点看得到、跑道畅通、传线比短传安全时才多给一步。
      let stride = false;
      if (opening && !beyond && !lob && !oop && !F.isThree(foot.x,foot.y)) {
        const meet = safeCatch(q, Math.min(.72,arrival)*(.82+.18*t.vision));
        if (dist(q,meet)>.85 && dist(meet,H)<8 && dist(meet,H)>dist(p,H)+1 &&
            room(defs,meet,eta)>Math.max(1.78,room(defs,q)+.25) &&
            lane(q,meet,defs,eta)>.6 && lane(p,meet,defs,duration,wind)>Math.max(.86,ground-.08)) {
          foot = meet;
          stride = true;
        }
      }
      // 持球人看到弱侧协防人离开才预判短传。接应人独立选择跑位，站稳时按当前位置接。
      const helper = attack && !p.gathering.pull && !q.human && weakSide(p,q,defs);
      const waiting = dist(q,H)<1.9 && speed(q)<.85;
      const slip = helper && length<5 && (waiting || scalar(q,axis(q,rimPocket(q)))>.8);
      if (slip) {
        const pocket=rimPocket(q);
        foot=waiting ? xy(q) : offset(q,axis(q,pocket),Math.min(dist(q,pocket),speed(q)*arrival));
      }
      // 空中分到弱侧时，射手还在沿弧线跑。若继续跑动能扩大间距，送到他前方，
      // 避免按短传提前量把人叫停在追防手边。离手时仍沿用这一落点。
      if (p.gathering && !beyond && F.isThree(foot.x,foot.y) && speed(q)>2.25) {
        const runTo = project(q,Math.min(eta*(1+.3*leading),.8,3/speed(q)));
        const wide = {x:clamp(runTo.x,-7.25,7.25),y:clamp(runTo.y,.65,13.35)};
        if (F.isThree(wide.x,wide.y) && room(defs,wide,eta)>room(defs,foot,eta)+.22) foot=wide;
      }
      // 外撤接应到线外即可收脚。不能为了多出一点间距把射手领到射程外。
      if (p.gathering && !p.gathering.pull && !cut && !q.human && q.r.three>=.69 &&
          depth<7.65 && dist(foot,H)>7.24 && scalar(q,axis(H,q))>1.15) {
        const stop=offset(H,axis(H,foot),7.06);
        if (F.isThree(stop.x,stop.y) && room(defs,stop,eta)>1.95 && dist(q,stop)<speed(q)*eta+.28) foot=stop;
      }
      if (!slip && (cut || lob)) {
        const remain = oop ? 0.98 : 0.7;
        if ((H.x - foot.x) * towards.x + (H.y - foot.y) * towards.y < remain) {
          // 斜切弱侧的空接只收回越过篮架的纵深，保留横向提前量，避免接球人折返到护筐人手边。
          const lateral = oop && !requested && !q.human && p.x*q.x<0 && dist(p,H)<5.5 && q.x*q.vx>0
            ? clamp((foot.y-H.y)*towards.x-(foot.x-H.x)*towards.y,-1.55,1.55) : 0;
          foot = offset(H,towards,-remain,lateral);
        }
      }
      // 顺下者仍在加速。沿看得见的跑向多领半步，限于到球前能走到的位置，仍走同一套拦截验线。
      if (leadCut) {
        const step = Math.min(depth-1.2, eta*(run+Math.min(1.35,2.8*eta)));
        const across = (q.vy*towards.x-q.vx*towards.y)*eta;
        foot=offset(q,towards,step,clamp(across,-.58,.58));
        if (dist(foot,H)>2.5 || dist(foot,p)<1.04 || dist(foot,q)>6.6*eta ||
            lane(q,foot,defs,eta,0)<.68) return;
      }
      // 在所有拦截、落点和威胁判断之前修正。普通传球只拦住把人领离篮下的提前量。
      if (roller && cut && !leadCut && (oop || depth<3 && dist(foot,H)>Math.max(2,depth))) {
        foot=rollLead(q,eta);
      }
      if (lob) foot.y = Math.min(12.8, foot.y);
      const depthAt = dist(foot, H),
        inside = depthAt < 3.2,
        arc = F.isThree(foot.x, foot.y);
      // 远距离平传要收球。先检查出球前方与接应人身前的低球段，不能仅按对手一直远离来推算。
      const exposure = lob || oop || bounce ? 0 : clamp((wind - .085) / .085) * clamp((length - 4.4) / 1.6);
      const horizon = eta * (0.48 + 0.43 * read);
      const space = Math.min(room(defs, foot, horizon, oop ? eta : 0), room(defs, q) + 0.18 + clamp(speed(q) / 3) + 0.5 * lob);
      const clear = room(defs, foot);
      let separation = 8,
        recoveryRoom = 8,
        body = 8,
        releaseRisk = 0,
        traffic = 0,
        closest = 0,
        help = 8;
      // 同一套轨迹和风险评估从预计伸臂处开始。地面传球保持原有出球点。
      const wideKick = (attack?.collapse || attack?.contest?.pressure>.36) && !p.gathering.pull && q.visible && space>1.85 &&
        depthAt>attack.d+1.35 && Math.abs(foot.x-p.x)>2 && length<8.3 && ground<1.05;
      // 近处有人伸手时，比较躯干正前方和外肩实际能送到的位置，再交给完整轨迹验线。
      const around = wideKick && lane(F.wrapStart(p,foot,wind),foot,defs,duration,wind)>ground+.14;
      const wrap = !!(slip || around || beyond && attack?.trapped && p.x*foot.x>0 && Math.abs(foot.x-p.x)>2 && length<7.5);
      // 空中改传从肩前估计首段风险。双脚还在地面、近身短传从身侧送出，别把举球点推到封盖手上。
      const reach = attack?.contest?.pressure>.15 && (p.gathering.airborne || p.gathering.pull && length>=2.5);
      const start = wrap ? F.wrapStart(p,foot,wind) :
        reach ? offset(project(p,.52*wind),axis(p,foot),.45*p.h/1.95) : p;
      // 持球人高速冲过篮筐一侧时，球会随前摇向前。横穿篮下的低平球要从预计离手点再验一次。
      const acrossPaint = pocket && !requested && !p.gathering && !p.dead && !lob && !oop &&
        p.x*foot.x<0 && dist(p,H)<3.65 && speed(p)>3.8 && clock>2 && wind>0;
      const movingStart = acrossPaint && project(p,Math.min(.12,wind));
      let crossesBody=false;
      const path = {
        kind,
        t: 0,
        duration,
        ap,
        x: start.x,
        y: start.y,
        // 扑向持球侧的追防手会经过送球点，背后追到肩边时按护球的低手位验线。
        z: p.z + p.h * (oop || reach && p.gathering.pull ? .9 : reach && attack.wall.length ? .8 : .67),
        tx: foot.x,
        ty: foot.y,
        tz: oop ? F.alleyEndZ(q.jump, F.alleyLead(q.jump)) : q.h * 0.67,
        oop
      };
      const ends = exposure ? [.10, .84, .95].map(u => ({
        point:F.passPoint(path, u * duration), time:wind + u * duration
      })) : null;
      // 传球越过第一人，接球侧的防守人仍可能横切最后一段。按落球高度和他刹车后能碰到的位置验线。
      // 给接球终结型内线送到篮下时，也要给协防人留一次刹车回扑的时间。已起跳分球和空接另按原来的窗口判断。
      const feedLow = inside && p.x*q.x<0 && dist(p,H)<5.5 && q.rimFinisher && q.visible && !q.human &&
        !requested && view.signal==='auto' &&
        !p.gathering && !p.dead && !view.pick && !view.link && !oop && !lob && clock>2.5;
      // 突分后再喂低位，近身跟防人能刹车回追。只修正这次接应的空间，不给回传本身扣分。
      const relay = p.finishFeed && inside && !p.gathering && !p.dead && !requested && !oop && !lob &&
        q.visible && q.ready && !q.human && clock>2.5 && view.signal==='auto';
      const tail = (opening || feedLow) && !p.gathering && !p.dead && clock>2.5 && length>2.25 && !exposure ? F.passPoint(path,.84*duration) : null;
      const restart = view.checkWing && !cut && depthAt > 5 && speed(q) < 2.5;
      let catchRoom = space;
      // 峰值能越人，起点和落点仍可能被碰。击地球弹起前也不能穿过防守人的身体。
      for (const g of defs) {
        // 刚洗完球时，按零速度外推会把侧翼当成空位。先沿当前惯性走，再估计能回扑多远。
        // 只影响接稳后的投、突、传价值，不改传线、弹道或接球判定。
        if (g.visible && !g.down && ((restart || feedLow) && dist(g,H) <= depthAt + .2 ||
            relay && dist(g,q)<1.45 && dist(g,foot)<2.65)) {
          const turn = Math.max(.14, g.stun, g.screened, g.flight);
          if (turn < arrival) {
            const retreat = relay && g.stun<=0 && !g.flight && !g.screened && scalar(g,axis(g,foot))<0;
            // 与接投追防一致，后退的跟防人会刹车，转身后从静止起步。
            const at = project(g, retreat ? Math.min(turn,-scalar(g,axis(g,foot))/56) : turn);
            const chase = Math.min(.46, arrival - turn);
            const step = clamp((retreat ? 0 : scalar(g, axis(at, foot))) + 10 * chase, 0, 3.7 + 3.2 * g.r.spd) * chase;
            catchRoom = Math.min(catchRoom, Math.max(0, dist(at, foot) - step));
          }
        }
        if (g !== front) help = Math.min(help, dist(g, foot), dist(project(g, horizon), foot) + 0.1);
        const line = axis(start, foot);
        const along = ((g.x - start.x) * line.x + (g.y - start.y) * line.y) / Math.max(0.1, dist(start, foot));
        if (tail && dist(g,tail)<2.85 && g.stun<.12 && g.screened<.12 && tail.z<g.h+g.z+.38) {
          const time = wind+.84*duration;
          const stop = project(g,Math.min(.14,time));
          const reach = clamp(time-.23,0,.32)*(1.9+1.5*g.r.spd);
          recoveryRoom = Math.min(recoveryRoom,dist(stop,tail)-reach);
        }
        if (along < -0.45 || along > 1.5) continue;
        // 追防人正迎着出球手冲来。低球要先过这一关，不能假定他会匀速穿过持球人。
        if ((!p.dead || trapped) && !lob && !oop && along > 0 && along < .42 && dist(g,p) < 1.85 &&
            g.stun <= 0 && g.screened <= 0) {
          const release = F.passPoint(path,.1*duration);
          const gap = dist(project(g,Math.min(.12,wind)), release);
          // 追防正扑向传球手时，当前手边的空隙也重要。球要先离手，不能只看飞过他时的位置。
          const approach = scalar(g,axis(g,p));
          const nearHand = Math.min(gap,dist(g,release));
          releaseRisk = Math.max(releaseRisk,clamp((1.32-dist(g,p))/.52)*clamp((.98-nearHand)/.45)*clamp((approach+1.5)/3));
          if (approach>2.5) separation = Math.min(separation, gap - Math.max(0,F.contact - (bounce ? .43 : .57)));
        }
        if (ends) {
          const stop = project(g, .1);
          for (const {point,time} of ends) {
            if (point.z > g.h + g.z + .25 || Math.max(g.stun, g.screened) > time) continue;
            const gap = dist(stop, point);
            const reach = clamp(time - .23, 0, .32) * (1.9 + 1.5 * g.r.spd);
            recoveryRoom = Math.min(recoveryRoom, gap - reach * exposure);
            // 底线收球后没有再运一步的余地，长传同样要看防守人刹住时的位置。
            if ((!p.dead || trapped) && clock > 2) separation = Math.min(separation, gap + .55 * (1 - exposure));
          }
        }
        const u = clamp(along, 0, 1);
        const travel = clamp(u - 0.17 * u * (1 - u), 0.03, 0.98);
        const interceptTime = Math.min(0.65, wind + travel * duration);
        const est = project(g, interceptTime * (0.55 + 0.42 * read));
        // 传球有收球动作。横移的防守人能刹住或回身，不能把当前速度一直外推到接球时刻。
        if (along > 0.04 && along < 1 && g.stun < interceptTime && g.screened < interceptTime) {
          const crossing = F.passPoint(path, travel * duration);
          if (crossing.z < g.h + g.z + 0.3) {
            const stop = project(g, Math.min(0.1, interceptTime));
            const reach = clamp(interceptTime - 0.2, 0, 0.32) * (1.9 + 1.5 * g.r.spd);
            const gap = dist(stop, crossing);
            if (movingStart && g.visible && !g.down && along>.1 && along<.9 &&
                dist(stop,offset(crossing,axis(p,movingStart),dist(p,movingStart)*(1-u)))<.6)
              crossesBody=true;
            recoveryRoom = Math.min(recoveryRoom, gap - reach);
            // 被夹停后的短传也要过跟防人的手。贴防普通接应时，他能刹住回身。内切的身前卡位另由 crowdedCut 判断。
            if (view.closedShot && !lob && !oop) {
              const recover = !cut && dist(g, q) < 1.07 ? reach : 0;
              separation = Math.min(separation, gap - recover);
            }
          }
        }
        const along2 = ((est.x - start.x) * line.x + (est.y - start.y) * line.y) / Math.max(0.1, dist(start, foot));
        if (along2 < -.01 && reach && !p.gathering.pull && g.visible && g.flight>.08 && g.z>.08 &&
            dist(g,p)<1.48 && (g.x-p.x)*line.x+(g.y-p.y)*line.y>.35) {
          // 起跳的手已在预计出球点内侧，投影落在球路起点后仍会碰到送臂。看近端距离，不能当成整条线无人。
          const palm=dist(est,start);
          if (palm<.55 && (g.z>.23 || palm<.06+1.15*g.z && dist(g,p)<.95)) {
            separation=Math.min(separation,palm);
            body=Math.min(body,palm);
            releaseRisk=Math.max(releaseRisk,clamp((.55-palm)/.21));
          }
        }
        if (along2 < -0.01 || along2 > 1.05) continue;
        const at = clamp(along2 - 0.2 * along2 * (1 - along2), 0.035, 0.98);
        const pt = F.passPoint(path, at * duration);
        const gap = dist(est, pt) - 0.25 * (1 - g.certainty);
        if (pt.z <= g.h + g.z + 0.38) {
          separation = Math.min(separation, gap);
          if (pt.z <= g.h + g.z + 0.11) body = Math.min(body, gap);
          const reach = clamp((1.14-gap)/.8)*g.certainty;
          traffic += reach;
          closest = Math.max(closest,reach);
        }
      }
      const limit = (bounce ? 0.43 : lob ? 0.48 : oop ? 0.54 : 0.57) + 0.18 * (1 - t.accuracy) + 0.045 * Math.max(0, length - 6);
      const heat = clamp((2 - room(defs, p)) / 1.55);
      const quality = clamp(
        0.58 * t.accuracy +
          0.23 * t.passIQ +
          0.12 * p.r.hnd +
          0.07 * t.vision -
          heat * (0.06 + 0.17 * (1 - p.r.hnd)) -
          0.09 * clamp((52 - p.stam) / 52)
      );
      const pressure = clamp(1 - Math.min(clear, space) / 2.14),
        laneRisk = 0.3 * clamp((1.06 - separation) / 0.65);
      const guarded = rimGuarded(defs, foot);
      const alley = oop
        ? { ...foot, quality, vision: read, finish, duration, sprint: !!leadSkill, pressure, lane: laneRisk, heat, run, into: run, planted: guarded }
        : null;
      // 空接只在起跳前有脚步碰撞。之后的防守由传球轨迹、接球空间和空中对抗共同判断。
      const strideTime = oop && roller ? Math.max(.08, arrival-F.alleyLead(q.jump)) : eta;
      const cutLane = cut ? lane(q, foot, defs, strideTime, 0) : 8;
      // 外线创造后，运招、停球和跳投改传都检查同一处筐侧防守。保留指定接球、挑传和冲筐分球。
      const creating = p.gathering ? p.gathering.pull && !p.gathering.postShot && !p.receiving :
        (p.dribble || p.handleEnd<.5) && room(defs,p)>1.6;
      const trailer = creating && inside && !requested && !oop && !lob && !p.dead && !p.post &&
        !q.human && q.visible && q.ready && clock>2.5 && dist(p,H)>4.55 && !view.manualWall && !view.command
          ? insideMark(q,foot,defs,arrival) : 0;
      // 接得住不等于能扣。只折减直接终结收益，不重复惩罚同一守将，也保留低位接球策应。
      let cover=trailer;
      // 吊过绕前者仍要接球再起跳。仅在地面组织、近筐落点，还能另选路线时比较守将的回追。
      const lobCatch=lob && !p.gathering && !p.dead && !attack?.trapped && !p.post && depthAt<2.55;
      if (inside && !requested && (!lob || lobCatch) && clock>2.5 && !q.human && q.visible && !view.command) {
        const strength=depthAt<1.3 ? q.r.sdunk : q.r.dunk;
        for (const g of defs) {
          if (lobCatch && (dist(g,H)>2.5 || dist(g,foot)>2.5 || q.r.post>.8)) continue;
          cover=Math.max(cover,rimStop(q,foot,g,arrival,strength));
        }
      }
      catchRoom-=cover*Math.max(0,catchRoom-.84);
      const seal = inside && q.r.str > 0.66 && q.r.post > 0.6;
      // 威胁分不等于传球成功率。三分球考虑扑防，空切同时看速度、终结、无球意识与篮下补位。
      const closing = room(defs, foot, horizon + 0.22);
      let shotRoom = Math.min(catchRoom, closing + 0.18);
      // 突分和接球第一拍都要等队友真正出手。只用传球人看到的防守人和队友的接投节奏。
      // 投不出来时仍可接球突破、转移。顺下、空接和点名传球不按定点接投估价。
      const catchLook = (p.gathering && !p.gathering.pull || p.finishFeed && p.receiving) && !requested && !cut && !oop &&
          !inside && q.visible && q.ready && !q.human && F.catchShot && depthAt<8.3;
      if (catchLook && shotRoom>1.3) shotRoom = receiveRoom(view, q, foot, defs, arrival, shotRoom);
      const threat = Math.max(
        receiveThreat(q.r, depthAt, arc || catchLook ? shotRoom : catchRoom, arc, cut, run*(1-cover), q.move, read, q.passIQ, catchRoom),
        seal ? 0.46 + 0.4 * q.r.post : 0
      ) * (1-cover*(.56-.23*q.r.post)*read);
      // 绕肩后球从外侧离手，短传夹缝也看这一只手到实际接球点的距离。
      const nearCut = cut && defs.some((g) => {
        const at = wrap ? project(g,Math.min(wind,.2)) : g;
        return dist(at,start)<2.05 && dist(at,wrap ? foot : q)<2.65;
      });
      // 防守人已占住持球人和顺下人之间的短线，提前量不能把第一米的手臂也挪走。
      const firstGap = wrap ? lane(start,foot,defs,duration,wind) : ground;
      const pocketRisk = nearCut ? .4*clamp((.98-firstGap)/.85)*clamp((1.18-separation)/.57) : 0;
      const squeeze = Math.max(clamp((limit-separation)/.42), clamp((.45-body)/.36),
        nearCut ? clamp((1.04-separation)/.55) : 0);
      const exposureRisk =
        0.35 * clamp((1.09 - separation) / 0.7) +
        0.33 * clamp((1.05 - recoveryRoom) / 0.88) +
        0.13 * (1 - q.certainty) +
        0.14 * clamp((1.5 - space) / 0.86);
      const error = (0.65 + 0.1 * length) * (1 - t.accuracy) ** 2 *
        (bounce ? 1.55 : oop ? 1.85 : lob ? 1.3 : skip ? 1.1 : 0.75);
      // 同一个人堵住第一米并伸手，不把他的威胁按三个人累计。
      const pinch = Math.max(.42*squeeze + pocketRisk, .6*releaseRisk);
      const {risk,riskLevel,cost} = pricePass(view,exposureRisk,error,pinch,traffic-closest,body);
      const speedValue = (skip ? 0.035 * clamp(8 - length) : 0) + 0.13 * arrival + (arc ? 0.12 : cut ? 0.07 : 0) * arrival;
      let fit = 0;
      if (oop) fit = -0.18 * clamp((5 - length) / 1.5) + 0.17 * finish * leading + 0.085 * clamp(run / 4) - 0.12 * heat;
      else if (lob) fit = 0.175 * leading - 0.08 * clamp(1.7 - help);
      else if (bounce) fit = cut ? 0.075 * leading : -0.055;
      const value = threat + fit - speedValue - cost;

      // 普通传球按危险度付代价。指令、空接和绕前高吊另有接应及起跳约束。
      let blocked = '';
      if (!q.visible) blocked = '只有上次看到的位置';
      else if (!p.canPass) blocked = '暂不能传球';
      else if (!q.ready) blocked = '接应人尚未恢复';
      else if (length < 1.1) blocked = '接应太近';
      else if (reach && !p.gathering.pull && !requested && body<.38 && releaseRisk>.78)
        blocked = '跳封者仍在出球手边';
      else if (crossesBody) blocked = '前摇后横传会撞上篮下守将';
      else if (clock <= arrival + (oop ? 0.14 : trapped ? 0.82 : 0.3)) blocked = '出球后已来不及终结';
      else if ((requested || oop || lob) && nearCut && separation < 1.04)
        blocked = '近侧防守人封住了出球角度';
      else if ((requested || oop || lob || trapped) && (body < 0.39 || separation < limit)) blocked = '飞行途中可能被截';
      // 停球被夹时，短传要从两人之间穿过，击地也不能穿过身体。
      else if (trapped && length<2.2 && clock>2 && separation<.72) blocked = '夹击下短传缺少出手余量';
      // 同时看第一道防守和接球点。近侧守将还堵着出球路线时，不依靠横传速度穿过身体。
      else if (!requested && !view.command && !p.gathering && !trapped && clock>2.5 &&
          (skip || bounce) && firstGap<.69 && (separation<1.08 || body<.61 || recoveryRoom<1.05))
        blocked='防守人封住横传路线';
      else if (space < 0.61) blocked = '预计接球点被封';
      // 前伸修正适用于起点，不能借此略过中段本就堵在线上的防守人。
      else if (reach && defs.some(g=>dist(g,p)>2 && dist(g,foot)>1.4 && lane(p,foot,[g],arrival,0)<.4))
        blocked = '防守人能横截中段';
      // 体力不足时，给正跑远的队友领传要留够余量。补防分球与交球共用这次验线。
      else if (view.relief && !requested && !p.gathering && !lob && !oop &&
          dist(p,foot)>length+.5 && separation<limit+.08+.16*(dist(p,foot)-length))
        blocked = '接应人正跑远，传线余量不足';
      else if (front && !lob && !oop && firstGap < 0.75) blocked = '绕前人封住低平线路';
      else if (lob && (help < 1.58 || clear < 0.93 || read < 0.57)) blocked = '身后补位或高吊把握不足';
      else if (cut && (inside || view.closedShot) && crowdedCut(p, q, foot, defs, arrival - (oop ? F.alleyLead(q.jump) : 0), oop))
        blocked = oop ? '防守人仍卡在空接起跳线上' : '防守人仍挡在切入接球点前';
      else if (cut && cutLane < 0.56) blocked = '切入线路有身体阻挡';
      else if (
        oop &&
        (guarded || cover>.68 ||
          read < 0.63 ||
          quality < 0.64 ||
          finish < 0.73 ||
          depthAt > 2.38 ||
          pressure + laneRisk >= F.alleyRisk ||
          (space < 1.75 && heat > 0.5) ||
          q.tired)
      )
        blocked = '起跳接球窗口不足';
      let why = '及时转移给接应人';
      if (blocked) why = blocked;
      else if (oop) why = '切入人已甩开防守，送空接';
      else if (lob) why = '低位被绕前，吊给防守人身后';
      else if (bounce) why = cut ? '提前击地送到切入线路' : '击地绕开拦截';
      else if (arc && canJumpShoot(q.r.three))
        why = shotRoom < space && creator(q.r) > 0.5 && shotRoom < 1.7 ? '传给能迎着扑防启动的接应人' : '抢在扑防前送到射手手上';
      else if (inside) why = '内线接球后可以攻筐';
      options.push({
        value,
        why,
        blocked,
        pass: kind,
        to: q.id,
        target: foot,
        turnLead, wrap, slip:slip ? helper.id : null, beyond:!!beyond,
        // 过线领传和顺下按时间配步。空中分给沿弧线横移的射手时，保留原来的加速摆脱。
        inStride: stride || !!beyond || !!slip && !waiting ||
          (!lob && !oop && !q.human && speed(q)>2.1 && (cut || !p.gathering && arc) && dist(q,foot)>.8),
        alley,
        threat, shotRoom, arc, cover,
        risk, riskLevel, cost, cut, leadCut,
        arrival,
        passLine: Math.max(0, separation),
        passLimit: limit,
        // 低位接应的空位和顺下判断与接球威胁共用同一份回扑后空间。
        receiveSpace: Math.max(0, feedLow || relay || cover ? catchRoom : space),
        canRecover: (exposure > 0 || feedLow) && recoveryRoom < 0.95,
        inside
      });
    }
    if (requested || p.gathering) {
      route(requested || (length>8 ? 'skip' : 'chest'));
      // 空中只剩一次转肩。平传要穿过回防的手时，再看能否快传越过防线，仍用同一份传球意愿。
      const direct=options[0];
      if (!requested && !p.gathering.pull && direct.slip==null && cut && q.visible && q.ready && !q.human &&
          (q.rimFinisher || q.r.dunk>.8) && run>2.45 && run>.72*speed(q) && depth>2.4 && length<5.6 &&
          (attack?.contest?.pressure>.36 || attack?.collapse>.42)) {
        route('chest',true);
        const lead=options[1];
        if (lead && !lead.blocked && !lead.canRecover && lead.passLine>lead.passLimit+.09 &&
            lead.receiveSpace>Math.max(1.62,F.airOpen) && lead.cost<.4 && lead.value>direct.value) return options.reverse();
        options.length=1; // 顺下不成立时，继续保留中长距离跳传的备选。
      }
      // 上篮扑封到位也可越过封堵。高吊只送给近筐接应或切入人，保留回防与传线检查。
      const bailout = !requested && p.gathering && p.busy==='layup' && p.gathering.step!=='floater' && p.gathering.scoopTime==null && q.visible && q.ready &&
        (attack?.contest?.pressure>.36 || attack?.collapse>.42 && !p.gathering.starting) && room(defs,q)>1.85;
      if (!requested && (p.gathering.pull && attack?.contest?.pressure>0 || bailout) &&
          (direct.blocked || direct.canRecover || direct.passLine<direct.passLimit+.08)) {
        if (length>5.4 && length<=8) route('skip');
        if (length>2 && length<8.5 && room(defs,q)>1.32 && (!bailout || cut || depth<3.2)) route('lob');
        const score = o => o.blocked || o.canRecover || o.passLine<o.passLimit ? -Infinity : o.value;
        options.sort((a,b)=>score(b)-score(a));
      } else if (!requested && (attack?.contest?.pressure>.36 && p.gathering.airborne ||
          !p.gathering.pull && attack?.collapse>.52 && p.gathering.foot && !p.gathering.starting && q.visible && room(defs,q)>2.5) &&
          length>5.4 && length<=8 &&
          (direct.blocked || direct.canRecover || direct.cost>.38 || direct.passLine<direct.passLimit+.07)) {
        route('skip');
        const score=o=>o.blocked || o.canRecover || o.passLine<o.passLimit+.07 ? -Infinity : o.value;
        if (score(options[1])>score(direct)) options.reverse();
      }
      return options;
    }
    route('chest');
    if (length > 5.4) route('skip');
    if (length > 1.55 && (cut || ground < 1.3) && length < 8.7) route('bounce');
    // 杀进内线后弱侧正往篮下切，平传要穿过补防时，比较越过人群的高吊。仍验到球时间和落点。
    const crossCut = !p.dead && cut && q.visible && q.ready && p.x*q.x<0 && dist(p,H)<3 &&
      length>4.5 && length<8 && read>.75 && ground<1.25;
    if (front || crossCut) route('lob');
    if (cut && F.alleyEnabled && depth <= F.alleyRange && q.y <= H.y + 0.12 && length >= 1.05 && length <= 11.5) route('alley');
    return options;
  }

  // 投篮起手与真正离手相差约半秒。估计防守人的最短回追时间，考虑惯性、被挡和失位。
  // 近身正面受压和还没看清防守是两件事，均不能靠球员能力或战术偏好换成空位。
  // 跳投松手已对齐最近的执行帧，防守预估同时扣除旧的半帧取整与一帧执行偏差。
  const shotReadTime = .028 - 1.5/60;
  // 冲筐急停时脚下还有向前的惯性，预估出手时给补防留出收脚时间。
  const shotLead = p => {
    const brake = .025*clamp((scalar(p,axis(p,H))-2)/2);
    return clamp((p.receiving && p.catchLead ? p.catchLead : p.jumpLead) + shotReadTime + brake, .29, .78);
  };
  // 只从可见的髋肩、间隔和横向速度识别踩错侧。补防和实际出手时机继续由全场投篮窗口判断。
  function wrongFoot(p,g,h) {
    if (!g?.visible || !g.lean || g.down || g.stun>0 || g.flight>0) return 0;
    const side=(g.x-p.x)*h.y-(g.y-p.y)*h.x;
    const bias=Math.sign(side)*(g.lean.x*h.y-g.lean.y*h.x);
    const chase=-Math.sign(side)*(g.vx*h.y-g.vy*h.x);
    return clamp((Math.abs(side)-.74)/.72)*clamp((bias-.18)/.43)*clamp((2.5-chase)/1.5);
  }
  function shotWindow(view, defs, forward, gapShot, releaseTime=shotLead(view.self)) {
    const p = view.self,
      h = axis(p, H);
    let releaseGap = 8,
      frontGap = 8, closeout = 0, brakeRisk = 0,
      closeRisk = 0,
      threats = 0,
      crowded = false,
      displaced = 0;
    for (const q of defs) {
      const line = axis(q, forward),
        closing = scalar(q, line);
      const recovery = Math.max(0, q.stun - q.age / 60, 0.7 * q.screened - q.age / 60);
      if (q.down && q.stun - q.age / 60 >= releaseTime) continue;
      // 沉退、横向绕掩护、落地都需要时间重新转向。已在前扑的人仍按实际速度追赶。
      const across = Math.abs(q.vx * line.y - q.vy * line.x);
      // 刚退停但仍后压时估算换脚。转向、刹车与换脚取较长者，记忆中的姿态不外推。
      const weight = q.visible && q.lean ? .036 * clamp(-(q.lean.x*line.x+q.lean.y*line.y)) : 0;
      // 面向射手但髋还没收回，不能同时按平衡站位立刻前扑。用可见卸力替代原来的转向估计。
      const plantRisk=!p.receiving && !p.dead && !p.stepped && (p.handleEnd<.25 || p.chain)
        ? wrongFoot(p,q,h) : 0;
      const turn = Math.max(weight, .12*plantRisk, 0.035 * Math.min(across, 4) + 0.028 * Math.max(0, -closing));
      // 假投后看见的横向错位仍要逐人计算。空中按原惯性飘移，着地后才有地面加速度。
      // 正面封盖、冲向新落点的人和弱侧补防照常压缩窗口，不能把骗跳当作全场空位。
      const air = q.visible && q.flight > 0 ? Math.min(q.flight, releaseTime) : 0;
      const reaction = Math.max(recovery, air || (q.z > 0.18 ? 0.22 : 0), clamp(0.14 - 0.033 * closing + turn, 0.04, 0.35));
      const pursuit = Math.max(0, releaseTime - reaction);
      const top = 3.7 + 3.2 * q.r.spd;
      const start = clamp(closing, 0, top);
      const accel = Math.min((top - start) / 28, pursuit);
      const inertia = air ? view.physics.airTravel(air) : Math.min(reaction, 0.15);
      // 接球时刚在退的防守人会刹停。转向耗时已计入 reaction，不能再让他以原速度倒退一整拍。
      const coast = p.receiving && !air && closing < 0 ? Math.min(inertia, -closing / 56) : inertia;
      const travel = closing * coast + start * accel + 14 * accel * accel + top * (pursuit - accel);
      const separation = len(Math.max(0, dist(q, forward) - travel), across * 0.14);
      const front = (q.x - p.x) * h.x + (q.y - p.y) * h.y;
      const gap = dist(q, p);
      const lateral = Math.abs((q.x - p.x) * h.y - (q.y - p.y) * h.x);
      const miss =
        air > 0 && gap < 2.75
          ? clamp((air - 0.09) / 0.2) * clamp((lateral - 0.88) / 0.57) * clamp((separation - 0.72) / 0.6)
          : 0;
      displaced = Math.max(displaced, miss);
      // 掩护减速限制追赶，不会让站在投篮线上的防守人失去原地干扰。
      const inPlace = q.visible && !q.down && q.stun <= q.age/60 && gap < 1.85 && front > .5*gap;
      const active = (recovery < .2 || inPlace) && miss < .32;
      const close = active && front >= -.28 && gap < 1.72;
      if (close) crowded = true;
      // 身后防守得绕到出手侧。地面起步和加速已计入追防，绕行最多计一步，追上来的对手还能封盖。
      const trail = front < -0.45 ? 0.62 : 0;
      const detour = p.stepped && trail ? clamp(-front - Math.max(0, scalar(q, h)) * releaseTime, trail, 1) : trail;
      const atRelease = separation + detour;
      // 侧滑或退防的守将也能刹停折返。只对刚看到、还在持球人身前的守将估算，
      // 先按速度扣掉制动时间，沿用同一套加速度。直扑与折返只取更危险的一条。
      if (p.handleEnd<.55 && !p.receiving && !p.dead && !p.stepped && !air && !q.down &&
          (q.visible || q.age<=3 && !q.flight && q.z<=.02) && recovery<.08 && gap<3.15 && front>.2*gap &&
          view.physics.isThree(p.x,p.y)) {
        const ready = clamp((Math.cos(q.face)*line.x+Math.sin(q.face)*line.y-.35)/.48);
        // 上次看见后已经过掉的反应时间不再重算。贴近的守将只需转肩就能干扰。
        const delay = Math.max(.04,.08-q.age/60,recovery,.135*plantRisk);
        const reach = stopGap(q,forward,delay,Math.max(0,releaseTime-delay-speed(q)/28));
        const turnReach = Math.max(ready,clamp((2.35-gap)/.55)*clamp((2.7-speed(q))/1.15));
        brakeRisk=Math.max(brakeRisk,turnReach*clamp((1.68-reach)/.63)*clamp((3.15-gap)/.52));
      }
      releaseGap = Math.min(releaseGap, atRelease);
      // 已面向接球点的正面守将不用先转身。按他能加速到的位置评估接投收益。
      const returning = view.returnSpot;
      // 余光间隔采样。刚刚看见的正面回扑在两次观察之间按短期记忆延续，不能转头一帧就当成空位。
      // 中投急停时，正对出手点而尚未横滑的守将仍能迈出第一步。沿用短时记忆，
      // 角度、朝向、加速与剩余反应时间仍按此人的上次可见状态估算。
      const square = !p.receiving && front>.84*gap && releaseTime>.4 && closing>-.85 &&
        dist(p,H)>4.15 && !view.physics.isThree(p.x,p.y);
      const remembered = q.age>0 && q.age<=4 && gap<3.55 &&
        (p.receiving ? closing>1 : square || closing>-.85 && across>1.4 && releaseTime>.4) &&
        !q.down && !q.flight && q.z<=.02;
      if (front > (returning ? 0 : .5*gap) && (q.visible || remembered) && !air && active) {
        const facing = Math.cos(q.face)*line.x + Math.sin(q.face)*line.y;
        // 同一对传球人立刻回传时，防守已经看过两处接球点。留出回身加速的一步。
        const ready = returning ? 1 : clamp((facing-.55)/.4)*(1-plantRisk);
        // 横滑中仍面对持球人的小步防守可以直接扑。真正向后沉退的人要先把速度降下来。
        const balanced = clamp((3+closing)/1.6);
        const headStart = Math.max(0,reaction-Math.max(returning ? 0 : .06,recovery))*ready*balanced;
        const reachGap = Math.max(0,atRelease - headStart*Math.min(top,start+28*pursuit));
        frontGap = Math.min(frontGap,reachGap);
        // jumpLead3 多算了两拍，shotLead 还给观察留了余量。全速扑来的守将不能靠这段余量多跑半步。
        // 仍在退或远处尚未启动的人，和已冲向出手点的人分开估计。始终使用同一人的朝向、速度与位置。
        // 高速横穿时，转正前的位移和以同一加速度刹停的距离会让人冲过投篮线。
        // 原有间距已含部分侧向位移，取较大者，避免把横移算两遍。
        const crossTravel = across * (Math.min(reaction,releaseTime) + Math.min(across/56,pursuit*.5));
        const expected = Math.max(reachGap,crossTravel) + start * (2/60 + shotReadTime);
        // 接球时，已经向出手点扑且能追到一步以内，不能只因起步远就把干扰打折。
        const arriving = p.receiving && closing>0 ? ready*clamp((1.25-reachGap)/.36)*clamp(closing/.38) : 0;
        const engaged = Math.max(clamp((2.95-gap)/.6),clamp((closing-.5)/3),arriving);
        closeout = Math.max(closeout,engaged*clamp((1.47-expected)/.51)*clamp((1.2-crossTravel)/.7));
        // 持球人急停时，同向追防可以收脚回扑。横移距离是刹车路径，不是松手时保底的空隙。
        // 逐人比较直追和先刹停再扑两条可达路径。只读已看见的地面守将，不改变防守人的实际反应。
        if (!p.receiving && !p.dead && !p.stepped && gap < 3.35 && recovery < .08 &&
            across>1.4 && closing>-.85 && releaseTime>.4 && (speed(p)>1.25 || ready>.6 && closing>0)) {
          const stopTime = speed(q)/28;
          const delay = Math.max(.07,recovery,.135*plantRisk);
          const run = Math.max(0,releaseTime-delay-stopTime);
          const braking = clamp((1.55-stopGap(q,forward,delay,run))/.66);
          // 正面跟人且已经横滑，先刹住横向速度。转向耗时已算入 reachGap，不能按原速再滑完整个反应期。
          const slide = across * (delay + Math.min(across/56,run*.5));
          const readyReach = ready*balanced*clamp((1.27-reachGap)/.64)*clamp((1.18-slide)/.54);
          brakeRisk = Math.max(brakeRisk,Math.max(braking,readyReach)*clamp((3.35-gap)/.72));
        }
        // 正面已经举手的守将几乎不用转身。用同一个人的追防距离压低接投收益，不能拿另一侧的空隙抵掉。
        if (p.receiving && q.stance && !p.stepped && !p.dead && view.clock>2.5)
          closeRisk = Math.max(closeRisk,clamp((1.25-reachGap)/.45)*clamp((2.4-gap)/.35));
      }
      // 停球后只数亲眼看到、守在身前或正在合围的防守人。身后追兵还要能在离手前追到肩侧。
      if (p.dead && q.visible && active) {
        const nextGap = dist(project(q, .18), p);
        const pressing = front >= -.75 && gap < 1.83 && nextGap < 1.83;
        const arriving = closing > 1.45 && gap - closing * releaseTime < 1.85 && atRelease < 1.45;
        if (pressing || arriving && (front >= -.28 || gap < 1.85 && nextGap < 1.2)) threats++;
      }
      if (p.receiving && !p.dead && !p.stepped && view.clock > 2.5) {
        // 每个防守人分别算。近处只要转身就能干扰，远处全速直扑才赶得上，给快投保留短空档。
        // 即使起手很快，已经朝出手点冲来的防守人也可能贴到身前。
        const nearby = clamp(1 - (gap - view.physics.contestRange) / 2);
        const exposed = clamp((releaseTime - .35) / .15) * nearby;
        // 预计追到 1.45 米内时，按完整威胁评估。离手仍有 1.8 米时保留接投机会。
        const risk = Math.max(clamp((1.8 - atRelease) / .35) * exposed, clamp((.95 - atRelease) / .55));
        closeRisk = Math.max(closeRisk, risk);
      }
    }
    const checked =
      (view.facingRim && defs.some((q) => q.age < 7)) ||
      (defs.length === 3 && defs.every((q) => q.age < (dist(q, p) < 3.8 ? 7 : 15)));
    const likelyGap = Math.min(gapShot, releaseGap + 0.26 * Math.max(0, gapShot - releaseGap));
    return { releaseTime, releaseGap, frontGap, likelyGap, crowded, checked, displaced, closeRisk, closeout, brakeRisk, doubled: crowded && threats > 1 };
  }

  // 起扣前只估算能碰到举球线路的防守人。沿用实际的两步落脚，普通起扣不猜随机扣法。
  // 直起前比较同一个举球点。守将在筐前能刹住，不把横移的速度一直外推到篮板后。
  // 传球端多给球飞行的时间；接球端只看这一拍，已被甩开的追兵仍交给原追防判断。
  function rimStop(p, at, g, arrival, power) {
    if (!g.visible || g.down || g.flight || g.stun>.08 || g.screened>.08) return 0;
    const d=dist(at,H);
    if (d<.55 || d>2.55) return 0;
    const h=axis(at,H), point=offset(at,h,Math.max(0,d-.48));
    const front=(g.x-at.x)*h.x+(g.y-at.y)*h.y;
    if (front<.16 || dist(g,H)>1.42+arrival*4 || dist(g,point)>1.32+arrival*4) return 0;
    const edge=.52*g.r.blk+.28*g.r.intD+.20*g.r.str+.78*(g.jump.reach-p.jump.reach)-
      .65*power-.35*p.r.str;
    if (edge<=-.04) return 0;
    const delay=.08, run=arrival+.22-delay-speed(g)/28;
    const gap=run>0 ? stopGap(g,point,delay,run) : dist(project(g,delay+speed(g)/56),point);
    return clamp((edge+.04)/.15)*clamp((1.15-gap)/.56)*clamp((g.r.blk-.68)/.18)*
      clamp((front+.08)/.52)*g.certainty;
  }

  // knownPlayers 已将最后一次观察推进到本拍。只推算剩余收球和举球时间，
  // 不读取场上的真实位置，不把横穿后已经离开的防守人吸回放球点。
  function rimRead(view,defs) {
    const p=view.self, d=dist(p,H);
    if (p.dead || p.stepped || p.post || view.command || view.clock<3.5 || d>2.8) return;
    const h=axis(p,H), spot=offset(p,h,Math.max(0,d-.48));
    const point=offset(p,h,Math.max(0,d-.52));
    const run=view.physics.gatherTime+.38-.10;
    let risk=0,guard,recent=0;
    for (const q of defs) {
      if (q.down || q.age>18 || q.flight || q.stun>.08 || q.screened>.08 || q.r.blk<.72) continue;
      const reach=clamp((q.r.blk+.6*(q.jump.reach-p.jump.reach)-.55*p.r.dunk-.25*p.r.str-.03)/.18);
      if (!reach) continue;
      // 同一防守人刚刚封盖过自己，即使他正在弱侧静候，也保留原有的一步警惕。
      if (p.receiving && d<=2.55 && q.age<=13 && q.id===view.denial?.id) {
        const speedIn=scalar(q,axis(q,point)), weight=view.denial.weight;
        if (speedIn>=-.4) {
          const gap=dist(q,point)-Math.max(0,speedIn)*.36-weight*(.40+.82*clamp(speedIn/2));
          recent=clamp((1.95-gap)/.8)*reach*q.certainty*weight;
        }
      }
      // 已在加速的追防人不要求先有封盖记录。头 0.10 秒延续惯性，余下按速度上限估计追近距离。
      const closing=scalar(q,axis(q,spot));
      if (closing<1.55 || dist(q,H)<d-.12 || closing<.62*speed(q)) continue;
      const gap=dist(q,spot)-.10*closing-run*Math.min(3.7+3.2*q.r.spd,closing+9*run);
      const value=clamp((1.65-gap)/.84)*reach*q.certainty;
      if (value>risk) { risk=value; guard=q; }
    }
    return {risk,guard,recent};
  }

  function dunkPressure(view, defs, pick) {
    const p=view.self, h=axis(p,H), d=dist(p,H), stand=pick.v==='stand';
    const feet=pick.steps?.wp;
    const lead=feet ? feet.reduce((s,w)=>s+w.T,0) : stand ? 0 : view.physics.gatherTime;
    const point=offset(p,h,Math.max(0,d-.55));
    const time=lead+(stand ? .26 : .32);
    const power=stand?p.r.sdunk:p.r.dunk;
    let risk=0;
    for(const q of defs) {
      if(q.down || q.age>6 || Math.max(q.stun,q.screened)-q.age/60>=time) continue;
      if (!feet && !p.stepped) risk=Math.max(risk,rimStop(p,p,q,0,power));
      const front=(q.x-p.x)*h.x+(q.y-p.y)*h.y;
      const toward=scalar(q,axis(q,point));
      const side=(q.x-p.x)*h.y-(q.y-p.y)*h.x, across=Math.abs(side);
      if ((!q.visible && q.age>2) || (front<.1 && toward<3) || (across>1.45 && toward<2.6)) continue;
      // 已经往外扑、或者很快横穿到举球点另一侧，不能按静止护筐人处理。
      const lateral=q.vx*h.y-q.vy*h.x;
      // 侧面赶来的守将可能先切进举球点，然后才横穿。检查收球期间横穿路线时的距离，
      // 即使他的对抗值不足以正面顶住，也可能伸手迫使持球人晚一步起跳。
      if (!stand && !feet && !p.receiving && q.visible && !q.flight && q.stun<=0 && q.screened<=0 &&
          scalar(p,h)>3.5 && side*lateral<0 && front>.3 && front<d && across>.25 && Math.abs(lateral)>2.35) {
        const cross=-side/lateral;
        if (cross>=lead && cross<lead+.18 && Math.abs(side+lateral*time)<.85 && toward>1) {
          const gap=dist(project(q,cross),point);
          const hand=clamp((q.r.blk+.85*(q.jump.reach-p.jump.reach)-.25)/.25);
          risk=Math.max(risk,.84*clamp((.82-gap)/.54)*hand*clamp((1.05-power)/.26));
        }
      }
      if (!feet && (scalar(q,h)<-.85 || Math.abs(lateral)>2.35 && side*(side+lateral*time)<0 &&
          Math.abs(side+lateral*time)>.36)) continue;
      // 只按已有速度预估协防。站在弱侧的人不会瞬移到筐下，已过肩的追兵必须真的追得上。
      const flight=clamp((q.flight||0)-q.age/60,0,time);
      const travel=flight ? view.physics.airTravel(flight) : Math.min(time,.32);
      const gap=dist(project(q,travel),point)-Math.max(0,toward)*(flight?0:time-travel);
      const close=clamp((1.36-gap)/.78);
      const square=clamp((front+.18)/.71);
      const chase=clamp((toward-3)/2.8)*clamp((front+1.15)/1.2);
      const reach=q.jump.reach-p.jump.reach;
      const match=.48*q.r.blk+.32*q.r.intD+.2*q.r.str-.6*power-.4*p.r.str+.85*reach;
      const wall=clamp((match+.1)/.36)*Math.max(square,chase);
      risk=Math.max(risk,q.certainty*close*wall);
    }
    return risk*clamp((view.clock-2)/1.4);
  }

  // 落脚能绕开人，球离手时仍可能撞上同一名护筐者。每套可走的脚步分别读一次。
  function finishPressure(view, defs, pick, commitment, driving) {
    const p = view.self, F = view.physics, { v } = pick;
    if (v==='reverse' || p.post || view.clock<=2) return 0;
    if (v==='dunk' || v==='stand') return dunkPressure(view,defs,pick);
    const steps = pick.steps || (v==='power' || v==='normal' && p.finishPlan.fv>2.6 ?
      F.finishSteps(p.finishPlan,v) : null);
    const plant = steps?.wp.at(-1) || p, floater = v==='floater';
    const air = floater ? F.floatTime : F.layTime;
    const time = (steps ? steps.wp.reduce((s,w)=>s+w.T,0) : F.gatherTime) + air;
    const glide = floater ? steps.floatSpeed : Math.max(0,dist(plant,H)-.72)/.5;
    const release = floater ? floatPoint(plant,glide,F.airTravel(air)) :
      pick.lift?.release || offset(plant,F.stepLiftDir(plant,v,steps?.wp),glide*F.airTravel(air));
    const path = dist(p,release)>.05 ? axis(p,release) : axis(p,H);
    const runnerRead = floater && !p.dead && !p.post && !p.receiving && !p.stepped && !view.command &&
      !view.pick && !view.link && dist(p,H)>3.3 && time>.26 ? createArc(p) : 0;
    let risk = 0;
    for (const q of defs) {
      if (q.age>10) continue;
      const front = (q.x-p.x)*path.x+(q.y-p.y)*path.y;
      const delay = Math.max(q.stun,q.screened)-q.age/60;
      if (delay>time || front<-.65 && (!q.visible || scalar(q,path)<2.8)) continue;
      // 已经起跳的人仍沿惯性封堵，但不能在空中掉头再追。
      const airLeft = clamp((q.flight||0)-q.age/60,0,time);
      const reaction = Math.min(time,Math.max(.18,delay,airLeft));
      const from = project(q,airLeft ? F.airTravel(airLeft) : Math.min(.18,reaction));
      const chase = time-reaction, toward = scalar(q,axis(from,release));
      const run = clamp(toward+10*chase,0,3.7+3.2*q.r.spd)*chase;
      const gap = dist(from,release)-run + .65*clamp((.48-front)/1.1);
      const size = 1.1*(q.jump.reach-p.jump.reach)+.58*(q.body-p.body);
      const danger = clamp((size+.42*q.r.blk+.36*q.r.intD-.55)/.20);
      // 远端防守人未开始收缩，不能假设他会抛下对位全速扑来。抛投抢的是外侧半步。
      const help = clamp((3.65-dist(from,release))/1.25);
      // 双脚横跳先看防守人能否跟到起跳侧。横移方向相反或追兵尚未过肩，不能直接穿人封筐。
      const evade = v==='hop' && (front<0 || scalar(q,axis(q,plant))<-.45);
      // 欧洲步第二脚已绕进防守人内侧，且离手点确实拉开，仍有抢在追防前起跳的优势。
      const cross = v==='euro' ? clamp((dist(q,H)-dist(plant,H))/.77)*clamp((dist(q,release)-1)/.56) : 0;
      const plantRisk = evade ? clamp((1.35-dist(project(q,.26),plant))/.27) : 1-.68*cross;
      // 地面起步不重复惩罚同一拨补防。进入收步后 releaseContest 按实际举球点重读。
      const known = commitment?.wall.includes(q.id);
      // 已在全速上篮，弱侧来人横移只能追到身后。让出正面这一步时保留抢起的机会。
      const lead = front+.24*(scalar(q,path)-scalar(p,path));
      const across = Math.abs((q.x-p.x)*path.y-(q.y-p.y)*path.x);
      const face = v==='normal' && scalar(p,path)>3 && (across>1.32 || front<0) ? clamp((lead+.16)/.68) : 1;
      const close = floater ? clamp((1.46-gap)/.62)*clamp((toward+2.2)/1.4) : clamp((1.65-gap)/.94);
      risk = Math.max(risk, q.certainty*danger*help*plantRisk*face*(known ? .12 : 1)*close);
      // 抛投放球点比收球点靠里。侧面能补到的人即使盖帽不强也会干扰，比较停下、传出与继续冲筐。
      if (runnerRead && front>0 && q.visible && !q.down && !airLeft && delay<.14) {
        const arrive = Math.min(gap,stopGap(q,release,.11,Math.max(0,time-.07-speed(q)/28)));
        risk=Math.max(risk,runnerRead*clamp((1.98+.25*danger-arrive)/.89)*q.certainty);
      }
      // 直线上篮还要过守将的身体。即使不擅长盖帽，已经站在正面的人也能封住举球点。
      // 只看眼前已经到位的防守。错位、绕开正面和从身后追赶，仍按原来的封盖风险判断。
      if (v==='normal' && driving && !known && scalar(p,path)>2.15 && q.visible && delay<.1 &&
          front>0 && across<1.32 && dist(p,q)<2.1) {
        const body = clamp(.62+.8*(q.r.str-p.r.str)+1.35*(q.h-p.h)+.44*(q.r.intD-.6));
        const square = clamp((1.35-across)/.68)*clamp((front+.1)/.58);
        const contact = clamp((1.65-dist(from,release))/.84)*square;
        risk = Math.max(risk,body*contact*q.certainty);
      }
    }
    return risk*clamp((view.clock-2)/1.6);
  }

  // 第一步能过去，不等于收球后能出手。比较双方到同一落点的时间，只用眼前的移动和短时记忆。
  function driveCover(p, h, d, defs, read, lead) {
    const foot = read?.steps?.wp.at(-1);
    const distance = Math.min(2.45, d - 1.05);
    const target = foot || offset(p, h, distance);
    const time = foot ? read.steps.wp.reduce((n, w) => n + w.T, 0) : Math.max(
      distance / clamp(scalar(p, h), 5.9, 7), p.finishPick ? lead : 0
    );
    let cover = 0;
    for (const q of defs) {
      if (q.age > 10) continue;
      const front = (q.x - p.x) * h.x + (q.y - p.y) * h.y;
      const delay = Math.max(q.stun, q.screened, q.flight || 0) - q.age / 60;
      const pursuing = front < -.65;
      const reachTime = pursuing ? (foot ? time + lead : distance / clamp(scalar(p,h),5.9,7) + lead) : time;
      if (delay > reachTime || pursuing && (scalar(q,h)<3.5 || !q.visible || dist(q,p)>2.35)) continue;
      // 先沿当前惯性走，再按看得见的速度估计能回到哪里。已过肩的追兵得绕过持球人。
      const turn = Math.min(reachTime, Math.max(0.19, delay));
      const start = project(q, turn);
      const toward = scalar(q, axis(start, target));
      const chase = reachTime - turn;
      const close = clamp(toward + 10 * chase, 0, 3.7 + 3.2 * q.r.spd) * chase;
      const gap = dist(start, target) - close + 0.68 * clamp((0.38 - front) / 0.92);
      const threat = clamp((1.64 - gap) / 0.94) * q.certainty * (0.63 + 0.37 * q.r.blk);
      cover = Math.max(cover, threat);
    }
    return cover;
  }

  // 一次持球只有一份突破判断。第一人被过后仍记得他，第二人接管时不按最近人重置。
  // 动作起手后只更新站位和合法窗口，不能凭空得知对手的协防分工。
  function readAttack(view, mem, defs, mates, h, d) {
    const p = view.self, t = p.t, forward = scalar(p,h);
    const lead = q => (q.x-p.x)*h.x + (q.y-p.y)*h.y;
    // 首次观察就遇到沉退时，不要把停在身后的旁人当成领防。遇到新补防前保留已过掉的第一人。
    if (mem.primary == null) {
      const near = defs.filter(q=>q.visible && dist(p,q)<2.35);
      const first = nearest(near.filter(q=>lead(q)>=-.65 || scalar(q,h)>1.5),p) || nearest(near,p);
      if (first) mem.primary = first.id;
    }
    const primary = defs.find(q=>q.id === mem.primary && q.age < 16);
    if (primary?.visible) {
      if (lead(primary)<-.1 || primary.screened>.1 || primary.stun>.12) mem.beatAt = view.f;
      else if (lead(primary)>.42) mem.beatAt = null;
    }
    const beat = mem.beatAt != null && view.f-mem.beatAt < 36;
    const progress = mem.startDepth-d;
    const driving = progress > .85 || (beat && forward>1.5);
    const target = p.gathering?.foot || offset(p,h,Math.min(2.45,Math.max(0,d-1)));
    const time = clamp(dist(p,target)/Math.max(4.6,forward),.10,.35);
    const front = [], wall = [];
    let pressure = 0;
    for (const q of defs) {
      if (q.age >= 9 || q.screened >= .1 || q.stun > .12 || lead(q) < .10 || dist(q,p)>3.45) continue;
      const gap = lane(p,H,[q],.29);
      const closing = dist(project(q,time), target);
      if (gap > 1.2 && closing > 1.34) continue;
      front.push(q);
      // 占据前方路线或正横向封到起跳点。已让开的追兵和离筐很远的侧翼仍可截传球，但不算补位。
      if (!q.visible || dist(q,H)>d+.1 || (gap > 1.02 && closing > 1.02)) continue;
      const stop = Math.max(clamp((1.2-gap)/.58),clamp((1.36-closing)/.65));
      wall.push(q);
      if (q.id !== mem.primary)
        pressure = Math.max(pressure,stop*rimThreat(q,p));
    }
    const crowd = defs.filter(q => q.age < 7 && dist(p, q) < (mem.trap ? 2.22 : 1.83) &&
      Math.max(q.stun, q.screened) - q.age / 60 < 0.11 &&
      (!mem.screen || dist(q, H) < d + 0.5 || scalar(q, axis(q, p)) > 1.6));
    // 侧面收口也会剥夺运球空间。已落后一步且追不到收球点的人只影响回传线。
    const pinched = crowd.length>1 && crowd.filter(q=>lead(q)>-.75 || dist(project(q,time),target)<1.45).length>1;
    const trapped = pinched && front.length > 0 && d < 3.6;
    // 上扣后推进方向和速度会变，补位者已经到放球点，不能因离筐只剩一步便把他当成身后的追兵。
    if (p.gathering && !p.gathering.pull && driving && d<3.3 && !wall.length) {
      for (const g of defs) {
        if (g.id===mem.primary || !g.visible || g.screened>.1 || g.stun>.08 ||
            dist(p,g)>1.85 || lead(g)<-.18 || dist(g,H)>d+.16) continue;
        const cut = Math.min(dist(project(g,.15),target), dist(g,target));
        if (cut>.98 || lead(g)<.15 && !g.flight && scalar(g,axis(g,p))<1.6) continue;
        wall.push(g);
        pressure=Math.max(pressure,rimThreat(g,p)*clamp((1.24-cut)/.8));
      }
    }
    // 起步时还没见过最近的护筐人，第一脚后才补到正面。不能把新出现的人当作一直在场的领防。
    const arrived = p.gathering?.foot && !p.gathering.pull && d>1.8 && mem.lift?.entry.length===0 &&
      wall.find(g=>g.id===mem.primary && lead(g)>1 && dist(g,H)<1.6 && dist(p,g)<2.1);
    // 单补还在往里收，持球人仍能从侧面进一步逼近。夹停、已无前路和读秒不等。
    const absorb = d<5 && d>2.6 && beat && driving && pressure>.3 && forward>2.5 &&
      !p.dead && !p.gathering && !pinched && wall.length===1 && room(defs,p)>1.22 && p.stam>18 && view.clock>3.5;
    // 收球后领防也可能回到正面。只有当前一脚确实撞上护筐路线才重新权衡。
    const sealed = p.gathering?.foot && !p.gathering.pull && !p.gathering.starting && driving &&
      wall.find(g=>g.id===mem.primary && lead(g)>.48 && dist(g,p)<1.85 &&
        dist(project(g,time),target)<.98 && dist(g,H)<2.6);
    const collapse = trapped ? 1 : arrived ? rimThreat(arrived,p) : sealed ? rimThreat(sealed,p) : d<5 && driving ? pressure : 0;
    // 剩下一个小个子且自己有力量和身高优势，能顶开的单防不能按同等护筐威胁处理。
    const mark = wall.length === 1 && wall[0];
    const mismatch = !trapped && mark && d<2.7 && (!p.gathering || mem.lift?.entry.includes(mark.id))
      ? clamp((p.r.str-mark.r.str-.04)/.23)*clamp((p.h-mark.h-.025)/.14) : 0;
    const contest = p.gathering && !p.gathering.pull ? releaseContest(p,defs,h,d,target,view.physics) : null;
    const danger = collapse*(1-.78*mismatch);
    const path = lane(p,H,defs,.24);
    const free = !front.length && forward > 1.5 && p.stam>18 && lane(p,H,mates,.3)>.88
      ? clamp((path-1.16)/.44)*clamp((3.85-d)/.64) : 0;
    const power = Math.max(p.r.lay,p.r.dunk);
    const finish = .24*free*clamp((power-.58)/.24) - .22*driving*danger*(.6+.4*t.iq)*(1-.6*p.r.str);
    return { d, primary, beat, driving, front, wall, crowd, contest, absorb, sealed:!!sealed, collapse:danger, finish, trapped, mismatch, pinched };
  }

  const rimThreat = (g,p) => .48+.27*g.r.blk+.17*g.r.intD+.08*clamp((g.h-p.h+.08)/.24);

  // 终结已经开始。读举球点附近真正够得到球的人，包含原领防和追到侧肩的封盖者。
  // 不读取防守按钮。只沿眼前的惯性推一小段，不能让身后还没追上来的人阻止空篮。
  function releaseContest(p,defs,h,d,plant,{contact,blockFront}) {
    const {airborne,step,late}=p.gathering;
    const dunk=p.busy==='dunk', evade=step==='reverse' || step==='floater' || step==='euro';
    const scoop=p.gathering.scoopTime;
    const look=scoop!=null && late ? scoop : late ? .07 : .14;
    const spot=p.gathering.release || (airborne ? offset(p,h,Math.min(Math.max(0,d-.65),dunk ? .48 : .24)) : plant);
    let pressure=0;
    const blockers=[];
    for (const g of defs) {
      if (!g.visible || g.stun>.08 || g.screened>.1 || dist(g,p)>2.8) continue;
      const lead=(g.x-p.x)*h.x+(g.y-p.y)*h.y;
      if (g.flight<=(late ? .17 : .27)) continue;
      const gap=Math.min(dist(g,spot)+.16,dist(project(g,look),spot));
      // 跳起追帽要能追到出手侧。隔着篮筐、已飞过头、矮一截的晚扑都打折。
      const reach=clamp((1.98-gap)/.89);
      const level=clamp((g.h+g.z-p.h-p.z+.78+.3*g.r.blk)/.76);
      // 已在另一肩、够不到举球点的追防不会让持球人放弃空篮。
      const across=((g.x-p.x)*h.y-(g.y-p.y)*h.x)*p.gathering.hand;
      const to=project(g,look);
      // 前跨挑篮已经举到出手点。侧后追兵在放球前仍到不了球前，不能只凭起跳高度改传。
      if (scoop!=null && late && lead<blockFront*dist(g,p) && dist(g,H)>d &&
          dist(to,H)>dist(spot,H) && gap>contact) {
        const aim=axis(spot,H);
        if ((to.x-spot.x)*aim.x+(to.y-spot.y)*aim.y < blockFront*dist(to,spot)) continue;
      }
      const side=((to.x-spot.x)*h.y-(to.y-spot.y)*h.x)*p.gathering.hand;
      // 近筐最后一拍，侧后方的手仍隔在另一肩，不能只凭腾空高度判成已经封住举球点。
      if (late && airborne && step==='normal' && d>=.85 && d<1.25 && lead<.1 && across<-.65 && side<-.58 && gap>contact) continue;
      if (!dunk && across<-.57 && side<-.48 && gap>.62 && g.h+g.z<p.h+p.z+.42) continue;
      if (dunk && lead<.12 && g.z<p.z-.08 && g.h+g.z<p.h+p.z-.11) continue;
      const angle=lead<-.48 ? clamp((1.4-gap)/.57)*clamp((1.53-dist(g,p))/.62) : 1;
      // 扣篮已在筐上方，看追兵是不是真追到了球前，不为落后半身的扑跳放弃扣篮。
      if (step==='reverse' && (d<1.24 || lead<.15)) continue;
      if (evade && lead<.25 && g.flight<.31) continue;
      // 守将在侧后方起跳时，要先追到举球点。收球人已经升到筐边时，晚到的低手不算封盖。
      if (lead<.05 && dist(g,H)>d+.4 && gap>.72) continue;
      if (late && d<1.18 && lead<.3 && g.z+g.h<p.z+p.h-.35) continue;
      // 欧洲步正在绕肩。扑向上一脚的人只有仍能守住举球侧才算有效封盖。
      if (step==='euro' && lead<.85 && (g.r.blk<.55 || g.flight<.45)) continue;
      if (dunk && (dist(g,p)>1.48 && lead<.24 || p.z>.75 && (dist(g,H)>d+.43 || d<.85) && g.h+g.z<p.h+p.z+.15)) continue;
      // 高举球侧能越过小个封盖时，按双方伸手差和力量差估算对抗余量。真能碰到球的高点仍按原压力。
      const over=dunk && airborne ? clamp((p.jump.reach-g.jump.reach-.3)/.2)*
        clamp((p.r.str-g.r.str)/.45)*clamp((p.z+p.jump.reach-g.z-g.jump.reach)/.45) : 0;
      const danger=reach*angle*level*rimThreat(g,p)*(evade ? .74 : 1)*(1-.48*over);
      pressure=Math.max(pressure,danger);
      if (danger>.28) blockers.push({id:g.id,danger});
    }
    return {pressure,count:blockers.length,blockers};
  }

  // 外传的收益来自篮下机会实际变差、落点可用、线路有余量。能接投与接稳再传取更好的一种。
  function outletAdvantage(attack,p,q,foot,space,now,margin,threat) {
    const depth=dist(foot,H);
    if (!attack.collapse || !q.visible || !q.ready || depth<attack.d+1.35 || depth>8.2) return 0;
    const moving = attack.pinched && margin>.16 && now>.86 && space>now+.36 && dist(q,foot)>.85 &&
      scalar(q,axis(q,foot))>2.1 && dist(foot,p)>dist(q,p)+.5;
    const receive=clamp((Math.min(space,now+(moving ? 1 : .48))-1.26)/.86);
    const follow=Math.max(clamp((threat-.32)/.52),.74*creator(q.r));
    // 侧翼接到可以再组织，内切接到可以直接攻筐。命中差的远端射手不会因为空得远而加倍。

    const benefit = attack.trapped ? .47+.36*p.t.passIQ : .38+.59*p.t.passIQ;
    // 在低位原地接球、被夹停球时沿用解围判断。突分偏好只影响真实突破。
    const preference = attack.driving && !attack.beat ? .78+.63*p.play.kick : 1;
    // 收步后 edge 同时决定是否看见机会和机会价值，传线风险交给 offer 里的 cost 只扣一次。
    const laneBonus = p.gathering ? 1 : .48+.52*clamp((margin-.12)/.57);
    return attack.collapse * receive * follow * laneBonus * benefit * preference;
  }

  // 突破已吸引补防，先找能接稳的最佳传球和可执行的个人进攻。明显更好的选项仍按场面走。
  // 同一次突破只取一个意愿样本，不因多种传法、收步或多观察几帧就提高分球率。
  function driveChoice(view,mem,options,win,attack) {
    const {self:p,physics:F}=view;
    if (win.command || win.relief || view.clock<=2.2 || p.dead || view.manualWall) return win;
    let pass, self;
    for (const o of options) {
      if (o.blocked || o.command) continue;
      if (o.kind==='pass' && !o.alley && !o.exchange && !o.canRecover &&
          o.receiveSpace>F.airOpen && o.passLine>o.passLimit+.12 && (!pass || pass.value<o.value)) pass=o;
      if ((o.kind==='finish' || o.route==='angle' || o.route==='clear' || o.route==='runner') &&
          (!self || self.value<o.value)) self=o;
    }
    // 单补还在侧面，传球明显占优但下一步也能安全逼近时，记住接应人。
    // 已经夹住、读秒或出现更好目标仍即时出球。接近的机会仍由原来的突破倾向决定。
    if (F.kickGap>0 && (F.single>0 || F.double>0) && attack.absorb && !mem.kickRead && !view.command) {
      const next=options.reduce((best,o)=>o.continueDrive && !o.blocked && (!best || o.value>best.value) ? o : best,null);
      if (!mem.drawRead && win===pass && next && self && pass.value>self.value+F.kickGap &&
          pass.receiveSpace>2.2 && !pass.cut && pass.threat<.86 && dist(pass.target,H)>attack.d+1.35 &&
          lane(p,H,attack.wall,.29)>1 && pass.passLine>pass.passLimit+.26) {
        mem.drawRead={id:pass.to,mark:attack.wall[0].id,until:view.f+48};
      }
      if (mem.drawRead && view.f<=mem.drawRead.until && attack.wall[0].id===mem.drawRead.mark && next) {
        const same = win.kind==='pass' && win.to===mem.drawRead.id && !win.cut &&
          win.passLine>win.passLimit+.17 && !win.canRecover && win.threat<.86;
        if (!same && win.kind!=='fake' && win.route!=='reset') return win;
        // 收球后由 readGather 重新验线，空篮可以直接终结。没有合法脚步就继续运球。
        return options.find(o=>o.kind==='finish' && !o.blocked && o.value>.38) || (self?.route==='runner'?self:next);
      }
    }
    if (!self || !pass || win!==self && win!==pass || Math.min(pass.value,self.value)<.45) return win;
    // 延续原来的突破方向，夹停或被封住时重新比较顺下机会。收球后每帧按举球点重新评估。
    // 持球人和队友都有机会才由倾向决定。明确被护筐人封住时，收窄这次扣篮的相近分值区间。
    if (win===pass && self.kind==='finish' && self.pressureCost>0 &&
        (self.finishPick?.v==='dunk' || self.finishPick?.v==='stand') &&
        pass.shotRoom>1.8 && pass.net>0) {
      // 接应净收益已经扣除传线与接球代价。只缩小接近时的抽签范围，不另加一份传球分。
      const margin=F.kickGap*(1-clamp(pass.net));
      if (pass.value-self.value>margin) return win;
    }
    const changed = !mem.kickRead || attack.wall.some(q=>!mem.kickRead.wall.includes(q.id));
    const urgent = attack.trapped || pass.cut && dist(pass.target,H)<2.45 && pass.receiveSpace>2 &&
      !attack.mismatch && (attack.pinched || attack.sealed);
    if ((changed || urgent) && (!F.kickGap || Math.abs(pass.value-self.value)>F.kickGap)) return win;
    if (changed) mem.kickRead = {roll:mem.kickRead?.roll ?? view.sample(),wall:attack.wall.map(q=>q.id),f:view.f};
    const {roll}=mem.kickRead;
    const selected = roll < p.play.kick ? pass : self;
    selected.kickChoice = { roll, chance:p.play.kick, to:pass.to };
    return selected;
  }

  // 回到原传球人手里仍难以出手时，比较持球人自己的机会。换位、顺下和解围另算。
  function relayCost(p,q,line,attack,clock) {
    if (p.lastFrom!==q.id || !p.fromSpot || dist(p.fromSpot,q)>=1.48 || p.dead || p.post || p.exchange ||
        attack.trapped || attack.wall.length>1 || clock<3 || line.inside || line.cut) return 0;
    const stationary = clamp((2.35-line.shotRoom)/.98);
    const read = .4+.38*p.t.passIQ+.22*p.t.vision;
    return read*(1-.65*attack.collapse)*.52*stationary;
  }

  // 跑到另一侧不一定能获得更好的机会。对比同一接应人上次接稳和现在预计出手时的威胁。
  // 首次回传、真正的空切和解围不受影响。三人轮转要等球绕过一圈才比较。
  function priorCatch(view,q,line,attack) {
    const p=view.self, recent=p.recentCatches;
    if (!recent?.length || p.dead || p.post || p.stepped || p.exchange || view.command ||
        view.clock<4 || attack.trapped || line.inside || line.alley || line.cut || line.blocked ||
        (p.lastFrom===q.id ? !p.returns : recent.length<3)) return;
    return recent.find(t=>t.id===q.id && Number.isFinite(t.depth) && Number.isFinite(t.gap) && typeof t.arc==='boolean');
  }

  function rotationCost(view,q,last,net,space) {
    const p=view.self;
    const before=shotThreat(q.r,last.depth,last.arc,last.gap,view.physics.contestRange);
    const stale=clamp((before+.12-net)/.18)*clamp((3-space)/.65);
    const loops=p.lastFrom===q.id ? p.returns : 1;
    return stale*(.28+.12*Math.min(loops,3))*(.6+.25*p.t.passIQ+.15*p.t.vision);
  }

  // 体力只改变同一条传线的用途。接球、运招和收脚共用当前可见的接应人和真实回手窗口。
  function reliefValue(view, q, line, defs, repeat) {
    const {self:p, clock, relief} = view;
    if (!relief || line.blocked || line.alley || line.canRecover || line.riskLevel>2 ||
        line.receiveSpace<=1.38 || clock<=line.arrival+1.1 || q.fatigued ||
        p.lastFrom===q.id && p.returns) return -Infinity;
    // 余光只扫到接应人而没看清防守时先转头确认。
    if (q.sight==='edge' && (defs.length<3 || defs.some(g=>g.age>=7))) return -Infinity;
    if (line.passLine<=line.passLimit+.08) return -Infinity;
    return relief*(1.24+.24*q.lead+.17*clamp((line.receiveSpace-1.4)/1.2)) -
      line.cost-.16*line.arrival-.18*repeat;
  }

  // 动作服务于过肩、拉开投篮空间或冲筐。当前目标仍有优势时提高改传代价，
  // 遇到协防时降低。运招、续招与收步共用同一批可见接应人、传线和球员意愿。
  function actionRead(view, mem, attack, mates, defs, add) {
    const {self:p,clock} = view;
    if (view.command || view.manualWall) return;
    const outlets = mates.filter(q=>q.visible && q.ready && q.id!==view.requested && q.id!==view.planted);
    if (p.gathering) return readGather(view,mem,attack,outlets,defs,add);
    if (!p.dribble || clock<=2.2) return;
    const help = attack.crowd.length>1 || attack.wall.length>1 || attack.collapse>.3;
    const gap = room(defs,p,.15);
    const pull = p.dribble.mv==='stepback';
    // 未收招不能提前按投篮，但横拨、胯下也可能已经为下一拍拉开空位。
    const shot = attack.d>3.4 && attack.d<7.9 && !help ?
      clamp((gap-1.45)/.95)*jumpTouch(p.r,view.physics.isThree(p.x,p.y))*p.play.pull : 0;
    const open = pull ? clamp((gap-1.45)/.95)*skill(p.r,attack.d) :
      Math.max(shot,attack.beat && !attack.front.length ? .85 : 0,clamp(attack.finish/.24));
    const keep = .78 + .54*open - .14*help;
    const read = .4*p.t.passIQ + .32*p.t.vision + .18*p.r.hnd + .1*p.play.kick;
    const chance = clamp(.12 + .94*read + .12*help);
    for (const q of outlets) {
      const rolling = scalar(q,axis(q,H))>1.25 && dist(q,H)<5.7;
      const rest = view.relief && !q.fatigued;
      const attackPass = help || rolling || dist(q,H)<=3.2;
      if (!rest && !attackPass) continue;
      for (const line of deliveries(view,q,defs)) {
        // 没人来夹就不为慢速高吊中断变向，收稳后仍可重新组织高低位。
        if (line.alley || line.pass==='lob' && !help) continue;
        const {inside,receiveSpace:space,target} = line;
        const rim = attackPass && inside && dist(target,H)<attack.d-.55 && space>1.35;
        const outside = help && !inside && space>1.85 && dist(target,H)<8.2 &&
          room(defs,q)>1.45 && line.threat>.63;
        const relief = rest && room(defs,q)>1.16 ? reliefValue(view,q,line,defs,0) : -Infinity;
        if (!rim && !outside && relief===-Infinity) continue;
        const roll = mem.kickRead?.roll ?? mem.passRoll;
        const feed = rim || outside ? line.value + .16*(read-.5) + .12*help + .08*(rim && rolling) : -Infinity;
        const recover = relief!==-Infinity && (relief>=feed || roll>=chance);
        const value = recover ? relief : feed;
        const blocked = line.blocked || (!recover && roll>=chance ? '继续原动作' : '');
        const why = recover ? '体力不足，球回手后交给接应人' : rim ? '运球中看到内线空位，提前喂球' : '运球吸引协防，分给空侧';
        add('pass',value,why,{...line,value,why,route:'movePass',keep,chance,roll,relief:recover,sight:q.sight},blocked);
      }
    }
    return keep;
  }

  // 收步后只有已经开始的终结与仍来得及送出的传球可选。不同帧沿用同一意愿样本。
  function jumperPressure(view, defs, lift) {
    const p=view.self, rim=axis(p,H), point=project(p,Math.min(.09,p.gathering.remaining));
    let pressure=0;
    for (const g of defs) {
      if (!g.visible || g.stun>.08 || g.down || g.screened>.1 || dist(g,p)>2.65 ||
          (g.x-p.x)*rim.x+(g.y-p.y)*rim.y<-.28) continue;
      const gap=dist(g,p), first=lift.before?.find(d=>d.id===g.id);
      const {releaseGap}=shotWindow(view,[g],point,gap,p.gathering.remaining);
      const miss=Math.abs((p.x-g.x)*g.vy-(p.y-g.y)*g.vx)/Math.max(.1,speed(g));
      pressure=Math.max(pressure,PH.AirPass.shotDanger(gap,first?.gap ?? gap,scalar(g,axis(g,p)),g.flight,releaseGap,miss));
    }
    return pressure;
  }
  // 只认自己见过的位移和朝向。掠过身后的追兵不等于身前的通道被打开。
  function soldLane(p,shown,defs,attack) {
    if (attack.trapped || attack.contest?.pressure>.48) return 0;
    const end=p.gathering?.release || p.gathering?.foot || (p.gathering ? project(p,.1) : offset(p,axis(p,H),Math.min(1.55,dist(p,H))));
    const eta=p.gathering ? clamp(p.gathering.left+.09,.1,.26) : .22;
    const space=room(defs,end,eta);
    if (space<1.02 || lane(p,end,defs,eta)<.72) return 0;
    for (const before of shown.guards) {
      const g=defs.find(m=>m.id===before.id && m.visible);
      if (!g || dist(g,before)<.2) continue;
      const dir=axis(before,shown.point);
      if (scalar(g,dir)<.9 || scalar(g,dir)-scalar(before,dir)<.35 || scalar({vx:g.x-before.x,vy:g.y-before.y},dir)<.15) continue;
      // 斜退横扑可能仍然靠近篮筐。既看终点，也看收步通道有没有真的让开。
      const future=project(g,.1), u=axis(p,dist(p,end)<.4 ? H : end);
      const offsetFromLane=m=>Math.abs((m.x-p.x)*u.y-(m.y-p.y)*u.x);
      if (dist(future,end)<dist(before,end)+.19 &&
          offsetFromLane(future)<offsetFromLane(before)+.23) continue;
      return clamp((space-.9)/.62)*(.65+.4*p.r.lay+.16*p.play.drive);
    }
    return 0;
  }
  // 出球水准连续影响余光、送肩和读第二拍，分球意愿仍用本次持球的同一个样本。
  function dishSkill(t) {
    return clamp((.38*t.passIQ+.34*t.vision+.28*t.accuracy-.52)/.4);
  }
  // 低位二打一只看持球人的观察。最近看见的跑者可引导转头，真实出球仍须看清。
  function rimPartner(p, mates, defs, craft) {
    const toward=axis(p,H), depth=dist(p,H);
    if (depth>5.45 || depth<.65) return;
    const wall=nearest(defs.filter(g=>g.visible && g.stun<.1 && dist(g,H)<depth+.55),p);
    if (!wall || dist(p,wall)>3.1) return;
    const cover=defs.filter(g=>g!==wall && g.age<20);
    let best;
    for (const q of mates) {
      if (!q.ready || q.age>10+16*craft || dist(p,q)<1.3 || dist(p,q)>6.7) continue;
      const landing=project(q,.21), rim=dist(landing,H);
      if (rim>4.5 || dist(landing,p)<1.35 || room(cover,landing,.16)<1.48 ||
          lane(p,landing,cover,.19)<.48) continue;
      const shoulder=toward.x*(landing.y-p.y)-toward.y*(landing.x-p.x);
      if (Math.abs(shoulder)<.78 || dist(landing,wall)<.9) continue;
      const value=1.4*Math.max(q.r.lay,q.r.dunk)+.48*Math.min(3,room(cover,landing,.16))-.35*rim;
      if (!best || value>best.value) best={q,wall,value};
    }
    return best;
  }
  function readGather(view,mem,attack,mates,defs,add) {
    const {self:p,clock,physics:F} = view, {t} = p;
    const lift = mem.lift ??= {entry:attack.wall.map(q=>q.id)};
    lift.roll ??= mem.kickRead?.roll;
    // 领防已被甩到侧后方，另一人从收球前就挡在筐前，也算实际的协防。
    // 传球人只用看见的落点判断，不能把空篮身后的两名追兵算成包夹。
    const stopped = mem.primary!=null && !p.gathering.pull && attack.collapse>.32 && (attack.driving || attack.trapped) &&
      attack.wall.some(g=>g.id!==mem.primary && dist(g,p)<2.85 && g.stun<.08);
    const outside = !p.gathering.pull && attack.collapse &&
      attack.wall.some(q=>!lift.entry.includes(q.id) || q.id!==mem.primary && attack.beat);
    // 原本挡住顺下点的人已经起跳扑向持球人。只看可见的速度和腾空，不能预读防守指令。
    const jumpers = !p.gathering.set && attack.d < 5 ? defs.filter(g => g.visible && g.flight > .18 && dist(g,p)<2.65 &&
      scalar(g,axis(g,p))>1.3 && dist(g,H)<attack.d) : [];
    // 已决定过的普通分球不重抽。守将转向球或射手跑出接投空间，仍用同一份意愿比较。
    const reviewed = mem.kickRead && !attack.wall.some(q=>!mem.kickRead.wall.includes(q.id)) && !jumpers.length;
    // 只认亲眼看到的补防。原地盯人、单人追防、刚被晃倒的防守人不能凭空制造传球口。
    const helpers = p.gathering.pull && !mem.calledShot ? defs.filter(g=>{
      const from=lift.before?.find(d=>d.id===g.id);
      return from && g.id!==lift.mark && g.visible && g.stun<=.08 && dist(g,p)<2.1 &&
        dist(from,p)-dist(g,p)>.48 && scalar(g,axis(g,p))>1.65 && dist(g,H)<=attack.d+.2;
    }) : [];
    if (p.gathering.pull) {
      if (mem.calledShot) return;
      attack.contest={pressure:jumperPressure(view,defs,lift)};
    }
    const cover=attack.contest;
    const craft=dishSkill(p.t);
    // 传线还没打开就记下护筐者。比较的是同一个人有没有从队友一侧扑到球前。
    const lay=p.busy==='layup' && !p.gathering.pull;
    const dunk=p.busy==='dunk' && !p.gathering.pull;
    if (dunk) {
      // 扣篮已经启动时记住接应人身边的守将。即使第一拍传线被挡，也能识别之后的离人补防。
      lift.pairs ??= mates.filter(q=>q.visible && dist(q,H)<4.2).map(q=>{
        const g=nearest(defs.filter(g=>g.visible && g.stun<.08 && g.id!==mem.primary),q);
        return g && dist(g,q)<2.2 ? {to:q.id,id:g.id,...point(g)} : null;
      }).filter(Boolean);
    }
    if (lay) {
      lift.guards ??= defs.filter(g=>g.visible && dist(g,p)<3.65 && dist(g,H)<attack.d+.32)
        .map(g=>({id:g.id,...point(g)}));
      if (p.highPickup) lift.raised=true;
      // 收球时先让对手看到真实终结。强传手面对尚未表态的护筐人，更愿意举球读第二拍。
      if (view.lowPair && !view.command && clock>2.2 && p.gathering.left>.09 && (mem.passRoll*83)%1<.64+.36*craft)
        lift.pocket=true;
      // 先护上盘再读协防。不等到出球路线完全打开才抬手，否则已经被逼到篮板背面。
      if (p.gathering.left>.10 && (attack.front.length || attack.crowd.length || cover.pressure>.15) &&
          mates.some(q=>(q.visible || q.age<=10+9*craft) && dist(q,p)>1.1 && dist(q,p)<8.8 && room(defs,q,.14)>1) &&
          (mem.passRoll*83)%1<.36+.63*craft) lift.pocket=true;
    }
    // 每个合法出球帧保留当时看得见的传线与自身压力。起手参照 lift.routes 单独保留。
    const live=lift.live={frame:view.f,pressure:cover.pressure,collapse:attack.collapse,lines:[]};
    const crowd = attack.wall.length>1 || attack.trapped;
    // 领防回追、同一个人从地面起跳都不算新协防。收步看路线，腾空只看能封到球的人。
    const fresh=id=>id!==mem.primary && !lift.entry.includes(id) && !mem.kickRead?.wall.includes(id);
    const newHelp=mem.kickRead && !p.gathering.pull && (p.gathering.airborne ?
      cover.blockers.some(g=>g.danger>.55 && fresh(g.id)) : attack.wall.some(g=>fresh(g.id)));
    // 已跑起的扣将遇到单个晚到的小个子，保留冲扣优势。只调整这一次传球意愿，不替代实际碰撞判罚。
    const lateGuard = p.busy==='dunk' && p.gathering.foot && p.gathering.twoSteps && !attack.pinched &&
      !attack.sealed && !attack.trapped && !jumpers.length && !cover.pressure && attack.wall.length===1 && attack.wall[0];
    const power = lateGuard && scalar(p,axis(p,H))>3.6 && dist(lateGuard,p.gathering.foot)>1.25 ?
      clamp((p.r.dunk-.75)/.2)*p.play.dunk*clamp((p.h-lateGuard.h+.6*(p.r.str-lateGuard.r.str))/.32)*
      clamp((.84-rimThreat(lateGuard,p))/.19) : 0;
    // 篮下接球后已能直接扣，身后追兵没有封住放球点，不在空中折返给外线。
    if (p.busy==='dunk' && attack.d<1.6 && !cover.pressure && !jumpers.length &&
        !attack.trapped && room(defs,p,.12)>1.9) return;
    const skill = clamp((t.passIQ-.45)/.28,.06,1.5)*F.bail();
    const limit = .14+.84*t.passIQ+(crowd ? .38*(1-t.passIQ):0);
    for (const q of mates) {
      if (!F.airOutlet(q.id)) continue;
      const [line] = deliveries(view,q,defs,null,attack);
      live.lines.push({to:q.id,net:line.threat-line.cost-.12*line.arrival,space:line.receiveSpace,
        margin:line.passLine-line.passLimit,recover:line.canRecover,blocked:line.blocked});
      // 举球期间用同一时刻的预计接球收益比较。已有的篮下空位不因匀速外推又变成一次新机会。
      let prior;
      if (p.gathering.pull) {
        const reads=lift.routes ??= {};
        prior=reads[q.id];
        if (!prior) reads[q.id]={blocked:!!line.blocked,net:line.threat-line.cost-.12*line.arrival,
          margin:line.passLine-line.passLimit,closed:line.canRecover};
      }
      // 假投指令和读秒仍读场，但不要抢走指令或为无权发起的改传消耗抽样。
      if (line.blocked || view.plannedFake || p.gathering.stepping || clock<=2.2) continue;
      const {target:foot,arrival,receiveSpace:space,threat,cost} = line;
      const length=dist(p,q), width=room(defs,q);
      // 背身出手本就带对抗。只有封到举球点且出现能接稳的明显空位，才值得中断勾手或后仰。
      if (p.gathering.postShot && (cover.pressure<.5 || line.canRecover || space<2.1 ||
          width<1.65 || line.passLine<line.passLimit+.12 || threat<.72 || cost>.35)) continue;
      const depthAt=dist(foot,H), touch=jumpTouch(q.r,line.arc);
      // 看接稳及举球的余量。防守能及时追回的线路，不把队友脚下的空地当成接投机会。
      const receiver=p.busy==='layup' && depthAt>3.3 && depthAt<7.8 && !line.canRecover &&
        line.passLine>line.passLimit+.1 && cost<.52 ?
        clamp((touch-.64)/.15)*clamp((line.shotRoom-1.85)/1.1)*clamp((width-1.45)/.92) : 0;
      const closing=lay && defs.find(g=>{
        if (!g.visible || g.stun>.06 || dist(g,p)>2.25) return false;
        const was=lift.guards.find(m=>m.id===g.id);
        return g.flight>.14 && g.z>.08 || was && dist(was,q)+.32<dist(g,q) &&
          scalar(g,axis(g,p))>1.25 && dist(g,p)<1.72;
      });
      // 外撤接应要沿用原来读跳封的时机。短传只给能在篮侧接稳、接着终结的队友。
      const low=lay && view.lowPair?.q.id===q.id && q.visible && depthAt<3.35 &&
        dist(q,H)<3.95 && !line.canRecover &&
        width>1.45 && space>1.44 && cost<.54 && line.passLine>line.passLimit+.06 &&
        clock>arrival+.75 && !view.command && !view.manualWall;
      const helpAtBall=low && dist(view.lowPair.wall,p)<2.15 &&
        (closing || cover.pressure>.32 || view.lowPair.wall.flight>.12);
      const drawn=closing && !line.canRecover && width>1.38 && space>Math.max(F.airOpen,1.68) &&
        line.passLine>line.passLimit+.13 && length<8.6 && cost<.49 && threat>.58;
      // 侧面还有能接球的人、护筐者正在靠拢时，双手把球带到外肩，先给出真上篮威胁。
      // 尚未出现必须立即出球的优势时，善传者可在本来的步幅内继续读。贴身或短传机会不等。
      const canLift=lay && depthAt>3.2 && width>1.4 && space>1.6 && length<8.8 &&
        (attack.front.length || attack.crowd.length || cover.pressure>.15) && !view.command &&
        !line.canRecover && line.passLine>line.passLimit+.12 && cost<.5 && clock>arrival+.9;
      // 领防在横抢时也可能一度接近持球人。只有短时仍然逼近，才当作回收封盖。
      const coming=g=>!g.flight && dist(project(g,.13),project(p,.13))<dist(p,g);
      const meet=canLift && (cover.pressure>.24 || attack.front.some(g=>g.visible &&
        dist(g,p)<2.08 && dist(g,H)<attack.d+.2 && (g.flight>.1 || coming(g) && scalar(g,axis(g,p))>.82)) ||
        defs.some(g=>g.visible && g.flight>.1 && g.z>.06 && dist(g,p)<2.24));
      // 起跳后改传外线须有实际封筐压力。侧后追兵跳得再高，也不能替代眼前的补防。
      const rimPressure=!p.gathering.airborne || depthAt<3.2 || cover.pressure>0 || attack.collapse>.2;
      // 收步时还在朝队友亮球，举过肩本身不说明防守已经扑来。
      // 只排除这条新证据，起跳、夹击、补位、顺下以及原有的紧急分球照旧。
      // 篮下已站人的收缩也可能很高。接应人仍被贴住且举球点没有压力时，保留本人终结。
      const selling=p.shown>0 && p.gathering.foot && !attack.pinched && !attack.trapped &&
        !jumpers.length && !closing && !line.leadCut && cover.pressure<.4 &&
        (attack.collapse<.2 || !cover.pressure && width<=1.52);
      const reread=rimPressure && (drawn || meet && lift.raised && !selling);
      let chosen;
      const offer = (value, why, prob, risk=0) => {
        if (!(prob>0)) return;
        const roll = lift.roll ??= view.sample();
        // 只在传线仍有余量时保留原上篮步幅，来不及再举就照常出球。
        if (low && lift.pocket && !lift.raised && !helpAtBall && !crowd && !attack.trapped &&
            p.gathering.left>.16 && !line.canRecover && line.passLine>line.passLimit+.22) return;
        if (canLift && lift.pocket && p.gathering.foot && !lift.raised && !attack.trapped &&
            !attack.pinched && !jumpers.length && !closing && !line.leadCut && attack.collapse<.2 && cover.pressure<.4 &&
            room(defs,p,.1)>1.24 && line.passLine>line.passLimit+.3 && space>2.2) return;
        // 已经读过的单补仍在侧肩，收第二步还能看见同一个接应人。起跳封盖、夹停、
        // 篮下短传或读秒不能等。沿用本次意愿，到下一步重新看人和传线。
        const draw = mem.drawRead;
        if (draw?.id===q.id && view.f<=draw.until && !p.gathering.pull && p.gathering.foot &&
            !attack.pinched && attack.wall.length===1 && attack.wall[0].id===draw.mark &&
            cover.pressure<.36 && !jumpers.length && line.slip==null && clock>3.5) {
          // 单补已贴到身前或传线即将收窄，趁安全时出球。被追得上的线路仍等下一拍复查。
          const sealed = dist(attack.wall[0],p)<1.32 && lane(p,H,attack.wall,.15)<.65;
          if (line.canRecover || !sealed && line.passLine>line.passLimit+.15) return;
        }
        // 人没换也可能从侧肩追到正面，或放掉顺下队友。明显新优势解除旧平局上限，仍看读场能力和原抽样。
        const urgency = !p.gathering.pull && (stopped || attack.trapped) && !line.canRecover &&
          space>2.1 && line.passLine>line.passLimit+.17 ? attack.collapse*clamp((t.passIQ-.48)/.42) : 0;
        // 沿用本次进攻的意愿，在可传的人中优先找能接投的队友。
        value+=.6*receiver;
        const advantage = p.play.kick>0 && !line.canRecover && space>Math.max(2.1,F.airOpen) &&
          line.passLine>line.passLimit+.09 && line.shotRoom>1.85 && threat>.71 && value-cost>1+F.kickGap &&
          (line.leadCut || line.slip!=null || cover.pressure>.36 || stopped || attack.sealed || attack.trapped);
        const changed=newHelp || advantage || reread || helpAtBall;
        const chance=Math.min(prob+(1-clamp(prob))*.38*urgency,limit+(1-limit)*risk,
          mem.kickRead && !changed ? p.play.kick : 1);
        const take=chance*(1-.78*power);
        // 同一条线路有多项证据时只留最高价值的一次选择，不重复抽取或叠加。
        if (roll<take && (!chosen || value-cost>chosen.value)) {
          const data={...line,value:value-cost,why,route:'dish',chance:take,roll};
          if (chosen) Object.assign(chosen,data);
          else chosen=add('pass',data.value,why,data);
        }
      };
      // 已举过球且看见护筐人扑向自己，重新比较留给队友的机会。仍走原有合法传线、时钟和失手结算。
      // 收步与腾空共用一次举球读防。补位已扑到举球点时，重新看真正能接投或直接终结的出口。
      if (helpAtBall && lift.raised && !p.gathering.late &&
          (cover.pressure>.4 || view.lowPair.wall.flight>.1 || width>1.86 && space>1.95)) {
        const finish=Math.max(q.r.lay,q.r.dunk);
        offer(1.26+.65*finish+.38*craft+.54*cover.pressure-.3*arrival,
          '护筐人扑到身前，短传给低位接应人',(.26+.62*craft+.22*p.play.kick)*F.bail(),.68);
      }
      const insideFeed=depthAt<2.95 && length<5.45 && Math.max(q.r.lay,q.r.dunk)>.69;
      const catchFeed=depthAt>3.3 && depthAt<7.85 && touch>.69 && line.shotRoom>1.75;
      const cleanFeed=lay && lift.raised && !line.canRecover && (insideFeed || catchFeed) &&
        width>1.52 && space>1.95 && cost<.46 && line.passLine>line.passLimit+.16;
      const commit=cleanFeed && !selling && rimPressure && (cover.pressure>.26 || closing || attack.pinched);
      if (commit && clock>arrival+.66) {
        const help=Math.max(cover.pressure,attack.collapse,closing?.flight>.14 ? .63 : 0);
        const fit=insideFeed ? Math.max(q.r.lay,q.r.dunk) : touch;
        const open=clamp((Math.min(space,width+.55)-1.75)/1.28);
        const choice=(crowd?F.double:F.single)*F.bail()*(.66+1.7*craft)*(.72+.88*p.play.kick);
        offer(1+.58*fit+.62*help+.55*open-.29*arrival-.2*p.r.lay,
          '封盖已扑到举球点，传给能直接出手的队友',choice,help);
      } else if (reread && lift.raised && !p.gathering.late && clock>arrival+.64 &&
          (depthAt<3.15 || depthAt<8.1 && line.shotRoom>1.52 && touch>.57)) {
        const pressure=Math.max(cover.pressure,attack.collapse,closing?.flight>.14 ? .68 : 0);
        const edge=.36*clamp((space-1.36)/1.3)+.38*pressure+.26*craft;
        const willing=(crowd?F.double:F.single)*F.bail()*(.5+1.4*craft)*(.62+.68*p.play.kick);
        offer(1+.52*threat+.76*edge-.32*arrival-.15*p.r.lay,
          '举球引来封盖，转给空侧接应人',willing,pressure);
      }
      // 同一名守将从队友一侧移向扣将，且已经实际封到扣篮线路，才重读空出来的短传。
      if (dunk && !p.gathering.late && depthAt<3.2 && length<5.6 && clock>arrival+.55 &&
          width>1.45 && space>Math.max(F.airOpen,1.65) && !line.canRecover &&
          line.passLine>line.passLimit+.1 && cost<.44 && threat>.65) {
        const was=lift.pairs.find(a=>a.to===q.id);
        const g=was && defs.find(g=>g.id===was.id && g.visible && g.stun<.08 && g.screened<.1);
        if (g && dist(g,p)<2.1 && dist(g,q)>dist(was,q)+.35 && dist(g,p)+.35<dist(was,p) &&
            (cover.blockers.some(b=>b.id===g.id) || attack.wall.includes(g) &&
              (jumpers.includes(g) || scalar(g,axis(g,p))>1.25 && attack.collapse>.42))) {
          const pressure=Math.max(cover.pressure,attack.collapse);
          const edge=clamp((space-1.35)/.85)*Math.max(q.r.dunk,q.r.lay);
          offer(1+.68*edge+.55*pressure-.24*arrival-.2*p.r.dunk,'扣篮引来近侧补防，短传空出的篮下',
            (crowd?F.double:F.single)*F.bail()*(.42+1.49*craft)*clamp(edge/.55),pressure*craft);
        }
      }
      // 同一路收步。篮下只有一个人挡路时，先记住他和接应人之间的距离。
      // 若他冲过来截停且把身后让空，仍用本次分球意愿和同一条真实传线与终结比较。
      if (!p.gathering.pull && attack.d<4.6 && depthAt<3.45 && length>1.1 && length<5.7 && clock>arrival+.55) {
        const front=attack.wall.filter(g=>g.visible && g.stun<.08 && dist(g,p)<3.05);
        const g=front.length===1 && front[0];
        if (g) {
          const reads=lift.inside ??= {};
          const was=reads[q.id] ??= { mark:g.id, space:dist(g,q), at:view.f };
          const step=was.mark===g.id && view.f-was.at>=4 && dist(g,q)>was.space+.28 &&
            scalar(g,axis(g,p))>1 && dist(g,p)<1.9;
          if ((step || jumpers.includes(g)) && space>Math.max(F.airOpen,1.5) && width>1.25 &&
              line.passLine>line.passLimit+.09 && !line.canRecover && cost<.46 && depthAt<attack.d+.75) {
            const edge=clamp((space-1.3)/.88)*Math.max(q.r.dunk,q.r.lay);
            offer(1.12+.85*edge+.19*t.accuracy-.24*arrival,'护筐人扑向举球手，送到身后',
              F.single*skill*(.55+.63*p.play.kick)*clamp(edge/.54));
          }
        }
      }
      if ((!p.gathering.pull || jumpers.length) && line.slip!=null && dist(foot,H)<2.2 && clock>arrival+.55 && space>Math.max(1.6,F.airOpen)) {
        const helper=defs.find(g=>g.id===line.slip);
        const edge=clamp((space-1.3)/.85)*Math.max(q.r.dunk,q.r.lay);
        const danger=rimThreat(helper,p)*clamp((2.42-dist(helper,p))/1.32);
        const prob=(crowd?F.double:F.single)*skill*(.74+.52*p.play.kick)*clamp(edge/.55);
        offer(1+edge+.57*danger-.28*arrival-.2*Math.max(p.r.lay,p.r.dunk),'补防离开弱侧，绕过外肩送到篮下',prob);
        continue;
      }
      if (helpers.length && !line.canRecover && clock>arrival+.7 && length<8.5) {
        const freed=helpers.some(g=>{
          const before=dist(lift.before.find(d=>d.id===g.id),q);
          return before<2.75 && width>before+.46;
        });
        const rim=dist(foot,H)<2.85, arc=F.isThree(foot.x,foot.y) && dist(foot,H)<7.8;
        const ability=rim?Math.max(q.r.dunk,q.r.lay):arc?q.r.three:0;
        if (freed && ability>.68 && space>Math.max(F.airOpen,rim?1.65:2.05) && line.passLine>line.passLimit+.08) {
          const prob=(crowd?F.double:F.single)*skill*(.4+.6*p.play.kick)*t.vision*clamp((space-1.35)/.95);
          offer(1+.82*ability+.28*t.accuracy-.33*arrival,'举球吸引补防，分给漏掉的队友',prob);
          continue;
        }
      }
      const jump = nearest(jumpers,q);
      if (jump && length>=1.1 && length<5 && dist(q,H)<attack.d && dist(jump,q)<2.3) {
        const finish=Math.max(q.r.dunk,q.r.lay);
        if (dist(foot,H)<Math.min(3.1,attack.d-.36) && space>Math.max(1.6,F.airOpen) &&
            space>dist(q,jump)+.35) {
          const edge=clamp((space-1.3)/.85)*finish;
          const prob=(crowd?F.double:F.single)*skill*(.74+.52*p.play.kick)*clamp(edge/.55);
          offer(1+edge-.24*arrival,'补防起跳，送到空出来的篮下',prob);
          continue;
        }
      }
      // 近筐起跳送远端需经过转肩和飞行。接应人仍被贴住时，不能只靠匀速外推预支空位。
      if (p.gathering.pull && jumpers.length && depthAt>3.3 && length>5.4 && width<2.1) continue;
      if (p.gathering.pull && line.canRecover && width<1.2 &&
          depthAt>3.3 && space<F.catchGap) continue;
      if (p.gathering.pull &&
          length<10 && !(p.lastFrom===q.id && p.returns) &&
          clock>arrival+.68 && space>Math.max(1.25,F.airOpen) && line.passLine>line.passLimit &&
          (!line.canRecover || line.passLine>line.passLimit+.14 && space>1.8 && cost<.3)) {
        const depth=dist(foot,H), arc=F.isThree(foot.x,foot.y);
        const ability=depth<2.65 ? Math.max(q.r.dunk,q.r.lay) : jumpTouch(q.r,arc);
        if (depth<8.45 && ability>=.56 && threat>.49) {
          const open=clamp((space-1.2)/1.12), three=p.gathering.three ?? F.isThree(p.x,p.y), touch=jumpTouch(p.r,three);
          const from=lift.spaces?.find(m=>m.id===q.id);
          const margin=line.passLine-line.passLimit;
          const opened=prior && (prior.blocked || prior.closed && !line.canRecover || prior.margin<.05 && margin>.18);
          const improved=prior && threat-cost-.12*arrival>prior.net+.055;
          const gained=!from || opened || improved || line.cut && depth<from.depth-.5;
          const read=.45*t.vision+.3*t.passIQ+.25*t.shot;
          const upgrade = depth<2.55 || arc && ability>.7 || ability>touch+.08;
          const threatUp=read>.54 && space>1.6 && threat>.71 && cost<.32 &&
            (gained || upgrade && (touch<.7 || room(defs,p,.12)<1.94));
          // 空位三分换篮下，两人仍可回收、队友正撤出禁区时，不把接稳当成能直接终结。
          if (three && touch>=.7 && cover.pressure<.32 && depth<2.55) {
            const crowded=defs.filter(g=>g.age<9 && g.stun<.1 && g.screened<.1 &&
              Math.min(dist(g,H),dist(project(g,.18),foot))<3.65).length>1;
            if (crowded && !line.cut && (scalar(q,axis(q,H))<-.45 || space<2.2)) continue;
          }
          // 外弹和背身外传后的空位接投，不为普通的外围回传中断起手。
          if (p.lastFrom===q.id && depth>2.55 &&
              (three && cover.pressure<.61 ||
               lift.onCatch && (mem.spacingCatch || p.fromPost) && touch>=.72 && cover.pressure<.18 && room(defs,p)>2.1)) continue;
          // 出手点仍有余量的射手只为真正空出的篮下让出三分。
          if (three && touch>=.75 && cover.pressure<.32 && depth>2.55) continue;
          const protect=three && touch>=.75 && cover.pressure<.61;
          if (!cover.pressure && (!threatUp || attack.d<2.6)) continue;
          // 中投手起手后没有被扑防时，比较起手时看见的盯防与队友预计接球空间。
          if (!three && !cover.pressure && touch>=.8 && (!from || from.space>=2 || space<2)) continue;
          if (protect && (space<1.9 || threat<.8)) continue;
          // 压力刚出现时，普通接应人现在还被贴着，不能只看他按当前速度跑出的空位。
          if (!three && lift.onCatch && cover.pressure>0 && cover.pressure<.35 &&
              depth>2.65 && !line.cut && width<1.45 && !line.alley) {
            const own = shotThreat(p.r,attack.d,false,(1-cover.pressure)*F.contestRange,F.contestRange);
            const other = shotThreat(q.r,depth,arc,Math.min(line.shotRoom,width),F.contestRange);
            if (other-cost-.12*arrival <= own+readMargin(view)) continue;
          }
          // 两分改传给三分线外的空位射手时，计入多一分的收益。
          const extra=!three && arc && ability>=.7 ? open*read : 0;
          const {edge,chance}=PH.AirPass.shotRead(t,cover.pressure,touch,open,threat+.16*extra,cost);
          if (edge>(cover.pressure ? .01 : .04)) {
            const prob=(crowd?F.double:F.single)*F.bail()*chance*(1.18+.66*p.play.kick+.7*extra);
            // 首次看到可行的改传机会即固定意愿，之后不能因扑防时机改变重抽。
            if (prob>0) lift.roll ??= view.sample();
            // 起手后没有出现新的压力，要扣掉出球时间和传线代价再比较，不能仅凭队友跑动推翻空位。
            if (!cover.pressure && touch>=.7) {
              const own = shotThreat(p.r,attack.d,three,F.contestRange,F.contestRange);
              const other = depth<2.55 ? threat : shotThreat(q.r,depth,arc,line.shotRoom,F.contestRange);
              if (other-cost-.12*arrival <= own+readMargin(view)) continue;
            }
            offer(1+edge+cost,cover.pressure ? '扑防压缩出手空间，改传给空位队友' : '举球时队友跑出更好的机会',prob,cover.pressure);
            continue;
          }
        }
      }
      if (p.gathering.pull || clock<=arrival+.5) continue;
      // 比较能直接起扣的接应点与外线空位。不为短传另抽意愿，也不指定接球人必须扣篮。
      if (line.leadCut) {
        const pressure=Math.max(cover.pressure,attack.collapse);
        const read=.42*t.passIQ+.28*t.vision+.3*p.play.kick;
        const quality=clamp((space-1.25)/.75)*clamp((threat-.7)/.5);
        const gain=threat+.23*quality+.22*read-.12*arrival-.021*length;
        const prob=(crowd||cover.count>1?F.double:F.single)*F.bail()*(.42+1.49*read)*(.6+.4*quality);
        const self=.3+.32*(p.busy==='dunk'?p.r.dunk:p.r.lay)+.13*p.r.str+.12*(p.busy==='dunk')-pressure;
        offer(1+gain-self,'补防扑向持球人，领传顺下的队友',prob,pressure*read);
        continue;
      }
      // 抛投本来就要越过沉退的防守人。只有能逼到举球点的封堵才把它换成外传。
      if (p.gathering.step==='floater' && depthAt>2.85) {
        if (depthAt>3.35 && !attack.trapped && !jumpers.length && cover.pressure<.4 && !line.cut &&
            p.gathering.release && room(defs,p.gathering.release,.15)>1.26 &&
            (line.canRecover || receiver<.25 && line.shotRoom<2.1)) continue;
        const {foot:plant,release}=p.gathering;
        const close=attack.wall.some(g=>dist(g,p)<1.38 ||
          plant && (g.flight>.1 || dist(project(g,.18),release)<1.12));
        // 向外改传时，接稳之后马上会被贴住的队友不能只凭接球距离当成投篮升级。
        // 篮下、实际封盖和正面两人堵截保留原判断。
        if (!cover.pressure && attack.wall.length<2 && line.shotRoom<F.airOpen &&
            !line.cut && line.slip==null && !line.leadCut) continue;
        if (!close && !cover.pressure && !attack.trapped && !jumpers.length) continue;
        // 抛投在减速后仍能越过沉退，不能把传线畅通等同于下一拍有更好的投篮。
        // 真的夹停、多人封盖或补位人已经扑起时保留解围。内线短传单独判断。
        if (!attack.trapped && cover.count<2 && !jumpers.length) {
          const ready=receiver>.22 || width>3 && line.shotRoom>2.35 && !line.canRecover;
          if (!ready && (cover.pressure<.58 || line.canRecover || width<1.78)) continue;
          if (plant && !cover.pressure && !attack.wall.some(g=>g.flight>.1 || dist(g,p)<1.2)) continue;
          if (!plant && !close && cover.pressure<.5) continue;
        }
      }
      // 从篮下撤到球前的防守人让出了短传。传球落点、球到时的补位和接球人的终结能力都要合适。
      const short = !p.gathering.starting && (attack.collapse>.42 || cover.pressure>.4) &&
        length<5.6 && dist(foot,H)<2.85 && width>1.6 && space>Math.max(1.72,F.airOpen) &&
        line.passLine>line.passLimit+.13 && !line.canRecover && cost<.42;
      if (short) {
        const rim=Math.max(q.r.lay,q.r.dunk), help=Math.max(cover.pressure,attack.collapse);
        const read=.45*t.passIQ+.3*t.vision+.25*p.play.kick;
        const gain=.55*rim+.3*clamp((space-1.42)/.84)+.64*help-.56*Math.max(p.r.lay,p.r.dunk)-.3*arrival;
        if (rim>.65 && gain>cost+.12) {
          offer(1+gain,'收步看到篮下漏人，短传到空侧',(crowd?F.double:F.single)*F.bail()*(.34+1.46*read),help*read);
          continue;
        }
      }
      // 收步后，第二人正迎向落脚点时抢在他到位前出球。已经飞到筐下就走原有的封盖判断。
      const helping = receiver>.25 && p.gathering.foot && p.gathering.step==='normal' &&
        attack.driving && defs.some(g=>g.id!==mem.primary && g.visible && g.stun<.08 &&
          dist(g,H)<attack.d && dist(g,p)<2.65 && dist(project(g,.2),p.gathering.foot)<1.45 &&
          scalar(g,axis(g,p.gathering.foot))>1.35);
      const challenged = receiver>.2 && attack.driving && cover.count>0;
      if (receiver>.12 && !p.gathering.starting && (p.gathering.step!=='floater' || challenged) &&
          attack.d>1.18 && !p.gathering.late && (cover.pressure>.25 || helping || attack.wall.length &&
            (attack.trapped || attack.collapse>.34 || stopped || outside) || p.gathering.foot &&
              attack.front.some(g=>g.visible && g.id!==mem.primary &&
                dist(project(g,.18),p.gathering.foot)<1.45 && scalar(g,axis(g,p.gathering.foot))>1.2))) {
        const read=.4*t.passIQ+.3*t.vision+.3*p.play.kick;
        const help=Math.max(cover.pressure,attack.collapse);
        const chance=(crowd?F.double:F.single)*F.bail()*(.48+1.46*read);
        offer(1+.5*touch+.42*help-.28*arrival,'上篮吸引协防，分给能接投的队友',chance,help*read);
        continue;
      }
      // 单人挡路还不等于封到放球点。两个保底外传分支都要用接投空间比较，
      // 不能用队友能再组织的分数或匀速外推的接球空位，替代仍可完成的上篮。
      if (p.busy==='layup' && depthAt>3.3 && !line.cut && !crowd && !attack.pinched &&
          !attack.trapped && !jumpers.length && cover.count<2 && cover.pressure<.55 &&
          !(p.gathering.foot && attack.wall.some(g=>g.stun<.08 && dist(g,p)<1.2)) && (!stopped || line.shotRoom<F.airOpen) &&
          line.shotRoom<F.catchGap) {
        const shot=shotThreat(q.r,depthAt,line.arc,line.shotRoom,F.contestRange);
        const finish=(.3+.32*p.r.lay+.13*p.r.str)*(1-cover.pressure);
        if (shot-cost-.12*arrival<=finish+readMargin(view)) continue;
      }
      if (cover.pressure>.36 && p.gathering.airborne && (attack.driving || mem.startDepth>1.65 || cover.count>1)) {
        const arc=F.isThree(foot.x,foot.y), depth=dist(foot,H);
        // 近筐短传需要人和落点都拉开，对侧空位还可以接球再组织。
        const inside=depth<2.45 && length<5 && space>2.05 && width>1.85;
        const margin=line.passLine-line.passLimit;
        if (!inside && cover.count===1 && space<1.83 && threat<.68) continue;
        // 受封时，传线足够宽且接应人能够持球处理，按接稳间距连续评估风险。
        // 接稳空间不足两米的部分仍然扣回成本，不把下一拍可突破当成空位接投。
        const escape=dunk && !inside && cover.pressure>.45 && margin>.3 && creator(q.r)>.7 && threat>.75;
        const riskLimit=escape ? .42+.26*clamp((space-1.8)/.2) : .42;
        if (space<Math.max(F.airOpen,1.46) || (!inside && (depth<attack.d+.86 || depth>8.2)) ||
            margin<.07 || line.canRecover || cost>.68 || width<1.25 || space<2 && cost>riskLimit ||
            threat<.6 && (inside || space<2.1 || creator(q.r)<.64)) continue;
        // 起跳时的受阻程度和队友能否接着进攻分别比较。整次动作只用原来的一个意愿样本。
        const skillAtSpot=inside ? Math.max(q.r.dunk,q.r.lay) : arc ? q.r.three : q.r.mid;
        const open=clamp((Math.min(space,width+.65)-1.13)/1.03);
        const quality=clamp(.62*Math.max(threat,.7*creator(q.r))+.38*skillAtSpot);
        const pressure=cover.pressure;
        const read=.42*t.passIQ+.28*t.vision+.30*p.play.kick;
        // 封盖到位时，传球判断越好，越能在空中改变原先的选择。读到机会后仍按视野和本人意愿决定。
        const risk=clamp((pressure-.23)/.54)*open*t.passIQ;
        const prob=(crowd||cover.count>1?F.double:F.single)*F.bail()*(.42+1.49*read)*(.55+.45*open)*(.49+.51*quality);
        const finish=.3+.32*(p.busy==='dunk' ? p.r.dunk : p.r.lay)+.13*p.r.str+.12*(p.busy==='dunk')-pressure;
        const value=.78*quality+.35*open+.22*read-.021*length-.12*arrival;
        offer(1+value-finish,'上扣途中封盖逼近，转给更好的接应点',prob,risk);
        continue;
      }
      if (!attack.collapse) continue;
      // 直冲上扣且仍有出球余地时，让防守人多靠近一拍。横移避让遇新补防时保留眼前的传线。
      if (p.gathering.starting && !attack.pinched && !cover.pressure && !jumpers.length &&
          (!outside || p.gathering.twoSteps && (p.busy==='dunk' || p.gathering.step==='normal') &&
            line.passLine>line.passLimit+.15 && !line.canRecover)) continue;
      // 腾空已到筐口，只有仍能在相同高度封住放球点的人才值得改成跨场晚传。
      if (!p.gathering.foot && attack.d<.85 && !attack.wall.some(g=>g.flight>.08 && g.z+g.h>p.z+p.h-.13)) continue;
      // 第一脚后原领防回到面前也可能逼停持球人。必须有人守住下一脚，侧后方追防不算。
      if (!(outside || attack.sealed || stopped || line.beyond || attack.trapped && attack.wall.length)) continue;
      if (reviewed && cover.pressure<=.36 && !line.beyond && !stopped && !attack.trapped && !attack.sealed) continue;
      if (space < F.airOpen || dist(foot,H)<attack.d+1.35) continue;
      const arc=F.isThree(foot.x,foot.y);
      const quality=threat>=.72 && (arc ? q.r.three : q.r.mid)>=.69;
      if (!quality && !crowd && space<2.45) continue;
      const margin=line.passLine-line.passLimit;
      if (margin<.04 || line.canRecover || cost>.68) continue;
      const edge=outletAdvantage(attack,p,q,foot,space,width,margin,threat);
      if (!edge) continue;
      // 远端传球的到位难度已在传线里扣过。接应人有把握且协防已封路时，
      // 让同一次意愿抽样直接比较传与攻，不再把空位质量连续乘两次。
      const evading = p.gathering.step==='reverse' || p.gathering.step==='floater';
      const clean = !evading && (stopped || attack.trapped || attack.sealed) && margin>.15 &&
        space>Math.max(F.airOpen,1.85) && width>1.6 && (arc?q.r.three:q.r.mid)>.68;
      const respond = clean ? Math.max(skill,(.16+.42*t.vision+.31*p.play.kick)*clamp((t.passIQ-.4)/.29)) : skill;
      const prob=(crowd?F.double:F.single)*respond*(clean ? (.7+.55*p.play.kick)*clamp(edge/.29) :
        clamp(edge/.43,0,1.2)*(quality?1:.65));
      // 起跳后跨场转肩有额外代价。准度、距离导致的偏差和晚传风险已经在 pricePass 计入。
      const airRisk = p.gathering.foot ? 0 : clamp(length/7)*.09;
      // 已在篮下起跳，侧后方追兵也会进入夹击圈。只按实际挡在放球点前的人降低空篮价值。
      const committed = p.gathering.foot || jumpers.length || attack.wall.length>1 || stopped ? 0 : clamp((2.35-attack.d)/.6);
      const finish = clamp(.48+.28*Math.max(p.r.lay,p.r.dunk)+.18*p.r.str-
        (.56+.13*+attack.driving)*attack.collapse*(1-committed));
      const advantage = clean ? (.32+.34*t.passIQ+.28*p.play.kick)*attack.collapse*clamp((space-1.32)/.85) : 0;
      offer(1+edge+.18*threat-.021*length-airRisk-finish+advantage,'收球后补防封住路线，传到空侧',prob);
    }
  }

  // 呼叫时确定一次会合点。沿持球人到篮筐的方向量纵深，侧移朝向搭档，不预支队友的下一拍。
  function linkSpot(p, q, mark, h, side, exchange, high, clock, rhythm) {
    const d = dist(p, H), other = dist(q, H), gap = dist(p, q);
    const next = mark?.visible ? project(mark, 0.16) : p;
    // 中锋从外围发起递手时，最近的防守人也可能远在接应人身边，不能把侧翼跟防算成贴身堵肩。
    const shade = clamp(side * ((next.x-p.x)*h.y - (next.y-p.y)*h.x), -1, 1) *
      (exchange ? clamp(3.65 - dist(p, next)) : 1);
    let across = Math.min(1.38, gap * 0.28);
    const width = clamp((.33 - rhythm) / .33);
    const flank = width * clamp((4.8 - Math.abs(p.x)) / 2) * clamp((gap - 2.6) / 2.6);
    // 已经在弧内时以就近会合为主，只有外肩和边线都留出余量才略微拉宽。
    if (!high && !exchange) return offset(p, h, 0.4, -side * (across + .36 * flank));
    if (exchange && d < 6.75) return offset(p, h, clamp(d - 6.28, 0.05, 1.36), -side * (across + .2 * flank));
    let depth;
    if (exchange) {
      // 靠近外线的射手可以在更高处交接。递球人控制在一步内，接应人不用先跑回后场。
      const pull = clamp((q.r.three - 0.79) / 0.16) * clamp((q.r.hnd - 0.64) / 0.2);
      const lift = clamp((Math.min(d,other) - 6.15) / 1.05);
      across *= 1 - 0.18 * shade + 0.4 * pull;
      depth = clamp(6.45 + lift * (0.28 + pull * (0.8 + 0.7 * creator(q.r))) + 0.2 * shade, d - 1.25, Math.min(d + 0.65, other + 1.3));
    } else {
      // 有射程的持球人和能移动、能过渡球的掩护人可往外带。贴防堵住来侧时少横移，先拉出空间。
      const mobile = clamp((q.r.spd - 0.54) / 0.15);
      const relay = clamp((q.r.hnd - 0.52) / 0.24);
      const pull = clamp((p.range - 7.65) / 2) * clamp((p.r.three - 0.7) / 0.2);
      const reach = pull * mobile * (0.53 + 0.47 * relay) * clamp((other - 6.2) / 1.2);
      // 普通挡拆也按组合选深度。外线持球威胁大就给出手留余量，突破手或抢板型内线就缩短回筐路程。
      const touch = 0.58 * clamp((p.r.three - 0.58) / 0.32) + 0.42 * clamp((p.r.hnd - 0.56) / 0.35);
      const burst = clamp((p.r.spd - 0.6) / 0.3);
      const rim = clamp((q.r.oreb - 0.54) / 0.3);
      const base = 7.82 + 0.68 * touch - 0.42 * burst + 0.22 * relay - 0.1 * rim + 0.2 * pull;
      // 弧边起手需要向外留出半步。已在更高处的呼叫，以本人预计落脚处为准，不能按射程拉回弧顶。
      const cushion = Math.max(0, 8.1 - base);
      const meeting = Math.min(base + 0.42 * cushion, 8.2 + 0.45 * mobile);
      const wing = clamp((Math.abs(p.x) - 1.4) / 3);
      const drift = side * (p.vx*h.y - p.vy*h.x);
      const width = 2.1 - 0.45 * side * p.x - 0.4 * shade + 0.36 * reach + 0.55 * cushion + 0.24 * drift;
      across = Math.min(gap * 0.34, clamp(width, 0.48, 2.4 - 1.45*wing));
      const arc = meeting + 0.51 * reach + 0.22 * shade - 0.32 * clamp(4 - gap) - 0.24 * wing;
      const stride = clamp(0.23 * scalar(p,h), -.65, .75);
      const local = d - stride - .12 * clamp(gap - 6);
      // 时间充足、有人跟出来时可提到更高处，或沿弧多运几步迎向搭档。已到边线就不再向外绕。
      const freedom = clamp((clock-5)/3) * clamp((2.85-dist(p,mark))/.82) * clamp((d-6.65)/1.1);
      // 领防跟出时更常把挡墙提远，保留中间一段节奏在原位借肩。只调整会合点，不给叫挡本身加分。
      const lift = clamp((.40-rhythm)/.23) * freedom * (1.65 + touch + .65*mobile + .6*pull);
      // 横移中领防人会落后。按双方到位时间留一小步纵深，避免持球人绕到掩护人背后。
      const alongArc = clamp((rhythm-.64)/.24) * freedom * (1-wing) * clamp((gap-3)/4) * clamp(1-shade);
      const baseDepth = Math.max(local, Math.min(d+1.6, Math.max(7.65,arc)));
      depth = baseDepth + Math.min(lift + .75*alongArc, Math.max(0,11.5-baseDepth));
      // 外肩有空间时尽早横移，按持球人的速度限制横移距离，避免从队友身后穿过去。
      const carry = Math.min(1.7 + .45*burst, alongArc * (2 + .7*burst));
      across = across * (1 - .14*lift) + carry;
    }
    // 交接时仍用同一次呼叫的节奏，只在双方够得到的范围里调整，避免递球人反跑。
    if (exchange) {
      const freedom = clamp((clock-5)/3) * clamp((Math.min(d,other)-6.25)/1.4) * clamp((gap-2.5)/2.2);
      const lift = clamp((rhythm-.67)/.33) * freedom * (.45+.65*clamp((q.r.three-.68)/.2));
      depth += Math.min(.44*lift, Math.max(0, Math.min(d+.85,other+1.55)-depth));
      across += .4*flank-.15*lift;
    }
    return offset(p, h, d - Math.sqrt(depth ** 2 - across ** 2), -side * across);
  }

  // 球侧发起人只用自己看见的队友挑一个配合对象。选中的呼叫到下一拍才公开。
  function askForHelp(view, mates, mark, gap, age, handler, returnBall, regroup, rhythm) {
    const p = view.self, d = dist(p,H),
      designated = !returnBall && view.signal === 'pick';
    // 点名挡拆可以让刚传完球的大个回头掩护。已有顺下威胁时保留直接喂球的路线。
    if (returnBall && age > 2.8) return;
    if (!returnBall && (
      !mark?.visible ||
      gap > (designated ? 3.05 : 2.65) ||
      (!regroup && age > (designated ? 1.38 : 1.15)) ||
      speed(p) > (designated ? 4.65 : 3.9) ||
      d < (regroup ? 4.55 : 5.2) ||
      (!designated && mates.some((q) => dist(q, H) < 2.9))
    ))
      return;
    const h = axis(p, H);
    let best;
    for (const q of mates) {
      if (
        q.human ||
        !q.visible ||
        !q.ready ||
        q.tired ||
        dist(q, H) < (designated ? 3.1 : 3.55) ||
        dist(p, q) > (d>8.45 && view.clock>6 ? 10.8 : 8.35) ||
        scalar(q, axis(q, H)) > (designated ? 2.3 : 2) ||
        (!designated && q.id === p.lastFrom && (p.returns || !returnBall && age < .3))
      )
        continue;
      const gain = creator(q.r) - handler;
      // 终结者在高位无安全传球线，仍用同一次交接呼叫，不临时改成另一套挡拆。
      if (returnBall && (!relayTarget(p,q) || dist(p,q)>6.6)) continue;
      const exchange = returnBall || (!designated && p.r.str >= 0.6 && gain > (regroup && organizer(q) ? .18 : .34));
      // 普通侧翼也能就近给挡。远距离叫挡仍优先找能站住身位、愿意掩护的队友。
      const fit = .48*q.r.str + .27*q.r.oreb + .25*q.screen;
      if (!designated && !exchange && (p.r.hnd < .56 || fit + .16*p.r.hnd - .03*dist(p,q) < .38)) continue;
      // 战术只指定搭档优先级，不给固定坐标。首选不在视野内时不把弱侧射手临时叫回来。
      if (designated && q.id !== view.screener) continue;
      const high = !exchange && d >= 6.5 && (dist(q,H)>=6.2 || d>8.45 && dist(q,H)>4.5);
      let side = Math.sign((q.x - p.x) * h.y - (q.y - p.y) * h.x);
      if (!high && (!side || Math.abs(p.x)>5.05 || dist(p,q)>8.35 ||
          !returnBall && d>Math.max(8.45,Math.min(9.5,p.range)))) continue;
      // 掩护人的起点决定先试哪一肩，边线不够绕就让出内侧。正对着的搭档按持球手选边。
      if (!side) side = p.hand;
      if (high && side*p.x>5.25) side = -side;
      const merit = (returnBall ? .36*gain + .34*p.r.str + .3*q.lead : exchange ? .55*gain+.45*p.r.str : fit) - .024*dist(p,q);
      if (!best || merit > best.merit) {
        const spot = linkSpot(p, q, mark, h, side, exchange, high, view.clock, rhythm);
        if (high && dist(q,spot) > .8 + (4.4 + 2.7*q.r.spd)*Math.min(1.7,view.clock-3)) continue;
        best = {
          signal: view.signal,
          exchange,
          returnBall,
          side,
          merit,
          h: p.id,
          mate: q.id,
          regroup,
          start: view.f,
          high,
          highSide: high ? Math.sign(spot.x) || side : 0,
          spot
        };
      }
    }
    return best;
  }

  // 把挡拆、交接、交接后的绕肩当成与现有投传突竞争的选择，任何一拍都能改攻。
  function useLink(view, add, link, q, defs, gap, pressured, startCost) {
    const p = view.self,
      h = axis(p, H),
      age = (view.f - link.start) / 60;
    if (!q || q.age > 12 || q.tired || age > 1.87 || (age > 0.7 && dist(p, q) > 3 && scalar(q, axis(q, p)) < 0.45)) return;
    const value = 0.87 + 0.15 * link.merit + 0.065 * (age > 0) + 0.06 * (link.signal === 'pick') +
      (link.high ? .21 * clamp((dist(p,H)-8.1)/.9) * clamp((2.75-gap)/.8) : 0);
    if (link.exchange) {
      const side = link.side,
        spot = offset(p, h, -0.97, -side * 0.48);
      const turn = offset(p, h, -0.94, side * 1.26);
      // 接应人仍在绕肩。与传球执行共用朝另一肩的提前量，不能假设他站在原地等追兵。
      const flight = view.physics.passFlight(p.t,dist(p,q),'chest').duration;
      const aim = view.physics.handoffAim(p.t,q,turn,flight), wind = aim.wind;
      if (
        q.visible &&
        q.ready &&
        p.canPass &&
        dist(p, q) < 1.66 &&
        (dist(spot,q)<.9 || link.returnBall && dist(spot,project(q,wind))<.9) &&
        lane(p, aim, defs, flight, wind) > 0.58 &&
        room(defs, q) > 0.75
      ) {
        add('pass', 1.13, '绕肩接应到位，手递手交球', {
          route: 'handoff',
          pass: 'chest',
          to: q.id,
          target: turn,
          exchange: { side: -side, spot, turn }
        });
      } else if ((!pressured || dist(q, p) < 2.45) && (dist(q, p) > 1.4 || gap > 0.78)) {
        // 递球人已经走到肩后仍无法安全交球，就恢复自主进攻，避免两人站着等。
        if (link.returnBall && (age > 1.05 || (age > .45 && dist(p,q) < 1.66 && dist(spot,q) < .9))) return;
        // 两人已经停在递手点仍没有安全线路，放弃原地等球，下一拍重新读场。
        if (age > 0.7 && dist(p, q) < 1.7 && speed(p) < 0.6 && speed(q) < 0.6) return;
        const target = link.spot;
        add('move', value, '高位接近持球侧，护球等队友绕肩', { route: 'offer', target, link });
      }
    } else {
      const ready = dist(q, p) < 2.95 && speed(q) < 1.05 &&
        (!link.high || view.pick?.s===q.id || defs.some(g=>dist(g,q)<1.1 && dist(g,p)<3));
      if (ready || link.using) {
        // 起步先到掩护人外肩，越肩后再内切。直接瞄准掩护身后会先撞上自己人。
        const across = ((p.x - q.x) * h.y - (p.y - q.y) * h.x) * link.side;
        const before = (q.x - p.x) * h.x + (q.y - p.y) * h.y;
        const target =
          before > 0.26 && across < 0.91 ? offset(q, h, -0.52, -link.side * 1.07) : offset(q, h, 1.28, -link.side * 1.12);
        if (dist(target, p) > 0.64 && lane(p, target, defs, 0.2) > 0.43)
          add('move', 1.03, '贴掩护人外肩攻向篮筐', { route: 'turn', target, sprint: true, link: { ...link, using: true } });
      } else if (gap > .76)
        add('move', value - startCost, '运向掩护侧，给队友留出站位', { route: 'showPick', target: link.spot, link });
    }
  }

  // 从假投开始到真正起投，共用一套追防判断。试探时不能预支对方起跳，
  // 也不能把收球后横跨的距离直接当成离手时的空间。
  function stepWindow(view, defs, target) {
    const p = view.self, dt = p.foot.duration;
    const guards = advanceGuards(view, defs, dt);
    const self = { ...p, ...target, stepped: true, receiving: false };
    const gap = Math.min(room(guards, target), room(guards, target, 0.12 + 0.15 * p.t.iq));
    return shotWindow({ ...view, self }, guards, target, gap);
  }
  // 只外推传球人已经看见的回防，再用接球者的实际出手节奏读同一扇窗口。
  function receiveRoom(view,q,foot,defs,arrival,roomAtCatch) {
    const guards = advanceGuards(view, defs, arrival);
    const self = { ...q, ...foot, receiving:true, catchLead:view.physics.receiveLead(q.id) };
    const at = shotWindow({ ...view, self, returnSpot:false }, guards, project(self,.062), roomAtCatch);
    return Math.min(roomAtCatch, at.likelyGap, at.frontGap);
  }
  function advanceGuards(view, defs, dt) {
    return defs.map(q => {
      const air = q.visible ? Math.min(dt, q.flight) : 0;
      // 只外推已经发生的移动。地面允许刹车，空中按球场实际惯性飞行。
      const travel = air ? view.physics.airTravel(air) : Math.min(dt, 0.18);
      const flight = Math.max(0, q.flight - dt);
      return { ...q, ...project(q, travel), flight, z: flight ? q.z : 0,
        stun: Math.max(0, q.stun - dt), screened: Math.max(0, q.screened - dt) };
    });
  }
  // 只排除身体会直接撞上的路线。能否追帽交给共用的离手压力判断。
  function scoopLane(at, defs, mates, physics, delay=0) {
    if (at.y >= H.y + .3 || dist(at,H) <= .72) return;
    // 已经落后一个肩位的人不能跑穿持球人。后方追帽仍由离手压力处理。
    const h = axis(at,H);
    const front = defs.filter(q=>{
      const obstacle=project(q,delay);
      const along=(obstacle.x-at.x)*h.x+(obstacle.y-at.y)*h.y;
      const across=Math.abs((obstacle.x-at.x)*h.y-(obstacle.y-at.y)*h.x);
      return along > (across>=physics.contact*.85 ? .12 : -.22);
    });
    const clear = lift => lane(at,lift.release,front,lift.time,delay) >= physics.contact &&
      lane(at,lift.release,mates,lift.time,delay) >= physics.contact;
    const lift = physics.stepScoopLift(at);
    if (clear(lift)) return lift;
    // 一侧被贴住时从同一只脚向空侧起跳。只转方向，不增加腾空时间和水平速度。
    const guard = nearest(front,at);
    if (!guard || dist(guard,at)>2.35) return;
    const lateral=(guard.y-at.y)*h.x-(guard.x-at.x)*h.y;
    if (Math.abs(lateral)<.52) return;
    const away = physics.stepScoopLift(at,Math.sign(lateral));
    if (clear(away)) return away;
  }
  // 持球人只能用自己的技能与看见的防守。先预判空侧，虚晃后按真实站位重算，不锁定方向或出手。
  const canStepInside = (foot,d) => d>=2.15 && d<=Math.min(4.25,foot.forward+foot.scoop);
  function stepLane(view, mates, defs, mark) {
    const p = view.self,
      foot = p.foot,
      h = axis(p, H);
    const gap = dist(mark,p), closing = scalar(mark,axis(mark,p)), jumped = mark.z>.08;
    // 领防在虚点后扑过头并失衡，仍要检查向筐的路。不能再迎着他横跨或后退。
    const depth = dist(p,H), near = canStepInside(foot,depth);
    const past = foot.stepFake && mark.stun > 0 && (mark.x - p.x) * h.x + (mark.y - p.y) * h.y < 0;
    if (
      !foot.span ||
      !mark.visible ||
      (mark.stun > 0 && !past) ||
      mark.screened > 0 ||
      gap > 2.65 ||
      // 从侧面扑向持球人时，速度也可能带有向筐分量。只有确实在退防才放弃试探。
      (!jumped && closing <= 0 && scalar(mark, h) > 1.25 && !near) ||
      defs.some((q) => q !== mark && dist(q, p) < 1.95)
    )
      return;
    const crossing = !jumped && closing>1.25 && Math.abs(mark.vy*h.x-mark.vx*h.y)>2.35;
    // 领防正在跟着急停的持球人收脚，只外推他本人的制动惯性。
    // 横切、起跳、协防和跳投窗口仍用各自的完整运动信息。
    const braking = near && !jumped && Math.abs(mark.vy*h.x-mark.vx*h.y)<2.35 && gap<2.05 && closing>-.8;
    const guardAtLift = braking ? {...mark,vx:mark.vx*.45,vy:mark.vy*.45} : mark;
    const liftDefs = braking ? defs.map(q=>q===mark ? guardAtLift : q) : defs;
    const retreat = past || (!jumped && closing < -1.25);
    // 近筐举球只允许能直接起挑的路线。远处的横跨与后撤仍要看跳投空间。
    const paths = depth < 2.75 ? [] : [[0, -foot.span], [0, foot.span]];
    const scoopScore = (lead,space,d) =>
      2.1 + .85*p.r.lay + .5*foot.quality + .34*clamp(lead) + .22*space - .22*d;
    if (depth >= 2.15 && depth < 6.75) {
      // 向前过肩时允许对准斜前方空隙，沿用向筐步幅，不能凭横向分量多走一步。
      const stride = foot.forward, forward = 0.9 * stride, side = Math.sqrt(stride * stride - forward * forward);
      paths.push([-foot.back, 0], [stride, 0], [forward, side], [forward, -side]);
      // 虚步收回时可沿领防外肩多绕一点，仍是同一次向筐步幅，不把左右跨步算成向前。
      if (foot.stepFake || depth <= stride + foot.scoop) {
        const around = .8 * stride, wide = .6 * stride;
        paths.push([around, wide], [around, -wide]);
        // 贴身时斜直线会擦过防守人的肩，改试先让开再转向的弧线。
        if (near && (jumped || gap>foot.radius+.15)) {
          const f = .72*stride, s = Math.sqrt(stride*stride-f*f);
          paths.push([f,s],[f,-s]);
        }
      }
    }
    let best;
    for (const [along, across] of paths) {
      if ((retreat || depth<2.75) && along<=0) continue;
      if (along > 0 && across && best?.straight && (!near || best.scoop)) continue;
      const x = p.x + h.x * along - h.y * across,
        y = p.y + h.y * along + h.x * across;
      if (Math.abs(x) > 7.5 - foot.edge || y < foot.edge || y > 14 - foot.edge) continue;
      const target = { x, y }, distance = dist(target, H),
        arc = view.physics.isThree(x, y);
      const travel = Math.min(foot.duration, 0.24);
      const scoop = along > 0 && distance <= foot.scoop && !!scoopLane(target,liftDefs,mates,view.physics,travel);
      const pathDefs = scoop ? liftDefs : defs;
      if (depth<2.75 && !scoop) continue;
      // 跨步必须有落脚后能用的投篮距离。远处的普通射手保留运球，先横移或重新组织。
      const perimeter = 0.52 * foot.quality + 0.27 * p.r.hnd + 0.21 * p.r.three;
      if (
        arc
          ? p.r.three < 0.75 || perimeter < 0.74 || dist(target, H) > 6.76 + 0.53 * clamp((perimeter - 0.74) / 0.17)
          : !scoop && p.r.mid < 0.67
      )
        continue;
      if (lane(p, target, pathDefs, travel, 0) < Math.max(0.78, foot.radius) || lane(p, target, mates, travel, 0) < 0.72) continue;
      const early = Math.min(travel, 0.18);
      const space = Math.min(room(pathDefs, target), room(pathDefs, target, early));
      let adjustment = 0;
      if (along > 0) {
        // 向筐须先过肩，不能靠斜跨挤过补位。离手时能否追回仍由同一个 stepWindow 判断。
        const guard = project(scoop ? guardAtLift : mark, early);
        const lead = (x - guard.x) * h.x + (y - guard.y) * h.y;
        const landing = room(pathDefs,target,travel);
        if (scoop && !crossing) {
          const shoulder = across && (jumped || space>1.34);
          if (lead<(shoulder ? -.15 : .25) || landing<(jumped ? .94 : 1.08)) continue;
        } else if (lead < (across ? .6 : .38) || space<1.08 || landing<1.34) continue;
        if (scoop) {
          // 近筐可以从落点直接起跳，不要求再留出收两步的纵深或完整的跳投时间。
          const score = scoopScore(lead,space,distance);
          if (!best || score > best.score) best = {target, space, mark:mark.id, score, along, straight:!across, scoop};
          continue;
        }
        if (depth - along < 1.35 || lane(target, H, defs, travel) < 1.02) continue;
        adjustment = 0.26 * clamp(lead) + 0.26 * (depth - dist(target, H)) - (across ? 0.12 : 0);
      } else {
        if (space < (jumped ? 1.35 : 1.65) || space < gap + (jumped ? 0.08 : 0.22)) continue;
        // 后撤通常净空最大，扣掉变远的代价。正面扑防可退，守一侧时优先绕开。
        if (along < 0) {
          const lateral = Math.abs((mark.x - p.x) * h.y - (mark.y - p.y) * h.x);
          adjustment = -0.14 * foot.back - 0.3 * clamp(lateral / 0.65) - (arc ? 0.22 : 0);
        }
      }
      const window = stepWindow(view, defs, target);
      // 中距离脚步与远距离持球创造看不同能力。领防已扑向原点时可以借他的惯性，
      // 但协防或追向新位置的人仍会封住出手。没看到人起跳也能利用真错位。
      const long = clamp((distance - 4.6) / 1.45);
      const control = 0.56 * p.r.hnd + 0.44 * (arc ? p.r.three : p.r.mid);
      const chase = scalar(mark,axis(mark,target));
      // 贴防人在向一侧滑走，横跨确实能得到空位时，可以利用他转身需要的时间。
      const slipping = !along && gap<1.35 && space>gap+.8 && chase<0;
      const overrun = Math.max(slipping ? clamp(-chase/2.4) : 0,
        clamp((closing-1.6)/2.4) * clamp((1.8-chase)/1.2));
      const need = 0.81 + long * (0.38 + 0.6 * clamp((0.94 - control) / 0.26)) - 0.24 * overrun;
      const margin = window.likelyGap - need;
      if (distance > p.range || window.crowded || (margin < 0 && window.displaced < 0.32)) continue;
      const score = margin + 0.16 * space + 0.34 * window.displaced + adjustment;
      if (!best || score > best.score) best = {target, space, mark:mark.id, score, along, straight:along > 0 && !across, slipping};
    }
    // 直跨会撞上领防时，一步绕外肩。守在正面没扑、协防堵住或弧线超出步幅时不走。
    if (!best?.scoop && depth >= 2.15 && depth <= foot.forward + foot.scoop &&
        (jumped || closing > .45 || gap<1.32 || Math.abs((mark.x-p.x)*h.y-(mark.y-p.y)*h.x) > .16 || !foot.pivot)) {
      for (const wide of [false,true]) for (const side of [-1, 1]) {
        if (wide && (!near || best?.scoop && !best.wide)) continue;
        const at = u => {
          const v = view.physics.stepArc(h,foot.forward,side,u,wide);
          return {x:p.x+v.x, y:p.y+v.y};
        };
        const target = at(1), travel = Math.min(foot.duration,.24);
        if (dist(target,H)>foot.scoop || !scoopLane(target,liftDefs,mates,view.physics,travel)) continue;
        const guard = project(guardAtLift, Math.min(.18,travel));
        const lead = (target.x-guard.x)*h.x+(target.y-guard.y)*h.y;
        const space = room(liftDefs,target,travel);
        if (lead < (jumped || space>1.34 ? -.26 : .06) || space < (jumped ? foot.radius : .90)) continue;
        let free = true;
        for (let i=1; i<=10; i++) {
          const u=i/10, spot=at(u), t=travel*u;
          if (Math.abs(spot.x) > 7.5-foot.edge || spot.y < foot.edge || spot.y > 14-foot.edge ||
              room(liftDefs,spot,t)<foot.radius || room(mates,spot,t)<foot.radius) { free=false; break; }
        }
        if (!free) continue;
        const score = scoopScore(lead,space,dist(target,H));
        if (!best || score > best.score) best={target,space,mark:mark.id,score,along:foot.forward,arc:true,scoop:true,wide};
      }
    }
    return best;
  }
  function probeSpace(p, h, mates, defs) {
    const foot = p.foot, reach = foot.probe + .22;
    const rear = {x:p.x-h.x*reach, y:p.y-h.y*reach};
    return foot.probe > 0 && p.stam > 26 && Math.abs(rear.x) < 7.5 - foot.edge &&
      rear.y > foot.edge && rear.y < 14 - foot.edge &&
      room(mates,rear,.14)>foot.radius && room(defs,rear,.14)>foot.radius;
  }
  function offerFake(view, mem, mates, defs, mark, age, add, clear, ordinary, approach) {
    const p = view.self,
      foot = p.foot,
      d = dist(p, H);
    if (
      !foot?.willing ||
      !p.canShoot ||
      mem.feint ||
      view.clock <= 2.7 ||
      !mark?.visible ||
      mark.z > .05
    ) return;
    const regular = ordinary && d>=2.75 && (p.receiving || age>=.24 || mem.handles) &&
      speed(p) <= 5.2 + (foot.quality>.62 && (mem.handles || d<5.9) ? 1.25 : 0);
    if (!regular && !approach) return;
    const gap = dist(p, mark),
      closing = scalar(mark, axis(mark, p)),
      h = axis(p, H);
    const counter = stepLane(view,mates,defs,mark);
    // 近筐收步试探依赖终结手感。高速冲刺、接运招的额外机会必须能向筐过肩。
    if (!counter) return;
    // 常规急停已站稳、有合法投篮出路时，贴防者在一步之内也值得试探。
    // 冲刺或接运招的额外入口仍要求现在就有能起挑的路线。
    const tight = regular && foot.probe>0 && speed(p)<1.5 && gap<1.95 && d<foot.scoop+.8*foot.forward &&
      (mark.x-p.x)*h.x+(mark.y-p.y)*h.y < foot.forward+.26;
    const through = approach && (counter.scoop || tight) &&
      (p.r.mid>=.67 || d<=3.9 && Math.max(p.r.hnd,p.r.post)>=.66);
    if (!regular && !through) return;
    const touch = through ? Math.max(p.r.mid,.6*p.r.lay+.4*p.r.close) :
      view.physics.isThree(p.x, p.y) ? p.r.three : p.r.mid;
    if (
      (p.r.hnd < 0.67 && (through ? p.r.close < .77 : touch < 0.78)) ||
      gap < 0.76 ||
      gap > (closing > 1.3 ? 2.58 : 2.05) ||
      touch < 0.71 ||
      (mark.x - p.x) * h.x + (mark.y - p.y) * h.y < (counter.along > 0 ? 0 : gap * 0.35) ||
      (clear && counter.along <= 0)
    )
      return;
    const craft =
      0.34 * foot.quality + 0.28 * clamp((touch - 0.68) / 0.24) + 0.18 * clamp((p.r.hnd - 0.65) / 0.27) + 0.2 * foot.badge;
    // 连招后防守仍向前追，急停可以用掉对方的前冲惯性。只有确实能绕开的空侧才有这项收益。
    const brake = mem.handles >= 2 && closing > 1.3 && !p.receiving ? 0.17 * craft : 0;
    // 走向筐侧能把封盖人留在身后，按已经验过的离手空间和接近篮筐的收益考虑收球。
    const benefit = counter.along > 0 ? counter.score : (counter.space - gap - 0.32) / 0.84;
    const gain =
      dist(counter.target, H) < 6.65 && !p.receiving && (mem.handles || age > 0.48)
        ? 0.28 * clamp(benefit) * clamp((touch - 0.67) / 0.17)
        : 0;
    const value =
      0.53 + (through ? .22 + .18 * foot.quality + .17 * p.play.pump : 0) +
      (!p.receiving && d <= foot.forward + foot.scoop && gap < 1.85 && foot.probe > 0 ? .26 * craft : 0) +
      brake +
      gain +
      0.39 * craft +
      0.07 * (closing > 1.3) +
      0.08 * (mem.handles > 0) +
      0.04 * (p.style === 'pull') -
      0.06 * (p.style === 'chain' && !mem.handles) +
      foot.bias -
      // 刚从同一个人手里接回球，原防守没被移动时，优先换一条路。
      (p.returns && closing < 1.3 ? 0.24 * clamp(1.2 - (counter.space - gap)) : 0);
    if (value < (p.receiving && closing < 1.3 ? 0.83 : 0.72)) return;
    // 先有合法出路才考虑往后虚点。只挑举球方式，不预订第二步或等对方一定起跳。
    const skill = .5 * craft + .3 * p.play.pump + .2 * foot.quality;
    const shoulder = Math.abs((mark.x - p.x) * h.y - (mark.y - p.y) * h.x);
    // 正在收速的持球人先刹稳再决定是否举球。下一拍仍要重读防守，绝不带着支撑脚滑行。
    if (through && !foot.probe && !p.receiving && !clear && view.clock > 3.6 && p.stam > 26 &&
        gap > 1.05 && gap < 2.05 && speed(p)>1.5 && d>3.06 && (mark.x-p.x)*h.x+(mark.y-p.y)*h.y>.35) {
      add('wait', value, '先收稳脚步，再看防守', {route:'setPump'});
      return;
    }
    // 低控球内线正高速冲到篮下时，继续沿进攻路线收步，不急停拉成后撤假投。
    if (p.r.hnd < .65 && d < 4.1 && p.vx*h.x+p.vy*h.y>3.5) return;
    const showBack = d < 6.75 && view.clock > 3.1 && skill > (through ? .38 : .62) &&
      (counter.along > 0 || shoulder > .48 && closing > .5 || closing > 1.6 && gap < 1.85 ||
        d <= foot.forward + foot.scoop && gap <= 1.9) &&
      probeSpace(p,h,mates,defs);
    add('fake', value, showBack ? '向后虚点，观察领防重心' : '领防封正面，假投试探空侧',
      { mark: mark.id, ...(showBack ? {route:'stepFake'} : {}) });
  }
  // 掩护后外弹和传后再接都要重新找一条能接、能投的线路。用持球人最近的
  // 位置避让他的突破方向。站到点后只在传球线仍开着时保留落点。
  function perimeterLane(p, ball, mates, defs, old, route, early = false, radius = 7.03, exchange = false) {
    const angle = Math.atan2(p.x, H.y - p.y);
    const previous = old?.route === route && Math.abs(dist(old.target,H)-radius)<.4 ? old.target : null;
    const spots = previous ? [previous] : [];
    const pop = route === 'pop' && !early;
    const spreadOut = route === 'spread';
    if (spreadOut && p.y>9.6) spots.push({x:6.91*Math.sign(p.x),y:11.85});
    const turns = [0,.33,-.33,.61,-.61,.86,-.86];
    // 递手时两个队友在同一侧，出球后补看身旁的中间角度。原有射手站稳后不再换点。
    if (exchange && pop && !previous) turns.push(.47,-.47);
    for (const turn of pop ? turns : [0,.33,-.33,.61,-.61]) {
      const a = clamp(angle + turn, -1.32, 1.32);
      spots.push({ x: radius * Math.sin(a), y: H.y - radius * Math.cos(a) });
    }
    let best;
    for (const target of spots) {
      const run = dist(p, target), time = clamp(run / 5, 0.16, 0.58);
      const range = dist(ball, target);
      const spread = pop && !previous && ball.hasBall && dist(ball,p)<3.2 && scalar(ball,axis(ball,H))>1;
      if ((range < 2.65 && !(spread && range>1.6 && dist(project(ball,.32),target)>2.95)) || range > 8.65 || run > 4.2 ||
          (route === 'relocate' && dist(p.fromSpot, target) < 1.58) ||
          room(mates, target, 0.19) < 2.2 || lane(p, target, mates, time) < 0.72) continue;
      const space = room(defs, target, time);
      const line = lane(ball, target, defs, clamp(range / 14, 0.18, 0.51));
      // 假挡外弹要先刹住赶向领防人的速度。按转身后的相遇时刻检查跑道，传球线仍单独判断。
      const turn = early ? clamp(-scalar(p, axis(p,target)) / 23, 0, .3) : 0;
      if (space < 1.86 || room(defs, target) < 1.36 || line < 0.74 || lane(p, target, defs, time, .06 + turn) < 0.52) continue;
      const value = 0.17 * Math.min(space, 3.6) + 0.16 * Math.min(line, 1.55) - 0.094 * run + 0.27 * (target === previous) +
        (pop ? .25*clamp((range-2.5)/1.8) + .16*clamp((room(defs,target,time+.24)-1.6)/1.5) +
          (!previous && !early && dist(p,ball)<3.4 ? .26*clamp((range-dist(p,ball)-.35)/1.85)*
            clamp((space-1.75)/.95) : 0) : 0);
      if (!best || value > best.value) best = { target, value, space };
    }
    // 刚擦肩时搭档仍在身旁，按双方离开的方向检查分离，不能因起点太近就删掉所有外弹点。
    if (!best && pop && !previous && ball.hasBall && dist(p,ball)<3.5 && speed(ball)>.85 && room(defs,ball)<1.85) {
      for (const target of spots) {
        const run=dist(p,target), time=clamp(run/5,.22,.62), next=project(ball,time);
        const gap=dist(next,target), now=dist(ball,target);
        if (run>4.6 || run<1.4 || gap<3.05 || now<1.65 || gap>8.6 ||
            dist(project(ball,.2),offset(p,axis(p,target),.75))<1.35 ||
            lane(p,target,mates.filter(q=>q.id!==ball.id),time)<.85 ||
            room(mates,target,.24)<1.85 || lane(p,target,defs,time)<.54 ||
            room(defs,target)<1.46 || room(defs,target,time)<2 ||
            lane(next,target,defs,clamp(gap/14,.18,.5),.2)<.8) continue;
        const value=.28*Math.min(3.8,room(defs,target,time))-.09*run+.26*clamp((gap-2.7)/2);
        if (!best || value>best.value) best={target,value,split:true};
      }
    }
    // 追防绕过掩护时可以短暂挡住出球线。只要落点和跑动路线仍安全，就继续跑向原接应点。
    // 持球人仍须独立确认看得见接球人、传球线已打开。
    if ((spreadOut || !best && route==='pop') && previous && room(defs, previous, 0.22) > 1.54 &&
        room(mates, previous, 0.2) > 1.86 && dist(ball, previous) > 2.1 &&
        (lane(p, previous, mates, 0.32) > 0.52 ||
          pop && ball.hasBall && dist(project(ball,.26),previous)>2.8 &&
          lane(p,previous,mates.filter(q=>q.id!==ball.id),.32)>.65) &&
        lane(p, previous, defs, 0.32) > 0.42)
      return { target: previous, value: 1, space:room(defs,previous,.22) };
    return best;
  }

  // 叫挡和自主掩护共用最后几步的观察。防守人还没合围，也可以利用他抢上沿或跟在身后的空隙。
  function earlyScreen(p, owner, mark, defs, mates, old, add, signal) {
    const gap = dist(p, mark);
    if (gap < 1 || gap > 2.75 || dist(owner,p) > 3.35 || dist(mark,owner) > 2.12 ||
        !owner.visible || owner.gathered || !mark.visible || mark.stun || mark.screened ||
        p.stam < 15 || dist(p,H) < 3.95 || dist(owner,H) < 4.55 || scalar(p,axis(p,mark)) < 1.2) return;
    const show = gap <= 2.42 && dist(owner,p) <= 2.9 && dist(mark,owner) <= 1.85 && dist(p,H) >= 4.5 &&
      defs.find(q => q !== mark && q.visible && !q.stun && !q.screened &&
      dist(q,p) < 2.6 && dist(q,owner) < 2.55 && scalar(q,axis(q,owner)) > 1.25 &&
      dist(project(q,.22),project(owner,.18)) < 1.94);
    if (!show) {
      if (dist(p,old.from) < .65 || gap < 1.22) return;
      const help = nearest(defs.filter(q => q !== mark),p);
      const near = help && dist(help,p) < 3.2;
      const depth = near && dist(p,H) - dist(help,H);
      const fresh = near && help.age <= 8;
      const rising = fresh && scalar(help,axis(help,owner)) > 1.25 && depth < 1.1;
      // 贴身交错、对方已经沉退时优先站实。起步时看到的站位只影响意愿，不当成实时扑防。
      if (near && (dist(p,help)<1.02 || depth > .9 && !rising)) return;
      const hold = .61 + .12*p.play.screen + .08*old.from.drop + .06*(signal === 'pick') -
        .16*Math.max(p.play.roll,p.play.spot) - .14*rising;
      if (old.from.read < hold) return;
    }
    const side = Math.sign(p.x - mark.x) || 1;
    const target = safe(side * 1.22, 11.7);
    const run = lane(p,target,defs,.5);
    const clear = run > .62 && room(defs,target,.35) > 1.7 &&
      room(mates,target,.35) > 2.15 && lane(p,target,mates,.38) > .78;
    const pop = p.r.three >= .73 && perimeterLane(p,owner,mates,defs,old,'pop',true);
    const link = { early:true, forPlayer:owner.id, mark:mark.id, sprint:true };
    if (clear) add('move', 1.06 + .15*p.play.roll + .07*Math.max(p.r.lay,p.r.dunk) + .04*Math.min(1,run),
      show ? '两人扑球，假挡抢身后' : '防守还在外侧，假挡抢先顺下', { ...link, route:'roll', target });
    if (pop) add('move', 1.04 + .17*p.play.spot + .13*p.r.three + .07*(p.type==='stretch') + .04*pop.value,
      show ? '两人扑球，假挡外弹' : '防守跟向内侧，假挡拉开接应', { ...link, route:'pop', target:pop.target });
  }

  // 普通跑位看篮筐，运招手势按球场八向。估计会用到的动作包，真正的换手、衔接和位移仍由引擎执行。
  function handleKit(p, GM, play) {
    const slots = {};
    for (const key of ['Hs', 'Hm', 'Ss', 'S', 'St', 'FD', 'FX', 'BD', 'BX', 'B']) {
      const id = GM.dribbleSlot(p, key);
      // 斜前动作能力不足退回的原地犹豫步没有位移，不能按能过肩打分。
      if (id !== 'hesi') slots[key] = GM.MVX[id]?.kind || id;
    }
    const skill = p.arch.skill;
    // 专属后撤保留原有节奏。普通投手要能控球、自创，并且更适合在三分线外结束进攻。
    const stepThree = skill?.zone === 'three' && skill.v?.includes('stepback') ? 1 / skill.v.length : 0;
    const { hnd, three, mid } = p.r;
    const control = clamp((hnd-.72)/.09) * clamp((three-.74)/.09);
    const fit = clamp((three-mid+.10)/.11) * clamp(1 + play.pull - play.drive);
    const range = clamp((GM.t5.deepStart(p)-GM.K.smDeep)/1.25);
    const preference = .28*play.spot + .24*play.pull + .16*play.create + .24*range;
    const arcPull = Math.max(stepThree, control*fit*preference);
    // 能接球后退到空位，不代表偏好先往里运一步试探。两种启动分开评估。
    const adjust = arcPreference({play,r:p.r})*clamp((hnd-.57)/.13)*(.66+.34*play.pull);
    return Object.freeze({ ...slots, mobility: GM.mobOf(p), pull: GM.btier(p, 'stepper') / 4, stepThree, arcPull, arcAdjust:Math.max(arcPull,adjust) });
  }

  // 喜欢三分、能控球且具备持球投能力，才主动用横向运招争取弧外空间。
  function createArc(p) {
    return arcPreference(p)*clamp((p.r.hnd-.70)/.18)*(.58*p.play.pull+.42*p.play.create);
  }

  // 判断下一脚是否会立即折回。手递手沿接球方向过肩，普通运招沿实际出招方向收脚。
  function turnsBack(run, u) {
    return run && (run.x * u.x + run.y * u.y < -.18 ||
      Math.abs(run.x) > .52 && run.x * u.x < -.14);
  }

  // 后撤收脚和反向启动共用一个截止点，不能先解锁横拨、隔一帧才允许向前。
  const retreatPlantFrames = 10;
  const afterRetreat = (p, mem) => mem.dribble?.mv === 'stepback' && p.handleEnd < .34;

  // 单打只在上一次移动还没收住时守住方向。看到对方追防或横移后重新读空侧。
  function ballRhythm(view, mem, d, h) {
    const { self:p, f, pick } = view;
    // 固定领防人，换成离自己最近的协防人时，也不能忘记刚才已经过肩。
    for (const q of view.others) {
      if (q.tm === p.tm || q.age > 12) continue;
      const depth = dist(q,H) - d;
      if (depth < -.18 && dist(p,q) < 2.55 && !q.age) {
        mem.front[q.id] = Math.max(d, mem.front[q.id] || 0);
      } else if (depth > .12 && mem.front[q.id] - d > .62) {
        delete mem.front[q.id];
        mem.through = { ...h, until:f+29 };
      }
    }
    // 真人主动松开掩护的一拍，先给顺下让路。运招和递手仍须收脚。
    if (view.released != null && mem.released !== view.released) mem.through = null;
    mem.released = view.released;
    if (p.exchange && !mem.exchangeRun) {
      const side = Math.abs(p.vx) > 1 ? Math.sign(p.vx) : pick?.side;
      if (side) mem.exchangeRun = { x:side, y:0, until:f + 38 };
    }
    if (p.dribble) {
      const m = p.dribble, u = axis({ x:0,y:0 }, { x:m.dx ?? p.vx, y:m.dy ?? p.vy });
      if (m.mv === 'stepback') mem.retreat = { x:p.x, y:p.y, f };
      mem.run = { ...u, until:f + (m.mv === 'stepback' ? retreatPlantFrames : 9) };
    }
    if (f <= mem.through?.until) return mem.through;
    if (f <= mem.exchangeRun?.until) return mem.exchangeRun;
    return f <= mem.run?.until ? mem.run : null;
  }

  // 后撤后要有新的进攻纵深才能再撤。换手不会清掉上一次收脚的记录。
  function canRetreat(p, mem) {
    return !mem.retreat || mem.frame - mem.retreat.f > 32 && dist(mem.retreat,H) - dist(p,H) > .88;
  }

  // 从当前站位用本人的动作包试算直撤和斜撤，不提前消耗运招或技能。只取落在线外、能收脚且有传投余地的一条。
  function arcStep(view, mem, mark, defs, mates, run, add, escapePull) {
    const { self:p, f, physics, clock } = view;
    const d = dist(p,H), { arcAdjust, stepThree } = p.kit;
    const fit=arcPreference(p);
    if (p.stam < 22 || p.r.hnd < .72 && fit<.65 || p.r.three < .72 ||
        d < 4.68 || d > 7.47 || clock < 2.4 || !canRetreat(p,mem)) return;
    const gap = dist(p,mark), h = axis(p,H), ahead = (mark.x-p.x)*h.x + (mark.y-p.y)*h.y;
    const cross = !physics.isThree(p.x,p.y);
    // 定点投手接球被堵时可以退一步，干净的中距离不要求低控球者再运。
    if ((!cross && !stepThree && fit<.65) || p.r.hnd<.72 && gap>2.5 || gap > (cross ? 4.8 : 3.9) || ahead < .24 ||
        ahead < gap*.52 && scalar(p,h) > 1.8 || f <= mem.through?.until) return;
    const closing = scalar(mark,axis(mark,p));
    // 普通投手的落点要在本人射程内。专属投手保留原有的射程边缘余量。
    const reach = stepThree ? (gap < 1.05 || closing > 2 ? .3 : .14) : 0;
    // 沿用本次持球的探步倾向。试探得越深，越愿意再往里逼一步。被贴住时直接拉开。
    const probe = clamp(2*(mem.probe ?? 0) - 1);
    // 还有一步余量时，先压到长两分逼领防人交脚。正面扑抢时仍能直接撤开。
    const advance = clamp(scalar(p,h)/2) * clamp((ahead-.32)/.48) * clamp((2.75-closing)/1.55);
    const limit = 7.93 - (.47+.30*probe)*advance;
    let best, plant = false;
    for (const side of [0,-.38,.38,-.77,.77,-1.3,1.3,-1.8,1.8,-2.06,2.06,-2.32,2.32]) {
      const dx = -h.x + side*h.y, dy = -h.y - side*h.x;
      const target = physics.retreat(dx,dy);
      if (!target || Math.abs(target.x) > 7.12 || target.y < .65 || target.y > 13.4 || !physics.isThree(target.x,target.y)) continue;
      const depth = dist(target,H), u = axis(p,target);
      if (depth - d < .4 || depth > Math.min(limit,p.range+reach) ||
          lane(p,target,mates,.32,0) < .78 || lane(p,target,defs,.32,0) < .50) continue;
      const space = room(defs,target,.38);
      if (space < 1.31 || space < Math.min(2.55, gap+.14)) continue;
      if (turnsBack(run,u)) { plant = true; continue; }
      const edge = clamp((space-1.55)/1.4) - .53*Math.abs(depth-7.16) - .09*Math.abs(u.x);
      if (!best || edge > best.edge) best = { target, gesture:{ x:dx, y:dy }, edge, space };
    }
    if (!best) {
      // 变向到位却被跟住，压低脚步再读。此时只沿惯性点一步，落稳前不能反拉。
      if (plant && !p.exchange && stepThree > .5 && mem.dribble?.mv !== 'stepback' && gap < 2.18 && ahead > .68)
        add('move', 1.34, '压低重心，等防守人交脚', { route:'plant',target:offset(p,run,.17),sprint:false });
      return;
    }
    // 比较预计收脚空隙与领防在本人起投期间能追回的距离。接球提速不能带进运球后撤。
    const cushion = clamp((best.space - p.jumpLead*(3.7+3.2*mark.r.spd))/2.15);
    // 领防快速横滑时先比较空出来的一肩。已经放空时，用主动后撤偏好，不借解围能力压过空位投篮。
    const sliding = clamp((Math.abs(mark.vx*h.y-mark.vy*h.x)-1.3)/1.5)*clamp((gap-1.35)/.55);
    const freeFoot = fit*(1-sliding)*clamp((best.space-1.94)/1.04)*clamp((2.68-gap)/.8);
    const adjust = arcAdjust-(arcAdjust-p.kit.arcPull)*clamp((gap-2.5)/1.35);
    // 控球型突破手也能用后撤化解正面贴防。守将刹住时仍需有空间，不能只按当前速度把他推远。
    const separation = escapePull && clamp((Math.min(best.space,room(defs,best.target))-gap-.3)/.83);
    const pull = Math.max(stepThree, adjust*(.28+.72*cushion),freeFoot*(.67+.25*p.play.pull),
      escapePull*separation*(.7+.3*p.play.pull));
    // 同样空位时比较长两分和三分的收益，保留更有把握的中距离。
    const gain = cross ? clamp((3*p.r.three-2*p.r.mid-.32)/.65) * clamp((gap-1.5)/1.3) : 0;
    const openMid = cross ? clamp((gap-3.2)/1.1)*clamp((p.r.mid-.81)/.12) : 0;
    const value = .43 + .61*gain*pull + 1.14*pull + .22*best.edge + .13*clamp((gap-1)/1.25) +
      .09*clamp(closing/2) - .17*clamp((f-mem.since-90)/170) - .72*openMid;
    // 接球合球时先下球。起运只给移动方向，下一拍仍要重新检查实际动作包、空间和射程。
    if (p.canStartDribble) {
      add('move', value, '接球先下球，留出撤步空间', { route:'probeArc', target:best.target, sprint:false });
      return;
    }
    add('handle', value, '领防封内线，后撤到三分线外再读', { ...best, pick:'stepback', route:'arcStep', sprint:false });
  }

  // 运招落点可能已空，但对方人还没让开。另算启动这一步：只认本拍看到、胸口正
  // 对来路的守将，给他半步减速余量。迎面扑来又向侧面跑开的，也按横移速度判断。
  function meetsChest(p,u,defs,clearance=.76) {
    const radius=p.foot.radius;
    const burst=Math.min(7.2,Math.max(speed(p),4.8+1.45*p.kit.mobility));
    return defs.some(q=>{
      if (!q.visible || q.stun>0 || q.screened>0 || q.z>.05) return false;
      const dx=q.x-p.x, dy=q.y-p.y, gap=Math.hypot(dx,dy);
      if (gap>radius+1.25 || dx*u.x+dy*u.y<(gap<radius+.16 ? .72 : .84)*gap ||
          dx*Math.cos(q.face)+dy*Math.sin(q.face)>-.55*gap) return false;
      const vx=u.x*burst-.55*q.vx, vy=u.y*burst-.55*q.vy;
      const t=clamp((dx*vx+dy*vy)/(vx*vx+vy*vy+.001),0,.18);
      return Math.hypot(dx-t*vx,dy-t*vy)<clearance*radius;
    });
  }

  // 目标在侧面，当前速度仍可能先撞进胸口。只给这一步找切线，不换战术、传球目标或收球时机。
  function steerDrive(view,out,defs,mates) {
    const p=view.self, pace=speed(p), radius=view.physics.contact;
    if (pace<2.1 || p.post || p.dead || p.stepped || out.command || out.via ||
        !['angle','clear'].includes(out.route) || dist(p,H)>4.5) return;
    const aim=axis(p,out.target);
    // 只处理底线横切或顺底线回绕。正常外线运球、垂直攻筐及空侧有路时沿用原脚步。
    if (Math.max(out.target.y,p.y+.25*Math.max(0,p.vy))<13.4-radius || p.y<11.8 || Math.abs(p.vx)<Math.abs(p.vy)*.9 && aim.y<.4) return;
    const pinned=Math.abs(p.vx)>3*Math.abs(p.vy);
    for (const q of defs) {
      if (!q.visible || q.stun>0 || q.screened>0 || q.z>.05 || dist(q,H)<view.physics.chargeRadius) continue;
      if (q.vy<=0 || (q.x-p.x)*p.vx<=0 || q.y>p.y+.3) continue;
      const gap=dist(p,q);
      if (gap<radius+.06 || gap>(pinned?3.25:2.6)) continue;
      const u=axis(p,q);
      if (u.x*Math.cos(q.face)+u.y*Math.sin(q.face)>-(pinned ? .1:.48) || scalar(p,u)<.06*pace ||
          aim.x*u.x+aim.y*u.y<.63) continue;
      // 转向需要时间。按当前速度与本拍意图估计近身交会，给防守人半步收速。
      const vx=.6*p.vx+.4*pace*aim.x-.6*q.vx,vy=.6*p.vy+.4*pace*aim.y-.6*q.vy;
      const t=clamp(gap*(vx*u.x+vy*u.y)/(vx*vx+vy*vy+.001),0,pinned ? .335:.25);
      if (t<.05 || Math.hypot(gap*u.x-vx*t,gap*u.y-vy*t)>.94*radius) continue;
      const side=Math.sign(u.x*p.vy-u.y*p.vx) || 1;
      const slip=pinned ? offset(p,{x:Math.sign(p.vx),y:0}, -.9,-1.2*Math.sign(p.vx)) : offset(p,u,-.89,1.05*side);
      if (dist(p,slip)<.45 || room(mates,slip,.18)<1 || defs.some(g=>g!==q && g.visible && dist(project(g,.16),slip)<1)) continue;
      out.via=slip;
      return;
    }
  }

  // 内外假晃会先向侧面切一拍。只在正面贴防时试算前八帧，不因远处回防放弃已经能过肩的路线。
  function inoutChest(view,p,mark,u,offset) {
    const F=view.physics, gap=dist(p,mark), reach=F.contact+.56, dt=1/60, frames=8;
    // 迎面补位也可能在起步内闯入贴身范围。仅扩展试算入口，仍须实际弧线与守将相交。
    if ((gap>reach && dist(p,project(mark,frames*dt))>reach) || mark.z>.05 ||
        (p.x-mark.x)*Math.cos(mark.face)+(p.y-mark.y)*Math.sin(mark.face)<.85*gap) return false;
    const a={...F.inoutBase(),dx:u.x,dy:u.y,os:offset<0?-1:1};
    // 快切与卖肩可能在不同帧迎面撞人。只要任一路径会贴胸，就保留原先的避让。
    function blocked(path) {
      let x=p.x, y=p.y;
      for (let i=1;i<=frames;i++) {
        const {vx,vy}=F.inoutStride(path,(i-1)*dt/a.T,i*dt/a.T,dt);
        x+=vx*dt; y+=vy*dt;
        const q=project(mark,.6*i*dt);
        if (Math.hypot(q.x-x,q.y-y)<.79*F.contact) return true;
      }
      return false;
    }
    return blocked(a) || (!!a.forecast && blocked({...a,forecast:null}));
  }

  function changePace(view, mem, mark, defs, mates, run, afterCut) {
    const p = view.self;
    const { r, kit, hand } = p,
      h = axis(p, H),
      d = dist(p, H),
      gap = dist(p, mark);
    const front = (mark.x - p.x) * h.x + (mark.y - p.y) * h.y;
    if (
      !mark.visible ||
      mark.stun > 0 ||
      mark.screened > 0 ||
      mark.z > 0.08 ||
      front < 0.16 ||
      gap > 2.55 ||
      d < 3.08 ||
      p.stam < 15
    )
      return;
    const last = mem.dribble,
      restart = afterRetreat(p, mem),
      still = speed(p) < 1.6;
    const limited = r.hnd < 0.58;
    const offset = (mark.x - p.x) * h.y - (mark.y - p.y) * h.x;
    const lateral = mark.vx * h.y - mark.vy * h.x;
    const loaded = mark.visible && mark.lean ? .16*(mark.lean.x*h.y-mark.lean.y*h.x) : 0;
    const crossStep = Math.abs(lateral*.22) < Math.abs(loaded) ? loaded : lateral*.22;
    // 内线接到外传后先护球。自己刚完成清球的这次持球不再用变向重启，换手后重新判断。
    // 普通进攻中已经运起来且防守正横移封路，仍可用基础横拨让肩。
    if (limited && interior(p) && (p.afterClear || Math.abs(lateral)<1.6 || d<5.2 || p.lastFrom!=null && mem.frame-mem.since<45)) return;
    const faced = front > 0.65 * gap && Math.abs(offset + lateral * 0.15) < 1.08;
    // 低控球球员只在外线迎着领防、确实已有动量时做一次基础让肩，不贴筐秀运球。
    if (limited && (last || !faced || d < 4.7 || gap > 1.95 || scalar(p, h) < Math.max(1.8, speed(p) * 0.8) || p.stam < 25)) return;
    const craft = clamp((r.hnd - 0.67) / 0.23) * clamp((kit.mobility - 0.42) / 0.31);
    const probing = craft > 0.22 && d > 4.1 && d < 7.9 && p.stam > 25 && p.style !== 'post';
    const pressure = scalar(mark, axis(mark, p));
    const closing = pressure > 1.15;
    const pull = p.style === 'pull' || kit.pull > 0;
    const shield = gap < 1.35 || closing;
    const arc = probing && !restart && !p.exchange && !view.command && !view.pick && !view.link &&
      view.clock>3 && d>5.95 && front>.3*gap && mem.frame>=(mem.through?.until ?? 0) &&
      !mates.some(q=>q.visible && dist(q,H)<2.15 && room(defs,q)>1.68) ? createArc(p) : 0;
    const predicted = project(mark, 0.15);
    let best;
    for (const side of [-1, 1]) {
      const same = side === hand;
      const horizontal = same ? (still ? 'Hs' : 'Hm') : still ? 'Ss' : gap < 1.35 && front > 0.3 * gap ? 'St' : 'S';
      for (const slot of [same ? 'FD' : 'FX', horizontal, same ? 'BD' : 'BX', same ? 'B' : '', ...(arc ? ['arc'] : [])]) {
        const tangent=slot==='arc';
        const kind = kit[tangent ? horizontal : slot];
        if (!kind) continue;
        const back = slot[0] === 'B',
          across = slot === horizontal || tangent;
        const hang = across && same && kind === 'hesi';
        // 沿底线已绕到侧后方，不在贴身追防面前悬停退回。
        if (hang && last && p.y>H.y && !faced && gap<1.35) continue;
        const dragStep = hang && faced && scalar(p, h) > 1.45 && !still;
        const basic = kind === 'cross' || hang;
        if (limited && !basic) continue;
        // 横向已经过肩时，不能借同侧悬停向外折回，把直通篮筐的路线让给追防人。
        if (last && (hang || back) && front < .45*gap && gap > 1.4 && scalar(p,h) > 1.3 &&
            lane(p,H,defs,.32) > .92) continue;
        const retreat = kind === 'stepback';
        // 防守压住进攻路线时才往回收。边线、无射程和连续后撤均不值得。
        if (back && (!probing || d > 6.9 || (!last && !closing && gap > 1.35) || last?.mv === 'stepback')) continue;
        if (retreat && (!canRetreat(p,mem) || (!pull && !closing))) continue;
        if (across && !probing && !shield && !(basic && faced)) continue;
        const downhill = p.receiving && p.style === 'slash';
        // 后撤槽按篮筐方向选择，和执行层读取的方向一致。底角不能把沿边线横移误报成退到弧外。
        // 侧翼按真实动作包向外撤。底角保留沿边线横撤的解围路线。
        const pullAway=retreat && !deepSide(p) && Math.abs(h.x)>.42;
        const gesture = tangent ? {x:side,y:clamp(-side*h.x/Math.max(.2,h.y)-.09,-.38,.38)} :
          pullAway ? (slot==='B' ? {x:-h.x,y:-h.y} :
          { x:side*h.y-.62*h.x, y:-side*h.x-.62*h.y }) :
          slot === 'B' ? { x: 0, y: -1 } : { x: side, y: back ? -0.62 : across ? 0.23 : downhill ? 1 : 0.91 };
        const u = axis({ x: 0, y: 0 }, gesture);
        if (turnsBack(run,u)) continue;
        const stride = (kind === 'legs' ? 1.1 : retreat ? 1.46 : 1.69) * (0.54 + 0.58 * kit.mobility);
        const target = pullAway ? view.physics.retreat(gesture.x,gesture.y) : { x: p.x + u.x * stride, y: p.y + u.y * stride };
        if (!target) continue;
        const depth = dist(target, H),
          gain = d - depth;
        const touch = retreat && jumpTouch(r, view.physics.isThree(target.x, target.y));
        if (retreat && touch < .74) continue;
        // 接到传球迎着扑防，先取可以直接过肩的线路，避免从侧翼自己退向边线。
        if (downhill && (back || across || gain < -0.58)) continue;
        if (
          Math.abs(target.x) > 7.03 ||
          target.y < 0.54 ||
          target.y > 13.4 ||
          depth > Math.max(7.9, d - 0.1) ||
          gain < (retreat ? -1.62 : -1.04) ||
          (back && depth > (r.three >= 0.72 ? 7.42 : 6.32))
        )
          continue;
        const path = lane(p, target, defs, 0.24, 0),
          roomAt = room(defs, target, 0.2);
        if (path < 0.43 || roomAt < 0.75 || lane(p, target, mates, 0.24, 0) < 0.65) continue;
        // 续招在比较左右两边之前就检查回追，避免选完一招才发现出口封死。
        if (afterCut && !retreat && (gap>1.38 || restart)) {
          // 后撤刚解锁时对手仍在前扑，检查到下一步落脚，留足侧身通过的宽度。
          const closingStep=restart && mark && scalar(mark,axis(mark,p))>1.4;
          const clearance=closingStep ? 1.31 : 1.04;
          if (afterCut.path(target,true)<clearance) continue;
        }
        if (!retreat && meetsChest(p,u,defs)) continue;
        if (kind==='inout' && inoutChest(view,p,mark,u,offset)) continue;
        // 同一套落脚点比较过肩与急停。只看可观察的跟防人，不能用惯性把他一直推走。
        const arcSpace = arc && !back && depth<=Math.min(7.85,p.range) &&
          view.physics.isThree(target.x,target.y) && room(mates,target,.24)>1.28 ?
          Math.min(roomAt,room(defs,target)+.42,room(defs,target,.34)) : 0;
        const pullWindow = (1-clamp((depth-7.48)/.63))*arc*clamp((arcSpace-1.87)/.84)*clamp((arcSpace-gap+.24)/.85);
        if (tangent && !pullWindow) continue;
        // 比较后撤落点与当前防守人扑向的方向。能站稳并进射程才值得放弃前进路线。
        const release =
          retreat && depth > 3.85 && roomAt > gap + 0.38
            ? clamp((roomAt - 1.54) / 1.02) *
              clamp((touch - 0.69) / 0.18) *
              (0.18 + 0.15 * kit.pull + 0.13 * (p.style === 'pull') + 0.15 * !!last)
            : 0;
        // 撤步已经收住，斜撤的方向不再当作横运惯性。两肩重新比较追防位置和向前的通道。
        const turn = last && !restart && side !== last.side;
        // 以篮筐为轴看领防正滑向哪一肩。比较横移后朝筐第一步，不能只看横向落点空不空。
        const shoulder = (u.x * h.y - u.y * h.x);
        const lean = -(offset + crossStep) * shoulder;
        const stop = hang && faced && !last && gain > -0.45 && roomAt > gap + 0.1;
        const exit = { x: target.x + h.x * 1.2, y: target.y + h.y * 1.2 };
        const gate = Math.min(lane(target, exit, defs, 0.18, 0.2), lane(target, exit, mates, 0.18, 0.2));
        const opening = clamp((gate - 0.52) / 0.87);
        if (!back && faced && gate < 0.47 && gain < 0.48) continue;
        if (last && !back && kind === last.mv && side === last.side) continue;
        const shift = (predicted.x - p.x) * side;
        const attack = clamp(gain / 1.14);
        const counter = (turn || restart) && (shift < -0.12 || side * mark.vx < -0.65);
        // 重新读守将压住哪一肩。沿空侧连续推进和反向换手共用这一项，不奖励固定左右交替。
        const nextLane = last && !restart && !back ? clamp(lean/.67,-1,1)*opening : 0;
        // 有空间先攻筐。正面有人卡步时才横拨摸重心，防守横移后再考虑反向换手。
        const score =
          (back ? 0 : 0.15 * opening + 0.29 * clamp(lean, -1, 1)) +
          0.075 * (kind === 'cross' && !still && gain > -0.08) * opening +
          0.12 * (basic && faced && (!still || Math.abs(lean) > 0.15) && gain > -0.38) +
          0.12 * stop * clamp((speed(p) - 1.35) / 2.4) +
          0.22 * clamp((path - 0.45) / 0.75) +
          0.23 * clamp((roomAt - 0.75) / 1.4) -
          0.19 * clamp(shift, -1, 1) +
          (p.style === 'slash' ? 0.38 : 0.21) * attack +
          0.34 * (across && probing && !last) +
          0.1 * (across && still && !same) +
          0.17 * (kind === 'behind' && shield) +
          0.08 * (kind === 'legs' && !closing) +
          release + 1.24*pullWindow +
          0.12 * (retreat && pull) +
          0.14 * (retreat && closing) +
          0.36 * nextLane +
          0.16 * !!counter +
          0.22 * !!(counter && basic && last.variant === 'hang' && gain > 0.1) +
          0.19 * (last && attack > 0.55 ? 1 : 0) -
          0.42 * (kind === last?.mv) -
          0.19 * (gain < -0.35 && !retreat) -
          0.14 * (back && !shield && !pull);
        if (!best || score > best.score) {
          const why = retreat
            ? gain<-.35 ? '迎面封堵，后撤找出手点' : '沿侧面换角度，避开贴防'
            : counter
              ? '领防横移，反向换手突破'
              : across
                ? '横拨试探防守重心'
                : kind === 'behind'
                  ? '贴防下背后护球'
                  : '变向攻防守空侧';
          best = { target, gesture, dragStep, sprint: !retreat && !hang,
            why: dragStep ? '刹车拖拽，看追防再加速' : hang ? '挂球横移，读领防再起步' :
              restart && attack > .55 ? '后撤收稳，向空侧再突' : why,
            score, pick: kind, basic, faced, opening, turn, counter, pullWindow };
        }
      }
    }
    return best;
  }

  const interior = p => p.style === 'post' || p.type === 'post' || p.pos === '中锋' && p.r.hnd < .65;

  const postCraft = p => p.play.post >= .2 && p.r.post >= .56 && p.r.str >= .56;
  // 队友根据平时打法预留位置。偶尔打错位的后卫不会因此常驻低位。
  const postBias = p => postCraft(p) ? clamp((p.play.post-.35)/.4) : 0;
  // 起晃意愿与专属移重分开。银档也能试探，组织轴心保留更多勾手、翻身和分球机会。
  function centerFootwork(p) {
    if (p.pos!=='中锋') return 0;
    const {post,pump,initiate,kick}=p.play;
    const craft=clamp((pump-.60)/.22)*clamp((post-.55)/.25);
    const hub=clamp((Math.min(initiate,kick)-.60)/.28);
    return .8*craft*(1-.55*hub);
  }
  const postEdge = (p,q) => .55*Math.log(p.body/q.body) + .17*(p.r.str-q.r.str) + .22*(p.r.post-q.r.intD);
  // 每次持球只取一次意愿，随后根据本人观察到的对位决定是否找接触。
  function seekPost(p,mark,roll,start) {
    if (!postCraft(p)) return 0;
    const {r,play}=p;
    if (play.post>=.75) return 1;
    // 中近距离已经有直接背身候选，不额外给外围寻位分。
    if (r.post<.72 ? start>5.25 : start<=5.25 && play.post>=.42) return 0;
    if (!mark || mark.age>8 || mark.r.intD>r.post+.08 && mark.h>p.h+.06) return 0;
    const edge = postEdge(p,mark);
    // 后仰与转身能化解力量差，普通持球手只在明确错位时打。
    if (edge<-.12-.15*clamp((r.fade-.72)/.18) || r.post<.72 && edge<.065) return 0;
    return roll < clamp(1.5*play.post+.055+.1*clamp(edge/.19)+.06*clamp((r.str-.84)/.15)) ? 1 : 0;
  }
  // 低位只有一份候选。先落背身，两肩的空间与对抗由本人看到的防线决定。
  function postOption(view, mem, defs, mates, h, d, add, pressured, bias) {
    const {self:p, f, clock, physics} = view, {r, finishPlan:plan} = p, set = mem.low;
    // 低位持球独立看背打习惯和能力。持球锋线不会因此变成常驻内线或放弃外围发起。
    const craft = postCraft(p) && (bias || p.r.post>=.72 && p.play.post>=.42);
    if ((!interior(p) && !craft) || set?.done || p.stam < 16 || clock < 2.5 || d < .75 ||
        d > (craft ? 5.25+(set?2.06:1.72)*bias : 3.95) || p.y > H.y + .1*bias) return;
    if (set && f-set.start>120) return;
    function seeHelp() {
      // 包夹到达时先转头看出球侧，留很短的护球时间。能直接传、直接攻筐的方案仍参加比较。
      if (set && p.post && !p.postStep) {
        set.helpAt ??= f;
        if (f-set.helpAt < 29)
          add('post', .94, '背身护球，观察夹击后的接应', {post:{post:true}});
      }
    }
    if (pressured) return seeHelp();
    if (!set && (d < 1.7-.56*bias || !p.postReady || !plan && !bias || !craft && !plan.inside ||
        speed(p)>(craft ? 6.25+2*bias : 3.7) || p.finishPick?.v === 'stand' || r.post < .56 && r.sdunk < .8)) return;
    const along = q => (q.x-p.x)*h.x+(q.y-p.y)*h.y;
    const across = q => (q.y-p.y)*h.x-(q.x-p.x)*h.y;
    const mark = nearest(defs.filter(q=>(q.visible || bias && set && q.age<9) && (q.stun<.1 || p.pushed) && q.screened<.1 &&
      along(q)>.18-.16*bias && Math.abs(across(q))<1.02+.37*bias),p);
    if (!mark || !set && mark.z>.12) return;
    // 偶尔背打的后卫只顶住正面错位，不背向侧面扑来的对手放弃虚步。
    if (!set && r.post<.72 && !interior(p) && Math.abs(across(mark))>.85) return;
    // 高位只在迎面贴防时侧身护球，留有空间就继续向内运。
    if (d>6.15 && !set && dist(p,mark)>(d>6.78?1.42:1.72)) return;
    const bodyUp = r.hnd<.58 && Math.abs(across(mark))<.7 && d>3 && speed(p)<3;
    if (dist(p,mark)>(bodyUp?2.65:set?2.25+.3*bias:1.75+.64*bias)) return;
    const help = defs.filter(q=>q!==mark && q.age<8 && q.stun<.12);
    const second = room(help,p);
    if (second<1.65 || lane(p,H,help,.24)<.9 && (!bias || d<3.2 || second<2.25)) return seeHelp();
    const edge = postEdge(p,mark);
    const extend = !interior(p) || d>3.95 || !plan?.inside;
    // 背打投篮好、能用脚步拉开空间的侧翼，在势均力敌时也可以要位。
    const mismatch = clamp((edge+.08)/.25);
    const touch = clamp((Math.max(r.hook,r.fade)-.65)/.25);
    const score = extend
      ? .40 + .48*p.play.post + .18*r.post + .23*mismatch + .14*touch + .11*(view.signal==='paint') - .13*clamp((d-4.2)/1.05)
      : .86 + .15*(p.play.post-.5) + .22*r.post + .12*r.str + .08*(view.signal==='paint') + .10*clamp(edge/.25);
    const back = {post:true,mx:h.x,my:h.y};
    // 肩部已经贴住时，背身技术和翻身手感可以与面框虚步竞争。
    const shoulder = !bias && d<3.5 && dist(p,mark)<1.28
      ? clamp((r.post-.68)/.14)*(.22+.29*touch) : 0;
    // 贴筐接球时，低位强打与直接起扣面对同一个护筐人。低位技术好、已顶开或错位时保留优势。
    const entryCost = !set && !bias && p.receiving && !p.pushed && d<2.55 ?
      .80*rimStop(p,p,mark,0,r.sdunk)*clamp((.76-r.post)/.2) : 0;
    if (!set) return add('post',score + shoulder - entryCost + bias*(.46+.12*mismatch+.16*clamp((r.fade-.79)/.13)),'正面被守住，背身护球靠近',{post:back});
    const elapsed = f-set.start;
    const contest = mark.visible && !p.pushed && clock>3.4 && along(mark)>.3 && mark.flight<=0 ?
      clamp((1.48-dist(p,mark))/.58)*clamp((.16-edge)/.24)*
      clamp((mark.jump.reach-p.jump.reach+.28*mark.r.blk+.16*mark.r.intD-.14)/.38) : 0;
    const offer = (post,why) => {
      // 转身、被顶远后，原定的勾手可能已经变成跳投。让传球和继续攻筐重新竞争。
      if (post.a1 && !post.postFakeSide && !canJumpShoot(r.mid) &&
          (!post.post || post.mx || post.my || !physics.postHookReady())) return;
      const cost = post.a1 && !post.postFakeSide ? contest*(.77-.33*touch) : 0;
      return add('post',1.23 + .18*bias*(elapsed<12)-cost,why,{post});
    };
    if (!plan) return offer({post:p.post},'低位收脚站稳');
    // 从中近距离先要位，向内压一步再决定。没有推进也没有空位时及时退出。
    // 贴防已经挡住强项脚步区时先试探肩侧，不一直顶到扣篮区才选招。
    const footwork = physics.dream && r.post>=.79 && r.lay>=.73 && d<=3.1 &&
      dist(p,mark)<1.5 && edge<.14 && clock>3.1;
    if (craft && !(footwork && elapsed>=12) && d>2.25 && !set.kind && !p.pushed && mark.z<.12 &&
        elapsed < 16 + 16*p.play.post + 25*bias && (elapsed < 14+7*bias || d < set.depth-.18))
      return offer(back,'背身向内推进，观察弱侧');
    // 外侧停住时，擅长策应的人可以护住球再看一侧，不能继续原地顶人。
    if (!plan.inside && craft && p.post && !set.kind && !p.pushed && mark.z<.12 &&
        p.t.passIQ>.8 && elapsed < 12 + 18*p.play.kick)
      return offer({post:true},'背身停稳，再看一侧接应');
    if (bias && d>4.25 && !set.kind) {
      if (p.t.passIQ>.8 && elapsed<68 && set.depth-d>.65) return offer({post:true},'推进后停稳，看另一侧接应');
      return;
    }
    if (!plan.inside) return;
    if (!set.kind && p.pushed && d<3.2 && r.sdunk>=.65) return offer({post:true,a2:true},'顶开防守后直接强起');
    const bite = mark.flight>0 && mark.z>.12;
    const traffic = [...(bite?help:defs), ...mates];
    const side = [-1,1].map(s=>{
      const foot = offset(p,h,.32,1.04*s);
      const clear = lane(p,foot,traffic,.16);
      return {s,clear,value:clear-.22*s*Math.sign(across(mark))};
    }).sort((a,b)=>b.value-a.value)[0];
    const read = {mark,near:dist(p,mark),front:along(mark),bite,side};
    if (!set.kind) {
      if ((elapsed < 12 || read.near>1.42 && elapsed<26) && d>1.85 && !bite) return offer(back,'背身试探防守重心');
      const power = (d<4 || r.fade<.74) && r.sdunk>=.78 && r.str>=.75 && (edge>-.09 || r.sdunk-r.mid>.25);
      const weights = physics.postWeights(plan,read,power?{kind:'backDown'}:null);
      // 同样会背打，爱内线虚晃的技术型内线更愿意停推换肩，偏力量的仍优先强起。
      const skilled = physics.dream>=1 && r.post>=.9;
      const rhythm = skilled ? clamp((p.play.pump-.76)/.19)*clamp((p.play.post-.7)/.2) : 0;
      if (clock<3.1 || !physics.canPostFake()) weights.dream=0;
      else if (footwork) weights.dream*=skilled ? .45+1.55*rhythm : 1.65;
      // 只在原有合法集合内调整相对意愿。明朗的错位、协防和空篮没有额外加分。
      const shake = rhythm && p.play.postShake || 0;
      if (!canJumpShoot(r.mid)) weights.fade = 0;
      // 肘区单防已经顶停，擅长翻身的球员在射程内用后仰，不从四米外沉底。
      if (d>=4 && read.near<1.3 && r.fade>=.74 && weights.fade>0 && !bite)
        weights.turn=weights.face=0;
      else if (side.clear>=.73 && d>1.6 && r.post>=.6) weights.turn ||= .85*r.post*r.lay;
      if (power && r.hook<.66) weights.hook *= .45;
      // 正面护筐人能盖到举球点时，按身材、对位和空侧重新分配技术动作的偏好。
      // 只调整已合法的脚步。没地方转、错位、已顶开或骗跳时保留原选择。
      // 身体还在往站稳的防守人身上压时，即使肩侧有空地，转身第一步也会撞上胸口。
      // 保留原有选择，不额外鼓励加速转身。已刹住或对手已让开再奖励空侧。
      const leaningIn = read.near<1 && read.front>.7*read.near && scalar(p,axis(p,mark))>1.4;
      // 迎胸推进时保留顺势勾手，篮下直接强起区也不额外抢占。
      if (footwork && !leaningIn && shake && d>1.75) weights.dream *= 1+physics.postMix*shake;
      if (contest && !leaningIn && (weights.turn || weights.face || weights.dream)) {
        const space = clamp((side.clear-.65)/.25);
        // 贴身会降低勾手收益，但不能把原有合法技术从选择中抹掉。保留按技术加权的基础份额。
        weights.hook *= 1-contest*(.68-.24*clamp((r.hook-.76)/.2));
        weights.fade *= 1-contest*(.7-.42*clamp((r.fade-.72)/.22));
        weights.turn *= 1+contest*space*(.65+.65*p.play.drive);
        weights.face *= 1+contest*space*p.play.create;
        weights.dream *= 1+contest*p.play.pump;
      }
      weights.power *= 1.2 + 1.6*clamp(edge/.25);
      if (edge>.17 && power) weights.power += 1.5*r.str;
      const total = Object.values(weights).reduce((a,b)=>a+b,0);
      if (!total) return;
      // 可选连晃已由 postMixWeights 和动作冷却校验。轻微对抗优势逐渐减权，顶开后不再换招。
      // 特殊移重已经加权，普通技术中锋只从其他技术选项中腾出份额，保留强起与原抽签顺序。
      const tech = !shake && weights.dream>0 && !leaningIn && !p.pushed && d>1.75 && d<=3.1 && clock>3.1
        ? centerFootwork(p)*clamp((.25-edge)/.11) : 0;
      const bonus = tech*physics.postMix*weights.dream;
      const share = bonus>0 ? bonus/(total-weights.power+bonus) : 0;
      let u = view.sample()*total;
      for (const [kind,w] of Object.entries(weights)) if (w>0 && (u-=w)<0) {
        // 在同一随机区间内划出起晃段。未命中的仍是原勾手、翻身等，不额外抽签。
        set.kind = share && kind!=='power' && w+u<w*share ? 'dream' : kind;
        break;
      }
      set.side = -side.s;
      // 晃动上限来自徽章和技术，实际执行几次由每拍后的防守反应决定。
      if (set.kind==='dream') {
        set.beats = rhythm ? 3 : 2;
        set.rhythm = rhythm;
        set.shake = shake;
      }
    }
    if (set.kind === 'power' || set.kind!=='dream' && d<1.65 && !bite && r.sdunk>.76) {
      if (d<1.95 || d<=2.55 && edge>.18 && elapsed>22) {
        if (speed(p)>1.35) return offer({post:true},'顶到篮下，收脚');
        // 终结键在站扣距离外会迈步。身前已有正对的防守，保留原地勾手，不把强起变成迎面冲撞。
        if (p.post && !p.pushed && plan?.dunk && physics.baselineDunk() && dist(p,mark)<p.foot.radius+.22 &&
            meetsChest(p,h,[mark]) && !physics.postDunkWindow(plan) && physics.postHookReady())
          return offer({post:true,a1:true},'站扣距离外正面被封，原地勾手');
        if (p.post && !p.pushed && !bite && clock>3.4 && physics.postHookReady() &&
            rimStop(p,p,mark,0,r.sdunk)>.56)
          return offer({post:true,a1:true},'护筐人守住正面，侧身勾手');
        // 已被补防封过，仍要看当前对位。身前没有顶开、对方仍能碰到球时比较侧身勾手。
        if (view.denial?.repeat && view.denial.weight>.45 && !p.pushed && !bite && clock>3.4 && mark.visible && mark.flight===0 &&
            dist(p,mark)<1.14 && along(mark)>.65 && edge<.17 && mark.r.blk>.48 &&
            mark.jump.reach>p.jump.reach-.18) {
          if (physics.postHookReady()) return offer({post:true,a1:true},'身前仍有封盖角度，侧身勾手');
          if (!set.moved && side.clear>.88 && d>1.6)
            return offer({post:true,a3:true,dx:.73*h.x-.68*side.s*h.y,dy:.73*h.y+.68*side.s*h.x},'守将没被顶开，先沉底换边');
        }
        return offer({post:true,a2:true},'顶到篮下双脚强起');
      }
      if (!set.moved && !bite && elapsed<43 && (elapsed<28 || d<set.depth-.36)) return offer(back,'背身继续向内顶');
      if (!set.moved && !bite && side.clear>.7 && d<3.6) {
        return offer({post:true,a3:true,dx:.73*h.x-.68*side.s*h.y,dy:.73*h.y+.68*side.s*h.x},'推不动时沉底绕开');
      }
      if (d<2.95 && plan.lay) return offer({post:true,a2:true},'收脚后起跳终结');
      return offer({post:true,a1:true},'低位受阻，就地起手');
    }
    // 起跳不等于让出篮下。高个护筐人仍在跨步路线上时，用同一步长绕开其落点。
    // 不预测新的动作，只外推当前可见的空中惯性。地面反打仍需读横向承重。
    if (set.shake && p.postFakes>set.fakes && bite && mark.visible && mark.jump.reach>p.jump.reach &&
        plan.lay && d<=3.1 && side.clear>=.84) {
      const step=physics.finishSteps(plan,'postUnder',side.s), foot=step?.wp[0];
      if (foot) {
        const guard=advanceGuards(view,[mark],foot.T)[0];
        const path={...mark,vx:(guard.x-mark.x)/foot.T,vy:(guard.y-mark.y)/foot.T};
        // 贴身起步允许向外脱离，途中不能比起点挤得更紧。
        const blocked = at => dist(guard,at)<physics.contact ||
          lane(p,at,[path],at.T,0)<Math.min(read.near,physics.contact)-.01;
        if (blocked(foot)) {
          const wide=physics.finishSteps(plan,'postSlip',side.s), out=wide?.wp[0];
          if (out && wide.tk<=physics.layLimit) {
            if (Math.abs(out.x)<=7.16 && out.y<=13.3 && !blocked(out) &&
                room(traffic,out,out.T)>=physics.contact && lane(p,out,traffic,out.T,0)>=physics.contact)
              read.wide=true;
            else read.covered=true;
          }
        }
      }
    }
    // 只在收晃后读当前可见的髋肩。横移已反向或人仍堵在跨步侧时，不赌旧重心。
    if (set.rhythm && p.postFakes>set.fakes && p.post && plan.lay && d<=3.1 &&
        mark.visible && mark.lean && !bite && read.near<1.5 && !p.pushed) {
      const lean = h.x*mark.lean.y-h.y*mark.lean.x, s = -Math.sign(lean);
      if (Math.abs(lean)>=physics.postLean && s*across(mark)<0 && s*(h.x*mark.vy-h.y*mark.vx)<=0) {
        // 用动作层的同一步试走。主防仍在地面，不能从路径上删掉。
        // 斜前仍会撞胸时，改看沿肩横跨。两条路都堵住就继续比较举球、投篮与出球。
        for (const kind of ['postUnder','postSlip']) {
          const step = physics.finishSteps(plan,kind,s), foot = step?.wp[0];
          if (!foot || step.tk>physics.layLimit || Math.abs(foot.x)>7.16 || foot.y>13.3 ||
              lane(p,foot,traffic,foot.T,0)<physics.contact || room(traffic,foot,foot.T)<physics.contact) continue;
          read.counter = {s,kind};
          break;
        }
      }
    }
    const step = physics.postStep(plan,read,set);
    // 转面框的空侧键在近处会变成直线强起。按真实落脚点复核，守将已对正就重选。
    if (step?.o.postFinish==='face' && p.canPower && meetsChest(p,h,[mark])) {
      const plant=physics.finishSteps(plan,'power')?.wp.at(-1);
      if (plant && dist(plant,mark)<physics.contact) return;
    }
    if (step) offer(step.o,step.reason);
  }

  // 类似掩护席位，只用己方阵型、分工和上帧实际跑位约定一名接应人。这里不读防守、不选路线。
  function pocketRole(off,driver,snapshot,states,frame) {
    let best=-Infinity,role;
    const x=driver.x+.19*driver.vx;
    for(const player of off){
      if(player===driver) continue;
      const q=snapshot[player.id], mem=states[q.id].mem;
      const old=mem.frame===frame-1 && mem.intent;
      if(old?.route==='roll' || old?.kind==='screen' || old?.route==='pop') continue;
      const follow=old?.divePocket && old.forPlayer===driver.id;
      const value=.63*skill(q.r,1)+.36*q.r.spd+.69*(q.x*x<0)+.18*clamp(scalar(q,axis(q,H))/3)
        -.18*dist(q,H)-.4*spotArc(q)+(follow ? .55 : 0);
      if(value>best){best=value;role=q.id}
    }
    return role;
  }

  // 突破还在弧顶时开始跟进。路线只用本人看到的防守和队友，不读取队友的候选动作。
  function divePocket(p,driver,other,mates,defs,old,elapsed) {
    const depth=dist(driver,H), d=dist(p,H);
    const stay=!!old?.divePocket && old.forPlayer===driver.id && elapsed<1.15;
    const attack=scalar(driver,axis(driver,H));
    // 已经跟进的队友可以跑完。到近筐背打或终结时才横切，会撤掉持球人已经看过的接应点。
    if (!stay && (driver.finishing && (driver.z>0 || depth<2.85) || driver.post && depth<2.85)) return;
    // 队友已跃起改传或收势时，不能再把他当作刚启动的持球人，临时改掉已选的接球点。
    if (depth>7.85 || driver.shooting || driver.gathered || driver.z>.05 && !driver.finishing || d>8.25 || d<1.15 ||
        !stay && (driver.age || depth>4.65 && !driver.finishing && attack<1.58)) return;
    const x=driver.x+.19*driver.vx;
    // 已有同伴在低位时保留外侧空间。已有空接线路的直切者和定点空位都不能被晚到的跟进抢走。
    if (other && dist(other,H)<2.85) return;
    // 已在篮侧接应或刚切到筐前时，保持现有终结跑道，不再领一个更远的短角目标。
    if (!stay && (d<2.9 || old?.route==='slip' || scalar(p,axis(p,H))>3.2 && Math.abs(p.x)<2.45 ||
        p.x*x>2.25 && Math.abs(x)>1.2 || d>5.8 && (spotArc(p)>.64 && room(defs,p)>1.85 ||
          depth<4.5 && p.r.three>=.69) ||
        d>4.5 && scalar(p,axis(p,H))< -3.2)) return;
    const side=stay ? Math.sign(old.target.x) : Math.sign(p.x)||-Math.sign(x)||1;
    const ball=project(driver,Math.min(.3,depth/12));
    let pick;
    // 被贴回短角时，若底线在篮圈和追兵身后留有通道，沿底线绕向另一侧。
    // 每次只改自己的移动。没有空道或同伴已落在另一侧时，仍可留在本侧短传。
    const turn=d<4.7 && p.y>H.y-2.1 && ball.x*side>-.9 && room(defs,p,.13)<1.87 &&
      room(defs,{x:0,y:13.33},.26)>.95 && room(mates,{x:0,y:13.33},.26)>1.29;
    const spots=[[2.42,13.06],[3.25,12.26],[3.58,10.36],[2.15,9.58]];
    if(turn) spots.push([-2.36,13.32]);
    for(const [w,y] of spots){
      const target={x:w*side,y}, length=dist(p,target), dt=clamp(length/5.9,.09,.6);
      const stick=stay && dist(target,old.target)<.25;
      if(length>6.4 || dist(ball,target)<2.32 || room(mates,target,dt)<2 ||
         lane(p,target,mates,dt,0)<.91) continue;
      const open=Math.min(room(defs,target,dt),room(defs,target,.22));
      if(open<(stick?1.12:1.58)) continue;
      // 先沿底线或外肩让出一个身位，再切到守将背后。不能为抢点穿过人群。
      let via;
      if (lane(p,target,defs,dt,0)<.76) {
        if(length<1.45) continue;
        for(const dir of [side,-side]){
          const mid=offset(p,axis(p,target),Math.min(length*.5,1.22),dir*1.18);
          if (lane(p,mid,defs,.24,0)<.71 || lane(p,mid,mates,.24,0)<.94 ||
              room(defs,mid,.24)<1 || dist(mid,ball)<1.85) continue;
          via=mid;
          break;
        }
        if (!via) continue;
      }
      const pass=lane(ball,target,defs,dist(ball,target)/14,.14);
      // 传球可行性仍由持球人临传时再读。跟防一旦回到接球点，就向另一个角度露出传球线。
      // 接应人能沿底线绕过护筐人时，善传队友可利用他的外肩。正面有堵截时保留短角。
      const cutThrough=turn && w<0 && !via && pass>.6 ? .24*driver.passIQ*clamp(open-1.52) : 0;
      const value=1.44+cutThrough+.21*p.play.roll+.15*p.t.move+.14*driver.passIQ+.31*clamp(open-1.68)
        +.14*clamp(pass-.48)+.19*stick-.034*length-.07*(Math.abs(w)-2.42)-.21*spotArc(p)-.14*!!via
        +.36*(w<0)*clamp(open-1.45);
      if(!pick || value>pick.value) pick={target,length,value,via};
    }
    return pick;
  }
  // 起手方向只是意图。只用当前视野中领防的脚步和短期记忆里的协防，不读取对手按键。
  function readFloat(view,mem,defs,mates,h,d,keep,add) {
    const p=view.self, m=p.dribble, {hand,pull}=m.float;
    const q=nearest(defs.filter(g=>g.visible),p);
    const stay=keep??.91;
    const offer=(pick,value,why,dir={})=>add('wait',value,why,{floatExit:{pick,...dir}});
    if (!q || dist(q,p)>3.8) {
      offer('cross',stay,'没有看清近防，完成原变向');
      return;
    }
    const lateral={x:h.y*hand,y:-h.x*hand};
    const shift=((q.x-p.x)*lateral.x+(q.y-p.y)*lateral.y)+.14*scalar(q,lateral);
    const forward=scalar(q,h);
    const drive=axis(p,offset(p,h,1.27,-hand*1.08));
    const road=u=>{
      const out=offset(p,u,1.62);
      return Math.min(room(defs,out,.16),room(mates,out,.16),dist(p,out));
    };
    const space=road(drive), other=road({x:m.dx,y:m.dy});
    const bias=clamp(-shift,-1,1);
    const opening=.21*bias+.095*(space-other);
    const clear=lane(p,offset(p,drive,1.62),[...defs,...mates],.15);
    const info={mark:q.id,shift,forward,space,other,clear};
    offer('cross',stay,'沿原路线换手切入',info);
    if (shift<-.24 && space>.89 && clear>.67 && drive.x*lateral.x+drive.y*lateral.y>.38 &&
        !(view.f<=mem.exchangeRun?.until && turnsBack(mem.exchangeRun,drive)) &&
        !(view.f<=mem.through?.until && turnsBack(mem.through,drive)))
      offer('drive',stay+opening-.06,'领防去堵换手侧，沿持球侧下球',{...info,...drive});
    const arc=view.physics.isThree(p.x,p.y);
    if (!pull || d<3.4 || d>Math.min(7.86,p.range) || !canJumpShoot(jumpTouch(p.r,arc)) || forward<.8) return;
    const w=shotWindow(view,defs,p,room(defs,p));
    const gap=Math.min(w.releaseGap,w.frontGap,w.likelyGap);
    if (!w.checked || w.crowded || gap<1.45 || view.clock<=w.releaseTime) return;
    const touch=rangeValue(p.r,d,gap,arc);
    const fit=.19*p.play.pull+.09*p.kit.pull-.12*p.play.drive;
    offer('pull',stay+touch+fit-.81,'领防沉退，趁回扑前急停拔起',{...info,gap,touch,fit});
  }

  // 运招收尾按同一份视野比较落脚点。允许守将刹车，既算沿现有方向滑行，也算收脚后封线。
  function exitLane(view,mem,defs,mates) {
    const p=view.self,last=mem.dribble;
    if (!last || !p.hasBall || p.dead || p.post || p.receiving || p.stepped || view.command ||
        view.manualWall || view.link || view.pick?.contact || view.pick?.exchange || view.clock<=2.2 || dist(p,H)<3.25 ||
        !(p.chain || p.handleEnd<.52) || dist(p,last)<.42) return null;
    const g=nearest(defs,p);
    if (!g || g.age>5 || dist(p,g)>5.4 || (g.down || g.stun>.1) && dist(p,g)<3.1) return null;
    const h=axis(p,H), gap=dist(p,g);
    const side=(g.x-p.x)*h.y-(g.y-p.y)*h.x;
    const opened=gap-(last.mark ? dist(last,last.mark) : gap);
    // 对手已追回正面时撤销旧的空侧记忆。回到普通护球、反向和后撤选择。
    if (Math.abs(side)<.33 && opened<.25 && last.mv!=='stepback') {
      delete last.openAt;
      return null;
    }
    const path=(target,handle=false)=>{
      const dt=handle ? .33 : .29;
      const edge=lane(p,target,defs,dt,.02);
      const mid=project(p,.048);
      let fit=8;
      for (const q of defs) {
        if (q.down || q.age>8) continue;
        const stop=project(q,Math.min(.21,.085+speed(q)/53));
        for (const u of [.48,.78,1]) {
          const x=mid.x+(target.x-mid.x)*u,y=mid.y+(target.y-mid.y)*u;
          const reach=clamp((dt*u-.16)/.19)*.34;
          fit=Math.min(fit,len(stop.x-x,stop.y-y)-reach);
        }
      }
      return Math.min(edge,fit,room(mates,target,dt));
    };
    const signal=Math.max(wrongFoot(p,g,h),clamp((Math.abs(side)-.65)/.89),clamp((opened-.28)/.82));
    // 仅保护实际打开过的空间。原地犹豫、被正面追平时，保留原有的收脚反向选择。
    if (gap>1.68 && (signal>.38 || last.mv==='stepback' && gap>1.98)) last.openAt=view.f;
    if (last.openAt==null || view.f-last.openAt>=21) return null;
    // 只在本人仍持球、正面没有合围时估价。恢复正面防守后不能沿用上一次晃开的收益。
    const live=!p.busy && !view.pick && !view.plannedFake && p.handleEnd<.52 &&
      g.age<=3 && gap>1.57 && (signal>.28 || gap>2.05 || speed(p)>2) && view.clock>2.5;
    return {path,signal,side,gap,live};
  }

  function decide(view, mem) {
    const { self: p, f, hoop: H, signal, clock } = view,
      { r, t } = p;
    const own = p.hasBall,
      iq = t.iq,
      h = axis(p, H),
      d = dist(p, H);
    const same = mem.frame === f - 1 && mem.own === own;
    if (!same) {
      mem.leader = null;
      mem.lastMove = null;
      mem.primary = mem.beatAt = null;
      mem.lift = null;
      mem.calledShot = false;
      mem.kickRead = null;
      mem.drawRead = null;
      mem.probe = null;
      mem.passRoll = own ? view.sample() : null;
      // 用本次持球采样的小数低位，避免改变其他球员的随机序列或每帧重新抽选。
      mem.postRoll = own ? (mem.passRoll*1024)%1 : null;
      mem.runwayAt = -Infinity;
      mem.startDepth = d;
      mem.offered = false;
      mem.screenRhythm = null;
      mem.lastCall = -Infinity;
      mem.showBall = null;
      mem.glance = null;
      mem.presented = null;
      mem.flipAngle = null;
      // 只记得自己真的跑过的路线，接回时仍须重新判断脚下射程和扑防。
      mem.spacingCatch = own && p.receiving && (p.finishFeed || mem.intent?.route==='pop' ||
        mem.intent?.route==='spread' || mem.intent?.route==='elbow');
      mem.arcScan = null;
      mem.arcSlide = null;
      mem.onCatch = p.receiving;
      mem.arcCatch = own && p.receiving && view.physics.isThree(p.x,p.y);
      mem.screen = mem.gather = null;
      mem.progress = { d, f };
      mem.trap = false;
      mem.pick = null;
      mem.intent = null;
      mem.since = f;
      mem.handles = 0;
      mem.lastHandle = -Infinity;
      mem.outletUntil = null;
      mem.probe = mem.released = null;
      mem.front = {};
      mem.run = mem.exchangeRun = mem.retreat = mem.through = null;
      mem.dribble = null;
      mem.focus = null;
      mem.feint = null;
      mem.low = null;
    }
    mem.frame = f;
    mem.own = own;
    // 上下步迈出时已停球。跨步、落脚和随后找人共用一次观察时间。
    if (own && p.dead && (!p.busy || p.stepped)) mem.gather ??= { start: f, showing: -Infinity, sealed: false };
    view.passRoll = mem.passRoll;
    const age = (f - mem.since) / 60;
    const carryDir = own && ballRhythm(view,mem,d,h);
    const planting = own && f - mem.retreat?.f <= retreatPlantFrames;
    const options = [];
    const add = (kind, value, why, data = {}, blocked = '') => {
      // 停球后即便旧配合还有移动目标，也不能把它送成运球或走步输入。
      if (own && p.dead && (kind === 'move' || kind === 'handle')) blocked = '已停球';
      if (own && !blocked && !data.command && (kind === 'move' || kind === 'handle') && data.target) {
        const u = axis(p,data.target);
        if (f <= mem.through?.until && h.x*u.x + h.y*u.y < .08) blocked = '过肩后顺势向筐';
        if (f <= mem.exchangeRun?.until && turnsBack(mem.exchangeRun,u)) blocked = '沿递手一侧绕出';
        if (planting && (kind === 'handle' || dist(data.target,H) < d-.18)) blocked = '后撤收脚，再读扑防';
      }
      if (carryDir && !blocked && (kind === 'move' || kind === 'handle' || kind === 'finish') && data.target) {
        const u = axis(p,data.target);
        // 变向后的普通推进可以顺着当前速度转向篮筐。换手、后撤、递手与真正折返仍受原约束。
        const follow = kind === 'move' && data.route === 'clear' && data.curl &&
          scalar(p,u) > .62*speed(p);
        if (!follow && (turnsBack(carryDir,u) || f <= mem.run?.until && turnsBack(mem.run,u)))
          blocked = '先沿接球或运招方向收脚';
      }
      const item = { kind, value, why, ...data };
      if (blocked) item.blocked = blocked;
      options.push(item);
      return item;
    };
    const finish = (look, drive) => {
      if (carryDir && !options.some(o => !o.blocked)) add('wait', .1, '收住重心，观察防守');
      // 看到对手真向接球侧迈出才提高反侧路线的价值。只选合法候选，封住的出口不能用。
      const shown=mem.presented;
      if (own && shown?.visible && f-shown.at<34 && !view.command && !p.busy) {
        const guard=defs.find(g=>g.id===shown.mark && g.visible);
        const cross=axis(shown.from,shown.point);
        if (guard && dist(guard,shown.from)>.2 && scalar(guard,cross)>1.15 &&
            dist(guard,shown.point)<dist(shown.from,shown.point)-.17) {
          const seam=d<5 && !attack.trapped && !attack.pinched && !p.post ? soldLane(p,shown,defs,attack) : 0;
          for (const o of options) {
            if (o.blocked || !o.target || o.command) continue;
            const u=axis(p,o.target);
            const away=u.x*cross.x+u.y*cross.y;
            if (seam && o.kind==='finish' && o.pressureCost<.55) {
              o.value+=1.1*seam;
            } else if (seam && o.kind==='move' && dist(o.target,H)<d-.42 &&
                room(mates,project(p,.16),.16)>1.08 && lane(p,o.target,defs,.18)>.76) {
              o.value+=.72*seam;
            } else if (o.kind==='pass' && o.to!==shown.to && away<.18 && o.receiveSpace>1.7 &&
                !o.canRecover && o.passLine>o.passLimit+.12 && o.riskLevel<=2) {
              o.value+=.21*t.passIQ;
            } else if (o.kind==='move' && ['clear','forward','angle'].includes(o.route) &&
                away<.32 && lane(p,o.target,defs,.18)>.77 && room(mates,o.target,.15)>1.12) {
              o.value+=.32*r.hnd;
            }
          }
        }
      }
      // 持球人已经有一步终结的角度，弱侧也有跑者时，优先在收步中让护筐人选边。
      // 不覆盖已经打穿的传线、原地背打、完全空篮或明确指令。
      if (view.lowPair && drive && !shown?.visible && !p.dead && !p.busy && !attack.trapped && !attack.pinched &&
          scalar(p,h)>1.5 && d>1.55 && view.lowPair.q.visible && !view.pick?.contact) {
        const self=options.find(o=>o.kind==='finish' && !o.blocked && o.pressureCost<.52);
        if (self && !options.some(o=>o.command || !o.blocked && o.kind==='pass' &&
            (o.alley || o.leadCut || o.receiveSpace>2.4 && dist(o.target,H)<2.3)))
          self.value+=.21+.28*p.play.drive+.29*dishSkill(t);
      }
      // 位移候选共用一次回追路线核对。已被封的续招不能靠惯性加分挤掉空侧推进或接应。
      let carrying=0;
      let clearStep=null;
      const exploitLane=afterCut?.live && !attack.trapped && !attack.pinched && !planting && !view.lowPair && p.stam>17;
      if (afterCut) for (const o of options) {
        if (o.blocked || o.command || !o.target || !(o.kind==='handle' ||
            o.kind==='move' && ['angle','forward','clear','sideline','arcSlide'].includes(o.route))) continue;
        if (view.pick && o.kind!=='handle' && !['forward','clear','angle'].includes(o.route)) continue;
        if (o.pick==='stepback' || o.kind!=='handle' && dist(o.target,H)>d+.52) continue;
        const space=afterCut.path(o.target,o.kind==='handle');
        const risk=clamp(((o.kind==='handle'?1.34:1.27)-space)/.52);
        if (!view.pick && o.kind==='move' && o.route!=='arcSlide' && !risk &&
            dist(o.target,H)<d-.48 && afterCut.signal>.35 && space>1.26) {
          // 同一路线既能保持领先又能避开回追时，保留下一步。不能拿过肩奖励去抵消贴身危险。
          const u=axis(p,o.target);
          const across=u.x*h.y-u.y*h.x;
          const sameSide=clamp(-Math.sign(afterCut.side)*across*1.8);
          const carry=clamp((scalar(p,u)+.5)/2.4);
          o.value+=sameSide*(.27+.38*p.play.drive)*clamp((space-1.22)/.5)*(.42+.58*carry);
        }
        if (o.kind==='move' && !view.pick && scalar(p,axis(p,o.target))>1.85 &&
            dist(o.target,H)<d-.42 && space>1.05 && afterCut.gap>1.14) {
          // 已沿空侧起速且身前仍有落脚点，不在追防人赶到时原地收成假投。
          carrying=Math.max(carrying,clamp((space-.98)/.29));
        }
        if (risk>0) {
          o.value-=risk*(o.kind==='handle' ? 1.06 : .87);
          if (space<.94) o.continueDrive=false;
        }
        // 先按原路线判断选出能沿用的空侧。避免为了少一次传球改变已经选对的脚步。
        if (exploitLane && o.value>.24 && o.kind==='move' && ['forward','clear','angle'].includes(o.route) &&
            o.sprint && space>1.26 && dist(o.target,H)<d-.72 && room(mates,o.target,.28)>1.16 &&
            scalar(p,axis(p,o.target))>-.45 && (!clearStep || o.value>clearStep.o.value))
          clearStep={o,space};
      }
      if (clearStep) {
        const {o,space}=clearStep;
        const gain=d-dist(o.target,H);
        const momentum=clamp(scalar(p,axis(p,o.target))/3.4);
        const free=clamp((space-1.12)/.32);
        const attackValue=.42+.4*free+.21*clamp((gain-.72)/.86)+.22*momentum+
          .38*p.play.drive+.16*r.hnd-.17*p.play.kick;
        // 只有普通转移或续招正在挤掉这一步时才比较。不能借弱传球把真正空切、急停或终结挤掉。
        const rivals=options.filter(a=>a!==o && !a.blocked && a.value>=o.value);
        const routine=a=>!a.command && (a.kind==='handle' || a.kind==='pass' &&
          !a.alley && !a.leadCut && !a.cut && !a.relief && !a.exchange &&
          (!a.target || dist(a.target,H)>2.9) && !(a.receiveSpace>2.65 && a.net>.72));
        // 已有足够余速时才放弃续招。只有普通转移在竞争时，起步也可直接走。
        if (attackValue>o.value && rivals.length && rivals.every(routine) &&
            (momentum>.37 || rivals.some(a=>a.kind==='pass'))) {
          o.value=attackValue;
          if (o.why==='向篮筐推进' || o.why==='从防守侧面找突破口')
            o.why='空侧有完整一步，顺势攻筐';
        }
      }
      if (carrying) for (const o of options)
        if (o.kind==='fake' && !o.command && !o.blocked) o.value-=.72*carrying;
      let win = options.reduce((best, o) => (!o.blocked && (!best || o.value > best.value) ? o : best), null);
      if (drive) win=driveChoice(view,mem,options,win,drive);
      // 同分的两侧突破口只在本次持球首次遇到时选一次，避免总往先枚举的一侧走。
      if (win.route === 'angle') {
        const other = options.find(o => o !== win && o.route === 'angle' && !o.blocked && o.value === win.value);
        if (other && (mem.flipAngle ??= view.random() < 0.5)) win = other;
      }

      // 外弹和短接应到位后仍记着同一落点，不因从跑动变成等球就当作一次新顺下。
      const settled = win.kind === 'wait' && (win.route === 'short' || win.route === 'pop' || win.route === 'low');
      if (win.kind === 'move' || win.kind === 'screen' || settled) {
        const old = mem.intent;
        const cont =
          old &&
          (old.kind === win.kind || old.kind === 'wait' || settled) &&
          old.route === win.route &&
          (win.kind === 'screen' ? old.mark === win.mark : dist(old.target, win.target) < 1.2);
        mem.intent = { ...win, start: cont ? old.start : f };
        if (win.route === 'ballScreen' && win.kind === 'move') {
          if (old?.route === win.route && old.forPlayer === win.forPlayer && old.from) mem.intent.from = old.from;
          else {
            const guard = nearest(defs.filter(q => q.id !== win.mark && q.age < 6 && dist(p,q)<3.2),p);
            const drop = !!guard && dist(guard,H) < d-1;
            mem.intent.from = { ...xy(p), drop, read:view.sample() };
          }
        }
      } else mem.intent = null;
      if (win.kind==='pass') mem.sentFrom=xy(p);
      const out = { kind: win.kind, why: win.why, options };
      if (own && mem.lift?.live?.frame===f) out.liveRead={...mem.lift.live,roll:mem.lift.roll};
      if (win.via) out.via = win.via;
      if (own && !p.busy) mem.calledShot=win.kind==='shot' && !!win.command;
      if (win.motion) out.motion = win.motion;
      if (win.kickChoice) out.kickChoice=win.kickChoice;
      if (win.route === 'showBall') mem.showBall = win.target;
      if (win.link?.regroup) mem.progress.regrouped=true;
      if (win.link?.high) mem.lastCall = f;
      if (win.route === 'offer' && win.link?.returnBall) mem.offered = true;
      if (win.kind === 'post') out.post = win.post;
      for (const k of ['target', 'to', 'mark', 'sprint', 'forPlayer', 'pass', 'alley', 'inStride', 'turnLead', 'wrap', 'route', 'link', 'exchange', 'gesture', 'dragStep', 'finishPick', 'command', 'stepProbe','floatExit'])
        if (win[k] !== undefined) out[k] = win[k];
      if (win.early) out.early = true;
      if (look) out.look = xy(look);
      return out;
    };
    if (p.moveToken != null && p.moveToken !== mem.lastMove) {
      mem.lastMove = p.moveToken;
      mem.handles++;
      mem.lastHandle = f;
      const mark = nearest(view.others.filter(q => q.tm !== p.tm && !q.age), p);
      mem.dribble = { ...p.dribble, x:p.x, y:p.y, mark:mark && { id:mark.id, ...point(mark) } };
    }
    // 只记本次持球亲历的掩护和交接。站定、挡到人、开始顺下可以在运招期间发生。
    if (own && view.pick?.h === p.id && (view.pick.contact || view.pick.exchange || view.pick.roll)) {
      const pick = view.pick;
      if (mem.screen?.s !== pick.s || mem.screen.at !== pick.at)
        mem.screen = { s: pick.s, mark: pick.mark, at: pick.at, start: f, d };
      if (pick.roll) mem.screen.split ??= f;
      if (pick.contact && mem.screen.hit == null) {
        mem.screen.hit = f;
        // 刚制造的窗口从实际接触起算，不能把等队友站定的时间算成持球人突破受阻。
        mem.progress = { d, f };
      }
    }
    if (mem.low && p.postStep) mem.low.moved = true;
    const paintProbe = mem.feint?.paint;
    if (paintProbe && p.busy === 'fake' && !paintProbe.seen) {
      // 松键真正收成假投才计数，候选、按下投篮和收势的后续帧都不算。
      paintProbe.count++;
      paintProbe.seen = true;
    }
    const {mates,defs}=knownPlayers(view);
    // 领防、补防和接应从同一份观察形成。运招和收步期间继续读场，能否换动作由执行窗口决定。
    const attack = own && readAttack(view, mem, defs, mates, h, d);
    const afterCut=own && exitLane(view,mem,defs,mates);
    if (own && !view.command && !view.manualWall && !view.plannedFake && !p.post &&
        clock>2.2 && d<5.45 && (!p.busy || p.busy==='layup' || p.chain))
      view.lowPair=rimPartner(p,mates,defs,dishSkill(t));
    const freeRim = own && d<2.65 && !attack.front.length && attack.crowd.length<2;
    view.relief = own && clock>2.2 && !freeRim && !view.command && !view.manualWall ? p.fatigue : 0;
    const looking = view.relief>.6;
    // 低拍、转身或受撞可能让计划中的送球动作根本没有做出来。只把实际展示交给后续判断。
    const lastShow=mem.presented;
    if (own && lastShow && p.shown>.25 && f-lastShow.at<24) lastShow.visible=true;
    // 此前高位递手已经过去，进入收步时可根据新站位再试探一次。
    function present(out,steps) {
      if (view.showBusy || p.post || p.dead && !steps || freeRim || view.command || view.manualWall ||
          clock<=2.2 || view.plannedFake || out.command) return;
      const give=out.route==='offer', pick=out.route==='showPick', lift=out.kind==='finish';
      const drive=d<5.45 && (lift || steps || speed(p)>1.5 && scalar(p,h)>1.05 ||
        d<3.75 && out.target && scalar(p,h)>.1 && dist(out.target,H)<d-.42);
      const downhill=drive && (steps || lift);
      // 侧翼有真接应时，最后一拍运球已经可以领着队友向前送肩。
      const craft=dishSkill(p.t);
      const pair=view.lowPair;
      const approach=drive && !downhill && d<4+.95*craft;

      // 活运外送同时需要控球和看人。两项都不够时，先护稳这一拍，再在双手合球时读传线。
      // 已决定吸引单补再分球时，保持对原接应人的观察，收步后再统一读防。
      if (approach && (r.hnd+.24*craft<.52 || mem.drawRead && f<=mem.drawRead.until)) return;
      const rim=downhill || approach;
      const probe=out.route==='angle' && speed(p)>1.35 && d<6.8;
      if (!(drive || give || pick || probe)) return;
      if ((lastShow || mem.glance) && !(rim && (!lastShow || !lastShow.visible ||
          !lastShow.drive && downhill))) return;
      // 两肩并排的协防可以兼顾接应侧，身后追来的人没有挡在攻筐路上。
      const g=pair?.wall || nearest(defs.filter(g=>g.visible && g.stun<.08 &&
        (dist(g,H)<d+.22 || rim && (g.x-p.x)*h.x+(g.y-p.y)*h.y>-.65 &&
          (dist(project(g,.19),H)<d+.58 || dist(g,p)<1.78))),p);
      if (!g || dist(g,p)>(drive?3.1:2.72) || !drive && (dist(g,p)<1 || clock<3.2)) return;
      // 防守人本身能扑到传线上才有两难。另一名守将已经卡住接应人时，不能再靠假传调走领防。
      const help=rim ? defs.filter(m=>m!==g) : defs;
      const exits=mates.filter(q=>{
        if (!(q.visible || rim && q.age<=10+19*craft) || !q.ready ||
            q.id===view.planted || q.id===view.requested || dist(p,q)<(drive?1.05:give?1.4:2.1) ||
            dist(p,q)>8.6 || dist(q,H)>8.25 ||
            Math.abs(h.x*(q.y-p.y)-h.y*(q.x-p.x))<(rim?.32:.39)*dist(p,q)) return false;
        if (give && (q.id!==out.link?.mate || dist(q,p)>=3.25)) return false;
        if (!rim) return (give || room(defs,q,.14)>(drive?1.18:1.55)) && lane(p,q,defs,.16)>(drive?.47:.58);
        const at=project(q,.18);
        const space=room(help,at,.18);
        // 正在跑出防守人外肩的接应者，手递手点和顺下点都按到球时的净空读。
        return space>.91-.15*craft && dist(project(g,.18),at)>.64 &&
          (lane(p,at,help,.19)>.32 || space>1.55 && lane(p,q,help,.14)>.53) &&
          (dist(p,g)>1.42 || lane(p,q,[g],.13)>.4);
      });
      // 同时看到两个出口时，优先朝防守人的外肩送球，避免让他横穿自己的上篮路线。
      const rank=q=>{
        const side=h.x*(q.y-p.y)-h.y*(q.x-p.x);
        const across=approach && p.hand*wrap(Math.atan2(q.y-p.y,q.x-p.x)-p.torso)>1;
        const guard=h.x*(g.y-p.y)-h.y*(g.x-p.x);
        const lateral=h.x*g.vy-h.y*g.vx;
        const foot=p.gathering?.foot || H, cut=h.x*(foot.y-p.y)-h.y*(foot.x-p.x);
        return dist(q,H)+(rim ? 2.5*across+4*(side*(guard+.19*lateral-cut)<-.32)-
          .64*room(defs,q,.14)-.85*clamp(Math.sign(side)*lateral,-3,2) : 0);
      };
      const flash=pair && rim && pair.q.id!==view.planted && pair.q.id!==view.requested &&
        dist(pair.q,p)>1.35 && lane(p,project(pair.q,.16),help,.18)>.46;
      const q=flash ? pair.q : exits.sort((a,b)=>rank(a)-rank(b))[0];
      if (!q || !rim && drive && dist(p,g)<1.46 && lane(p,q,[g],.13)<.46) return;
      const inside=drive && dist(q,H)<4.5;
      if (!inside && !rim && !(give || pick || probe)) return;
      const chance=inside || rim ? .14+.24*t.passIQ+.22*r.hnd+.16*p.play.create+.09*inside+.11*p.play.drive+.4*craft+.08*downhill :
        (give?.42:pick?.12:.015)+.2*p.play.create+.14*t.passIQ;
      const sell=pair?.q===q && rim && !approach;
      // 真正在切入而球还在低拍时先看跑者，到收步再亮球，避免同一次试探在外线就被读完。
      if (flash && approach && scalar(q,axis(q,H))>1.8 && dist(p,g)>1.75 && d>3.7) {
        out.look=xy(q);
        return;
      }
      if (sell && pair.wall.flight>.12) return;
      const intent=sell ? Math.min(chance,.56+.24*p.play.drive+.19*craft) : chance;
      if ((mem.passRoll*137)%1>=intent) return;
      mem.presented={at:f,to:q.id,mark:g.id,from:xy(g),point:xy(q),drive:downhill,
        guards:defs.filter(m=>m.visible && dist(m,p)<3.6 && dist(m,H)<d+.35).map(m=>({id:m.id,...point(m)}))};
      out.offerBall={...(flash ? project(q,.13) : xy(q)),high:dist(q,H)<3 && q.r.dunk>.72,approach,
        runner:flash && scalar(q,axis(q,H))>1.45 ? q.id : null};
      // 善传者在最后一拍先扫一眼，无需等低拍回手。防守仍只对已经亮出来的球抢线。
      if (sell || rim && craft>.45) out.look=xy(q);
    }
    // 护球间回了一点体力，仍先走位找角度，避免刚跨过门槛就把体力花在下一招上。
    const saveHandle = looking || view.relief>0 && f<mem.outletUntil;
    // 运球未回手、硬直和站稳后都能转头。记忆只能引导视线，不能据此出球。
    function outletLook() {
      let receiver, best = -Infinity;
      for (const q of mates) {
        if (looking && (q.fatigued || !q.ready)) continue;
        const target = project(q, .18);
        const line = lane(p, target, defs, .28);
        if (line < .5 && speed(q) < 1) continue;
        const score = .52*clamp(line/1.15) + .28*clamp(room(defs,target,.18)/1.8) -
          .065*dist(p,target) - .008*q.age;
        if (score > best) { receiver = q; best = score; }
      }
      return receiver || (looking && mates.length<2 && {x:-p.x*.45,y:9.2});
    }
    // 横向换手后准备急停，视线从对手身上回到篮筐。仍然要等真的看清才能起投。
    const squareUp = own && p.dribble && d>5.85 && d<8.2 && !view.pick && !view.link && !view.command &&
      !looking && !attack.trapped && createArc(p)>.26 && clock>3;
    if (squareUp) mem.focus=xy(H);
    if (looking && (p.dribble || p.busy==='stun')) mem.focus=outletLook() || H;
    if (own && p.busy==='shot' && !mem.lift?.before) {
      const lift=mem.lift ??= {entry:attack.wall.map(q=>q.id)};
      lift.onCatch=p.receiving;
      lift.before=defs.filter(q=>q.visible).map(q=>({id:q.id,x:q.x,y:q.y,gap:dist(q,p)}));
      lift.mark=nearest(lift.before,p)?.id;
      lift.spaces=mates.filter(q=>q.visible).map(q=>({id:q.id,space:room(defs,q),depth:dist(q,H)}));
    }
    if (own && p.busy==='shot' && (d>=4.15 || !mates.some(q=>q.visible && q.ready && dist(q,H)<3.2)) && !mem.calledShot && !view.plannedFake && room(defs,p,.18)<2.65)
      mem.focus=outletLook() || H;
    if (own && !p.busy) {
      if (d>=5) mem.kickRead=mem.drawRead=null;
      mem.lift = {entry:attack.wall.map(q=>q.id)};
    }
    // 双脚落地后先能传球，稍后才能再起。把这段有限的等待与当下外传一起比较。
    if (p.boardWait && clock > p.boardWait + view.physics.layTime && d < 1.8 && !attack.trapped) {
      const threats = defs.filter(q => q.age < 9 && q.stun < p.boardWait &&
        Math.min(dist(q,p),dist(project(q,p.boardWait),p)) < 2.1);
      const mark = threats[0];
      if (!mark || (threats.length === 1 && p.h > mark.h + .08 && r.str > mark.r.str + .08)) {
        add('wait', .74 + .46*Math.max(r.sdunk,r.lay) + .16*r.str, '护住前场篮板，等落稳再起', {route:'board'});
      }
    }
    const keep = own && (p.gathering || p.dribble) ? actionRead(view,mem,attack,mates,defs,add) : null;
    if (own && p.dribble?.float && !view.command && !view.manualWall) {
      readFloat(view,mem,defs,mates,h,d,keep,add);
      const out=finish(H);
      if (out.floatExit?.pick==='drive') {
        const {x,y}=out.floatExit;
        if (mem.dribble) Object.assign(mem.dribble,{dx:x,dy:y,side:Math.sign(x)});
        mem.run={x,y,until:f+9};
      }
      return out;
    }
    const aroundBlock = paintProbe && d>=2.15 && d<2.75 &&
      defs.some(q=>q.id===mem.feint.mark && q.visible && (q.z>.08 || p.foot.stepFake && Math.abs((q.x-p.x)*h.y-(q.y-p.y)*h.x)>.55));
    if (p.busy && (!p.foot?.pivot || paintProbe && !aroundBlock) && !p.chain) {
      if (own && p.busy==='stun' && p.canPass && !view.command && !view.manualWall) {
        // 身体接触后的传球专用窗口。只比较护球与当前可安全送达的接应，不能解锁投篮或运球。
        mem.focus=outletLook() || H;
        for (const q of mates) {
          if (!q.visible || !q.ready || q.id===view.requested || q.id===view.planted) continue;
          for (const line of deliveries(view,q,defs)) {
            if (line.blocked || line.alley || line.canRecover || line.riskLevel>2 || line.receiveSpace<1.45 ||
                line.passLine<=line.passLimit+.09 || clock<=line.arrival+.68) continue;
            // 受撞允许出球不等于立即回传。快恢复而未被合围时，比较原接应人的实际下一拍。
            const value=line.value-.12*line.arrival-relayCost(p,q,line,attack,clock)*clamp((.4-p.stun)/.22);
            add('pass',value,'受撞时趁传线安全分球',{...line,value,why:'受撞时趁传线安全分球',route:'brace'});
          }
        }
        add('wait',.68-.25*clamp(p.stun/.4)-.13*attack.collapse,'护球等恢复');
        return finish(mem.focus);
      }
      if (p.gathering && !view.plannedFake) {
        // 余光里刚刚启动的队友值得转头再看，只有重新看清才允许出球。
        const outlet=mates.find(q=>q.age<10 && (scalar(q,axis(H,q))>2.1 && q.r.three>=.67 ||
          q.ready && q.r.three>=.69 && scalar(q,axis(p,q))>1.35 && dist(q,p)<3.6 &&
          q.x*p.x>0 && dist(q,H)>d && attack.wall.length && scalar(q,axis(H,q))>1 ||
          weakSide(p,q,defs)));
        if (!p.gathering.pull && (attack.front.length || attack.contest.pressure>.15 || attack.crowd.length)) {
          const wing = view.lowPair?.q || outlet || mates.filter(q=>q.ready && dist(q,H)>d+.86 && dist(q,H)<8.2)
            .sort((a,b)=>room(defs,b)-room(defs,a))[0];
          // 两步冲筐引来侧后追兵时，视线留在篮筐和另一肩之间，保留正面的晚补防和另一侧底角。
          const pursuit=!attack.wall.length && !attack.contest.pressure && !p.gathering.late &&
            nearest(attack.crowd.filter(g=>g.visible && dist(g,H)>d),p);
          const across=pursuit && (pursuit.x-p.x)*h.y-(pursuit.y-p.y)*h.x;
          if (Math.abs(across)>.42) mem.focus=offset(p,h,1,.62*Math.sign(across));
          else if (wing) mem.focus=project(wing,.16);
          else if (!p.gathering.late && attack.driving && !mates.length && t.vision>.42) {
            // 失去队友踪迹时，先看空侧。视野转到以后才会评估接应人和沿途防守。
            const guard=nearest(defs,p);
            const side=guard && Math.abs(guard.x-p.x)>.2 ? Math.sign(p.x-guard.x) : Math.sign(p.x) || 1;
            mem.focus={x:side*6.6,y:8.5};
          }
        }
      }
      // 把已经腾出的上篮空间与原来的改传候选同拍比较。护筐人扑回或轮转到位，立即复读。
      const opening=own && p.busy==='layup' && !p.gathering?.pull && lastShow?.visible &&
        f-lastShow.at<43 && !view.command ? soldLane(p,lastShow,defs,attack) : 0;
      add('wait',(keep ?? 1)+opening,opening ? '防守抢向接应侧，沿让出的路线完成上篮' : '当前动作尚未结束');
      const out=finish(mem.focus || H);
      if (own && out.kind==='wait' && p.busy==='layup' && mem.lift?.pocket && !view.command)
        out.pocket=true;
      if (own && out.kind==='wait' && p.gathering?.left>(view.lowPair?.q.visible ? .115 : .155) && !p.gathering.pull)
        present(out,true);
      return out;
    }
    // 实际动作进入可衔接期才比较续招。领防跟不上或队友已空切时，留给进攻人完成动作。
    if (p.chain && p.hasBall) {
      const guard = nearest(defs, p);
      // 球尚未回手时，看到接应人也会缓下续招。能出球时和已读到的传球一起竞争。
      const outlet = mates.some(q => q.visible && (dist(q,H) < 2.45 && room(defs,q) > 1.85 ||
        p.lastFrom != null && q.ready && q.r.three >= .73 && view.physics.isThree(q.x,q.y) && dist(q,H) < 7.7 &&
        room(defs,q) > 2.26 && room(defs,q,.3) > 1.82 && lane(p,q,defs,.36) > .87));
      const threat = guard && guard.visible && dist(p, guard) < 2.28 && dist(guard, H) < d - 0.15;
      const enough = !saveHandle && clock > 2.4 && d > 3.65 && p.stam > 26 && r.hnd > 0.69 && defs.filter((q) => dist(q, p) < 1.78).length < 2;
      const rush = threat && scalar(guard, axis(guard, p)) > 2.25 && dist(guard, p) > 1.38;
      const ahead = project(p, 0.035);
      const side = threat && (guard.x - ahead.x + guard.vx * 0.14) * h.y - (guard.y - ahead.y + guard.vy * 0.14) * h.x;
      // 冲筐型斜向变向后，优先完成跨步发力，避免脚还没落就拉回。
      const turning =
        mem.onCatch && mem.handles === 1 && p.style === 'slash' && (mem.dribble.mv === 'cross' || mem.dribble.mv === 'inout');
      const blocked = threat && Math.abs(side) < (turning ? 0.48 : 1.23) && !rush;
      // 观察这一拍中领防真实的重心变化。被封在同一肩可以反向，也可以顺着急停回扑的空侧继续加速。
      const last = mem.dribble, seen = last.mark;
      const stride = dist(p, last), gap = threat && dist(p, guard);
      const touch = clamp((r.hnd - 0.69) / 0.17);
      const committed = blocked && seen && seen.id === guard.id && stride > 0.36 &&
        (dist(guard, seen) > 0.18 || Math.abs(guard.vx - seen.vx) > 1.1 || gap < 1.22);
      const riding = committed && gap < 1.16 + 0.48 * touch && stride > 0.48 &&
        (Math.abs(guard.vx) > 0.92 || dist(guard, seen) > 0.32);
      const chase = committed && guard.vx * last.side > 1.26 && stride > 0.66;
      // 连招只决定是否交还下一拍。回手后仍要重新比较投、传、突。
      const pause=enough && committed && !view.command && !outlet && !view.pick && d>3.8 && d<p.range &&
        gap>1.9 && wrongFoot(p,guard,h)>.38 && jumpTouch(r,view.physics.isThree(p.x,p.y))>.72 &&
        shotWindow(view,defs,project(p,.062),gap).releaseGap>1.08;
      const next = enough && committed && !pause && !outlet && last.mv !== 'stepback' &&
        (last.variant !== 'hang' || chase) && changePace(view, mem, guard, defs, mates, carryDir, afterCut);
      add('wait', keep ?? .68, pause ? '防守人正在收脚，回手再读出手空间' : outlet ? '队友摆脱，完成当前招式' : blocked ? '当前招式收稳' : '已摆脱追防，保留速度');
      const counter = next && (next.counter || next.pick === 'stepback' || next.turn && next.opening > 0.42);
      const urgent = counter && (gap < 1.21 || chase && (next.counter || stride > 0.95) ||
        next.turn && next.opening > 0.66 && next.pick !== 'stepback' && last.variant !== 'hang');
      // 挂球要做出刹停和再启动。防守已经落在外肩，直接冲空道，不接同侧运招。
      const follow = next && riding && last.variant !== 'hang' &&
        (counter || next.opening > 0.48 && dist(next.target, H) < d - 0.28 ||
          next.pick === 'hesi' && next.opening > 0.72 && gap < 1.32);
      if ((urgent || follow) && next.pick !== last.mv) {
        const utility =
          0.42 +
          0.5 * r.hnd +
          0.1 * (p.style === 'chain') +
          0.05 * (p.style === 'slash') +
          0.05 * clamp(next.score) -
          0.16 * clamp((32 - (f - mem.lastHandle)) / 32) * (1 - touch);
        add('handle', utility, next.why, next);
      }
      return finish(looking || squareUp ? mem.focus : guard || mem.focus || H);
    }
    if (p.foot?.pivot) {
      const mark = defs.find((q) => q.id === mem.feint?.mark);
      // 虚点收脚后只读取现在的肩线和补防。原来的方向一旦被封，仍可换侧或收住。
      const step = mark && clock > 1.5 && stepLane(view, mates, defs, mark);
      const closing = mark && scalar(mark,axis(mark,p));
      // 迎面有人且脚下通道还没打开时，让举球做完整。防守先离地或扑偏就直接过肩。
      const reading = mark?.visible && mark.z<.05 && mark.stun<=0 && !paintProbe &&
        canStepInside(p.foot,d) && p.foot.elapsed<.2 && dist(p,mark)<1.86 && closing>-.6 &&
        !step?.slipping && (!step?.scoop || dist(p,mark)>p.foot.radius+.15) &&
        Math.abs((mark.x-p.x)*h.y-(mark.y-p.y)*h.x)<.86 && (mark.x-p.x)*h.x+(mark.y-p.y)*h.y>.28;
      if (!reading && step && (!paintProbe || step.scoop)) {
        const why = step.along > 0 ? (p.foot.stepFake ? '收回虚步，向筐过肩' : '守将让出正面，向筐跨步') : step.along < 0 ? '正面封堵，后撤拉开' : '绕向空侧，避开封盖';
        add('upstep', 0.9, why, {target:step.target, mark:step.mark, route:step.wide?'wideStep':step.arc?'arcStep':undefined});
      }
      add('wait', 0.5, '收住假投，等下一个出球窗口');
      return finish(mark || mem.focus || H);
    }
    const old = mem.intent,
      elapsed = old ? (f - old.start) / 60 : Infinity;
    const urgency = clock > 0 && clock < 2;
    const bonus = (depth) =>
      signal === 'paint' ? clamp((4.7 - depth) / 2.6) * 0.065 : signal === 'iso' && view.lead && own ? 0.085 : 0;
    const trust = clamp((defs.reduce((sum, q) => sum + q.certainty, 0) - 1) / 2);
    const hold = (target, route) =>
      old && old.kind === 'move' && old.route === route && dist(target, old.target) < 1.2 && elapsed < 0.65 ? 0.09 : 0;
    // 倒地者仍在视野中，也会占据身体空间。只有来得及起身的人能压缩本次出手窗口。
    const guards = own && defs.some(q=>q.down) ? defs.filter(q=>!q.down || q.stun-q.age/60 < shotLead(p)) : defs;
    const gap = room(guards, p);
    const forward = p.dead ? p : project(p, 0.062);
    const gapShot = Math.min(gap, room(guards, forward, 0.12 + 0.15 * iq));
    const outsideArc = view.physics.isThree(p.x, p.y);
    const shotSkill = jumpTouch(r, outsideArc);
    const fresh = mates.filter((q) => q.visible);
    const around = nearest(defs, p);
    const explosive = Math.max(r.lay, r.dunk);
    // 突破强不等于不能在外线接球。有人扑防时也能从侧翼接球启动。
    const handler = creator(r);
    const shooter = r.three >= 0.73 && (r.three + 0.06 >= explosive || handler > 0.55);
    const strength = 0.57 * r.str + 0.2 * r.oreb + 0.23 * (r.post || 0);
    if (own) {
      // 真人叫球、叫投、站定掩护只提供合法候选。已起手的动作仍按同一套规则完成。
      const action = view.command;
      if (action && (action.kind === 'shot' ? p.canShoot : action.kind !== 'pass' || p.canPass)) {
        if (action.pass && action.pass !== 'alley') {
          // 站位能传不代表提前量能穿过防线。用同一个接球点判断拦截和执行传球。
          const mate = fresh.find((q) => q.id === action.to);
          const line = mate && deliveries(view, mate, defs, action.pass)[0];
          if (line) add('pass', action.value, action.why, { ...action, target: line.target, command: true }, line.blocked);
        } else {
          const covered = action.pass === 'alley' && rimGuarded(defs, action.target);
          add(action.kind, action.value, action.why, { ...action, command: true }, covered ? '护筐人仍在空接点' : '');
        }
      }
      // 真人松开 B 后，别迎着刚放开的掩护人换手。受压且两人还挤在一起时先从外肩让出顺下路线。
      const partner = view.released != null && mates.find(q => q.id === view.released && q.age < 8);
      const separate = partner && d > 4 && !p.dead && !urgency && gap < 1.9 && dist(p, partner) < 1.8;
      if (separate) {
        const side = Math.sign(h.y * (p.x - partner.x) - h.x * (p.y - partner.y)) || 1;
        const target = offset(p, h, -.5, -side * 1.1);
        if (dist(target, partner) > dist(p, partner) && room(defs, target, 0.18) > 0.9)
          add('move', 1.1, '给顺下队友让出切入路线', { route: 'spaceRoll', target });
      }
      // 原地回传时留意同一名防守人的回扑。实挡后外弹、跑到新位置接球不沿用旧站位。
      view.returnSpot = p.receiving && p.returns && !mem.spacingCatch && !p.dead &&
        mem.sentFrom && dist(p,mem.sentFrom)<1.1;
      const directWindow = shotWindow(view, defs, forward, gapShot);
      const { releaseTime, releaseGap, frontGap, likelyGap, crowded, checked, displaced, closeRisk, doubled } = directWindow;
      const arcFit = arcPreference(p);
      const arcCraft = createArc(p);
      const flareFit = arcFit*p.play.spot*clamp((p.play.spot-p.play.drive)/.63)*clamp((.9-p.play.create)/.42);
      const shotValue = rangeValue(r, d, likelyGap, outsideArc);
      const selfRoom = Math.min(releaseGap,frontGap);
      const selfThreat = shotThreat(r,d,outsideArc,selfRoom,view.physics.contestRange);
      // 连续换目标不清零，只有真正缩短到篮筐的距离才算推进。
      if (mem.progress.d - d >= 0.65) mem.progress = { d, f };
      // 持球人被挤到边线，直冲场内会再次撞向同一名守将。先沿边运开，再用原有投传比较。
      if (Math.abs(p.x)>6.95 && gap<1.18 && !p.dead && !p.post && !p.stepped && !urgency &&
          !view.command && !view.pick && !view.link && !action && p.stam>12) {
        const inside=Math.sign(p.x);
        for (const sign of [-1,1]) {
          const target={x:p.x-.13*inside,y:p.y+1.85*sign};
          if (target.y<.62 || target.y>13.5 || room(mates,target,.25)<1.28 ||
              lane(p,target,defs,.29,0)<.62 || room(defs,target,.27)<1.25) continue;
          add('move',.89+.13*clamp(room(defs,target,.27)-1.18),'沿边线运开，绕过贴防再读场',
            {route:'edgeEscape',target,sprint:true});
        }
      }
      const stalled = clamp(((f - mem.progress.f) / 60 - 0.74) / 0.78);
      // 在同一防守人面前长期没有推进，原路线不能靠不断刷新落点维持高分。
      const stuck = clamp(((f - mem.progress.f) / 60 - 1.2) / 1.05);
      const retreat = clamp((d - mem.progress.d - 0.15) / 1.15);
      const rush = clock > 0 && clock <= 0.85;
      const scan = !checked && !urgency && d > 2.65 && !p.dead;
      // 接球时站稳只说明准备好了。离手前可能被封时，接投和定点奖励共用同一上限。
      const prepared = Math.max(clamp((0.57 - releaseTime) / 0.1), clamp((releaseGap - 1.2) / 0.6),
        clamp((gap - 2.14) / 0.33) * clamp((gapShot - 1.35) / 0.38));
      const catchWindow = Math.min(prepared, 1 - closeRisk, view.returnSpot ? clamp((frontGap-1.1)/.75) : 1);
      const readyCatch =
        checked &&
        p.receiving &&
        view.physics.catchShot &&
        p.catchLead > 0 &&
        d > 3.6 &&
        d <= Math.min(7.64, p.range) &&
        speed(p) < 2.45 &&
        shotSkill >= 0.75 &&
        !crowded &&
        gap > 2.12 &&
        gapShot > 1.52 &&
        likelyGap > 0.64 && catchWindow > 0;
      const smothered = !urgency && d > 2.65 && (crowded || (view.returnSpot && frontGap<1.55) || (likelyGap < 0.85 && !readyCatch));
      const open = likelyGap > 1.95;
      const screen = mem.screen;
      const paired = screen && f - (screen.hit ?? screen.start) < 96 && d < screen.d + 0.95;
      // 只记自己观察过的挡点和跑动。递手后要先过肩拉开距离，避免刚拿球就原地递回。
      const partnerRead = paired && mates.find(q=>q.id===screen.s);
      if (partnerRead?.visible && !screen.spot) screen.spot = xy(partnerRead);
      const split = paired && screen.split != null && f-screen.split<72;
      if (split && f === screen.split) screen.screenPinned = gap < .9 && speed(p) < .75;
      // 挡点还挤着两人时，先从防守人身侧运开。能否回传只看下一拍真实跑出来的距离。
      const outside = split && partnerRead?.visible && partnerRead.ready && dist(partnerRead,H)>4.1 && partnerRead.r.three>=.73;
      const spreading = outside && scalar(partnerRead,axis(H,partnerRead))>1.1;
      const screenPinned = outside && screen.screenPinned && f-screen.split<21 && scalar(partnerRead,axis(partnerRead,H))<1.15;
      if ((spreading || screenPinned) && !p.dead && !urgency && !open && gap<1.55 && d>4.8 && dist(p,partnerRead)<2.7) {
        const away = axis(partnerRead,p);
        const spot = screenPinned ? offset(p,h,-1.1,Math.sign(away.x*h.y-away.y*h.x)*1.2) : offset(p,away,1.55);
        if (dist(spot,H)<8.4 && room(defs,spot,.2)>1.16 && room(mates,spot,.2)>1.1 &&
            lane(p,spot,defs,.26)>.68 && lane(spot,project(partnerRead,.21),defs,.25)>.76)
          add('move', .66+.19*t.passIQ, '拉开挡点，寻找传球角度', {route:'separate',target:spot});
      }
      const fromAction = !!(paired || p.exchange);
      const madeSpace = mem.handles && f - mem.lastHandle < 62;
      // 真实跨步落地后，盯防人需要转身再追。与站定收球被贴住区分，仍检查扑防和另一侧补位。
      const stepRoom =
        p.stepped && checked && !crowded && likelyGap > 0.72 && d <= Math.min(p.range, outsideArc ? 7.08 : 6.75)
          ? Math.max(
              gap > 2.18 && gapShot > 1.78 ? clamp((releaseGap - 0.68) / 0.64) * clamp((gapShot - 1.26) / 0.92) : 0,
              displaced * clamp((likelyGap - 0.81) / 0.48)
            ) *
            clamp((shotSkill - 0.62) / 0.21) *
            (0.62 + 0.38 * p.foot.quality)
          : 0;
      const behind = !!around && (around.x - p.x) * h.x + (around.y - p.y) * h.y < -0.1;
      // 按接球起点和剩余防线决定是否应把发起权交还外线。主防落后但仍有人守筐时也需要找人。
      // 起步就已过肩、顺下短接、点名战术与临近到时保留原选择。接应没跑到不等于出现突破口。
      const toRim = lane(p,H,defs,.24);
      // 清球转身时看不见篮下，先看接应和正面，不把半片视野当作全场空篮。
      const runway = checked && toRim>1.35 && defs.length && !defs.some(q=>q.age<9 && q.stun<.1 && q.screened<.1 &&
        dist(q,H)<d-.22 && (dist(q,H)<3.3 || Math.abs((q.x-p.x)*h.y-(q.y-p.y)*h.x)<1.96));
      if (runway) mem.runwayAt=f;
      const attacking = (attack.beat || f-mem.runwayAt < 12) && mem.startDepth-d>1.2 && scalar(p,h)>2 && toRim>1.04;
      // 短顺下接球保留第一拍攻筐。主动退运换角度时要能接上斜突，仍未推进再找后卫发起。
      const highReset = mem.startDepth>=4.85+2.3*p.play.create ||
        (d>=4.85 && retreat>0 && age>.45 && (!mem.progress.reset || stalled>0));
      const returnRole = relayRole(view,p) && highReset && d > 3.8 && clock > 3 &&
        !p.dead && !runway && !attacking && !p.exchange && !view.manualWall && !view.pick?.exchange;
      // 收脚可能踩线，不能借另一侧的高分出手。实际分值仍由引擎按起跳脚判定。
      const plant = !p.dead && speed(p) > 0 ? project(p,.085) : p;
      const plantArc = view.physics.isThree(plant.x,plant.y);
      const weakSpot = !canJumpShoot(shotSkill) || !canJumpShoot(jumpTouch(r, plantArc));
      const resetRole = returnRole ? p.support * clamp((d-3.8)/.96) * clamp((clock-3)/2) : 0;
      // 看到合围后，共用停球接应。补防减速或转头找人时若正面仍被封，保留这次判断直到出现投篮窗口。
      const closed = crowded || (likelyGap < 1.25 && stepRoom < .24);
      if (p.dead) mem.gather.sealed = doubled || (mem.gather.sealed && closed);
      view.closedShot = p.dead && mem.gather.sealed;
      const pinned = p.dead && (smothered || view.closedShot && !urgency);
      // 跨到篮下仍被贴住时也允许收脚找人，避免挑篮被堵后直接改为强投。
      // 合法的挑篮照常参与选择，找人仍受收球等待上限、剩余时间约束。
      const stepCovered = p.stepped && !urgency && d<2 && closed && gap<1.35 && likelyGap<.9;
      // 近筐收死后同样要找接应，已有合法篮下终结、读秒则直接进入原比较。
      const jammedCatch = p.dead && !urgency && d>1.2 && d<2.65 &&
        gap<1.25 && frontGap<.65 && crowded && !p.canPower && likelyGap<.9 &&
        (p.stepped || releaseTime>.55 || !canJumpShoot(r.mid));
      const needsOutlet = jammedCatch || view.closedShot || stepCovered || p.dead && d >= 2.65 && (closed || !checked || d > p.range || weakSpot);
      const held = p.dead ? (f - mem.gather.start) / 60 : 0;
      const waitValue = .36 - .2*clamp(held);
      // 底线受困时给接应人一次换角度的时间，不能按每次重新看见队友重置。
      const cornerHold = needsOutlet && !p.stepped && deepSide(p) && (crowded || likelyGap < 1.25);
      const patience = 0.82 + 0.52 * t.passIQ + 0.32 * clamp(1.05 - likelyGap) + (cornerHold ? .9 : 0);
      const canWait = needsOutlet && clock > releaseTime + .8;
      const timeToPass = clock > releaseTime + 0.6;
      const margin = clamp((likelyGap - 1.94) / 0.67) * clamp((shotSkill - 0.52) / 0.26);
      // 点名挡拆与自动挡拆只走同一个呼叫，队友还没进入视野时先转头看。
      const link = view.link;
      const rollMan =
        signal === 'pick' && !returnRole && !p.dead && !urgency && age < 1.48 && !view.pick && mates.find((q) => q.id === view.screener);
      const nearPick =
        around &&
        fresh.find(
          (q) =>
            dist(q, p) < 3.65 &&
            dist(q, around) < 2.95 &&
            (dist(q, around) < 1.78 || scalar(q, axis(q, around)) > 1.15) &&
            q.r.str > 0.58
        );
      if (
        !link &&
        !view.manualWall &&
        !view.pick &&
        !paired &&
        signal !== 'iso' &&
        signal !== 'paint' &&
        signal !== 'pick' &&
        nearPick &&
        !returnRole &&
        !mem.pick &&
        gap < 1.83 &&
        d > 4 &&
        age < 1.25 &&
        !p.dead
      ) {
        const side = Math.sign(h.x * (nearPick.y - p.y) - h.y * (nearPick.x - p.x));
        if (side) mem.pick = { id: nearPick.id, side, start: f };
      }
      if (view.manualWall || signal === 'pick' || signal === 'iso' || signal === 'paint') mem.pick = null;
      const pick = mem.pick,
        using = pick && mates.find((q) => q.id === pick.id && q.age <= 8);
      const phase = using ? (f - pick.start) / 60 : Infinity;
      const following =
        using && phase < 0.82 && gap < 2.1 && !urgency && !p.dead && d > 4 && dist(using, p) < 3.9 && using.y - p.y > -0.45;
      // 留在掩护上的追兵仍会挡住传球线，却不能同时算成第二名上抢者。
      const { crowd } = attack;
      const pressured = crowd.length > 1;
      const lowTrap = attack.trapped && !urgency;
      mem.trap = lowTrap;
      const extra = lowTrap && crowd.slice().sort((a, b) => (a.x - b.x) * h.x + (a.y - b.y) * h.y)[0];
      const shade = extra ? Math.sign(extra.x - p.x) || 1 : 0;
      const outlet = extra && safe(p.x - 4.5 * shade, p.y - 2.8);
      const shotEdge =
        clamp((shotSkill - explosive) * 0.95 + Math.max(0, shotSkill - 0.88) * 0.5, 0, 0.16) * clamp((likelyGap - 1.1) / 0.48);
      // 接球直投以此刻观察到的距离为起点。给确定能快速起球的射手计入接球窗口，
      // 扑防很近、人在远射程外或来不及收稳时仍应让出这一拍。
      const skillEdge = clamp((shotSkill - 0.69) / 0.25);
      const catchRoom = clamp((gap - view.physics.catchGap + 0.42 + 0.38 * skillEdge) / 0.61);
      const catchValue =
        p.receiving && view.physics.catchShot && d > 3.5 && d < 7.85 && gap > 1.2 && speed(p) < 3.6
          ? catchWindow * Math.max(
              0.56 * skillEdge * catchRoom * clamp((likelyGap - 0.54) / 0.94),
              readyCatch ? (0.46 + 0.37 * skillEdge) * clamp((gapShot - 1.46) / 0.81) : 0
            )
          : 0;
      // 运过领防后，护筐人留在篮下时可以急停。附近仍有追防、外线被封或直通篮筐时不加分。
      const pullup =
        d > 2.8 && d < 6.45 && !pressured && !p.receiving
          ? clamp((gapShot - 1.72) / 1.02) * clamp((r.mid - 0.62) / 0.18) * clamp((1.38 - toRim) / 0.82)
          : 0;
      // 掩护、过人或急停创造的空档只算一次。看落脚时防守的方向，给擅长运投的人更多自主选择。
      const front = around && scalar({ vx: around.x - p.x, vy: around.y - p.y }, h);
      const trailing = around && front < -0.28;
      const retreating = around && scalar(around, axis(p, around)) > 0.8;
      const retreatShot = afterRetreat(p, mem);
      // 专属后撤投手可以在正常射程边缘多看一步。只有干净的落点才考虑出手，远投的实际难度仍由结算决定。
      const stepRange = retreatShot && gap > 2.12 && likelyGap > 1.35 ? .26*p.kit.stepThree : 0;
      const inRange = d <= Math.min(p.range + .08 + stepRange, 7.42 + .96*skillEdge);
      const created = madeSpace || fromAction || mem.startDepth - d > 1.05;
      const pullSkill = clamp((shotSkill - 0.68) / 0.21);
      const shootingLane = !weakSpot && checked && !crowded && !pressured && inRange && gap > 1.85 && likelyGap > 0.94;
      const pocket =
        created && shootingLane && !p.receiving && !p.dead && d >= 3.35
          ? (0.64 + 0.12 * (p.style === 'pull') + 0.11 * (retreating || trailing || fromAction)) *
            clamp((shotSkill - 0.66) / 0.18) *
            clamp((gap - 1.78) / 0.77) *
            clamp((likelyGap - 0.86) / 0.5)
          : 0;
      const spot =
        shootingLane && outsideArc && (p.receiving || created)
          ? (p.receiving ? 0.32 * catchWindow : 0.35) * pullSkill * clamp((likelyGap - 0.92) / 0.58)
          : 0;
      // 后撤和横拨只有甩开对位才有投篮价值。对方停在撤步落点时仍可继续运或传。
      const separation =
        p.handleEnd < 0.39 && !p.dead && shootingLane && d > 3.4
          ? clamp((gap - 1.82) / 0.62) *
            clamp((likelyGap - 0.91) / 0.43) *
            pullSkill *
            (retreatShot ? 0.52 : outsideArc ? 0.32 : 0.18)
          : 0;
      const stepShot =
        p.stepped && !pressured ? Math.max(stepRoom, clamp((shotSkill - 0.63) / 0.22) * clamp((likelyGap - 0.9) / 0.72)) : 0;
      // 普通变向后以松手时空隙为准。瞬间甩开的距离不能在急停、空档和运投三处重复加分。
      const creating = outsideArc && mem.handles && !p.receiving && !p.dead && !p.stepped &&
        !urgency && !retreatShot && timeToPass && p.handleEnd < .72;
      const timeRisk = creating ? clamp((releaseTime-.35)/.17) : 0;
      // 后撤是否甩开人要看到离手。保留能争取到一步空间的后撤。
      const chased = creating ? clamp((1.75-releaseGap)/.85)*timeRisk : 0;
      const stepRisk = retreatShot && timeToPass && !urgency && !p.dead ?
        clamp((1.45-releaseGap)/.43)*clamp((releaseTime-.35)/.15) : 0;
      // 变向把领防晃停后，下一步可能已经踩线。先看收脚落点和所有补防的离手距离。
      // 原有追防折价把尚未恢复的人当作已经扑上来，再扣一次运球速度，容易错过唯一的线外窗口。
      // 原 forward 仅用于估防守距离。高速冲线时多留一拍滑步余量，分值仍由实际起跳落点决定。
      const plantThree = !view.command && outsideArc && p.handleEnd < .36 && !p.dead && plantArc;
      const stopThree = plantThree && shootingLane && !p.receiving && !p.stepped &&
        !retreatShot && !urgency && p.stam > 20 && d <= p.range &&
        around?.visible && around.stun > .12
          ? clamp((around.stun-.12)/.11)*clamp((releaseGap-.90)/.25)*
            clamp((r.three-.70)/.10)*clamp((r.hnd-.65)/.18)*(.4+.56*p.play.pull+.35*margin)
          : 0;
      const offDribble = (0.48 * pullup + pocket + Math.max(spot, separation))*(1-stepRisk);
      const chaseCost = chased*(.36 + Math.min(pocket,Math.max(spot,separation)));
      // 向外跑接到球时，急停仍可能踩线。按实际刹步落点、追防到达时间和接投习惯比较。
      const flare = mem.spacingCatch && p.receiving && view.physics.catchShot && !p.stepped &&
        shootingLane && outsideArc && plantArc && scalar(p,h)<-1.5 &&
        dist(plant,H)<Math.min(7.9,p.range+.12) && gap>2.85 && likelyGap>1.4 && releaseGap>1;
      const runningCatch = flare ? (.31+.34*p.play.spot+.18*p.play.pull)*clamp((shotSkill-.7)/.14)*
        clamp((likelyGap-1.22)/.39)*clamp((gap-2.6)/.78) : 0;
      const settledLook = mem.spacingCatch && p.receiving && checked && !crowded && !p.stepped &&
        view.physics.catchShot && inRange && speed(p)<3.6 && gap>2.32 && likelyGap>1.16 && releaseGap>.74;
      const spotFit = outsideArc ? p.play.spot : p.play.pull;
      const setFeet = settledLook ? (.26+.34*spotFit)*clamp((shotSkill-.67)/.14)*
        clamp((releaseGap-.7)/.69)*clamp((gap-2.25)/.8) : 0;
      // 从突破中接到球后，靠已形成的空位抢回合。用实际落脚点和放球前的预期防守距离。
      const outletFit = plantArc ? p.play.spot : p.play.pull;
      const outletShot = p.finishFeed && p.receiving && view.physics.catchShot && shootingLane &&
        !p.stepped && d>3.3 && dist(plant,H)<Math.min(7.9,p.range+.08) &&
        gap>1.85 && likelyGap>1.32 && releaseGap>.94 && speed(p)<4.2 ?
        (.64+.51*outletFit)*clamp((jumpTouch(r,plantArc)-.61)/.14)*clamp((releaseGap-.9)/.48)*clamp((gap-1.8)/.75) : 0;
      // 线外急停和接投都要看刹车后是否还在线外。防守已经贴上、正在扑到或仍未看清就没有这项收益。
      // 洗球时的规定间隔不代表跑出了机会。优先执行已叫的战术，防守真正退走再按空位判断。
      const quickRead = (signal==='auto' || signal==='iso') && mem.passRoll < .85 * arcFit * clamp(p.play.pull-.5);
      const setPlay = !created && !p.receiving && (signal==='pick' || signal==='paint' ||
        view.afterCheck && gap<2.65 && likelyGap<1.8 && !quickRead);
      // 横移和借挡时，身后或被挡住的人也可能是最近的人。正面补防仍按最早到达者判断。
      const pastMark = checked && !crowded && !pressured && !weakSpot && inRange && around?.visible &&
        (trailing || gap>1.85 && (around.screened>.12 || around.stun>.12)) && frontGap>1.55 && releaseGap>1.23 &&
        likelyGap>1.06 && gap>1.28 && (created || p.receiving || madeSpace);
      const arcLook = outsideArc && plantArc && (shootingLane || pastMark) && !p.stepped && !p.dead && !urgency &&
        !setPlay && !view.command && !view.returnSpot && p.stam>14 && d<=p.range && !attack.trapped;
      // 只有实际射程和身后空间都允许后仰，才按这个出手方向算三分收益。
      const giveGround = arcFit>.52 && arcLook && !p.receiving && !madeSpace && !fromAction && speed(p)<1.6 &&
        d+.64<p.range && gap>2.15 && !trailing && p.play.pull>.44;
      const leanBack = (stopThree>0 || giveGround) && releaseGap<1.65 && likelyGap>1 && !retreatShot &&
        Math.abs(p.x-h.x)<7.1 && p.y-h.y>.7 && room([...mates,...defs],offset(p,h,-.85),.28)>1.3;
      const shotRead = leanBack ? shotWindow(view,defs,offset(p,h,-.57),gapShot) : directWindow;
      const arcSpace = shotRead.releaseGap;
      const arcRoom = arcLook ? arcFit * clamp((gap-(pastMark?1.28:1.85))/.4) * clamp((likelyGap-.94)/.32) *
        clamp((arcSpace-.78)/.48) * (1-closeRisk) : 0;
      // 正面防守人的朝向、反应时间和追防距离已经在 shotWindow 中按人合并。
      // 接球快投、横移后的急停和持球后仰都按本次实际出手方向判断，不能用刚才的空位抵掉回扑。
      const readCloseout = !p.dead && !p.stepped && clock>2.5 && !view.command;
      const pressureAt = window => readCloseout
        ? Math.max((outsideArc || d>3.5 && (!p.receiving || d>4.15)) ? window.closeout : 0,
          d>3.5 && !retreatShot ? window.brakeRisk : 0) : 0;
      // 中距离急停时防守人可以面向持球人刹停回扑。沿用同一正面追防预测，
      // 与普通回扑取较高值，不能先判他能追到、再以当前距离给空位奖。
      const turnBack = readCloseout && !outsideArc && d>4.15 && !retreatShot &&
        gap<3.55 && shotRead.releaseTime>.38 ?
        clamp((3.55-gap)/.5)*clamp((1.46-shotRead.frontGap)/.58)*clamp((shotRead.releaseTime-.36)/.13) : 0;
      // 篮下贴身且还在运球，给可用的横移、假动作和传球留下竞争机会。
      const jamRisk = readCloseout && d>1.2 && d<2.65 && crowded && frontGap<.65
        ? .62*clamp((1.25-gap)/.45)*(1-.36*p.play.pull) : 0;
      const closeout = Math.max(pressureAt(shotRead),turnBack,jamRisk);
      // 已经跑到自己擅长的空位时，比较接投和运投两种收益。开球、普通定点和已被追回的球不重复加分。
      const readyThree = arcRoom>0 ? arcRoom*(1.48+.52*(p.receiving ? p.play.spot : created ? p.play.pull : 0)*(1-closeout)) : -Infinity;
      // 接球时观察预计收脚点与回追。脚步要踩线或防守能追回时仍按原有投传突比较。
      const arcCatch = (p.fromPost || p.finishFeed) && p.receiving && arcLook && !view.command && view.physics.catchShot && !p.stepped &&
        shootingLane && outsideArc && plantArc && inRange && checked && !crowded &&
        closeRisk < (r.three>=.8 ? .75 : .42) && gap>2.08 && likelyGap>1.08 && releaseGap>.86 && speed(p)<6.3 && r.three>=.73
        ? (.94+.39*p.play.spot)*clamp((r.three-.66)/.12)*clamp((likelyGap-.86)/.48)*(1-.52*closeRisk) : 0;
      // 背身或收步分球后，优先把握已有的接投空间。回防及时仍可传球或突破。
      const catchFinish = view.physics.catchShot && (p.fromPost || mem.spacingCatch) && p.receiving && shootingLane && !view.command && !p.stepped &&
        !outsideArc && !plantArc && d>3.25 && d<6.2 && gap>2.15 && releaseGap>1.1 && r.mid>=.75
        ? (.72+.4*p.play.pull)*clamp((likelyGap-.95)/.65)*(1-closeRisk) : 0;
      const dribbleRoom = madeSpace && !p.receiving && !fromAction && !retreatShot && !view.pick &&
        releaseGap>1.21 && frontGap>1.25 && likelyGap>1.28 && closeout<.14;
      const stopArc = arcLook && !leanBack && closeout<.24 && gap>1.96 &&
        (old?.route==='arcSlide' || dribbleRoom && arcCraft>.24 || paired && screen.hit!=null && f-screen.hit<42) &&
        releaseGap>.96 && likelyGap>1.09 && frontGap>1.05 && !attacking && !runway
          ? Math.max(flareFit,dribbleRoom ? arcCraft : 0)*(1.68+.6*clamp((releaseGap-.96)/.58)) : 0;
      // 晃开不要求硬直。只在第一拍、收脚仍在射程、对位还没收回且补位来不及的时候比较急停。
      const pullRoom=Math.min(frontGap,releaseGap,likelyGap);
      const clearStop=afterCut && !attacking && !runway && d>3.65 && !setPlay && !leanBack &&
        !retreatShot && shootingLane && p.handleEnd<.32 && outsideArc===plantArc &&
        dist(plant,H)<=p.range && gap>1.85 && pullRoom>1 && closeout<.79;
      // 放球较慢时，眼前的空隙还要经得起多一步回追。
      const cushion=clamp((pullRoom-.89-5.6*Math.max(0,releaseTime-.48))/.39);
      const breakFit=clearStop && !view.pick && around.visible ? afterCut.signal*clamp((shotSkill-.66)/.15)*cushion*
        clamp((pullRoom-.94)/.43)*clamp((gap-1.83)/.44) : 0;
      const plantLook=breakFit*(1.14+1.36*p.play.pull-.26*p.play.drive);
      const creation = Math.max(plantLook,stopArc,(stopThree > 0 ? Math.max(stopThree,offDribble) : offDribble) +
        Math.max(catchValue,setFeet,runningCatch,outletShot,arcCatch,catchFinish), readyThree);
      const openingLook = setPlay && view.afterCheck && gap<2.65 && likelyGap<1.8;
      const baseShot =
        0.71 * stepShot +
        creation - .2*openingLook +
        shotValue -
        resetRole * clamp((.6-shotSkill)/.28) * .51 +
        shotEdge -
        0.26 * lowTrap +
        0.112 * margin +
        0.1 * (t.shot - 0.5) +
        bonus(d) +
        0.045 * (p.style === 'pull') +
        (created && shootingLane && !p.receiving && d>3.8 ? .13*(p.play.pull-.5) : 0) -
        0.14 * (1 - trust) -
        0.032 * Math.max(0, speed(p) - 1.4) * (1-clamp(stopThree)) +
        0.12 * stalled +
        0.25 * stuck * clamp((age - 2.25) / 1.5) +
        0.25 * urgency +
        0.56 * rush -
        (needsOutlet ? 0.38 : 0) -
        (d > p.range ? 0.34 : 0);
      // 同一次回扑只扣一笔。运招收尾、收脚和出手点预判取较高风险，漂移用自己的落点。
      const closeCost = risk => risk>0
        ? Math.max(chaseCost, .87*risk, creation-1.9*(1-risk)+.38*risk) : chaseCost;
      // 自己横运后，正面守将能回到举球点就不为刚才的空位抢投。撤步按独立落点判断。
      const chaseBack = madeSpace && arcLook && !p.receiving && !fromAction && !retreatShot && !leanBack
        ? arcCraft*clamp((1.68-frontGap)/.76)*clamp((1.76-likelyGap)/.6) : 0;
      // 横移已留下完整离手空间时，不再把直线追防等同于能封住出手点。近身和补防照原窗口。
      const shotPressure = Math.max(closeout*(1-.7*breakFit*clamp((pullRoom-1.18)/.3)),chaseBack);
      // 已有运招创造的空间可能被追回。出手已明显不如继续打时，收住整次跳投的价值，
      // 挡拆后的运投也要看回扑，抢钟、停球和手动指令不受此限。
      const closingArc = madeSpace && arcLook && !p.receiving && !retreatShot && !leanBack &&
        clock>3 && arcCraft>.24;
      const chasedCost = closingArc ? clamp((shotPressure-.25)/.23)*(baseShot-(.38+1.85*(1-shotPressure)**2)) : 0;
      const shotCost = Math.max(closeCost(shotPressure),chasedCost);
      // 横移和后撤都以实际落脚点与离手空隙为准。横传不会抹掉已经形成的干净投篮。
      const separated=afterCut?.live || retreatShot && gap>2.6 && !view.pick && !view.link && !view.command &&
        !view.plannedFake && !view.manualWall && !p.receiving && !p.busy && !p.post && !p.dead && !p.stepped;
      const cleanPull=separated && p.canShoot && !attacking && (!runway || outsideArc && p.play.pull>p.play.drive && scalar(p,h)<2) && !attack.trapped && !attack.pinched &&
        !setPlay && !leanBack && shootingLane && !urgency && !doubled && d>3.65 && p.handleEnd<.33 &&
        outsideArc===plantArc && dist(plant,H)<=p.range+.08+stepRange && shotSkill>=.72 && gap>1.95 &&
        releaseGap>1.16 && frontGap>1.01 && likelyGap>1.20 && closeout<.5 &&
        pullRoom>1.02+1.05*Math.max(0,releaseTime-.48);
      const pullValue=cleanPull ? .79+.49*pullSkill+.58*p.play.pull+.23*p.play.spot+
        .27*clamp((pullRoom-1.02)/.56)-.3*p.play.drive-.47*closeout : -Infinity;
      const shot = Math.max(baseShot - shotCost,pullValue);
      // 横拨后领防只短暂失衡，原地举球会被追回。身后有落点时可向后仰投，仍走正常的起跳和离手。
      // 晃倒后抢现成空位。横运后仍有两步空当才松方向收脚。向内冲线、贴防即将赶到或本来就能收住时不等。
      if (arcCraft>.24 && dribbleRoom && arcLook && !(around?.stun>.1) && !leanBack && !view.link && clock>3 && speed(p)>2.9 &&
          !scan && !smothered && p.canShoot && gap>2.6 && releaseGap>1.7 && frontGap>1.6 &&
          closeout<.1 && !attacking && !runway && view.physics.isThree(p.x+.12*p.vx,p.y+.12*p.vy))
        add('wait',shot+.08,'横运后还有空间，先减速再读追防',{route:'squareUp'});
      const jumper = add(
        'shot',
        shot,
        cleanPull && shot===pullValue ? '晃开后离手仍有空间，直接拔起' : plantLook>0 && creation===plantLook ? '横向拉开，收脚后仍有出手空间' : leanBack ? '领防即将追回，急停后仰投三分' : arcRoom>.5 ? '三分线外收脚，趁防守还没到位出手' :
          stopThree > 0 && stopThree > offDribble ? '领防失衡，趁补防到达前急停投三分' :
          stepRoom && displaced ? '跨出封盖范围，趁防守人落地出手' : open ? '预计出手时仍有空间' : gap > 2.05 ? '出手前对手可能扑到' : '比较贴防下的跳投',
        { releaseGap, likelyGap, releaseTime, shotSkill, closeRisk, closeout:shotPressure, frontAtRelease:shotRead.frontGap, selfRoom, selfThreat, gesture:leanBack ? {x:-h.x,y:-h.y}:null },
        !p.canShoot
          ? '暂不能投篮'
          : scan
            ? '还在确认防守'
            : smothered && !p.dead
              ? '预计防守能封住出手'
              : d > Math.min(8.5, p.range + 0.48) && !urgency && !p.dead
                ? '距离过远'
                : ''
      );
      // 左右横向运球已经带出空侧时才考虑漂移。保留当前横向动量，落点必须在场内且能避开补位。
      if (
        p.canShoot &&
        !weakSpot &&
        !scan &&
        !p.receiving &&
        !p.dead &&
        !pressured &&
        !retreatShot &&
        inRange &&
        d > 3.4 &&
        d < 7.54 &&
        gap > 1.35 &&
        shotSkill > 0.74 &&
        speed(p) > 3.08 &&
        (madeSpace || fromAction) &&
        !urgency
      ) {
        const side = scalar(p, { x: -h.y, y: h.x });
        const aim = { x: -Math.sign(side) * h.y, y: Math.sign(side) * h.x };
        // 起跳前仍在收球。用横移速度及离手前的滞空时间估算位移，沿同一出手判定检查追防。
        const landing = offset(p, aim, p.driftSpan);
        const roomAt = room(guards, landing, Math.min(releaseTime, 0.29));
        const drift = shotWindow(view, defs, landing, roomAt);
        if (
          Math.abs(side) > 2.35 &&
          dist(p, landing) > 0.6 &&
          dist(landing, H) < p.range &&
          canJumpShoot(jumpTouch(r, view.physics.isThree(landing.x, landing.y))) &&
          !drift.crowded &&
          drift.likelyGap > 0.86 && drift.releaseGap > .52 + .99*timeRisk &&
          roomAt > Math.max(1.97, gapShot + 0.13) &&
          room(mates, landing, 0.3) > 1.6
        ) {
          // 漂移只是同一投篮机会的另一个方向。只替换新增空间的收益，不能再叠一次投射加分。
          const extra = drift.likelyGap - likelyGap;
          const carry = clamp((Math.abs(side) - 2.7) / 1.55);
          const value =
            baseShot - closeCost(pressureAt(drift)) + 0.33 * clamp(extra, -1, 1) -
              0.19 + 0.08 * pullSkill + 0.044 * (p.style === 'pull') + 0.071 * carry;
          // 常规急停已空就不漂。贴近或正赶来封投篮，横移还得真正改善离手空间。
          if (!open && extra > 0.17 && drift.releaseGap > releaseGap + 0.17)
            add('shot', value, '横移甩开领防，顺势漂移出手', { route: 'drift', target: landing, ...drift });
        }
      }
      const committed = mem.kickRead && attack.beat && mem.kickRead.roll>=p.play.kick &&
        attack.wall.every(q=>mem.kickRead.wall.includes(q.id));
      const keepDrive = committed && f-mem.kickRead.f<30;
      const assess = pick => finishPressure(view,defs,pick,keepDrive ? mem.kickRead : null,
        attack.driving && mem.startDepth-d>.65 && !mem.progress.reset && !paintProbe)*(.54+.23*iq);
      // 落脚后，先前起跳或已经追到背侧的人仍计入传线和出手压力，不再直接否决挑篮。
      const crossed = p.stepped && crowd.some(q=>q.flight>.06 || dist(q,H)>d+.22);
      const read = p.finishPlan && (!pressured || crossed) && (!urgency || p.stepped) && d <= 5.6 &&
        view.physics.finishLane(p.finishPlan, defs, mates, assess, p.finishPick);
      // 真挡住后，顺下人刚离开视野一两帧时保留运球，再读一次线路。不能对着记忆位置送球。
      const pendingRoll = read && paired && screen.hit != null && !p.dead && timeToPass &&
        mates.some((q) => q.id === screen.s && !q.visible && q.age <= 2 &&
          dist(q, H) < d + 1 && scalar(q, axis(q, H)) > 2);
      // 转头找人时若仍有防守人位置不明，先运近看清再收直线两步。保留原有侧移、传球和近筐终结。
      const blindStride = scan && read?.v==='normal' && read.steps?.wp.length===2 &&
        (defs.length<3 || defs.some(q=>q.age>14 && dist(q,H)<3.8));
      const gatherRead = read?.approach || pendingRoll || blindStride ? null : read;
      let gather = gatherRead || p.finishPick;
      let cost = gatherRead ? gatherRead.cost : gather ? assess(gather) : 0;
      const chase = !gatherRead && gather?.v==='dunk' && p.canLay && rimRead(view,defs);
      const chaseRead = chase?.recent;
      // 已到筐下，利用收球这一步顺着原有横向动量避开追兵。步幅、落点和全程避碰沿用上篮规则。
      if (chase?.risk>.35 && d<=1.1 && speed(p)>1) {
        const steps=view.physics.finishSteps(p.finishPlan,'normal');
        if (steps && steps.wp.length===1) {
          const w=steps.wp[0], u=axis(chase.guard,p);
          const sign=Math.sign(p.vy*u.x-p.vx*u.y);
          const point=offset(p,u,0,sign*Math.min(speed(p)*w.T,.46));
          const foot={...w,...point};
          const plan={...steps,wp:[foot],tk:dist(foot,H)};
          const pick={v:'normal',steps:plan};
          if (dist(p,foot)<p.finishPlan.L && plan.tk>.45 && point.y<H.y+.3 && view.physics.openSteps(plan,defs,mates)) {
            const risk=assess(pick);
            if (risk+.12<chase.risk) { gather=pick; cost=risk; }
          }
        }
      }
      if (gather?.v==='dunk' && chaseRead>.25) {
        // 底线的接球惯性仍在向外，追兵已从身后赶来。还有运球时先沿空侧走一步。
        const cross=safe(H.x,H.y+.70);
        if ((p.canStartDribble || p.canHandle) && p.vy>1 && d>1.25 && d<2.15 && p.y>H.y-.4 &&
            Math.abs(p.x-H.x)>.9 && lane(p,cross,defs,.22,0)>.9 && lane(p,cross,mates,.22,0)>view.physics.contact && room(mates,cross)>1)
          add('move',1.24+.64*chaseRead,'追防压到近侧，沿底线过筐',{target:cross,sprint:true,route:'clear'});
        // 单次吃帽先调整跑线。连续遭同一人封盖后，才重选收步上篮。
        const steps=view.denial.repeat && view.physics.finishSteps(p.finishPlan,'normal');
        if (steps && !steps.approach && view.physics.openSteps(steps,defs,mates)) {
          const protect={v:'normal',steps}, layCost=assess(protect);
          if (layCost+.08+.3*clamp(r.dunk-r.lay)<Math.max(cost,chaseRead)) {
            gather=protect;
            cost=layCost;
          }
        }
      }
      const usingScreen = following || view.manualWall || link || view.pick || fromAction;
      const budget = !p.dead && d > 1.88 && d < 6.65 && !(usingScreen && d > 4.25)
        ? clamp((clock - 2) / 1.8) * (1 - stalled) * clamp((p.stam - 12) / 15) : 0;
      const cover = budget ? driveCover(p, h, d, defs, read, view.physics.layTime) * budget : 0;
      // 清球最后一两步才拿到球时，可能还没转过头。没看见人不能算空道。
      // 在线外有把握的投手可以先收脚，队友机会和迎面扑防仍按每一拍的观察比较。
      const readClear = p.afterClear && outsideArc && age < .4 && scan && shooter && inRange &&
        !crowded && !pressured && gap > 1.85 && likelyGap > .94 && !usingScreen && !rollMan;
      if (readClear) {
        const prefer = Math.max(p.play.spot, p.play.pull) - p.play.drive;
        add('wait', .74 + .16 * skillEdge + .16 * prefer, '清球收脚，转头看外线防守', {route:'clearLook'});
      }
      // 线外接球或运回射程时视线可能还朝着来球。先停步看筐，不能把未观察的区域当成突破空道。
      if (scan && !readClear && !p.afterClear && arcFit>.35 && !view.command && !usingScreen && !rollMan &&
          !p.stepped && !p.dead && outsideArc && plantArc && inRange && gap>1.9 && likelyGap>1.08 &&
          !crowded && !pressured && (p.receiving || scalar(p,h)>1 || mem.arcScan!=null) &&
          f-(mem.arcScan ?? f)<14 && !urgency) {
        add('wait', .86+.41*arcFit, '三分线外先站稳，看清回防方向', {route:'arcLook'});
      }
      const clear = !readClear &&
        (toRim > 1.04 || (behind && room(defs, offset(p, h, Math.min(1.1, d)), 0.13) > 1.18));
      // 有人包夹、收缩到突破线上，才把突破变成分球机会。过肩以后，不能因掩护刚撤就丢掉这次优势。
      const downhill = scalar(p, h);
      // 遇到夹击或正面撞上能封住起跳点的防守人，不必等到停球。
      // 保留错位强打和已有落脚点。普通单防持续贴住一段才考虑重组。
      const reset = mem.progress.reset;
      const canRegroup = signal==='auto' && !p.dead && !p.post && !p.stepped && !paintProbe && !usingScreen;
      const sealed = cost>.46 && !open && !read?.approach && (attack.wall.length || d<2.75 && gap<1.75);
      const crowdedLane = d>1.85 && !clear && !open &&
        attack.wall.length>0 && gap<1.36 &&
        (attack.pinched || attack.mismatch<.25 && (
          f-mem.progress.f>23 && downhill<1.55 && likelyGap<.94 ||
          !read && p.finishPick?.v!=='dunk' && cover>.8 && toRim<.72 && attack.wall.some(g=>dist(p,g)<1.25 &&
            rimThreat(g,p)>.41*explosive+.24*r.str+.23)));
      const jammed = canRegroup && clock>4.5 && d>1.22 && d<4.35 && (sealed || crowdedLane);
      const turning = fromAction && !p.dead && !urgency && !pressured;
      const defender = paired && defs.find((q) => q.id === screen.mark);
      const beat = defender && (defender.stun > 0 || defender.screened > 0 || dist(defender, H) > d - 0.12);
      const exploit = turning && (clear || beat || trailing || gap > 1.63 || downhill > 1.6);
      const { front:help, primary, collapse } = attack;
      const drawHelp = pressured || collapse > 0;
      // 斜切时，领防人离篮筐更近也可能已落在突破路线后方。沿每条实际路线判断谁先到。
      const driving = primary && !pressured && scalar(p, h) > 1.5 && mem.startDepth - d > 0.8 && d > 2.2 && d < 5.25;
      const advantage = driving ? clamp((explosive - 0.7) / 0.22) * (p.style === 'slash' ? 0.19 : 0.085) : 0;
      const reach = 1.58 + 0.55 * explosive + 0.17 * clamp(scalar(p, h), 0, 4);
      if (read?.approach) add('move', read.value, read.why, {target:xy(H), sprint:true, route:'runner'});
      // 接应人从外线运来，跳步有落脚点却没绕开正面守将，仍需比较传回后卫。
      const guardedStep = gatherRead?.steps && attack.wall.length && !attack.beat && signal==='auto' &&
        highReset && clock>3 ? p.support*clamp((d-2.7)/.75) : 0;
      // 能迈出脚步还要能在最后一步出手。护筐者能回到落点时按身体对抗与错位重估。
      const landingRisk = (reset?.origin || jammed) && !clear && attack.wall.length && gatherRead?.steps
        ? (1-attack.mismatch)*clamp((.98-r.str)/.48)*.52 : 0;
      const finishCost = cover * clamp((d - 1.88) / 0.35) * (0.74 + 0.26 * iq) *
        Math.max(.5*guardedStep, gatherRead ? (gatherRead.v === 'floater' || gatherRead.v === 'reverse' ? 0 :
          Math.max(landingRisk,.17*clamp((d-3.45)/.55))) : 0.5 - 0.09 * r.str);
      // 同一份篮下机会只计在一个候选上。没到起步距离时用于继续推进，封路时也要重估已选的脚步。
      const dropCatch = p.finishFeed && p.receiving && !p.stepped && d<3.45 && gap>1.8 &&
        (toRim>1.12 || d<2.85 && toRim>-.32 && gap>1.95 && room(defs,p,.16)>1.58) &&
        !attack.wall.length && cost<.34 && gather;
      const rimEdge = !action && !urgency && !p.dead && !p.post
        ? Math.max(dropCatch ? (.41+.35*explosive)*clamp((gap-1.68)/.72) : 0,
            attack.finish * (read?.v === 'floater' || read?.v === 'reverse' ? 0 : 1)) : 0;
      // 已经计入的筐下补防不再从同一扣篮上扣第二次。
      const rimHelp = !gatherRead && !clear && !urgency && help.some(q=>q.r.blk>.72 && dist(q,H)<2.2) ? .19 : 0;
      const dunkHelp = gather?.v==='dunk' || gather?.v==='stand';
      const helpCost = dunkHelp ? Math.max(0,rimHelp-Math.max(0,cost-finishCost)) : rimHelp;
      // 面筐起步先看第一步。防守人在合理冲撞区外、紧贴正对时，让已有侧移或传球参与重选。
      // 只管仍能运球的行进终结，保留停球、站扣、上下步、急投及主动换肩。
      // 慢速的行进扣与篮板后上篮同样要迈步，只避开贴在第一步上的守将，保留假投读防。
      const closeStep = !paintProbe && (gather?.v==='back' || gather?.v==='dunk');
      const intoChest = gather && !urgency && !p.dead && !p.post && !p.stepped && (downhill>2 || closeStep) &&
        (gather.v==='normal' || gather.v==='reverse' || gather.v==='back' || gather.v==='dunk') &&
        defs.some(q=>dist(q,p)<view.physics.contact+(downhill>2 ? .26 : .16) &&
          (dist(q,H)>=view.physics.chargeRadius || dist(project(q,1/60),H)>=view.physics.chargeRadius) &&
          meetsChest(p,gather.steps?.wp[0] ? axis(p,gather.steps.wp[0]) : h,[q],.9));
      const rim = add(
        'finish',
        rimEdge + (gatherRead ? gatherRead.value :
        0.6 +
          0.45 * explosive +
          0.37 * clamp(toRim / 1.45) +
          0.12 * clear -
          0.21 * clamp((d - 1.55) / 1.2) +
          0.4 * urgency -
          helpCost -
          lowTrap * (0.39 + 0.18 * t.pass - 0.13 * r.str)) - Math.max(finishCost,cost),
        gatherRead ? gatherRead.why : (chaseRead || chase?.risk>.35) && gather?.v==='normal' ? '追防能碰到举球点，收步护球上篮' : clear ? '前面无人封筐，直接终结' : '近筐尝试对抗终结',
        { target: xy(H), sprint: true, finishPick: gather, pressureCost: cost },
        !gather ? '暂不能起步终结' : !gatherRead && d > reach ? '还差一步到终结距离' :
          intoChest ? '第一步会撞到正面守将' : ''
      );
      if (!gatherRead && d < 2.65 && !urgency && !view.closedShot)
        readPaint(view, mem, attack, defs, mates, h, d, pressured, rim, jumper, add, chase);
      if (following && !pressured && !link && !view.pick && !paired) {
        const waiting = phase < 0.17 && dist(using, around) > 1.1;
        const edge = offset(using, h, phase < 0.37 ? -0.76 : 0.92, pick.side * 1.03);
        if (waiting) add('wait', 1.03, '队友靠向领防人，等他站定');
        else add('move', 1.04, '从队友外肩绕过领防人', { target: edge, sprint: true });
      }
      // 后撤收脚时，等投篮冷却和保留运球共用一次等待。扑防能赶到时，普通持球人也可以等到能向前。
      // 空位接应、夹击和读秒仍按原规则处理，合球后没有再运的机会。
      if (retreatShot && !p.dead && !urgency) {
        const holdDribble = planting && outsideArc && !pressured && !open && !(shootingLane && likelyGap > 1.2 && gap>3.65) ? .54 + .18*Math.max(stepRisk,p.kit.stepThree) : 0;
        const waitShot = p.cooldown > 0 && p.cooldown <= .16 && shootingLane && shot > .65 ? shot - .04 : 0;
        if (holdDribble || waitShot) add('wait', Math.max(holdDribble,waitShot),
          waitShot > holdDribble ? '后撤收稳，再读投篮窗口' : '后撤收脚，观察领防是否追上来');
      }
      // 反向移动还未解锁时，原地护球也要参与比较。能接上顺向运招、外传和空位仍可立即做。
      const settling = carryDir || planting;
      const rushedPull = (!outsideArc || settling || creating || speed(p)>1.4) && !attacking && !retreatShot && !p.dead && !urgency && !p.stepped && d>2.65 &&
        timeToPass && !p.receiving && !displaced ? clamp((1.6-releaseGap)/.66)*clamp((releaseTime-.38)/.16) : 0;
      if (creating && carryDir && chased > 0)
        add('wait', .38+.43*chased, '先收脚，看领防能否扑回');
      // 收脚还不能转身，别因暂时只剩跳投就迎着回扑起手。保留已经打开的传线。
      if (rushedPull>0 && !stopThree) {
        const risk = settling ? .9 : .42;
        jumper.value -= Math.max(0,risk*rushedPull-shotCost);
      }
      // 轮到开球不等于点名主攻。接稳尚未下球可以先向空侧移动，运招仍须等 canHandle。
      // 只计第一次启动的机会，掩护已开始、协防到场或推进停滞时交回场上判断。
      const firstStep = view.core === p.id && (signal === 'auto' || signal === 'iso') &&
        (p.canHandle || !p.foot.usedDribble && (p.receiving || view.afterCheck)) &&
        !p.dead && !p.post && !interior(p) && !returnRole && !p.fatigue && !action &&
        !usingScreen && !drawHelp && attack.wall.length < 2 && !mem.handles && !reset &&
        !open && !readyCatch && d > 4.1 && clock > 3
        ? clamp((r.hnd - .62) / .18) * (.12 + .35 * p.play.create) * (1 - stalled) : 0;
      // 先实际吸引夹击再回看接应。保留初接球、起手试探和假投后的观察。
      const lookOut = signal==='auto' && !urgency && d<4.5 && !open && attack.driving && mem.startDepth-d>.65 &&
        !usingScreen && !p.dead && !paintProbe && !p.receiving && !p.post && driveHelp(p,defs);
      const posting = p.post && mem.low && !mem.low.done;
      let guardOutlet = 0, kickWindow = false, opening, available = false;
      let bestMate,
        bestValue = -Infinity,
        deniedOutlet;
      // 洗球后的普通横传才补算回扑。逼抢、停球、读秒和已形成的配合保留各自的出口。
      view.checkWing = view.afterCheck && !pressured && gap >= 1.24 && !urgency && !p.dead &&
        !view.pick && !fromAction && !mem.handles;
      for (const q of mates) {
        // 有人主动要球时只按该指令的线路判断，不再由普通传球候选绕过拦截检查。
        if (q.id === view.requested || q.id === action?.to || q.id === view.planted) continue;
        const setting = nearPick === q && d > 4 && gap < 2;
        for (const route of deliveries(view, q, defs)) {
          const { to, target: foot, receiveSpace: space, inside } = route;
          const lowPost = inside && view.paint === to;
          // 已经开始单打的外线，不能因为刚完成一次运招就忘掉来球人。
          // 受夹、停球、空切或对方确实放空接应人时，回传仍是现成解法。
          const currentSpace = room(defs, q);
          // 只根据亲眼看到的跑动和预计接球点续等。能看到队友在摆脱，不代表已经可以传。
          if (needsOutlet && q.visible && q.ready && !route.alley && speed(q) > 0.9 &&
              route.passLine > route.passLimit - 0.18 && (space > currentSpace + 0.12 || scalar(q, axis(q, p)) > 1.15))
            mem.gather.showing = f;
          const cleanLook = (inside && space > 1.35 && (!route.canRecover || currentSpace > 1.07)) || (space > 3.1 && currentSpace > 2.3 && skill(q.r, dist(foot, H)) >= 0.71);
          const roll = inside && space > 1.27 && (currentSpace > 1.07 || route.alley);
          const escape = !inside && !route.blocked && timeToPass && !route.canRecover && !(p.lastFrom === to && p.returns)
            ? outletAdvantage(attack, p, q, foot, space, currentSpace, route.passLine-route.passLimit, route.threat) : 0;

          const kick = escape > 0 || (!inside && space > 2.28 && currentSpace > 2.1 &&
            route.passLine > route.passLimit+.1 && skill(q.r,dist(foot,H)) >= .73 && !clear && gap < 1.05);
          const shortRoll =
            paired && screen.s === to && roll && !p.dead && dist(foot, H) < d - 1 && route.passLine > route.passLimit + 0.08;
          // 不预读掩护人本帧的选择。只有见到他撤开、接球点仍在射程，才把回传看成新机会。
          const perimeter = !inside && q.visible && q.r.three >= 0.73 && view.physics.isThree(foot.x, foot.y) &&
            dist(foot, H) <= 7.62 && currentSpace > 1.88 && space > 2.15 && route.passLine > route.passLimit + 0.19;
          const arc = view.physics.isThree(foot.x,foot.y);
          const shotFit = arc ? q.r.three : q.r.mid;
          const popped = split && screen.s === to && screen.spot && q.visible && q.ready && !route.blocked &&
            dist(q,screen.spot)>.7 && dist(q,p)>2.5 && dist(q,H)>4 && dist(foot,H)>4 &&
            dist(foot,H) < (arc ? 7.55 : 6.15) && shotFit >= (arc ? .73 : .76) && scalar(q,axis(q,H))<1.15 &&
            space>2.13 && currentSpace>1.85 && !route.canRecover && route.passLine>route.passLimit+.17;
          const pop = popped || perimeter && paired && screen.s === to && dist(q, H) > 5.85 &&
            (scalar(q, axis(H, q)) > 0.65 || (speed(q) < 1.8 && dist(p, q) > 3.4));
          const relocate = perimeter && p.lastFrom === to && p.fromSpot && dist(p.fromSpot, q) > 1.48;
          const cleanPop = popped && space>2.45 && currentSpace>2 && shotFit>.76 && route.passLine > route.passLimit+.24;
          const popRead = popped && (!open || cleanPop && shotFit>shotSkill+.04) &&
            (!clear || drawHelp || cover>.32 || cleanPop && d>4.5) && !urgency && timeToPass;
          // 飞向外侧的传球常在到达目标前就被接住。给正在往外跑的射手留出收脚距离。
          const early = spreading && !popped && screen.s===to && !p.dead && !urgency && !attack.trapped &&
            q.r.three>=q.r.mid && dist(q,H)>4.5;
          const movedOpen = popRead || (pop || relocate) && !open && (pressured || !clear || stalled > 0.35 || drawHelp);
          const attackFirst = turning && !roll && !kick && !movedOpen && !(cleanLook && !exploit);
          const recycle = p.lastFrom === to && p.returns && !movedOpen && !cleanLook && !pressured && !p.dead && !urgency;
          const resetOnly = !inside && !pressured && !p.dead && mem.handles > 0 && space < 2.4;
          const repeat = p.lastFrom !== to || cleanLook || movedOpen ? 0 : p.receiving ? 1 : resetOnly ? handler * (1 - stalled) : 0;
          // 接球遭扑防或突破失去前路时，优先把球转到协防人漏出的空位。
          const swing =
            (inside || currentSpace > 1.85) &&
            !repeat &&
            !recycle &&
            !attackFirst &&
            !setting &&
            !clear &&
            (smothered || pressured || stalled > 0.5) &&
            (p.receiving || mem.handles || stalled || pressured) &&
            signal !== 'iso';
          // 刚接球时不要把队友下一步可能甩开的距离当作已有空位。
          // 横跨半场的二次转移还要看原地间距、出球线余量及持球人是否看清弱侧。
          // 顺下刚起步时，远端还被贴住的队友不能只靠预计接球空间成为安全的转移点。
          const guardedWing = paired && view.pick?.roll && screen.s !== to && currentSpace < 1.85;
          const skipRisk =
            (cornerHold || !p.dead && ((p.lastFrom != null && !pressured) || guardedWing)) && !cleanLook && !urgency
              ? clamp((dist(p, foot) - 3.7) / 2.6) *
                (0.17 * clamp((2.25 - currentSpace) / 1.1) +
                  0.14 * clamp((0.62 + route.passLimit - route.passLine) / 0.62) +
                  0.14 * (1 - trust))
              : 0;
          // 持球人被堵住时，短传给已经上提的接应人也有解围价值。仍须通过全部安全判断。
          const outletOpen = jammed && !inside && q.visible && q.ready && !repeat && !recycle &&
            currentSpace>1.56 && space>1.64 && !route.canRecover && !route.alley && route.riskLevel<=2;
          const relief = !urgency && dist(p, foot)<5.3 && route.passLine>route.passLimit+.13 &&
            (outletOpen || stalled>.6 && d>2.45 && dist(foot,H)<Math.min(8.4,d+.85) && space>1.18);
          const laneMargin = clamp((route.passLine - route.passLimit) / 0.75);
          // 主防没有失位，给更空的一侧继续组织。不能在原地传回，也不为多传放掉空篮。
          const redirect = (p.lastFrom != null || mem.handles || age > .86) && p.lastFrom !== to && !kick && !movedOpen && !view.pick && !following && !inside && !p.dead && !urgency && !open && !rollMan && !setting &&
            !attackFirst && !repeat && !recycle && !clear && !paired && !link && !route.canRecover &&
            signal !== 'iso' && d > 2.5 && !cleanLook && currentSpace > 1.36 && space > 1.47 &&
            dist(foot,H) < 8.15 && route.passLine > route.passLimit + .14 &&
            (q.r.hnd > .72 || skill(q.r,dist(foot,H)) >= .75);
          // 传线和提前量已通过检查，再看目标接球后有无直接出手机会。和普通转移取高。
          let spotUp = 0, roomAtShot = route.shotRoom;
          const elbow = q.catchZone==='mid' && q.visible && !inside && !arc && shotFit>=.8 &&
            view.physics.legendMid(foot) && currentSpace>1.75 && space>2.15 && route.passLine>route.passLimit+.19;
          const last = urgency || popRead || shortRoll || kick || movedOpen && pop ? null :
            priorCatch(view,q,route,attack);
          const catchLook = outsideArc && (perimeter || elbow) && !repeat && !recycle && !attackFirst && !pressured &&
              !route.blocked && !route.canRecover && q.ready && !q.human && route.riskLevel<=1 &&
              !view.command && !following && !view.pick && !link && !rollMan && !urgency &&
              !p.dead && !p.stepped && !p.post && !p.gathering && !p.finishFeed && !attack.beat &&
              signal==='auto' && (elbow || scalar(q,axis(q,H))<1.1) && route.shotRoom>2.25 && dist(foot,H)<7.48 &&
              !view.afterCheck && !runway && clock>route.arrival+.8 && view.physics.catchShot &&
              (!open || weakSpot || !inRange || jumper.blocked);
          // 换位可能只空在接球瞬间。普通接投与重复接应共用同一次离手前回扑预测。
          // 原传球人还在出球点附近，接球人可以主动运开。解围、突分和战术回做不加这层判断。
          const sameSide=p.fromSpot && dist(q,p.fromSpot)<1.48 && d>3 && clock>4 && !pressured && !weakSpot &&
            !p.finishFeed && !following && !link && !kick && !movedOpen && !route.canRecover && !relief &&
            (p.canStartDribble || p.canHandle);
          const backPass = !p.tightCatch && (relocate || p.returns>0 || sameSide) && p.lastFrom===to && p.receiving && q.visible && q.ready && !inside && !route.cut &&
            !route.alley && !route.blocked && !p.dead && !p.post && !p.exchange && !view.command &&
            !view.pick && !attack.trapped && !urgency && clock>3.5;
          if (catchLook || backPass || last && q.visible && q.ready)
            roomAtShot = receiveRoom(view,q,foot,defs,route.arrival,route.shotRoom);
          if (catchLook) {
            const gain = shotThreat(q.r,dist(foot,H),arc,roomAtShot,view.physics.contestRange)
              - route.cost - .12*route.arrival - (jumper.blocked || weakSpot || !inRange ? 0 : selfThreat);
            spotUp = (.37+.38*t.passIQ)*clamp((shotFit-.77)/.1)*clamp((roomAtShot-1.55)/.85)*
              clamp(gain/.28)*laneMargin;
          }
          const outsideRead = redirect ? clamp((space-gap+.52)/1.35)*clamp((2.18-likelyGap)/.95)*
            clamp((route.threat-.31)/.43)*(.22 + .17*t.passIQ + .12*laneMargin) : 0;
          // 只给普通转移计入放弃自创的代价，让试探与传球共用调整后的 bestValue。
          // 洗球另有侧翼判断。单打只取更强的偏好，避免同一次转移重复扣分。
          const relay = !view.afterCheck && !inside && !route.cut && !cleanLook && !perimeter && !elbow && !kick && !movedOpen && !relief;
          const defer = Math.max(relay ? firstStep : 0, signal === 'iso' && !pressured ? .14 : 0);
          const targetThreat = shotThreat(q.r,dist(foot,H),route.arc,roomAtShot,view.physics.contestRange);
          const threshold = readMargin(view);
          const forecast = p.receiving && route.arc && !view.physics.isThree(q.x,q.y) ? clamp((dist(q,foot)-1.5)/1.5) : 0;
          const net = targetThreat - route.cost - .12*route.arrival - forecast*threshold;
          // 跑出原传球点也可能只是带着防守人绕一圈。接稳后到离手前仍会被贴住才扣分。
          const uncertain = p.returns && defs.length<3 && roomAtShot<2.4;
          const returnRisk = backPass ? Math.max(uncertain ? .45 : 0,clamp((1.85-roomAtShot)/.95))*
            (.34+.23*t.passIQ+.12*Math.min(2,p.returns))*(pressured ? .4 : 1) : 0;
          const rotation = Math.max(returnRisk,last ? rotationCost(view,q,last,net,roomAtShot) : 0);
          // 刚传出去又喂回原人，旧回传代价与预计封筐只收较高者。换位、解围仍可转出。
          const guardedReturn = p.lastFrom===to && inside && !p.dead && !pressured && !view.command &&
            !p.exchange && !movedOpen && !urgency && !attack.trapped && !view.pick && clock>3.5 &&
            (p.receiving || p.finishFeed) ? route.cover*(.43+.18*t.passIQ) : 0;
          const previousCost = Math.max(guardedReturn,.22*repeat + (recycle ? .31*(1-.6*stalled) : 0));
          const value =
            route.value - (early ? .85*clamp((7.25-dist(foot,H))/.28) : 0) -
            (p.stepped && !urgency && currentSpace<1.25 ? .32*clamp((1.25-currentSpace)/.52) : 0) -
            skipRisk +
            (relief ? .38 * (outletOpen ? 1 : stalled) : 0) -
            (p.dead ? 0.14 * (1 - laneMargin) : 0) +
            Math.max(spotUp, outsideRead, swing ? 0.19 * clamp((space - 1.4) / 1.08) * clamp((route.threat - 0.45) / 0.52) : 0) +
            .16 * (t.pass - .5) + (age>.38 && d>4.5 && (redirect || swing && p.receiving) ? .18*(p.play.relay-.5) : 0) +
            0.11 * (t.passIQ - 0.5) +
            0.14 * stalled * clamp((space - 0.92) / 1.1) +
            Math.max(escape, 0.16 * (pressured && space > 1.75),
              popRead ? (.16+.31*t.passIQ+.10*p.play.kick+(cleanPop ? .29*t.vision:0))*clamp((shotFit-.65)/.18)*clamp((space-1.75)/1.1) :
              movedOpen ? (0.11 + 0.14 * t.passIQ) * clamp((q.r.three - 0.68) / 0.15) *
                (route.canRecover ? 1-clamp(route.cost) : 1) : 0,
              shortRoll ? (0.26 + (gatherRead && screen.hit != null ? 0.07 * laneMargin : 0)) * clamp((space - 1.3) / 0.64) : 0) +
            (p.dead ? (jumper.afterBite ? 0 : .22) * (1 - stepShot) + (needsOutlet ? 0.26 * laneMargin : 0) : 0) +
            (pinned ? 0.13 * clamp((space - 1.1) / 0.8) : 0) -
            0.38 * rush +
            (lowPost ? 0.18*(1-route.cover) : signal === 'cut' ? 0.06 : -defer) +
            0.065 * (to === view.core && signal !== 'paint' && space > 1.38) -
            0.21 * (setting && !inside) -
            0.08 * margin -
            previousCost -
            (attackFirst ? (exploit ? 0.35 : 0.15) * (1 - 0.8 * stalled) : 0) -
            0.05 * !inside;
          // 被贴死时，有把握的短传能直接解除压力，即使接应人还要重新组织。
          const safety =
            stuck > 0 &&
            !clear &&
            !p.dead &&
            gap < 1.24 &&
            !urgency &&
            !route.alley &&
            dist(p, foot) < 5.65 &&
            space > 0.91 &&
            route.passLine >= route.passLimit
              ? stuck * (0.42 + 0.18 * laneMargin + 0.16 * clamp((space - 0.86) / 1.2) - 0.15 * clamp(route.cost))
              : -Infinity;
          // 已经吸走第二人时，直接衡量下一拍。战术、回传惩罚和继续运球的惯性
          // 都不该压过看得见的好球。传线越险、接球越晚，保留这次优势的把握越小。
          const transfer = escape>0 && !p.dead && !urgency && !route.blocked
            ? .41 + .62*route.threat + (attack.driving ? 1.09 : .92)*escape - route.cost - .2*route.arrival - skipRisk : -Infinity;
          // 发起交接和投篮助攻分开比较。接应人可继续组织，但不能穿过防守、连续原地互传或压过空篮。
          const give = returnRole && (!scan || !mem.onCatch) && !route.blocked && !inside && !recycle && !repeat && !route.alley &&
            q.visible && q.ready && relayTarget(p,q) && dist(foot,H)<8.6 &&
            currentSpace>1.08 && space>1.14 && route.passLine>route.passLimit+.12 && !route.canRecover;
          const organize = give ? resetRole*(.42 + .29*p.play.relay + .23*q.lead + .12*laneMargin)
            - route.cost - skipRisk - .14*route.arrival : -Infinity;
          // 常规传导先看接球人下一拍能做什么。没有投射、不能续攻的外线落点不抢短顺下和低位用球。
          const stranded = !inside && !cleanLook && !urgency && !p.dead && !pressured && !kick && !setting && !view.pick &&
            dist(foot,H)>4.85 && !route.alley ? q.support*clamp((.66-skill(q.r,dist(foot,H)))/.24) : 0;
          const reliefScore = reliefValue(view,q,route,defs,repeat);
          const rest = currentSpace>1.16 ? reliefScore : -Infinity;
          if (rest>0) available=true;
          else if (looking && reliefScore>0 && speed(q)>1.5 && space>currentSpace+.35) opening=q;
          // 直起被封时，能立即在外侧接球续攻的队友也值得分球。没有稳妥出球线就保留脚步。
          const kickOut = lookOut && route.inStride && !repeat && !recycle &&
            !inside && q.visible && q.ready && !route.blocked && !route.canRecover &&
            route.passLine>route.passLimit+.32 && currentSpace>1.32 && space>1.9 && route.riskLevel<=1 &&
            dist(foot,H)>d+.95 && dist(foot,H)<7.85 && route.threat>.55
            ? .29 + .58*route.threat + (.4*cost + .33)*t.passIQ - route.cost - skipRisk - .19*route.arrival : -Infinity;
          // 终结点比投篮，传到手的代价只扣一次。不让接球手的站稳奖励盖过明显更好的空位。
          const extra = !route.blocked && !urgency && !p.post && !p.stepped && !p.dead &&
            !inside && !repeat && !recycle && !route.canRecover && route.passLine>route.passLimit &&
            canJumpShoot(jumpTouch(q.r,route.arc)) && roomAtShot>2 && clock>route.arrival+.65 &&
            (p.receiving || !attack.driving) && !jumper.blocked && d>4.25 && selfRoom<2 &&
            net-selfThreat>threshold;
          // 接应价值已经扣过传球代价，再用受干扰的自投分封顶会让无关的横移反超。
          // 限于接球第一拍。已在运球组织时保留原来的比较，避免挤掉手递手和掩护。
          const redirectShot = extra ? (p.receiving ? net : Math.min(net,shot)) : -Infinity;
          // 背身时也走 deliveries 的视野、传线和回扑判断。只为可直接得分的切入或空位投篮比较一次。
          const feed = posting && timeToPass && !urgency && !route.blocked && !route.canRecover &&
            q.visible && q.ready && (pressured || !repeat && !recycle) && laneMargin>.12 &&
            (inside ? space>1.28 && currentSpace>1.05 : space>1.9 && currentSpace>1.7 &&
              dist(foot,H)<8.1 && shotFit>=.71);
          const arcFeed = feed && !inside && q.r.three>=.73 && view.physics.isThree(foot.x,foot.y) && space>2.12;
          // 已经吸引两人或推到传球区时，给能接稳的外侧出口留出权重。
          const releasePost = posting && timeToPass && q.visible && q.ready && !route.alley &&
            !route.blocked && !route.canRecover && !repeat && !recycle && laneMargin>.18 &&
            currentSpace>1.25 && space>1.42 && (pressured || mem.low.helpAt!=null ||
              d<5 && mem.low.depth-d>.75 && f-mem.low.start>42 && space>2.05);
          const postOutlet = releasePost ? .72+.26*(mem.low.helpAt!=null)+.36*t.passIQ+.19*laneMargin+.13*route.threat-route.cost-.22*route.arrival-skipRisk : -Infinity;
          const postValue = feed ? .45 + .5*(arcFeed && (pressured || d<5.5 || q.r.three>.85 && space>2.65)) + .7*inside + .36*route.threat + .34*p.play.kick + .19*t.vision +
            .17*laneMargin + .26*pressured + .12*route.cut - route.cost - .22*route.arrival - skipRisk : -Infinity;
          // 只给中近距离有空间要位的球员提前喂球。三米内用原有低位绕前、平传与补防判断。
          const depth = dist(foot,H);
          const postFeed = q.postBias>=.65 && timeToPass && q.ready && q.visible && !posting && !route.alley && !route.blocked && !route.canRecover &&
            !pressured && !urgency && !repeat && !recycle && !attacking && !following && !link && !view.pick && !view.manualWall && !p.exchange &&
            (signal==='auto' || view.paint===q.id || signal==='cut') && d>4.55 && depth>3 && depth<5.98 && dist(q,H)>3 && q.y<H.y &&
            currentSpace>.68 && space>.72 && route.passLine>route.passLimit &&
            defs.some(g=>g.visible && dist(q,g)<2.72 && dist(g,H)<dist(q,H)-.1) &&
            defs.filter(g=>g.age<8 && Math.min(dist(g,foot),dist(g,q))<2.15).length<2;
          const sealValue = postFeed ? .72+.75*q.postBias+.16*laneMargin+.15*t.passIQ -
            route.cost-.19*route.arrival-skipRisk : -Infinity;
          // 与原回传代价取大。缩减普通转移收益时，不能让原本更差的贴防跳投反超。
          const swingValue = value-.29*stranded;
          const floor = !jumper.blocked && (crowded || closeRisk>.5 || selfRoom<1.4)
            ? Math.min(swingValue,jumper.value+.01) : -Infinity;
          const ordinary = Math.max(floor,swingValue-Math.max(0,rotation-previousCost));
          const worth = Math.max(safety, ordinary, transfer, organize, rest, kickOut, redirectShot, postOutlet, postValue, sealValue);
          if (transfer>.86) kickWindow=true;
          const why = redirectShot === worth ? '扑防会赶到，转给出手空间更大的队友'
            : postFeed && sealValue === worth ? '防守在筐侧，提前喂给要位队友'
            : postOutlet === worth ? '背推受阻，交给空侧接应'
            : feed && postValue === worth ? (inside ? '背身看见篮下接应，传到空位' : '背身看见外线空位，分球')
            : rest === worth ? '体力不足，交给有空间的队友'
            : organize === worth ? '外线接应到位，交给队友发起'
            : kickOut === worth || transfer === worth || escape > .15 ? '补防封到起步点，分给外侧接应人'
            : movedOpen && !route.blocked ? (pop ? '防守收缩，传给外弹的掩护人' : '队友已换位，回传到空侧')
            : route.why;
          const reserve = canWait && held < patience ? waitValue : 0;
          // 贴身跟切时，提前量能把接球点算空，却不能保证球先过防守人的手。
          const tightCut = view.closedShot && reserve && route.cut && route.riskLevel === 4 &&
            currentSpace < 1.07 && route.passLine < route.passLimit + .13;
          const reject = route.blocked || (tightCut || worth <= reserve && route.riskLevel >= 3 ? '传球风险高于接应收益' : '');
          add('pass', worth, why, { ...route, targetThreat, net, threshold, extra, rotation, why, value: worth, sight: q.sight, relief: rest === worth }, reject);
          if (!reject && extra && !cleanPull) jumper.value = Math.min(jumper.value, selfThreat+threshold);
          if (
            lowTrap &&
            route.passLine < route.passLimit &&
            space > 2.5 &&
            q.age < 8 &&
            (!deniedOutlet || space > deniedOutlet.space)
          )
            deniedOutlet = { foot, space };
          // 只认真实、可送达的外线接应。同一个队友的不同传法不能叠加。
          if (give)
            guardOutlet = Math.max(guardOutlet, clamp((worth-.08)/.32));
          if (!reject && worth > bestValue) {
            bestValue = worth;
            bestMate = foot;
          }
        }
      }
      // 只在亲眼看见队友正跑开时护一拍。身边有逼抢、空篮、已能传球都不等。
      if (opening && !available && !clear && !open && !p.dead && gap>1.15 && clock>3 &&
          (mem.outletUntil==null || f<mem.outletUntil))
        add('wait',.85+.4*view.relief,'队友正摆脱，护球等传线打开',{route:'waitOutlet'});
      // 已能出球或进攻篮筐就不重新召集队友。手递手仍须当面看见接球人。
      const returnBall = returnRole && !guardOutlet && d >= 4.85;
      if (view.pick?.exchange && !pressured && !urgency && !p.dead && !open) {
        const { turn, exit, wide } = view.pick;
        const target = dist(p, turn) > 1.3 && (p.x - turn.x) * view.pick.side < 0 ? turn : exit;
        // 换防堵住原出口时，检查更宽的外肩。先看空位和边线，绕开后不折返。
        const path = lane(p, target, defs, 0.16);
        const outside =
          target === exit &&
          wide &&
          Math.abs(wide.x) < 6.75 &&
          dist(wide, H) < d - 0.25 &&
          dist(p, wide) > 1.3 &&
          !mates.some((q) => dist(q, wide) < 1.5) &&
          lane(p, wide, defs, 0.2) > 0.76;
        if (outside && (old?.route === 'wide' || path <= 0.55))
          add('move', 0.91, '换防堵内侧，沿外肩加速绕行', { route: 'wide', target: wide, sprint: true });
        else if (path > 0.55) add('move', 1.03, '沿递球队友外肩加速攻筐', { route: 'turn', target, sprint: true });
      } else if ((signal === 'auto' || signal === 'pick' || returnBall || link?.returnBall) &&
          !p.dead && !urgency && !view.pick?.roll) {
        // 第一步被堵、退回外侧或停下观察时，可在这次受阻中重新组织一次。
        // 只重新开放呼叫，仍由原有挡拆、递手、传球和持球动作比较。
        const regroup = !returnBall && signal==='auto' && clock>5 && !mem.progress.regrouped &&
          !paired && !following && !attacking && !p.exchange && !p.receiving && !clear &&
          (stalled>.32 || retreat>.35 && age>.85) && gap<2.25 && speed(p)<3.2;
        const begin =
          (!retreatShot || signal==='pick' || returnBall) &&
          !view.manualWall &&
          !view.pick &&
          (returnBall || f - mem.lastCall > 60) &&
          (!mem.pick || regroup) &&
          !mem.offered &&
          !pressured &&
          (returnBall || ((!p.receiving || signal === 'pick') && !clear && !open)) &&
          (returnBall || !behind) &&
          // 已有可利用的快速转移球，别让尚未开始的自发掩护抢掉这次窗口。
          bestValue < (returnBall ? 1 : signal === 'pick' ? .94 : .9) &&
          (clock > 3.8 || !clock) &&
          !options.some(
            (o) =>
              o.kind === 'pass' &&
              !o.blocked &&
              (o.receiveSpace > 2.65 || signal==='auto' && o.receiveSpace>1.65 &&
                o.passLine>o.passLimit+.22 && o.value>.84 && t.passIQ>.78 &&
                mates.some(q=>q.id===o.to && (q.r.three>p.r.three+.06 ||
                  room(defs,q)>o.receiveSpace+.85 && creator(q.r)>.5))) &&
              dist(o.target, H) < 7.8 &&
              mates.find((q) => q.id === o.to)?.r.three >= 0.73
          );
        // 取决策样本的低 16 位，让提挡节奏与同一拍用整个样本比较的传球意愿错开，不挪动碰撞或命中随机序列。
        const call = link || (begin && askForHelp(view, mates, around, gap, age, handler, returnBall,regroup,
          mem.screenRhythm ??= (view.sample()*65536)%1));
        // 刚清球就约好递手时，普通组织回传只说明传得过去。接应人已真正跑空才提前交球。
        const mate = call && mates.find(q=>q.id===call.mate);
        const release = call?.returnBall && resetTouch(p) &&
          (!returnRole || guardOutlet && mate && dist(p,mate)>2.4 && options.some(o=>
            o.kind==='pass' && !o.blocked && o.value>.5 && o.receiveSpace>1.85 && !o.canRecover &&
            (o.to!==mate.id || room(defs,mate)>1.85 || scalar(mate,axis(mate,p))<1.4)));
        if (call && !release && (!pressured || call.exchange))
          useLink(view, add, call, mate, defs, gap, pressured, firstStep * (mem.screenRhythm ?? 0)**2);
      }
      if (lowTrap && !p.dead) {
        const step = deniedOutlet ? safe(p.x - 0.25 * shade, p.y - 1.4) : safe(p.x - 0.96 * shade, p.y - 0.56);
        const freeSide = room(defs, step, 0.16);
        add(
          'move',
          0.49 + 0.22 * t.pass + 0.16 * clamp(freeSide / 1.3) - 0.21 * clamp(age - 0.55),
          '两人夹击，侧移护球找接应',
          { target: step, sprint: false },
          freeSide < 0.66 || dist(p, step) < 0.45 ? '护球侧被堵住' : ''
        );
      }
      // 退运的落点按受阻那一步固定，不跟着球员每帧后移。再向篮筐推进后才重开这一选择。
      // 正面有补防时，仍能沿已经拉开的外肩冲过去；先看当前方向，再考虑退运。
      const edge = cover && speed(p) > 2 && offset(p, axis(p, project(p, 0.25)), 1.62);
      const escapeSide = edge && dist(edge, H) < d - 0.23 && lane(p, edge, defs, 0.25) > 0.81 &&
        room(mates, edge, 0.24) > 1.2 && defs.every(q => {
          // 斜切已过肩的追兵即便离外侧落点近，也不能当成正面墙。仍检查整段路径和追防能否反超。
          const u = axis(p, edge);
          const past = (p.x - q.x)*u.x + (p.y - q.y)*u.y;
          const along = past + .26*(scalar(p, u) - scalar(q, u));
          return dist(project(q,.26),edge) - .42*(1-q.certainty) > (past > .24 && along > .24 ? .81 : 1.24);
        });
      const met = cover > 0.55 && !escapeSide && !read && d > 3.08 && !usingScreen &&
        !pressured && (madeSpace || mem.startDepth - d > 0.86 || downhill > 2.6);
      const changing = reset && old?.route === 'reset' && !clear && budget > 0 && !pressured;
      const deep = reset ? reset.origin && canRegroup && old?.route==='reset' && clock>3.5 && !open &&
        !clear && !(escapeSide && downhill>1.55 && !attack.pinched) : jammed && (sealed || !escapeSide) && !read?.approach;
      if (
        !p.dead &&
        !urgency &&
        (deep || !reset?.origin && (met || changing || (stalled > 0.22 && !clear && gap < 1.55 && bestValue < 0.38 && d > 3.2))) &&
        d < 8.45 &&
        (!reset || f - reset.start < (deep ? 51 : 26))
      ) {
        // 退向侧翼时先看第一步能否脱开夹缝，再比落点的出球角度。不能只看终点空就穿人。
        const origin = reset?.origin || p;
        const wing = origin.x+2.55*Math.sign(origin.x);
        const options = deep ?
          [-1,0,1].map(flank=>safe(origin.x+1.8*flank,origin.y-2.45)).concat(
            offset(origin,axis(origin,H),-2.45),safe(wing,origin.y-.92),safe(wing,origin.y+.76)) :
          reset ? [reset.target] : [-1, 1].map((flank) => offset(p, h, -0.78, flank * 1.36));
        for (const next of options) {
          const space = room(defs, next, 0.2);
          const path = deep && lane(p,next,defs,.23,0);
          if (deep && (path<.63 || lane(p,next,mates,.23,0)<.68 || dist(next,H)<dist(origin,H)+1.18 ||
              reset && dist(next,H)<d-.15)) continue;
          if (
            space < 1.1 ||
            dist(next, p) < 0.48 ||
            room(mates, next) < (deep ? 1.12 : 1.6) ||
            dist(next, H) > Math.min(8.45, mem.progress.d + (deep ? 3.1 : 1.4))
          )
            continue;
          const angle = Math.max(0, ...fresh.map((q) => lane(next, q, defs, 0.34)));
          const regroup = deep ? .16*handler + .13*iq + .13*clamp(path) + .08*pressured :
            met || changing ? Math.max(cover, changing ? 0.63 : 0) *
            (0.11 + 0.23 * handler + 0.13 * iq) : 0;
          const escape = 0.33 + 0.16 * clamp(angle / 1.15) + 0.1 * clamp(space / 1.9) + regroup;
          add('move', escape + hold(next, 'reset') - (0.06 * dist(next, H)) / 8, '持球受阻，侧后退运换传球角度', {
            target: next,
            route: 'reset',
            sprint: false
          });
        }
      }
      // 正面被顶住时沿防守人肩线横移。朝篮筐的斜线仍然会撞上同一名防守人。
      // 持续观察横移能否打开新的短传角度，不把边界外的目标当作可走路线。
      // 远端受困时两侧退运点都可能越界。沿弧线往场内挪一步，重新找角度。
      if (stuck>.25 && !p.dead && !urgency && d>7.85 && bestValue<.38 && speed(p)<1.2) {
        for (const side of [-1,1]) {
          const spot=offset(p,h,.74,side*1.46);
          if (dist(spot,H)>8.35 || room(defs,spot,.22)<1.1 || room(mates,spot)<1.25 ||
              dist(p,spot)<.9 || lane(p,spot,defs,.24)<.63) continue;
          const line=Math.max(0,...fresh.map(q=>lane(spot,q,defs,.32)));
          add('move',.4+.18*clamp(line)+hold(spot,'circle'),'回到弧线附近寻找接应',{route:'circle',target:spot});
        }
      }
      if (stuck > 0.25 && !p.dead && !urgency && !clear && gap < 1.85 && bestValue < 0.48 && d > 2.64) {
        const shoulder = axis(p, around);
        for (const flank of [1, -1]) {
          const spot = offset(p, shoulder, -0.18, flank * 1.68);
          const along = axis(p, spot);
          const intoBody = shoulder.x * along.x + shoulder.y * along.y;
          if (dist(p, spot) < 1 || dist(spot, H) > Math.max(8.22, d + 0.15) || room(mates, spot, 0.22) < 1.2) continue;
          const space = room(defs, spot, 0.2);
          const line = Math.max(0, ...fresh.map((q) => lane(spot, project(q, 0.3), defs, 0.32)));
          const value =
            0.29 +
            0.17 * clamp(line) +
            0.11 * clamp(space / 1.4) +
            hold(spot, 'circle') +
            0.1 * clamp(scalar(p, along) / 2.6, -1, 1) -
            0.11 * clamp(dist(spot, H) - d) -
            0.36 * clamp((intoBody - 0.16) / 0.5);
          add('move', value, '从防守人身侧横移找接应', { target: spot, route: 'circle', sprint: p.stam > 35 });
        }
      }
      // 沿边线过人时先顺着边线再迈一步，收住横向惯性后才拐向篮下。
      if (f <= mem.run?.until && p.x * mem.run.x > 3.2 && mem.run.y > .25 &&
          Math.abs(p.x) > 6.15 && p.y < H.y-.8 && !p.dead && !pressured) {
        const target = safe(p.x, Math.min(p.y+1.45,H.y));
        if (lane(p,target,defs,.24) > .72 && room(mates,target,.23) > .9)
          add('move', 1.24, '沿边线继续推进', {route:'sideline', target, sprint:p.stam>26});
      }
      // 静止近防时比较运招与启动。外线接稳后即使防守沉退或脚下有速度，面筐偏好也参与第一步。
      // 只评价需要自己打开的路线，不重复扣已过肩、空篮或刚借掩护冲出的优势。
      const isolate = !usingScreen && !created && !clear && !p.receiving && !p.stepped && !urgency &&
        d>4.5 && speed(p)<2 && gap<2.15 && age>.4 && !behind;
      const faceUp = resetTouch(p) && (highReset || outsideArc) && !usingScreen && !created && !p.stepped && !urgency &&
        !runway && !attacking && !p.dead && !view.manualWall && !view.pick && d>4.5;
      // 未取得身位、正面仍有人守时，定点射手把继续突破同保留弧外出手比较。
      const preserveArc = signal==='auto' && outsideArc && !attack.beat && !runway && !behind &&
        !attacking && !attack.driving && !pressured && !urgency && (!p.afterClear || age>.65) && !usingScreen && !link &&
        (!view.afterCheck || age>.16 && !mem.pick) && !view.command && checked && d<p.range+.2 && gap>1.1 && age<1.6 && !stalled
          ? arcFit*p.play.spot*(1-p.play.drive) : 0;
      const driveBias = (p.play.drive-.5) * (faceUp ? .32*clamp((d-4.5)/1.25) : isolate ? .16 : 0);
      // 接应始终没出现时，逐渐放开持球移动，但仍积极比较可见的安全接应，不能站到读秒才处理。
      const resumeDrive = reset ? clamp((stalled-.1)/.35) : .8*stuck;
      const longCarry = resetRole * (.73 + .27*guardOutlet) * (1-resumeDrive*(1-guardOutlet));
      // 接应还在跑时换角度护球。只走一次短横移，落点不逐帧远移，避免原地等人或来回折返。
      if (longCarry && !guardOutlet && !link && !view.pick && !pressured && (age>.22 || mem.onCatch && checked) && !stuck) {
        const options = mem.showBall ? [mem.showBall] : [-1,1].map(side => offset(p,h,.12,1.14*side));
        for (const target of options) {
          if (Math.abs(target.x)>6.96 || room(mates,target)<1.45 || room(defs,target,.21)<1.12 || dist(p,target)<.38) continue;
          const line = Math.max(0,...fresh.filter(q=>relayTarget(p,q)).map(q=>lane(target,q,defs,.25)));
          add('move', longCarry*(.49+.21*clamp(line)), '侧移护球，找外线接应', {route:'showBall',target,sprint:false});
        }
      }
      // 正在走向既定的高位掩护时，按本次会合点判断是否过远，避免走到半途又被普通回撤判断拉回。
      const highMeet = link?.high && !link.using && options.some((o) => !o.blocked && o.route === 'showPick');
      const outer = highMeet ? Math.max(8.2, dist(link.spot, H) + 0.12) : 8.2;
      // 接球后跨进线只需一次起运。低控球的长途持球折价不应挡住这一步。
      // 空篮沿原路线继续冲筐。遇到协防则按当前脚下位置重新比较投传。
      const openDrive = runway && explosive>=.72 && d>2.75;
      const entryTouch = openDrive ? explosive : r.mid;
      const stepInside = mem.arcCatch && (outsideArc || openDrive) && age < (openDrive ? 1.2 : .7) && !action && !urgency &&
        !p.dead && !p.stepped && !p.post && !p.afterClear && (p.canHandle || p.canStartDribble) &&
        checked && !pressured && !crowded && !usingScreen && gap>2 && entryTouch>=.68 &&
        (p.receiving || old?.route==='forward' || old?.route==='clear')
          ? clamp((.77-r.three)/.04)*clamp((entryTouch-r.three-.035)/.085) : 0;
      // 只在原直线突破候选上比较接分球后外扑留下的路线，不另外发一份移动指令。
      const firstStepOpen = p.receiving && (catchFinish || (p.fromPost || p.finishFeed) && gap>1.8 && toRim>1.05 && attack.beat);
      const takeLane = firstStepOpen && !urgency && !catchFinish && !arcCatch && !usingScreen && !view.command &&
        !view.pick && !pendingRoll && !link && !pressured && !action && !attacking && !p.dead && d>3.25 &&
        lane(p,H,mates,.3)>1.24 && !open && r.lay>=.74;
      // 高倾向持球人可只运到制动点。走掩护时等到撞挡后，不抢队友的路线。
      const runnerIntent = view.physics.floatFit*clamp((p.play.floater-.32)/.56);
      const probeRunner = runnerIntent>.65 && !read && d>4.25 && d<7.6 && (!outsideArc || !shootingLane && !open) &&
        clock>3.5 && !pressured && !p.post && !p.dead && p.stam>22 && !view.command &&
        (!usingScreen || paired && screen.hit!=null && downhill>3 && !following) &&
        defs.some(g=>g.visible && (dist(g,H)<4.8 || scalar(g,axis(g,H))>2.5) && g.stun<.12);
      const probing = age < 0.45 && gap > 1.25;
      // 变向过肩后评估真实的下一步。还在横移就先沿纵向收脚，再转入篮筐方向。
      const downhillRun = attack.beat && attack.driving && runway && !p.dead && !pressured &&
        !attack.wall.length && !urgency && !planting && !(f <= mem.exchangeRun?.until) && downhill>2 && d>4.25;
      const curling = downhillRun && f <= mem.run?.until && turnsBack(mem.run,h) && h.y>.62 && p.vy>2;
      for (const sign of [0, 1, -1]) {
        const path = !sign && curling && downhill < .65*speed(p) ? {x:0,y:1} : h;
        let next = offset(p, path, Math.min(d, sign ? 1.36 : 1.94), sign * 1.44);
        // 侧面来人能封到直线路径时，比较同一步内避开他半个身位的落点。
        if (!sign && downhillRun && path === h && cover>0) {
          const spaceAt = a => Math.min(lane(p,a,defs,.31),room(defs,a,.26),room(mates,a,.2));
          const left = offset(p,h,1.94,.72), right = offset(p,h,1.94,-.72);
          const cut = spaceAt(left)>spaceAt(right) ? left : right;
          if (spaceAt(cut)>spaceAt(next)+.24 && scalar(p,axis(p,cut))>.62*speed(p)) next=cut;
        }
        // 横向晃开后，直奔篮筐会重新穿过领防的回追线。只修正原直线候选，沿空侧多走半步。
        let outsideHip=false;
        if (!afterCut && !sign && path===h && !usingScreen && !view.command && !link && !view.pick && !urgency &&
            p.handleEnd<.52 && madeSpace && !p.post && !p.dead && d>3.6 && around?.visible &&
            around.id===mem.dribble?.mark?.id && around.stun<=0 && !around.down && gap>1.25) {
          const side=(around.x-p.x)*h.y-(around.y-p.y)*h.x;
          const chase=-Math.sign(side)*(around.vx*h.y-around.vy*h.x);
          if (Math.abs(side)>1.05 && chase>1.65 && scalar(p,h)>1.2) {
            const wide=offset(p,h,1.76,1.05*Math.sign(side));
            const roomAhead=a=>Math.min(room(defs,a,.28),lane(p,a,defs,.27),room(mates,a,.22));
            if (roomAhead(next)<1.48 && roomAhead(wide)>Math.max(1.14,roomAhead(next)+.29) &&
                scalar(p,axis(p,wide))>0) { next=wide; outsideHip=true; }
          }
        }
        // 正面会相撞时，沿现有突破候选比较两侧外肩。队友已经占位或会被补防截住时保留传球。
        if (!sign && afterCut && !view.pick && !usingScreen && !curling && !planting) {
          let free=afterCut.path(next);
          if (free<1.48) for (const sd of [1,-1]) {
            const outside=offset(p,h,1.18,sd*1.74);
            const more=afterCut.path(outside);
            if (more>Math.max(1.06,free+.24) && dist(outside,H)<d-.58 &&
                scalar(p,axis(p,outside))>-.35) { next=outside; free=more; outsideHip=true; }
          }
        }
        const laneSpace = lane(p, next, defs, 0.31);
        const space = room(defs, next, 0.26);
        const advance = clamp((d - dist(next, H)) / 1.8);
        // 过掉第一人不等于直冲仍有优势。另一人已堵住下一步时，去掉额外的直线加成。
        // 远端回防可能堵住最后一步，眼前仍有完整助跑道时先运入合法起步范围，下一拍重新读人。
        const build = !sign && !clear && !usingScreen && checked && !p.dead && !p.post && !urgency &&
          !pressured && !attack.wall.length && attack.driving && downhill>4 && downhill>.82*speed(p) &&
          d>3.75 && d<5.55 && p.stam>18 && gap>2.45 && laneSpace>1.6 && space>1.95 &&
          room(mates,next,.25)>1.3 && r.dunk>.76 && p.play.dunk>.58;
        const direct = sign === 0 && (clear || build) && !(attack.driving && kickWindow && attack.wall.length && space<1.55);
        const route = direct ? 'clear' : sign ? 'angle' : 'forward';
        // 只走到线内的急停点，追防能挡住后面的长突破，未必赶得上这一步。
        const foot = !sign && stepInside && (openDrive ? next : offset(p,h,Math.min(1.4,Math.max(.72,d-6.05))));
        const entry = foot && !view.physics.isThree(foot.x,foot.y) && room(mates,foot,.24)>1.2 &&
          lane(p,foot,defs,.23)>1.12 && room(defs,foot,.24)>1.3 ? stepInside : 0;
        const why = build ? '守将还在回追，带到起步点再看' : entry ? (openDrive ? '接球后篮下畅通，直接冲筐' : '接球后往里运一步，进入擅长的中距离') :
          direct ? '篮下有路，继续攻筐' : sign ? '从防守侧面找突破口' : '向篮筐推进';
        let keepEdge = 0;
        if (advantage) {
          const u = axis(p, next);
          const lead = (p.x - primary.x) * u.x + (p.y - primary.y) * u.y;
          const gain = scalar(p, u) - scalar(primary, u);
          const ahead = clamp((lead + 0.2 * gain) / 0.46);
          keepEdge = advantage * ahead * clamp((laneSpace - 0.5) / 0.86) * clamp(advance * 1.6);
        }
        // 起步和斜切同样可以加速。沿已选路线跨过防守肩膀前保持连续加速，遇到夹击再减速。
        const burst =
          p.stam > 17 &&
          !p.dead &&
          (direct ||
            d < 5 ||
            laneSpace > 1.15 ||
            (sign && !pressured && advance > 0.28 && space > 0.87 && (r.hnd > 0.63 || laneSpace > 0.7)));
        // 运招刚结束，惯性仍在。第一步沿空侧出招，避免先减速再横穿追防人的身体。
        const exitSpeed = scalar(p, axis(p, next));
        const burstEdge =
          f - mem.lastHandle < 36 && !pressured && speed(p) > 1.7
            ? 0.22 * clamp(exitSpeed / 3.2, -1, 1) * clamp((space - 0.72) / 0.7)
            : 0;
        // 空道能持续才值得保留。与运招出速、过肩优势择高，补防来得及仍计入原有代价。
        if (direct && downhillRun) {
          const roomAhead = clamp((space-1.13)/.81)*clamp((laneSpace-.94)/.73);
          const drive = (.22+.52*p.play.drive+.34*explosive)*roomAhead;
          keepEdge = Math.max(keepEdge,drive-burstEdge);
        }
        // 运进抛投区只需冲到制动点，不必把篮下也看成空道。真正收球前逐拍复查。
        if (budget && !outsideArc && clock>2.2 && !pressured && !p.post &&
            d>4.25 && p.play.floater>.35 && p.stam>22 && !usingScreen &&
            laneSpace>.94 && space>1.22 && advance>.5 && !view.command && !read &&
            (!sign || !open && p.play.floater>.47 && advance>.68) &&
            defs.some(g=>g.visible && dist(g,H)<3.7 && Math.abs(scalar(g,h))<3.1)) {
          const intent=clamp((p.play.floater-.32)/.36)*view.physics.floatFit;
          keepEdge=Math.max(keepEdge,1.36*intent*clamp((space-1.16)/1.1)*budget-burstEdge);
        }
        if (probeRunner && !sign) {
          const step=clamp(d-4.35,.42,1.35);
          const at=offset(p,h,step), dt=step/Math.max(4.5,downhill);
          const gapAt=Math.min(room(mates,at,dt),room(defs,at,dt));
          if (lane(p,at,defs,dt)>.9 && gapAt>1.08) {
            const keep=runnerIntent*clamp((gapAt-1.08)/.53)*clamp((p.stam-22)/12)*(1-stalled);
            keepEdge=Math.max(keepEdge,2.18*keep-burstEdge);
          }
        }
        const continueDrive = attack.absorb && exitSpeed>3 && advance>.36 && space>.98 && laneSpace>.82;
        const exit = stuck * retreat * (sign === 0 ? 0.18 : -0.22) + (d > outer && advance > 0.35 ? 0.38 * advance : 0);
        // 退运换角度后仍没有可用的接应，已经提速就保持空侧推进，不为低收益转移再次停住。
        const resume = reset && !guardOutlet && !pressured ? .2*clamp((downhill-2.5)/2)*clamp(laneSpace-.5) : 0;
        const value =
          (direct && rim.blocked ? rimEdge : 0) + burstEdge -
          // 过掉领防后的侧移要看能否绕过补防，不能只靠第一步速度不断抢回持球权。
          (sign && !urgency && kickWindow ? .29*collapse*clamp((1.55-space)/.93) : 0) -
          cover * (sign || usingScreen ? 0 : clear ? 0.36 : 0.16) +
          (exploit && laneSpace > 0.7 ? 0.16 * advance * clamp(exitSpeed / 3.5, 0.3, 1) : 0) +
          exit + resume +
          bonus(dist(next, H)) * 0.65 +
          keepEdge +
          0.35 -
          0.31 * stalled * !direct -
          0.24 * stuck * !direct * clamp((1.23 - gap) / 0.44) +
          0.18 * explosive -
          .92 * longCarry * (1-entry) +
          entry * (.44+.14*(openDrive ? p.play.drive : p.play.pull)+.16*(1-p.play.spot)) +
          driveBias - 1.12*preserveArc*advance -
          // 低控球球员不该把带球绕过面前防守人当成和后卫一样可靠的选择。
          0.28 * clamp((0.78 - r.hnd) / 0.22) * clamp((2.4 - gap) / 0.9) * (d > 3.4 && !clear) +
          0.09 * r.hnd +
          0.11 * advance +
          0.16 * clamp(space / 1.85) +
          0.13 * direct +
          0.18 * (direct && behind && d < 4.7) -
          0.3 * clamp((1.26 - laneSpace) / 1.15) -
          0.15 * clamp(1.55 - room(mates, next, 0.18)) +
          0.045 * (p.style === 'slash') +
          hold(next, route) +
          // 读秒时若本人没有可靠的跳投，优先往前多攻一步。最后一拍仍保留抢投。
          (urgency && weakSpot && !rush ? .4*advance : -.3*urgency) -
          0.23 * (d < 1.8);
        add(
          'move',
          direct && takeLane ? Math.max(value,1.19+.23*r.lay) : value,
          direct && takeLane ? '接到分球，顺着扑防身后直攻篮筐' :
          outsideHip ? '领防横追，沿外肩保持突破空间' : keepEdge > 0.062 ? '已过领防，从补防空隙继续攻筐' : why,
          { route, continueDrive, target: entry ? foot : next, sprint: !!burst, curl:!entry && !sign && curling },
          dist(p, next) < 0.24 ? '已经到位' : ''
        );
      }
      const inTurn = paired && exploit && screen.hit != null && f - screen.hit < 36 && !pressured;
      // 射手接球或从掩护里出来，先看扑防会不会从身前掠过。沿弧只追一次落点，
      // 不预订投篮，下一拍对手若已追到、传线打开或出现空篮，立即重新比较。
      // 横移前几拍若正面仍有人能封到一步内，沿弧线移动继续参与比较，避免刚下球就丢掉撤出路线。
      const readyArc = outsideArc && closeout<.4 && (old?.route!=='arcSlide' || frontGap>1.35) && (open || readyCatch || !jumper.blocked && shootingLane && likelyGap > 1.35);
      // 过肩时没有直达篮筐的路线，射手可先横移到另一侧，防守能追上就继续运传。
      const peel = paired && screen.hit!=null && f-screen.hit<42 && !attack.trapped && !beat && !clear && !highMeet;
      // 线外试探结束仍正对领防，保留一次横向运球寻找急停点的选择。
      const probeOutside = checked && outsideArc && age>.16 && age<2.2 &&
        !attack.driving && !behind && !following && !highMeet && signal==='auto';
      // 接球或试探后踩进长两分，普通射手只需用运球退回弧外，不要求会高难度后撤。
      const stepOut = !outsideArc && !behind && !attack.driving && !following && signal==='auto' && scalar(p,h)<2.35;
      // 沿弧侧移时保留一条更短的切线。射手试探方向取决于防守站位，不预订出手。
      // 叫挡的第一拍还没有 link。领防仍守在正中时，优先让已可执行的掩护发起。
      const shaded = around && Math.abs((around.x-p.x)*h.y-(around.y-p.y)*h.x)>.4;
      const lateral = around?.visible && gap<2.14 && flareFit>.32 && signal==='auto' && !behind && !following && !view.manualWall &&
        !view.pick && !link && !p.afterClear && !open && !view.afterCheck && age<3.5 && !mem.arcSlide &&
        (shaded || !options.some(o=>!o.blocked && o.route==='showPick'));
      // 变向仍在弧外，守将落在侧面，继续沿弧运开到能急停的位置。已经有直达空篮的路线时不折返。
      const pullSide = arcCraft>.24 && madeSpace && !usingScreen && !p.receiving && p.stam>25 &&
        d>6.28 && d<7.97 && gap>1.08 && gap<2.55 && !mem.arcSlide;
      const slide = old?.route==='arcSlide' && elapsed<.54;
      // 接稳后若只差半步到弧外，按接投分工比较这一步，不能覆盖强侧突破和抢钟。
      const slideFit = stepOut && mem.onCatch && (p.receiving || slide) && d>6.03 ?
        Math.max(arcFit,spotArc(p)) : arcFit;
      if (!readyArc && (!p.afterClear || age>.65) && slideFit>.46 && (mem.onCatch || created || lateral || peel || probeOutside || stepOut || slide) && (slide || !mem.arcSlide) &&
          !p.stepped && !p.dead && !p.post && !pressured && !p.exchange && !view.command &&
          (peel || lateral && !inTurn || !usingScreen && !inTurn && !link) && !rollMan && !planting && !attacking && !runway &&
          (!view.afterCheck || (probeOutside || pullSide) && !mem.pick) && !urgency && !retreatShot && !stalled && !attack.beat &&
          d>5.83 && d<8.55 && gap>.96 && p.stam>21 && clock>3 && checked &&
          (p.canStartDribble || p.canHandle) &&
          !options.some(o=>o.kind==='pass' && !o.blocked && (o.extra || o.value>1))) {
        const azimuth = Math.atan2(p.x,H.y-p.y);
        const standing = room(defs,p,.32);
        const bend = Math.atan2(2.25,d);
        for (const turn of (slide ? [0] : lateral || pullSide ? [-bend,bend,0,-.18,.18,-.32,.32,-.44,.44] : [0,-.18,.18,-.32,.32,-.44,.44])) {
          const a=azimuth+turn;
          // 朝篮筐有惯性时给收脚留出余地，保留本人射程上限。
          const tangent = (lateral || pullSide) && Math.abs(turn)===bend;
          const radius = Math.min(p.range,tangent ? 7.28 : 7.12+.24*clamp(scalar(p,h)/2));
          const spot=slide ? old.target : { x:radius*Math.sin(a), y:H.y-radius*Math.cos(a) };
          // 边线保护会把向外运的球员推回。底角半步踩线时沿边线上提到弧外，
          // 不要求横跨边线保护，也不让投篮结算代替实际走到弧外。
          if (!slide && !turn && stepOut && mem.onCatch && Math.abs(spot.x)>6.6 && p.y>9.7) {
            spot.x=Math.sign(p.x)*6.48;
            spot.y=H.y-Math.sqrt(radius*radius-spot.x*spot.x);
          }
          const span=dist(p,spot);
          if (span<.32 || Math.abs(spot.x)>7.03 || spot.y>13.2 || dist(spot,H)>p.range ||
              !view.physics.isThree(spot.x,spot.y) || lane(p,spot,defs,.32)<.73 ||
              room(mates,spot,.28)<1.9 || lane(p,spot,mates,.32)<1.15) continue;
          const space=Math.min(room(defs,spot)+.65,room(defs,spot,.32));
          if (space<2.05 || !slide && turn && !tangent && space<standing+.35) continue;
          if (tangent && (space<2.2 || scalar(p,axis(p,spot))<-.92 || room(mates,spot,.32)<2 || lane(p,spot,defs,.3)<.86)) continue;
          // 转身代价不能吞掉接球空位。空位长两分只在往外一步仍能站稳时让位。
          if (stepOut && open && (space<2.85 || span>1.85)) continue;
          const extraPoint = stepOut ? clamp((space-2.14)/.84)*clamp((1.92-span)/.75) : 0;
          const value=tangent
            ? .64+Math.max(flareFit,pullSide ? arcCraft : 0)*(.83+.76*clamp((space-2.2)/1.35))+.1*clamp(scalar(p,axis(p,spot))/3)
            : .46+slideFit*(.55+.64*clamp((space-2.05)/1.1)+.4*(1-p.play.drive)+.94*extraPoint)-
            .24*clamp(-scalar(p,axis(p,spot))/3)-
            .06*span+(slide?.22:0);
          // 接球后两边同样空，优先保留下一步的横移空间，避免正面追防把人挤到底线。
          const edgeCost = outsideArc && mem.onCatch && !slide && !tangent
            ? .09*clamp((Math.abs(spot.x)-5.45)/1.3) : 0;
          add('move',value-edgeCost,'避开正面扑防，沿弧横移找三分机会',{route:'arcSlide',target:spot,sprint:span>1.12});
        }
      }
      // 正面贴住，或同向追防会赶上收球时，评估自己能否主动退到弧外。
      // 先看当拍空间与出手窗口，再由真实动作包试算落点，突破偏好不等于不会后撤。
      const chasePull = around && gap < 2.36 && scalar(around,h)>1 && downhill>1.25 && selfRoom<1.62;
      const escapePull = !outsideArc && (gap<1.48 || chasePull) && !clear && !link && !following &&
          around && ((around.x-p.x)*h.x+(around.y-p.y)*h.y)>.77*gap
        ? clamp((r.hnd-.75)/.13)*clamp((r.three-.74)/.09)*clamp((p.play.create-.4)/.4)
        : 0;
      const considerArc = !saveHandle && (p.kit.arcAdjust >= .35 || escapePull>.25) && !p.post && !p.dead && !pressured && !behind && !runway && !attacking &&
          !readyArc && !separate && !p.exchange && !view.pick?.exchange && !rollMan && action?.kind !== 'useScreen' &&
          around?.visible && !around.stun && !around.screened && around.z <= .12 &&
          !mates.some(q => q.visible && dist(q,H) < 2.15 && room(defs,q) > 1.68);
      if (considerArc && (p.canHandle || p.canStartDribble && p.receiving && !outsideArc) &&
          !(inTurn && (beat || clear)) && !(clear && downhill > 1.2 && mem.startDepth - d > .84) &&
          !(following && signal === 'pick') && !(link && !paired))
        arcStep(view, mem, around, defs, mates, carryDir, add, escapePull);
      // 正面被堵时先探到后撤的起步点。路线打开或有人接应，原有的突破、投传仍参与比较。
      if (considerArc && (!view.afterCheck || signal==='iso') && gap>1.48 && Math.abs(p.x)<6.55 && p.kit.arcPull >= .5 && !inTurn && !link && !carryDir && !clear && !open &&
          (!following || old?.route === 'probeArc') && d > 5.95 && d < 8.18 &&
          gap > 1 && gap < 2.6 && clock > 3 && p.stam > 26 && age < 2.45 && !mem.handles &&
          !options.some(o => o.route === 'arcStep' || o.route === 'probeArc')) {
        const side = (around.x-p.x + .14*around.vx)*h.y - (around.y-p.y + .14*around.vy)*h.x;
        const shade = Math.abs(side) < .48 ? .58*p.hand : 0;
        const target = offset(p,h,1.18,clamp(side*1.4 + shade,-.94,.94));
        if (lane(p,target,mates,.24) > .85 && (room(defs,target,.2) > .58 || old?.route === 'probeArc') && signal !== 'pick') {
          // 两种起手都可行时只在第一次观察取一次倾向，不随每帧抛硬币。
          const lean = (mem.probe ??= view.random()) * .206;
          const stay = old?.route === 'probeArc' && elapsed < .53 && d > 6.10 && Math.abs(side) < 1;
          add('move', .42 + (.46 + .15*clamp(gap-1.55) + lean)*p.kit.arcPull + (stay ? .79 : 0), '试探一步，读防守人退还是跟', {route:'probeArc',target,sprint:false});
        }
      }
      const dribble =
        !p.post && (!mem.low || mem.low.done) && action?.kind !== 'useScreen' &&
        !separate &&
        !inTurn &&
        around &&
        !saveHandle && p.canHandle &&
        !p.dead &&
        !pressured &&
        !behind &&
        !urgency &&
        !open &&
        !(signal === 'pick' && (following || link || rollMan)) &&
        changePace(view, mem, around, defs, mates, carryDir, afterCut);
      if (dribble) {
        const setting = options.some((o) => o.link || o.route === 'turn' || o.route === 'wide');
        const closeout = gapShot < (setting ? 1.72 : 2.08) && gap < (setting ? 2.25 : 2.45) && !following && !clear && d > 3.35;
        const shoulder = dribble.faced && !setting && !link && !rollMan && !clear && !following &&
          !mem.handles && gap < 2.24 && bestValue < 0.77 && dribble.opening > 0.42;
        // 绕开正面防守是基础脚步。控球属性更多决定能否再接招，不能让中等控球的侧翼反而比中锋更不敢运。
        const takeSide = shoulder && dribble.basic && speed(p) >= 1.6 && d >= 4.7;
        const control = Math.max(takeSide ? 0.64 : 0, clamp((r.hnd - 0.56) / 0.21));
        const hangRead = mem.dribble?.variant === 'hang' && p.handleEnd < 0.4;
        const recheck = hangRead && !dribble.counter && gap > 1.45 && !stuck;
        const recover = mem.dribble?.mark?.id === around.id && p.handleEnd < 0.54 &&
          dribble.turn && !clear && !setting && !link && !rollMan && gap < 2.12 &&
          bestValue < 0.80 && dist(around, mem.dribble.mark) > 0.42;
        const probe =
          closeout &&
          !link &&
          !rollMan &&
          bestValue < 0.78 &&
          !pressured &&
          !urgency &&
          !mem.handles &&
          d > 4.6 &&
          (p.pos === 'PG' || p.pos === 'SG' || r.hnd >= 0.74);
        const counter =
          mem.handles === 1 &&
          dribble.pick !== mem.dribble.mv &&
          closeout &&
          !setting &&
          p.stam > 28 &&
          gap < 1.9 &&
          !mem.onCatch &&
          d > 4.2 &&
          control > 0.68;
        const reaction = mem.dribble?.mark;
        const shifted = reaction?.id === around.id && (dist(around, reaction) > .46 || Math.abs(around.vx-reaction.vx) > 1.35);
        // 刹停后防守人迎面扑出，只有活球且外肩能通过时才提高续突意愿。
        const chase = mem.dribble?.mv==='stepback' && p.handleEnd<.38 && !p.dead && !p.gathered && !setting && !link &&
          closeout && around.visible && scalar(around,axis(around,p))>2.4 && dribble.opening>.5;
        const repeat = clamp(1 - (f - mem.lastHandle) / 38) * (shifted || counter ? 0 : 1);
        const release = mem.handles && !clear && !open && !paired && !following ? clamp((bestValue-.62)/.37) * .15*t.passIQ : 0;
        const press = !setting && !following && !rollMan && !link && !clear && gap < 2.16 &&
          d > 4.15 && d < 7.85 && p.stam > 25 && bestValue < .78 && control > .68;
        add(
          'handle',
          .21 + (isolate ? .16*(p.play.create-.5) : 0) - .52*longCarry - (d > 7.25 && gap > 1.83 ? .42*p.kit.stepThree : 0) +
            (shoulder ? takeSide ? 0.18 + 0.18 * clamp((0.75 - r.hnd) / 0.17) : dribble.basic ? 0.18 : 0.1 : 0) -
            0.23 * !!recheck +
            0.26 * !!recover + .19*control*!!chase +
            (probe ? 0.12 * control : 0) +
            0.245 * closeout * control -
            0.32 * (1 - control) +
            0.26 * stuck * control -
            0.19 * repeat - release +
            (press ? (.14 + .08 * !!shifted) * control : 0) -
            0.1 * (p.style === 'post') +
            0.13 * stalled * control +
            0.35 * r.hnd +
            0.09 * (p.style === 'chain') +
            // 招式内先选能拉开空间的一侧，再用这个落点与传球、直接出手比较。
            0.085 * clamp(dribble.score) + .71*dribble.pullWindow -
            0.15 * (dribble.pick === mem.dribble?.mv) -
            0.15 * clear +
            0.09 * control * (probe && !setting),
          dribble.why,
          dribble
        );
      }
      // 两线都被封时，给正在跑出的队友留一拍。即使余光隔帧采样也不会突然改为强投。
      // 没有进展时收回等待选项，让合法投传竞争，不让固定等待分把弱投手困到读秒。
      const showing = needsOutlet && f - mem.gather.showing < 14;
      const canReset = canWait && held < patience + (showing ? .52 : 0);
      const protect = canReset ? waitValue : p.dead ? 0.05 : probing ? 0.4 : 0.12;
      if (canReset && !jumper.blocked) jumper.blocked = '收球被封，仍有时间找接应';
      // 投传和终结都已估完。除最后一拍或停球后确无出路，弱项跳投不参加自主选择。
      if (weakSpot && !rush && !jumper.blocked && (!p.dead ||
          options.some(o => !o.blocked && (o.kind === 'finish' || o.kind === 'pass' && o.value > protect))))
        jumper.blocked = '该区域投射不足，继续攻筐或找队友';
      if (!needsOutlet || jumper.blocked) add('wait', protect, p.dead ? '停球护球，寻找接应角度' : '护球观察队友');
      // 肩侧来人封投篮时，未启动的中距离持球人也能虚晃向前。已过人或正顺势冲筐就继续攻。
      const shoulder = d < 6.75 && gap < 2.05 && !behind && !driving && speed(p) < 1.5 && !fromAction;
      // 突破刚选择自己攻时，原防线未变就继续。高速推进时身侧的追兵也不能触发额外收球。
      if (!keepDrive && !open && !link && !following && !inTurn && !view.pick?.exchange && !pressured) {
        const near = canStepInside(p.foot,d) && (attack.wall.length || speed(p)<=5.2) &&
          !behind && !read && !paintProbe && !view.manualWall &&
          (!fromAction || d<4) && (!clear || !driving && gap<1.85 && !p.finishPlan?.lay) &&
          (d>=2.75 || !options.some(o=>o.kind==='fake' || o.kind==='finish' && !o.blocked && o.value>1.08));
        const ordinary = (!clear || shoulder) && !carryDir;
        if (near || ordinary) offerFake(view,mem,mates,defs,around,age,add,clear,ordinary,near);
      }
      const scanMate = mates.find((q) => !q.visible);
      const look = rollMan
        ? rollMan
        : lowTrap
          ? deniedOutlet?.foot || outlet
          : scanMate && age < 1.1 && gap > 1.25
            ? scanMate
            : bestValue > 0.7 && bestMate
              ? bestMate
              : age < 0.45 && fresh.length < 2
                ? { x: -p.x * 0.45, y: 9.2 }
                : H;
      const seekOutlet = lookOut && mates.some(q=>q.age<9 && scalar(q,axis(p,q))>1.45) || jammed || deep || (longCarry && !guardOutlet) || (stalled > 0.6 && bestValue < 0.38);
      // 被堵的远端传线即使分值相对较高，也不能一直盯着它。视线跟上主动跑出来的接球人。
      let receiver = (canReset || seekOutlet || looking) && (bestValue>.35 ? bestMate : outletLook());
      // 眼前这一侧没有安全线，沿底线转头看另一侧。扫视点只取决于本人和已经看见的队友。
      if ((view.closedShot || jammedCatch) && canReset && bestValue < waitValue && mates.length < 2) {
        const side = Math.sign(p.x - (mates[0]?.x ?? H.x)) || Math.sign(p.x) || 1;
        receiver = { x: side * 6.6, y: 8.5 };
      }
      // 退运时只见到远端队友，又没有安全传线，转头看一次退出方向。看到队友后才算传球。
      const glance = deep && reset && f-reset.start<22 && mates.length<2 && bestValue<.35;
      mem.focus = xy(glance ? old.target : receiver || (scan && !pressured && !seekOutlet ? H : look));
      // 出挡后短暂回看射手最后出现的方向。没有重新看到人时，传球仍由 deliveries 挡掉。
      if (!glance && split && partnerRead && f-screen.split<48 && !receiver && !urgency && !open &&
          (partnerRead.r.three>=.73 || partnerRead.r.mid>=.76) && dist(partnerRead,H)>4.2 &&
          scalar(partnerRead,axis(partnerRead,H))<1.2 && (!clear || drawHelp || cover>.25 || d>4.8 && t.passIQ>.75))
        mem.focus = xy(partnerRead);
      // 新增的背身入口不抢已经能扣的球，保留对位小个时的直接终结。
      const bias = mem.low?.bias ?? seekPost(p,around,mem.postRoll,mem.startDepth);
      // 已有安全出球时，别高速抱球直撞贴身防守。只重估普通上篮，保留读防后的脚步与强攻。
      if (!rim.blocked && !action && !urgency && !view.manualWall && !gatherRead && gather?.v==='normal' &&
          speed(p)>3.6 && around?.visible && dist(p,around)<p.foot.radius+.22 && meetsChest(p,h,[around]) &&
          options.some(o=>o.kind==='pass' && !o.blocked && !o.alley && !o.canRecover &&
            o.receiveSpace>1.65 && o.passLine>o.passLimit+.14 && o.value>.3)) rim.value-=.3;
      const canDunk = gather?.v==='stand' || gather?.v==='dunk' && (!rim.blocked || d<3 && cost<.25);
      // 在外围接球时先用普通运球靠近适合背打的一侧。前路打开、已有配合或久推不进就交还常规判断。
      // 洗球后已有明显控球优势的外线正绕肩，不临时拆掉手递手。
      const exchangeStart = bias && view.afterCheck && options.some(o=>o.route==='offer' && !o.blocked &&
        fresh.some(q=>q.id===o.link?.mate && creator(q.r)>handler+.34 && q.passIQ>.85));
      const easyFeed = bias && options.some(o=>o.kind==='pass' && !o.blocked && !o.canRecover &&
        o.receiveSpace>(o.inside?1.52:3) && o.passLine>o.passLimit+.18 && o.value>.79 &&
        fresh.some(q=>q.id===o.to && room(defs,q)>(o.inside?1.25:2.8) && (o.inside || q.r.three>.75)));
      const freeToPost = !urgency && !p.dead && !p.stepped && !mem.feint && !link && !following &&
        !view.manualWall && !view.pick?.exchange && !p.exchange && !pendingRoll;
      // 擅长低位的球员在要位区已接到球时，继续由身体接触决定是否背推。
      // 已有接投或运入中投区的空当，保留第一步和紧接的急停。
      const enterMid = r.three<.77 && r.mid>=.8 && r.mid>r.three+.08 && p.play.post<.75 &&
        (mem.arcCatch && (stepInside || age<1.2) || p.receiving && d>5.25 && gap>2);
      const seek = bias && !(mem.glance && f<=mem.glance.end+3) && !enterMid && !firstStepOpen && !(view.afterCheck && view.core===p.id && p.play.post<.75) && !(arcCatch && (r.three>=.8 || likelyGap>1.55)) && freeToPost && !exchangeStart && !easyFeed && !mem.low && !pressured && !view.pick && !action &&
        !(canDunk && (!rim.blocked && cost<.25 || d<2.25)) && !attacking && !runway && !readClear && !reset && !paintProbe && p.stam>20 && clock>3.4 &&
        view.requested==null && age<2.7 && stalled<.72 && !(signal==='pick' && rollMan);
      // 已用一次扫视试探时，先完成眼前突破口的判断，不在扭头途中切回远距离背打。
      if (seek && r.post>=.72 && d>3.6 && d<10.5 && (!clear || d>5.8 && gap<2.4) && !(open && inRange && shotSkill>.74)) {
        const side = Math.sign(p.x) || (around?.x>0 ? -1 : 1);
        // 盯防贴上三分线时从侧面入位，不在弧顶直接转身。
        const across = around && (around.y-p.y)*h.x-(around.x-p.x)*h.y;
        const angle = d>6.4 && gap<2.65 && around?.visible ? -(Math.sign(across)||side)*1.6 : 0;
        const target = offset(p,h,d-3.4,angle);
        if (room(mates,target,.22)>1.55 && lane(p,target,mates,.24)>.82 && gap>.85) {
          const value=.68+.78*bias+.12*(old?.route==='postEntry')-.12*stalled;
          // 刚错肩时身体仍在前冲。以当前速度再核一次，让它走到侧面才重新直线要位。
          const closing=around?.visible && gap<1.65 && scalar(p,axis(p,around))>2.6 &&
            meetsChest(p,axis({x:0,y:0},{x:p.vx,y:p.vy}),[around]);
          if (closing || meetsChest(p,axis(p,target),defs)) {
            // 目标是背身接触。贴到能落背身时让真正的背打、传投先比；还在外围则错肩入位。
            const shoulder=offset(p,h,.34,-(Math.sign(across)||side)*.52);
            if (room(mates,shoulder,.12)>1 && !meetsChest(p,axis(p,shoulder),defs))
              add('move',value-.36,'错肩靠近低位，给背身留出身位',{route:'postEntry',target:shoulder,sprint:false});
          } else add('move',value,'偏好背打，运向侧面找接触点',{route:'postEntry',target,sprint:d>6.6});
        }
      }
      const lowMatch = d<=3.95 && interior(p) || !enterMid && d<=5.25 && !usingScreen && !open && !clear && !canDunk;
      const bodyUp = seek && (!clear || d>2.6 && gap<1.42 && !attack.beat ||
        p.play.post>=.75 && d<5.25 && gap<1.75 && !attack.beat) &&
        (!open || !inRange || shotSkill<.75 || gap<1.85);
      if (freeToPost && (posting || !pressured && (bodyUp || lowMatch)))
        postOption(view, mem, defs, mates, h, d, add, pressured, bias);
      // 侧退第一步未脱离包夹时，变向或斜突也须看实际去路，别径直撞回刚躲开的防守人。
      if (deep && reset && d<dist(reset.origin,H)+1.2 && options.some(o=>o.route==='reset' && !o.blocked)) {
        for (const o of options) {
          if (o.blocked || o.command || !o.target || !(o.route==='angle' || o.kind==='handle')) continue;
          const cut = lane(p,o.target,defs,.22,0);
          o.value -= .34*clamp((.92-cut)/.36);
        }
      }
      // 运球发起者可以先看一眼空侧，和其他选项一起比较。只花一次观察时间，
      // 不预订下一招。队友真跑空了仍可传球，领防移步后也能改从另一边突。
      let lookOff;
      if (!p.dead && !p.busy && !p.post && !p.receiving && !view.pick && !link && !view.command &&
          !view.afterCheck && !options.some(o=>o.link && !o.blocked) && !mem.handles && !mem.feint &&
          !open && !behind && !pressured && clock>5 && d>4.6 && gap>(mem.glance ? 1 : 1.4) &&
          gap<2.5 && speed(p)<2 && r.hnd>.76 && t.passIQ>.72 &&
          mem.passRoll<.32*t.pass+.25*p.play.create && (!mem.glance || f<mem.glance.end)) {
        const move=options.find(o=>!o.blocked && o.route==='angle');
        const across=q=>h.x*(q.y-p.y)-h.y*(q.x-p.x);
        lookOff=move && fresh.find(q=>(!mem.glance || mem.glance.to===q.id) && dist(p,q)>3 &&
          Math.abs(across(q))>.55*dist(p,q) && room(defs,q,.12)>1.7 && lane(p,q,defs,.16)>.68);
        if (lookOff) {
          const follow=mem.glance && options.find(o=>!o.blocked && o.kind==='handle' && !o.route);
          const entry=options.find(o=>!o.blocked && o.route==='postEntry');
          add('wait',Math.max(move.value,follow?.value||0,entry?.value||0)+.06*t.pass,'看向空侧，观察领防是否抢线',{route:'lookOff'});
        }
      }
      // 只在尚未下球、正面有人守且准备自己找角度时试探。沿用本次触球的选择，
      // 下一拍重新比较所有机会，射程内放空、顺下或真传球都可以直接结束试探。
      if (p.canProbe && !view.command && !view.manualWall && !link && !clear && !p.dead && !attack.beat &&
          !attack.trapped && !view.pick?.contact && !freeRim && clock>4 && d>4 && speed(p)<2.35 &&
          gap>.92 && gap<2.65 && age<.5 && !open && !readyCatch &&
          !(shootingLane && likelyGap>1.35 && !jumper.blocked && d<=p.range)) {
        const g=nearest(defs.filter(m=>m.visible && !m.stun && dist(m,H)<d-.35),p);
        const move=options.filter(o=>!o.blocked && !o.command && !o.link && (o.kind==='move' || o.kind==='wait'))
          .sort((a,b)=>b.value-a.value)[0];
        if (move && g && dist(g,p)<2.72 && !mem.probe && age<.29 && !lastShow) {
          const across=q=>h.x*(q.y-p.y)-h.y*(q.x-p.x);
          const exits=view.showBusy ? [] : fresh.filter(q=>q.ready && q.id!==view.planted && q.id!==view.requested &&
            dist(p,q)>2.4 && dist(p,q)<8.6 && dist(q,H)<8.25 && Math.abs(across(q))>.46*dist(p,q) &&
            room(defs,q,.1)>.9 && lane(p,q,defs,.14)>.44);
          const rank=q=>room(defs,q,.1)+lane(p,q,defs,.14)+.12*Math.abs(across(q));
          const q=exits.sort((a,b)=>rank(b)-rank(a))[0];
          const roll=(mem.passRoll*479)%1;
          const fake=q ? .09+.24*t.passIQ+.16*p.play.create : 0;
          const jab=.06+.22*r.hnd+.16*p.play.drive;
          const side= -Math.sign(across(g)) || Math.sign(p.x) || 1;
          mem.probe={at:f,mark:g.id,to:roll<fake ? q.id : null,
            jab:roll>=fake && roll<fake+jab, dir:{x:h.x*.8-h.y*.6*side,y:h.y*.8+h.x*.6*side}};
        }
        const test=mem.probe;
        if (move && test && g?.id===test.mark) {
          const q=fresh.find(m=>m.id===test.to && m.ready);
          if (q && f-test.at<14 && p.shown<.96 && (!lastShow || lastShow.at===test.at))
            add('wait',move.value+.04,'向接应侧亮球，观察领防',{route:'probePass',target:xy(q)});
          else if (test.jab && test.at===f)
            add('wait',move.value+.04,'三威胁试探步，读领防重心',{route:'jab',gesture:test.dir});
        }
      }
      const out = finish(mem.focus, attack.driving && attack.beat && collapse > 0 && attack);
      if (out.route==='probePass') {
        const {to,mark}=mem.probe;
        const g=defs.find(m=>m.id===mark);
        mem.presented??={at:f,to,mark,from:xy(g),point:out.target,drive:false,
          guards:defs.filter(m=>m.visible && dist(m,p)<3.6 && dist(m,H)<d+.35).map(m=>({id:m.id,...point(m)}))};
        out.look=out.target;
        out.offerBall={...out.target,high:false};
      }
      if (out.route==='arcSlide') mem.arcSlide=true;
      if (out.route==='arcLook') {
        mem.arcScan ??= f;
        out.look = mem.focus = xy(H);
      }
      if (out.route==='postEntry') out.look=mem.focus=xy(around || H);
      if (out.kind === 'post') {
        mem.low ??= {start:f, depth:d, bias, fakes:p.postFakes};
        const scanPost = pressured || !mem.low.kind;
        const openSide = scanPost && mates.filter(q=>q.age<10 && room(defs,q,.2)>1.95 &&
          lane(p,q,defs,.24)>.74 && (dist(q,H)<3 || q.r.three>=.75 && dist(q,H)<7.85))
          .sort((a,b)=>room(defs,b,.2)-room(defs,a,.2))[0];
        const read = openSide || bestValue>.7 && bestMate || scanMate || bestMate || outlet;
        out.look = mem.focus = xy(scanPost && read || H);
      } else if (mem.low) mem.low.done = true;
      if (out.route === 'reset') mem.progress.reset ??= { start: f, target: out.target, origin: deep && xy(p) };
      if (out.kind === 'handle') out.look = mem.focus = xy(around);
      if (out.kind === 'fake') {
        const paint = out.route === 'pump' ? { count: paintProbe?.count || 0, seen: false } : null;
        mem.feint = { mark: out.mark, paint };
        out.look = mem.focus = xy(defs.find(q => q.id === out.mark) || around);
      } else if (paintProbe && out.route !== 'pumpRead') paintProbe.closed = true;
      out.passRead = fresh.length
        ? '看见 ' + fresh.length + ' 名队友'
        : mates.length
          ? '只记得队友之前的位置'
          : '视野中未发现队友';
      if (out.link && (out.link.returnBall || !scan || gap < 2.65)) out.look = xy(mates.find((q) => q.id === out.link.mate) || H);
      if (view.pick?.early && !open && !clear && (out.kind === 'move' || out.kind === 'wait')) {
        const slipping = mates.find(q => q.id === view.pick.s && q.age < 10);
        if (slipping) out.look = xy(slipping);
      }
      if (out.route === 'waitOutlet') {
        mem.outletUntil ??= f+18;
        out.look = xy(opening);
      }
      if (out.kind === 'pass') out.look = xy(out.target);
      if (out.route==='lookOff') {
        mem.glance ??= { to:lookOff.id, end:f+18 };
        out.look=xy(lookOff); out.showLook=true;
      } else if (mem.glance) mem.glance.end=Math.min(mem.glance.end,f);
      if (out.kind==='finish' && !out.command) present(out,false);
      else if (out.kind==='move' && (!p.receiving && !open || d<4.6 && scalar(p,h)>.35)) present(out,false);
      if (out.kind==='move') steerDrive(view,out,defs,mates);
      return out;
    }
    const holder = fresh.find((q) => q.hasBall);
    // 对有球人的停滞只使用自己连续看到的推进轨迹。靠近球侧的人上提，另一人继续拉开。
    if (holder) {
      const observed = dist(holder, H);
      if (!mem.leader || mem.leader.id !== holder.id || mem.leader.depth - observed > 0.68 || f - mem.leader.seen > 24) {
        mem.leader = { id: holder.id, depth: observed, at: f };
      }
      mem.leader.seen = f;
    }
    if (holder) {
      mem.ball = { ...xy(holder), f };
      mem.focus = xy(holder);
    }
    const last = mem.ball && f - mem.ball.f < 42 ? mem.ball : null;
    const ball = holder || last || { x: 0, y: 5.8 };
    const wing = fresh.find((q) => q !== holder && !q.hasBall);
    const side = Math.sign(p.x) || -Math.sign(ball.x) || Math.sign(p.vx) || 1;
    const congest = room(mates, p) < 3.05 || gap < 1.65;
    const showLane = holder ? lane(holder, p, defs, dist(holder, p) / 13) : 1.15;
    const free = gapShot > 2.05 && showLane > 0.85 && dist(ball, p) > 2.5;
    // 站位以脚下的实际三分线为准。接应点与推进路线分开判断。
    const arc = view.physics.isThree;
    const readyArc = arc(p.x, p.y) && d < 7.75;
    const readyMid = p.catchZone==='mid' && r.mid>=.75 && view.physics.legendMid(p);
    const set = free && (d < 2.8 || readyMid || (shooter && readyArc));
    add('wait', set ? 1.1 : free ? 0.6 : 0.23, set ? '留在空位接球' : free ? '保持接应距离' : '观察持球人和追防');
    const play = view.pick;
    const call = view.link;
    // 与外线持球人挤在同侧时，先让出突破和传球走廊。分开后再去篮侧接应。
    const strongSide = holder && p.x*holder.x>0 && d>3.5 && dist(holder,H)>3.8 && dist(p,holder)<4.4;
    const finisher = rimFinisher(p) && !strongSide;
    // 只用自己看到的防线。对手提前护筐时非射手留在短传距离，射手仍可选外弹。
    const rolling = play?.s === p.id && play.roll;
    if (view.approaching === p.id && holder && old?.from && old.forPlayer === holder.id && !urgency &&
        (signal === 'auto' || signal === 'pick')) {
      const mark = nearest(defs,holder);
      if (mark) earlyScreen(p,holder,mark,defs,mates,old,add,signal);
    }
    // 已经顺下或高速切入时保持路线，不能突然改跑短角，让持球人的提前量落空。
    const rangeFirst = p.play.spot>p.play.roll && r.three>=.77 || r.mid>=.85 && r.mid>explosive-.05;
    const turningOut = rolling && (play.afterExchange || rangeFirst && !play.early) && elapsed<.16 && speed(p)<2.5;
    const committed = (old?.route === 'roll' && !turningOut) || (d < 5.8 && scalar(p,h) > 3.2);
    if ((!finisher || rolling || signal==='cut') && holder && !holder.gathered && !shooter && !urgency && !committed &&
        (rolling || (!call && !play && (signal === 'cut' || signal === 'auto'))) &&
        d > (rolling ? 3.8 : 2.9) && dist(holder,H) > 3.6) {
      const flank = rolling ? -play.side : side;
      const rim = { x:flank*1.25, y:11.6 };
      const sealed = defs.some(q=>q.stun<0.14 && dist(q,H)<Math.min(signal==='cut' ? 4.8 : 4.65,d-0.85) && lane(p,rim,[q],0.15)<1.16);
      const staying = old?.route==='short' && elapsed<0.62;
      if (sealed || (staying && lane(p,rim,defs,0.21)<1.5)) {
        const u = axis(holder,H);
        for (const [x,y] of view.shortSpots) {
          const spot = { x:flank*x, y };
          const range = dist(holder,spot), space = room(defs,spot,0.24);
          const near = staying && dist(old.target,spot)<0.1;
          const width = Math.abs((spot.x-holder.x)*u.y - (spot.y-holder.y)*u.x);
          if (space<(near ? 1.06 : 1.5) || range<2.6 || width<1.85 ||
              room(mates,spot,0.26)<2.25 || lane(p,spot,mates,0.3)<0.74 || lane(p,spot,defs,0.3)<0.7) continue;
          // 空切被提前封住，先离开拥挤的切入线。传球线未打开的空侧点作为次选，出球仍由持球人另判。
          const closed = lane(holder,spot,defs,range/14)<(near ? 0.6 : 0.85);
          if (closed && (signal !== 'cut' || !sealed || d < 5)) continue;
          const cost = (closed ? 0.18 : 0) + 0.025*dist(p,spot) + 0.053*dist(spot,H);
          const value = (rolling ? 1.59 : 1.32) + 0.08*Math.min(space,2.5) - cost + hold(spot,'short');
          add(dist(p,spot)<0.45 ? 'wait' : 'move', value, '防守先占篮下，缩短切入留出传球角度',
            { route:'short', target:spot, sprint:dist(p,spot)>1.8 });
        }
      }
    }
    if (play?.s === p.id) {
      // 持球人已越过身侧，领防没有撞上掩护，沿用顺下动作而不再等到掩护超时。
      const passed = finisher && !play.contact && !play.exchange && holder && d>4.5 &&
        dist(holder,H)<d-.55 && scalar(holder,axis(holder,H))>1.55;
      if (play.roll || passed) {
        const target = safe(-play.side * 1.22, 11.7);
        const seal = room(defs, target, 0.23) < 2.05 || lane(p, target, defs, 0.48) < 0.91 ||
          room(mates, target, 0.35) < 2.16;
        const staying = old?.route === 'pop';
        // 侧翼接投、肘区中投与顺下同拍比较。掩护后已冲出身位就不倒跑，搭档往里切则让开突破线。
        const downhill = holder && scalar(holder,axis(holder,H))>2 && dist(holder,H)<d+.75;
        const yielding = play.afterExchange && holder && gap>1.4 && p.play.spot>p.play.roll;
        const canPop = (holder || last) && p.stam > 12 && !urgency && d > 4.1 && (!committed || staying) &&
          (staying || seal || downhill || yielding || room(defs,ball)<1.23 ||
            rangeFirst && !play.early && gap>1.3 && room(defs,target,.34)<2.75);
        if (canPop) for (const three of [true,false]) {
          const shot = three ? r.three : r.mid;
          if (shot < (three ? .73 : .76)) continue;
          const radius = three ? 7.03 : 5.08;
          const pop = perimeterLane(p, ball, mates, defs, old, 'pop', play.early, radius, play.afterExchange);
          if (!pop || pop.split && room(defs,target,.34)>2.75 && ((play.afterExchange ? gap<1.12 : dist(ball,p)<1) || p.play.roll>=p.play.spot)) continue;
          // 搭档已经沿这一侧突破，不和他挤同一条跑道。跑开后也不为新落点急转掉头。
          if (!play.early && dist(p,ball)<1.3 && ball.hasBall && scalar(ball,axis(p,pop.target))>1.65 &&
              dist(project(ball,.25),pop.target)<dist(p,pop.target)-.45) continue;
          if (!play.early && staying && speed(p)>3 && scalar(p,axis(p,pop.target))<-.5) continue;
          const same = staying && dist(old.target,pop.target)<.65;
          const arrived = three === outsideArc && dist(pop.target,p)<.54;
          const fit = .24*clamp((shot-.7)/.2) + (three ? .17*p.play.spot : .08*p.play.pull)
            - .11*clamp((explosive-shot)/.16) - .12*p.play.roll;
          // 投射强于冲筐、顺下路上已有协防时，给外弹留出实际转身和跑开的时间。
          const touch = !play.early && rangeFirst && (seal || !play.afterExchange || yielding || room(defs,target,.34)<2.3) ? clamp((shot-.73)/.16)*
            (.14*seal+.12*clamp(pop.value)+.1*clamp((shot-explosive+.05)/.21)) : 0;
          const value = .97 + fit + touch + .09*seal + .06*!!downhill + .11*clamp(pop.value) + .16*same;
          // 两个线外点之间的直线会切进线内。远端横移先沿圆弧切线跑，接近落点再收脚。
          const run = dist(p,pop.target);
          const via = three && d>6.4 && run>1.5
            ? offset(pop.target,axis(H,p),Math.min(1.3,run*run/(2*d))) : null;
          add(arrived ? 'wait' : 'move', value, three ?
            (arrived ? '三分线外站稳接应' : '掩护后外弹到三分线') :
            (arrived ? '中距离站稳接应' : '掩护后拉开到中投空位'), {route:'pop',target:pop.target,via,sprint:!arrived});
        }
        add('move', 1.23 + .14*(p.play.roll-.5)*!!canPop + .07*(p.type === 'lob' && !seal), '掩护后转身顺下', { route: 'roll', target, sprint: true });
      } else add('screen', 1.24, '稳住掩护，等待队友绕肩', { route: 'ballScreen', mark: play.mark, forPlayer: play.h });
    } else if (call?.mate === p.id) {
      const owner = mates.find((q) => q.id === call.h && q.age < 14);
      if (owner) {
        const u = axis(owner, H);
        if (call.exchange) {
          // 外围交还球权时，从外肩稍远处绕入。让跟防先落在身后，再由持球人检查真实交接点和传线。
          const target = call.returnBall
            ? offset(owner, u, -1.12, -call.side * .68)
            : offset(owner, u, -.97, -call.side * .48);
          add('move', 1.06, '从持球人背侧绕肩接球', { route: 'take', target, sprint: true });
        } else {
          const mark = nearest(defs, owner);
          if (mark) {
            // 高位掩护贴近领防人的外肩，向持球人一侧多走半步，等其站稳再绕肩。
            const depth = dist(mark, H);
            // 防守人沉退就绕向他的前肩，保持一臂内能挡到。对手收得更深时仍可就地接应。
            const front = call.high && depth < 6.4 && dist(p, mark) < 3;
            let target = !call.high ? offset(mark, u, -0.2, -call.side * 0.78)
              : front ? offset(mark, axis(mark, H), -0.74, -call.side * 0.4) : offset(mark, u, -0.54, -call.side * 0.62);
            // 远处先跑向约好的外肩，接近后按眼前的领防人微调。站定和撞挡仍看真实身体位置。
            if (call.high && dist(p,mark)>3 && dist(owner,call.spot)>.6 && (dist(call.spot,H)>9.4 || Math.abs(call.spot.x)>3)) {
              const shoulder = offset(call.spot,axis(call.spot,H),1,-call.side*.45);
              const lead = clamp((dist(p,mark)-3)/3)*clamp((dist(owner,call.spot)-.6)/1.3);
              target = safe(target.x+(shoulder.x-target.x)*lead,target.y+(shoulder.y-target.y)*lead);
            }
            const edge = call.high ? Math.min(6.8, depth + 0.52) : 0;
            // 点名高位挡拆时持球人主动贴肩，已挨近也可以刹停，避免两人反复让位。
            const space = call.high && call.signal === 'pick' ? 0.78 : 0.85;
            const relation = { route: 'ballScreen', mark: mark.id, forPlayer: call.h };
            if (dist(mark, p) < (call.high ? 0.93 : 1.01) && dist(owner, p) > space && dist(p, H) > edge)
              add('screen', 1.16, '守住领防人侧面', relation);
            else add('move', 1.08, '赶到领防人侧面', { ...relation, target, sprint: true });
          }
        }
      }
    }
    const driving = holder && dist(holder, H) < 7.7 && scalar(holder, axis(holder, H)) > 1.55;
    // 终结者刚在外线接稳或清完球时，先让组织者接球。避免一边上提，一边把接应人留在远侧做掩护。
    const early = holder && relayRole(view,holder) && clock > 4 && !play && !call && dist(holder,H)>=4.85 &&
      (!driving || resetTouch(holder) && lane(holder,H,defs,.24)<1.25);
    if (!p.dead && p.stam > 8 && !call && !play && !(early && resetTouch(holder) && relayTarget(holder,p)) &&
        signal !== 'iso' && signal !== 'paint' && signal !== 'pick') {
      const support = mates.filter((q) => q.visible || (q.id === old?.forPlayer && q.age <= 6));
      // 跑动者已越过掩护点时，仍给追防人留下撞到掩护的时间。
      for (const q of support) {
        // 持球人已停球或已指定空切时，不额外发起有球掩护，仍可帮无球队友挡追防。
        if (q.hasBall && (q.gathered || signal === 'cut' || view.approaching != null && view.approaching !== p.id)) continue;
        // 接应型内线在底线深侧控球时，留出转移球的出口，避免自发上挡把跟防人也带进来。
        if (q.hasBall && q.support>.35 && q.y>10.5 && dist(q,H)>4.85) continue;
        const continuing =
          old?.forPlayer === q.id &&
          old.mark !== undefined &&
          elapsed < 0.53 &&
          defs.find((g) => g.id === old.mark && g.age < 7 && dist(q, g) < 3.2 && dist(g, p) < 2.65);
        const defender = continuing || nearest(defs, q);
        if (!defender || (!defender.visible && !continuing) || dist(q, defender) > (continuing ? 3.2 : 2.25) || dist(p, q) > 6.5)
          continue;
        const running = speed(q) > 1.1;
        const u = running ? axis(q, project(q, 0.24)) : axis(q, H);
        const rel = axis(q, p);
        const inPath = rel.x * u.x + rel.y * u.y;
        const tCross = (scalar(defender, axis(defender, p)) * dist(defender, p)) / (speed(defender) ** 2 + 0.001);
        const meet = project(defender, clamp(tCross, 0, 0.46));
        const along = scalar(defender, u);
        const tail = running && !q.hasBall && along > 1 && (q.x - defender.x) * u.x + (q.y - defender.y) * u.y > 0.14;
        const intersects = tail && tCross > 0.06 && tCross < 0.58 && dist(p, meet) < 0.88;
        const needed = q.hasBall
          ? dist(q, H) > 3.6
          : running && ((inPath > 0.32 && dist(q, p) > 1.05) || intersects || (continuing && tail));
        const onSide = Math.sign((p.y - defender.y) * u.x - (p.x - defender.x) * u.y) || side;
        const pick = offset(defender, u, running ? 0.64 : 0.22, onSide * 0.69);
        if (finisher && (dist(pick,H)>5.65 || d>6.1 || !continuing && driving && d<4.1)) continue;
        const distance = dist(p, pick);
        const planted = intersects || (dist(p, defender) < (q.hasBall ? 1.1 : 1.42) && dist(p, q) > 0.85);
        const holdScreen = old?.kind === 'screen' && old.mark === defender.id && elapsed < 0.51;
        const relation = { mark: defender.id, forPlayer: q.id, route: q.hasBall ? 'ballScreen' : 'offScreen' };
        const handlerClose = q.hasBall && dist(q, p) < 3.45 && dist(q, defender) < 1.78;
        const value =
          0.35 +
          0.12 * handlerClose +
          0.45 * strength +
          0.12 * r.str +
          0.13 * running +
          0.14 * !q.hasBall +
          0.11 * clamp(inPath) +
          0.13 * planted +
          0.09 * holdScreen -
          0.037 * distance -
          0.22 * shooter;
        const blocked =
          !needed && !holdScreen ? '队友还没跑向掩护侧' : d < 2.4 ? '留在篮下接应' : distance > 4.35 ? '赶不到掩护位置' : '';
        if (planted || holdScreen) {
          add('screen', value, '追防即将经过，站定掩护', relation, blocked);
        } else {
          const why = q.hasBall ? '靠近领防人提供掩护' : '赶到追防人前方掩护';
          add('move', value + hold(pick, relation.route), why, { target: pick, sprint: distance > 2.2, ...relation }, blocked);
        }
      }
    }
    // 只用刚看到的跑动预测交叉与顺下，不读取队友的候选动作。
    const other = wing || mates.find((q) => !q.hasBall && q.age < 10);
    const filling = other && (dist(other, H) < 3.1 || (dist(other, H) < 6 && scalar(other, axis(other, H)) > 1.65));
    const linked = !!(call || play);
    const reserved = call?.mate === p.id || play?.s === p.id || view.paint === p.id;
    if (holder && !reserved && !filling && !linked && !view.manualWall && !urgency && !holder.gathered &&
        (signal==='auto'||signal==='cut'||signal==='pick' && finisher) && d>1.24 && d<3.55) {
      const stay = old?.route==='slip' && elapsed<.5;
      const pocket = finisher ? rollPocket(p) : rimPocket(p);
      // 过肩后即使持球人减速，已经跟进的内线仍能切到协防人身后。
      const follow = finisher && old?.route==='low' && d<2.85 && Math.abs(holder.x)>1 &&
        room(defs,pocket) > 1.52 && lane(holder,pocket,defs,.22)>.8;
      const slip = p.x*holder.x<0 && dist(holder,H)<4.1 &&
        (stay || follow || driving && weakSide(holder,p,defs));
      const roll = finisher && p.stam>10 && p.y<H.y+.1 && (stay || scalar(p,h)>1.2 ||
        p.x*holder.x<0 && scalar(p,h)>-.35 && dist(holder,H)<4.3 && speed(holder)>2) && room(defs,pocket)>1.3 &&
        lane(p,pocket,mates,.28,0)>1.15;
      if ((roll || slip) && dist(holder,pocket)>1.95 && lane(p,pocket,defs,.26,0)>.85 && room(defs,pocket,.24)>1.32)
        add('move',1+.21*explosive+.13*t.move+.24*(finisher && (roll || follow || stay)),
          roll?'篮侧已空，顺势切到篮圈前接应':'防守人扑向球，沿弱侧底线接应',
          {route:'slip',target:pocket,sprint:roll && dist(p,pocket)>1.45});
    }
    // 同伴已经收球，射手留住能接投的空侧。冲筐的内线留在筐边接短传，不抢起跳通道。
    const attackingRim = holder && (holder.finishing ||
      driving && scalar(holder,axis(holder,H))>3.3 && !holder.gathered);
    if (attackingRim && !reserved && !linked && !view.manualWall && !urgency && dist(holder,H)<5.35 &&
        signal==='auto' && dist(holder,p)>2.25 && !committed && (showLane>.74 || holder.finishing && shooter)) {
      if (set && (readyArc && r.three>=.69 && d<7.3 || readyMid && lane(holder,H,[p])>2.2 || d<2.4))
        add('wait',1.43+.18*(readyMid?r.mid:readyArc?r.three:explosive),'收住脚等突破分球',
          {route:readyMid?'elbow':readyArc?'spread':'low',target:xy(p)});
      else if (r.three>=.7 && d>4.3 && d<8.4 && gap>.98) {
        let wing=offset(H,axis(H,p),7.02);
        // 传线被封时，横移让出角度也有价值。重新核对下一点的传线，不能沿用脚下的空档。
        const feed=target=>lane(holder,target,defs,dist(holder,target)/13);
        if ((gapShot<3.15 || showLane<1) && p.stam>10 && old?.route!=='slip') {
          const next=perimeterLane(p,holder,mates,defs,old,'spread');
          if (next && next.space>2.58 && dist(p,next.target)<3.25 &&
              (next.space>gapShot+.48 || showLane<1 && feed(next.target)>showLane+.36) &&
              feed(next.target)>.96) wing=next.target;
        }
        if (Math.abs(wing.x)<7.25 && wing.y<13.5 && room(defs,wing,.32)>1.9 && room(mates,wing,.3)>2.2 &&
            lane(p,wing,defs,.3,0)>.88 && feed(wing)>.96)
          add('move',1.24+.32*r.three,'沿空侧移动到接投距离',{route:'spread',target:wing,sprint:dist(wing,p)>1.8});
      } else if (!filling && d>2.1 && d<7.65 && p.x*holder.x<0 && explosive>.68 && r.three<.72) {
        const pocket=rimPocket(p);
        // 非投手在弱侧被放空时跟进到篮侧。远端切入还需核对与持球人和另一名队友的跑道。
        const cutIn=holder.finishing && d>3.75 && showLane>.74 && Math.abs(holder.x)>.65 && r.three<.69 &&
          explosive>.7 && p.stam>12 && gap>2.25 && old?.route!=='pop' &&
          dist(pocket,holder)>2.4 && room(defs,pocket,.35)>1.6 && lane(p,pocket,defs,.54,0)>.96 &&
          lane(p,pocket,mates,.5,0)>1.12;
        if (cutIn || showLane>.74 && d<5.1 && dist(pocket,holder)>2.35 && lane(holder,pocket,defs,.4)>.9 &&
            room(defs,pocket,.4)>1.9 && lane(p,pocket,defs,.38,0)>.88 && dist(p,pocket)<2.6)
          add('move',cutIn?1.21+.48*explosive:1.1+.34*explosive,'弱侧跟进接应收球同伴',{route:'slip',target:pocket,sprint:cutIn});
      }
    }
    // 已经朝底角加速时，允许边跑边回头看球。暂时背对持球人不能当作应该折回低位。
    if (!reserved && !linked && !view.manualWall && (signal==='auto'||signal==='cut') &&
        r.three>=.69 && d>3.05 && !readyArc && scalar(p,axis(H,p))>2.5 && p.y>9.6 &&
        (!holder || dist(holder,H)<4.5 && p.x*holder.x>0 && Math.abs(p.x)>Math.abs(holder.x)+.7)) {
      const corner={x:side*6.91,y:11.85};
      if (lane(p,corner,defs,.42,0)>.92 && room(mates,corner,.38)>1.9)
        add('move',1+.23*r.three,'沿底线拉开接投',{route:'corner',target:corner,sprint:true});
    }
    if (p.fromSpot && holder && !holder.gathered && !linked && !reserved && !urgency && !set &&
        p.stam > 11 && d > 4.5 && r.three >= 0.73 && signal !== 'paint' && signal !== 'iso') {
      const next = perimeterLane(p, holder, mates, defs, old, 'relocate');
      if (next && next.space > Math.max(2.05, gapShot + 0.38)) {
        const priority = 0.74 + 0.14 * t.move + 0.11 * clamp((r.three - 0.72) / 0.14) + 0.13 * clamp(next.value) +
          .25*arcPreference(p)*p.play.spot*clamp((next.space-2.05)/.9);
        add('move', priority, '出球后换角度接回', { route: 'relocate', target: next.target, sprint: true });
      }
    }
    const stretch = clamp((r.three - 0.7) / 0.16) * (1 - 0.36 * handler);
    const deep = p.y > 10.95 && Math.abs(p.x) > 6.55 && readyArc;
    const highSide = call?.highSide || play?.highSide || 0;
    const stationed =
      p.y > 10.65 &&
      Math.abs(p.x) > 6.12 &&
      shooter &&
      !reserved &&
      dist(ball, p) > 3.2 &&
      room(mates, p, 0.23) > 2.25 &&
      gapShot > 1.06;
    const pinned =
      around && gap < 2.25 && dist(around, H) > d - 0.62 && (showLane < 1.25 || scalar(around, axis(around, p)) > 1.5);
    const canCut =
      !linked &&
      !filling &&
      (!driving || dist(holder, H) > 6.3 || lane(p, H, [holder], 0.56) > 1.65) &&
      signal !== 'iso' &&
      signal !== 'paint';
    const slip =
      canCut &&
      pinned &&
      holder &&
      !urgency &&
      d > 3.7 &&
      dist(holder, H) > 4.25 &&
      room(defs, H, 0.25) > 1.55 &&
      (!other || dist(other, H) > d - 0.55 || speed(other) < 1.25);
    // 停球后不等常规上提时机。两人按自己看见的传球线和移动距离选近端接应，远端保留牵制。
    const squeezed = holder && signal==='auto' && !urgency && !reserved && !view.manualWall &&
      dist(holder,H)<4.35 && dist(holder,p)<2.45 && (gap<1.4 || showLane<.65) &&
      defs.filter(g=>g.visible && g.stun<.1 && g.screened<.1 && dist(g,holder)<1.83).length>1;
    // 在夹击站稳前先腾出直传角度。保留篮下接应、点名战术、顺下和已经能直接接球的站位。
    const spreading = old?.route==='spread' && elapsed<.58 && old.forPlayer===holder?.id;
    const denied = !free && !stationed && (gap<1.6 || showLane<.7);
    // 突破刚启动时，未参与掩护的射手就可以向弧外腾传球角度，不必等第二人完全夹上。
    // canCut 只表示允许切入。已经反切、有直达路线或执行顺下时才保留原跑道。
    const cutting = slip || (old?.route==='cut' || old?.motion==='backdoor') && elapsed<1.3 ||
      canCut && pinned && lane(p,H,defs,.44)>.9 && room(defs,H,.28)>1.45;
    // 弧外已有接球点、脚在底角或刚换持球人时保留传球目标，不为找三分反复换点。
    const perimeterFit = Math.max(arcPreference(p),spotArc(p));
    const seekArc = holder && age>.35 && !readyArc && !stationed && !set && !cutting && !pinned &&
      !committed && !filling && d>4.25 && d<6.75 && perimeterFit>.5 && p.play.spot>p.play.drive;
    const lift = seekArc && driving &&
      dist(p,holder)>2 && dist(holder,H)<5.9;
    const showing = holder && !reserved && !linked && !view.manualWall && !urgency && !set &&
      !holder.gathered && signal==='auto' && p.stam>11 && d>2.85 && d<8 &&
      old?.route!=='slip' && old?.route!=='roll' && old?.route!=='pop' && !committed &&
      (spreading || lift || dist(holder,p)<5.5 && p.x*holder.x>0 && (denied || Math.abs(p.x)>Math.abs(holder.x)+.35) &&
        driveHelp(holder,defs));
    if (showing && r.three>=.69 && (!readyArc || denied) && scalar(p,axis(p,H))<1.5) {
      const next = perimeterLane(p,holder,mates,defs,old,'spread');
      if (next && dist(next.target,p)>.35 && (dist(next.target,holder)>dist(p,holder)+.4 ||
          denied && next.space>gap+.55 && dist(next.target,holder)>3)) {
        const value = 1.03+.21*r.three+.14*p.play.spot+.1*t.move+.12*clamp(next.value)+.29*spreading;
        add('move',value,'协防收缩，横移拉开接球角度',
          {route:'spread',target:next.target,forPlayer:holder.id,sprint:true});
      }
    }
    // 看到持球人喘气时，沿用停球接应的验线和两人分工，不用等他原地受阻一秒多。
    const tiredLeader = holder?.winded && !holder.gathered && !p.fatigue && !committed && !reserved && !view.manualWall &&
      !linked && clock>2.2 && dist(holder,H)>2.65;
    const blockedLeader = holder && (squeezed || tiredLeader || mem.leader && f - mem.leader.at > 87 && room(defs, holder) < 1.48 ||
      old?.route==='outlet' && elapsed<.52 && !free && !urgency && !view.manualWall && !reserved);
    // 没有外线威胁、主要靠接球终结的内线，拉开的是突破通道。弱侧低位和正面顺下分开看。
    // 余光采样间隙只延续刚才的接应，不用旧位置发起新的跑位。
    const tracking = old?.route==='low' && elapsed<.55;
    const driver = holder || tracking && mates.find(q=>q.id===old.forPlayer && q.age<9 && q.hasBall);
    const weakLow = finisher && (signal==='auto' || signal==='pick') && !linked && !reserved && !view.manualWall && !blockedLeader &&
      !urgency && !filling && driver && !driver.gathered && view.approaching!==p.id && old?.kind!=='screen' &&
      p.x*driver.x<0 && dist(driver,H)<6.5;
    const driveMate=holder || old?.divePocket && mates.find(q=>q.id===old.forPlayer && q.age<9 && q.hasBall);
    const pocket=view.pocketRole===p.id && driveMate && !reserved && (!linked || !call && !play.roll && !play.exchange && dist(driveMate,H)<4.2) && !view.manualWall && !blockedLeader && !urgency &&
      (signal==='auto'||signal==='cut') && p.stam>10 && old?.kind!=='screen' && old?.route!=='roll' &&
      old?.route!=='pop' && !options.some(o=>o.route==='slip') &&
      divePocket(p,driveMate,other,mates,defs,old,elapsed);
    if (pocket) {
      const {target,length,value,via}=pocket;
      add(length<.38?'wait':'move',value,'突破启动，沿弱侧底线跟进接应',
        {route:'low',divePocket:true,target,via,forPlayer:driveMate.id,sprint:length>1.35});
    }
    const trail = !pocket && weakLow && !set && p.stam>10 &&
      d<8.1 && d>1.32 && Math.abs(driver.x)>.65 &&
      old?.route!=='roll' && !(old?.route==='cut' && committed) && !options.some(o=>o.route==='slip') &&
      (tracking && old.forPlayer===driver.id || driving || driver.z>.05 && dist(driver,H)<3.2);
    if (trail) {
      // 先绕到护筐人的外肩，不穿越队友。补防离开后，由原有的弱侧滑切再往筐边走。
      // 从三分线附近开始跟进时，先到短角。低位还没有传线时也能在这里保持宽度。
      for (const x of [2.12,3.15,4.25]) {
        const shortCorner = x>4;
        if (shortCorner ? d<3.8 : d>5.8) continue;
        const target = {x:side*x,y:11.6};
        const length = dist(p,target), time = clamp(length/5,.12,.54);
        const stay = tracking && old.forPlayer===driver.id && dist(old.target,target)<.25;
        if (!holder && !stay) continue;
        // 对手只要收住脚还能守住接球点，就先留在短角。延续跑位可容许传线短暂关闭。
        const open = Math.min(room(defs,target,time),room(defs,target,.18));
        const feed = lane(driver,target,defs,dist(driver,target)/14);
        const leaving = defs.some(g=>g.visible && dist(g,target)<2.6 && scalar(g,axis(g,driver))>1.6 &&
          dist(project(g,.25),target)>dist(g,target)+.4);
        if (dist(driver,target)<2.55 || room(mates,target,.28)<2.2 || open<(stay || leaving ? 1.18 : 1.6) ||
            !shortCorner && !stay && !leaving && feed<.65 || lane(p,target,mates,time)<1.05 || lane(p,target,defs,time)<.7) continue;
        const value = .92+.18*p.play.roll+.09*t.move+.1*clamp(feed)+.1*clamp(open-1.2)+
          .11*stay-.08*(x-2.12)-.026*length;
        add(length<.4?'wait':'move',value,shortCorner ? '在弱侧短角留出下一步跟进的空间' : '让开突破路线，在弱侧低位等短传',
          {route:'low',target,forPlayer:driver.id,sprint:length>1.4});
      }
    }
    // 已站定的掩护、停球接应和指定低位分工优先，普通卡位与主动滑切只选一种。
    const postUp = finisher && !reserved && !view.manualWall && !set &&
      !options.some(o=>!o.blocked && (o.route==='low'||o.route==='slip'||o.kind==='screen'));
    if (postUp) {
      // 持球人尚在外围时，可沿底线提前换到弱侧。不要等到他进了禁区才横穿篮下。
      const shift = holder && !holder.gathered && !blockedLeader && (signal==='auto'||signal==='pick') &&
        holder.x*side>1 && dist(holder,H)>4.5 && d<4.1 && !filling;
      for (const x of shift ? [-2.12,2.12,2.68,3.65,4.3] : [2.12,2.68,3.65,4.3]) {
        const target={x:side*x,y:x>4 ? 10.7 : 11.68};
        const length=dist(p,target), time=clamp(length/5,.12,.55);
        const stay=old?.route==='seal' && dist(old.target,target)<.4;
        const open=room(defs,target,.24);
        const width=lane(ball,H,[{...target,vx:0,vy:0,certainty:1}],0,0);
        if (x<0 && (open<1.45 || lane(p,target,defs,time)<.86)) continue;
        if (room(mates,target,.28)<2.25 || dist(ball,target)<2.55 || lane(p,target,mates,time)<Math.min(.94,room(mates,p)-.12) ||
            driving && width<1.9 || open<.58) continue;
        const value=1.1+.16*p.play.roll+.09*clamp(open-1)+.1*stay+.29*(x<0)-.19*(x>3)-.1*(x>4)-.02*length;
        add(length<.4?'wait':'move',holder?.gathered || blockedLeader ? Math.min(value,1.22) : value,'在篮侧卡位，等协防离开再顺下',
          {route:'seal',target,sprint:length>1.55 && p.stam>10});
      }
    }
    // 掩护结束后若正面被挡，先沿本侧绕回短角，再找传球角度。
    if (postUp && d>4.85 && !options.some(o=>o.route==='seal')) {
      const target = returnInside(p,ball,mates,defs);
      if (target)
        add('move',.94,'从侧面跟进到短角',{route:'seal',target,sprint:p.stam>10});
    }
    // 自由跑位与原有战术在同一轮比较。只延续上帧胜出的路线，停球救援、硬指令和掩护优先。
    const protectCorner = stationed && !pinned && (driving || showLane>.48 && (p.catchZone!=='mid' || free));
    const reading = holder && !holder.gathered && !blockedLeader && !reserved && !view.manualWall &&
      !protectCorner && dist(holder,H)>3.6 &&
      (!linked || shooter && d>4.2 && !stationed && !call?.exchange && !play?.exchange && !play?.roll) &&
      // 接球后的第一拍先保留原先的出球点，避免持球人刚决定传球时队友突然折返。
      (age>.35 || pinned && readyArc || d<3.2 || holder.human || old?.motion || p.catchZone==='mid' && !set) &&
      !urgency && (signal==='auto' || signal==='cut') && old?.route!=='roll' && old?.route!=='short' &&
      old?.route!=='pop' && p.stam>10;
    const read = reading && PH.game.offBallRead(p,holder,mates,defs,{
      play:p.play, move:t.move, iq, previous:old, driving, linked,
      canCut:canCut || !linked && !driving && old?.motion==='backdoor'
    });
    if (read && (!finisher || dist(read.target,H)<3.2) && (!linked || dist(read.target,holder)>3.4 && (!wing || dist(read.target,wing)>3.1))) {
      const {motion,target,why,value} = read;
      const route = motion==='backdoor' ? 'cut' : motion==='hold' && deep ? 'corner' : motion;
      add(motion==='hold' ? 'wait' : 'move', value, why, {
        route, motion, target, sprint: motion!=='hold' && p.stam>14 && (dist(p,target)>1.75 || motion==='backdoor')
      });
    }
    // 底线贴在一起时，先向外侧让出持球人的退运空间，仍在线内等回传。
    if (finisher && holder && !holder.finishing && !reserved && !linked && !view.manualWall && !urgency && d>3.6 &&
        p.x*holder.x>0 && dist(holder,H)<4.6 && dist(p,holder)<1.65 && holder.y>H.y-.45 &&
        Math.abs(p.x)>Math.abs(holder.x) && room(defs,holder)<1.45) {
      const target={x:side*6,y:11.7};
      if (dist(target,holder)>2 && room(mates,target,.22)>1.65 && room(defs,target,.2)>1.05 && lane(p,target,defs,.26)>.46)
        add('move',1.42,'底线腾出接应角度',{route:'outlet',target,sprint:true});
    }
    if ((holder?.gathered || blockedLeader) && !linked && !(free && d < 2.8)) {
      const corner = holder.gathered && !urgency && deepSide(holder) && room(defs, holder) < 1.85;
      const outlet = (q) => {
        const a = axis(q, holder),
          range = dist(q, holder);
        let best;
        // 近端挤在同一条底线时，可上提接球，给持球人留下沿底线退出的空间。
        const lift = squeezed && q===p && holder.y>10.5;
        // 长传需要收球，跟防人能回到接球点。近端在外肩斜向迎球，减少球在途时间。
        const meet = corner && holder.x * q.x > 0 && range > 4.5;
        for (const across of (lift ? ['lift',0,1.45,-1.45,2.65,-2.65] : [0,1.45,-1.45,2.65,-2.65])) {
          const point = across==='lift' ? safe(q.x+side*1.24,q.y-2.25) :
            offset(q, a, across ? Math.min(blockedLeader || meet ? 2.55 : 1.35, range - 2.35) : 0, across);
          // 优先让组织者接外围解围球。内线沿近侧接应，避免刚挡完就回到弧顶。
          const baseline=range<2.45 && holder.y>10.55 && dist(holder,H)>3 && q.x*holder.x>0;
          if ((q===p ? finisher : q.rimFinisher) && dist(point,H)>(baseline ? 6.45 : 5.25)) continue;
          const flight = clamp(dist(holder, point) / 14, 0.1, 0.52);
          const line = lane(holder, point, defs, flight, 0.08);
          const space = room(defs, point, 0.26);
          if (dist(holder, point) < 1.6 || line < 0.58 || space < 0.95 || (across && lane(q, point, defs, 0.26) < 0.46)) continue;
          // 原地有窄缝却接球受压时，别让原地零跑动成本压过可走的短接应。
          if (meet && !across && (line < .72 || space < 1.65)) continue;
          if (tiredLeader && (space<=1.38 || line<.72)) continue;
          const score =
            0.5 * Math.min(1.45, line) + 0.31 * Math.min(2, space) - 0.22 * dist(q, point) - 0.045 * dist(holder, point)
            + (lift ? .2*clamp((holder.y-point.y)/2) : 0);
          if (!best || score > best.score) best = { score, point, across };
        }
        return best;
      };
      const here = outlet(p),
        there = other && !(tiredLeader && other.fatigued) && outlet(other);
      const keepAngle =
        old?.route === 'outlet' &&
        elapsed < 0.52 &&
        dist(p, old.target) > 0.45 &&
        lane(holder, old.target, defs, 0.31) > 0.56 &&
        room(defs, old.target, 0.18) > (tiredLeader ? 1.16 : 0.83);
      const help = here && (!there || here.score > there.score || (here.score === there.score && p.id < other.id));
      if (keepAngle && !free) add('move', 1.5, '继续移到出球线外侧', { route: 'outlet', target: old.target, sprint: true });
      else if (help && here.across)
        add('move', 1.48, '持球人受困，横移到能接应的位置', { route: 'outlet', target: here.point, sprint: true });
      else if ((!finisher || d<5.25) && (!tiredLeader || gap>1.16 && showLane>.72) &&
          ((here && !here.across) || there) && dist(p, ball) > 2 && !reserved && (showLane > 0.6 || there?.across))
        add('wait', 1.35, '保留原有接球角度，给队友让开出球线');
    }
    // 看见队友背身时，一人找篮下空隙，另一人保留外侧出球线。
    if (!pocket && holder?.post && !holder.gathered && !blockedLeader && !urgency && !linked && !reserved && !view.manualWall && !committed &&
        !slip && !set && !view.command) {
      const weak = holder.x>0 ? -1 : 1;
      // 高位背身时内线顺向空侧，不为到达预设的弱侧横穿两名防守人。
      const highPost = dist(holder,H)>4.6;
      const rollInside = highPost && !shooter;
      // 先按同一目标决定谁切，再选顺侧路线，避免两个人都认为自己离落点更近。
      const weakSpot = {x:1.55*weak,y:11.68};
      const advantage = !wing ? Infinity : highPost ? dist(wing,H)-d+4*(wing.r.three-r.three) :
        dist(wing,weakSpot)-dist(p,weakSpot);
      const goal = rollInside ? {x:1.55*side,y:11.68} : weakSpot;
      const holdArc = shooter && highPost && (readyArc || d>5.1) && (!wing || wing.r.three<r.three || dist(wing,H)<4);
      const cut = !holdArc && (advantage>0 || advantage===0 && p.id<wing.id);
      if (cut && dist(holder,goal)>2 && dist(p,goal)<7.4 && room(defs,goal,.32)>1.15 &&
          lane(p,goal,[holder],.25)>1.55 && (rollInside ? lane(p,goal,defs,.34)>.51 : lane(holder,goal,defs,.25)>.58))
        run(goal,'postCut','背身吸引协防，从弱侧切向篮下',1.13+.14*p.play.cut,true);
      else if ((!free || shooter && !readyArc && d>4.6 && dist(holder,H)<5.5) && d>3.2) {
        const spots = [{x:side*(shooter?6.83:4.58),y:holder.y>9.7?7.84:10.55}];
        if (shooter && !readyArc && dist(holder,H)<5.5) spots.push({x:side*5.96,y:8.6},{x:side*3.4,y:6.5});
        const spot = spots.find(q=>dist(p,q)<5 && dist(holder,q)>3 && room(mates,q,.25)>2.8 &&
           (!shooter || arc(q.x,q.y)) && room(defs,q,.34)>1.64 && lane(holder,q,defs,.3)>.75);
        if (spot) run(spot,'postSpace','背身队友观察时横移拉开接球角度',.54+.16*p.play.spot+.25*(shooter && !readyArc));
      }
    }
    // 防守收缩时守住弱侧底角。贴身封接球线时允许反切。
    // 持球人横移时，传球线可能只关一瞬。已站在线外且仍有出手空间时，不抢先折返侧翼。
    const movingWindow = deep && speed(p) < 1 && gapShot > 2.05 && holder && !holder.gathered && speed(holder) > 1.55 && !urgency;
    if (stationed && !pinned && (showLane > 0.48 || driving || linked || movingWindow)) {
      const target = { x: side * 6.91, y: 11.85 };
      add(deep ? 'wait' : 'move', highSide * side < 0 ? 1.45 : 1.21, '留在底角三分线外等分球', { route: 'corner', target });
    }
    // 同侧拥挤时，外侧队友绕弧顶补到对侧，深侧留给底角或空切。
    const crossing = old?.route === 'cross' && elapsed < 1.45;
    const crowdedSide =
      other && p.x * other.x > 0 && Math.abs(p.x) > 1.15 && p.y < other.y - 0.45 && dist(p, other) < 4.5 && Math.abs(p.x) < 5.8;
    if (
      holder &&
      !linked &&
      !urgency &&
      !reserved &&
      signal !== 'paint' &&
      d > 4.6 &&
      (crossing || (crowdedSide && !set && (gap < 2 || showLane < 0.94)))
    ) {
      const target = crossing ? old.target : { x: -side * 3.45, y: 6.1 };
      if (
        dist(target, p) > 0.46 &&
        dist(target, holder) > 2.6 &&
        lane(p, target, mates, 0.46) > 0.95 &&
        (!driving || p.y < holder.y + 0.4)
      )
        run(target, 'cross', '同侧拥挤，绕到对侧三分线外接应', 0.53 + 0.09 * t.move);
    }
    function run(target, route, why, bias, cut = false) {
      const length = dist(p, target),
        depth = dist(target, H),
        time = clamp(length / 5, 0.1, 0.56);
      const open = room(defs, target, time),
        space = room(mates, target, 0.26);
      const passLine = holder ? lane(holder, target, defs, clamp(dist(holder, target) / 14, 0.1, 0.56), 0.08) : 1;
      const clear = lane(p, target, defs, time);
      const avoid = room(mates, target, 0.18);
      let planBias = 0;
      if (signal === 'cut' && route === 'cut') planBias = 0.21;
      else if (signal === 'iso') planBias = cut ? -0.23 : 0.07;
      else if (view.paint === p.id) planBias = route === 'seal' ? 0.36 : cut ? 0.08 : -0.13;
      else if (signal === 'paint' && cut) planBias = -0.2;
      const arcSpot = ['corner', 'slot', 'wing', 'cross'].includes(route) || route==='postSpace' && shooter;
      if (finisher && arcSpot) return;
      const openCorner =
        route === 'corner' &&
        target.x * p.x > 0 &&
        !reserved &&
        shooter &&
        signal !== 'paint' &&
        !slip &&
        (p.y > 7.55 || driving || linked) &&
        passLine > 0.6 &&
        open > 1.1 &&
        avoid > 2.3 &&
        Math.abs(ball.x - target.x) > 2;
      // 有球挡拆期间，弱侧射手优先拉到底角。已有空位、被绕前或路线拥堵时仍由原有接应候选竞争。
      const farCorner = openCorner && target.x * highSide < 0 && !pinned &&
        (!set || old?.route === 'corner' || stationed) && clear > 0.48;
      const sameRun = old?.route === route && dist(old.target, target) < 0.6 && elapsed < 1.3;
      const keep = !reserved && sameRun && clear > 0.48 && avoid > 1.8 && open > 0.84 && (arcSpot || (route === 'cut' && canCut));
      const continuingCut =
        route === 'cut' &&
        sameRun &&
        canCut &&
        clear > 0.49 &&
        avoid > 1.85 &&
        open > 0.96 &&
        (!driving || lane(p, target, [holder], time) > 1.4);
      const value =
        (farCorner ? 0.4 : 0) +
        (arcSpot && seekArc && !reserved && !linked && !urgency &&
          signal==='auto' && !view.manualWall && !holder.gathered && !blockedLeader &&
          read?.motion!=='exit' && read?.motion!=='backdoor' && passLine>.8 && clear>.63 &&
          avoid>1.95 ? .56*perimeterFit*p.play.spot*clamp((open-1.7)/1.25) : 0) +
        // 单打也要及早让出后撤一侧，避免先带着跟防人上提，等持球人收脚时才跑回底角。
        (openCorner ? stretch * (driving || linked || signal==='iso' && clear>.48 ? 0.4 : 0.24) : 0) +
        (route === 'cut' && slip && clear > 0.55 ? 0.53 + 0.12 * t.move : 0) +
        (continuingCut ? 0.54 : keep ? 0.21 : 0) -
        (arcSpot && target.x * p.x < 0 && route !== 'cross' ? 0.21 : 0) +
        // 只给已经有空间和传球线的路线加偏好，保留明确的单打让位和内线分工。
        (signal === 'auto' && passLine > 0.65 && clear > 0.6 && avoid > 1.8 &&
          (p.type === 'sniper' && p.catchZone!=='mid' && arcSpot || p.type === 'post' && route === 'seal' || p.type === 'lob' && route === 'cut') ? 0.065 : 0) +
        (age>.4 && signal==='auto' && dist(ball,H)>5 && !keep && !driving && passLine>.8 && clear>.65 && avoid>2 && !linked
          ? .09*(arcSpot ? p.play.spot-.5 : route==='cut' ? p.play.cut-.5 : 0) : 0) +
        planBias +
        0.19 +
        0.24 * skill(r, depth) +
        0.17 * clamp(open / 2.7) +
        0.16 * clamp(space / 3.7) +
        0.11 * clamp(passLine / 1.15) -
        0.2 * clamp((0.91 - clear) / 0.86) -
        0.22 * clamp((2.35 - avoid) / 1.8) -
        0.022 * length +
        0.08 * congest +
        0.06 * t.move +
        bias +
        bonus(depth) +
        hold(target, route);
      const arrived = length < 0.56 && (!arcSpot || readyArc);
      const blocked =
        dist(target, ball) < 1.95
          ? '避免挤占持球人的位置'
          : cut && wing && dist(wing, H) < 2.2
            ? '篮下已有队友'
            : cut && view.paint !== p.id && ((driving && !slip && !continuingCut) || filling || linked)
              ? '让出突破或顺下通道'
              : arcSpot && !arrived && length > 2 && lane(p, target, mates, time) < 0.8
                ? '不切过队友的跑动路线'
                : '';
      add(
        arrived ? 'wait' : 'move',
        value,
        arrived ? '已经到接应位置' : why,
        {
          route,
          target,
          sprint: !arrived && p.stam > 14 && length > 1.6 && (cut || openCorner || route === 'cross' || gap < 2.1 || t.move > 0.7)
        },
        blocked
      );
    }
    // 只由球侧有控球能力的队友提前上提，已启动的顺下、空切、手递手不重选。
    const readyLead = q => relayTarget(holder,q) && q.ready && !q.human && dist(q,H)>4 && dist(q,holder)>2.25;
    const rank = q => q.lead-.035*dist(q,holder);
    const showEarly = early && !set && !committed && readyLead(p) && (!wing || !readyLead(wing) ||
      rank(p)>rank(wing) || rank(p)===rank(wing) && p.id<wing.id);
    if (
      holder &&
      !reserved &&
      !holder.gathered &&
      mem.leader &&
      (showEarly || (!early && f - mem.leader.at > 75 && (!wing || dist(p,holder)<dist(wing,holder)))) &&
      dist(holder, H) > 3.5 &&
      dist(holder, p) > 2.25
    ) {
      const radial = axis(holder, H),
        side = holder.x > 0 ? 1 : -1;
      const help = offset(holder, radial, Math.max(1.25, dist(holder, H) - 6.35), side * 3.45);
      run(help, 'relief', '持球人推进受阻，移到球侧接应', showEarly && (age>.4 || resetTouch(holder)) ? .72 : .5);
      if (f - mem.leader.at > 128 && showLane < 1.05) {
        const cut = offset(holder, radial, 3.45, -side * 1.85);
        run(cut, 'cut', '防守站在传球线上，反切接应', 0.67, true);
      }
    }
    const outside = shooter ? 0.15 : 0.025;
    const showOutside = holder && dist(holder, H) > 3.2 && signal === 'auto' ? 0.115 * handler : 0;
    // 已经应约去接递手，先走向真实持球人。避免同一拍的常规侧翼站位让接球人先跑远。
    // 清球后交还发起权要留着侧向接应，不能因会合点刚过三分线便放弃原有出口。
    const taking = call?.exchange && !call.returnBall && call.mate === p.id && dist(call.spot, H) > 6.75 &&
      options.some((o) => o.route === 'take' && !o.blocked);
    for (const flank of taking ? [] : [side, -side]) {
      run({ x: flank * 6.91, y: 11.85 }, 'corner', '拉开到底角接应', outside);
      run({ x: flank * 5.45, y: 7.74 }, 'wing', '绕到侧翼找传球角度', outside + showOutside);
      run({ x: flank * 3.25, y: 6.05 }, 'slot', '移到弧顶侧面接应', outside + showOutside - 0.03);
      // 中投手遇到弱侧协防收缩，先在肘区或短角站停，不必离开已经形成的接球窗口。
      if (
        flank === side &&
        !reserved &&
        !linked &&
        !slip &&
        signal !== 'paint' &&
        r.mid > 0.74 &&
        r.mid + 0.025 >= r.three &&
        holder &&
        dist(holder, H) < 5.4 &&
        d > 3.7
      ) {
        const pocket = { x: flank * 4.6, y: p.y > 10.2 ? 11.84 : 9.32 };
        if (room(defs, pocket, 0.3) > 2.28 && dist(pocket, holder) > 3.12 && lane(holder, pocket, defs, 0.32) > 0.78)
          run(pocket, 'pocket', '协防沉退，站住空出的中投点', 0.23 + 0.18 * clamp((r.mid - 0.75) / 0.17));
      }
      // 自动进攻时在同侧找传入和回传角度。已指定内线、掩护和突破沿用原落位。
      const bias = postBias(p);
      const elbow = { x:flank*(3.18+.18*bias), y:10.45-.7*bias };
      const available = (!finisher || p.play.post>=.75 && !slip && !reserved && !committed) && holder && !holder.post && !holder.gathered && !blockedLeader && !urgency && !set &&
        !linked && !view.manualWall && !driving && !slip && flank===side;
      const claim = available && bias>=.65 && !committed &&
        !filling && (signal==='auto' || signal==='cut' || view.paint===p.id) && dist(holder,H)>4.85 &&
        dist(holder,elbow)>2.75 && room(mates,elbow,.22)>2.25 && lane(holder,elbow,defs,.28)>.23 &&
        (!wing || wing.rimFinisher && wing.postBias<1 || wing.postBias<.65 || dist(wing,H)>d+.3 || Math.abs(dist(wing,H)-d)<=.3 &&
          (bias>wing.postBias || bias===wing.postBias && p.id<wing.id));
      const showPost = available && bias && !reserved && signal==='auto' && dist(holder,H)>5.4 && dist(holder,elbow)>3.2 &&
        (!wing || dist(wing,H)>4.5) && dist(p,elbow)<4.8+2*bias && lane(holder,elbow,defs,.32)>.64-.18*bias &&
        room(mates,elbow,.25)>2.6 && room(defs,elbow,.25)>.84;
      if (claim || showPost || view.paint === p.id || !finisher && (!shooter || d < 4.6))
        run(claim || showPost ? elbow : { x: flank * 2.12, y: 11.52 }, 'seal', '低位卡住接球位置',
          .16*strength - .04 + (claim ? 1.14*bias : showPost ? .12 + .15*p.play.post : 0), true);
    }
    if (holder && dist(holder, H) > 3.6 && dist(p, holder) > 2.0) {
      const top = around && dist(around, H) > d - 0.22 && gap < 2.3;
      const end = { x: side * 1.25, y: 11.68 };
      if (!reading || !old?.motion && !read && canCut && !stationed && lane(p,end,defs,.44)>.64 && room(defs,end,.28)>1.24) {
        const blind=top && around.visible && !reserved && canCut && !driving &&
          Math.cos(around.gaze)*axis(around,p).x+Math.sin(around.gaze)*axis(around,p).y<-.28 &&
          scalar(around,axis(around,holder))>1.05 && room(mates,end,.25)>2.2;
        run(end, 'cut', blind?'盯防转头抢线，切到身后':'趁追防在外侧反切篮下',
          .14*explosive+.14*!!top-.065-.085*shooter+(blind?.34*t.move:0),true);
      }
      if (congest && wing && speed(wing) < 1.35 && dist(p, wing) < 4.4 && dist(p, wing) > 1.1) {
        const u = axis(p, wing);
        const dir = around && (around.x - p.x) * u.y - (around.y - p.y) * u.x < 0 ? -1 : 1;
        run(offset(wing, u, 1.24, dir * 1.06), 'curl', '借队友身侧绕开追防', 0.12 * t.move + 0.08 * shooter);
      }
    }
    // 只替换会把追防带进投手落脚区的跑线，远侧切入、原地接应和掩护继续比较。离手后交给篮板分工。
    if (holder?.shooting && holder.lastFrom===p.id && !view.manualWall && !linked &&
        dist(holder,H)>4.5 && d>3.5 && dist(p,holder)<5.6) {
      let replace = 0;
      for (const o of options) {
        if (o.kind!=='move' || o.blocked || !o.target || o.command) continue;
        const aim = o.via || o.target, v=axis(p,aim);
        const along=clamp((holder.x-p.x)*v.x+(holder.y-p.y)*v.y,0,Math.min(2.8,dist(p,aim)));
        const near=len(holder.x-p.x-v.x*along,holder.y-p.y-v.y*along);
        if (near<2.9 && near<dist(holder,p)-.42) {
          o.blocked='跑线会把追防带近投手';
          replace=Math.max(replace,o.value);
        }
      }
      if (replace || old?.route==='balance') {
        const follow = !wing || dist(wing,H)>4.2 && scalar(wing,axis(wing,H))<1.6;
        const sideAway = Math.sign(p.x-holder.x) || -side;
        const target = old?.route==='balance' ? old.target : follow ?
          offset(H,axis(H,p),2.25,1.1*Math.sign(holder.x || side)) : safe(p.x+sideAway,p.y+2.5);
        const inside = dist(target,H)<3;
        const value = Math.max(replace,old?.route==='balance' ? Math.max(old.value,1.42) : 0);
        if (dist(p,target)>.32 && dist(target,holder)>3 && room(mates,target,.24)>1.25 &&
            lane(p,target,[holder],.36,0)>Math.min(2.75,dist(p,holder)-.15))
          add('move',value,inside?'让出投篮侧，从空侧跟进篮板':'离开投篮侧，保护长篮板',
            {route:'balance',target,sprint:inside && d>5.5});
        else add('wait',value,'留住外侧，避免带人靠近投手',{route:'balance'});
      }
    }
    const look = holder || last || nearest(mates, p) || ball;
    // 临近掩护点时朝领防人的肩膀看，兼顾上提的内线。仍须自己看见队友和防守人。
    const shoulder = call?.mate === p.id && !call.exchange && holder && dist(holder,p) < 3.35 && nearest(defs,holder);
    return finish(shoulder || look);
  }
  // 单防封住近筐出手时，抬球也是一个得分手段。只认亲眼看见的离地和落地，
  // 不预判防守人的按钮，不指定他起跳。新协防、队友接应和真正的空篮每拍重新比较。
  function readPaint(view, mem, attack, defs, mates, h, d, pressured, rim, jumper, add, chase) {
    const { self:p, clock } = view, { r, foot } = p;
    const probe = mem.feint?.paint;
    if (d < 0.65 || p.stepped || p.y > view.hoop.y + 0.3 || !foot || (mem.feint && !probe)) return;
    if (!pressured && d>1.1 && d<2 && foot.willing && !mem.feint && !rim.blocked && p.canShoot && p.receiving && clock>3.5 && !p.dead && !view.command && p.stam>22) {
      const wall=rim.finishPick.v==='dunk' && rim.pressureCost>.39 && p.canStartDribble &&
        speed(p)>2 && scalar(p,h)>1.4 && defs.find(q=>dist(q,p)<1.4 && rimStop(p,p,q,0,r.dunk)>.55);
      // 已起速、能顶开追兵的强扣手继续由正面挡路和原有对抗读防决定。
      const power=clamp((.58*r.dunk+.42*r.str-.84)/.12);
      const chasing=chase?.risk*(1-power)>.32 && chase.guard;
      const guard=wall || chasing;
      if (guard) {
        add('fake',1.28+.32*p.play.pump+.12*foot.badge+foot.pumpBias+(chasing ? .22*chase.risk : 0),'迎面封堵或追防逼近，先晃起护筐人',{route:'pump',mark:guard.id});
        return;
      }
    }
    const guards = attack.front.filter(q => {
      if (!q.visible || q.stun > 0.1 || q.screened > 0.1 || dist(q,p) > 1.58) return false;
      const x=q.x-p.x, y=q.y-p.y;
      return x*h.x + y*h.y > 0.18 && Math.abs(x*h.y - y*h.x) < 0.91;
    });
    const mark = nearest(guards.filter(q => q.z <= 0.05), p);
    const flight = Math.max(0, ...guards.map(q => q.flight));
    const retry = probe?.seen && !probe.closed && probe.count < 3;
    const freshHelp = retry && mark && mark.id !== mem.feint.mark &&
      guards.some(q => q.id === mem.feint.mark && q.flight > 0);
    // 多人合围先找出口。封盖已离地、另一人刚补到位时，仍按新对手读防。
    if (pressured && !freshHelp && (mark || !flight)) return;
    if (flight && !mark) {
      // 防守人下落时即可起手，让球在他够不到时离手。补防仍在地面时不把跳起算成空篮。
      const attempt = !rim.blocked ? rim : jumper;
      // 已骗起贴身护筐人。把合法脚步的收球时间计入上篮前摇，避开封盖高点。
      // 手别与姿势由执行层按实际站位选择，动作中仍能按实况改传。
      const slip = attempt===rim && probe?.seen && d<2.1 && p.canLay &&
        (rim.finishPick?.v==='stand' || rim.finishPick?.v==='dunk') &&
        guards.some(q=>q.flight>0 && q.r.blk>.72 && dist(p,q)<1.38 && q.id===mem.feint.mark);
      const steps = slip && view.physics.finishSteps(p.finishPlan,'normal');
      const gather = steps ? steps.wp.reduce((t,w)=>t+w.T,0) : 0;
      const lead = attempt === rim ? view.physics.layTime+gather : p.jumpLead;
      if (flight > lead + 0.08 && clock > flight + lead) {
        add('wait', 1.38, '封盖还在高点，护球看下落', { route:'pumpRead' });
      } else if (!attempt.blocked) {
        attempt.value += 0.32;
        attempt.afterBite = true;
        if (steps) attempt.finishPick={v:'normal',steps};
        attempt.why = steps ? '骗起护筐人，趁下落护球上篮' : '预判封盖下落，错开起跳';
      }
      return;
    }
    if (!mark) {
      // 首晃后防守人已经让出篮下，沿用合法的终结脚步。停球、夹击和仍在空中的人各走原有判断。
      if (probe?.seen && !probe.closed && !pressured && !rim.blocked && !p.dead &&
          defs.some(q => q.id === mem.feint.mark && q.visible)) {
        rim.value += 0.24;
        rim.why = '防守人已让开，直接攻筐';
      }
      return;
    }
    const gap = dist(p, mark), contact = r.str - mark.r.str;
    const power = p.canPower && contact > 0.08 && r.str >= 0.65;
    // 小个站住后正面迎着高个，普通上篮的手感不能抵消身高和对抗的双重劣势。
    // 只压低这一次直起，假投、转身、出球和骗跳后的出手仍走各自规则。
    if (!probe && !p.dead && !rim.blocked && rim.finishPick.v === 'normal' && clock > 2.55 && speed(p)<1.6) {
      const mismatch = .35 * clamp((mark.h-p.h-.05)/.16) * clamp(-contact/.19) * clamp((1.45-gap)/.53);
      rim.value -= Math.max(0,mismatch-rim.pressureCost);
    }
    if (probe?.seen && !probe.closed && !freshHelp) {
      const attempt = !rim.blocked ? rim : jumper;
      if (!attempt.blocked) {
        if (attempt === rim && power && rim.finishPick.v === 'normal') rim.finishPick = { v:'power' };
        const covered = clamp((clock-2)/1.6)*clamp((mark.body-p.body+.45*(mark.h-p.h))/.35)*clamp((1.6-gap)/.62);
        // 没骗起正面防守人，收球本身不创造出手空间。离手前仍被守住时收回近投奖励，
        // 保留时间不足时的强起，以及晃出空间、脚步尚能攻筐的正常偏好。
        const sealed = attempt === jumper ? clamp((1.1-jumper.releaseGap)/.7)*clamp((clock-2)/1.6) : 0;
        attempt.value += (attempt === jumper ? 0.58 : 0.12)*(1-Math.max(covered,sealed));
        attempt.why = attempt === jumper ? '已经收球，迎着单防近投' :
          rim.finishPick?.v === 'power' ? '对手站住，顶住身体双脚强起' : '对手没跳，寻找上篮角度';
      }
      // 同一人守住了，举球、顶开、传给队友仍同拍比较。只在一次收势后取一个偏好样本。
      if (!retry || flight || mark.id !== mem.feint.mark || !mark.ready || !foot.retry || !p.canShoot ||
          attempt.blocked || clock < 2.55 || p.stam < 22 || gap > 1.42 || speed(p) > 1.6) return;
      // 能发起扣篮不代表能过掉护筐人。只给首晃后仍守在正面、伸手能封住举球点的对手留二晃窗口。
      const dx = mark.x - p.x, dy = mark.y - p.y;
      const square = clamp((dx*h.x + dy*h.y - 0.25) / 0.5) * clamp((0.86 - Math.abs(dx*h.y - dy*h.x)) / 0.48);
      const wall = square * clamp((mark.r.blk - 0.62) / 0.28 + 1.4 * (mark.h - p.h)) * clamp((1.5 - gap) / 0.38);
      const dunk = ['stand','dunk'].includes(rim.finishPick?.v);
      if (dunk && (probe.count !== 1 || wall < 0.4)) return;
      const threat = clamp((1.48 - gap) / 0.72 + 0.35 * (mark.r.blk - 0.5) + (mark.h - p.h));
      const craft = 0.42 * r.close + 0.28 * r.post + 0.18 * p.t.iq + 0.12 * foot.badge;
      // 继续露球的代价随次数增加。体力、出手余量和能否顶开对手都会改变取舍。
      const appetite = (0.08 + 0.26 * threat + 0.17 * craft) * foot.retry * (1+.86*(p.play.pump-.5)) *
        clamp((clock - 2) / 2) * clamp((p.stam - 18) / 30) * (power ? 0.68 : 1) / probe.count;
      // 只提高同一人守住首晃后的二晃意愿。接近上限时留出差别，三晃仍按原本的收势代价判断。
      const ceiling = 0.72, base = Math.min(ceiling, appetite);
      const second = probe.count === 1 ? Math.min(base, 0.9 * (ceiling - base)) : 0;
      probe.roll ??= view.sample();
      const pressure = probe.count === 1 && attempt === rim && !p.dead
        ? wall * Math.min(base, 0.88 - base - second) * (dunk ? 0.28 : 0.65) : 0;
      const value = attempt.value + 0.32 * (base + second + pressure - probe.roll);
      add('fake', value, '对手守在出手线上，再晃一次', { route:'pump', mark:mark.id });
      return;
    }
    if (probe && !freshHelp) return;
    if (rim.blocked || !foot.willing || !p.canShoot || clock < 2.55 || gap > 1.42 ||
        scalar(p,h) > 1.6 || speed(p) > 4.1 || p.stam < 22 || p.dead) return;
    const danger = clamp((1.54-gap)/0.76) + 0.24 * clamp((mark.h-p.h)*4 + mark.r.blk);
    const touch = 0.42*r.close + 0.36*r.lay + 0.22*r.post;
    // 运过再合球只能投传。越依赖上篮、越不擅长停球跳投，放弃这一步的代价越高。
    const cost = foot.usedDribble ? 0.13 + 0.28 * Math.max(0,r.lay-r.mid) + 0.15 * clamp((0.83-r.mid)/0.21) : 0;
    // 已经运过球时，能靠力量顶进就不轻易把下一步换成停球跳投。
    if (power && foot.usedDribble && rim.finishPick.v === 'normal') {
      rim.finishPick = { v:'power' };
      rim.why = '有身体优势，顶住单防起跳';
    }
    // 正往持球人胸口扑的防守，比站在同一位置等起跳的对手更值得试探。
    const closeout = clamp(scalar(mark,axis(mark,p))/4);
    // 同样的空间，习惯直冲和靠身体得分的人更愿意抢先起跳。
    const direct = 0.12 * (p.style === 'slash' || p.type === 'slasher') + 0.08 * clamp((r.str-0.75)/0.2);
    const craft = 0.54*touch + 0.23*p.t.iq + 0.11*foot.badge;
    const value = 0.22 + craft + 0.26*danger + 0.085*closeout + .16*(p.play.pump-.5) + foot.pumpBias - direct - cost -
      0.23 * (rim.finishPick.v === 'stand' || rim.finishPick.v === 'dunk') * (1-clamp(rim.pressureCost/.65)) -
      0.11 * clamp(contact + (p.h-mark.h)*2);
    add('fake', value, freshHelp ? '换人补到篮下，再试探封盖' : '单防贴身，举球看他跳不跳',
      { route:'pump', mark:mark.id, stepProbe:d>=2.15 && foot.forward>0 && r.hnd>.76 &&
        foot.quality>.64 && clock>3.1 && probeSpace(p,h,mates,defs) });
  }

  // 只读对手的可见位置、速度和短时记忆。使用共用脚步规划和避碰，不调用另一套持球决策。
  function finishLane(A, K, p, f, defs, mates, assess, pick) {
    if (p.uuShot) {
      // 收球后只能从实际落脚点起跳。再看一下补防，不能沿用假投前的空位。
      if (!A.canFinish3(p, f, 'stepScoop')) return;
      const lift = scoopLane(p,defs,mates,{stepScoopLift:A.stepScoopLift,contact:K.bdR});
      if (!lift) return;
      const q = nearest(defs, p);
      const side = q && dist(p,q) < 2.35 ? Math.sign((q.y-p.y)*f.h.x - (q.x-p.x)*f.h.y) : 0;
      const pick = {v:'stepScoop', side, lift, steps:{wp:[], tk:f.d}};
      return {...pick, value:1.77 + .54*p.r.lay, why:'向筐过肩，落脚直接挑篮', cost:assess(pick)};
    }
    if (f.d < 1.6 || !f.inside || p.uuFake) return;
    // 接球时仍有朝筐速度，可以顺势迈一步。两步制动和再运一步都要保有运球。
    const moving = !p.dribDead && f.fv > 2.6;
    const running = moving && !p.gather;
    const planted = p.speed < 1.25 && f.d > K.t3oRim;
    const F = A.finishAI, traffic = [...defs, ...mates], tend = A.finishTend(p);
    const touch = F.floatFit(p.r) * tend.floater;
    const soft = touch > 1.1 && f.d>K.t3oRim && !p.dribDead &&
      (p.speed<3.25 || moving && p.gather) && f.fv>p.speed*.6;
    if (!running && !planted && !soft) return;
    const toward = (q) => (q.x - p.x) * f.h.x + (q.y - p.y) * f.h.y;
    const live = defs.filter((q) => q.visible && q.stun < 0.15 && q.screened < 0.1);
    // 往后两步不能只按眼前的匀速让路。横切补位的人可能在落脚点收速，
    // 正对落脚点横移的护筐人也能在第二步前迎上一小步。只排除这条路线，保留其他脚步。
    function cutOff(wp,shift=false) {
      if (!running) return false;
      let elapsed=0;
      return wp.some(w=>{
        elapsed+=w.T;
        if (elapsed<.22) return false;
        const time=Math.min(.44,elapsed), u=axis({x:w.fx,y:w.fy},w);
        const mid=elapsed-w.T*.5;
        return live.some(q=>{
          if (q.z>.05 || q.stun>0 || q.screened>0 || toward(q)<=0 ||
              dist(q,H)<K.foulChargeRA) return false;
          // 横移补防能先刹住向篮下退的速度，横向仍会继续占位。转身等长步要验中途经过的位置。
          const retreat=scalar(q,f.h);
          const crossing=Math.abs(q.vx*f.h.y-q.vy*f.h.x);
          if (elapsed>w.T && w.T>.24 && retreat>3 && crossing>1.6 && dist(q,p)<1.7) {
            const t=Math.min(mid,.22), brake=(t-.13)*retreat;
            const x=q.x+t*q.vx-brake*f.h.x, y=q.y+t*q.vy-brake*f.h.y;
            const b=.5+.25*(w.brake||0);
            if (Math.hypot(x-w.fx-b*(w.x-w.fx),y-w.fy-b*(w.y-w.fy))<K.bdR) return true;
          }
          const dx=w.x-q.x,dy=w.y-q.y, gap=Math.hypot(dx,dy);
          // 已经换肩绕人的脚步只防高速收步后仍会正面相撞的路线，不因侧面擦身而放弃。
          if (elapsed>w.T && retreat>2.6 && crossing>1.6 && time>.28) {
            const brake=(time-.17)*retreat;
            if (Math.hypot(dx-time*q.vx+brake*f.h.x,dy-time*q.vy+brake*f.h.y)<K.bdR*.8) return true;
          }
          if (shift || Math.abs(q.vx*u.y-q.vy*u.x)<1.6) return false;
          const enter=dx*q.vx+dy*q.vy;
          if (enter>0 && dist(w,project(q,clamp(enter/(q.vx*q.vx+q.vy*q.vy),time*.5,time)))<K.bdR)
            return true;
          return speed(q)<3 && enter>-.5*gap && gap<K.bdR+1.75*time &&
            dx*Math.cos(q.face)+dy*Math.sin(q.face)>.94*gap;
        });
      });
    }
    const mark = nearest(live.filter((q) => toward(q) > 0 && F.cutsOffRim(p, q, f)), p);
    const gap = mark ? dist(mark, p) : Infinity;
    let best;
    const floatLimit=K.floMax*K.layK*K.floK;
    // 单步、两步共用落脚、惯性和补防预测。尚未进入射程的推进只查运球路径，
    // 已收球的短步则按真正放球时刻验线。
    function floatRoom(steps,slide,shooting) {
      if (!steps || steps.tk<K.floMin || !F.clearSteps(p,steps.wp,null,null,traffic)) return -Infinity;
      const release=floatPoint(steps.wp.at(-1),steps.floatSpeed,A.airTravel(K.floTi));
      const time=steps.wp.reduce((t,w)=>t+w.T,K.floTi);
      if (shooting && running && Math.abs(slide)>2.35 &&
          lane(release,release,[runner],time,0)<K.bdR+.35*clamp((rimThreat(runner,p)-.76)/.23)) return -Infinity;
      return room(live,release,time);
    }
    // 在原本就需要读护筐或回收的回合，才比较提前一步。普通抛投已有空间时保留原脚步。
    function earlyRunner(normal,space,pad,slide,normalRoom) {
      // 近肩横切留给原有绕侧脚步。远侧协防按整段出手路径验线。
      if (runner && Math.abs(slide)>=2.35 && dist(p,runner)<2.55 &&
          Math.abs((runner.y-p.y)*f.h.x-(runner.x-p.x)*f.h.y)<1.05) return;
      if (!running || f.fv<=4 || f.fv<=.82*p.speed || p.r.lay<=p.r.dunk ||
          touch<=.85 || f.d<=floatLimit+.6) return;
      // 高速协防者可能在第二步落点收脚。只有切入者会占住常规放球位置，
      // 才额外比较早一步的空间，不把已经过肩的追兵当作护筐人。
      if (normalRoom>=1.35) {
        if (touch<=1.5 || normal?.wp.length!==2 || !runner || toward(runner)<1.8 || f.d<4.7) return;
        const late=floatPoint(normal.wp[1],normal.floatSpeed,A.airTravel(K.floTi));
        normalRoom=room(live,late,.24);
        if (normalRoom>=1.35) return;
      }
      const guarded=live.some(q=>{
        const front=toward(q), along=scalar(q,f.h);
        if (front>f.d+.2 || q.z>.1 || q.age>=8) return false;
        const lateral=Math.abs((q.y-p.y)*f.h.x-(q.x-p.x)*f.h.y);
        if (lateral<1.05 && front>2.55 && dist(q,H)<2.6 && along>-.75) return true;
        // 侧翼正在切向下一步，或对手已在前方退防。单独一名落后的追兵不算护筐。
        return front>0 && dist(p,q)<4.25 && (front>1.35 && along>1.6 ||
          lateral>1.05 && scalar(q,axis(q,H))>1.5);
      });
      if (!guarded) return;
      const step=normal?.wp.length===1 ? normal : A.finishSteps3(p,f,'floater',0,space,false,pad);
      // 技术定上限，一般意愿的后卫只在有明显空间时提前小半步。
      const range=clamp((A.layQ(p.r,'floater')-.6)/.16)*clamp((touch-.7)/.8);
      if (!step || step.wp.length!==1 || step.floatSpeed<=1 || step.tk<=floatLimit ||
          step.tk>Math.min(4.88,floatLimit+1.95*range)) return;
      if (floatRoom(step,slide,true)<Math.max(1.4,K.bdR+.18,normalRoom+.35)) return;
      // 沉退者可能在篮下停步。非首选的跑抛额外留出回扑时间。
      const release=floatPoint(step.wp[0],step.floatSpeed,A.airTravel(K.floTi));
      const jumpEdge=clamp((p.r.mid-A.layQ(p.r,'floater'))/.1);
      if (touch<=1.5 && room(live,release,.18)<1.38+.65*clamp((1.55-touch)/.35)+.5*jumpEdge) return;
      return step;
    }
    const offer = (v, side, value, why, space=gap, stride=false, twoOnly=false) => {
      if (!A.canFinish3(p, f, v)) return;
      const slide = v==='floater' && runner ? runner.vy*f.h.x-runner.vx*f.h.y : 0;
      const pad = v==='floater' && Math.abs(slide)<2.35 ? .18 : undefined;
      let steps = A.finishSteps3(p,f,v,side,space,stride,pad);
      if (!steps || twoOnly && steps.wp.length!==2 || steps.approach) return;
      if (v === 'floater') {
        const inRange=steps.tk<=floatLimit;
        const gapAtRelease=floatRoom(steps,slide,inRange);
        const early=!twoOnly && earlyRunner(steps,space,pad,slide,inRange ? gapAtRelease : -Infinity);
        if (early) {
          steps=early;
          steps.runnerRange=steps.tk-floatLimit;
          // 原本已有合法终结时只扣多出的距离；新增机会与急停、传球一起比较。
          if (!inRange || gapAtRelease<K.bdR+.18) value=Math.min(value,1.55+.52*clamp((touch-1.5)/1.65));
          value-=.18*steps.runnerRange;
          why='护筐或协防收缩，迎筐一步跑抛';
        } else if (gapAtRelease<K.bdR+.18) return;
        // 接球只剩短步，正面高速横切者即将穿过原离手线，尝试在他让出的肩侧制动起抛。
        // 不把尚未让开的贴防当作空位。仍保留原先的一步，检查改向后的落脚、射程和滑行净空。
        if (moving && p.gather && steps.wp.length===1 && steps.floatSpeed==null && inRange &&
            Math.abs(slide)>2.35 && gapAtRelease<K.bdR+.55) {
          const w=steps.wp[0], offsetNow=(runner.y-p.y)*f.h.x-(runner.x-p.x)*f.h.y;
          const cross=offsetNow+slide*(w.T+K.floTi);
          if (offsetNow*cross<0 && Math.abs(cross)>K.bdR*.5) {
            const shift=Math.sign(slide)*Math.min(f.L*.55,.58,p.speed*.13);
            const foot={...w,x:w.x+f.h.y*shift,y:w.y-f.h.x*shift};
            foot.T=Math.max(w.T,dist(p,foot)/p.speed);
            const brake={...steps,wp:[foot],tk:dist(foot,H),floatSpeed:0};
            if (brake.tk<=floatLimit && dist(p,foot)<=f.L && floatRoom(brake,slide,true)>gapAtRelease+.35)
              steps=brake;
          }
        }
        const extra = steps.tk - floatLimit;
        if (!early && extra > 0) {
          // 还差一小步时只给这一拍的运球，不提前合球或锁定下一帧的出手。
          if (twoOnly || !running || extra > Math.min(.72, f.fv * .14)) return;
          const end = offset(p, f.h, extra);
          if (lane(p, end, traffic, extra / f.fv, 0) < K.bdR || room(defs, end, extra / f.fv) < 1.2) return;
          const advance = value - .16*extra - (Math.abs(slide)>2.35 ? 0 : assess({v,steps})*clamp(1-extra/.55));
          if (!best || advance > best.value-best.cost) best = {approach:true, value:advance, cost:0, why:'运近一步，再看抛投空间'};
          return;
        }
      } else if (!F.clearSteps(p,steps.wp,null,steps.reverseFlight,traffic)) return;
      if (cutOff(steps.wp,v!=='reverse' && v!=='floater')) return;
      const cost = assess({v,steps});
      if (!best || value-cost > best.value-best.cost) best = { v, side, steps, value, cost, why };
      return true;
    };
    // 空道顺步用比赛本身的落脚点验线。只在有迎筐速度、脚下有空间时提前收球。
    // 助跑越快，留给观察和减速的空间越大。两步不取最大起跳距离与最大步幅之和。
    if (running && !f.flying && f.d>2.95 && f.fv>.78*p.speed && p.y<H.y-.9 &&
        (pick?.v==='normal'||pick?.v==='dunk') && (!mark || gap>2.5 && toward(mark)>f.d-.62 ||
          gap>2.35 && f.fv>3.8 && dist(mark,H)<2.45 && Math.abs((mark.x-p.x)*f.h.y-(mark.y-p.y)*f.h.x)>.6)) {
      const v=pick.v, dunk=v==='dunk', steps=A.finishSteps3(p,f,v,0,null,true);
      const run=clamp((f.fv-2.6)/3.6), ability=dunk?p.r.dunk:p.r.lay;
      // 只有确实走两步才提前收球，单步仍由原先的换肩、刹停与近筐终结竞争。
      if (steps?.wp.length===2 && steps.tk<=(dunk?f.reach:K.layMax*K.layK)+1e-6 &&
          f.d<=steps.tk+f.L*(.86+.7*run)+.08 && steps.wp.reduce((t,w)=>t+w.T,0)<.57 &&
          F.clearSteps(p,steps.wp,null,null,traffic) && (dunk || !cutOff(steps.wp))) {
        const cost=assess({v,steps});
        best={v,steps,cost,value:1.02+.27*ability+.21*run,why:dunk?'顺步收球，准备跑扣':'顺步收球，准备上篮'};
      }
    }
    if (f.d<=4.25 && running && live.some((q) => dist(q, p) < 2.15) && Math.abs(p.vx) > 2.6)
      offer('reverse', 0, 1.01 + 0.12 * tend.reverse, '沿底线过筐反篮');
    // 高个从侧后高速追上时，抢在最后一步前往另一侧收球。沿用实际脚步与避碰检查。
    if (!mark && running && f.d<3.7 && p.r.lay>p.r.dunk) {
      const release = offset(p,f.h,f.d-1);
      const time = Math.min(.65,(f.d-1)/f.fv+K.layTi);
      const chaser = nearest(live.filter(q=>toward(q)<-.65 && dist(q,p)<2.35 && q.h>p.h+.08 &&
        scalar(q,f.h)>3.5 && dist(project(q,time),release)<1.4),p);
      if (chaser) {
        const side = Math.sign((chaser.x-p.x)*f.h.y-(chaser.y-p.y)*f.h.x);
        offer('hop',side,1+.15*p.r.lay+.14*tend.hop,'追防逼近，跳步移到另一侧',dist(chaser,p));
      }
    }
    if (f.d<=K.t3oRim || gap<.96) return best;
    // 直冲与抛投共用收球时机。手感好的持球人可以在侧翼补位到达前刹车，
    // 不等守将完全站进冲筐线。只有篮下有人、放球处仍有空隙才值得提前抛。
    const skill=clamp((touch-.78)/1.46);
    const runner = mark || (skill>.15 && nearest(live.filter(q=>{
      const along=toward(q);
      return along>.68 && along<f.d+.45 && dist(q,H)<f.d-.35 &&
        lane(p,H,[q],.26,0)<1.55+skill;
    }),p));
    // 两侧回收的人只要能接近预计放球区，擅长抛投的后卫也可在合围前起手。
    // 身后守将已停步时保留空篮。正面沉退另按实际间距选择脚步。
    if (!runner && running && touch>.95 && f.d>2.5 && f.fv>.66*p.speed &&
        p.r.lay>p.r.dunk && !f.flying) {
      const at=offset(p,f.h,clamp(f.d-2.15,.56,2.65));
      const chase=defs.some(g=>{
        if (g.age>=8 || g.stun>.1 || g.screened>.1 || dist(p,g)>4.25 ||
            toward(g)<=.12 && scalar(g,f.h)<=1.55) return false;
        const next=dist(project(g,.37),at), gain=dist(g,at)-next;
        // 普通手感优先直上。身后追兵落后且速度更慢，自己减速才会给他追上的机会。
        if (touch<1.65 && toward(g)<0 && scalar(g,f.h)<f.fv && dist(g,p)>2.05) return false;
        if (dist(p,g)>3 && touch<1.65) return next<1.35 && gain>1;
        return next<2.3+.5*skill && gain>.1;
      });
      // 手感好的球员可在对侧补防落位前用跑抛抢时间。真正空篮仍一路上到筐前。
      const help=touch>=1.65 && live.some(g=>toward(g)>.28 && dist(g,p)<4.6 &&
        (dist(g,H)<2.55 || scalar(g,axis(g,H))>1.15 && dist(project(g,.28),H)<4.25));
      // 没有正面守将时，侧翼仍可能在常规上篮放球前回到篮下。用离手干扰的
      // 1.45 米范围判断。已经进入内线的协防继续由原有突破分球和追防处理。
      const under=offset(p,f.h,Math.max(0,f.d-1.05));
      const arrival=clamp(dist(under,p)/f.fv+.18,.35,.71);
      const closing=touch>1.08 && live.some(g=>{
        const depth=dist(g,H);
        if (g.age>=8 || toward(g)<=.28 || depth<=4.25 || depth>5.6 || dist(g,p)>5.7) return false;
        return scalar(g,axis(g,under))>1.4 && dist(project(g,arrival),under)<1.45;
      });
      // 持球人擅长跑抛时，侧后追兵和远侧向篮下回收的人也要参与比较。
      // 对侧还站在原地，不因此放弃空篮。近处正面补防仍由上面的规则读。
      const rotate = touch>1.65 && f.fv>4 && live.some(g=>{
        const front=toward(g), gap=dist(p,g), closing=scalar(g,axis(g,H));
        if (g.age>7 || closing<=1.5) return false;
        if (front<0) return gap<2.45 && front> -1.65 && scalar(g,f.h)>1;
        if (gap<3.5 && dist(g,H)<f.d+.25) return scalar(g,axis(g,under))>1.5;
        return dist(g,H)>4.25 && dist(g,H)-closing*arrival < 2.8*clamp((touch-1.65)/1.55);
      });
      if (chase || help || closing || rotate) offer('floater',0,1.12+.62*skill+.37*touch,chase?'侧翼回收，抢先抛投':'弱侧护筐，跑动抛投',
        f.d,touch>1.08 && f.fv>3.85);
    }
    if (touch>.52 && runner && runner.z<.1) {
      const front=toward(runner), along=scalar(runner,f.h);
      const slide=runner.vy*f.h.x-runner.vx*f.h.y;
      const dx=(runner.y-p.y)*f.h.x-(runner.x-p.x)*f.h.y;
      const drift=Math.abs(slide),cross=Math.abs(dx+.21*slide), drop=front+.21*along;
      const aligned=!moving || f.fv>p.speed*.65;
      const space=dist(runner,p);
      // 身前一步的守将正在退，制动时比较他短时间内会让出的间距。
      // 只有正面直线追退时才读这段增量，横切、侧翼和已合球仍按原脚步。
      const retreating=running && drift<2.35 && front>1.28 && front<2.35 && along>0;
      const backing=retreating && touch>.95 && drop>2.1 && drop<f.d+.35 && cross<1.32 && front<f.d-.3;
      const straight=retreating && skill>0 && p.r.lay>p.r.dunk && f.fv>3.85 && f.fv>.78*p.speed &&
        along>1.6 && cross<.72 && drop>1.82;
      const early=drift>=2.35 && skill>.48 && front>2.55 && drop>2.3 && dx*slide<0 && cross<1.62;
      const crossing=!early && drift>=2.35 && dx*slide<0 && cross<1.06;
      const rotating=touch>1.5 && running && f.fv>4 && f.fv>.85*p.speed &&
        f.d>4.7 && front>2.6 && drift>=2.35 && Math.abs(dx)<2.35 && dx*slide<0 && cross<1.8 && dist(runner,H)<2.7;
      const ordinary=rotating || crossing || early || drift<2.35 && (along<3.1 || f.d<3.85 || backing);
      if (aligned && space>=1.16 && (cross<.5 || drop>1.56) && front>.68 && front<=f.d+.4*skill && drop>1.32-.32*skill &&
          cross<1.06+1.46*skill && Math.abs(dx)<2.35 &&
          (ordinary || straight)) {
        const buffer=clamp((drop-1.38)/.88)*clamp((touch-.65)/.48);
        const value=.84+.23*Math.min(1.85,touch)+.14*clamp(drop-1.32)+.38*buffer-.07*cross-.08*planted+
          (crossing ? 0 : 1.03*skill+.28*Math.max(0,touch-1.2));
        // 细小横移仍能用两步减速，横切到起跳点则靠落脚与离手的避碰复核。
        const brake=running && !crossing && (touch>1.1 || backing) && f.fv>3.85 && space>1.82;
        // 两步制动在 0.46 秒内完成，较快回撤只信眼前一小段，落脚和离手仍逐人验线。
        const retreat=brake || straight ? Math.max(backing ? .21*along : 0,clamp(along,0,1.6)*.46) : 0;
        const why=running?'护筐沉退，减速抛投':moving?'接球顺势单步抛投':'守将留出空间，原地抛投';
        // 新增间距只用于真实两步。若执行层退回单步、落脚受阻或仍需运球，沿用原先的空间和判断。
        const two=straight && !brake && offer('floater',0,value,why,space+retreat,true,true);
        if (!two && ordinary) offer('floater',0,value,why,running ? space+(brake ? retreat : 0) : null,brake);
      }
    }
    if (running && f.d>3.15 && f.fv>4 && f.fv>.8*p.speed && touch>.88 && p.r.lay>p.r.dunk && A.layQ(p.r,'floater')>.68 &&
        (!best || best.approach || best.v==='normal' || best.v==='dunk') && !f.flying) {
      const stop=nearest(live.filter(q=>q.z<.1 && toward(q)>1.6 && dist(q,H)<2.35 && scalar(q,f.h)<2 &&
        Math.abs((q.x-p.x)*f.h.y-(q.y-p.y)*f.h.x)<1.6 && dist(q,p)>2.1 && rimThreat(q,p)>.70),p);
      if (stop && Math.abs(stop.vy*f.h.x-stop.vx*f.h.y)<2.35 && (!runner || dist(runner,p)>2.55 || runner===stop)) {
        const space=dist(p,stop);
        offer('floater',0,1.02+.26*rimThreat(stop,p)+.39*touch,'前方仍有人护筐，提前收步抛投',space,true);
      }
    }
    if (f.d>4.25 || !mark || !running || f.fv<p.speed*.65) return best;
    const dx = (mark.y - p.y) * f.h.x - (mark.x - p.x) * f.h.y;
    const slide = mark.vy * f.h.x - mark.vx * f.h.y;
    const side = -Math.sign(dx + 0.25 * slide) || p.hand;
    const lateral = Math.abs(dx), drift = Math.abs(slide);
    const closing = dx * slide < 0, cross = Math.abs(dx + 0.21 * slide);
    if (running && gap > 1.15 && gap < f.L + 0.8 && f.lay) {
      const skill = 0.91 + 0.15 * p.r.lay;
      // 对手正从一肩横切且即将封住中路时，也可护球转身或跳到空侧。
      const pin = closing && lateral > 0.55 && cross < 0.72 && drift < 4.6;
      if (-slide * side > 1.15)
        offer('euro', side, skill + Math.min(0.23, 0.22 * tend.euro), '领防横移，欧洲步绕开');
      if (lateral > 0.4 && gap < 2.1 && (drift < 1.95 || pin))
        offer('spin', -Math.sign(dx), skill + 0.12 * tend.spin + 0.08 * p.r.hnd + 0.06 * Math.min(1,lateral), '防守压向一肩，转身护球');
      if ((drift < 1.55 || (pin && drift < 3.2)) && gap <= 1.94)
        offer('hop', pin ? -Math.sign(dx) : side, skill + 0.12 * tend.hop + 0.08 * p.r.str, '侧面有落点，双脚跳步');
    }
    return best;
  }

  function legalFinish(A, p, {r,play}, f) {
    const can = (v) => A.canFinish3(p, f, v);
    if (f.back && can('back')) return { v: 'back' };
    const dunk = can('stand') ? 'stand' : can('dunk') ? 'dunk' : null;
    const touch = can('normal'),
      power = can('power');
    if (dunk) {
      const strength = dunk === 'stand' ? r.sdunk : r.dunk;
      if (!touch || strength + .16*r.str + .13*(play.dunk-.5) >= r.lay) return { v: dunk };
    }
    if (power && r.str > r.lay) return { v: 'power' };
    if (touch || power) return { v: touch ? 'normal' : 'power' };
    return null;
  }
  // 执行层。只兑现胜出的动作，接触和结果一律由比赛引擎结算。
  function applyScreen({ G, T, canScreen, clearPick, plant, screenHit }, h, cs, out, off, call) {
    const candidates = off.filter(
      (p) => cs[p.id].kind === 'screen' && canScreen(p) && !G.needClear && Math.hypot(p.vx, p.vy) < 0.85
    );
    const s = candidates.find((p) => p === T.pick?.s) || candidates[0];
    if (T.pick && T.pick.s !== s) clearPick();
    if (!s) return;
    const ds = G.players
      .filter((d) => d.tm !== h.tm && !d.off && d.opp && d.opp !== s && d.opp.tm === s.tm)
      .sort((a, b) => dist(a, s) - dist(b, s));
    if (!ds.length) {
      clearPick();
      return;
    }
    if (!T.pick) {
      const d = ds.find((d) => d.id === cs[s.id].mark) || ds[0];
      T.pick = {
        s,
        h: d.opp,
        d,
        at: G.time,
        phase: 'set',
        offball: d.opp !== h,
        side: s.x < d.x ? -1 : 1,
        // 掩护人响应的是上一拍收到的呼叫。持球人在站定当拍已转肩，仍须保留约定的球侧。
        highSide: call?.mate === s.id && call.h === h.id && d.opp === h ? call.highSide : 0,
        planted: { x: s.x, y: s.y }
      };
    }
    plant(s);
    out[s.id].screen = true;
    const P = T.pick;
    if (!P.contact)
      for (const d of ds) {
        if (dist(d, s) >= 0.94) break;
        Object.assign(P, { h: d.opp, d, offball: d.opp !== h, side: s.x < d.x ? -1 : 1 });
        screenHit(P, h, d, d.opp);
        if (P.contact) {
          // 接触可能在本拍防守分工后才触发延误，撤销失效的弱侧指令。
          if (T.show) T.brain.coverage = null;
          break;
        }
      }
  }
  // 防守人用已有跟防反应估计横移，读持球人、自己对位和弱侧。绝不读取进攻候选、出球对象或投篮结果。
  // 先各自报出协防成本，再统一指派一人。过掩护、换防和原有封盖按键由 team3 处理。
  function defend(api, h, d, previous, beaten, emergency, spot, shoulder, atRim) {
    const { G, T, GM, benchFor, guardRead, readCut } = api;
    const plan = benchFor(d.tm)?.plan.defense;
    const rim = plan === 'rim',
      perimeter = plan === 'arc';
    const take = GM.K.t3hTake;
    // 对球伸手或封盖仍在执行防球任务，起跳抢板、切别人的球不能算接防到位。
    const blocking = p => p.action?.type === 'block' && !p.action.reb &&
      (p.action.targetId == null || p.action.targetId === h.id);
    const swiping = p => p.action?.type === 'steal' && p.action.targetId === h.id;
    const free = p => !p.action && p.z < .1;
    const defenders = G.players.filter((p) => p.tm === d.tm && p !== d && p.opp && !p.off);
    const reads = [];
    for (const p of defenders) {
      const m = p.opp;
      const sense = 0.48 * p.tendency.help + 0.3 * p.r.dcon + 0.22 * p.tendency.read;
      const reach = 0.46 * p.r.intD + 0.28 * p.r.blk + 0.16 * p.r.str + 0.1 * p.r.vert;
      const feet = 0.6 * p.r.lat + 0.4 * p.r.spd;
      const mark = guardRead(p, m),
        ball = guardRead(p, h);
      const u = axis(mark, H),
        depth = dist(mark, H),
        run = scalar(mark, u);
      const inside = readCut(p, m, mark, ball, plan);
      const cut = !!inside || (run > 1.35 && depth < 6.25);
      const lead = clamp((p.tendency.read - 0.42) * 0.34 + 0.04, 0, 0.22);
      // 对手外弹/横移后才按实测速度追半步，不预读目标，向篮下的第一步仍走原有守内线判断。
      const relocate = !T.pick && !T.handoff && dist(ball,H)>3.6 && depth>4.6 && run<-.75 &&
        speed(mark)>2.4 && m.r.three>=.69;
      const aim = project(mark, cut ? lead : .06*sense + (relocate ? .11*sense*feet : 0));
      const arc = GM.isThree(aim.x, aim.y);
      // 如果自己离开，其他人何时能补到这个接应点？队友正在被掩护或倒地时不能指望他。
      const eta = clamp(dist(ball, aim) / 14 + 0.1, 0.2, 0.63);
      let uncovered = 5,
        corridor = 5;
      for (const other of [d, ...defenders]) {
        if (other === p || other.stun > 0.12 || other.screenSlow3 > G.time) continue;
        const observed = guardRead(p, other),
          next = project(observed, Math.min(0.29, eta * 0.6));
        const close = Math.max(0, eta - 0.18) * (1.25 + 1.65 * other.r.lat);
        uncovered = Math.min(uncovered, dist(aim, next) - close);
        corridor = Math.min(corridor, lane(ball, aim, [{ ...point(observed), certainty: 1 }], eta, 0.04));
      }
      const danger =
        receiveThreat(m.r, dist(aim, H), uncovered, arc, cut, run, m.tendency.move, sense, m.tendency.passIQ) -
        0.19 * clamp((0.9 - corridor) / 0.55) * p.tendency.read;
      // 守射手时留出横移可追的距离。对手正面切入先抢内侧，脚步不足时更早留身位。
      const stay = clamp((m.r.three - 0.62) / 0.3);
      const base = 0.7 + 0.52 * (1 - feet) + 0.58 * rim + GM.K.t3hSag * depth * p.tendency.help;
      const sag = arc ? base * (1 - 0.58 * stay) * (perimeter ? 0.48 : 1) : base;
      // 无球弱射手的射程与教练指定的收缩取较大值。已读到的反切仍交给抢内侧路线。
      const drop = cut ? null : api.offBallDrop(p, m, depth, dist(mark, ball), plan);
      const buffer = Math.min(Math.max(0.12, depth - 0.65), cut ? 1.18 + 0.24 * p.tendency.read : Math.max(sag, drop?.gap ?? 0));
      // 预判好的外线防守人向传球线靠半步，脚步跟不上或对手已反切时先保内侧。
      const deny =
        arc && !cut && stay > 0.36 && depth > 6 && dist(mark, ball) > 2.4
          ? 0.6 * clamp((p.tendency.read - 0.5) / 0.42) * clamp((feet - 0.46) / 0.39) * clamp((p.r.stl - 0.35) / 0.45)
          : 0;
      const home = inside || offset(offset(aim, u, buffer), axis(aim, ball), deny);
      const cost = dist(p, spot) / (3.6 + 3 * feet) + 0.28 * (1 - sense) + 0.21 * (1 - reach);
      const leave = danger * (0.58 + 0.3 * sense) + (perimeter && arc ? 0.31 : 0) - 0.18 * rim;
      const hold = previous?.h === h && previous.helper === p;
      // 只在原有协防候选内排序。让出无投射点的代价较低，赶不到、看不见仍不能接管。
      const help = cost + leave - .23*(drop?.help ?? 0) - (hold ? 0.19 + 0.17 * p.r.dcon : 0);
      const guarding = hold && !previous.trail && dist(p,h) <= take;
      const available = p.ctrl === 'cpu' && !p.stun && api.canReadHelp(p,h) &&
        (free(p) || hold && blocking(p) || atRim && guarding && swiping(p));
      const front =
        depth < 3.55 &&
        dist(ball, mark) > 3.0 &&
        dist(p, mark) < 2.65 &&
        dist(p, H) > depth + 0.42 &&
        dist(p, ball) < dist(mark, ball) - 0.28 &&
        lane(ball, mark, [{ ...point(p), certainty: 1 }], 0.12, 0) < 0.9;
      reads.push({
        p,
        m,
        mark,
        ball,
        front,
        cut,
        arc,
        danger,
        home,
        help,
        reach,
        feet,
        sense,
        available,
        hold,
        guarding,
        kind: cut ? 'cut' : arc && stay > 0.54 ? 'shooter' : 'track',
        sprint: cut || dist(p, home) > 2.6
      });
    }
    // 同一次终结中，领防追回半步不应撤走已经接手或正在封盖的队友。
    // 离手、传球、被撞开或转为真人操作时，立即按当前可用人选重读。
    const finishing = emergency && !h.action?.released && ['layup', 'dunk'].includes(h.action?.type);
    // 交回对位也要有人真正赶到。已在篮下贴住的补防人守完这一拍，包括抢板落地、假投和再起。
    const close = dist(d,h) <= take;
    const recovered = close && !beaten && !d.stun && d.screenSlow3 <= G.time &&
      (free(d) || blocking(d) || swiping(d)) && api.canTakeBall(d,h,spot);
    const contest = reads.find(a => a.hold && a.available && (
      finishing && (blocking(a.p) || previous.took && (!atRim || a.guarding)) ||
      atRim && a.guarding && !recovered && (previous.took || !finishing)
    ));
    const behind = reads.find((a) => a.front);
    if (behind && !contest && !(beaten && emergency)) {
      const guard = reads.find((a) => a !== behind && a.available);
      const target = offset(behind.mark, axis(behind.mark, H), 0.77);
      if (guard) {
        const risk = clamp((guard.danger - 0.65) * 1.8);
        const desire = 0.54 * guard.sense + 0.46 * guard.reach + 0.24 * rim - 0.29 * perimeter - 0.46 * risk;
        const length = dist(guard.home, target);
        if (!guard.cut && desire > 0.34 && length > 0.75) {
          guard.home = offset(guard.home, axis(guard.home, target), Math.min(length, clamp((desire - 0.24) * 1.6) * 4.6));
          guard.kind = 'tag';
          guard.sprint = dist(guard.p, guard.home) > 2.3;
        }
        // 只有低位身后已有同伴，才能继续绕前，否则先撤回内侧。
        if (dist(guard.p, target) < 2.5 && behind.sense > 0.62 && !behind.cut) {
          behind.home = offset(behind.mark, axis(behind.mark, behind.ball), 0.89);
          behind.kind = 'front';
        }
      }
    }
    const eligible = reads.filter((a) => a.available).sort((a, b) => a.help - b.help);
    // 旧补防人已被带离，不能凭上一帧的接手标记挤走已在出手线上的队友。
    const arrived = atRim && previous?.h === h && previous.took && dist(previous.helper,h) > take &&
      eligible.find(a => dist(a.p,h) <= take && api.canTakeBall(a.p,h,spot));
    // 领防还在空中争板时，位置投影不能代表他已落地。近处队友先补这一拍，到位前不必交换对位。
    const support = atRim && d.action?.reb && eligible.find(a => dist(a.p,h) <= take);
    const best = contest || arrived || support || eligible[0];
    if (best && (contest || support || arrived && !recovered || beaten && emergency)) {
      const left = reads.find((a) => a !== best && a.p.ctrl === 'cpu');
      const helper = best.p,
        next = left?.p;
      const took = best.hold && previous.took && (!atRim || best.guarding) || api.canTakeBall(helper, h, spot);
      // 叫补防不等于已经换防。领防仍能先赶到球侧就继续追，帮手按 cover 同时抢身前。
      const tracking = previous?.h === h && previous.trail && !T.pick && !T.handoff &&
        (finishing || (!h.action || h.action.type === 'move') && scalar(h,axis(h,H)) > GM.K.t3hAtk) &&
        dist(d,spot) < dist(helper,spot) + GM.K.t3hTake;
      const trail = !took && !d.stun && d.screenSlow3 <= G.time &&
        (tracking || close && (atRim && !contest || finishing || shoulder && previous?.h !== h));
      // 比较两种回位的总耗时，优先让危险接应人有防守，避免两名防守人都去堵球。
      if (!trail && next) {
        const eta = (a, b) => (dist(a, b.mark) * (1 + 0.85 * b.danger)) / (3.6 + 3 * a.r.lat);
        const swap = eta(next, best) + eta(d, left) + 0.13 < eta(next, left) + eta(d, best);
        next.opp = swap ? best.m : left.m;
        d.opp = swap ? left.m : best.m;
        left.kind = 'recover';
      } else if (!trail) d.opp = best.m;
      if (!trail) helper.opp = h;
      best.kind = 'help';
      T.cover = { h, helper, spot, next, took, trail };
    }
    // 只保留这一帧的位置目标。已接手持球和轮转的人按真实新对位执行。
    const orders = [];
    for (const a of reads)
      if (a.p.ctrl === 'cpu' && a.kind !== 'help' && a.kind !== 'recover')
        orders[a.p.id] = { mark: a.m.id, spot: a.home, sprint: a.sprint, kind: a.kind };
    return { orders, reads: reads.map((a) => ({ id: a.p.id, mark: a.m.id, kind: a.kind, danger: a.danger, cost: a.help })) };
  }

  // 活球半场。观察和选择先全部完成，再逐人提交输入。散球、篮板和清球由 team3 接管。
  function create(api) {
    const {
      G,
      T,
      A,
      GM,
      go,
      send,
      pressJumpShot,
      benchFor,
      clearPick,
      groundWindup,
      passFlight,
      passPoint,
      alleyArc,
      alleyLead,
      alleyEndZ
    } = api;
    let states = null,
      profiles,
      frame = 0,
      team;
    const random = A.routeRandom();
    let check;
    // 只记本场实际吃到的近筐盖帽。换进攻权会清空临场意图，不能抹掉交手经历。
    const denials = new Map();
    const session = { reset, step, clearStep,
      rimBlock(sh,df) {
        const old=denials.get(sh);
        const repeat=old && old.mark===df && G.time-old.at<40;
        denials.set(sh,{mark:df,at:G.time,count:repeat ? Math.min(2,old.count+1) : 1});
      },
      receiveCheck(h) { check = h && { owner: h, ...xy(h) }; },
      rimRunner(p) {
        if (p.ctrl!=='cpu') return false;
        const play=GM.playProfile(p.arch);
        return rimFinisher({r:p.r,play,lead:leadRating(p.r,play)});
      },
      lead(p) { return leadRating(p.r,api.GM.playProfile(p.arch)); },
      // 仅用于非经理人场次，组织能力足够的电脑队友可以代替终结者接开球。
      startGuard(h, team) {
        if (h.ctrl!=='cpu' || support(api.GM.playProfile(h.arch))<.55) return h;
        const guard = team.reduce((a,b) => this.lead(a)>=this.lead(b) ? a : b);
        return leadEdge(guard,this.lead(h),this.lead(guard)) ? guard : h;
      },
      last: null, coverage: null, defend: (...args) => defend(api, ...args) };
    // 自带清球和接清球传球都在接近外线时提前转头。过线仅沿用本人视线角度，
    // 不继承上个球权的站位记忆、进攻意图，也不在清球时读取防守或提交投篮。
    let clearing = null;
    function clearStep(p, dt) {
      session.coverage = null;
      if (states) reset();
      session.sight = [];
      if (p.ctrl !== 'cpu' || GM.distHoop(p) < 4.5) { clearing = null; return; }
      if (clearing?.player !== p) clearing = { player: p, gaze: p.face };
      clearing.gaze = turnGaze(p, clearing.gaze, H, clamp(p.tendency.vision), dt);
      session.sight[p.id] = { angle: clearing.gaze };
    }
    function reset() {
      clearing = null;
      session.sight = [];
      session.coverage = null;
      session.guardEyes = [];
      check = null;
      if (!states) return;
      states = roll = active = null;
      profiles = null;
      frame = 0;
      session.last = null;
    }
    let roll, active;
    function step(h, dt = 1/60) {
      const out = [];
      session.sight = [];
      // 一旦离开开球点、做动作或交球，退回弧顶也不再是原先的静止站位。
      if (check && (h !== check.owner || T.pass || h.action || dist(h, check) >= .9)) check = null;
      // 每一拍按实际控制权选人。所有人都出现在观察中，真人和正在执行指定配合的人不领自主输入。
      const wall = T.pick?.command ? T.pick : null;
      const off = G.players.filter((p) => p.tm === G.off && p.ctrl === 'cpu' && !p.off &&
        p !== wall?.s && !(wall?.offball && wall.h === p && p !== h) &&
        p !== T.handoff?.to && !(T.pass && !T.pass.delivery && p === T.pass.to));
      if (T.pass) {
        roll = active = null;
        if (!wall) clearPick();
        const pass = T.pass;
        let passerView, supportRun;
        const signal=benchFor(G.off)?.plan?.attack || 'auto';
        // 球飞行时仍在观察。接球人先转头看向篮筐；不能把没看到的领防人当成空位。
        if (states && team === G.off) {
          const snapshot = makeSnapshot(api, profiles);
          for (const p of off) {
            const eye = states[p.id].eye;
            if (p === pass.to) eye.look = H;
            const seen = observe(snapshot, p.id, eye, frame);
            if (p===pass.from) passerView=seen;
            // 低位接球后可能直接起步。球已飞向队友、弱侧本人也看见他时，沿用同一次接应判断。
            // 不改变传球者及接球者的传接路线，保留空接、手递手和指定战术。
            else if (p!==pass.to && !wall && !pass.oop && !pass.finishFeed && !pass.route?.exchange &&
                     pass.t>=0 && !p.action && !p.stun && p.stam>10 && !G.needClear &&
                     (signal==='auto'||signal==='cut') && (!T.clock || G.shotClock>2)) {
              const {mates,defs}=knownPlayers(seen);
              const to=mates.find(q=>q.id===pass.to.id && q.visible);
              if (to && dist(to,H)<4.65 && dist(G.ball,to)<dist(pass.from,to) &&
                  scalar(G.ball,axis(G.ball,to))>0) {
                const from=mates.find(q=>q.id===pass.from.id);
                const old=states[p.id].mem.intent;
                const cut=divePocket(seen.self,to,from,mates,defs,old,old?(frame-old.start)/60:0);
                if(cut) supportRun={player:p,aim:cut.via || cut.target,sprint:cut.length>1.35};
              }
            }
            session.sight[p.id] = { angle: eye.gaze };
          }
        }
        for (const p of off) {
          const c = session.last?.[p.id];
          const spot = pass.sx != null ? { x: pass.sx, y: pass.sy } : pass.delivery;
          // 高吊朝预计落点接球，空接沿用原引擎起跳，其他人继续自己的跑位。
          if (p === pass.to && !pass.oop && !p.action && !p.stun) {
            // 接回外弹球时留出减速距离，不能把瞄准点当成还要冲过的顺下点。
            // 近筐改传先看接球时的动量。向外跑的接应人按球的剩余时间收步，往篮下冲的仍可顺势终结。
            const outward = pass.finishFeed && spot && dist(spot,H)<4.55 && dist(p,spot)<1.9 &&
              scalar(p,axis(H,p))>.7;
            const arriving = spot && (c?.route==='pop' || pass.finishFeed && p.r.three>=.69 ||
              pass.postOut && p.r.three>=.73 && GM.isThree(spot.x,spot.y)) && dist(spot,H)>4 && dist(p,spot)<2.35;
            // 突分瞄准线外时，够得着球不代表脚已过线。线内继续按原落点配步，
            // 跨线后再按惯性松杆。球到即结束接应，不补步或改写出手分值。
            const left=pass.duration-pass.t;
            const settle=arriving && pass.finishFeed && left<.27 && dist(spot,p)<1.36 &&
              (!GM.isThree(spot.x,spot.y) || GM.isThree(p.x,p.y)) &&
              dist(spot,project(p,Math.min(.14,left)))<.57;
            out[p.id] = settle ? A.zeroInp() : pass.inStride || arriving || outward ? api.meetInput(p,spot,left) : go(p, spot.x, spot.y, true, 'cut');
          } else if (p===supportRun?.player) {
            out[p.id]=go(p,supportRun.aim.x,supportRun.aim.y,supportRun.sprint);
          } else if (p===pass.from && pass.t>=0 && !wall && !p.action && passerView && rimFinisher(passerView.self) &&
                     dist(p,H)>5.35 && !p.stun && !p.z) {
            // 高位交出球后就沿侧面跟进，不必等队友接稳才起步。
            const {mates,defs}=knownPlayers(passerView);
            const target=returnInside(p,spot,mates,defs);
            out[p.id]=target ? go(p,target.x,target.y,p.stam>10) : A.zeroInp();
          } else if (c?.kind === 'move' && p !== pass.from) {
            const aim = c.via || c.target;
            out[p.id] = go(p, aim.x, aim.y, c.sprint);
          } else out[p.id] = A.zeroInp();
        }
        frame++;
        return out;
      }
      if (!states || team !== G.off || G.players.some((p) => states[p.id].player !== p || states[p.id].arch !== p.arch)) {
        frame = 0;
        team = G.off;
        roll = active = null;
        states = G.players.map((p) => ({ player: p, arch: p.arch, ratings: p.r, eye: eyes(), mem: {} }));
        if (clearing && clearing.player === h && h.ctrl === 'cpu' && G.clearOk != null && G.clearOk >= h.gotT) {
          states[h.id].eye.gaze = clearing.gaze;
          states[h.id].eye.look = H;
        }
        clearing = null;
        profiles = G.players.map((p) => profile(p, GM));
      }
      for (const p of G.players) {
        const st = states[p.id];
        if (st.ratings !== p.r || Object.keys(profiles[p.id].r).some((k) => profiles[p.id].r[k] !== clamp(p.r[k] ?? 0))) {
          profiles[p.id] = profile(p, GM);
          st.ratings = p.r;
        }
      }
      const coach = benchFor(team);
      const signal = coach?.plan?.attack || 'auto',
        core = coach?.plan?.core ?? -1;
      const paint = signal === 'paint' ? coach.target(team) : -1;
      const screener =
        signal === 'pick'
          ? off.filter((q) => q !== h).sort((a, b) => b.r.str + 0.4 * b.r.oreb - a.r.str - 0.4 * a.r.oreb)[0].id
          : -1;
      let dribbler;
      const physics = {
        layTime: GM.K.layTi,
        floatTime: GM.K.floTi,
        floatFit: h ? A.finishAI.floatFit(h.r) : 0,
        gatherTime: GM.K.gathT,
        stepLiftDir: A.stepLiftDir,
        stepArc: A.stepArc,
        stepScoopLift: A.stepScoopLift,
        inoutBase: () => A.inoutBase(h),
        inoutStride: A.inoutStride,
        openSteps: (steps,defs,mates) => A.finishAI.clearSteps(h,steps.wp,null,null,[...defs,...mates]),
        finishSteps: (plan,v,side=0) => A.finishSteps3(h,plan,v,side),
        postMix: GM.K.poMix, postLean: GM.K.poLean, layLimit: GM.K.layMax*GM.K.layK,
        contact: GM.K.bdR,
        chargeRadius: GM.K.foulChargeRA,
        blockFront: GM.K.bFront,
        wrapStart: PH.AirPass.wrapStart,
        airOutlet: id => api.airOutlet(h,id),
        needle: api.bt(h,'needle'),
        dishWind: q => PH.AirPass.prep(h,q).windup,
        airOpen: GM.K.t3JpOpen, single: GM.K.t3JpP1, double: GM.K.t3JpP2,
        bail: () => 1 + .25*api.bt(h,'bailout') + .15*api.bt(h,'dimer'),
        dream: h && api.bt(h,'dream'),
        canPostFake: () => GM.postFakeAllowed(h),
        baselineDunk: () => A.baselineDunk(h),
        postDunkWindow: plan => A.postDunkWindow(h, plan),
        postHookReady: () => A.postHookReady(h, G.time + 1 / 60),
        postWeights: (plan, read, power) => api.postMixWeights(h, plan, read, power),
        postStep: (plan, read, set) => api.postMixStep(h, plan, read, set),
        finishLane: (plan, defs, mates, assess, pick) => finishLane(A, GM.K, h, plan, defs, mates, assess, pick),
        groundWindup,
        handoffAim:api.handoffAim,
        kickGap:GM.K.t3oKickGap,
        passFlight,
        passPoint,
        alleyArc,
        alleyLead,
        alleyEndZ,
        isThree: GM.isThree,
        legendMid: A.legendMid,
        airTravel: A.airTravel,
        catchShot: GM.K.t3oCS,
        receiveLead: id => A.receiveLead3(G.players[id], 1 / 60),
        contestRange: GM.CFG.contestRange,
        catchGap: GM.K.t3oCSGap,
        retreat: (dx, dy) => {
          // 只有接球起运的预测用副本。真实持球人仍须按移动输入解除合球后才能发招。
          dribbler ??= h.gather ? { ...h, gather:false } : h;
          return A.retreatSpot(dribbler, { dx, dy });
        },
        alleyRange: GM.K.t3AlleyRange,
        alleyRisk: GM.K.t3AlleyAiRisk,
        alleyEnabled: GM.K.t3AlleyAiFreq > 0
      };
      const link = !wall && active?.owner === h && h.ctrl === 'cpu' && active.acquired === T.acquired &&
        active.call.signal === signal && G.players[active.call.mate].ctrl === 'cpu' ? active.call : null;
      // 只广播真实站定和接触，不把队友本帧尚未执行的动作当信号。
      const P = T.pick;
      if (roll && (wall || roll.h !== h.id || frame > roll.until || dist(G.players[roll.s], H) < 2.1)) roll = null;
      let pick = roll;
      if (P && !P.offball && P.h === h) {
        const elapsed = G.time - P.at;
        pick = {
          h: h.id,
          s: P.s.id,
          at: P.at,
          mark: P.d.id,
          side: P.side,
          highSide: P.highSide,
          contact: !!P.contact,
          exchange: !!P.handoff,
          turn: P.handoff?.turn,
          exit: P.handoff?.exit,
          wide: P.handoff?.wide
        };
        if (!wall && (P.contact ? G.time >= P.release : elapsed > (P.handoff?.turn ? 0.46 : 0.68))) {
          roll = pick = { ...pick, afterExchange: pick.exchange, exchange: false, roll: true, until: frame + 50 };
        }
      }
      // 只接续上一拍实际赶向领防人的跑位。已有站定、递手或手动指令时不再分配第二人。
      let approaching, remaining = Infinity;
      if (!P && !pick && !T.handoff && !link?.exchange) for (const p of off) {
        const mem = states[p.id].mem, last = mem.intent;
        if (mem.frame !== frame-1 || last?.route !== 'ballScreen' || !last.from ||
            last.forPlayer !== h.id || link && link.mate !== p.id) continue;
        // 两侧同时赶来，优先让快到肩位、已经在跑的队友继续，另一人重新找接应点。
        const left = dist(project(p,.15),last.target) - .04*Math.min(8,frame-last.start) - .1*profiles[p.id].play.screen;
        if (left < remaining) { remaining = left; approaching = p; }
      }
      const snapshot = makeSnapshot(api, profiles, T.manager && check?.owner);
      const support=(signal==='auto' || signal==='cut') && !wall && !link && h && dist(h,H)<7.85
        ? pocketRole(off,h,snapshot,states,frame) : null;
      const choices = [];
      for (const p of off) {
        const st = states[p.id];
        const view = observe(snapshot, p.id, st.eye, frame, T.clock ? G.shotClock : Infinity, signal);
        const block = p===h && denials.get(p);
        if (block && G.time>=block.at && G.time-block.at<45 && G.players[block.mark.id]===block.mark)
          view.denial={id:block.mark.id,repeat:block.count>1,weight:(.74+.26*(block.count-1))*clamp((45-G.time+block.at)/20)};
        choices[p.id] = decide(
          {
            ...view,
            physics,
            random,
            sample: A.choiceSample,
            command: p === h ? api.playerCall(p) : null,
            showBusy: p===h && (T.brain.showNext?.[p.id]??-1)>G.time,
            plannedFake: p.action?.type==='shot' && (st.action===p.action ? st.pump : st.fakeAt===frame),
            requested: T.request?.h === p ? T.request.p.id : undefined,
            afterCheck: !!check && p === h,
            manualWall: !!wall,
            approaching: approaching?.id,
            pocketRole: support,
            planted: wall?.s.screen3 ? wall.s.id : undefined,
            released: T.manualRoll?.h === p && T.manualRoll.until > G.time ? T.manualRoll.s.id : undefined,
            shortSpots: api.shortSpots,
            link,
            pick,
            screener,
            core: core < 0 ? -1 : team * 3 + core,
            paint: paint < 0 ? -1 : team * 3 + paint,
            lead: core < 0 || p.id % 3 === core
          },
          st.mem
        );
      }
      session.last = choices;
      frame++;
      for (const p of off) {
        const i = p.id,
          c = choices[i],
          st = states[i],
          a = p.action;
        // 上下步跨出后回看篮筐，不继续追着上一拍假投所晃过的防守人扭头。
        st.eye.look = p.pose.showBall && p.showBall || (c.kind==='upstep' || a?.kind==='uu' ? H : c.look);
        // 顺下时肩膀要跟进攻路线，只跟当前看得见的方向，避免提前拧向身后的目标。
        session.sight[i] = { angle: st.eye.gaze, aim:c.route==='roll' ? null : st.eye.goal, show: c.showLook || !!p.pose.showBall };
        const o = (out[i] = A.zeroInp());
        if (p===h && c.floatExit) {
          o.floatExit=c.floatExit;
          if (c.floatExit.pick==='pull') o.a1=o.plannedJumper=true;
          continue;
        }
        if (p===h && c.route==='jab') {
          o.a3=true; o.dx=c.gesture.x; o.dy=c.gesture.y; o.rsNoFin=true;
          continue;
        }
        // 只有实际开始送臂才中断原出手。球在离手前仍可被切掉。
        if (p === h && c.kind === 'pass' && c.route === 'dish' && send(p,G.players[c.to],c.pass,null,c)) continue;
        // 收脚的最后一拍还带横向速度，此时不能让边线纠偏替接球人启动运球。
        if (p.hasBall && (p.uuShot || p.dribDead) && c.kind === 'wait') o.plannedStep = true;
        if (p.hasBall && (a?.type === 'shot' || a?.type === 'layup')) {
          if (st.action !== a) {
            st.action = a;
            st.pump = a.type === 'shot' && st.fakeAt === frame - 1;
            st.release = st.pump ? Math.min(0.08, GM.K.fkCpu * 0.4) : A.cpuRelease(p, a);
          }
          if (st.pump) o.plannedJumper = true;
          // 按键在本帧积分前采集，跳投在积分后结算。选择距目标更近的可执行帧。
          const jumper = a.type === 'shot' && !st.pump && !a.V?.hook && !a.V?.post;
          o[a.btn || 'a1'] = jumper ? a.t + 1.5 * dt < st.release : a.t < st.release;
        } else if (c.kind === 'post') {
          const cmd = Object.assign(o,c.post);
          if (cmd.a1) {
            cmd.plannedJumper = true;
            if (cmd.postFakeSide) st.fakeAt = frame;
          }
        } else if (c.kind === 'useScreen') {
          out[i] = api.pickHandler(p) || o;
        } else if (c.kind === 'move' || c.kind === 'handle' || c.kind === 'finish') {
          const aim = c.via || c.target;
          const cmd = (out[i] = go(p, aim.x, aim.y, c.sprint, c.route === 'cut' || c.route==='postCut' ? 'cut' : null));
          if (c.route==='edgeEscape') cmd.alongLine=true;
          // 退出背身先松键。上一拍还在背身时，底层会把普通横移当成主动转身。
          if (p.post && c.kind === 'move') cmd.mx = cmd.my = 0;
          if (p.hasBall && c.route === 'turn' && c.sprint && dist(p, c.target) > 0.7) cmd.sprint = true;
          if (c.kind === 'handle') {
            // 方向手势和普通移动分开。以真实持球手、出招时速度和原有能力表决定最终动作。
            Object.assign(cmd, { dx: c.gesture.x, dy: c.gesture.y, a3: true, rsNoFin: true, dragStep: !!c.dragStep });
          }
          if (c.kind === 'finish') {
            Object.assign(cmd, { a2: true, finishPick: c.finishPick });
            if (c.finishPick?.v === 'stepScoop') Object.assign(cmd, {mx:0, my:0, sprint:false});
          }
        } else if (c.kind === 'fake') {
          const cmd = (out[i] = pressJumpShot(p));
          if (cmd.a1) {
            cmd.plannedFake = true;
            if (c.route === 'stepFake' || c.stepProbe) cmd.stepFake = true;
            st.fakeAt = frame;
          }
        } else if (c.kind === 'upstep') {
          const u = axis(p, c.target);
          Object.assign(o, { plannedStep: true, aimStep: true, arcStep: c.route==='wideStep' || c.route==='arcStep', wideStep: c.route==='wideStep', a3: true, dx: u.x, dy: u.y });
        } else if (c.kind === 'shot') {
          const cmd = (out[i] = pressJumpShot(p));
          if (c.command && cmd.a1) T.shootCall = null;
          if (c.gesture) { cmd.mx=c.gesture.x; cmd.my=c.gesture.y; }
          else if (c.route === 'drift') {
            const dir = axis(p, c.target);
            cmd.mx = dir.x;
            cmd.my = dir.y;
          }
        }
      }
      // 跑位真正胜出后再结束呼叫。沿用普通顺下的接应窗口，不创建站定、接触或掩护加成。
      const early = approaching && choices[approaching.id]?.early && approaching;
      if (early) {
        const mark = choices[early.id].mark;
        const side = Math.sign(G.players[mark].x - early.x) || -1;
        roll = { h:h.id, s:early.id, mark, side, roll:true, early:true, until:frame+50 };
      }
      if (!wall && !T.handoff && !early) applyScreen(api, h, choices, out, off, link);
      // 实挡碰撞或持球人过肩后主动顺下，解除掩护后保留接应窗口，不创建接触或延长减速。
      const released = P && !P.contact && !pick?.exchange && choices[P.s.id]?.route==='roll' && !early;
      if (!wall && P?.h===h && !P.offball && !T.pick && !pick?.roll && (P.highSide && P.contact || released))
        roll = { ...pick, roll:true, until:frame+50 };
      // 已经完成交接，但防守绕开、递球人失去挡人站姿时，也要给双方一次读顺下和外弹的机会。
      // 只有实际撞上才记录接触。没有交接或持球人已换的回合不延续。
      if (!wall && !T.pick && pick?.exchange && P?.h===h && !P.contact && P.s===T.lastPass?.from &&
          T.lastPass.to===h && T.lastPass.exchange && T.lastPass.at>=h.gotT)
        roll = { ...pick, afterExchange:true, exchange:false, roll:true, until:frame+50 };
      if (roll && frame <= roll.until && choices[roll.s]?.route==='pop' && !roll.extended) {
        roll.extended = true;
        roll.until += 38;
      }
      const c = choices[h.id];
      active = !early && c?.link ? { owner: h, acquired: T.acquired, call: c.link } : null;
      if (c?.kind === 'pass' && c.route !== 'dish') send(h, G.players[c.to], c.pass, c.exchange || null, c.command && c.pass === 'alley' ? null : c);
      return out;
    }
    return session;
  }

  PH.Brain3 = { create, dishSkill, turnGaze, sight, neckLimit, shoulderLimit, canTurn, peripheralAngle };
})();
