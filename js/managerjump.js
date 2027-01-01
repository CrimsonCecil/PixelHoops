// 3V3 经理人专用。球权待定期间由本模块接手，落点用同一套可见骨架判断。
(function (PH) {
  PH.managerJump = function (tipLive) {
    const { game, T3 } = PH,
      { G, t5: A } = game,
      T = T3.T;
    const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
      smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
    const pos = (b) => [b.x, b.y, b.z],
      gap = (a, b) => Math.hypot(a[0] - b.x, a[1] - b.y, a[2] - b.z);
    const team = (t) => G.players.filter((p) => p.tm === t && !p.off);
    const read = (p) => clamp((p.r.oreb + p.r.dreb) * 0.31 + (p.r.rej ?? 0.7) * 0.22 + (p.r.hus ?? 0.7) * 0.16);
    const leap = (p) => A.boardVelocityZ(p, A.boardPlant(p, read(p)));
    const upside = (p) => p.h * (1 + 0.2 * (p.col.body?.arm || 1)) + leap(p) ** 2 / (2 * A.GP);
    const leader = (t) => team(t).sort((a, b) => upside(b) - upside(a))[0];
    const note = (type, data = {}) => T3.onJump?.(type, data);
    let j, attempt, source, late;
    function handsOn(p, b) {
      const r = PH.dishRig(p);
      return ['L', 'R'].map((side) => ({ p, side, d: gap(r['hand' + side], b) })).filter((h) => h.d <= PH.render.BALL_R);
    }
    // 已经成功的抢断不再申请争球。只在本帧真实触球而持球人仍收球时复核接触。
    function consider(p, q) {
      if (
        j ||
        q.action ||
        q.post ||
        q.catchDribbled ||
        !q.gather ||
        !q.catchHold ||
        q.passCatchT == null ||
        G.time - q.passCatchT > 0.4
      )
        return;
      if (!attempt || attempt.time !== G.time) attempt = { time: G.time, q, ds: [] };
      if (attempt.q === q) {
        attempt.ds.push(p);
        return true;
      }
    }
    // 抢板者已触球，仍在从头顶向胸前收的阶段。只给原来就在争板的对手继续合手的机会。
    // 先前的篮板已记录，后续属于持球对抗，不能再判一次篮板。
    function followGather() {
      const b = G.ball,
        p = G.players[b.holder],
        g = p?.boardGather;
      if (
        !g ||
        g.lockRead ||
        g.low ||
        ['chin', 'rip'].includes(g.style) ||
        G.time - g.at > 0.16 ||
        G.time <= g.at ||
        !p.hasBall ||
        (p.action && !p.action.reb)
      )
        return;
      const own = handsOn(p, b);
      if (!own.length) return;
      for (const r of G.players) {
        if (
          r.tm === p.tm ||
          r.stun ||
          r.off ||
          !r.action?.reb ||
          r.action.rbS === 'tip' ||
          r.action.rodSecond ||
          Math.hypot(r.x - b.x, r.y - b.y) > 1.02
        )
          continue;
        const f = (b.x - r.x) * Math.cos(r.face) + (b.y - r.y) * Math.sin(r.face);
        if (f < 0 || b.z < r.z + r.h * 0.76) continue;
        const q = { ...r, pose: { ...r.pose } };
        delete q.pose.board;
        A.reachBoard(q, b);
        if (!q.pose.board) continue;
        const touch = handsOn(q, b);
        if (touch.length < own.length) continue;
        // 只有双手都够得着才能对抗双手。用臂展和来球方向，不能隔着身体夺球。
        const gap = Math.hypot(r.x - p.x, r.y - p.y);
        if (Math.hypot(p.x - b.x, p.y - b.y) + gap < Math.hypot(r.x - b.x, r.y - b.y) + 0.08) continue;
        g.lockRead = true;
        return probe(
          'gather',
          b,
          [own[0], { ...touch[0], p: r, pose: q.pose.board, stretch: q.sq, clampBoth: own.length === 2 }],
          p,
        );
      }
    }
    // 收球后球仍暴露在身前，贴防者可探双手。起步、传球、转身护住和跳封都会让机会消失。
    // 只补充防守球员空闲的手，不接管持球人的移动和选招。伸手速度受防守能力影响。
    // 上篮仅在地面收步、球还暴露时沿用贴身合球。出手、切球、改传和接触判罚均优先。
    // 同一次接球的收球、假投和上篮连在一起算，换防也不能反复合手。
    let triedPress;
    function protectedBall(p, d, b) {
      // 球心在两人连线上的投影。正值表示已过中点，靠近防守人。
      const x = d.x - p.x, y = d.y - p.y, span = Math.hypot(x, y);
      if (!span) return true;
      const exposed = ((b.x - p.x) * x + (b.y - p.y) * y) / span - span / 2;
      // 控球沿用切球保护，终结取上篮、突破扣篮的强项，避免弱扣篮拖累上篮手。
      const handle = 1 - A.finishProtection(p);
      const finish = smooth((Math.max(p.r.lay, p.r.dunk) - .70) / .20);
      const guard = .7 * Math.max(handle, finish) + .3 * Math.min(handle, finish);
      const required = -.20 + .34 * guard + .08 * (.70 - d.r.stl);
      if (exposed >= required) return false;
      note('protect', { owner:p.id, defender:d.id, action:p.action?.type || 'gather', exposed, required });
      return true;
    }
    function exposedSteps(a) {
      return a?.type === 'layup' && a.inSteps && !a.done && !a.released && !a.alley &&
        !a.skill && !a.sk && !a.blocked && !a.blockEscape && !a.shootingFoul &&
        !a.airBody?.blocking && a.foulContact == null && !a.shotTouches &&
        a.swipeAt !== G.time && !T.dish;
    }
    let press;
    const nextReach = new WeakMap();
    function clearReach() {
      if (press?.d.pose.passHands?.pressBall) delete press.d.pose.passHands;
    }
    function pressBall(dt) {
      clearReach();
      const b = G.ball,
        p = G.players[b.holder],
        lay = exposedSteps(p?.action),
        step = lay && p.action.wp?.[p.action.si];
      // 连续迈步的落地拍很短，允许提前跟手。停步护球则等脚落稳，离地时始终不能锁球。
      const closing = step && !step.hold && step.T - p.action.st <= .14;
      if (
        G.phase !== 'live' ||
        b.state !== 'held' ||
        !p?.hasBall ||
        (triedPress?.p === p && triedPress.at === T.acquired) ||
        G.needClear ||
        p.stun ||
        (p.z > .01 && !closing) ||
        p.boardGather ||
        p.blockGather ||
        p.alleyGather ||
        p.chinT > G.time ||
        p.post ||
        (!lay && (p.action ? p.action.type !== 'fake' : !p.gather)) ||
        T.pass ||
        T.dish ||
        (T.clock && G.shotClock < 0.48)
      ) {
        press = null;
        return;
      }
      const openTo = (d) => {
        if (
          d.tm === p.tm ||
          d.off ||
          d.action ||
          d.stun ||
          d.z > 0.01 ||
          d.stam < 12 ||
          d.pose.passHands ||
          d.pose.stealHand ||
          d.pose.board
        )
          return false;
        const x = b.x - d.x,
          y = b.y - d.y,
          dist = Math.hypot(x, y);
        if (dist > 1.08 || x * Math.cos(d.face) + y * Math.sin(d.face) < dist * 0.54) return false;
        return (b.x - p.x) * (d.x - p.x) + (b.y - p.y) * (d.y - p.y) > 0.035;
      };
      if (press && (press.p !== p || !openTo(press.d) || G.time - press.at > 0.26)) press = null;
      if (!press) {
        const d = G.players
          .filter((o) => openTo(o) && !(nextReach.get(o) > G.time))
          .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        if (!d) return;
        const k = PH.dishRig(d);
        press = { p, d, at: G.time, L: k.handL, R: k.handR };
        nextReach.set(d, G.time + 0.64);
      }
      const { d } = press;
      const reach = { pressBall: true, loose: true };
      // 以真实肩宽确定左右手的合球点，骨架再截到两段手臂实际长度。
      for (const side of ['L', 'R']) {
        const hand = press[side],
          s = side === 'L' ? -1 : 1;
        const r = PH.render.BALL_R * 0.76;
        const delta = [b.x + s * r * Math.sin(d.face) - hand[0], b.y - s * r * Math.cos(d.face) - hand[1], b.z - hand[2]];
        const w = Math.min(1, ((4.1 + 3.9 * d.r.stl) * dt) / (Math.hypot(...delta) || 1));
        reach[side] = press[side] = hand.map((v, i) => v + delta[i] * w);
      }
      d.pose.passHands = reach;
      const rival = handsOn(d, b);
      if (rival.length < 2) return;
      const own = handsOn(p, b);
      if (!own.length) return;
      if (lay && p.z > .01) return;
      if (probe(lay ? 'layup' : 'clasp', b, [own[0], { ...rival[0], clampBoth: true }], p)) press = null;
    }
    function settle(dt) {
      const a = attempt;
      attempt = null;
      if (j || G.phase !== 'live' || G.ball.state !== 'held') return;
      if (followGather()) return;
      if (!a || a.time !== G.time || G.ball.holder !== a.q.id || !a.q.hasBall || a.q.action || !a.q.gather) return pressBall(dt);
      const own = handsOn(a.q, G.ball),
        opp = a.ds.flatMap((d) => handsOn(d, G.ball));
      if (own.length && opp.length) {
        const rival = opp.sort((x, y) => x.d - y.d)[0].p;
        const ghost = { ...rival, pose: { ...rival.pose } };
        delete ghost.pose.stealHand;
        A.reachBoard(ghost, G.ball);
        if (handsOn(ghost, G.ball).length < 2) return;
        probe('swipe', G.ball, [own[0], opp[0]], a.q);
      }
    }
    // 地板球第一只手已经触球、第二个人也在捞，最多给他 3 帧合手。
    // 首位的手先挡住来球，触球前保留原拾取资格，不预记抢断、篮板或失误。
    function chaseDrop(b, first, rival, take) {
      if (j || G.phase !== 'live' || G.replay || G.needClear || b.wasShot || b.dead ||
          b.looseAlley || b.dishFrom != null || b.dunkDropFrom != null ||
          (b.handleDrop && !b.poke) || (T.clock && G.shotClock < .4)) return false;
      if ([first,rival].some(h => h.p.z > .01 || h.p.action || h.p.stun || h.p.off) ||
          first.p.tm === rival.p.tm || !rival.p.pose.scoopHand || rival.d > PH.render.BALL_R + .20) return false;
      j = {stage:'reach', b, first, rival, take, t:0};
      G.phase = 'grip';
      note('reach', {ids:[first.p.id,rival.p.id], gap:rival.d});
      return true;
    }
    function chaseTick(dt) {
      const {b, first, rival, take} = j, p = rival.p;
      if (T.clock) G.shotClock = Math.max(0, G.shotClock - dt);
      j.t += dt;
      const k = PH.dishRig(p), hand = k['hand' + rival.side];
      const speed = 3.6 + 2.8 * (p.r.hus ?? .7);
      const w = Math.min(1, speed * dt / (gap(hand, b) || 1));
      const move = pos(b).map((v, i) => hand[i] + w * (v - hand[i]));
      p.pose.scoopHand = {side:rival.side, local:A.scoopLocal(p, move)};
      const own = handsOn(first.p, b), opp = handsOn(p, b);
      if (!opp.length && j.t < .05 && own.length === 1) return;
      j = null;
      G.phase = 'live';
      if (!opp.length || !probe('drop', b, [...own, ...opp], first.p)) take();
    }
    function open() {
      PH.audio?.warmHeld?.();
      start([leader(0), leader(1)], true);
    }
    function rearm() {
      G.phase = 'tip';
      G.banner = null;
      for (const p of G.players) neutral(p, p.x, p.y, p.face);
    }
    function probe(type, b, all, first) {
      if (
        j ||
        G.phase !== 'live' ||
        b.dead ||
        G.replay ||
        b.looseAlley ||
        b.dishFrom != null ||
        b.dunkDropFrom != null ||
        (b.handleDrop && !b.poke)
      )
        return false;
      if (
        (G.needClear && type !== 'gather') ||
        (type === 'drop' && b.wasShot) ||
        (T.clock && G.shotClock < 0.32 && type !== 'board')
      )
        return false;
      if (all.some((h) => all.some((o) => o.p === h.p && o.side !== h.side))) return false;
      const hands = all.filter((h) => h.p === first),
        opp = all.filter((h) => h.p.tm !== first.tm).sort((a, b) => a.d - b.d);
      if (hands.length !== 1 || !opp.length || opp[1]?.p === opp[0].p) return false;
      const h = hands[0],
        o = opp[0];
      if (
        Math.abs(h.d - o.d) > 0.045 ||
        [h, o].some(
          (t) =>
            t.p.stun ||
            (type === 'gather'
              ? false
              : type === 'board'
                ? !t.p.action?.reb
                : t.p.z > 0.01 ||
                  (t.p.action &&
                    !(type === 'clasp' && t.p === first && t.p.action.type === 'fake') &&
                    !(type === 'layup' && t.p === first && t.p.action.type === 'layup' && t.p.action.inSteps) &&
                    !(type === 'swipe' && t.p === o.p && t.p.action.type === 'steal'))),
        )
      )
        return false;
      if (type === 'layup' || type === 'clasp') {
        triedPress = { p:first, at:T.acquired };
        if (protectedBall(first, o.p, b)) return false;
      }
      const pair = [h.p, o.p].sort((a, b) => a.tm - b.tm),
        strong = (p) => 0.38 * p.r.str + 0.27 * (p.r.hus ?? 0.7) + 0.2 * p.r.hnd + (0.15 * p.stam) / 100;
      const diff = Math.abs(strong(first) - strong(o.p) + (o.d - h.d) * 0.9);
      note('contact', {
        typeOfBall: type,
        owner: first.id,
        move: first.action?.v,
        action: first.action?.type || (first.catchHold ? 'catch' : 'hold'),
        distances: [h.d, o.d],
        ids: pair.map((p) => p.id),
        diff,
        score: G.score.slice(),
        time: G.time,
      });
      if (diff > 0.2) return false;
      for (const k of [h, o]) {
        if (k.pose) k.p.pose.board = k.pose;
        if (k.stretch) k.p.sq = k.stretch;
        k.mark = PH.dishRig(k.p)['hand' + k.side];
        k.power = strong(k.p);
        const d = Math.hypot(k.p.x - b.x, k.p.y - b.y) || 1;
        k.pull = [(k.p.x - b.x) / d, (k.p.y - b.y) / d, 0.65].map((v) => v * (0.036 + 0.05 * k.power));
      }
      late = b.poke?.by != null && G.time - b.poke.t <= game.K.stlPokeCredT ? G.players[b.poke.by] : null;
      source = type === 'drop' ? (b.poke?.self || late ? G.players[b.poke.from] : T.missedPass) : type === 'board' ? null : first;
      j = {
        kind: type,
        stage: 'grip',
        t: 0,
        hands: [h, o],
        pair,
        b,
        owner: first,
        off: G.off,
        clock: G.shotClock,
        origin: pos(b),
      };
      G.phase = 'grip';
      b.state = 'ext';
      b.vx = b.vy = b.vz = 0;
      return true;
    }
    function grip(dt) {
      const { b, hands, origin } = j;
      j.t += dt;
      // 两人试着向自己收，逐帧复核原手能否留在球上。尚未判争球就不能奖断、篮板或加时。
      if (T.clock) G.shotClock = Math.max(0, G.shotClock - dt);
      const a = smooth(j.t / 0.32),
        valid = [];
      // 从双方各自碰球的手位往自己方向回收。以两手各自的动作带球，手未贴住则不判。
      const dirs = hands.map((h) => {
        const move = h.pull.map((d) => d * a);
        if (j.kind === 'board' || j.kind === 'gather') {
          const p = h.p,
            old = p.z;
          p.z = Math.max(0, p.z + p.vz * dt - 0.5 * A.GP * dt * dt);
          p.vz = p.z > 0 ? p.vz - A.GP * dt : 0;
          h.delta = (h.delta || 0) + p.z - old;
          move[2] += h.delta;
        }
        return move;
      });
      const weighted = dirs[0].map(
        (d, k) => (d * hands[0].power + dirs[1][k] * hands[1].power) / (hands[0].power + hands[1].power),
      );
      [b.x, b.y, b.z] = origin.map((v, k) => v + weighted[k]);
      for (const [i, h] of hands.entries()) {
        const p = h.p;
        const move = h.mark.map((v, k) => v + dirs[i][k] + (origin[k] - v) * a * 0.48);
        p.pose.scoopHand = { side: h.side, local: A.scoopLocal(p, move) };
        const dist = gap(PH.dishRig(p)['hand' + h.side], b);
        if (h.clampBoth && p.pose.board) {
          p.pose.board.center = A.scoopLocal(p, pos(b));
          if (handsOn(p, b).length !== 2) continue;
        }
        if (dist <= PH.render.BALL_R) valid.push(h);
      }
      if ((j.kind === 'clasp' || j.kind === 'layup') && valid.length === 2 && handsOn(hands[1].p, b).length < 2) valid.pop();
      if (j.kind === 'swipe' && valid.length === 2) {
        const o = hands[1].p;
        if (j.t >= 0.08) {
          delete o.pose.stealHand;
          A.reachBoard(o, b);
          if (handsOn(o, b).length < 2) valid.pop();
        }
      }
      if (valid.length !== 2) {
        note('escape', { hands: valid.length });
        source = late = null;
        G.phase = 'live';
        b.state = 'loose';
        for (const h of hands) delete h.p.pose.scoopHand;
        if (j.kind === 'swipe' || j.kind === 'gather' || j.kind === 'clasp' || j.kind === 'layup') {
          b.state = 'held';
          b.holder = j.owner.id;
          delete hands[1].p.pose.board;
          if (hands[1].p.pose.passHands?.pressBall) delete hands[1].p.pose.passHands;
        } else if (valid.length) A.pickup(valid[0].p);
        else b.noPick = 0.035;
        j = null;
        return;
      }
      if (j.t >= 0.24 && hands.every((h) => h.p.z <= 0.01)) {
        note('held', { kind: j.kind, time: G.time, ids: j.pair.map((p) => p.id), sec: j.t });
        j.clock = G.shotClock;
        beginTug();
      }
    }

    // 仅在真实抱球成立后接管。原进攻钟、归属和抛球随机序列都留给原判罚流程。
    const TUG = 1.65, CALL = 1.16;
    // vo/held-v1.mp3 每 0.9 秒一个短句，按争抢双方顺序播放，口令与字幕共用时点。
    const exchanges = [
      ['你先松手！', '你拿不走！'],
      ['拿来吧你！', '我没松手！'],
      ['球先归我！', '拿来吧！'],
      ['这球归我！', '球给我！'],
    ];
    const spokenAt = [.06, .85];
    let turns = 0;
    function beginTug() {
      const [a, b] = j.hands.map((h) => h.p);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      j.stage = 'tug';
      j.t = 0;
      G.banner = null;
      G.floats = [];
      PH.audio?.warmHeld?.();
      const exchange = (a.id + 3 * b.id + turns++) % exchanges.length;
      j.duel = {
        exchange, spokenAt, next: 0,
        x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
        dx: Math.cos(angle), dy: Math.sin(angle), ball: pos(j.b),
        lines: exchanges[exchange],
        actors: [a, b].map((p, i) => {
          const face = angle + i * Math.PI, k = PH.dishRig(p);
          return { p, x: p.x, y: p.y, pose: p.pose, L: k.handL, R: k.handR,
            face, turn: Math.atan2(Math.sin(p.face - face), Math.cos(p.face - face)) };
        }),
      };
      // 先保存上篮原握球点，再释放该动作的锁手，避免旧握法继续覆盖拉扯手位。
      if (j.kind === 'layup') {
        j.owner.grip = null;
        j.owner.action = null;
      }
    }
    function tug() {
      const u = j.duel, b = j.b, t = j.stage === 'tug' ? j.t : TUG + j.t;
      const set = smooth(t / .32), relax = smooth((t - TUG) / .38);
      // 先持球侧沉肩回收，再由另一人反拉，最后两人同时蹬地顶住。
      const pull = -smooth((t - .19) / .28) + 2 * smooth((t - .66) / .31)
        - 1.52 * smooth((t - 1.18) / .22) + .52 * smooth((t - 1.45) / .2);
      const mix = (a, b) => a + (b - a) * set;
      const load = (1 - relax) * (.5 + .5 * Math.sin(t * 10));
      b.x = mix(u.ball[0], u.x + .14 * u.dx * pull);
      b.y = mix(u.ball[1], u.y + .14 * u.dy * pull);
      b.z = mix(u.ball[2], 1.14 + .13 * relax - .09 * load + .045 * pull);
      for (const [i, a] of u.actors.entries()) {
        const p = a.p, side = i ? 1 : -1, brace = side * pull;
        const d = side * (.49 + .06 * relax) + pull * .075;
        p.x = mix(a.x, u.x + u.dx * d);
        p.y = mix(a.y, u.y + u.dy * d);
        p.face = a.face + a.turn * (1 - set);
        const bend = .38 + .11 * load + .06 * brace - .21 * relax;
        const pose = { lean: .31 - .18 * brace - .16 * relax, tilt: side * .055 * load,
          yaw: .16 * brace, neckYaw: -.16 * brace, lA: bend + side * .16, rA: bend - side * .16,
          lB: bend * 2, rB: bend * 2, lS: .19, rS: .19, aLp: .8, aRp: .8, aLq: .12, aRq: .12, aLe: .7, aRe: .7 };
        for (const key in pose) pose[key] = mix(a.pose[key] || 0, pose[key]);
        // 新建手位，避免下一拍改写录像里的球心。手臂仍受实际骨架长度限制。
        const hands = pose.passHands = { loose: true };
        for (const key of ['L','R']) {
          const w = side * (key === 'L' ? 1 : -1) * .074;
          // 先随球心移动再收掌，避免高位抓板下拉时球先离手。
          hands[key] = [b.x + mix(a[key][0] - u.ball[0], side * u.dx * .05 + w * u.dy),
            b.y + mix(a[key][1] - u.ball[1], side * u.dy * .05 - w * u.dx),
            b.z + mix(a[key][2] - u.ball[2], side * .045)];
        }
        p.pose = pose;
      }
    }
    function scene() {
      if (!j || j.opening) return null;
      if (j.transition && j.stage === 'toss' && j.t < .24) return { cut: 1 - smooth(j.t / .24) };
      if (!j.duel) return null;
      const call = j.stage === 'whistle', t = j.t;
      return { ...j.duel, t, call, zoom: call ? 1 - smooth((t - .46) / .68) : smooth(t / .47),
        cut: call ? smooth((t - CALL + .15) / .15) : 0 };
    }
    // 半场只有一个篮筐，跳球在弧顶外进行，左右接应点都留出回防距离。
    const Y = 4.5, TOSS = 0.84, SECURE = .08, GATHER = .23;
    function neutral(p, x, y, face) {
      Object.assign(p, {
        x,
        y,
        z: 0,
        face,
        hasBall: false,
        action: null,
        speed: 0,
        stun: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        sq: 1,
        sqv: 0,
        armS: null,
        armSv: null,
        armHold: 0,
        ghosts: null,
        knock: null,
        anim: 'idle',
        animT: 0,
        post: false,
        stance: false,
        grip: null,
        gather: false,
        catchHold: false,
        catchW: 0,
        catchIn: 0,
        boardGather: null,
        blockGather: null,
        alleyGather: null,
        box: false,
        pose: {
          tilt: 0,
          lean: 0.08,
          lA: 0.11,
          lB: 0.21,
          lS: 0.05,
          rA: 0.11,
          rB: 0.21,
          rS: 0.05,
          aLp: 0.17,
          aLq: 0.12,
          aLe: 0.32,
          aRp: 0.17,
          aRq: 0.12,
          aRe: 0.32,
        },
      });
    }
    // 跳球人沿横轴相对，身后由本队起跳侧定义，两个队共用同一篮筐。
    const lead = p => T.brain?.lead(p) ?? p.r.hnd;
    const pursue = p => 1.5 + 2.35 * p.r.spd;
    const reaction = p => .22 - .12 * read(p);
    // 原地重抛属于同一次争球。保留两翼的接应人、卡位和原进攻钟。
    function start(pair, opening, transition = false, retry = null) {
      const kind = opening ? 'opening' : j.kind,
        off = G.off,
        clock = G.shotClock;
      const ref = {
        id: 9,
        ctrl: 'cpu',
        h: 1.84,
        col: {
          ...G.players[0].col,
          jersey: ['#737b8c', '#e5e8f1'],
          shorts: ['#111421', '#222932'],
          shoe: ['#101420', '#383c4a'],
          jerseyNo: null,
          trim: '#181c2b',
          pinstripes: '#242638',
          kitPipe: null,
          band: null,
          sleeve: null,
          tattoos: null,
          beard: null,
          style: 'short',
          hair: '#201d24',
          skin: ['#925234', '#c9794a'],
          body: null,
        },
      };
      neutral(ref, 0, Y + 0.54, -Math.PI / 2);
      G.jumpRef = ref;
      const b = (G.ball = {
        x: 0,
        y: Y,
        z: retry ? 1.21 : 1.03,
        vx: 0,
        vy: 0,
        vz: 0,
        state: 'ext',
        holder: -1,
        spin: 0,
        shot: null,
        lastTouch: -1,
        noPick: 0,
        dead: false,
        under: false,
        trail: null,
      });
      G.phase = 'tip';
      G.banner = null;
      G.floats = [];
      G.chk = null;
      G.teamAsk = null;
      G.needClear = false;
      G.defCall = null;
      const plans = [],
        wings = [];
      for (const p of pair) {
        const sign = p.tm ? 1 : -1;
        neutral(p, 0.58 * sign, Y, sign > 0 ? Math.PI : 0);
        const prior = retry?.plans.find(q => q.p === p);
        const opts = prior?.opts ?? team(p.tm).filter(q => q !== p).sort((a,b) => lead(b) - lead(a));
        // 发起人在身后接应，另一翼靠近篮筐，既能争侧拨也能先退防。
        opts.forEach((q, i) => {
          const old = retry?.spots.get(q);
          if (old) neutral(q, old.x, old.y, old.face);
          else {
            const side = i ? -sign : sign;
            const y = (i ? 1 : -1) * (.89 + .22 * (1 - read(q)));
            neutral(q, 2.85 * side, Y + y, Math.atan2(-y, -2.85 * side));
          }
          wings.push(q);
        });
        const v = leap(p),
          est = upside(p),
          timing = (A.rnd() - 0.5) * (0.13 + 0.24 * (1 - read(p)));
        // 扑空后按刚才实际摸高修正起跳时机。弹速和判断误差仍取本人的当下状态。
        const height = prior?.high && retry.missedAt != null
          ? Math.min(est, prior.high + PH.render.BALL_R + (v*v - prior.v*prior.v) / (2*A.GP))
          : est;
        plans.push({ p, opts, v, delay: timing, est, height, sign });
      }
      const top = Math.max(3.52, ...plans.map((q) => q.est + 0.21)) + (A.rnd() - 0.5) * 0.14;
      const rise = Math.sqrt((2 * (top - 1.85)) / A.GB);
      for (const q of plans) {
        const descend = h => Math.sqrt(2 * Math.max(0, top - h) / A.GB);
        // 只修正抢跳过早的误判，不把已经偏晚的起跳再往后推。
        const downtick = Math.max(descend(q.est) + q.delay, descend(q.height) + Math.min(0, q.delay));
        q.when = rise + downtick - q.v / A.GP;
      }
      // 靠篮筐的翼侧可上提卡位。越贴对方接应人，自身前拨的空间也越小。
      for (const {opts} of plans) {
        const wing = opts[1];
        const shade = smooth((A.rnd() + .4 * (read(wing) - .7) - .5) * 2);
        // 每次抛球仍占用同一段比赛随机序列，避免改动下一回合。重抛沿用原卡位。
        if (retry) continue;
        wing.y -= .95 * shade;
        wing.x *= 1 - .15 * shade;
        wing.face = Math.atan2(Y - wing.y, -wing.x);
      }
      const spots = retry?.spots ?? new Map(wings.map(p => [p, {x:p.x, y:p.y, face:p.face}]));
      j = { kind, stage: 'toss', opening, transition, pair, off, clock, plans, wings, spots, ref, b, rise, t: 0, top };
      note('setup', { opening, ids: pair.map((p) => p.id), top, when: plans.map((q) => q.when) });
    }
    // 无人够到：裁判跟回落球，球员退回起跳处。以落地反弹轨迹衔接下一抛。
    const RESET = .68;
    function resetToss(dt) {
      const {ref, b, plans} = j, t = j.t - j.missedAt;
      const walk = smooth(t / .57);
      ref.x = -1.32 * (1 - walk);
      ref.y = Y + .54 + 1.54 * (1 - walk);
      ref.pose.lean = .1 + .27 * Math.sin(Math.PI * walk);
      for (const {p,sign} of plans) {
        if (p.z > 0) {
          p.z = Math.max(0, p.z + p.vz * dt - .5 * A.GP * dt * dt);
          p.vz = p.z ? p.vz - A.GP * dt : 0;
        }
        p.x = sign * (.35 + .23 * smooth((t - .12) / .37));
        relaxHand(p, dt);
      }
      if (b.vz !== 0) {
        b.z += b.vz * dt - .5 * A.GB * dt * dt;
        b.vz -= A.GB * dt;
        if (b.z < PH.render.BALL_R) {
          b.z = PH.render.BALL_R;
          b.vz = Math.sqrt(2 * A.GB * (j.top - PH.render.BALL_R)) * .60;
        }
        if (b.vz > 0 && b.z >= 1.21) { b.z = 1.21; b.vz = 0; }
      }
      if (t > .29) {
        reach(ref, b);
        ref.pose.board.tipWeight = smooth((t - .29) / .19);
      }
      if (t >= RESET) {
        start(j.pair, j.opening, false, j);
        reach(j.ref, j.b);
      }
    }
    function relaxHand(p, dt) {
      const board = p.pose.board;
      if (!board) return;
      const tipWeight = (board.tipWeight ?? 1) - dt / .16;
      if (tipWeight > 0) p.pose.board = {...board, tipWeight};
      else delete p.pose.board;
    }
    function reach(p, b, w = 0, plan) {
      p.pose.board = { center: A.scoopLocal(p, pos(b)), side: p.hand, trail: w, low: false };
      const k = PH.dishRig(p);
      if (plan) plan.high = Math.max(plan.high ?? 0, p.hand === 1 ? k.handR[2] : k.handL[2]);
      return Math.min(gap(k.handL, b), gap(k.handR, b));
    }
    function tap(player, q) {
      const { b, wings } = j;
      const flight = .62;
      const rival = j.plans.find(o => o !== q);
      const pressure = clamp((.34 - (rival.dist ?? 1)) / .22);
      // 预测球下降到各人站立摸高时，他还要多跑多远。高个能在落点前拦住球。
      const choices = q.opts.map(p => {
        const back = p.x * q.sign > 0;
        const x = .93 * p.x, dy = p.y - Y - (back ? .43 : -.32);
        const vz = (p.h * .74 - b.z) / flight + .5 * A.GB * flight;
        const late = u => {
          const reachZ = u.h * (1 + .2 * (u.col.body?.arm || 1));
          const t = (vz + Math.sqrt(Math.max(0, vz*vz + 2*A.GB*(b.z-reachZ)))) / A.GB;
          const gap = Math.hypot(x*t/flight-u.x, Y+dy*t/flight-u.y);
          return reaction(u) + Math.max(0, gap - .25*u.h) / pursue(u) - t;
        };
        const arrival = late(p);
        const margin = Math.min(...wings.filter(u => u.tm !== p.tm).map(late)) - arrival;
        const control = .6 * read(p) + .4 * p.r.hnd;
        // 条件相近先向身后勾。前推要越过对手，贴手争球时风险更高。
        const risk = back ? 0 : .055 + .12 * pressure;
        return {p, back, x, dy, vz, safe:back && arrival <= 0 && margin >= SECURE && smooth(margin / GATHER) > .8, rank: margin + .32*control - risk};
      });
      // 身后接应人赶得及且有双手合稳的时间，就朝本方勾。只有窗口不足才比较两路。
      const pick = choices.find(o => o.safe) ?? choices.sort((a,b) => b.rank-a.rank)[0], aim = pick.p;
      // 对手的手越近，越容易擦向两人之间。只给球初速，仍由实际伸手和双手接稳决定球权。
      const err = .22 + (1-read(player))*.82 + .58*(1-clamp(player.z/.94));
      const dir = pick.dy - Math.sign(pick.dy)*pressure*(.17+1.16*A.rnd());
      b.vx = (pick.x + (A.rnd()-.5)*err*1.35) / flight;
      b.vy = (dir + (A.rnd()-.5)*err*2) / flight;
      b.vz = pick.vz;
      b.lastTouch = player.id;
      j.by = player;
      j.stage = 'flight';
      j.tappedAt = j.t;
      j.air = 0;
      j.take = pos(b);
      note('tap', {
        id: player.id,
        target: aim.id, back: pick.back, pressure,
        dist: q.dist,
        z: b.z,
        dt: j.t - TOSS - j.rise,
        peak: player.z,
        handR: PH.render.BALL_R,
      });
    }
    // 两位跳球人落地后沿各自一侧回到球和篮筐之间。此时球权未定，双方同样处理。
    function recoverJumpers(dt) {
      for (const q of j.plans) {
        const p = q.p;
        // 挥腕后逐步让出双臂给跑姿，脚落地不截断尚未完成的收手。
        if (p.pose.board) {
          const weight = 1 - smooth((j.t - j.tappedAt - .055) / .21);
          if (weight > 0) p.pose.board = {...p.pose.board, tipWeight:Math.min(weight, p.pose.board.tipWeight ?? 1)};
          else delete p.pose.board;
        }
        if (!q.up || p.z > 0 || p.y >= Y + 2.4) continue;
        const step = Math.min(Y + 2.4 - p.y, dt * (2.5 + 2.4 * p.r.spd));
        p.y += step;
        p.face = Math.PI / 2 + q.sign * Math.PI / 2 * (1 - smooth((p.y - Y) / .46));
        p.sq = 1;
        const stride = .43 * Math.sin((p.y - Y) * 5);
        Object.assign(p.pose, { lean:.24, lA:.2 + stride, rA:.2 - stride, lB:.48, rB:.48 });
      }
    }
    // 预判点穿过脚下时维持当前朝向，其余时候走最短弧。
    function turnWing(p, dx, dy, dt) {
      if (Math.hypot(dx, dy) < PH.render.BALL_R) return;
      const turn = Math.atan2(dy, dx) - p.face;
      p.face += clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -10 * dt, 10 * dt);
    }
    // 球往对侧飞时，靠篮筐的人先收中路，外侧接应人从另一条路线跟进。
    function coverWing(p, vx, dt) {
      const elapsed = j.t - j.tappedAt - reaction(p);
      if (vx * p.x >= 0 || elapsed <= 0) return false;
      delete p.pose.board;
      const inside = j.plans.find(q => q.p.tm === p.tm).opts[1] === p;
      const dx = Math.sign(p.x) * (inside ? 1.38 : 2.45) - p.x;
      const dy = Y + (inside ? 3.35 : 1.95) - p.y;
      const step = Math.min(1, dt * pursue(p) / Math.max(.01, Math.hypot(dx,dy)));
      p.x += step * dx;
      p.y += step * dy;
      turnWing(p, dx, dy, dt);
      const stride = .38 * Math.sin(elapsed*17);
      Object.assign(p.pose, {lean:.2,lA:.13+stride,rA:.13-stride,lB:.54,rB:.54});
      return true;
    }
    function resume() {
      const { control: p, clock, off, opening, kind } = j;
      G.jumpRef = null;
      const own = p.tm;
      // 延迟结算捅松和传丢，对原球员只记一次。跳球本身不产生抢断。
      if (source && own !== source.tm) {
        G.stats[source.id].tov++;
        if (late?.tm === own) G.stats[late.id].stl++;
      }
      source = late = j = null;
      const remain = opening || own !== off ? T.clock : kind === 'board' ? Math.max(clock, Math.min(T.clock, 14)) : clock;
      // 接稳这一拍原地接续。保留实际球心与接球人的双手，不把球交给另一个控卫。
      const hands = PH.dishRig(p);
      for (const q of G.players) neutral(q, q.x, q.y, q.face);
      // 借用截传接稳后的收手逻辑。只标记手势，球权仍走跳球，不计抢断。
      p.pose.passHands = { secured: true, intercept: true, tip: true, L: hands.handL, R: hands.handR };
      // neutral 重置了关节。让起步摆臂从接稳时的肩肘角开始，避免双手先跳回体侧。
      for (const side of ['L', 'R']) {
        const sign = side === 'R' ? 1 : -1, arm = 'a' + side;
        const sh = A.scoopLocal(p, hands['sh' + side]);
        const el = A.scoopLocal(p, hands['el' + side]);
        const hd = A.scoopLocal(p, hands['hand' + side]);
        const pitch = (a, b) => Math.atan2(b[1] - a[1], a[2] - b[2]);
        const spread = (a, b) => Math.atan2(sign * (b[0] - a[0]), Math.hypot(b[1] - a[1], b[2] - a[2]));
        p.pose[arm + 'p'] = pitch(sh, el);
        p.pose[arm + 'q'] = spread(sh, el);
        p.pose[arm + 'e'] = pitch(el, hd) - p.pose[arm + 'p'];
        p.pose[arm + 'f'] = spread(el, hd) - 0.4 * p.pose[arm + 'q'];
      }
      tipLive(p, remain);
      note('restart', { id: p.id, tm: own, off, opening, clock, now: G.shotClock });
    }
    function tick(dt) {
      if (!j) return false;
      if (j.stage === 'reach') { chaseTick(dt); return true; }
      if (j.stage === 'grip') {
        grip(dt);
        return true;
      }
      j.t += dt;
      if (j.stage === 'reset') { resetToss(dt); return true; }
      if (j.duel) {
        tug();
        const u = j.duel;
        if (j.stage === 'tug' && u.next < 2 && j.t >= spokenAt[u.next]) {
          const i = u.next++;
          PH.audio?.heldLine?.(2 * u.exchange + i, () => j?.duel === u && j.stage === 'tug' && j.t < spokenAt[i] + .1);
          note('line', { id: u.actors[i].p.id, clip: 2 * u.exchange + i, text: u.lines[i] });
        }
        if (j.stage === 'tug' && j.t >= TUG) {
          j.stage = G.phase = 'whistle';
          j.t = 0;
          PH.audio?.stopHeld?.();
          A.sfx('whistle');
          note('whistle', { ids: j.pair.map((p) => p.id), time: G.time });
        } else if (j.stage === 'whistle' && j.t >= CALL) start(j.pair, false, true);
        return true;
      }
      if (j.stage === 'control') {
        const { control: p, b, source } = j;
        j.hold += dt;
        for (const q of j.pair) if (q.z > 0) {
          q.z = Math.max(0, q.z + q.vz * dt - .5 * A.GP * dt * dt);
          q.vz = q.z ? q.vz - A.GP * dt : 0;
        }
        recoverJumpers(dt);
        const mix = smooth(j.hold / GATHER);
        // 首次触球后向胸前卸力，检测真手位是否持续接触。第二只手合上再定权。
        const target = [p.x + 0.38 * Math.cos(p.face), p.y + 0.38 * Math.sin(p.face), p.z + 0.68 * p.h];
        [b.x, b.y, b.z] = source.map((x, i) => x + (target[i] - x) * mix);
        p.pose.lean = 0.14 * (1 - mix) + 0.06;
        p.pose.lA = p.pose.lA * 0.81 + 0.024;
        p.pose.rA = p.pose.rA * 0.81 + 0.024;
        for (const q of j.wings)
          if (q !== p) {
            delete q.pose.board;
            q.pose.lean = 0.08;
            coverWing(q, j.velocity[0], dt);
          }
        const dist = reach(p, b),
          both = handsOn(p, b).length === 2;
        j.tight = both ? j.tight + dt : 0;
        if (dist > PH.render.BALL_R || j.hold >= 0.32) {
          note('bobble', { id: p.id, dist });
          j.stage = 'flight';
          b.vx = j.velocity[0] * 0.33;
          b.vy = j.velocity[1] * 0.33;
          b.vz = -0.6;
          j.exclude = p;
          j.blockUntil = j.air + 0.12;
          return true;
        }
        if (j.tight >= SECURE && mix > 0.8) {
          // 开局和局中共用双手接稳事件。只借用篮板的队伍音色，不给拨球者记板或抢断。
          if (!G.intro && !G.replay && !PH.tapeView?.open) A.sfx(A.reboundSound(p.tm, A.interceptionTeam()), 2);
          note('catch', { id: p.id, tm: p.tm, dist, by: j.by.tm, clock: G.shotClock, two: j.tight });
          resume();
        }
        return true;
      }
      const { ref, b, plans, rise } = j,
        t = j.t - TOSS;
      ref.y = Y + 0.52 + 1.56 * smooth(t / 0.65);
      ref.x = -1.32 * smooth(t / 0.65);
      ref.pose.lean = 0.1 + 0.2 * Math.sin(Math.PI * clamp(j.t / TOSS));
      ref.pose.lA = 0.14 + 0.3 * Math.sin(17 * t) * Math.sin(Math.PI * clamp(t / 0.68));
      ref.pose.rA = 0.3 - ref.pose.lA;
      if (t < 0) {
        b.z = 1.21 - 0.2 * smooth((j.t - 0.22) / 0.36) + 0.84 * smooth((j.t - 0.58) / 0.26);
        reach(ref, b);
        return true;
      }
      if (!j.launched) {
        j.launched = true;
        A.sfx('whistle');
        note('toss', { z: b.z });
      }
      if (t < 0.35)
        reach(ref, { x: ref.x, y: ref.y - 0.48, z: 1.85 + 0.4 * Math.sin((Math.PI * t) / 0.35) - 0.68 * smooth(t / 0.35) });
      else delete ref.pose.board;
      if (j.stage === 'toss') {
        b.z = j.top - 0.5 * A.GB * (t - rise) ** 2;
        b.vz = A.GB * (rise - t);
        b.spin += dt * 5;
      }
      const got = [];
      for (const q of plans) {
        const { p, v, when, sign } = q,
          s = t - when;
        const crouch = smooth((s + 0.18) / 0.12) * (1 - smooth((s + 0.055) / 0.1));
        if (s > 0 && !q.up) {
          p.stam = Math.max(0, p.stam - game.ST.jump);
          note('jump', { id: p.id });
          q.up = true;
        }
        p.z = s > 0 ? Math.max(0, v * s - 0.5 * A.GP * s * s) : 0;
        p.vz = p.z > 0 ? v - A.GP * s : 0;
        p.sq = 1 - 0.18 * crouch + 0.11 * clamp(p.z / 0.75);
        p.pose.lean = 0.07 + 0.31 * crouch;
        p.pose.lA = 0.14 + 0.46 * crouch + 0.29 * p.z;
        p.pose.lB = 0.25 + 0.6 * crouch + 0.33 * p.z;
        p.pose.rA = 0.09 + 0.44 * crouch + 0.16 * p.z;
        p.pose.rB = 0.24 + 0.59 * crouch + 0.34 * p.z;
        if (s > -0.08 && p.z > 0) {
          p.x = sign * (0.58 - 0.23 * clamp(s / 0.29));
          const c =
            j.stage === 'toss'
              ? b
              : {
                  // 只有触球者送腕。另一人从最高点向自己胸前收手，不追着胜方挥拍。
                  x: j.take[0] + (p === j.by ? .48 * Math.sign(b.vx) : p.x * .65) * smooth(j.air/.2),
                  y: Y + (p === j.by ? .32 * b.vy / Math.hypot(b.vx,b.vy) : 0) * smooth(j.air/.2),
                  z: j.take[2] - (p === j.by ? 1.13 : 1.46) * smooth(j.air/.28),
                };
          q.dist = reach(p, c, 1, j.stage === 'toss' ? q : null);
          if (j.stage === 'toss' && t >= rise && q.dist <= PH.render.BALL_R) got.push(q);
        } else if (j.stage === 'toss') relaxHand(p, dt);
      }
      if (j.stage === 'toss') {
        if (got.length) {
          got.sort((a, b) => a.dist - b.dist || b.p.z + b.p.h - (a.p.z + a.p.h));
          tap(got[0].p, got[0]);
        } else if (b.z < 1.8) {
          note('retoss');
          j.stage = 'reset';
          j.missedAt = j.t;
        }
        return true;
      }
      recoverJumpers(dt);
      j.air += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt - 0.5 * A.GB * dt * dt;
      b.vz -= A.GB * dt;
      b.spin += dt * 10;
      if (b.z < PH.render.BALL_R) {
        b.z = PH.render.BALL_R;
        b.vz = Math.abs(b.vz) * 0.55;
        b.vx *= 0.46;
        b.vy *= 0.46;
      }
      const catches = [];
      for (const p of j.wings) {
        if (coverWing(p, b.vx, dt)) continue;
        const lead = Math.min(0.28, Math.max(0, 0.54 - j.air)) * read(p);
        const dx = b.x + b.vx * lead - p.x,
          dy = b.y + b.vy * lead - p.y,
          d = Math.hypot(dx, dy);
        turnWing(p, dx, dy, dt);
        const step = Math.min(Math.max(0, d - 0.4), dt * pursue(p));
        if (j.air > reaction(p) && d > 0.01 && dx * p.x > -p.x * p.x - 0.8 && b.vx * p.x > 0) {
          const nx = p.x + (step * dx) / d,
            ny = p.y + (step * dy) / d;
          const obstacle = j.wings.find((w) => w !== p && Math.hypot(nx - w.x, ny - w.y) < 0.57);
          if (!obstacle) {
            p.x = nx;
            p.y = ny;
          } else {
            const away = Math.atan2(ny - obstacle.y, nx - obstacle.x);
            p.x = obstacle.x + 0.57 * Math.cos(away);
            p.y = obstacle.y + 0.57 * Math.sin(away);
          }
          p.pose.lean = 0.12 + 0.12 * clamp(step / 0.06);
          p.pose.lA = 0.22 + 0.34 * Math.sin(j.air * 19);
          p.pose.rA = 0.22 - 0.34 * Math.sin(j.air * 19);
        }
        if (d < 1.52 && !(p === j.exclude && j.air < j.blockUntil)) {
          const dist = reach(p, b);
          if (dist <= PH.render.BALL_R) catches.push({ p, dist });
        }
      }
      if (catches.length) {
        // 同帧两人手掌都贴在球面时，按接球需要伸出的距离破平，不让浮点尾差决定球权。
        const stretch = (p) => Math.hypot(p.x - b.x, p.y - b.y, p.h * .82 - b.z);
        const { p, dist } = catches.sort((a, c) =>
          Math.abs(a.dist - c.dist) > 1e-6 ? a.dist - c.dist : stretch(a.p) - stretch(c.p))[0];
        j.control = p;
        j.hold = 0;
        j.stage = 'control';
        j.source = pos(b);
        j.velocity = [b.vx, b.vy];
        j.tight = 0;
        b.vx = b.vy = b.vz = 0;
        note('touch', { id: p.id, tm: p.tm, dist });
      } else if (j.air > 1.8) {
        note('retoss');
        start(j.pair, j.opening, false, j);
      }
      return true;
    }
    return {
      open,
      rearm,
      probe,
      chaseDrop,
      consider,
      settle,
      clearReach,
      tick,
      active: () => !!j,
      scene,
      // 仅供现场取景。拨球后用同一个时钟穿过飞行、接球和脱手。
      tipView() {
        if (!j?.ref || G.phase !== 'tip') return null;
        const elapsed = j.stage === 'reset' ? (TOSS + j.rise + .18) * (1 - smooth((j.t - j.missedAt) / RESET)) : j.t;
        return { y: Y, elapsed, windup: TOSS, rise: j.rise, top: j.top, pair: j.pair,
          flight: j.tappedAt == null ? 0 : j.t - j.tappedAt };
      },
      get stage() {
        return j?.stage;
      },
    };
  };
})(window.PH);
