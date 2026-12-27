// PIXEL HOOPS - 经理人 3V3 实验攻防。每人独立观察、比较机会，再提交一份输入。
(function () {
  'use strict';
  const PH = window.PH;
  // 观察层。每帧锁定同一份站位，余光间隔采样，看不见的人只保留短期记忆。

  const H = PH.game.t5.HOOP;
  const limit = (v, l, h) => Math.max(l, Math.min(v, h));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const point = (p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy });
  const fix = (src, fields) => Object.freeze(Object.fromEntries(fields.split(' ').map((k) => [k, limit(src[k] ?? 0, 0, 1)])));
  function profile(p, GM) {
    return Object.freeze({
      id: p.id,
      tm: p.tm,
      pos: p.arch.pos,
      style: GM.styOf(p),
      h: p.h,
      r: fix(p.r, 'hnd spd three mid lay dunk str post sdunk oreb blk'),
      t: fix(p.tendency, 'pass passIQ vision accuracy shot iq move')
    });
  }
  function eyes() {
    return { gaze: undefined, look: null, seen: new Map() };
  }
  function makeSnapshot({ G, A, GM, T }, profiles) {
    return Object.freeze(
      G.players.map((p) => {
        const ready = !!(p.hasBall && !p.action && !p.off && p.stun <= 0 && p.z <= 0.05);
        // 摘板后脚已落地也可能还在恢复。与 tryStart 共用落地限制，此时仍能按传球规则出球。
        const canAct = ready && !A.landLocked(p);
        const finishPick = canAct && p.cd <= 0 && !p.prev.a2 ? legalFinish(A, p, profiles[p.id].r) : null;
        const a = p.action,
          dribble = p.hasBall && a?.type === 'move' && !p.post && !p.gather && !p.dribDead;
        const chain =
          dribble &&
          a.T > 0 &&
          a.t >= a.T * Math.max(GM.K.mvDead, a.cw || 0.55) &&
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
          hasBall: p.hasBall,
          stam: p.stam,
          z: p.z,
          jump: A.alleyProfile(p),
          lastFrom: T.lastPass?.to === p ? T.lastPass.from.id : null,
          ready: !p.stun && !p.off && !p.action && p.z < 0.1,
          receiving: !!(p.hasBall && !p.dribDead && !p.catchDribbled && p.passCatchT != null && G.time - p.passCatchT <= 0.42),
          chain: !!chain,
          moveToken: dribble ? p.lastMoveT : null,
          dead: !!p.dribDead,
          busy: p.action?.type || (p.stun > 0 ? 'stun' : p.z > 0.05 ? 'air' : null),
          canPass: ready && !!A.passRecoveryReady(p),
          canShoot: canAct && !p.prev.a1 && p.cd <= 0 && !G.needClear,
          canHandle: canAct && p.cd <= 0 && !p.gather && !p.dribDead && !p.prev.a3 && p.stam > GM.ST.act,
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
      wide = ((89 + up * 37) * Math.PI) / 180;
    E.gaze ??= self.face;
    const aim = E.look ? Math.atan2(E.look.y - self.y, E.look.x - self.x) : self.face;
    const turn = (3.6 + 2.4 * up) / 60;
    E.gaze = wrap(E.gaze + limit(wrap(aim - E.gaze), -turn, turn));
    const others = [];
    for (const q of world) {
      if (q.id === id) continue;
      const dx = q.x - self.x,
        dy = q.y - self.y,
        d = Math.hypot(dx, dy),
        a = Math.abs(wrap(Math.atan2(dy, dx) - E.gaze));
      const near = d < 1.02,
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
            ...point(q),
            hasBall: q.hasBall,
            r: q.r,
            h: q.h,
            z: q.z,
            ready: q.ready,
            jump: q.jump,
            hands: q.jump.hands,
            lift: q.jump.lift,
            move: q.t.move,
            tired: q.stam < 7
          }
        });
      const last = E.seen.get(q.id);
      if (!last) continue;
      const age = f - last.f;
      if (age > Math.round(12 + 18 * t.iq)) {
        E.seen.delete(q.id);
        continue;
      }
      others.push(Object.freeze({ ...last.data, age, sight: age ? 'memory' : center ? 'focus' : 'edge' }));
    }
    return { self, f, clock, signal, hoop: H, others };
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
  function room(ps, point, t = 0) {
    let gap = 8;
    for (const p of ps) gap = Math.min(gap, dist(project(p, t), point) - 0.42 * (1 - p.certainty));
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
  const skill = (r, d) => (d < 2.45 ? Math.max(r.lay, r.dunk, r.sdunk || 0) : d >= 6.73 ? r.three : r.mid);
  function rangeValue(r, d, gap, jumper = false) {
    const close = !jumper && d < 2.45;
    const ability = jumper ? (d >= 6.73 ? r.three : r.mid) : skill(r, d);
    const space = clamp((gap - (close ? 0.42 : 0.88)) / (close ? 1.25 : 1.58));
    return (
      0.08 +
      0.48 * ability +
      0.43 * space +
      (close ? 0.21 : d >= 6.73 ? 0.065 : 0) -
      0.22 * Math.max(0, d - 6.92 - 0.8 * clamp((r.three - 0.65) / 0.3)) -
      0.17 * (1 - space)
    );
  }
  // 防守扑到时，能自己突破的接应人仍有下一拍价值。少了投篮或速度，防守就能留出一步。
  const creator = (r) => clamp((r.hnd - 0.62) / 0.19) * clamp((r.spd - 0.57) / 0.25) *
    clamp((Math.max(r.three, r.mid) - 0.6) / 0.17);
  // 攻守都估算接应人的威胁，用各自观察到的空间与速度。分值仅用于排序。
  function receiveThreat(r, depth, gap, arc, cut, run, move, read, catchGap = gap) {
    const gravity = clamp((r.three - 0.75) / 0.2) * clamp((gap - 0.68) / 1.2);
    const skill = 0.62 * Math.max(r.dunk, r.lay) + 0.23 * move + 0.15 * r.spd;
    const score = arc
      ? rangeValue(r, Math.max(depth, 6.76), gap) + 0.18 * gravity * (0.55 + 0.45 * read)
      : rangeValue(r, Math.min(depth, 6.72), gap) +
          (cut && depth < 3.2 ? 0.19 * clamp(run / 4) * skill * clamp((read - 0.4) / 0.5) : 0);
    // 扑到出手点能阻止接球投，却不一定能防住接球突破。两条路取更好的，不把两份机会相加。
    if (depth < 4.1 || depth > 8.4 || catchGap <= 1) return score;
    const create = creator(r) * clamp((catchGap - 1) / 0.95) * (0.8 + 0.2 * read);
    return Math.max(score, 0.34 + 0.68 * create);
  }
  // 按到球时刻比较接球价值和线路。读取的坐标都来自传球人当前的观察与短期记忆。
  // 飞行时间、球高来自比赛的无误差弹道，预判不会抽走真实传球或防守用的随机数。
  function deliveries(view, q, defs) {
    const { self: p, hoop: H, physics: F, clock } = view;
    const t = p.t,
      length = dist(p, q),
      depth = dist(q, H),
      towards = axis(q, H),
      run = scalar(q, towards);
    const read = 0.5 * t.vision + 0.35 * t.passIQ + 0.15 * t.iq;
    const cut = run > 1.25 && depth < 5.7;
    const ability = Math.max(q.r.lay, q.r.dunk, 0.96 * q.r.sdunk);
    const finish = 0.48 * ability + 0.27 * q.lift + 0.25 * q.hands;
    const leading = clamp((read - 0.4) / 0.5);
    const pocket = depth < 3.65 && length > 3.1;
    const front =
      pocket &&
      !cut &&
      defs.find(
        (g) => dist(g, q) < 2.6 && dist(g, H) > depth + 0.36 && dist(g, p) < length - 0.28 && lane(p, q, [g], 0.18, 0) < 0.89
      );
    const ground = lane(p, q, defs, 0.18, 0);
    const options = [];
    function route(kind) {
      const oop = kind === 'alley',
        lob = kind === 'lob',
        bounce = kind === 'bounce',
        skip = kind === 'skip';
      const wind = F.groundWindup(t.accuracy);
      let { duration, ap } = F.passFlight(t, length, kind);
      if (oop) {
        duration = clamp(duration, 0.44, 1.05);
        ap = F.alleyArc(ap, duration);
      }
      const arrival = wind + duration,
        eta = Math.min(arrival, 0.78);
      // 强传手能更早读出切入的方向。接球点不能从跑动者身后穿过篮架。
      const lead = Math.min(eta * (0.51 + 0.43 * leading), 2.85 / Math.max(1, speed(q)));
      let foot = offset(project(q, lead), towards, oop ? 0.17 : lob ? 0.43 : 0);
      if (cut || lob) {
        const remain = oop ? 0.98 : 0.7;
        if ((H.x - foot.x) * towards.x + (H.y - foot.y) * towards.y < remain) foot = offset(H, towards, -remain);
      }
      if (lob) foot.y = Math.min(12.8, foot.y);
      const depthAt = dist(foot, H),
        inside = depthAt < 3.2,
        arc = F.isThree(foot.x, foot.y);
      const horizon = eta * (0.48 + 0.43 * read);
      const space = Math.min(room(defs, foot, horizon), room(defs, q) + 0.18 + clamp(speed(q) / 3) + 0.5 * lob);
      const clear = room(defs, foot);
      let separation = 8,
        body = 8,
        help = 8;
      const path = {
        kind,
        t: 0,
        duration,
        ap,
        x: p.x,
        y: p.y,
        z: p.h * (oop ? 0.9 : 0.67),
        tx: foot.x,
        ty: foot.y,
        tz: oop ? F.alleyEndZ(q.jump, F.alleyLead(q.jump)) : q.h * 0.67,
        oop
      };
      // 峰值能越人，起点和落点仍可能被碰。击地球弹起前也不能穿过防守人的身体。
      for (const g of defs) {
        if (g !== front) help = Math.min(help, dist(g, foot), dist(project(g, horizon), foot) + 0.1);
        const line = axis(p, foot);
        const along = ((g.x - p.x) * line.x + (g.y - p.y) * line.y) / Math.max(0.1, dist(p, foot));
        if (along < -0.45 || along > 1.5) continue;
        const u = clamp(along, 0, 1);
        const travel = clamp(u - 0.17 * u * (1 - u), 0.03, 0.98);
        const est = project(g, Math.min(0.65, wind + travel * duration) * (0.55 + 0.42 * read));
        const along2 = ((est.x - p.x) * line.x + (est.y - p.y) * line.y) / Math.max(0.1, dist(p, foot));
        if (along2 < -0.01 || along2 > 1.05) continue;
        const at = clamp(along2 - 0.2 * along2 * (1 - along2), 0.035, 0.98);
        const pt = F.passPoint(path, at * duration);
        const gap = dist(est, pt) - 0.25 * (1 - g.certainty);
        if (pt.z <= g.h + g.z + 0.38) {
          separation = Math.min(separation, gap);
          if (pt.z <= g.h + g.z + 0.11) body = Math.min(body, gap);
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
      const guarded = defs.some((g) => dist(g, H) < 1.45 && dist(g, foot) < 2.5 && g.r.blk > 0.73);
      const alley = oop
        ? { ...foot, quality, vision: read, finish, duration, pressure, lane: laneRisk, heat, run, into: run, planted: guarded }
        : null;
      const cutLane = cut ? lane(q, foot, defs, eta, 0) : 8;
      const seal = inside && q.r.str > 0.66 && q.r.post > 0.6;
      // 威胁分不等于传球成功率。三分球考虑扑防，空切同时看速度、终结、无球意识与篮下补位。
      const closing = room(defs, foot, horizon + 0.22);
      const shotRoom = Math.min(space, closing + 0.18);
      const threat = Math.max(
        receiveThreat(q.r, depthAt, arc ? shotRoom : space, arc, cut, run, q.move, read, space),
        seal ? 0.46 + 0.4 * q.r.post : 0
      );
      const risk =
        0.35 * clamp((1.09 - separation) / 0.7) +
        0.13 * (1 - q.certainty) +
        0.14 * clamp((1.5 - space) / 0.86) +
        (0.65 + 0.1 * length) * (1 - t.accuracy) ** 2 * (bounce ? 1.55 : oop ? 1.85 : lob ? 1.3 : skip ? 1.1 : 0.75);
      const speedValue = (skip ? 0.035 * clamp(8 - length) : 0) + 0.13 * arrival + (arc ? 0.12 : cut ? 0.07 : 0) * arrival;
      let fit = 0;
      if (oop) fit = -0.18 * clamp((5 - length) / 1.5) + 0.17 * finish * leading + 0.085 * clamp(run / 4) - 0.12 * heat;
      else if (lob) fit = 0.175 * leading - 0.08 * clamp(1.7 - help);
      else if (bounce) fit = cut ? 0.075 * leading : -0.055;
      const value = threat + fit - speedValue - risk;

      // 必须先能到手，不能用一个很高的终结分抵消被封死的路线。
      let blocked = '';
      if (!q.visible) blocked = '只有上次看到的位置';
      else if (!p.canPass) blocked = '暂不能传球';
      else if (!q.ready) blocked = '接应人尚未恢复';
      else if (length < 1.1) blocked = '接应太近';
      else if (clock <= arrival + (oop ? 0.14 : 0.3)) blocked = '出球后已来不及终结';
      else if (cut && separation < 1.04 && defs.some(g => dist(g,p)<2.05 && dist(g,q)<2.65)) blocked = '近侧防守人封住了出球角度';
      else if (body < 0.39 || separation < limit) blocked = '飞行途中可能被截';
      else if (space < 0.61) blocked = '预计接球点被封';
      else if (front && !lob && !oop && ground < 0.75) blocked = '绕前人封住低平线路';
      else if (lob && (help < 1.58 || clear < 0.93 || read < 0.57)) blocked = '身后补位或高吊把握不足';
      else if (cut && cutLane < 0.56) blocked = '切入线路有身体阻挡';
      else if (oop && (guarded || read < 0.63 || quality < 0.64 || finish < 0.73 || depthAt > 2.38 ||
          pressure + laneRisk >= F.alleyRisk || q.tired)) blocked = '起跳接球窗口不足';
      let why = '及时转移给接应人';
      if (blocked) why = blocked;
      else if (oop) why = '切入人已甩开防守，送空接';
      else if (lob) why = '低位被绕前，吊给防守人身后';
      else if (bounce) why = cut ? '提前击地送到切入线路' : '击地绕开拦截';
      else if (arc) why = shotRoom < space && creator(q.r) > 0.5 && shotRoom < 1.7
        ? '传给能迎着扑防启动的接应人' : '抢在扑防前送到射手手上';
      else if (inside) why = '内线接球后可以攻筐';
      options.push({
        value,
        why,
        blocked,
        pass: kind,
        to: q.id,
        target: foot,
        alley,
        threat,
        risk,
        arrival,
        passLine: Math.max(0, separation),
        passLimit: limit,
        receiveSpace: Math.max(0, space),
        inside
      });
    }
    route('chest');
    if (length > 5.4) route('skip');
    if (length > 1.55 && (cut || ground < 1.3) && length < 8.7) route('bounce');
    if (front) route('lob');
    if (cut && F.alleyEnabled && depth <= F.alleyRange && q.y <= H.y + 0.12 && length >= 1.05 && length <= 11.5) route('alley');
    return options;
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
      mem.primary = null;
      mem.startDepth = d;
      mem.progress = { d, f };
      mem.trap = false;
      mem.pick = null;
      mem.intent = null;
      mem.since = f;
      mem.handles = 0;
      mem.focus = null;
    }
    mem.frame = f;
    mem.own = own;
    const age = (f - mem.since) / 60;
    const options = [];
    const add = (kind, value, why, data = {}, blocked = '') => {
      const item = { kind, value, why, ...data };
      if (blocked) item.blocked = blocked;
      options.push(item);
      return item;
    };
    const finish = (look) => {
      const win = options.reduce((best, o) => (!o.blocked && (!best || o.value > best.value) ? o : best), null);

      if (win.kind === 'move' || win.kind === 'screen') {
        const old = mem.intent;
        const cont =
          old &&
          old.kind === win.kind &&
          old.route === win.route &&
          (win.kind === 'screen' ? old.mark === win.mark : dist(old.target, win.target) < 1.2);
        mem.intent = { ...win, start: cont ? old.start : f };
      } else mem.intent = null;
      const out = { kind: win.kind, why: win.why, options };
      for (const k of ['target', 'to', 'mark', 'sprint', 'forPlayer', 'pass', 'alley', 'route'])
        if (win[k] !== undefined) out[k] = win[k];
      if (look) out.look = xy(look);
      return out;
    };
    if (p.moveToken != null && p.moveToken !== mem.lastMove) {
      mem.lastMove = p.moveToken;
      mem.handles++;
    }
    // 只有动作的衔接窗口允许续招。已过掉领防则保留速度。
    if (p.chain && p.hasBall) {
      const visible = view.others.filter((q) => q.tm !== p.tm && q.age < 6);
      const guard = nearest(visible, p);
      const outlet = view.others.some(
        (q) => q.tm === p.tm && !q.age && dist(q, H) < 2.45 && visible.every((d) => dist(d, q) > 1.85)
      );
      const challenge = guard && dist(p, guard) < 1.95 && dist(guard, H) < d - 0.15;
      const shade = guard && (guard.x - p.x) * h.y - (guard.y - p.y) * h.x;
      const vx = guard && scalar(guard, { x: h.y, y: -h.x });
      const cutOff = challenge && Math.abs(shade + vx * 0.15) < 1.05;
      const enough = clock > 2.4 && d > 3.65 && p.stam > 26 && r.hnd > 0.69 && visible.filter((q) => dist(q, p) < 1.6).length < 2;
      const utility =
        0.37 + 0.5 * r.hnd + 0.09 * (p.style === 'chain') + 0.05 * (p.style === 'slash') - 0.14 * Math.max(0, mem.handles - 1);
      add('wait', 0.68, cutOff ? '完成当前运球' : '已摆脱追防，保留速度');
      const spot = offset(p, h, 0.94, Math.sign(shade || 1) * 1.42);
      add(
        'handle',
        utility,
        '领防仍在身前，反向衔接',
        { target: spot, sprint: true },
        !enough ? '没有安全续招空间' : outlet ? '先看篮下队友' : !cutOff ? '当前方向已有优势' : ''
      );
      return finish(mem.focus || H);
    }
    if (p.busy) {
      add('wait', 1, '当前动作尚未结束');
      return finish(mem.focus || H);
    }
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
    const old = mem.intent,
      elapsed = old ? (f - old.start) / 60 : Infinity;
    const urgency = clock > 0 && clock < 2;
    const bonus = (depth) =>
      signal === 'paint' ? clamp((4.7 - depth) / 2.6) * 0.065 : signal === 'iso' && view.lead && own ? 0.085 : 0;
    const trust = clamp((defs.reduce((sum, q) => sum + q.certainty, 0) - 1) / 2);
    const hold = (target, route) =>
      old && old.kind === 'move' && old.route === route && dist(target, old.target) < 1.2 && elapsed < 0.65 ? 0.09 : 0;
    const gap = room(defs, p);
    const forward = project(p, 0.13);
    const gapShot = Math.min(gap, room(defs, forward, 0.12 + 0.15 * iq));
    const shotSkill = d >= 6.73 ? r.three : r.mid;
    // 预计球离手时的扑防距离，兼顾防守人的速度、转身和加速。
    const releaseTime = clamp((p.receiving ? 0.38 : 0.62) - 0.1 * r.hnd + 0.016 * speed(p), 0.26, 0.65);
    let releaseGap = gapShot;
    for (const defender of defs) {
      const toShooter = axis(defender, forward);
      const closing = scalar(defender, toShooter);
      const maxSpeed = 3.7 + 3.2 * defender.r.spd;
      const reaction = clamp(0.11 - 0.05 * closing + 0.04 * defender.age, 0.035, 0.38);
      const pursuit = Math.max(0, releaseTime - reaction);
      const reached = clamp(closing, 0, maxSpeed);
      const accel = Math.min((maxSpeed - reached) / 28, pursuit);
      const travel = closing * reaction + reached * accel + 14 * accel * accel + maxSpeed * (pursuit - accel);
      const line = dist(defender, forward);
      const across = Math.abs(defender.vx * toShooter.y - defender.vy * toShooter.x);
      const estimate = len(Math.max(0, line - travel), across * Math.min(0.22, releaseTime));
      releaseGap = Math.min(releaseGap, estimate);
    }
    const chasing = defs.some((q) => dist(q, p) < gap + 0.7 && scalar(q, axis(q, p)) > 1.4);
    const update = chasing ? 0.09 : p.receiving ? 0.25 : 0.15;
    const likelyGap = releaseGap + update * (gapShot - releaseGap);
    const shotValue = rangeValue(r, d, likelyGap, true);
    const fresh = mates.filter((q) => q.visible);
    const around = nearest(defs, p);
    const explosive = Math.max(r.lay, r.dunk);
    // 突破强不等于不能在外线接球。有人扑防时也能从侧翼接球启动。
    const handler = creator(r);
    const shooter = r.three >= 0.73 && (r.three + 0.06 >= explosive || handler > 0.55);
    const strength = 0.57 * r.str + 0.2 * r.oreb + 0.23 * (r.post || 0);
    if (own) {
      // 连续换目标不清零，只有真正缩短到篮筐的距离才算推进。
      if (mem.progress.d - d >= 0.65) mem.progress = { d, f };
      const stalled = clamp(((f - mem.progress.f) / 60 - 0.74) / 0.78);
      // 在同一防守人面前长期没有推进，原路线不能靠不断刷新落点维持高分。
      const stuck = clamp(((f - mem.progress.f) / 60 - 1.2) / 1.05);
      const retreat = clamp((d - mem.progress.d - 0.15) / 1.15);
      const rush = clock > 0 && clock <= 0.85;
      const scan = defs.length === 0 && age < 0.22 && !urgency;
      const open = likelyGap > 1.95;
      const margin = clamp((likelyGap - 1.94) / 0.67) * clamp((shotSkill - 0.52) / 0.26);
      // 教练叫挡拆只给掩护到位留出一段准备时间，真空位、夹击和快到时仍按场上局面处理。
      const setup =
        signal === 'pick' &&
        d > 4.6 &&
        !p.dead &&
        !p.receiving &&
        !urgency &&
        defs.filter((q) => dist(q, p) < 1.8).length < 2 &&
        age < 1.48;
      const rollMan = mates.find((q) => q.id === view.screener);
      if (setup && !mem.pick && gap > 1.04 && !open) {
        const side = Math.sign(rollMan?.x || p.x) || 1;
        const edge = safe(p.x + 0.58 * side, clamp(p.y + 0.1, 4.6, 6.15));
        add('move', 0.97 - 0.15 * age, '调整角度等队友站定掩护', { target: edge, sprint: false, route: 'setup' });
      }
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
        signal !== 'iso' &&
        nearPick &&
        !mem.pick &&
        gap < (setup ? 2.53 : 1.83) &&
        d > 4 &&
        age < (setup ? 1.75 : 1.25) &&
        !p.dead &&
        (signal !== 'pick' || (nearPick.id === view.screener && dist(nearPick, around) < 1.52))
      ) {
        const side = Math.sign(h.x * (nearPick.y - p.y) - h.y * (nearPick.x - p.x));
        if (side) mem.pick = { id: nearPick.id, side, start: f };
      }
      const pick = mem.pick,
        using = pick && mates.find((q) => q.id === pick.id && q.age <= 8);
      const phase = using ? (f - pick.start) / 60 : Infinity;
      const following =
        using &&
        phase < 0.82 &&
        gap < (setup ? 2.8 : 2.1) &&
        !urgency &&
        !p.dead &&
        d > 4 &&
        dist(using, p) < 3.9 &&
        using.y - p.y > -0.45;
      const crowd = defs.filter((q) => dist(p, q) < (mem.trap ? 2.22 : 1.83) && q.age < 7);
      const pressured = crowd.length > 1;
      const lowTrap = pressured && d < 3.6 && !urgency;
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
          ? 0.56 * skillEdge * catchRoom * (0.82 + 0.18 * clamp(likelyGap))
          : 0;
      // 运过领防后，护筐人留在篮下时可以急停。附近仍有追防、外线被封或直通篮筐时不加分。
      const toRim = lane(p, H, defs, 0.24);
      const pullup = d > 2.8 && d < 6.45 && !pressured && !p.receiving
        ? clamp((gapShot - 1.68) / 0.97) * clamp((r.mid - 0.62) / 0.18) * clamp((1.38 - toRim) / 0.82)
        : 0;
      const shot =
        0.39 * pullup +
        catchValue +
        shotValue +
        shotEdge -
        0.26 * lowTrap +
        0.112 * margin +
        0.1 * (t.shot - 0.5) +
        bonus(d) +
        0.045 * (p.style === 'pull') -
        0.14 * (1 - trust) -
        0.032 * Math.max(0, speed(p) - 1.4) +
        0.12 * stalled +
        0.25 * stuck * clamp((age - 2.25) / 1.5) +
        0.25 * urgency +
        0.56 * rush;
      add(
        'shot',
        shot,
        open ? '预计出手时仍有空间' : gap > 2.05 ? '出手前对手可能扑到' : '比较贴防下的跳投',
        { releaseGap, likelyGap, releaseTime, shotSkill },
        !p.canShoot ? '暂不能投篮' : scan ? '还在确认防守' : d > 8.5 && !urgency ? '距离过远' : ''
      );
      const behind = !!around && (around.x - p.x) * h.x + (around.y - p.y) * h.y < -0.1;
      const clear = toRim > 1.04 || (behind && room(defs, offset(p, h, Math.min(1.1, d)), 0.13) > 1.18);
      if (mem.primary == null && around && around.visible && gap < 2.35) mem.primary = around.id;
      const primary = defs.find((q) => q.id === mem.primary && q.age < 16);
      // 斜切时，领防人离篮筐更近也可能已落在突破路线后方。沿每条实际路线判断谁先到。
      const driving = primary && !pressured && scalar(p, h) > 1.5 && mem.startDepth - d > 0.8 && d > 2.2 && d < 5.25;
      const advantage = driving ? clamp((explosive - 0.7) / 0.22) * (p.style === 'slash' ? 0.19 : 0.085) : 0;
      const reach = 1.58 + 0.55 * explosive + 0.17 * clamp(scalar(p, h), 0, 4);
      add(
        'finish',
        0.6 +
          0.45 * explosive +
          0.37 * clamp(toRim / 1.45) +
          0.12 * clear -
          0.21 * clamp((d - 1.55) / 1.2) +
          0.4 * urgency -
          lowTrap * (0.39 + 0.18 * t.pass - 0.13 * r.str),
        clear ? '前面无人封筐，直接终结' : '近筐尝试对抗终结',
        { target: xy(H), sprint: true },
        !p.finishPick ? '暂不能起步终结' : d > reach ? '还差一步到终结距离' : ''
      );
      if (following && !pressured) {
        const waiting = phase < 0.17 && dist(using, around) > 1.1;
        const edge = offset(using, h, phase < 0.37 ? -0.76 : 0.92, pick.side * 1.03);
        if (waiting) add('wait', 1.03, '队友靠向领防人，等他站定');
        else add('move', 1.04, '从队友外肩绕过领防人', { target: edge, sprint: true });
      }
      let bestMate,
        bestValue = -Infinity,
        deniedOutlet;
      for (const q of mates) {
        const setting = nearPick === q && d > 4 && gap < 2;
        for (const route of deliveries(view, q, defs)) {
          const { to, target: foot, receiveSpace: space, inside } = route;
          const lowPost = inside && view.paint === to;
          // 已经开始单打的外线，不能因为刚完成一次运招就忘掉来球人。
          // 受夹、停球、空切或对方确实放空接应人时，回传仍是现成解法。
          const resetOnly = !inside && !pressured && !p.dead && mem.handles > 0 && space < 2.4;
          const repeat = p.lastFrom !== to ? 0 : p.receiving ? 1 : resetOnly ? handler * (1 - stalled) : 0;
          const value =
            route.value +
            0.16 * (t.pass - 0.5) +
            0.11 * (t.passIQ - 0.5) +
            0.14 * stalled * clamp((space - 0.92) / 1.1) +
            0.16 * (pressured && space > 1.75) +
            0.22 * p.dead -
            0.38 * rush +
            (lowPost ? 0.18 : signal === 'cut' ? 0.06 : signal === 'iso' && !pressured ? -0.14 : 0) +
            0.065 * (to === view.core && signal !== 'paint' && space > 1.38) -
            0.21 * (setting && !inside) -
            0.08 * margin -
            0.22 * repeat -
            0.05 * !inside;
          add('pass', value, route.why, { ...route, value, sight: q.sight }, route.blocked);
          if (
            lowTrap &&
            route.passLine < route.passLimit &&
            space > 2.5 &&
            q.age < 8 &&
            (!deniedOutlet || space > deniedOutlet.space)
          )
            deniedOutlet = { foot, space };
          if (!route.blocked && value > bestValue) {
            bestValue = value;
            bestMate = foot;
          }
        }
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
      const probing = age < 0.45 && gap > 1.25;
      for (const sign of [0, 1, -1]) {
        const next = offset(p, h, Math.min(d, sign ? 1.36 : 1.94), sign * 1.44);
        const laneSpace = lane(p, next, defs, 0.31);
        const space = room(defs, next, 0.26);
        const advance = clamp((d - dist(next, H)) / 1.8);
        const direct = sign === 0 && clear;
        const route = direct ? 'clear' : sign ? 'angle' : 'forward';
        const why = direct ? '篮下有路，继续攻筐' : sign ? '从防守侧面找突破口' : '向篮筐推进';
        let keepEdge = 0;
        if (advantage) {
          const u = axis(p, next);
          const lead = (p.x - primary.x) * u.x + (p.y - primary.y) * u.y;
          const gain = scalar(p, u) - scalar(primary, u);
          const ahead = clamp((lead + 0.2 * gain) / 0.46);
          keepEdge = advantage * ahead * clamp((laneSpace - 0.5) / 0.86) * clamp(advance * 1.6);
        }
        const exit = stuck * retreat * (sign === 0 ? 0.18 : -0.22);
        const value =
          exit +
          bonus(dist(next, H)) * 0.65 +
          keepEdge +
          0.35 -
          0.31 * stalled * !direct +
          0.18 * explosive -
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
          hold(next, route) -
          0.3 * urgency -
          0.23 * (d < 1.8);
        add(
          'move',
          value,
          keepEdge > 0.062 ? '已过领防，从补防空隙继续攻筐' : why,
          { route, target: next, sprint: p.stam > 17 && (direct || d < 5 || laneSpace > 1.15) },
          p.dead ? '已停球' : dist(p, next) < 0.24 ? '已经到位' : ''
        );
      }
      if (around) {
        const side = (around.x - p.x) * h.y - (around.y - p.y) * h.x >= 0 ? 1 : -1;
        const spot = offset(p, h, 0.92, side * 1.56);
        const closeout = gapShot < 1.72 && gap < 2.25 && !following && !clear && d > 3.35;
        const control = clamp((r.hnd - 0.56) / 0.21);
        const repeat = Math.max(0, mem.handles - (p.style === 'chain' ? 1 : 0));
        add(
          'handle',
          0.21 +
            0.245 * closeout * control -
            0.32 * (1 - control) +
            0.26 * stuck * control -
            0.19 * repeat -
            0.1 * (p.style === 'post') +
            0.13 * stalled * control +
            0.35 * r.hnd +
            0.09 * (p.style === 'chain') +
            0.085 * clamp(room(defs, spot, 0.2) / 2) -
            0.22 * urgency,
          '领防贴身，变向攻另一侧',
          { target: spot, sprint: true },
          !p.canHandle || p.dead ? '目前不能变向' : gap > 2.25 ? '无需变向' : ''
        );
      }
      add('wait', p.dead ? 0.05 : probing ? 0.4 : 0.12, p.dead ? '停球等待出球机会' : '护球观察队友');
      const scanMate = mates.find((q) => !q.visible);
      const look =
        setup && rollMan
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
      mem.focus = xy(look);
      const out = finish(look);
      out.passRead = fresh.length ? '看见 ' + fresh.length + ' 名队友' : mates.length ? '只记得队友之前的位置' : '视野中未发现队友';
      if (out.kind === 'pass') out.look = xy(out.target);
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
    const set = free && (d < 2.8 || (shooter && d > 6.25 && d < 7.75));
    add('wait', set ? 1.1 : free ? 0.6 : 0.23, set ? '留在空位接球' : free ? '保持接应距离' : '观察持球人和追防');
    if (!p.dead && p.stam > 8) {
      const support = mates.filter((q) => q.visible || (q.id === old?.forPlayer && q.age <= 6));
      // 跑动者已越过掩护点时，仍给追防人留下撞到掩护的时间。
      for (const q of support) {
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
          0.22 * shooter +
          (signal === 'pick' && q.hasBall ? 0.29 : signal === 'iso' ? -0.3 : 0);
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
      const value =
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
      const arrived = length < 0.56;
      const blocked = dist(target, ball) < 1.95 ? '避免挤占持球人的位置' : cut && wing && dist(wing, H) < 2.2 ? '篮下已有队友' : '';
      add(
        arrived ? 'wait' : 'move',
        value,
        arrived ? '已经到接应位置' : why,
        { route, target, sprint: !arrived && p.stam > 14 && length > 1.6 && (cut || gap < 2.1 || t.move > 0.7) },
        blocked
      );
    }
    if (
      holder &&
      mem.leader &&
      f - mem.leader.at > 75 &&
      dist(holder, H) > 3.5 &&
      (!wing || dist(p, holder) < dist(wing, holder)) &&
      dist(holder, p) > 2.25
    ) {
      const radial = axis(holder, H),
        side = holder.x > 0 ? 1 : -1;
      run(offset(holder, radial, 1.25, side * 3.45), 'relief', '持球人推进受阻，移到球侧接应', 0.5);
    }
    if (signal === 'pick' && view.screener === p.id && age < 1.95 && p.stam > 9 && !urgency) {
      const handler = holder || mates.find((q) => q.hasBall && q.age < 9);
      const guard = handler && nearest(defs, handler);
      if (handler && guard && dist(handler, H) > 4.25 && dist(handler, guard) < 3.1) {
        const shoulder = Math.sign(p.x - guard.x) || side;
        const spot = safe(guard.x + 0.83 * shoulder, guard.y - 0.2);
        const relation = { mark: guard.id, forPlayer: handler.id, route: 'ballScreen' };
        if (dist(p, guard) < 1.15 || (old?.kind === 'screen' && elapsed < 0.38))
          add('screen', 1.16, '挡拆站定，给持球人留出外肩', relation);
        else add('move', 1.12, '按挡拆指令去领防人侧面', { ...relation, target: spot, sprint: true });
      }
    }
    const outside = shooter ? 0.15 : 0.025;
    const showOutside = holder && dist(holder, H) > 3.2 && signal === 'auto' ? 0.115 * handler : 0;
    for (const flank of [side, -side]) {
      run({ x: flank * 6.85, y: 11.52 }, 'corner', '拉开到底角接应', outside);
      run({ x: flank * 5.45, y: 7.74 }, 'wing', '绕到侧翼找传球角度', outside + showOutside);
      run({ x: flank * 3.25, y: 6.05 }, 'slot', '移到弧顶侧面接应', outside + showOutside - 0.03);
      if (view.paint === p.id || !shooter || d < 4.6)
        run({ x: flank * 2.12, y: 11.52 }, 'seal', '低位卡住接球位置', 0.16 * strength - 0.04, true);
    }
    if (holder && dist(holder, H) > 3.6 && dist(p, holder) > 2.0) {
      const top = around && dist(around, H) > d - 0.22 && gap < 2.3;
      const end = { x: side * 0.95, y: 11.95 };
      run(end, 'cut', '趁追防在外侧反切篮下', 0.14 * explosive + 0.14 * !!top - 0.065 - 0.085 * shooter, true);
      if (congest && wing && speed(wing) < 1.35 && dist(p, wing) < 4.4 && dist(p, wing) > 1.1) {
        const u = axis(p, wing);
        const dir = around && (around.x - p.x) * u.y - (around.y - p.y) * u.x < 0 ? -1 : 1;
        run(offset(wing, u, 1.24, dir * 1.06), 'curl', '借队友身侧绕开追防', 0.12 * t.move + 0.08 * shooter);
      }
    }
    const look = holder || last || nearest(mates, p) || ball;
    return finish(look);
  }
  // 执行层。只兑现胜出的动作，接触和结果一律由比赛引擎结算。

  function legalFinish(A, p, r) {
    const f = A.finPlan(p), can = (v) => A.canFinish3(p, f, v);
    if (f.back && can('back')) return { v: 'back' };
    const dunk = can('stand') ? 'stand' : can('dunk') ? 'dunk' : null;
    const touch = can('normal'),
      power = can('power');
    if (dunk) {
      const strength = dunk === 'stand' ? r.sdunk : r.dunk;
      if (!touch || strength + 0.16 * r.str >= r.lay) return { v: dunk };
    }
    if (power && r.str > r.lay) return { v: 'power' };
    if (touch || power) return { v: touch ? 'normal' : 'power' };
    return null;
  }
  function applyScreen({ G, T, canScreen, clearPick, plant, screenHit }, h, cs, out, off) {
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
        if (P.contact) break;
      }
  }
  // 防守人用已有跟防反应估计横移，读持球人、自己对位和弱侧。绝不读取进攻候选、出球对象或投篮结果。
  // 先各自报出协防成本，再统一指派一人。过掩护、换防和原有封盖按键由 team3 处理。
  function defend(api, h, d, previous, beaten, emergency, spot) {
    const { G, T, GM, benchFor, guardRead } = api;
    const plan = benchFor(d.tm)?.plan.defense;
    const rim = plan === 'rim',
      perimeter = plan === 'arc';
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
      const cut = run > 1.35 && depth < 6.25;
      const lead = clamp((p.tendency.read - 0.42) * 0.34 + 0.04, 0, 0.22);
      const aim = project(mark, cut ? lead : 0.06 * sense);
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
        receiveThreat(m.r, dist(aim, H), uncovered, arc, cut, run, m.tendency.move, sense) -
        0.19 * clamp((0.9 - corridor) / 0.55) * p.tendency.read;
      // 守射手时留出横移可追的距离。对手正面切入先抢内侧，脚步不足时更早留身位。
      const stay = clamp((m.r.three - 0.62) / 0.3);
      const base = 0.7 + 0.52 * (1 - feet) + 0.58 * rim + GM.K.t3hSag * depth * p.tendency.help;
      const sag = arc ? base * (1 - 0.58 * stay) * (perimeter ? 0.48 : 1) : base;
      const buffer = Math.min(Math.max(0.12, depth - 0.65), cut ? 1.18 + 0.24 * p.tendency.read : sag);
      // 预判好的外线防守人向传球线靠半步，脚步跟不上或对手已反切时先保内侧。
      const deny =
        arc && !cut && stay > 0.36 && depth > 6 && dist(mark, ball) > 2.4
          ? 0.6 * clamp((p.tendency.read - 0.5) / 0.42) * clamp((feet - 0.46) / 0.39) * clamp((p.r.stl - 0.35) / 0.45)
          : 0;
      const home = offset(offset(aim, u, buffer), axis(aim, ball), deny);
      const cost = dist(p, spot) / (3.6 + 3 * feet) + 0.28 * (1 - sense) + 0.21 * (1 - reach);
      const leave = danger * (0.58 + 0.3 * sense) + (perimeter && arc ? 0.31 : 0) - 0.18 * rim;
      const hold = previous?.h === h && previous.helper === p;
      const help = cost + leave - (hold ? 0.19 + 0.17 * p.r.dcon : 0);
      const available = (!p.action && !p.stun && p.z < 0.1) || (hold && !p.stun && p.action?.type === 'block');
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
        kind: cut ? 'cut' : arc && stay > 0.54 ? 'shooter' : 'track',
        sprint: cut || dist(p, home) > 2.6
      });
    }
    const behind = reads.find((a) => a.front);
    if (behind && !(beaten && emergency)) {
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
    const best = eligible[0];
    if (best && beaten && emergency) {
      const left = reads.find((a) => a !== best);
      const helper = best.p,
        next = left?.p;
      // 比较两种回位的总耗时，优先让危险接应人有防守，避免两名防守人都去堵球。
      if (next) {
        const eta = (a, b) => (dist(a, b.mark) * (1 + 0.85 * b.danger)) / (3.6 + 3 * a.r.lat);
        const swap = eta(next, best) + eta(d, left) + 0.13 < eta(next, left) + eta(d, best);
        next.opp = swap ? best.m : left.m;
        d.opp = swap ? left.m : best.m;
        left.kind = 'recover';
      } else d.opp = best.m;
      helper.opp = h;
      best.kind = 'help';
      T.cover = { h, helper, spot, next, took: !!best.hold && previous.took };
    }
    // 只保留这一帧的位置目标。已接手持球和轮转的人按真实新对位执行。
    const orders = [];
    for (const a of reads)
      if (a.kind !== 'help' && a.kind !== 'recover')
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
    const session = { reset, step, last: null, coverage: null, defend: (...args) => defend(api, ...args) };
    function reset() {
      session.coverage = null;
      if (!states) return;
      states = null;
      profiles = null;
      frame = 0;
      session.last = null;
    }
    function step(h) {
      const out = [];
      const off = G.players.filter((p) => p.tm === G.off);
      if (T.pass) {
        clearPick();
        const pass = T.pass;
        for (const p of off) {
          const c = session.last?.[p.id];
          const spot = pass.sx != null ? { x: pass.sx, y: pass.sy } : pass.delivery;
          // 高吊朝预计落点接球，空接沿用原引擎起跳，其他人继续自己的跑位。
          if (p === pass.to && !pass.oop && !p.action && !p.stun) out[p.id] = go(p, spot.x, spot.y, true, 'cut');
          else if (c?.kind === 'move' && p !== pass.from) out[p.id] = go(p, c.target.x, c.target.y, c.sprint);
          else out[p.id] = A.zeroInp();
        }
        frame++;
        return out;
      }
      if (!states || team !== G.off || G.players.some((p) => states[p.id].player !== p || states[p.id].arch !== p.arch)) {
        frame = 0;
        team = G.off;
        states = G.players.map((p) => ({ player: p, arch: p.arch, ratings: p.r, eye: eyes(), mem: {} }));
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
      const physics = {
        groundWindup,
        passFlight,
        passPoint,
        alleyArc,
        alleyLead,
        alleyEndZ,
        isThree: GM.isThree,
        catchShot: GM.K.t3oCS,
        catchGap: GM.K.t3oCSGap,
        alleyRange: GM.K.t3AlleyRange,
        alleyRisk: GM.K.t3AlleyAiRisk,
        alleyEnabled: GM.K.t3AlleyAiFreq > 0
      };
      const snapshot = makeSnapshot(api, profiles);
      const choices = [];
      for (const p of off) {
        const st = states[p.id];
        const view = observe(snapshot, p.id, st.eye, frame, T.clock ? G.shotClock : Infinity, signal);
        choices[p.id] = decide(
          {
            ...view,
            physics,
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
        st.eye.look = c.look;
        const o = out[i] = A.zeroInp();
        if (p.hasBall && (a?.type === 'shot' || a?.type === 'layup')) {
          if (st.action !== a) {
            st.action = a;
            st.release = A.cpuRelease(p, a);
          }
          o[a.btn || 'a1'] = a.t < st.release;
        } else if (c.kind === 'move' || c.kind === 'handle' || c.kind === 'finish') {
          const cmd = (out[i] = go(p, c.target.x, c.target.y, c.sprint, c.route === 'cut' ? 'cut' : null));
          if (c.kind === 'handle') {
            // 移动沿计划突破的方向，运招手势用球场八方向。翼侧的切线不应每次都变成正前犹豫。
            let dx = cmd.mx,
              dy = cmd.my;
            const last = p.action?.type === 'move' ? p.action : null;
            if (dy > 0 && Math.abs(dx) < dy * 0.48) {
              const side = Math.sign(dx) || -p.hand || 1;
              dx = side * 0.71;
              dy = 0.71;
            }
            if (last && last.kind === st.lastKind && st.hand === p.hand) {
              dx = -p.hand;
              dy = 0;
            }
            st.lastKind = last?.kind;
            st.hand = p.hand;
            Object.assign(cmd, { dx, dy, a3: true, rsNoFin: true });
          }
          if (c.kind === 'finish') Object.assign(cmd, { a2: true, finishPick: snapshot[i].finishPick });
        } else if (c.kind === 'shot') out[i] = pressJumpShot(p);
      }
      applyScreen(api, h, choices, out, off);
      const c = choices[h.id];
      if (c.kind === 'pass') send(h, G.players[c.to], c.pass, null, c);
      return out;
    }
    return session;
  }

  PH.Brain3 = { create };
})();
