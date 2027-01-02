// PIXEL HOOPS - 3V3 半场
(function () {
  const PH = window.PH, GM = PH.game, G = GM.G, A = GM.t5;
  const {segDist, cutsOffRim, rimCutOff, driveGather, shoulderLanes, readRim, contactEdge,
    floatFit, clearSteps, openFinish, guardedFinish, canFinish} = A.finishAI;
  const identity = p => p.arch.baseKey || p.arch.key;
  const T = { on: false };
  const CALL_LIFE = 0.9, CLEAR_ACK = 0.38;
  const MANUAL_CALL_LIFE = 1.45;
  const DEF_CALL_RANGE = 5, DEF_CALL_CD = 2.4;
  const arc = GM.isThree, hoop = A.HOOP;
  // 短顺下和短角接应共用半场坐标，各引擎按自己的观察判断能否到位、能否接球。
  const shortSpots = [[3.35,10.9],[4.35,9.46],[4.85,11.65],[4.9,8.72]];
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const teams = (tm) => G.players.filter((p) => p.tm === tm);
  // 图标和实际接球人共用阵容顺序，交叉跑位时不交换按键。
  const passMates = p => G.players.filter(q => q.tm === p.tm && q !== p && !q.off);
  const badges = {
    get on() { return T.on; }, get time() { return G.time; }, get phase() { return G.phase; },
    get tm() { return [0, 1].map((tm) => ({ on: teams(tm), score: G.score[tm] })); },
    get pick() { return T.pick; }, get ps() { return T.pass; }, get cnt() { return T.cnt; }, get session() { return T.session; }
  };
  const holder = () => G.ball.state === 'held' ? G.players[G.ball.holder] : null;
  // 客机也直接读快照上的 opp；补防、换防后，卡片和脚下指向用同一个实际对位。
  function matchup(p) {
    if (!p || p.off) return null;
    const foe = q => q && !q.off && !q.dummy && q.tm !== p.tm;
    if (p.tm === G.off) {
      const defender = G.players.find(q => foe(q) && q.opp === p);
      if (defender) return defender;
    }
    return foe(p.opp) && G.players.includes(p.opp) ? p.opp : null;
  }
  function cardOpponent(p) {
    if (!p || p.off) return null;
    const h = holder();
    return h && !h.off && h.tm !== p.tm ? h : matchup(p);
  }
  const nearest = (list, spot) => list.reduce((best, p) => !best || dist(p, spot) < dist(best, spot) ? p : best, null);
  const shooting = (p) => p.action && ['shot', 'layup', 'dunk'].includes(p.action.type);
  const shooter = (p) => p.r.three > 0.77 && p.r.three >= p.r.lay - 0.15;
  const stretchPick = (p) => shooter(p) && position(p.arch) === '内线' &&
    (GM.ptOf(p) === 'stretch' || p.r.three >= 0.84 ||
      T.pick?.s === p && T.pick.h.ctrl !== 'cpu' && p.r.three >= 0.8 && p.r.three + 0.03 >= Math.max(p.r.mid, p.r.lay, p.r.dunk));
  const canScreen = (p) => !p.off && !p.action && !p.stun && p.z < 0.05 && !p.hasBall;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  if (PH.TUNE && PH.TUNE.reg) PH.TUNE.reg([
    { k: 't3astT', g: 'rules', cat: 'pace', sub: '时长与规则', gm: '3v3', label: '助攻 接球后出手时限', v: 3, min: 0, max: 6, step: 0.1, note: '越大接球后隔更久开始出手仍记助攻；秒，从接球到起跳 / 收球' },
    { k: 't3astDrib', g: 'rules', cat: 'pace', sub: '时长与规则', gm: '3v3', label: '助攻 允许运球次数', v: 3, min: 0, max: 8, step: 1, mode: 'int', note: '越大接球后允许拍更多次球仍记助攻；次' },
  ]);
  const tv = (k, d) => { const v = PH.TUNE && PH.TUNE.get(k); return typeof v === 'number' && isFinite(v) ? v : d; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const position = (a) => a.pos.endsWith('后卫') ? '后卫' : a.pos === '中锋' || a.pos === '大前锋' ? '内线' : '锋线';
  const checkSpots = [[0, 4.65], [-6.8, 9.0], [6.8, 9.0]];
  function matchupOrder(def, off) {
    const pairs = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    let order, bestGroup = -1, bestLock = -1, bestExact = -1, min = Infinity;
    for (const pair of pairs) {
      let group = 0, lock = 0, exact = 0, cost = 0;
      pair.forEach((j, i) => {
        const d = def[i], o = off[j];
        // 保留各组防守人数，在同组里让大闸优先接管高总评持球点。手动对位不走这里。
        if (position(d.arch) === position(o.arch)) {
          group++;
          if (GM.ptIs(d, 'lockdown')) lock += o.arch.ovr || 0;
        }
        exact += Number(d.arch.pos === o.arch.pos);
        cost += dist(d, o);
      });
      if (group > bestGroup || group === bestGroup && (lock > bestLock ||
          lock === bestLock && (exact > bestExact || exact === bestExact && cost < min))) {
        bestGroup = group; bestLock = lock; bestExact = exact; min = cost; order = pair;
      }
    }
    return order;
  }
  // 战术板复用开球前的阵容站位，距离只用来打破位置相同的平局。
  function autoMatchups(teamKeys, opponentKeys) {
    const lineup = (keys, defending) => checkSpots.map(([x, y], i) => ({
      arch: GM.ARCH[keys?.[i]], x: defending ? x * 0.9 : x, y: defending ? y + GM.K.t3hChk : y
    }));
    const def = lineup(teamKeys, true), off = lineup(opponentKeys, false);
    return def.concat(off).every(p => p.arch?.pos) ? matchupOrder(def, off) : [0, 1, 2];
  }
  const benchFor = tm => tm === 0 ? T.manager : T.manager?.foe;
  const managerPlan = () => G.off === 1 ? T.manager?.plan : null;
  const validOrder = a => Array.isArray(a) && a.length === 3 && a.includes(0) && a.includes(1) && a.includes(2) ? a : null;
  const switchRule = rule => rule === 'stay' || rule === 'switch' ? rule : 'auto';
  function assignMarks(def, off, order, duringCheck = false) {
    T.managerOrder = order?.slice() || null;
    // 洗球阶段两边已按原方案调过站位，恢复自动对位时按开球前的阵容顺序打破平局。
    const next = order || (duringCheck ? autoMatchups(def.map(p => p.arch.key), off.map(p => p.arch.key)) : matchupOrder(def, off));
    T.marks = new Map(def.map((p, i) => [p, off[next[i]]]));
  }
  function matchups() {
    const plan = managerPlan();
    T.defTeam = 1 - G.off;
    assignMarks(teams(T.defTeam), teams(G.off), validOrder(plan?.matchups));
    T.switchRule = switchRule(benchFor(1-G.off)?.plan.switchRule);
    G.courtTalk = [null, null];
    resetRotations();
  }
  function resetRotations() {
    G.defCall = null;
    T.cover = null;
    T.show = null;
    T.screenMarks = new Map();  // 挡拆换防保留到这个球权结束，开球的原始对位仍单独保存
    T.swap = null;
    T.switchAt = G.time;
    restoreMarks();
  }
  // 暂停可能只调整进攻或收缩幅度。按值比较，避免每次保存都撤销本回合已完成的换防。
  function refreshManagerDefense() {
    if (T.on && G.off===0 && T.defTeam===1 && T.manager?.foe && !G.replay) {
      const next=switchRule(T.manager.foe.plan.switchRule);
      if (next===T.switchRule) return false;
      T.switchRule=next;
      resetRotations();
      return true;
    }
    const plan = managerPlan();
    if (!T.on || !plan || T.defTeam !== 0 || G.replay || G.phase !== 'live' && G.phase !== 'check') return false;
    const order = validOrder(plan.matchups), rule = switchRule(plan.switchRule);
    const changed = order ? order.some((j, i) => j !== T.managerOrder?.[i]) : !!T.managerOrder;
    if (!changed && rule === T.switchRule) return false;
    const def = teams(0), old = def.map(p => p.opp);
    if (changed) assignMarks(def, teams(1), order, G.phase === 'check');
    // 掩护还在原地时，可以把短延误升级成换防。已完成的掩护不重复结算。
    if (!changed && rule === 'switch' && T.show && T.pick?.phase === 'set' && !T.pick.switched) T.pick.showed = false;
    T.switchRule = rule;
    resetRotations();
    if (changed) T.switchAt = G.time + 0.85; // 先跑向新对位，别被原站位立即触发的就近换人抵消。
    // 只更新追防目标，不挪球员、不打断洗球、出手或已发生的掩护接触。
    def.forEach((p, i) => {
      if (old[i] !== p.opp) Object.assign(p.ai, { hx:p.opp.x, hy:p.opp.y, dm:null, rx:null, stealPlan:null, jumpAt:-1 });
    });
    if (T.pass) T.pass.closed = true;
    return true;
  }
  const markOf = d => T.screenMarks?.get(d) || T.marks.get(d);
  function restoreMarks() {
    for (const d of T.marks.keys()) d.opp = markOf(d);
    if (T.swap) {
      const { a, b } = T.swap;
      a.opp = markOf(b); b.opp = markOf(a);
    }
    const def = [...T.marks.keys()];
    for (const p of teams(G.off)) p.opp = nearest(def, p);
  }
  function swapMarks(a, b) {
    T.swap = { a, b, h: holder() };
    T.switchAt = G.time + 0.85;
    restoreMarks();
    defCall(b, a);
  }
  const available = (p) => p.ctrl === 'cpu' && !p.off && !p.action && !p.stun && p.z < 0.1;
  function threat(p) {
    return GM.distHoop(p) < 2.7 ? 2 + Math.max(p.r.lay, p.r.dunk) : arc(p.x, p.y) ? p.r.three : p.r.mid * 0.7;
  }
  function switchScreen(P, d, big) {
    T.screenMarks.set(d, P.s); T.screenMarks.set(big, P.h); T.switchAt = G.time + 0.85;
    P.switched = true; restoreMarks();
    defCall(big, d);
  }
  // 守掩护人的球员只看来人是否冲向领防的肩膀。提前上提会短暂留出身后，读得快就早回位。
  function anticipatePick(h, d) {
    if (T.switchRule === 'stay' || T.swap || T.handoff || T.pick?.offball || T.pick?.handoff ||
        T.pick && T.pick.phase !== 'approach' || d.stun || d.screenSlow3 > G.time || h.dribDead || shooting(h) ||
        GM.distHoop(h) < 4.7 || dist(d,h) > 1.9 || h.ai.showAt === T.acquired) return;
    for (const big of T.marks.keys()) {
      const s = markOf(big);
      if (big === d || !available(big) || !s || !canScreen(s) || dist(big,h) > 2.75 || dist(big,s) > 2.55 ||
          T.switchRule !== 'switch' && (big.tendency.help < .52 || h.r.three < .76)) continue;
      const q = guardRead(big,s), gap = dist(q,d);
      const depth = ((big.x-h.x)*(hoop.x-h.x)+(big.y-h.y)*(hoop.y-h.y))/GM.distHoop(h);
      if (gap < 1.4 || gap > 2.65 || dist(q,h) > 2.8 || GM.distHoop(q) < 4.6 ||
          ((d.x-q.x)*q.vx+(d.y-q.y)*q.vy)/gap < 2.1 ||
          depth > 1.65 || GM.distHoop(q) < GM.distHoop(d)-.95) continue;
      h.ai.showAt = T.acquired;
      T.show = { h, d:big, original:d, swap:false, early:true, until:G.time+.68-.4*big.tendency.read };
      break;
    }
  }
  // 自动模式要挡实且接手更近，积极换防在持球人借挡转向时就接手。两者都要能跟上顺下。
  function screenDefense(h, d) {
    const P = T.pick, S = T.show, K = GM.K;
    if (S && (S.h !== h || G.time >= S.until || S.d.off || S.d.stun > 0 || !S.swap && d !== S.original ||
        S.early && (S.d.ctrl !== 'cpu' || T.switchRule === 'stay'))) T.show = null;
    if (T.brain && !T.show) anticipatePick(h,d);
    if (P && P.h === h && !P.offball && !P.early && !P.switched && P.planted && (P.phase === 'set' || P.phase === 'roll') &&
        !T.swap && markOf(d) === h) {
      const big = [...T.marks.keys()].find(q => markOf(q) === P.s);
      if (big && !P.warned && !P.hit && P.phase === 'set' && dist(big, P.planted) < 5 &&
          dist(d, P.planted) < 2.2 && dist(h, P.planted) < 3.1) {
        P.warned = true;
        A.courtTalk('screenWarn', big, d, P.s);
      }
      const v = Math.hypot(h.vx, h.vy), x = h.x - d.x, y = h.y - d.y;
      const turn = v > 1.2 && (x * h.vx + y * h.vy) / v > 0.4;
      const beaten = P.hit || d.stun > 0.12 || d.screenSlow3 > G.time;
      const using = dist(h, P.planted) < 3.1 && (beaten || turn && dist(d, P.planted) < 1.35);
      const short = P.phase === 'set' || G.time - P.at < 0.75;
      if (using && short && big && available(big) && !P.showed) {
        const reaction = K.t3oDriveLead * (0.6 + 0.55 * big.tendency.help);
        const ahead = { x: h.x + reaction * h.vx, y: h.y + reaction * h.vy };
        const reach = Math.min(dist(big, h), dist(big, ahead));
        const take = K.t3hTake + 1.0 + 0.8 * (big.r.lat || big.r.spd);
        if (reach < take) {
          const oldGap = Math.max(dist(d, h), dist(d, ahead));
          const longRoll = !P.pop && GM.distHoop(P.s) < 2.7 && dist(d, P.s) > 2.4;
          const auto = beaten && reach < oldGap + 0.6 + 0.4 * big.tendency.help;
          const swap = T.switchRule !== 'stay' && (T.switchRule === 'switch' || auto) && !longRoll &&
            G.time >= T.switchAt && dist(d, P.s) < Math.max(3, dist(big, P.s) + 1.2);
          if (swap) switchScreen(P, d, big);
          P.showed = true;
          T.show = { h, d: big, original: d, swap, until: G.time + 0.3 + 0.4 * big.tendency.help };
        }
      }
    }
    const cover = T.show;
    if (!cover) return false;
    // 大脑模式两队都保留原对位，临时延误只借用跟防输入，不覆盖下一拍的盯人。
    if (!cover.swap && !managerPlan() && !T.brain) cover.d.opp = h;
    return true;  // 这一拍先执行挡拆轮转，别同时触发通用护筐补防而把两个人叫走
  }
  // 轮转决定与脚步执行共用同一个接管条件。快到位只能提前补，不能凭空换掉领防人。
  function canTakeBall(p, h, spot) {
    const lx = hoop.x - h.x, ly = hoop.y - h.y, ll = Math.hypot(lx, ly) || 1;
    const front = ((p.x - h.x) * lx + (p.y - h.y) * ly) / ll > 0.3;
    const nearer = dist(p, hoop) < ll - 0.5;
    if (T.brain && (!canReadHelp(p,h) || !front && dist(p,h)>1.25 ||
        dist(p,h)>GM.K.t3hTake && !shooting(h))) return false;
    return dist(p, spot) <= 0.65 || front && nearer && dist(p, h) < GM.K.t3hTake || shooting(h) && dist(p, spot) < 1.2;
  }
  // 无掩护和换防时由原对位处理斜突。预判滑步只用于外线，能否追防由相对速度决定。
  function containDrive(d, h, allowHandle = false) {
    return T.brain && !G.needClear && T.marks.get(d) === h && !T.pick && !T.handoff && !T.show &&
      (!h.action || allowHandle && h.action.type === 'move' && h.action.kind !== 'uu' &&
        !h.action.kind?.startsWith('post')) && !h.post && !h.dribDead && !d.stun && d.screenSlow3 <= G.time;
  }
  function approachingScreen(h) {
    return T.pick || T.handoff || T.show || G.players.some(q=>q !== h && q.tm === h.tm && !q.off && dist(q,h)<5 &&
      (q.vx*(h.x-q.x) + q.vy*(h.y-q.y)) > 2*dist(q,h));
  }
  // 大脑领防只记已经结束的持球。外投按实际离手记，突破分球或丢球也能暴露突破偏好。
  // 同一持球至多一条。接球在篮下、清球、假投、原地运招都不算从外突破。
  function watchAttack(h) {
    const brain = T.brain, prev = brain.guardTouch;
    if (prev && (prev.h !== h || prev.at !== T.acquired || G.lastShot !== prev.before || G.needClear)) {
      const p = prev.h, shot = G.lastShot;
      const fired = shot && shot !== prev.before && !shot.dropped && shot.who === p.id;
      const outside = fired && (shot.zone === 'three' || shot.zone === 'mid' && shot.dist >= 3.5);
      const choice = outside ? -1 : prev.drove ? 1 : 0;
      if (choice && GM.K.aiLnOn) {
        // 每次试探只带来部分信心，最近几次转向能覆盖旧印象。
        const keep = GM.K.aiLnDecay ** 4;
        p.attackTrend = clamp(keep * (p.attackTrend || 0) + .4 * choice, -1, 1);
      }
      brain.guardTouch = null;
    }
    if (!h || G.needClear || !GM.K.aiLnOn) return;
    const depth = GM.distHoop(h);
    const touch = brain.guardTouch ||= { h, at:T.acquired, before:G.lastShot, start:depth, since:G.time };
    // 双方仍在调整跑位时，先看球员的实际运动。掩护人正冲着持球侧过来也不预先改变站距。
    if (h.action || h.speed > 2.6 || approachingScreen(h)) touch.since = G.time;
    if (h.post || h.action?.kind === 'uu' || h.action?.kind?.startsWith('post')) touch.low = true;
    if (!touch.low && touch.start >= 5.1 && depth <= 4.45 && touch.start-depth >= 1.75)
      touch.drove = true;
  }
  function doubleTeamActive(h) {
    return !!T.dbl && T.dbl.h === h && T.dbl.until > G.time && T.dbl.p.ctrl === 'cpu';
  }
  // 无球防守的扁三角。分别从当前视线量两条边的角度，近端对位不会被远处的球淹没。
  // 两人近乎在一条直线上时沿已打开的这侧观察，方向跨过 ±π 不会突然掉头。
  function wingLook(eye, p, h, mark, skill, wide) {
    const ball=yawGap(bearing(p,h)-eye.angle), man=yawGap(bearing(p,mark)-eye.angle);
    // 贴身触觉不等于看清身后的移动。
    if (Math.max(Math.abs(ball),Math.abs(man))>=wide) return null;
    const gap=ball-man, span=Math.abs(gap);
    const middle=eye.angle+(ball+man)*.5;
    if (span<.55) { eye.watch=null; return middle; }
    let w=eye.watch;
    if (!w || w.h!==h || w.mark!==mark)
      w=eye.watch={h,mark,next:G.time+.24+.24*(1-skill)+.06*dist(p,mark),side:0,until:0};
    // 空切先确认人，突破先确认球。两边都落位时才轮流复看。
    const motion=mark.speed>2 && mark.speed+.6>h.speed ? -1 : h.speed>1.9 ? 1 : 0;
    if ((motion && motion!==w.motion) || G.time>=w.next) {
      w.side=motion || (w.side ? -w.side : 1);
      w.until=G.time+.16+.07*(1-skill);
      w.next=w.until+.37+.25*(1-skill)+.18*(Math.PI-span);
    }
    w.motion=motion;
    const tilt=Math.min(.27, .24*(span-.55), Math.max(0,wide-span*.5-.09));
    return middle+(G.time<w.until ? Math.sign(gap)*tilt*w.side : 0);
  }
  // 半场防守在球和自己的人之间分配注意力。真人转头不触发电脑的防守任务。
  // 一旦扑向球，背后的对位只保留最后一次目测，不能从传球目标直接获得新坐标。
  function sampleHelp(h) {
    const brain=T.brain;
    if (!brain) return;
    if (G.needClear || T.board || !h && !T.pass || brain.readTeam!==G.off) {
      brain.guardEyes=[];
      brain.readTeam=G.off;
      if (G.needClear || T.board || !h && !T.pass) return;
    }
    const eyes=brain.guardEyes ||= [];
    for (const p of T.marks.keys()) {
      if (p.off) continue;
      const cpu=p.ctrl==='cpu', mark=markOf(p);
      if (!mark) continue;
      const skill=clamp(.45*p.tendency.read+.35*p.r.dcon+.2*p.tendency.vision,0,1);
      let eye=eyes[p.id];
      if (!eye || eye.player!==p || eye.ctrl!==p.ctrl || eye.at>G.time || G.time-eye.at>.2)
        eye=eyes[p.id]={player:p,ctrl:p.ctrl,angle:PH.headYaw(p),at:G.time,since:G.time,seen:[]};
      const dt=clamp(G.time-eye.at,0,.05);
      eye.at=G.time;
      const focus=T.cover?.helper===p || T.show?.d===p || T.dbl?.p===p;
      if (cpu && h && (focus || mark!==h && dist(p,h)<1.92 && dist(p,mark)>2.3)) {
        eye.help=h; eye.helpAt=G.time;
      }
      const angle=q=>Math.atan2(q.y-p.y,q.x-p.x);
      const diff=a=>Math.atan2(Math.sin(a),Math.cos(a));
      const wide=1.73+.64*skill;
      // 弱侧转头盯突破时，对身后的反切只保留上次看到的位置；贴到身边仍有触觉。
      const scan=cpu && mark!==h && h && dist(p,hoop)>3.4 && dist(p,h)>2.7 && !T.swap && !T.board && !T.pass && !T.show &&
        dist(h,hoop)<6.5 && (h.gather || h.vx*(hoop.x-h.x)+h.vy*(hoop.y-h.y)>7) &&
        Math.abs(diff(angle(h)-eye.angle))<1.35;
      if (scan) {
        eye.trackingBall=G.time;
        eye.watchedMark=mark;
      }
      const sees=q=>dist(p,q)<1.3 || Math.abs(diff(angle(q)-eye.angle))<
        (scan && q===mark ? 1.02+.72*skill : wide);
      const ball=h || G.ball;
      const moving=T.pass && T.pass.t>0;
      const ballSeen=sees(ball);
      eye.flight=moving && ballSeen;
      if (ballSeen) {
        eye.lastBall={x:ball.x,y:ball.y,at:G.time};
        eye.blindAt=null;
      } else eye.blindAt ??= G.time;
      for (const q of teams(G.off)) if (sees(q))
        eye.seen[q.id]={x:q.x,y:q.y,vx:q.vx,vy:q.vy,at:G.time};
      // 领防在同一次扫视里确认支援，不能用稍后转头后的角度补读。
      eye.support=cpu && (mark===h || h?.pose.showBall) ? teams(p.tm).filter(q=>q!==p && !q.off && sees(q)) : null;
      // 先看到出球，再识别球的去向。手递手、未离手的假动作不触发远端回追。
      const involved=eye.help && G.time-eye.helpAt<.4;
      if (involved && moving && T.pass?.from===eye.help && !T.pass.route?.handoff && eye.pass!==T.pass && !sees(mark)) {
        eye.pass=T.pass;
        eye.recover={at:G.time,from:eye.help,mark,home:eye.seen[mark.id],saw:0};
      }
      const r=eye.recover;
      eye.seek=null;
      if (r) {
        if (moving && ballSeen && !r.cue) r.cue=G.time;
        const age=G.time-r.at;
        // 先收住原来扑筐的脚步。看清球的运行方向后按个人反应和转头速度接续。
        const delay=.05+.12*(1-skill);
        const reacted=r.cue!=null && G.time-r.cue>=delay;
        const target=mark===r.from ? null : mark;
        if (target && sees(target) && (reacted || dist(p,target)<1.4)) r.saw+=dt;
        else r.saw=0;
        if (age>.54 || h===r.from || r.saw>.015+.045*(1-skill) || !target ||
            h && sees(h) && (h!==target || dist(p,h)<1.4) || T.pass && T.pass!==eye.pass) {
          eye.recover=null;eye.help=null;
        } else {
          // 传球没看清时向上次盯人位置搜索。看到移动的球只能沿已观察到的球路转身。
          const home=r.home && G.time-r.home.at<.85 ? r.home : null;
          const aim=reacted && ballSeen ? ball : home;
          if (aim && (reacted || age>.22)) eye.seek={x:aim.x,y:aim.y,search:true};
          else eye.seek={x:p.x+p.vx*.065,y:p.y+p.vy*.065,search:false};
        }
      }
      const aim=eye.seek?.search ? eye.seek : eye.lastBall;
      const assigned=T.swap && (T.swap.a===p || T.swap.b===p) ? p.opp : mark;
      const both=!focus && !scan && !eye.seek && h && assigned && assigned!==h
        ? wingLook(eye,p,h,assigned,skill,wide) : null;
      if (both==null) eye.watch=null;
      // 丢失球路后沿上次看到的方向扫视，转动速度只受本人观察能力影响。
      const turn=dt*(4.3+3.1*skill);
      // 背对球且正开肩时，先沿看得见的对位人一侧回头。直接取场心可能和转身方向相反。
      const anchor=!focus && !eye.seek && h && assigned && assigned!==h &&
        Math.abs(diff(angle(assigned)-eye.angle))<wide ? assigned : {x:0,y:7.5};
      const toward=both ?? (aim && (aim.at==null || G.time-aim.at<.12) ? angle(aim) : angle(anchor));
      // 快速转身时保留搜索方向，但本拍观察仍受肩颈限制。
      let goal=eye.goal ?? eye.angle;
      if (eye.blindAt!=null && G.time-eye.blindAt>.18+.12*(1-skill) && !eye.seek?.search) {
        // 转向场心仍未看到球时继续扫视，不能一直背对持球人。
        eye.sweep ??= diff(toward-goal)<0 ? -1 : 1;
        goal+=eye.sweep*turn;
      } else {
        eye.sweep=null;
        goal+=clamp(diff(toward-goal),-turn,turn);
      }
      eye.goal=goal;
      eye.angle=PH.Brain3.sight(PH.torsoYaw(p),goal);
    }
  }
  function canReadHelp(p,h) {
    const eye=T.brain?.guardEyes?.[p.id];
    return !eye || !eye.seek && (dist(p,h)<1.3 || G.time-(eye.seen[h.id]?.at ?? -1)<.09);
  }
  function defense(h) {
    if (T.brain) { T.brain.coverage = null; watchAttack(h); }
    if (T.defTeam !== 1 - G.off) matchups();
    sampleHelp(h);
    // 临时换防计时到点先记住仍在防球的人。是否能交回原对位，由同一次护筐判断负责。
    const returning = T.brain && h && T.swap?.h === h && G.time >= T.switchAt && T.swap.b;
    if (T.swap && (h !== T.swap.h || G.needClear || G.time >= T.switchAt)) T.swap = null;
    // 分球后扑防：球传出去那一下，离接球人明显更近的防守人去扑他，原来盯他的人换去盯那个人放掉的对手
    const P = T.pass;
    if (T.switchRule !== 'stay' && !h && P && !P.closed && P.t > 0 && GM.K.t3dClose > 0 && P.to.tm === G.off) {
      const def = [...T.marks.keys()], d0 = def.find(q => markOf(q) === P.to);
      const n = nearest(def.filter(q=>available(q) &&
        (!T.brain || T.brain.guardEyes[q.id]?.flight && canReadHelp(q,P.to))), P.to);
      // 延迟换人只影响盯防任务。球本身的拦截、碰撞和接稳照常结算。
      const ready=!T.brain || d0 && n && !T.brain.guardEyes[d0.id]?.seek;
      if (ready) P.closed=true;
      if (ready && d0 && n && n !== d0 && d0.ctrl === 'cpu' && dist(n, P.to) < 4 && dist(d0, P.to) - dist(n, P.to) > 1.2 / GM.K.t3dClose) {
        const marks = T.screenMarks.size || managerPlan() ? T.screenMarks : T.marks;
        marks.set(d0, markOf(n)); marks.set(n, P.to); T.swap = null;
      }
    }
    restoreMarks();
    const previous = T.cover;
    T.cover = null;
    if (!h || G.needClear) { T.show = null; return; }
    // 真人点名包夹已经占用协防人，不再同时派一人换防。
    if (T.brain && doubleTeamActive(h)) {
      T.show = null;
      return;
    }
    const d = [...T.marks.keys()].find((p) => p.opp === h);
    if (!d) return;
    if (screenDefense(h, d)) return;
    const K = GM.K, dx = hoop.x - h.x, dy = hoop.y - h.y, lane = Math.hypot(dx, dy) || 1;
    const ahead = ((d.x - h.x) * dx + (d.y - h.y) * dy) / lane;
    const attack = (h.vx * dx + h.vy * dy) / lane;
    // 平行也算被突破：防守人已不在持球人和篮筐之间、持球人又在加速冲框
    const sideGap = Math.abs((d.x - h.x) * dy - (d.y - h.y) * dx) / lane;
    const clearLane = attack > K.t3hAtk && ahead < K.t3hLevel + 0.7 && sideGap > 1.1;
    const beaten = d.stun > 0.15 || ahead < -0.5 || dist(d, h) > 2.7 && ahead < 1 || ahead < K.t3hLevel && attack > K.t3hAtk || clearLane;
    if (!beaten && !T.brain?.defend) return;
    // 正在起跳封盖的补防人仍算可用人选，否则他一跳就被换成远端的队友，轮转全乱
    const help = [...T.marks.keys()].filter((p) => p !== d && (available(p) || previous?.h === h && previous.helper === p));
    if (!help.length) return;
    // 按持球人自己的起跳距离（扣篮 / 上篮够得着的地方 + 两步）和冲框速度算还剩多久，补防人要在他收球前到位；
    // 只有全力冲框才提前轮转（慢跑位被晃也轮转等于送出一条跑道），慢的就近再补（跟原来一样）
    const fin = A.finPlan(h), gather = Math.max(fin.reach, K.layMax * K.layK) + K.stepN * fin.L;
    const policy = benchFor(1-h.tm)?.plan.defense;
    const reach = policy === 'arc' ? -0.85 : policy === 'rim' ? 0.9 : 0;
    const soon = attack > K.t3hAtk && lane < K.t3hMax && lane < gather + attack * K.t3hLead + reach;
    const rimRange = 3.25 + reach;
    const emergency = soon || attack > 0.45 && lane < 4.7 + reach || lane < rimRange || lane < K.t3hMax && shooting(h);
    const depth = Math.min(K.t3hRim, lane * 0.5);
    const spot = { x: hoop.x - dx / lane * depth, y: hoop.y - dy / lane * depth };
    if (T.brain?.defend) {
      // 并肩被过须叫协防，但原领防仍能追。掩护、手递手的交接走原有规则。
      const shoulder = (ahead >= -.5 || dist(d,h)<1.55 && ahead>-.9 && sideGap>.6) &&
        attack > K.t3hAtk && containDrive(d, h, true);
      const prior = previous || (returning && lane < rimRange && dist(returning,h) <= K.t3hTake ?
        { h, helper:returning, took:true, trail:false } : null);
      // 贴防跨过启动协防的边界时，防球者还在内侧就继续交接，不重启协防。
      const atRim = lane < rimRange || prior?.h === h && prior.took && dist(prior.helper,hoop) < rimRange;
      T.brain.coverage = T.brain.defend(h, d, prior, beaten, emergency, spot, shoulder, atRim);
      if (T.cover || !beaten || emergency) return;
    } else if (emergency) {
      // Cut off the rim before accounting for the helper's original assignment.
      const closest = nearest(help, spot);
      const helper = previous?.h === h && help.includes(previous.helper) && dist(previous.helper, spot) < dist(closest, spot) + 0.6 ? previous.helper : closest;
      const free = teams(G.off).filter((p) => p !== h).sort((a, b) => threat(b) - threat(a));
      const next = help.find((p) => p !== helper);
      T.cover = { h, helper, spot, next, took: previous?.h === h && previous.helper === helper && previous.took };
      if (next) { next.opp = free[0]; d.opp = free[1]; }
      else d.opp = helper.opp;
      helper.opp = h;
      return;
    }
    if (T.switchRule === 'stay') return; // 仍允许上面的护筐补防，危险解除后 restoreMarks 自动回位。
    const closer = nearest(help.filter(p=>canReadHelp(p,h)), h);
    if (closer && G.time >= T.switchAt && dist(closer, h) + 1.1 - closer.tendency.help * 0.55 < dist(d, h) &&
      dist(closer, h) < 3 && (!T.pick || T.pick.phase === 'roll')) swapMarks(d, closer);
  }
  function resetPossession() {
    T.brain?.reset();
    T.guardFrames.length = 0;
    T.guardPads.length = 0;
    T.lastExchange = null;
    clearPick(); clearDishes();
    T.manualRoll = T.pass = T.request = T.passQueue = T.lastPass = T.missedPass = null;
    T.handoff = T.giveGo = T.shootCall = T.dbl = T.shotBy = T.board = null;
    G.needClear = false; G.clearOk = G.clearPing = G.teamAsk = null; G.illId = -1;
  }
  // 跳球是中立球。接稳即进攻，不走洗球、发球轮次、换人和死球补体力。
  function tipLive(p, clock) {
    resetPossession();
    G.phase = 'live'; G.phaseT = 0; G.chk = G.banner = G.poss = null;
    G.off = p.tm; G.shotClock = clock;
    for (const q of G.players) {
      q.ib = q.buf = q.finQ = q.opp = q.passCatchT = q.catchT = q.b5in = q.m3 = null;
      q.cutUntil = q.screenSlow3 = q.jbuf = 0; q.screen3 = false;
      Object.assign(q.ai, { su:null, om:null, dm:null, ballRead:null, comboAt:-1, boardOut:false,
        cb:null, pickEdge:null, rx:null, stealPlan:null, jumpAt:-1 });
    }
    matchups();
    for (const [d, mark] of T.marks) { d.ai.hx = mark.x; d.ai.hy = mark.y; }
    A.pickup(p);
    T.nextPass = G.time; T.nextPick = G.time;
  }
  function check(team, message, opening = false) {
    resetPossession();
    if (T.manager && !opening) {
      const sub = T.manager.rotation?.check();
      const change = T.manager.coach?.counter();
      if (sub || change) T.manager.onAdjustment?.(sub,change);
    }
    const coach = benchFor(team);
    const off = teams(team), def = teams(1 - team);
    let h = off[T.checkNext[team]];
    if (opening) h = T.control?.tm === team ?
      off.reduce((a, b) => handle(b) > handle(a) ? b : a) : off.find((p) => p.ctrl !== 'cpu') || off[0];
    if (coach) h = off[coach.inbound(off.indexOf(h))];
    // 经理人由战术板决定接球人，对位的防守人发球。普通场的电脑代接不占下一人的轮次。
    T.checkNext[team] = (off.indexOf(h) + 1) % off.length;
    if (!T.manager && T.brain) h = T.brain.startGuard(h, off);
    G.phase = 'check'; G.phaseT = 0.9; G.off = team; G.shotClock = T.clock;
    const spots = checkSpots;
    for (let i = 0; i < 3; i++) for (const p of [off[i], def[i]]) {
      const d = p.tm !== team;
      Object.assign(p, { x: spots[i][0] * (d ? 0.9 : 1), y: spots[i][1] + (d ? GM.K.t3hChk : 0), z: 0, vx: 0, vy: 0, vz: 0, speed: 0,
        hasBall: p === h, action: null, stun: 0, knock: null, loadShift:null, post: false, stance: false, box: false, ib: null, finQ: null, recT: 0,
        face: d ? -Math.PI / 2 : Math.PI / 2, stam: Math.min(T.manager?.rotation?.cap(p) ?? 100, p.stam + 15), opp: null, cutUntil: 0, screen3: false, screenSlow3: 0, scrHit:null, scrImp:null, passCatchT: null, catchT: null, b5in: null });
      delete p.pose.weightShift;
      Object.assign(p.ai, { t: 0, hold: false, su: null, om: null, dm: null, ballRead:null, comboAt: -1, boardOut: false, cb: null, pickEdge: null });
    }
    T.acquired = G.time; T.nextPass = G.time + 1.4; T.nextPick = G.time + (coach?.plan.attack === 'pick' ? 1.25 : 2.5);
    // 先按阵容做对位，再把轮到的两人一起移到弧顶；同位置时也不会总让同一个防守人洗球。
    matchups();
    [h, ...off.filter((p) => p !== h)].forEach((p, i) => {
      [p.x, p.y] = spots[i];
      // 交换球时双方一同布阵。无投射的终结者由短角起步，接开球者和真人保留原位。
      if (i && T.manager && T.brain?.rimRunner(p)) { p.x = Math.sign(p.x)*3.55; p.y = 10.45; }
    });
    for (const [d, o] of T.marks) { d.x = o.x * 0.9; d.y = o.y + GM.K.t3hChk; }
    restoreMarks();
    const d = [...T.marks].find(([, o]) => o === h)?.[0] || def[0];
    G.ball = { x: h.x, y: h.y, z: 1, vx: 0, vy: 0, vz: 0, state: 'held', holder: h.id, spin: 0, shot: null, lastTouch: h.id, noPick: 0, dead: false, under: false, trail: null };
    if (T.control) takeControl(team === T.control.tm ? h : d);
    planModes(h);
    A.banner(message || '弧顶交换球', GM.TEAMS[team].name + '球权', GM.TEAMS[team].css, 0.9);
    A.checkBall(d, h);
  }
  function lost(by, text, receiving, sound = 'whistle') {
    if (by) { G.stats[by.id].tov++; learn(by, by.m3on, -GM.K.aiPlTurn); }
    A.sfx(sound);
    check(receiving == null ? 1 - G.off : receiving, text);
  }
  function freeThrowStart(p) {
    T.brain?.reset();
    T.manager?.signature?.onTrip(p,G.ft,A.rnd);
    clearPick(); clearDishes();
    T.pass = T.passQueue = T.request = T.lastPass = T.missedPass = T.handoff = T.giveGo = T.shootCall = T.dbl = T.manualRoll = T.board = T.cover = T.show = T.shotBy = null;
    G.teamAsk = G.defCall = G.poss = G.clearOk = G.clearPing = null;
    G.courtTalk = [null, null];
    if (T.control?.tm === p.tm) takeControl(p);
  }
  function freeThrowEnd(p, winner) {
    T.next = 1 - p.tm;
    T.board = null;
    if (winner >= 0) G.winner = winner;
  }
  function score(p, pts, kind, name, andOne, shot) {
    const tm = p.tm;
    G.score[tm] += pts;
    G.stats[p.id].pts = (G.stats[p.id].pts || 0) + pts; A.spop(p, 'pts', pts);
    // 空中补篮直接出手，不经 pickup，上一球的传球到前板为止。
    const pass = G.ball.shot?.pb ? null : T.lastPass, gain = GM.K.aiPlMake * pts / 2;
    learn(p, p.m3on, gain);
    const assisted = pass?.to === p && astOk(pass, p);
    if (assisted) {
      G.stats[pass.from.id].ast++; A.spop(pass.from, 'ast');
      learn(p, p.m3off, gain); learn(pass.from, pass.from.m3on, gain * 0.5);
    }
    const beat = T.replay && GM.replayFlow.enabled() && G.hlQ ? GM.replayFlow.makeBeat + 0.05 : 1;
    if (T.replay && !andOne) GM.replayFlow.madePlay(p, assisted ? pass : null, shot);
    T.lastPass = null;
    if (!andOne) {
      G.phase = 'dead'; G.phaseT = beat; T.next = 1 - tm;
      if (G.score[tm] >= G.target && G.score[tm] - G.score[1 - tm] >= 2) G.winner = tm;
    }
    if (!andOne && G.winner<0) T.manager?.onScore?.(tm,assisted);
    const title = andOne ? (pts === 3 ? '三加一' : '二加一') : /^空接/.test(name || '') ? name : pts === 3 ? '三分' : '两分';
    A.banner(title, p.arch.name + ' · ' + GM.TEAMS[tm].name + ' +' + pts, p.team.css, beat);
  }
  function moveBounce(p) {
    const L = T.lastPass;
    if (L?.to === p && p.hasBall) L.moveBounces = (L.moveBounces || 0) + 1;
  }
  // 接球到起手的总时限和实际背身护球时长分开算。收脚等待也占总时限。
  function astMark(L, p, dt = 0) {
    const a = p.action, move = a?.type === 'move' ? a.kind : null;
    if (p.post || a?.postOrigin || move?.startsWith('post')) L.post = true;
    if (p.post) L.postTime = (L.postTime || 0) + dt;
    if (a?.type === 'fake' || (move && move !== 'postface')) L.postBreak = true;

    // 假投或取消起手后仍在持球，下一次起手重新取时间和拍数。扣改上与离手后均沿用原快照。
    if (p.hasBall && !shooting(p)) {
      L.shotAt = null;
      return;
    }
    if (L.shotAt != null) return;
    L.shotAt = G.time;
    L.b = Math.floor((p.drib || 0) / Math.PI) + (L.moveBounces || 0);
    if (!L.post) return;

    // 低位零运球直接投篮（含勾手、翻身投篮）与篮下直接攻筐都可能来自最后一传。
    const d = GM.distHoop(p);
    const direct = a?.type === 'shot' ? !L.b && L.catchDist < 3.5 && d < 3.5 :
      (a?.type === 'layup' || a?.type === 'dunk') && L.catchDist < 2.7 && d < 2.7;
    L.rimFeed = direct && !L.postBreak && (L.postTime || 0) <= .3 + 1e-8 && G.time - L.at <= .8 + 1e-8;
  }
  function astOk(L, p) {
    astMark(L, p);
    return L.shotAt != null && L.shotAt - L.at <= tv('t3astT', 3) + 1e-8 &&
      L.b <= tv('t3astDrib', 3) && (!L.post || L.rimFeed);
  }
  function takeControl(p) {
    const c = T.control, prev = c.p;
    if (!p || p.off || p.tm !== c.tm || p === prev) return false;
    prev.ctrl = 'cpu'; prev.ring = false; prev.charge = false;
    p.ctrl = 'p1'; p.ring = true; p.ai.om = p.m3 = null;
    if (T.board) T.board.nextLook=0;
    // 已出手的球和已发起的战术继续，只清掉旧控制位的未执行输入。
    if (T.passQueue?.p === prev) T.passQueue = null;
    for (const q of [prev, p]) {
      delete T.k3[q.id]; delete T.prev[q.id]; delete T.screenPrev[q.id];
      if (T.padX) delete T.padX[q.id];
      delete T.guardPads[q.id];
      q.ib = q.buf = q.finQ = q.rsGesture = null; q.jbuf = 0;
      Object.assign(q.prev, { a1: false, a2: false, a3: false, any: false });
    }
    c.p = p;
    return true;
  }
  function switchDefense(down) {
    const c = T.control;
    if (!c || G.replay) return false;
    const pressed = down && !c.down;
    c.down = down;
    if (!pressed || G.off === c.tm || !['live', 'check'].includes(G.phase)) return false;
    const mates = teams(c.tm).filter((p) => !p.off);
    return takeControl(mates[(mates.indexOf(c.p) + 1) % mates.length]);
  }
  const inputSeat = (p) => T.control?.seat ?? p.id;
  function gotBall(p, change, wasShot) {
    const from = T.pass?.from, route = T.pass?.to === p ? T.pass.route : null;
    clearAlley(T.pass);
    if (change && wasShot && T.shotBy && T.shotBy.tm !== p.tm) learn(T.shotBy, T.shotBy.m3on, -GM.K.aiPlMiss);
    T.shotBy = null;
    if (T.pass?.to !== p) { p.b5in = null; p.catchT = null; }
    if (T.missedPass && p.tm !== T.missedPass.tm) G.stats[T.missedPass.id].tov++;
    T.missedPass = null;
    T.acquired = G.time; T.pass = null; T.lastPass = null;
    if (change) {
      T.brain?.reset();
      T.lastExchange = null;
      clearPick(); matchups(); T.handoff = T.giveGo = T.shootCall = T.dbl = null;
      if (wasShot && G.needClear) {
        const mate = nearest(teams(p.tm).filter(q => q !== p && !q.off && !q.stun), p);
        if (mate) A.courtTalk('clearBall', mate, p);
      }
    }
    if (T.control) {
      if (p.tm === T.control.tm) takeControl(p);
      else if (change) takeControl(nearest(teams(T.control.tm).filter(q => !q.off), p));
    }
    p.ai.hold = false; p.ai.cb = null; p.ai.comboAt = -1; p.ai.su = null; p.ai.ballRead = null; p.ai.pickEdge = null;
    p.ai.boardOut = !!(change && wasShot && G.needClear);
    p.ai.boardLanes = p.ai.boardOut ? T.board?.lanes : null;
    p.ai.lift3 = route?.clear ? { spot: route.spot, until: G.time + 0.65 } : null;
    p.rebBoxHeld = !!(wasShot && p.ctrl !== 'cpu' && T.inputs[p.id]?.k3?.LT);
    if (change || from?.tm === p.tm || !p.m3?.on) planModes(p, change ? null : from && from.tm === p.tm ? from : null);
    if (p.ctrl !== 'cpu') { const input = T.inputs && T.inputs[p.id]; if (input) Object.assign(p.prev, { a1: input.a1, a2: input.a2, a3: input.a3 }); }
    if (wasShot && p.ctrl !== 'cpu') p.prev.a1 = p.prev.a2 = true;
  }
  function start(o, manager = null) {
    // 战术对象只由本地经理人入口单独传入。房间、通常比赛和录像配置不能启用。
    T.manager = !o.teamControl && o.slots.every(s => s.role === 'cpu') ? manager : null;
    // 经理人战术与电脑决策分开。三对三默认大脑，独立加载原版引擎的工具也能运行。
    const brain = o.brain === undefined ? !!PH.Brain3 : o.brain === true;
    T.brain = brain ? PH.Brain3.create({
      G, T, A, GM, go, meetInput, send, airOutlet, bt, plant, canScreen, screenHit, clearPick, pressJumpShot, jumperDelay,
      benchFor, guardRead, readCut, offBallDrop, canTakeBall, canReadHelp, shortSpots, passFlight, groundWindup, handoffAim, passPoint, alleyArc, alleyLead, alleyEndZ, playerCall, pickHandler,
      postMixWeights, postMixStep
    }) : null;
    const teamControl = o.teamControl === true && !!o.slots[o.local];
    const players = o.slots.map((s, i) => {
      const tm = i < 3 ? 0 : 1, human = teamControl ? i === o.local : s.role !== 'cpu' && s.role !== 'waiting';
      const p = A.makePlayer(i, s.arch, human ? 'p1' : 'cpu', GM.TEAMS[tm]);
      p.tm = tm; p.ring = !T.manager && i === o.local;
      p.tendency = A.passTend(p);
      p.nextCut = 1 + i % 3; return p;
    });
    GM.applyTeamKits(players);
    const local = players[o.local], control = teamControl ? { p: local, tm: local.tm, seat: o.local, down: false } : null;
    // 按开赛席位判定音效视角。换控、托管时 ctrl 会变，纯观战没有主队。
    const seat = o.local == null ? players[o.slots.findIndex(s => s.role === 'p1')] : local;
    T.localTeam = seat && seat.ctrl !== 'cpu' ? seat.tm : null;
    T.screenVoice = null;
    T.callAt = null; // 新对局从零计时，上一场的要球冷却不能盖住本场的第一次呼应。
    Object.assign(T, { on: true, control, session: {}, steps:{count:0, last:-Infinity}, replay: o.replay !== false, pass: null, board: null, cnt: {}, m3n: {}, clock: o.clock == null ? 24 : o.clock, next: 0, checkNext: [0, 0], prev: {}, screenPrev: {}, k3: {}, inputs: {}, request: null, guardFrames:[], guardPads:[] });
    G.jumpRef = null;
    T.jump = T.manager && PH.managerJump ? PH.managerJump(tipLive) : null;
    A.begin(players, { half: true, clock: T.clock, target: o.target || 21, diff: o.diff, hooks: {
      jump: T.jump, pickup: gotBall, moveBounce, passRecovery: (p) => T.missedPass && T.missedPass.tm !== p.tm, score, freeThrowStart, freeThrowEnd,
      foulCall:ft=>T.manager?.onFoul?.(G.players[ft.id].tm,!!ft.coachTechnical),
      turnover: (to, msg, offender, sound) => lost(offender || G.players[G.ball.lastTouch], msg, G.players[to]?.tm, sound),
      oob: (id) => {
        const last = G.players[id];
        // 投失或盖出界都按末次触球决定发球方。抢板前无人重新控制球，不追加失误。
        lost(G.ball.passTip || G.ball.wasShot ? null : last, '球出界', 1 - (last?.tm ?? G.off));
      }
    } });
    // 残局从给定比分开球；这两队此前的得分不属于本场六人的技术统计。
    if (Array.isArray(o.opening) && o.opening.length === 2 && o.opening.every(n => Number.isInteger(n) && n >= 0 && n < G.target)) G.score = o.opening.slice();
    for (const st of G.stats) st.ast = 0;
    T.manager?.rotation?.start();
    T.manager?.coach?.reset();
    G.fb = o.fb || 'simple'; G.travel = o.travel !== false; G.fouls = o.fouls !== false;
    G.focus = { cx: 0, cy: -10.5 };
    if (T.jump && !Array.isArray(o.opening)) {
      T.marks = new Map(); T.pick = T.screenMarks = T.lastPass = T.missedPass = T.shotBy = null;
      T.jump.open();
    } else check(0, '开球', true);
    if (PH.TAPE) PH.TAPE.start(G, o.local);
  }
  function stop() { if (T.jump) PH.audio?.stopHeld?.(); G.jumpRef = null; T.jump = T.brain = T.manager = null; if (T.on) { clearPick(); clearDishes(); G.teamAsk = G.defCall = null; T.on = false; T.pass = T.control = null; A.end(); } }
  function go(p, tx, ty, sprint, contactRun) {
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy), o = A.zeroInp();
    if (d > 0.14) {
      o.mx = dx / Math.max(d, 0.7); o.my = dy / Math.max(d, 0.7); o.sprint = !!sprint && d > 1.3;
      if (contactRun) o.contactRun = contactRun;
    }
    return o;
  }
  // 用剩余时间分配步幅。只给摇杆输入，转身、加减速、碰撞和实际能否够到球由引擎处理。
  function meetInput(p,spot,left) {
    const o=A.zeroInp(), dx=spot.x-p.x, dy=spot.y-p.y, d=Math.hypot(dx,dy);
    if (d<.06 || left<=0) return o;
    const pace=(4.2+1.7*p.r.spd)*GM.CFG.speedMul, need=d/Math.max(.04,left);
    o.sprint=need>pace;
    const gain=Math.min(1,need/(pace*(o.sprint?GM.K.sprintSp:1)))/d;
    o.mx=dx*gain; o.my=dy*gain; o.contactRun='cut';
    return o;
  }
  const gap = (p) => dist(nearest(teams(1 - p.tm), p), p);
  // 控球分：用于全队模式的第一球，以及电脑在外线转交给擅长组织的队友。
  const handle = (p) => 0.7 * p.r.hnd + 0.3 * p.tendency.pass;
  function openDrive(p, f, low) {
    if (p.action || p.stun || p.z > 0.05 || p.post || p.dribDead || G.needClear || p.stam <= GM.ST.act ||
        f.back && !canFinish(p, f, 'back') || T.clock && G.shotClock <= 2.2) return null;
    const K = GM.K, outside = arc(p.x, p.y);
    const front = { x:p.x + f.h.x * Math.min(1.65, f.d), y:p.y + f.h.y * Math.min(1.65, f.d) };
    if (f.d <= 2.7 && (f.lay || f.dunk) && p.cd <= 0 && !p.prev.a2 &&
        (low?.mismatch && f.d <= K.t3oRim || laneRoom(p, p, front, 0.22) >= 0.76)) {
      // 还在近抛距离、脚下没有向前的速度，先迈出一步，下一拍再读护框。
      return { ...go(p, front.x, front.y, true), a2:f.d <= K.t3oRim || f.fv > 2.6 };
    }
    if (p.gather) return null;
    // 变向收招时可能还在横移。防守人已落到侧后方，就先给一步转向篮筐，不要求此刻已经朝筐跑快。
    const recent = p.lastMove && p.lastMove !== 'stepback' && p.mvEndT >= p.gotT && G.time - p.mvEndT <= K.cbWin + K.t3oDriveLead;
    if (outside && !recent) return null;
    const mark = recent && defOf(p), beat = recent && (T.cover?.h === p || mark && (mark.stun > K.ai_cb_beatS ||
      (mark.x - p.x) * f.h.x + (mark.y - p.y) * f.h.y < K.ai_cb_beatF * dist(p, mark)));
    const downhill = f.fv > 2.6 && f.fv >= p.speed * 0.65;
    if (!(f.inside || f.back) || !beat && (outside || !downhill)) return null;
    const reach = K.stepN * f.L + Math.max(f.inside ? f.reach : 0, K.layMax * K.layK);
    const lead = beat ? f.L + Math.max(f.fv, K.runV) * K.t3oDriveLead : f.fv * K.t3oDriveLead;
    if (f.d > reach + lead || rimCutOff(p, f)) return null;
    // 还差一步就继续向筐跑，每帧重读补防；到这个球员真正能收球的位置才按终结键。
    const o = A.zeroInp(); o.mx = f.h.x; o.my = f.h.y; o.sprint = true;
    if (driveGather(f) && p.cd <= 0 && !p.prev.a2) o.a2 = true;
    return o;
  }
  // 接球时还在切入，速度可能比持球突破慢。只给出当下的攻筐机会，选中后和突破、借挡共用 openFinish。
  function cutFinish(p, f) {
    if (!f.inside || f.d > 4.5 || p.gather || p.prev.a2 || p.cd > 0 || p.stam <= GM.ST.act ||
        Math.max(p.r.dunk, p.r.lay) <= .73 || rimCutOff(p, f)) return null;
    // 接到低位喂球或横向外弹，不等于正在顺下。
    if (f.fv < p.speed * .65 || f.fv < 1.5 && !(p.cutUntil > G.time && f.fv > 0)) return null;
    const o = go(p, hoop.x, hoop.y, true);
    o.a2 = (f.lay || f.dunk) && (f.d <= 2.7 || f.fv > 2.5);
    return {kind:'finish', value:1.42, o, drive:true, reason:'接到切入球，沿空路直取篮筐'};
  }
  // 收球前的最后一次运球。能在防守收拢前进入抛投距离才推进，下一拍照常重读传球、起跳与封堵。
  function approachPaint(p, f, guard) {
    const K = GM.K, run = Math.max(K.runV, f.fv), reach = f.d - K.floMax;
    if (reach <= 0 || reach > run * K.t3oDriveLead || !guard || p.dribDead || p.gather || p.stam <= GM.ST.act) return;
    const preference = floatFit(p.r) * A.finishTend(p).floater;
    if (!preference) return;
    const end = { fx:p.x, fy:p.y, x:p.x + f.h.x * reach, y:p.y + f.h.y * reach, T:reach / run };
    if (!clearSteps(p,[end])) return;
    const room = Math.hypot(guard.x + guard.vx * end.T - end.x, guard.y + guard.vy * end.T - end.y);
    if (room < K.bdR + .35) return;
    return {kind:'move', spot:hoop, fast:true, value:.32 + .88 * clamp(preference / 3, 0, 1),
      reason:'护框人退守，运到抛投距离再看'};
  }
  function paintOptions(p, f, S, add, jumper, readOutlet) {
    const K = GM.K, { d, fv } = f, r = p.r, dead = p.dribDead;
    if (!f.inside || d <= K.t3oRim || d > Math.max(K.floMax + Math.max(fv,K.runV) * K.t3oDriveLead, K.t3oPull) || p.post || p.cd > 0 || p.prev.a1 || p.prev.a2 ||
        p.stam <= GM.ST.act || !dead && G.time - p.gotT < .18) return;
    // 变向收招时还在横移，急停跳投沿用原有刹车脚步，不按朝筐速度硬接上篮。
    if (!dead && d > 2.7 && d <= K.t3oPull && r.mid >= .80 && fv < 1.5 && p.speed > 1.5 && p.lastMove &&
        p.lastMove !== 'stepback' && p.mvEndT >= p.gotT && G.time - p.mvEndT < K.t3oDriveLead &&
        gap(p) >= K.t3hTake && teams(1-p.tm).every(q => {
          if (A.contestInfo(p,q,'shot').c >= K.aiOpenC + .16) return false;
          // 仍在扑来的人可能赶在出手前形成重干扰。只影响横移补选，照常比较其他机会。
          const {t,dx,dy} = closeoutPoint(p,q,Math.max(0,K.t3oCSLead-q.stun));
          return !t || A.contestInfo(p,q,'shot',dx,dy).c < .65;
        })) {
      add({kind:'shot', value:1.06, reason:'横移拉开间距，急停短跳投'});
    }
    const read = readRim(p, f), {running, planted, guard} = read;
    if (!guard && !dead) return;
    if ((!jumper || running && p.catchDribbled) && d > K.floMax && !pickEdge(p) && !T.pick) {
      const step = approachPaint(p, f, guard);
      if (step) add(step);
    }
    if (!running && !planted || d > K.floMax) return;
    // 停球和突破被堵都能提前出球。跳过仍在掩护、线路危险和接球就会被贴住的队友。
    if (A.passRecoveryReady(p) && (!T.clock || G.shotClock > 2.2)) {
      for (const q of passMates(p)) {
        if (q.stun || q.action || q.screen3 || q.z > .1 || gapSoon(q) < K.t3JpOpen || passRisk(p,q)) continue;
        const pass = dist(p,q) > 8 ? 'skip' : 'chest';
        const read = readOutlet(q,pass,true);
        if (read === BLOCKED || !dead && (read !== SCORING || emptyReturn(p,q))) continue;
        add({kind:'pass', to:q, pass, planned:true, kick:true, value:(dead ? 1.32 : 1.14) + .16*look(q,.15),
          reason:dead ? '收球后传给安全接应点' : '护框人堵路，分给空位'});
      }
    }
    // 跳投和脚步在同一个选择中竞争。传球仍交给外层战术决策，不被选招顺序抢走。
    const pick = guardedFinish(p, f, S, read, jumper);
    if (!pick) return;
    if (pick.v === 'pull') {
      add(jumper || {kind:'shot', value:dead ? .55 : 1.03 + .08*r.mid,
        reason:dead ? '收球后原地跳投' : '护框人留在篮下，急停短跳投'});
      return true;
    }
    const reason = { floater:running ? '提前一步，行进间抛投' : '收住脚步，原地高抛',
      euro:'防守重心已偏，欧洲步绕开', hop:'侧面有落点，双脚跳步', spin:'防守压向一肩，转身护球' };
    add({kind:'finish', value:1.08 + .05*A.layQ(r, pick.v),
      o:{...A.zeroInp(), a2:true, finishPick:pick}, reason:reason[pick.v]});
    return true;
  }
  // 电脑空中分球：上篮 / 扣篮起跳后面前有人封堵（一人补防或被包夹）、又有空位队友，按传球能力概率把球分出去。
  // 每多来一个封堵人重新判断一次；传球能力低的很少这么做，传出去也更容易偏、更容易被断（见 send 的 air）
  // 同一持球人的同一接应窗口只观察一次。地面、收球和起跳共用，路线安全仍逐帧检查。
  function passWindow(p, q, clear = false, open = false) {
    const S = p.ai.ballRead, t = p.tendency;
    const windows = S.windows ||= [];
    let w = windows[q.id];
    const fresh = !w || w.clear !== clear || G.time - w.last > .45;
    if (fresh) w = windows[q.id] = { clear, sight:A.rnd(), choice:A.rnd() };
    // 抢板落地时常背对场内。转过身或接近目标后用同一次观察的样本重估，不逐帧重抽。
    if (fresh || clear && p.ai.boardOut && !w.seen) {
      const turn = Math.atan2(q.y-p.y,q.x-p.x) - p.face;
      const blind = (1-Math.cos(turn)) * .5, long = clamp((dist(p,q)-4)/5,0,1);
      // 正面、无遮挡的短传容易发现。收球转身找弱侧和横跨半场更考验视野。
      const obvious = clear ? open && blind<.25 : gap(q)>3 && dist(p,q)<7;
      const difficulty = (clear ? .08 : .18) + .36*blind + .22*long;
      w.seen = w.sight < 1-(1-t.vision)*difficulty*(obvious ? .55 : 1);
    }
    w.last = G.time;
    return w;
  }
  function seesKick(p,q) {
    const w = passWindow(p,q);
    return w.seen && w.choice < .35 + .64*p.tendency.passIQ;
  }
  // 只校验接应资格。传线由大脑用自己的观察判断，不能再按全场真实站位否决一次。
  function airOutlet(p, id) {
    const q = G.players[id];
    return !!q && !q.off && !q.stun && q.z < .1 && !q.action && !q.screen3 && !cornerReturn(p,q);
  }
  // 旧版三人场继续使用自己的持球决策。
  function airDish(p) {
    const a = p.action, K = GM.K;
    if (a.type !== 'layup' && a.type !== 'dunk' || a.alley || a.airBody?.blocking || G.needClear || PH.AirPass.timing(p) !== 1) return false;
    const f = A.finPlan(p);
    // 收球步仍可合法分球。只在补防已经封路、外面能接投时提前读，单人跟防沿用起跳后的判断。
    if (a.inSteps && (a.postUnder || a.v === 'floater')) return false;
    if (a.inSteps && a.entryGuard == null) {
      // 收球前已经看过站在路上的人。只为新收进来的协防改变第一步，起跳后仍按实际封堵重读。
      a.entryGuard = teams(1-p.tm).reduce((mask,d) => !d.off && d.stun<=.15 && dist(p,d)<3.3 &&
        cutsOffRim(p,d,f) ? mask | (1 << d.id) : mask, 0);
      return false;
    }
    const threats = teams(1 - p.tm).filter(q => !q.off && q.stun <= .15 &&
      dist(q,p) < K.t3DblR && cutsOffRim(p,q,f));
    // 传球有转身送臂时间。仅补防人正在封路时提前读，尚未贴身的两人不能算作包夹。
    const early = a.inSteps && driveKick(p,f,true,null);
    if (a.inSteps && !early) return false;
    const help = threats.length || (early ? 1 : 0);
    // 抛投和篮下脚步本来就用来避开单个护框人。第二人封上来才重新考虑空中分球。
    if ((a.postUnder || a.v === 'floater') && help < 2) return false;
    // 单防能扛住就继续终结。先不消费判断次数，晚到的协防仍能触发出球。
    if (help === 1 && f.d <= K.t3oRim) {
      const low = postMatchup(p,f);
      // 顶开第一人不能替补防人判错位。护框人正面封住时仍由原有视野、倾向和传球窗口决定。
      const guard = threats[0];
      if (low.mismatch && (!guard || low.mark === guard && a.thruId == null)) return false;
    }
    // 每多来一个封堵人重判一次；封堵人起跳盖帽那一下再给一次机会
    const jump = !a.jpB && threats.some((q) => q.action?.type === 'block');
    if (!help || help <= (a.jpRead || 0) && !jump) return false;
    a.jpN = Math.max(help, a.jpN || 0);
    // 只在真有空位的队友里挑：线路干净、没被贴住，站在三分线外 / 篮下，或者被彻底放空
    const best = early ? passRead(p,early.to) : passMates(p).filter(q => !q.stun && !q.action && !q.screen3).map(q => passRead(p,q))
      .filter((r) => !r.risk && r.width >= K.t3JpOpen && (arc(r.p.x, r.p.y) || GM.distHoop(r.p) < 3 || r.width > K.t3JpOpen + 0.7))
      // 单防时看接稳后有没有机会。封盖已经起跳可转给无人接管的接应点，双人封堵保留脱困出口。
      .filter(r => {
        if (help >= 2) return true;
        const read = outletRead(p,r.p,dist(p,r.p)>8 ? 'skip' : 'chest',null,true,{air:true});
        return read === SCORING || read === SWING && jump && gapSoon(r.p) >= K.t3hTake;
      })
      .filter(r => passWindow(p,r.p).seen)
      .reduce((m, r) => !m || r.value > m.value ? r : m, null);
    if (!best) {
      // 已用抛投或上下步避让时沿用原判断，不在出手最后一刻重复找人。
      if (a.postUnder || a.v === 'floater') a.jpRead = Math.max(a.jpRead || 0, help);
      return false;
    }
    // 真有接应点才消费这次判断，不能在射手尚未跑到位时用掉，也不能每帧重掷。
    a.jpRead = Math.max(a.jpRead || 0, help); if (jump) a.jpB = true;
    const to = best.p;
    const t = p.tendency, hm = mOf(p);
    // 大脑已经按当帧视野筛过接应人。一次收球只抽一次，不消耗对抗和投篮的随机数。
    const choice = passWindow(p,to).choice;
    const skill = clamp((t.passIQ - .45) / .28, .06, 1.5) * (1 + .25 * bt(p, 'bailout') + .15 * bt(p, 'dimer'));
    const open = clamp((best.width - 1) / 1.5, 0.5, 1.2) * (arc(to.x, to.y) ? 0.55 + 0.6 * to.r.three : 1);
    const chance = (help >= 2 ? K.t3JpP2 : K.t3JpP1) * skill * open * (jump ? 0.7 : 1) * (hm === 'lone' ? 0.75 : hm === 'org' ? 1.25 : 1);
    // 徽章和大空位可提高出球意愿，但不能令不同决策能力的球员一起饱和。
    const limit = .14 + .84*t.passIQ + (help>=2 ? .38*(1-t.passIQ) : 0);
    return choice < Math.min(chance, limit) && send(p, to, dist(p, to) > 8 ? 'skip' : 'chest');
  }
  const doubled = (p, frontOnly=false, lead=0) => teams(1-p.tm).filter(q => !q.off && q.stun<=.15 && q.z<.3 &&
    (dist(q,p)<GM.K.t3DblR || lead>0 && Math.hypot(q.x+q.vx*lead-p.x,q.y+q.vy*lead-p.y)<GM.K.t3DblR) &&
    (!frontOnly || (q.x-p.x)*(hoop.x-p.x)+(q.y-p.y)*(hoop.y-p.y)>0)).length>=2;
  // 3V3 电脑进攻模式：每回合按能力、球员类型、持球个性、徽章给持球人抽一个持球模式、给无球队友各抽一个无球模式；
  // 模式只决定这回合想怎么打（先传还是先单、去哪站、跑不跑、挡不挡），投传运突的成败仍走和玩家同一套公式
  const ON_M = ['lone', 'org', 'pnr', 'three', 'rim', 'post'], OFF_M = ['spot', 'move', 'cut', 'screen', 'seal'];
  const M_NAME = { lone: '独狼', org: '组织', pnr: '挡拆', three: '三分猎手', rim: '冲框', post: '背打', spot: '定点射手', move: '无球跑位', cut: '空切', screen: '掩护手', seal: '内线要位' };
  const M_K = { lone: 't3mLone', org: 't3mOrg', pnr: 't3mPnr', three: 't3mThree', rim: 't3mRim', post: 't3mPost', spot: 't3mSpot', move: 't3mMove', cut: 't3mCut', screen: 't3mScr', seal: 't3mSeal' };
  const STY_M = { chain: { lone: 1.4, three: 1.2, org: 0.85 }, simple: { org: 1.4, lone: 0.6 }, post: { post: 1.4, lone: 0.5 }, slash: { rim: 1.7, lone: 1.1, three: 0.7 }, pull: { lone: 1.3, three: 1.2, rim: 0.8 } };
  const TEAM_M = { lone: { spot: 1.6, move: 1.2, cut: 0.6, screen: 0.3, seal: 0.5 }, org: { cut: 1.6, move: 1.4, seal: 1.1 }, pnr: { screen: 2.6, spot: 1.3, seal: 0.5 },
    three: { screen: 1.5, move: 1.2 }, rim: { spot: 1.7, cut: 0.8, screen: 0.5, seal: 0.4 }, post: { spot: 1.4, cut: 1.4, screen: 0.4, seal: 0.15 } };
  function bt(p, b) {
    const t = PH.B5 && GM.BADGES[b]?.five ? (PH.B5.dry ? 0 : PH.B5.tier(p, b)) : GM.btier(p, b);
    return [0, 0.7, 0.85, 1, 1.25][t] || 0;
  }
  const mOf = (p) => p && p.m3 ? p.m3.m : null;
  const defOf = (p) => teams(1 - p.tm).find((q) => q.opp === p) || p.opp;
  function modeBase(p, on) {
    const r = p.r, t = p.tendency, pt = GM.ptOf(p), big = /中锋|大前/.test(p.arch.pos || ''), fin = Math.max(r.lay, r.dunk), sty = STY_M[GM.styOf(p)] || {};
    const is = (...ids) => ids.includes(pt) ? 1 : 0;
    const W = on ? {
      lone: 2.4 * r.hnd ** 3 * Math.max(0.1, 1.5 - t.pass) * (1 + 0.35 * bt(p, 'ankle') + 0.2 * bt(p, 'tight') + 0.2 * bt(p, 'stepper')) * (1 + 0.5 * is('creator')),
      org: 2.2 * t.pass ** 2 * (0.6 + 0.6 * t.vision) * (1 + 0.35 * bt(p, 'dimer') + 0.25 * bt(p, 'needle') + 0.2 * bt(p, 'postpm')) * (1 + 0.7 * is('playmaker', 'pointC') + (big ? clamp((t.pass - 0.8) * 8, 0, 1.2) : 0)),
      pnr: 1.1 * (0.5 * r.hnd + 0.5 * t.pass) ** 2 * (big ? 0.35 : 1) * (1 + 0.3 * is('playmaker', 'creator')),
      three: 2.4 * r.three ** 4 * (1 + 0.35 * bt(p, 'limitless') + 0.25 * bt(p, 'pullup') + 0.15 * bt(p, 'stepper')) * (1 + 0.6 * is('sniper', 'stretch')),
      rim: 1.8 * fin ** 3 * (0.5 * r.spd + 0.5 * r.str) * (1 + 0.3 * bt(p, 'poster') + 0.25 * bt(p, 'acrobat') + 0.2 * bt(p, 'launch')) * (1 + 0.6 * is('slasher', 'rim', 'lob')),
      post: 2.2 * (r.post || 0) ** 2 * r.str * (big ? 1.2 : 0.35) * (1 + 0.35 * bt(p, 'dream') + 0.3 * bt(p, 'bully') + 0.15 * bt(p, 'postpm')) * (1 + 0.7 * is('post', 'pointC'))
    } : {
      spot: 1.4 * r.three ** 3 * (1.3 - 0.5 * t.move) * (1 + 0.35 * bt(p, 'cs') + 0.2 * bt(p, 'deadeye')) * (1 + 0.4 * is('sniper', 'threeD', 'stretch')),
      move: 1.8 * r.three ** 3 * t.move ** 1.5 * (1 + 0.3 * bt(p, 'cs') + 0.25 * bt(p, 'motor') + 0.2 * bt(p, 'quick')) * (1 + 0.5 * is('sniper')),
      cut: 1.5 * fin ** 2 * r.spd * (0.4 + 0.6 * t.move) * (1 + 0.3 * bt(p, 'acrobat') + 0.2 * bt(p, 'launch')) * (1 + 0.5 * is('slasher', 'lob', 'rim')),
      screen: 1.2 * (0.6 * r.str + 0.4 * t.move) ** 2 * (big ? 1.3 : 0.5) * (1 + 0.4 * bt(p, 'brick')) * (1 + 0.5 * is('pointC', 'stretch', 'lob', 'rim')),
      seal: 1.6 * Math.max(r.post || 0, r.oreb || 0) ** 2 * r.str * (big ? 1.2 : 0.3) * (1 + 0.3 * bt(p, 'chaser') + 0.25 * bt(p, 'boxout') + 0.2 * bt(p, 'dream')) * (1 + 0.5 * is('post', 'glass', 'rim'))
    };
    if (!on && shooter(p)) { W.spot *= 1.5; W.cut *= 0.15; W.seal *= 0.45; }
    for (const k in W) W[k] *= (sty[k] || 1) * GM.K[M_K[k]];
    return W;
  }
  function modeCtx(p, W) {   // 局面：对位错位、进攻时间、比分、上一回合被包夹
    const c = GM.K.t3mCtx, d = defOf(p), r = p.r, f = (k, v) => { if (W[k] != null) W[k] *= Math.pow(clamp(v, 0.3, 3), c); };
    if (d && d.r) {
      const size = Math.exp(3 * (p.h - d.h)) * (1 + r.str - d.r.str);
      f('lone', 1 + 2 * ((r.hnd + r.spd) / 2 - (d.r.def + (d.r.lat || d.r.spd)) / 2)); f('rim', 1 + 2 * (r.spd - (d.r.lat || d.r.spd)));
      f('post', size); f('seal', size);
    }
    if (T.clock && G.shotClock < 6) { f('lone', 1.5); f('three', 1.3); f('rim', 1.2); f('org', 0.7); f('pnr', 0.5); f('cut', 0.7); f('screen', 0.5); }
    const behind = G.score[1 - p.tm] - G.score[p.tm];
    if (behind >= 3) { f('three', 1 + 0.1 * behind); f('move', 1 + 0.07 * behind); f('spot', 1 + 0.07 * behind); }
    if (p.m3dbl) { f('lone', Math.pow(0.6, p.m3dbl)); f('org', Math.pow(1.3, p.m3dbl)); }
  }
  function setMode(p, on, team) {
    const K = GM.K, L = p.m3L || (p.m3L = {}), W = modeBase(p, on);
    modeCtx(p, W);
    const role=benchFor(p.tm)?.modes(p, on, W);
    if (role) for (const k of Object.keys(W)) if (k!==role) delete W[k];
    for (const k in W) {
      L[k] = (L[k] || 0) * K.aiPlDecay;
      W[k] *= clamp(Math.exp(K.t3mLearn * L[k]), 0.4, 2.5) * Math.pow(team && team[k] || 1, K.t3mTeam);
      if (!on && k !== 'spot' && k !== 'move' && teams(p.tm).some((q) => q !== p && q.m3 && !q.m3.on && q.m3.m === k)) W[k] *= 0.15;   // 两个无球队友不抢同一个活（都去挡 / 都去切 / 都去低位）
    }
    const keys = Object.keys(W), w = keys.map((k) => Math.pow(Math.max(0.001, W[k]), 1 / Math.max(0.1, K.t3mTemp))), sum = w.reduce((a, b) => a + b, 0);
    let x = A.rnd() * sum, m = keys[keys.length - 1];
    for (let i = 0; i < keys.length; i++) { x -= w[i]; if (x < 0) { m = keys[i]; break; } }
    const P = {}; keys.forEach((k, i) => { P[k] = w[i] / sum; });
    p.m3 = { m, on, P, at: G.time, corner: A.rnd() < 0.35 + 0.5 * p.r.three - 0.3 * p.tendency.move, leg: 0, legAt: 0 };
    if (on) { p.m3on = m; p.m3dbl = (p.m3dbl || 0) * 0.5; } else p.m3off = m;
    T.m3n[m] = (T.m3n[m] || 0) + 1;
    return m;
  }
  // 暂停只重排接下来要做的事，保留已启动的动作和本次持球的进展。
  function refreshManagerOffense() {
    if (T.brain) return;  // 大脑在下一次自主判断读取最新战术。
    if (!T.on || G.replay || !T.manager || G.phase!=='live' && G.phase!=='check') return;
    const coach=benchFor(G.off);
    if (!coach || !changedOffense(coach.plan)) return;
    // 洗球途中球还在防守人手里；在途传球则让接球时的 planModes 重排三人。
    const h=G.phase==='check' ? teams(G.off).find(q=>q.m3?.on) : holder();
    if (!h || h.tm!==G.off) return;
    const S=h.ai.ballRead;
    if (S?.cut) { S.cut.q.cutUntil=0; S.cut=null; }
    if (T.pick && !T.pick.hit && !T.pick.handoff && T.pick.phase==='approach') clearPick();
    planModes(h);
  }
  // 低位刚在落位时先留出进攻空间；进攻被堵后允许改打其他配合。
  function settingPost(h) {
    return h && benchFor(h.tm)?.plan.attack==='paint' && !G.needClear && GM.distHoop(h)>4.4 &&
      !h.post && !T.pick && !T.handoff && (!T.clock || G.shotClock>3.4) &&
      G.time-T.acquired<2.6 && passMates(h).some(q=>!q.off && mOf(q)==='seal');
  }
  const changedOffense=plan=>T.offense?.attack!==plan?.attack || T.offense?.core!==plan?.core;
  function planModes(h, from) {   // 新回合或新战术重排三人；同战术下的传球只重排接球人和传球人
    if (T.brain || !h || !T.m3n) return;
    const plan=benchFor(h.tm)?.plan;
    if (changedOffense(plan)) from=null;
    T.offense=plan && {attack:plan.attack,core:plan.core};
    const mates = teams(h.tm).filter((p) => p !== h);
    if (!from) for (const p of mates) p.m3 = null;
    for (const p of teams(1 - h.tm)) p.m3 = null;
    const hm = h.ctrl === 'cpu' ? setMode(h, true) : (h.m3 = null);
    for (const p of mates) {
      if (p.ctrl !== 'cpu') { p.m3 = null; continue; }
      if (from && p !== from && p.m3 && !p.m3.on) continue;
      const team = { ...TEAM_M[hm] };
      team.cut = (team.cut || 1) * (0.62 + 0.56 * (0.55 * h.tendency.pass + 0.45 * h.tendency.vision));
      if (p === from && from.m3on === 'org') { team.cut = (team.cut || 1) * 1.8; team.move = (team.move || 1) * 1.4; }   // 组织者传完多半接着切或换位
      p.m3 = null; setMode(p, false, team);
      if (p === from && mOf(p) === 'cut') {
        p.nextCut = 0;
        // 传切时趁交接球直接反切。弱侧已有切入者、篮下拥堵或需要清球时沿用原跑位。
        if (benchFor(h.tm)?.plan.attack === 'cut' && !G.needClear && !T.pick && !shooter(p) &&
            GM.distHoop(h) > 4.6 && GM.distHoop(p) > 4 && segDist(h,p,hoop) > 2 &&
            mates.every(q => q === p || q.cutUntil <= G.time && GM.distHoop(q) > 3) &&
            laneRoom(p,p,hoop,0.3) > 0.7) {
          p.cutUntil = G.time + 1.45;
          p.nextCut = G.time + 2.8;
        }
      }
    }
  }
  function learn(p, k, v) { if (p && k && T.m3n) { const L = p.m3L || (p.m3L = {}); L[k] = (L[k] || 0) + v; } }
  function orgReact(p) {
    const t = p.tendency;
    return clamp(GM.K.t3mReact * (1.5 - 0.5 * t.pass - 0.5 * t.vision) * (1 - 0.15 * bt(p, 'dimer') - 0.1 * bt(p, 'needle')), 0.05, 1);
  }
  // 无球点位：两个底角、两个侧翼、弧顶两侧、弧顶、两个肘区。无球人按「在这个点投得怎么样 × 到了有多空 × 球传不传得到」打分选点，
  // 再扣掉离队友太近、挡住持球人突破路线、跑过去太远；已经选中的点有加分，免得来回换
  const SPOTS = [[-7, 12], [7, 12], [-5.9, 7.2], [5.9, 7.2], [-3.4, 5.9], [3.4, 5.9], [0, 5.3], [-2.6, 8.6], [2.6, 8.6]].map(([x, y], i) => ({ x, y, i }));
  // 看前两步，而不只看终点。身后的追防不用来否决整条路。
  function laneRoom(p, a, b, lead, ignore) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const first = { x: a.x + dx * Math.min(0.5, 0.6 / d), y: a.y + dy * Math.min(0.5, 0.6 / d) };
    let room = 3;
    for (const q of teams(1 - p.tm)) {
      if (q === ignore || q.off || q.stun > Math.max(0.15, lead)) continue;
      const ahead = t => ({ x: q.x + q.vx * t, y: q.y + q.vy * t });
      for (const q1 of [q, ahead(lead)]) {
        if ((q1.x - a.x) * dx + (q1.y - a.y) * dy < 0) continue;
        room = Math.min(room, segDist(q1, first, b));
      }
    }
    return room;
  }
  const atCorner = p => Math.abs(p.x) > 5.45 && p.y > 9.5;
  // 射手先在射程内等分球，留在三分线外。使用固定点以保留原有的停留、换位和提前量判断。
  const ARC_SPOTS = SPOTS.map(s => {
    const d = GM.distHoop(s);
    if (d<=7.18) return s;
    const scale=7.18/d;
    return {x:s.x*scale,y:hoop.y+(s.y-hoop.y)*scale,i:s.i};
  });
  const sameCorner = (a, b) => atCorner(a) && atCorner(b) && a.x * b.x > 0;
  function liftSpot(p, passer) {
    const K = GM.K, lead = K.t3oDriveLead * (0.65 + 0.55 * p.tendency.iq);
    let best, top = -Infinity;
    for (const s of SPOTS.slice(2, 7)) {  // 出线和重组找翼侧 / 弧顶，底角留给接应投篮
      let v = 1.3 * laneRoom(p, p, s, lead) - 0.33 * dist(p, s);
      for (const mate of teams(p.tm)) if (mate !== p && mate !== passer && !mate.off) {
        v -= 0.75 * Math.max(0, 2.4 - dist(mate, s));
      }
      if (passer && passRisk(passer, s)) v -= 0.65;
      if (v > top) { top = v; best = s; }
    }
    return best;
  }
  function liftInput(p) {
    let L = p.ai.lift3;
    if (!L || G.time >= L.until) {
      L = p.ai.lift3 = { spot: liftSpot(p), until: G.time + Math.max(0.45, 2 * orgReact(p)) };
    }
    return go(p, L.spot.x, L.spot.y, true);
  }
  // 同一底角的回传不能因为对方刚接球、原对位恰好没恢复就被反复评成新机会。
  function cornerReturn(from, to) {
    const L = T.lastPass;
    return from.ctrl === 'cpu' && L?.to === from && L.from === to && G.time - L.at < 1.7 && sameCorner(from, to) &&
      !(arc(to.x, to.y) && gapSoon(to) >= GM.K.t3oCSGap + 0.55 && look(to, 0.1) > look(from, 0.2) + 0.42);
  }
  // 接球后短时间内，只有新跑位、明显出手机会或被夹才值得把球传回原人。
  function emptyReturn(p, to) {
    const L = T.lastPass, K = GM.K;
    if (p.ctrl !== 'cpu' || L?.to !== p || L.from !== to || G.time - L.at >= 1.35 || G.needClear || p.dribDead || doubled(p) ||
        gap(p) < 1.2 && (Math.abs(p.x) > 7.1 || p.y > 13.6 || p.y < 0.4)) return false;
    const open = gapSoon(to), moved = L.fromSpot && dist(to, L.fromSpot) > 1.15;
    const cut = moved && GM.distHoop(to) < 2.7 && open >= K.t3JpOpen;
    return !cut && !(scoringOutlet(to) && look(to, 0.15) > look(p, 0.28) + 0.25 &&
      (moved || open >= K.t3oCSQuickGap));
  }
  // 防板第一传。站稳的空位留在原点，向弧线外弹的人沿自己的方向接球。
  // 无球跑位、预计落点、实际送球共用此路线，最终仍须持球人在场上实际出线。
  function boardRoute(p,q) {
    // 摘板人还在空中时就要看追防。沿弧移动只改变接应位置，传球仍须通过落点、传线和清球检查。
    const outside=arc(q.x,q.y), lane=p.ai.boardLanes?.[q.id];
    if (T.brain && q.ctrl==='cpu' && (lane || outside && shooter(q)) && G.time-T.acquired<1.65) {
      if (outside) {
        let look=q.ai.boardLook;
        if (look?.since!==T.acquired || G.time>=look.until) {
          // 长传时身侧的追兵可能先于球到达。只在有人回扑时扩大沿弧寻找空位的距离。
          const soon=gapSoon(q);
          const closing=dist(p,q)>6 && soon<4 && soon<gap(q)-.35;
          const spot=soon<3 || closing || passRisk(p,q) ? freeBoardWing(p,q) : null;
          look=q.ai.boardLook={since:T.acquired,until:G.time+(spot?.46:.14),spot};
        }
        if (look.spot && dist(q,look.spot)>.2) return {spot:look.spot,clear:true};
      } else if (gap({...lane,tm:q.tm})>1.45 && laneRoom(q,q,lane,.2)>.8) return {spot:lane,clear:true};
    }
    if (outside && gap(q)>1.35) return {spot:{x:q.x,y:q.y}};
    const d = GM.distHoop(q), radius = 7.05;
    if (d>3 && (q.y<hoop.y || Math.abs(q.x)>3)) {
      const spot = {x:q.x*radius/d, y:clamp(hoop.y+(q.y-hoop.y)*radius/d,.5,13.3)};
      if (arc(spot.x,spot.y) && dist(p,spot)>2.2 && laneRoom(q,q,spot,.2)>.8)
        return {spot,clear:true};
    }
    return {spot:liftSpot(q,p),clear:true};
  }
  const clearSpeed = q => 4.2 + 1.7*q.r.spd;
  // 防板后外线站稳却被近身人挡住。只挪一步创造角度，出球仍须下一拍通过完整传线检查。
  function outletStep(p,q,d) {
    const plan=p.ai.ballRead.boardStep;
    if (plan && (plan.to!==q || plan.until<G.time || dist(p,plan.step)<.27)) return null;
    const ux=(q.x-p.x)/d, uy=(q.y-p.y)/d;
    if (!plan && (q.speed>3.5 || ux*Math.cos(p.face)+uy*Math.sin(p.face)<.1)) return null;
    const foes=teams(1-p.tm).filter(g=>!g.off && !g.stun);
    let line=Infinity;
    for (const g of foes) {
      const along=(g.x-p.x)*ux+(g.y-p.y)*uy;
      if (along>.3 && along<2.1) line=Math.min(line,segDist(g,p,q));
    }
    if (line>1.35) return null;
    const clearStep = foot => laneRoom(p,p,foot,.18)>.82 && passMates(p).every(m=>segDist(m,p,foot)>=1.05);
    if (plan) return clearStep(plan.step) ? plan : null;
    let best,top=-Infinity;
    for (const side of [-1,1]) {
      const foot={x:p.x-uy*side*1.75+ux*.28,y:Math.min(13.65,p.y+ux*side*1.75+uy*.28)};
      if (Math.abs(foot.x)>7.1 || !clearStep(foot)) continue;
      const space=Math.min(...foes.map(g=>segDist({x:g.x+.18*g.vx,y:g.y+.18*g.vy},foot,q)));
      if (space<1 || space<line+.25) continue;
      const score=space+.08*((foot.x-p.x)*p.vx+(foot.y-p.y)*p.vy);
      if (score>top) {best=foot;top=score;}
    }
    if (!best) return null;
    // 让射手沿同侧弧线打开传线。侧翼被占或要穿过队友时保留原跑位。
    const angle=Math.atan2(q.x,hoop.y-q.y);
    const sign=Math.sign((best.x-p.x)*Math.cos(angle)+(best.y-p.y)*Math.sin(angle));
    const a=clamp(angle+sign*.31,-1.56,1.56);
    const spot={x:clamp(7.25*Math.sin(a),-7,7),y:hoop.y-7.25*Math.cos(a)};
    const wing=dist(q,spot)<2.7 && dist(q,spot)>1 && gap({...spot,tm:q.tm})>3 &&
      laneRoom(q,q,spot,.25)>1.5 && passMates(q).every(m=>dist(m,spot)>2.6 && segDist(m,q,spot)>1) ? spot : null;
    return {kind:'clear',value:.8+.1*q.r.three,step:best,wing,to:q,until:G.time+.38,reason:'横移让出防板第一传的角度'};
  }
  function clearReceiver(p) {
    const board = p.ai.boardOut;
    if (!A.passRecoveryReady(p) || (board ? G.time-T.acquired<.45*orgReact(p) :
        G.time <= T.nextPass || G.time-T.acquired<=.35)) return null;
    let best, top=-Infinity, angle;
    const escape = p.dribDead || lastLook() || gap(p)<1.2;
    for (const q of passMates(p)) {
      const d = dist(p,q), outside=arc(q.x,q.y), kind=board && d>8?'skip':'chest';
      if (q.stun || q.action || d >= (board ? 10.8 : 8)) continue;
      if (!outside && !(board && q.ctrl==='cpu')) continue;
      const room = gapSoon(q);
      if (outside && room<=1.35) continue;
      const read = outletRead(p,q,kind,null,true);
      if (read===BLOCKED) {
        if (board && T.brain && outside && !p.dribDead && !p.stun && !p.post && !lastLook() && !p.action &&
            q.ctrl==='cpu' && q.r.three>=.72 && !q.screen3 && room>=GM.K.t3oCSGap+.65 &&
            d>3.5 && G.time-T.acquired<1.65 && GM.distHoop(p)<4.6) {
          const step=outletStep(p,q,d);
          if (step && (!angle || step.value>angle.value)) angle=step;
        }
        continue;
      }
      // 落地后优先传出直接得分机会。长传和高速横传给普通接应点要多留一步空间。
      if (board && read===SWING && !p.dribDead &&
          (p.rebLandEnd>G.time || room<1.65 && (d>6 || p.speed>4.2 && d>3.2))) continue;
      const shot = read===SCORING && q.ctrl==='cpu' && q.r.three>=.72 && (!outside || room>=GM.K.t3oCSGap);
      if (!escape && q.ctrl==='cpu' && q.r.three>=.72) {
        const open = board && shot && outside && room>=GM.K.t3oCSGap+.65;
        const w = passWindow(p,q,true,open);
        if (!w.seen || w.choice >= (open ? .84 + .15*p.tendency.passIQ : .6 + .39*p.tendency.passIQ)) continue;
      }
      if (!shot && !escape && atCorner(q) && !board) continue;
      const visible = (q.x-p.x)*Math.cos(p.face)+(q.y-p.y)*Math.sin(p.face) > -.15*d;
      const value = (shot ? 3 : T.brain && visible ? .35*T.brain.lead(q) : 0) - .07*d + (board ? .18*Math.min(4,room) + q.r.three + (outside ? .32 : 0) : 0);
      if (value>top) {
        top=value;
        best={kind:'pass',value:1,to:q,pass:kind,reason:outside?'交给已在线外的队友':'提前给到正在出线的队友'};
      }
    }
    return best || angle;
  }
  function spotScore(p, s, a, mate) {
    const K = GM.K, own = defOf(p), foes = teams(1 - p.tm).filter((q) => !q.off && q !== own);   // 自己的防守人会跟过来，空不空看其他防守人
    const open = clamp((foes.reduce((m, q) => Math.min(m, dist(q, s)), 9) - 1) / 1.5, 0, 1);
    const cut = foes.some((q) => dist(q, a) > 0.8 && segDist(q, a, s) < 0.7);
    let v = (arc(s.x, s.y) ? 1.4 * p.r.three : 1.05 * p.r.mid) * (0.55 + 0.45 * open) * (cut ? 0.7 : 1) - 0.04 * dist(p, s);
    const exit = T.pick?.phase === 'roll' && T.pick.s === mate && T.pick.spot;
    const ms = exit || (mate && (mate.o3 && G.time - mate.o3.seen < 0.3 ? mate.o3.spot : mate));
    if (ms && K.t3oSpace > 0) v -= 2 * clamp(1 - dist(ms, s) / K.t3oSpace, 0, 1);
    if (K.t3oSpace > 0) v -= 1.2 * clamp(1 - dist(a, s) / (0.8 * K.t3oSpace), 0, 1);
    if (K.t3oLane > 0 && a.hasBall && GM.distHoop(a) > 1.5) v -= clamp(1 - segDist(s, a, hoop) / K.t3oLane, 0, 1);
    return v;
  }
  function spotGo(p, a, mates, opt) {
    const K = GM.K;
    if (!(K.t3oSpot > 0) || !a) return null;
    const S = p.o3 || (p.o3 = { spot: null, at: 0, seen: -9 });
    // 到了点上还被贴着：等一会儿（跑位意识越高越短）就离开这个点，换一个去甩开防守人
    if (S.spot && dist(p, S.spot) < 0.8 && gap(p) < 1.5) {
      if (S.tightAt == null) S.tightAt = G.time;
      else if (G.time - S.tightAt > (1.8 - p.tendency.move) * (opt && opt.busy ? 0.6 : 1)) { S.leave = S.spot; S.at = 0; S.tightAt = null; }
    } else S.tightAt = null;
    if (!S.spot || G.time >= S.at) {
      const mate = mates.find((q) => q !== p && q !== a);
      let best = null, top = -Infinity;
      for (const s of (benchFor(p.tm) && p.r.three>=RANGE_READ_THREE ? ARC_SPOTS : SPOTS)) {
        const side = s.i < 2 ? 'corner' : s.i < 4 ? 'wing' : '';
        const v = spotScore(p, s, a, mate) + (S.spot === s ? K.t3oStay : 0) + (opt && opt.like === side ? 0.15 : 0) - (S.leave === s ? 1 : 0) -
          (opt && opt.weak && (s.x * opt.weak < 0 || s.i > 6) ? 1 : 0);   // 单打清空：只去弱侧的线外点
        if (v > top) { top = v; best = s; }
      }
      // 换点后至少待 1 秒；没换就按跑位意识隔 0.3 ~ 0.8 秒再看一次
      S.at = G.time + (S.spot !== best ? 1 : lerp(0.8, 0.3, clamp(p.tendency.move, 0, 1)));
      S.spot = best;
    }
    S.seen = G.time;
    return go(p, S.spot.x, S.spot.y, dist(p, S.spot) > 2.5);
  }
  // 0.4 秒后身边还有多空：防守人正往回扑的不算空
  const gapSoon = (q) => teams(1 - q.tm).reduce((m, d) => d.off ? m : Math.min(m, dist(d, q), Math.hypot(d.x + d.vx * 0.4 - q.x - q.vx * 0.4, d.y + d.vy * 0.4 - q.y - q.vy * 0.4)), 9);
  const lastLook = () => T.clock > 0 && G.shotClock <= 1.4;
  function shotRange(p) {
    const K = GM.K, skill = clamp((p.r.three - 0.55) / 0.4, 0, 1);
    const hot = GM.hcMod(p) > 0 || p.tkOn > 0 && p.tkT === 'shoot' || p.arch.skill?.id === 'curry' && p.sk.ready;
    const late = T.clock ? clamp((K.aiClk - G.shotClock) / Math.max(0.1, K.aiClk - 1.4), 0, 1) : 0;
    return lerp(6.75, A.deepStart(p), skill) + K.aiDeepTol + K.t3oRangeFlex * skill * ((hot ? 1 : 0) + late);
  }
  function popShot(p, spot = p) {
    const d = GM.distHoop(spot);
    if (arc(spot.x, spot.y)) return p.r.three >= 0.70 && d <= shotRange(p);
    return p.r.mid >= 0.77 && d >= 2.9 && d <= 5.6;
  }
  // 现在出手大概值多少分：位置和能力定基础，再乘空位程度（lo = 被贴住时的保底：持球人还能自己创造，保底高一些）。持球人拿它比「自己打」和「传给队友」
  function look(q, lo) {
    const d = GM.distHoop(q), three = arc(q.x, q.y);
    const value = three ? 3 * Math.max(0, 0.04 + 0.32 * q.r.three - GM.K.smDeepK * Math.max(0, d - A.deepStart(q))) :
      d < 2.7 ? 2 * (0.4 + 0.3 * Math.max(q.r.lay, q.r.dunk)) : 2 * (0.2 + 0.28 * q.r.mid);
    return value * clamp((gapSoon(q) - 0.8) / 1.4, lo, 1);
  }
  // 统一计算防守人相对出手点的最近位置。急停时仍带四分之一的横移动量。
  function closeoutPoint(p,d,lead,travel=0) {
    const x = d.x + d.vx*travel - p.x, y = d.y + d.vy*travel - p.y;
    const vx = d.vx - .25*p.vx, vy = d.vy - .25*p.vy, v2 = vx*vx + vy*vy;
    const t = v2 ? clamp(-(x*vx+y*vy)/v2,0,lead) : 0;
    return {x,y,t,dx:x+vx*t,dy:y+vy*t};
  }
  // 起跳点会停下。逐个看对位和补防：现在、以及出手前沿扑防路线离这个点最近的一刻，都用投篮本身的干扰公式。
  function jumpWindow(p, { risk, offDribble, pop, early, arrival = 0, horizon = GM.K.t3oCSLead, threeFloor = 0.72, midFloor = 0.74, space = 0, wide = false, kickOut = false, airborne } = {}) {
    const K = GM.K, three = arc(p.x, p.y), r = three ? p.r.three : p.r.mid, dh = GM.distHoop(p);
    if (pop ? !popShot(p) : r < (three ? threeFloor : midFloor) - (risk || wide ? 0.04 : 0) || three && dh > shotRange(p)) return false;
    // 已为接球刹住的外弹人能更快起手；所有防守人仍用实机的封盖和干扰判断。
    const lead = horizon * (pop ? 0.72 : 1);
    const shotRoom = early ? K.t3oShotRoom : 0;
    const need = K.t3oCSGap + (0.85 - r) * 0.6 - (pop ? 0.42 : risk ? 0.48 : 0.64 * shotRoom);
    const maxC = K.aiOpenC + (risk ? 0.16 : Math.min(0.18, 0.24 * shotRoom));
    for (const d of G.players) {
      if (d.tm === p.tm || d.off || d.stun > arrival + lead) continue;
      // 假投后横跨时，已跳起的人不能像落地站稳的人那样立刻横追。其他防守仍照常预判。
      if (d===airborne && d.action?.type==='block' && d.z>.08 && A.airTimeLeft(d)>=lead*.5) {
        const time=A.airTravel(Math.min(.35,A.airTimeLeft(d)));
        const {dx,dy}=closeoutPoint(p,d,time);
        if (Math.hypot(dx,dy)>1.14) continue;
      }
      // 电脑从内线全速轮转到接球人身前会收步进入防守滑步。不要把冲刺速度直线外推到出手。
      // 只在已经接稳的大空位使用，近身、起跳和真人扑防仍保留原来的预测。
      let travel = lead;
      if (kickOut && d.ctrl === 'cpu' && !d.action && d.speed > K.footSlide && dist(p,d) >= K.t3oCSQuickGap) {
        const slide = K.footSlide * (.56 + .44 * (d.r.lat ?? d.r.def));
        const brake = Math.min(lead, (d.speed - slide) / K.footBrake);
        travel = brake * (1 - .5 * K.footBrake * brake / d.speed) + (lead - brake) * slide / d.speed;
      }
      const {x,y,t,dx,dy} = closeoutPoint(p,d,travel,Math.max(0,arrival-d.stun));
      const dd = Math.hypot(dx,dy);
      // 站定的防守人看到起手还能上一步；已经在扑的时间不能再算一次，往反方向跑也来不及迈这步。
      const away = (dx * d.vx + dy * d.vy) / (dd || 1);
      const step = Math.max(0, travel - Math.max(t, d.stun - arrival)) * Math.max(0, 0.75 + 0.65 * d.r.spd - Math.max(0, away));
      const gap = Math.max(0, dd - step);
      if (gap > Math.max(need, GM.CFG.contestRange)) continue;
      const k = gap / (dd || 1), c = A.contestInfo(p, d, 'shot', dx * k, dy * k);
      // 晃开的人恢复平衡也要时间，只扣他丢掉的这一段距离；另一侧扑上来的协防照算。
      const beaten = offDribble ? Math.min(d.stun, K.t3oCSLead) * (2 + r) : 0;
      // 正面保留更多出手空间；侧后方的人只有能真正干扰起手时才封掉机会。
      const room = space * (c.zone === 'front' ? 0.45 : 1);
      if (gap < need - (c.zone === 'back' ? 0.55 : 0) - beaten - room || c.c > maxC ||
          t > 0 && A.contestInfo(p, d, 'shot', x, y).c > maxC) return false;
    }
    return true;
  }
  // 比较两侧突破的前三米：能否擦过第一人，协防是否已经站在第二步上。
  function catchLane(p, lead = 0, mark, closeout = false) {
    const h = hoop, dh = GM.distHoop(p) || 1, hx = (h.x - p.x) / dh, hy = (h.y - p.y) / dh;
    let best, helpRoom = 4;
    for (const side of [-1, 1]) {
      const end = { x: clamp(p.x + hx * 3 - hy * side * 1.65, -7, 7), y: clamp(p.y + hy * 3 + hx * side * 1.65, 0.7, 13.3) };
      let room = 4, help = 4;
      for (const d of G.players) if (!d.off && d.tm !== p.tm && d.stun < 0.3) {
        let clearance = (d.x - p.x) * hx + (d.y - p.y) * hy > 0 ? segDist(d, p, end) : 4;
        const farShoulder = closeout && d === mark && side * ((d.y - p.y) * hx - (d.x - p.x) * hy) < -0.5;
        // 扑得很急的人来不及横跨到另一侧；他的当前位置及其它补防依然要避开。
        const forecast = farShoulder ? Math.min(0.12, lead) : lead;
        if (forecast > d.stun) {
          const next = { x: d.x + d.vx * (forecast - d.stun), y: d.y + d.vy * (forecast - d.stun) };
          if ((next.x - p.x) * hx + (next.y - p.y) * hy > 0) clearance = Math.min(clearance, segDist(next, p, end));
        }
        room = Math.min(room, clearance);
        if (d !== mark) help = Math.min(help, clearance);
      }
      helpRoom = Math.min(helpRoom, help);
      if (!best || room > best.room || room === best.room && help > best.help) best = { ...end, room, help, side };
    }
    best.helpRoom = helpRoom;   // 两条路都堵住时，区分是一个对位人横在身前，还是另一条路也有人补
    return best;
  }
  function catchOutlet(p, L) {
    const K = GM.K;
    if (!(K.t3oPassEV > 0)) return null;
    const own = arc(p.x, p.y) ? p.r.three : p.r.mid;
    let best, value = 0.72 + 0.25 * (0.75 - p.tendency.pass) + 0.16 * clamp((Math.max(p.r.lay, p.r.dunk) - own) / 0.4, 0, 1);
    for (const q of G.players) {
      if (q === p || q.tm !== p.tm || q.off || q.stun || q.action || emptyReturn(p, q)) continue;
      const read = passRead(p, q), rim = GM.distHoop(q) < 2.7;
      if (read.risk || (rim ? gapSoon(q) < 1.6 : !jumpWindow(q))) continue;
      const v = K.t3oPassEV * look(q, 0.1) - 0.012 * dist(p, q) - (q === L.from ? 0.13 : 0);
      if (v > value) { value = v; best = q; }
    }
    return best;
  }
  const RANGE_READ_THREE = 0.68;
  // 接应人能在这个位置形成出手，才算突破创造的得分机会。退防、停球和主动要球仍可普通转移。
  function scoringOutlet(q) {
    const d = GM.distHoop(q), K = GM.K;
    if (d < 2.7) return gapSoon(q) >= K.t3JpOpen;
    const wide = K.t3oShotRoom > 0 && gap(q) >= K.t3oCSQuickGap && gapSoon(q) >= K.t3oCSGap;
    if (jumpWindow(q, { wide })) return true;
    // 外线射手只差一步进射程也能接应，但落脚点和这一步都必须空。
    if (!arc(q.x,q.y) || q.r.three < RANGE_READ_THREE || gapSoon(q) < K.t3oCSGap) return false;
    const limit = shotRange(q);
    if (d <= limit || d > limit + 1) return false;
    const scale = (limit - 0.14) / d, spot = { ...q, x:hoop.x+(q.x-hoop.x)*scale, y:hoop.y+(q.y-hoop.y)*scale, vx:0, vy:0 };
    return arc(spot.x,spot.y) && laneRoom(q,q,spot,K.t3oDriveLead) >= K.t3oDriveGap && jumpWindow(spot, { wide });
  }
  // 普通转移和挡拆共用同一套落点、扑防与第一步预测。挡拆仍只接受能直接进攻的机会。
  const BLOCKED = -1, SWING = 0, SCORING = 1;
  const rollingTo = (p, q) => T.pick?.phase === 'roll' && !T.pick.pop && T.pick.h === p && T.pick.s === q;
  function outletRead(p, q, kind, screener, kick, {air=false, seal=false} = {}) {
    // 顺下击地和空切按预计交球手位检查。传球人站在外围，不等于接球人也在外围。
    const pocket = !air && kind === 'bounce' && rollingTo(p,q) && q.ctrl === 'cpu';
    const cut = !air && !G.needClear && q.ctrl === 'cpu' && q.cutUntil > G.time && GM.distHoop(q)<5.5 &&
      (kind==='chest' || kind==='bounce') && (hoop.x-q.x)*q.vx + (hoop.y-q.y)*q.vy > GM.distHoop(q);
    const board = G.needClear && p.ai.boardOut && q.ctrl==='cpu';
    const moving = pocket || cut;
    if (q.action || q.screen3 || (!moving && !board && passRisk(p, q))) return BLOCKED;
    // 顺下人已接近篮下，不能按他会匀速跑过篮筐来绕过传球线上的防守人。
    if (pocket && T.pick.handoff && GM.distHoop(q)<2.5 && passRisk(p,q)) return BLOCKED;
    const K = GM.K, d = dist(p, q);
    const windup = air ? T.brain ? PH.AirPass.prep(p,q).windup : 0 : groundWindup(p.tendency.accuracy,kind,d);
    const flight = A.passTime(p, d, kind) / PASS_ROLE[kind].v;
    const arrival = Math.min(board ? 1 : .55, (moving || board ? Math.max(.2, flight) : flight) + windup);
    const route = receiveRoute(p, q, kind);
    const dx = route ? route.spot.x - q.x : q.vx, dy = route ? route.spot.y - q.y : q.vy;
    const ahead = arrival * (0.55 + 0.4 * p.tendency.vision);
    const lead = route ? Math.min(1, (board && route.clear ? clearSpeed(q) : q.speed) * ahead / (Math.hypot(dx,dy) || 1)) : Math.min(ahead, 0.4);
    const foot = Object.assign(Object.create(q), { x:clamp(q.x+dx*lead,-7.35,7.35), y:clamp(q.y+dy*lead,0.5,13.35), vx:0, vy:0 });
    if (board) {
      if (!arc(foot.x,foot.y) || passRisk(p,foot)) return BLOCKED;
      // 原传线仍被挡住时，接应人要先迈出实际的一步，不能按尚未跑出的空位送长传。
      if (T.brain && route.clear && arc(q.x,q.y) && passRisk(p,q) &&
          q.vx*dx+q.vy*dy < 1.6*dist(q,route.spot)) return BLOCKED;
      if (!arc(q.x,q.y) && (q.vx*dx+q.vy*dy < 1.6*dist(q,route.spot) || dist(q,foot)>q.speed*arrival+.25)) return BLOCKED;
    }
    const start = moving ? A.catchPt(Object.assign(Object.create(p), {face:Math.atan2(q.y-p.y,q.x-p.x)})) : p;
    const end = moving ? A.catchPt(foot) : foot;
    const ux = end.x-start.x, uy = end.y-start.y, length2 = ux*ux+uy*uy || 1;
    // 喂低位时，防守者可能从中间上提，在球离手之后截到球。卡在身后的人仍看接球点的身位。
    const delivery = seal && A.catchPt(Object.assign(Object.create(p), {face:Math.atan2(q.y-p.y,q.x-p.x)}));
    const hands = seal && A.catchPt(foot);
    let room = 9, bodies = 0;
    for (const g of teams(1-q.tm)) {
      if (g.off || g.stun > arrival + 0.12) continue;
      const u = clamp(((g.x-start.x)*ux + (g.y-start.y)*uy) / length2,0,1);
      const cross = Math.max(0,arrival*u + (moving || air ? windup*(1-u) : 0) - g.stun);
      // 击地仍要避开身体，伸手范围和实际截传共用。起点与预计擦身时都检查。
      // 清球时对手常贴在传球人身前。也检查前一米内的拦截，别漏掉长传起点。
      if (G.needClear && !g.stun && u>0 && u<.25 && dist(g,start)>.55 &&
          segDist(g,start,end)<(board ? .86 : .78)) return BLOCKED;
      // 收球后改传时，球先从夹缝中离手。沿用传线的全场碰撞检查，补上靠近离手点的伸手范围。
      if (air && kick && T.brain && !g.stun && u>0 && u<.34 && dist(g,start)>.5 &&
          segDist(g,start,end) < Math.max(.72,A.passReach(g,p,kind)*PASS_ROLE[kind].reach)) return BLOCKED;
      // 起跳扑向传球人的防守人按滞空轨迹检查整条传线，不再同时假定他能原地紧贴接应人。
      const committed = air && T.brain && g.z > .05 && A.airTimeLeft(g) > arrival &&
        g.vx*(p.x-g.x)+g.vy*(p.y-g.y) > dist(g,p);
      const radius = moving || committed ? Math.max(K.bdR/2 + PH.render.BALL_R, A.passReach(g,p,kind)) : .7;
      if (seal && g.stun<=windup && u>0 && u<1) {
        const t0 = Math.max(0,windup-g.stun), t1 = Math.max(0,arrival-g.stun);
        const launch = {x:delivery.x-g.vx*t0,y:delivery.y-g.vy*t0};
        const target = {x:hands.x-g.vx*t1,y:hands.y-g.vy*t1};
        // 领防在送臂期间仍会调整跑向，留出至多一步的横向余量。
        const closing = ((p.x-g.x)*g.vx+(p.y-g.y)*g.vy) / (dist(g,p)||1);
        const reach = Math.max(.7,A.passReach(g,p,kind)*PASS_ROLE[kind].reach) + clamp(closing*t0,0,.45);
        if (blocksPass(g,delivery,hands,reach) || blocksPass(g,launch,target,reach)) return BLOCKED;
      }
      // 外传时对快速横切球路的人计入送臂时间。接球人身边的追防另按到球时的间距判断。
      if (board && g.speed>2.2 && u>.15 && u<.83) {
        // 防守人冲进传球线会收步，不能按原速外推到远端，误判为已经穿过去。
        const step = Math.min(cross,.23);
        if (blocksPass({x:g.x+g.vx*step,y:g.y+g.vy*step},start,end,.86)) return BLOCKED;
      }
      if (cut || committed || board && g.speed>2.2 && dist(g,p)<d*.8) {
        // 转到防守人的相对坐标，检查从送臂结束到接球的整段飞行，包含横穿球路和身后追防。
        const t0 = Math.max(0,windup-g.stun), t1 = Math.max(0,arrival-g.stun);
        const launch = {x:start.x-g.vx*t0,y:start.y-g.vy*t0};
        const target = {x:end.x-g.vx*t1,y:end.y-g.vy*t1};
        if (blocksPass(g,launch,target,board ? Math.max(radius,.8) : radius)) return BLOCKED;
      } else if (pocket && !g.stun && blocksPass(g,start,end,radius) ||
          blocksPass({ x:g.x+g.vx*cross, y:g.y+g.vy*cross },start,end,radius)) return BLOCKED;
      const t = Math.max(0, arrival - g.stun);
      const x = g.x + g.vx*t - foot.x, y = g.y + g.vy*t - foot.y;
      room = Math.min(room, Math.hypot(x,y));
      // 低位已经卡住单防，贴在身后也能接球。绕前、夹击和飞行中补到身前都不能硬塞。
      if (seal && Math.min(dist(g,q),Math.hypot(x,y))<1.45) {
        const behind = Math.min((g.x-q.x)*ux+(g.y-q.y)*uy,x*ux+y*uy);
        if (++bodies>1 || behind < .12*Math.sqrt(length2)) return BLOCKED;
      }
      // 对位者在贴着接球人跑时，不把接球人的位移单独算成空位。
      const pullingAway = moving && (q.x-g.x)*(q.vx-g.vx) + (q.y-g.y)*(q.vy-g.vy) > 1.8 * dist(g,q);
      if (!pullingAway && !committed && g.opp === q && g.stun <= 0 && g.z < 0.16 && (g.x-q.x)*g.vx + (g.y-q.y)*g.vy < 1.8)
        room = Math.min(room, dist(g,q) + Math.hypot(g.vx-q.vx,g.vy-q.vy)*arrival*0.12);
    }
    const depth = GM.distHoop(foot), pop = screener === q && (route?.pop || popShot(q, foot));
    if (depth <= 3.05 && room >= Math.max(K.t3JpOpen, K.t3oDriveGap) &&
        laneRoom(q,foot,hoop,arrival) >= K.t3oDriveGap * 0.8) return SCORING;
    if (room >= K.t3oCSGap - (pop ? 0.42 : 0.12) && jumpWindow(foot, { pop, arrival })) return SCORING;
    // 突分接应人在往外跑，接稳时已经离开篮下。保留上面能直接终结和接投的机会，
    // 不用起跑点的空位、勉强中投或还要掉头的突破打断持球人的攻筐。
    if (kick && !air && !moving && !pop && !arc(foot.x,foot.y) && depth > GM.distHoop(q) + .35)
      return room < 1.25 ? BLOCKED : SWING;
    if (kick && benchFor(p.tm) && room>=1.95 && jumpWindow(foot,{risk:true,arrival})) return SCORING;
    if (kick && room >= K.t3oCSGap && scoringOutlet(q)) return SCORING;
    const finish = Math.max(q.r.lay,q.r.dunk);
    const downhill = pocket && depth < GM.distHoop(q) - .4;
    if (room >= (downhill ? Math.max(K.t3JpOpen,K.t3oDriveGap*.85) : K.t3oCSGap) && depth < 5.5 && finish >= 0.76 &&
        laneRoom(q,foot,hoop,arrival) >= (downhill ? K.t3oDriveGap*.8 : K.t3oDriveGap+.2)) return SCORING;
    if (seal) return SWING;
    // 停球时近处接应只需能护住球。跨场长传要给接球人身旁的防守留出追赶余量。
    const space=p.dribDead && !air && !kick ? clamp(.65+.10*d,.95,1.65) : 1.25;
    return room < (cut ? .95 : space) ? BLOCKED : SWING;
  }
  const cleanThreeSpace = p => gapSoon(p) >= Math.max(GM.K.t3oCSQuickGap, GM.CFG.contestRange, GM.K.t3oCSGap);
  // 在线外接球当拍就完成清球，只有接稳后自己运出线才失去接投窗口（与出手结算一致）。
  const catchCanJump = (p, L, e) => e >= 0 && e <= 0.5 && !p.catchDribbled && (G.clearOk == null || G.clearOk <= L.at);
  // tryStart 允许面框运招收尾或上下步收稳后直接起投。剩余 cd 只限制下一招。
  // 观察、预计离手和实际按键共用此入口，不清除 cd，落地锁与按键边沿仍由原规则检查。
  function jumperDelay(p) {
    if (T.brain && p.hasBall && !p.action) {
      if (p.lastMove === 'uu' && p.uuShot && G.time <= p.uuShot.until) return 0;
      if (p.cd > 0 && p.catchDribbled && !p.gather && !p.post && !p.dribDead &&
          p.mvEndT > p.gotT && p.mvEndT === p.lastMoveT && A.faceDribble(p.lastMove, p.lastMv)) return 0;
    }
    return Math.max(0, p.cd);
  }
  function pressJumpShot(p) {
    const o = A.zeroInp();
    if (!p.prev.a1 && jumperDelay(p) <= 0) { p.ai.fakeNext = false; o.plannedJumper = o.a1 = true; }
    return o;
  }
  // 射手的外围接球重组：先刹车读出手点，只走一次能留在线外的短调整。
  function catchResetSpot(p) {
    const dh = GM.distHoop(p), K = GM.K, hx = (hoop.x - p.x) / dh, hy = (hoop.y - p.y) / dh;
    let best, score = -Infinity;
    for (const side of [-1, 1]) {
      const x = clamp(p.x - hx * 0.18 - hy * side * 1.15, -7.15, 7.15);
      const y = clamp(p.y - hy * 0.18 + hx * side * 1.15, 0.7, 13.3);
      const q = { ...p, x, y, vx: 0, vy: 0 };
      if (dist(p, q) < 0.55 || !arc(x, y) || !arc((x + p.x) / 2, (y + p.y) / 2) ||
          laneRoom(p, p, q, 0.25) < 0.9 || !jumpWindow(q, { horizon: K.t3oCSLead + 0.18 })) continue;
      const v = gapSoon(q);
      if (v > score) { score = v; best = { x, y }; }
    }
    return best || null;
  }
  // 假投前后找两侧的短位移：终点要在射程内，路上和出手点都要有空间。
  function popSideLook(p, length, inward, airborne, pivot=false) {
    const dh = GM.distHoop(p) || 1, hx = (hoop.x - p.x) / dh, hy = (hoop.y - p.y) / dh;
    let best;
    for (const side of [-1, 1]) {
      const dx = -hy * side, dy = hx * side;
      const tx=p.x+dx*length+hx*inward, ty=p.y+dy*length+hy*inward;
      const x=clamp(tx,-6.96,6.96), y=clamp(ty,.7,13.25);
      const q = { ...p, x, y, vx: 0, vy: 0 };
      // 跨步按固定步幅执行，不能靠场边截短虚构一个落点。
      if (pivot && (x!==tx || y!==ty || gap(q)<gap(p)+.25)) continue;
      const inRange=popShot(p,q) || (pivot ? !arc(x,y) && p.r.mid>=.74 : p.r.mid>=.83 && GM.distHoop(q)<=6.16);
      if (dist(p,q)<length*.8 || laneRoom(p,p,q,.16)<.68 || passMates(p).some(m=>segDist(m,p,q)<.7) ||
          !inRange) continue;
      // 主动跨步只要求落点能摆脱当前贴防。投篮还要等落脚后按完整起手时间重读。
      if (pivot ? gapSoon(q)<1.7 : !jumpWindow(q,{offDribble:true,risk:true,airborne})) continue;
      const value = look(q, 0.1) + 0.06 * Math.min(3, gapSoon(q));
      if (!best || value > best.value) best = { x, y, dx, dy, value };
    }
    return best;
  }
  // 喂空切：切的人已经甩开自己的防守人（防守人不在他和篮筐之间）、筐下没有别的防守人等着、传球路线干净；
  // 持球人每次空切只读一次，传球意识和视野越高越读得到
  function cutOpen(h, q) {
    const K = GM.K;
    if (!(K.t3oCutV > 0) || q.off || q.stun || !(q.cutUntil > G.time) || GM.distHoop(q) > 5.2 || GM.distHoop(q) < 1.2) return false;
    const d = defOf(q);
    if (d && !d.off && !(d.stun > 0) && GM.distHoop(d) < GM.distHoop(q) - 0.2) return false;
    if (teams(1 - q.tm).some((x) => x !== d && !x.off && GM.distHoop(x) < 2)) return false;
    return !passRisk(h, q);
  }
  // 球权或空切开始新的一次才重读。提前给球和等人甩开后给球共用同一次观察。
  function sawCut(p,q) {
    const feeds = p.ai.ballRead.feeds ||= [];
    if (feeds[q.id]?.until !== q.cutUntil) {
      const sense = .5*p.tendency.pass + .5*p.tendency.vision;
      feeds[q.id] = {until:q.cutUntil,seen:A.rnd()<GM.K.t3oCutV*clamp(.6+2.8*(sense-.5),.2,1)};
    }
    return feeds[q.id].seen;
  }
  const feedCut = (p,q) => p!==q && cutOpen(p,q) && sawCut(p,q);
  const pickCall = kind => kind === 'pickComing' || kind === 'screenReady' || kind === 'roll' || kind === 'pop';
  function teamAsk(kind, from, to) {
    if (kind !== 'call' && !(GM.K.t3oCall > 0) || G.phase !== 'live' || !to?.hasBall || from.tm !== to.tm ||
        G.needClear && kind !== 'call') return;
    const last = G.teamAsk;
    if (kind !== 'call' && last?.kind === 'call' && G.time - last.at < 0.25) return;
    if (kind !== 'call' && !pickCall(kind) && last?.to === to.id && pickCall(last.kind) && G.time - last.at < CALL_LIFE) return;
    G.teamAsk = { from: from.id, to: to.id, at: G.time, kind };
  }
  // 大脑直接执行掩护，不走旧版的 startPick / pickTick。只读已执行的我方跑位，
  // 不创建掩护、不写举手时间。连续变向只报第一次拆开，避免反复喊顺下和外弹。
  function managerScreenVoice(h, plans) {
    const pick = T.pick, prev = T.screenVoice;
    let s, kind;
    if (h.hasBall && !h.action && !T.pass && !h.stun) {
      if (pick && pick.h === h && !pick.offball && pick.s.screen3) {
        s = pick.s; kind = 'screenReady';
      } else if (!pick) {
        for (const p of teams(h.tm)) {
          const c = T.brain.last?.[p.id];
          if (p === h || p.off || p.stun || p.action || !plans[p.id] || c?.kind !== 'move') continue;
          if (c.route === 'roll' || c.route === 'pop') { s = p; kind = c.route; break; }
          if (c.route === 'ballScreen' && c.forPlayer === h.id && (!s || prev?.s === p)) {
            s = p; kind = 'pickComing';
          }
        }
      }
    }
    const same = prev && prev.h === h && prev.acquired === T.acquired && prev.s === s && G.time - prev.last < CALL_LIFE;
    if (!same || prev.kind !== kind) {
      if (pickCall(G.teamAsk?.kind)) G.teamAsk = null;
      if (!s) { if (prev) prev.kind = null; return; }
      T.screenVoice = { h, s, acquired:T.acquired, kind, since:G.time, stage:same ? prev.stage : 0 };
    }
    const v = T.screenVoice;
    v.last = G.time;
    const stage = kind === 'pickComing' ? 1 : kind === 'screenReady' ? 2 : 3;
    // 短暂改主意、尚未起步、刚踩停就离开的都不报。
    if (v.stage >= stage || G.time - v.since < (stage === 1 ? .16 : .08) ||
        (stage !== 2 && Math.hypot(s.vx, s.vy) < .5)) return;
    v.stage = stage;
    teamAsk(kind, s, h);
  }
  // 主机和访客都从比赛快照取声；同队无球真人也能听到自己队的战术。
  function teamAskFor(view, seat, sound = false) {
    const c = view.teamAsk || view.pickAsk, me = view.players[seat];
    if (view.mode !== 't3' || view.phase !== 'live' || view.replay || view.intro || !c || !A.hearsTeam(view, me) ||
        (!sound && me.ctrl === 'cpu') || me.tm !== view.off ||
        view.time < c.at || view.time - c.at >= CALL_LIFE || view.needClear && c.kind !== 'call') return null;
    const held = view.ball.state === 'held' && view.ball.holder === c.to;
    // 电脑可能在同一帧满足手动要球。给这次已确认的传球留一点起声时间，画面仍随出球收起。
    const answering = sound && c.kind === 'call' && c.answered && view.time - c.at < 0.32 &&
      view.ball.state === 'pass' && view.ball.lastTouch === c.to;
    if (!held && !answering) return null;
    const s = view.players[c.from], h = view.players[c.to];
    if (!s || !h || s.off || h.off || s.hasBall || s.tm !== me.tm || h.tm !== me.tm) return null;
    return c.kind !== 'screenReady' || s.screen3 && !s.stun && !s.action && !shooting(h) ? c : null;
  }
  // 只在两名防守人已经交换对位时发声；临时延误和补位不喊换防。
  function defCall(from, to) {
    if (G.phase !== 'live' || G.needClear || !holder() || !from.opp || !to.opp || from.opp === to.opp ||
        G.time - (G.defCall?.at ?? -9) < DEF_CALL_CD) return;
    G.defCall = { kind: 'switch', from: from.id, to: to.id, marks: [from.opp.id, to.opp.id], at: G.time };
  }
  function defCallFor(view, seat) {
    const c = view.defCall, me = view.players[seat];
    if (!c || view.mode !== 't3' || view.phase !== 'live' || view.intro || view.replay || view.needClear ||
        !A.hearsTeam(view, me) || me.tm === view.off || view.time < c.at || view.time - c.at >= CALL_LIFE ||
        (view.ball.state !== 'held' && view.ball.state !== 'pass')) return null;
    const a = view.players[c.from], b = view.players[c.to];
    if (!a || !b || a.off || b.off || a.tm !== me.tm || b.tm !== me.tm ||
        a.opp?.id !== c.marks[0] || b.opp?.id !== c.marks[1]) return null;
    return me === a || me === b || Math.min(dist(me, a), dist(me, b)) < DEF_CALL_RANGE ? c : null;
  }
  function clearCueFor(view) {
    if (view.mode !== 't3' || view.phase !== 'live' || view.intro || view.replay || view.ball.dead || PH.tapeView?.open) return null;
    // 经理人看双方清球，场上没有真人操作圈。其他三对三只提醒本机操控的进攻方。
    if (!T.manager && !view.players.some(p => p.ring && !p.off && p.ctrl !== 'cpu' && p.tm === view.off)) return null;
    if (view.needClear) return view.ball.state === 'held' || view.ball.state === 'pass' ? 'pending' : null;
    // 刚出线又被对手在线外断走，不沿用上一队的绿闪。
    if (view.clearOk == null || view.poss?.t > view.clearOk) return null;
    const age = view.time - view.clearOk;
    return age >= 0 && age < CLEAR_ACK ? 1 - age / CLEAR_ACK : null;
  }
  // 电脑要球：站在好位置、身边没人、传球路线干净，就举手；持球人看得到才会加分（见 passRead）。
  function callBall(p, h, voiceOnly = false) {
    const K = GM.K;
    if (!(K.t3oCall > 0) || !h || h === p || h.tm !== p.tm || G.needClear || T.pass || p.action || p.stun || h.action) return;
    if (T.pick?.s === p) return;   // 挡拆接应用自己的要球窗口
    if (G.time - T.acquired < 0.4 || G.time - (p.callT ?? -9) < K.t3oCallCd || G.time - (T.callAt ?? -9) < 0.8) return;
    const good = arc(p.x, p.y) ? p.r.three > 0.7 && Math.hypot(p.vx, p.vy) < 2 : GM.distHoop(p) < 3.2 && Math.max(p.r.lay, p.r.dunk) > 0.7;
    if (voiceOnly && (G.time - (G.teamAsk?.at ?? -9) < K.t3oCallCd || GM.distHoop(p) >= 9.5)) return;
    if (!good || gapSoon(p) < 1.8 || passRisk(h, p)) return;
    if (!voiceOnly) p.callT = T.callAt = G.time;
    teamAsk(!arc(p.x, p.y) ? 'seal' : p.y >= 11.01 ? 'corner' : 'open', p, h);
  }
  function callCut(p, h) {
    if (!G.needClear && !T.pass && !h.action && !p.action && !p.stun && h.hasBall &&
        G.time - (G.teamAsk?.at ?? -9) > GM.K.t3oCallCd && gapSoon(p) > 1.3 && !passRisk(h, p)) teamAsk('cut', p, h);
  }
  // 低位有人抢先站住时，在防守外侧给持球人一条短传线。背后追防不妨碍继续切入。
  function insideSupport(p, h, side, mates) {
    const coach = benchFor(p.tm);
    if (!coach || !h.hasBall || T.pick || T.handoff || T.pass || h.post ||
        shooter(p) || p.cutUntil>G.time || coach.plan.attack==='paint' || coach.plan.attack==='iso' || GM.distHoop(p)<2.9 ||
        GM.distHoop(h)<3.6 || lastLook()) return null;
    const rim = { x:side*1.25, y:11.6 }, other = mates.find(q=>q!==p);
    const defenders = teams(1-p.tm).filter(q=>!q.off && q.stun<0.14);
    const inside = Math.min(4.65,GM.distHoop(p)-0.85);
    const covered = defenders.some(q=>GM.distHoop(q)<inside && segDist(q,p,rim)<1.16);
    const old = p.m3.short;
    const staying = old && old.h===h.id && old.until>G.time;
    if (!covered && (!staying || laneRoom(p,p,rim,0.21)>1.5)) return null;
    let best, score=-Infinity;
    for (const [x,y] of shortSpots) {
      const spot = {x:side*x,y}, room=Math.min(...defenders.map(q=>dist(q,spot)));
      // 启动前找能接球的位置。途中贴防人短暂封住出球线，先跑到原来的空侧再等传，不来回折返。
      const same = staying && old.x===spot.x && old.y===y;
      if (room<(same ? 1.08 : 1.45) || dist(h,spot)<2.6 || segDist(spot,h,hoop)<1.85 ||
          other && (dist(spot,other)<2.25 || segDist(other,p,spot)<0.85) ||
          laneRoom(p,p,spot,0.28)<0.78 || !same && !centerOutletLane(h,spot)) continue;
      const value = Math.min(room,2.5)*0.32 - 0.12*dist(p,spot) - 0.24*GM.distHoop(spot) +
        (same ? 0.56 : 0);
      if (value>score) { best=spot; score=value; }
    }
    if (!best) return null;
    if (covered) p.m3.short = {...best,h:h.id,until:G.time+0.64};
    return go(p,best.x,best.y,dist(p,best)>1.8);
  }
  function modeMove(p, h, m, side, t, mates) {   // 无球模式跑位；返回 null 走默认站位
    const S = p.m3;
    if (m === 'seal' || m === 'cut') {
      const short = insideSupport(p,h,side,mates);
      if (short) return short;
    }
    if (m === 'cut') {
      const d = defOf(p), deny = d && dist(d, p) < 1.2 && GM.distHoop(p) > 4;
      // 射手被贴到外侧、篮下又空时才反跑；其余时候宁可留在外线接分球。
      if (shooter(p) && p.cutUntil <= G.time && (!deny || GM.distHoop(d) < GM.distHoop(p) + 0.4 ||
        GM.distHoop(h) < 5.2 || teams(1 - p.tm).some((q) => !q.off && GM.distHoop(q) < 2.4))) {
        return spotGo(p, h, mates, { like: 'corner' }) || go(p, side * 7, 12, false);
      }
      if (G.time > p.nextCut && h.y < 9 && gap(p) > 0.6 && (deny || G.time - S.at > 0.8) && mates.every((q) => q === p || q.cutUntil <= G.time)) {
        p.nextCut = G.time + 2.6 - t.move; p.cutUntil = G.time + 1.05 + t.move * 0.55;
        callCut(p, h);
      }
      return p.cutUntil > G.time ? go(p, side * 0.9, 11, true, 'cut') : null;
    }
    if (m === 'spot') {
      const o = spotGo(p, h, mates, { like: S.corner ? 'corner' : 'wing' });
      if (o) return o;
      const drive = GM.distHoop(h) < 5.2 && h.x * side >= -0.5;   // 队友往自己这边突：沿线滑到他视线里
      const corner = S.corner !== drive;
      return corner ? go(p, side * 7, 12, false) : go(p, side * 5.9, 7.2, false);
    }
    if (m === 'move') {
      const o = spotGo(p, h, mates, { busy: true });   // 无球跑位：被贴住更快换点
      if (o) return o;
      const spots = [[7, 12.1], [5.8, 7.15], [2.8, 5.2]];
      if (G.time > S.legAt) {
        // 不穿过突破路线；等到下次换位再在角落、侧翼、弧顶之间选点。
        const legs = GM.distHoop(h) < 5.2 ? 2 : 3;
        S.leg = (S.leg + 1 + Math.floor(A.rnd() * (legs - 1))) % legs; S.legAt = G.time + 2.4 - t.move;
      }
      const [x, y] = spots[S.leg];
      return go(p, side * x, y, dist(p, { x: side * x, y }) > 2);
    }
    if (m === 'screen') return T.pick ? null : go(p, side * 2.6, 7.4, false);
    if (m === 'seal') return go(p, side * 2.4, 11.4, GM.distHoop(p) > 5);
    return null;
  }
  // 电脑持球不自己踩线：按 0.25 秒后的落点看，快到边线 / 底线 / 中线就往回带，招式也不朝线外做（和 1V1 电脑同一套留白）
  function keepIn(p, o) {
    // 只修正运球路线。改动已选出手的方向，会把低位跳投变成转身或把后仰变成漂移。
    if (o.plannedJumper || o.plannedStep || o.finishPick || p.gather && p.dribDead) return o;
    const x = p.x + (p.vx || 0) * 0.25, y = p.y + (p.vy || 0) * 0.25;
    const ox = x > 6.6 ? -1 : x < -6.6 ? 1 : 0, oy = y > 13 ? -1 : y < 0.9 ? 1 : 0;
    if (!ox && !oy) return o;
    o = { ...o };
    // 站着不动（定点、假动作）不改；往外走、往外滑或已经贴线才往回带
    const fix = (m, v, out, edge) => m * out > 0 || (!m && v * out > 0.3) || edge ? -out * (edge ? 1 : 0.5) : m;
    // 已沿边线向场内斜运时保留切向输入。仍往外跑或滑出时照常纠偏。
    if (ox && !(o.alongLine && o.mx*ox>=0 && p.vx*ox>=-.3)) o.mx = fix(o.mx, p.vx || 0, -ox, Math.abs(p.x) > 7.1 && !o.a1);
    if (oy) o.my = fix(o.my, p.vy || 0, -oy, (p.y > 13.6 || p.y < 0.4) && !o.a1);
    if (o.a3) { if (ox && o.dx * ox < 0) o.dx = -o.dx; if (oy && o.dy * oy < 0) o.dy = -o.dy; }
    return o;
  }
  function clearPick() {
    if (T.pick) {
      const { s, phase } = T.pick;
      s.screen3 = false;
      if (phase === 'roll' && s.o3) s.o3.at = 0;
      if (G.teamAsk?.from === s.id && pickCall(G.teamAsk.kind)) G.teamAsk = null;
    }
    clearPickAsk();
    T.pick = null;
  }
  function startPick(s, h, d) {   // 电脑掩护人先跑位；玩家按住 B 是原地站定（2K）
    const P = T.pick = { s, h, d, offball: !h.hasBall, phase: s.ctrl === 'cpu' ? 'approach' : 'set', at: G.time, side: s.x < d.x ? -1 : 1, pop: shooter(s) };
    // 真人站定或叫挡由原有的掩护阶段处理，其他人仍可各自选跑位。
    if (T.brain && (s.ctrl !== 'cpu' || h.ctrl !== 'cpu')) P.command = s.ctrl !== 'cpu' ? s : h;
    s.cutUntil = 0;
    if (P.phase === 'set') { plant(s); P.planted = { x: s.x, y: s.y }; }
    else if (!P.offball) teamAsk('pickComing', s, h);
    T.nextPick = G.time + 4.5;
  }
  function plant(s) { s.screen3 = true; s.vx = s.vy = 0; }
  function rememberPickEdge(P) {
    const { h, s } = P;
    if (P.offball || h.ctrl !== 'cpu' || !h.hasBall || P.manualUse?.closed && !P.manualUse.passed) return;
    const K = GM.K, key = P.edgeAt ??= G.time;
    const e = h.ai.pickEdge?.key === key ? h.ai.pickEdge : (h.ai.pickEdge = { key, s, moves:0 });
    e.until = G.time + Math.max(0.65, K.cbWin + K.t3oDriveLead);
  }
  function pickEdge(p) {
    const e = p.ai.pickEdge;
    return e && G.time <= e.until ? e : null;
  }
  function manualPickDef(s, h) {
    if (!h || h === s || h.tm !== s.tm || dist(s, h) > 3.5) return null;
    const d = teams(1 - h.tm).find(q => !q.off && q.opp === h);
    if (!d || dist(s, d) > 2.35 || dist(d, h) > 3.15) return null;
    const hx = hoop.x - h.x, hy = hoop.y - h.y, len = Math.hypot(hx, hy) || 1;
    return (s.x - h.x) * hx + (s.y - h.y) * hy >= -0.65 * len ? d : null;
  }
  function pickSpot(P, side = P.side) {
    const { h, d } = P, dx = hoop.x - h.x, dy = hoop.y - h.y, l = Math.hypot(dx, dy) || 1;
    return { x: clamp(d.x + side * dy / l * 0.78, -6.9, 6.9), y: clamp(d.y - side * dx / l * 0.78, 0.65, 12.8) };
  }
  // 沿弧留出踩线余量；中投点留在肘区、短角和高位，能从原掩护点直接跑到。
  const POP_ARC = [0, -3.3, 3.3, -5.35, 5.35, -6.42, 6.42].map(x => ({ x, y: hoop.y - Math.sqrt(6.94 ** 2 - x ** 2) }))
    .concat([{ x: -6.88, y: 11.72 }, { x: 6.88, y: 11.72 }, { x: -5.7, y: 7.75 }, { x: 5.7, y: 7.75 }]);
  const POP_MID = [[-2.6, 8.55], [2.6, 8.55], [0, 7.55], [-4.3, 9.5], [4.3, 9.5], [-4.85, 11.85], [4.85, 11.85]]
    .map(([x, y]) => ({ x, y }));
  // 方向刚改时速度还没跟上；真人的摇杆和速度一起看，电脑用已走出来的方向。
  function pickBallPath(h) {
    const input = h.ctrl !== 'cpu' && !h.action && !h.stun ? T.inputs?.[h.id] : null;
    const mx = input?.mx || 0, my = input?.my || 0, steer = Math.hypot(mx, my) > 0.17;
    const drift = steer ? 0.17 : input ? 0.24 : 0.52, pace = input?.sprint ? 2.55 : 1.9;
    return {
      x: clamp(h.x + drift * h.vx + (steer ? pace * mx : 0), -7.25, 7.25),
      y: clamp(h.y + drift * h.vy + (steer ? pace * my : 0), 0.45, 13.55)
    };
  }
  function pickRunGap(s, q, h, ahead, steps = dist(s, q)) {
    let run = Infinity;
    for (const u of [0.38, 0.68, 1]) {
      const f = Math.min(1, u * (2.45 + 0.7 * s.r.spd) / Math.max(steps, 0.01));
      run = Math.min(run, Math.hypot(lerp(s.x, q.x, f) - lerp(h.x, ahead.x, u), lerp(s.y, q.y, f) - lerp(h.y, ahead.y, u)));
    }
    return run;
  }
  // 真人已经选了方向时先让出持球通道；无球掩护与电脑持球人自己的挡拆读法保持独立。
  function pickDrive(P) {
    const { h } = P;
    if (P.offball || h.ctrl === 'cpu' || h.post || h.stun || h.dribDead || shooting(h)) return null;
    const ahead = pickBallPath(h);
    return dist(h, ahead) >= 0.85 && GM.distHoop(ahead) <= GM.distHoop(h) + 0.15 ? ahead : null;
  }
  function pickPassed(P, ahead) {
    const { h, d } = P, dx = ahead.x - h.x, dy = ahead.y - h.y;
    return dist(h, d) > 1.85 && (h.x - d.x) * dx + (h.y - d.y) * dy > 0.45 * Math.hypot(dx, dy);
  }
  function approachRead(P, ahead) {
    const { s, h } = P;
    const read = side => {
      const spot = pickSpot(P, side), lane = segDist(spot, h, ahead), run = pickRunGap(s, spot, h, ahead);
      return { side, spot, jam: lane < 1.04 || run < 1.03, gap: Math.min(lane, run) };
    };
    const now = read(P.side), other = read(-P.side);
    if (now.jam && !other.jam && !P.turned && other.gap > now.gap + 0.12) {
      P.turned = true;
      P.side = other.side;
      return other;
    }
    return now;
  }
  function popLane(h, ahead) {
    const dx = ahead.x - h.x, dy = ahead.y - h.y, d = Math.hypot(dx, dy);
    if (h.ctrl === 'cpu' || d < 0.85) return ahead;
    // 接球点要避开持球人之后几步的去向，不能只躲过第一步就跑到他正前面。
    const k = Math.max(1, clamp(d * 2 + 1, 4.5, 6.8) / d);
    return { x: h.x + dx * k, y: h.y + dy * k };
  }
  function pickSpotScore(P, q, ahead, pop) {
    const { s, h } = P, steps = dist(s, q), three = arc(q.x, q.y);
    // 电脑选择外弹点时看跑到位时的追防，真人指定落点仍按原输入响应。
    const lead = clamp(steps / (5.2 + s.r.spd) * (pop && P.h.ctrl==='cpu' && !P.offball ? 1 : .6), 0.2, 0.65);
    let room = 4, blocked = false, crowd = 0, traffic = 0, pressure = 0;
    for (const d of G.players) {
      if (d.off || d === h || d === s) continue;
      if (d.tm === s.tm) {
        const reserved = d.o3?.spot && G.time - d.o3.seen < 0.25 ? d.o3.spot : d;
        crowd += Math.max(0, (pop ? 2.65 : 2) - Math.min(dist(d, q), dist(reserved, q)));
        continue;
      }
      const gap = dist(d, q);
      if (!pop) pressure += Math.max(0, 2 - gap);
      if (d.stun > (pop ? lead : 0)) continue;
      const next = { x: d.x + d.vx * lead, y: d.y + d.vy * lead };
      room = Math.min(room, gap, dist(next, q));
      blocked ||= blocksPass(d, h, q) || pop && blocksPass(next, h, q);
      if (dist(d, s) > (pop ? 0.85 : 0.8)) {
        const line = segDist(d, s, q);
        traffic += pop ? Math.max(0, 0.95 - Math.min(line, segDist(next, s, q))) : Math.max(0, 0.98 - line);
      }
    }
    // 不只看两人落点：拆开后的前几步也不能切进持球人同时经过的位置。
    const landing = segDist(q, h, pop && stretchPick(s) ? popLane(h, ahead) : ahead);
    const run = pickRunGap(s, q, h, ahead, steps);
    const jam = landing < 1.75 || run < 1.18;
    const ballCost = 1.85 * Math.max(0, 2.6 - landing) + 2.9 * Math.max(0, 1.55 - run);
    const fit = three ? 1.48 + 1.65 * (s.r.three - 0.7) - 0.8 * Math.max(0, GM.distHoop(q) - A.deepStart(s)) : 1.06 + 1.8 * (s.r.mid - 0.77);
    const rimLane = pop || GM.distHoop(ahead) < GM.distHoop(h) - 0.35 ? Math.max(0, 1.35 - segDist(q, h, hoop)) : 0;
    const look = pop ? fit + 0.38 * Math.min(3.25, room) - 1.05 * Math.max(0, 1.9 - room) - 0.22 * steps - 1.7 * crowd -
      0.7 * traffic - (blocked ? 1.25 : 0) + (q.x * P.side > 0 ? 0.12 : 0) :
      0.32 * (q.y - 9.55) - 0.21 * steps - 1.6 * crowd - 1.1 * pressure - 1.25 * traffic - (blocked ? 1.1 : 0);
    const value = look - ballCost - 0.68 * rimLane;
    return { spot: q, value, room, blocked, jam, crowd, lead };
  }
  const betterPickSpot = (read, best) => !best || (read.jam === best.jam ? read.value > best.value : !read.jam);
  function popExit(P, ahead) {
    const spots = [...(P.popThree ? POP_ARC : []), ...(P.popMid ? POP_MID : [])];
    const closePop = P.popThree && stretchPick(P.s);
    if (closePop || P.popThree && P.h.ctrl==='cpu' && !P.offball) {
      // 离三分线只差半步时也能后撤接球，不必横穿去事先列好的侧翼点。
      const a = Math.atan2(P.s.x, hoop.y - P.s.y);
      for (const da of [0, -0.19, 0.19, -0.36, 0.36]) {
        const angle = a + da;
        if (Math.abs(angle) < 1.23) spots.push({ x: 6.94 * Math.sin(angle), y: hoop.y - 6.94 * Math.cos(angle) });
      }
    }
    let best;
    for (const q of spots) {
      if (!popShot(P.s, q) || dist(P.s, q) > 8.5) continue;
      const read = pickSpotScore(P, q, ahead, true);
      // 双方已约好外弹，受阻后重选三分点也要能接投。与持球人 popRead 共用收脚后的扑防判断。
      if (P.pop && P.phase==='roll' && P.h.ctrl==='cpu' && P.s.ctrl==='cpu' &&
          !P.handoff && !P.offball && !P.manualUse && arc(q.x,q.y)) {
        const foot=Object.assign(Object.create(P.s),{x:q.x,y:q.y,vx:0,vy:0});
        if (!jumpWindow(foot,{pop:true,arrival:read.lead})) continue;
      }
      if (closePop && arc(q.x, q.y)) read.value += 0.4 - 0.19 * dist(P.s, q);
      if (betterPickSpot(read, best)) best = read;
    }
    return best;
  }
  // 篮下被占时可以短顺下，别沿持球人的突破线往同一个点挤。
  function rollExit(P, ahead, retryFrom) {
    const { s, side } = P, wideY = clamp(s.y - 0.2, 11.65, 13.1);
    const spots = [[side * 0.95, 11.3], [-side * 1.45, 11.2], [side * 2.35, 9.55], [-side * 2.35, 9.55]]
      .filter(([, y]) => y >= s.y - 0.7);
    let best;
    const trySpot = ([x, y]) => {
      const spot = { x, y };
      if (retryFrom && dist(spot, retryFrom) <= 0.7) return;
      const read = pickSpotScore(P, spot, ahead, false);
      if (betterPickSpot(read, best)) best = read;
    };
    spots.forEach(trySpot);
    if (!best || best.jam || best.room < 1.05) [[side * 2.9, wideY], [-side * 2.9, wideY]].forEach(trySpot);
    return best;
  }
  const pickOpen = R => !R.jam && R.room >= 1.65 && !R.blocked && R.crowd < 0.75;
  const pickClosed = R => R.room < 1.15 || R.crowd > 1.2 || R.blocked && R.room < 1.65;
  function releasePick(P, mode) {
    const { s, h } = P;
    const slip = mode === 'abort', early = mode === 'roll' || mode === 'pop';
    s.screen3 = false;
    if (P.offball) { if (P.hit) { P.phase = 'curl'; P.at = G.time; } else clearPick(); return; }
    const held = mode === 'pop' || P.wantPop || P.called && !!T.inputs[h.id]?.k3?.LB;
    P.popThree = GM.ptIs(s, 'stretch') && s.r.three >= 0.73 || s.r.three > 0.77 || s.r.three >= 0.73 && s.r.three + 0.03 >= Math.max(s.r.mid, s.r.lay) || held && s.r.three >= 0.70;
    P.popMid = s.r.mid >= 0.79 && s.tendency.shot >= 0.56;
    const ahead = pickBallPath(h), exit = popExit(P, ahead), roll = rollExit(P, ahead);
    const outside = exit && !exit.jam && exit.room >= 1.5 && exit.crowd < 0.9;
    if (slip && !outside) { clearPick(); return; }
    // 一边明显被占就走畅通的一边；两边都能走时仍按球员特点选。
    if (early) P.pop = mode === 'pop' && !!exit;
    else if (!exit) P.pop = false;
    else if (slip || outside && (stretchPick(s) || held) && (!exit.blocked || !pickOpen(roll))) P.pop = true;
    else if (exit.jam !== roll.jam) P.pop = !exit.jam;
    else if (pickOpen(exit) && pickClosed(roll)) P.pop = true;
    else if (pickOpen(roll) && pickClosed(exit)) P.pop = false;
    else if (!held && GM.ptIs(s, 'lob') && pickOpen(roll)) P.pop = false;
    else P.pop = A.rnd() < popChance(P, exit, roll.spot);
    P.phase = 'roll'; P.at = G.time; P.spot = (P.pop ? exit : roll).spot;
    P.until = G.time + (P.pop ? clamp(1.05 + dist(s, P.spot) / (4.3 + s.r.spd), 2.10, 2.85) : 2);
    P.nextLook = G.time + 0.18;
    teamAsk(P.pop ? 'pop' : 'roll', s, h);
    if (s.o3) s.o3.seen = -Infinity;   // 提前量跟接应跑位，别被上一站的无球位置截短
  }
  // 每个掩护只抽一次。射手和持球人能看到的空位优先；能接好球的顺下手和清开的篮下会把权重拉回去。
  function popChance(P, exit, roll) {
    const { s, h } = P, r = s.r, t = h.tendency;
    const shot = arc(exit.spot.x, exit.spot.y) ? r.three + 0.03 : r.mid - 0.015;
    const finish = 0.68 * Math.max(r.lay, r.dunk) + 0.20 * r.spd + 0.12 * s.tendency.move;
    const feed = 0.55 * t.pass + 0.45 * t.vision;
    const popRoom = Math.min(3.1, exit.room) - (exit.blocked ? 1.05 : 0);
    const rollRoom = Math.min(3.1, 1 + laneRoom(s, s, roll, GM.K.t3oDriveLead)) - (passRisk(h, roll) ? 0.85 : 0);
    const drives = 0.55 * Math.max(h.r.lay, h.r.dunk) + 0.45 * h.r.hnd;
    return clamp(0.56 + 1.30 * (shot - 0.76) + 0.75 * (0.83 - finish) + (0.10 + 0.09 * feed) * (popRoom - rollRoom) +
      0.26 * (feed - 0.72) * (exit.blocked ? -1 : 1) + 0.20 * (drives - 0.75), 0.06, 0.94);
  }
  function clearPickAsk() {
    const c = G.pickAsk;
    if (c && G.players[c.from]?.callT === c.at) G.players[c.from].callT = null;
    G.pickAsk = null;
  }
  // 联机访客也用画面中的接球人和球权校验，只让正在持球的真人收到这次提示。
  function pickAskFor(view) {
    const c = view.pickAsk;
    if (view.mode !== 't3' || view.phase !== 'live' || !c || view.replay || view.needClear || !view.players[c.to]?.ring ||
      view.ball.state !== 'held' || view.ball.holder !== c.to || view.time < c.at || view.time - c.at >= 0.9) return null;
    const s = view.players[c.from];
    return s && !s.off && !s.stun && !s.hasBall && s.tm === view.off ? c : null;
  }
  function popReady(P, p) {
    const three = arc(p.x, p.y), speed = Math.hypot(p.vx, p.vy);
    if (three !== arc(P.spot.x, P.spot.y) || !popShot(p)) return false;
    // 跑到半路如果已经在射程、也能收住脚，这一球就可以给，不必等到预定落点。
    if (speed < 2.5) return true;
    const next = { x: p.x + p.vx * 0.20, y: p.y + p.vy * 0.20 };
    return speed < 3.9 && dist(p, P.spot) < 1.45 && arc(next.x, next.y) === three && popShot(p, next);
  }
  function rollReady(P, from, p, width, risk) {
    return P?.phase === 'roll' && P.h === from && P.s === p && !p.stun && !p.action &&
      width > 1.35 && !risk && dist(from, p) > 1.5 && (P.pop ? popReady(P, p) :
        GM.distHoop(p) < 2.5 || dist(p, P.spot) < 1.2 && GM.distHoop(p) < 4.2);
  }
  function rollTick(P, h) {
    const { s } = P, incoming = T.pass?.to === s && T.pass.from === P.h;
    if (s.off || s.ctrl !== 'cpu' || G.off !== s.tm || G.needClear || h !== P.h && !incoming || G.time >= P.until && !incoming) { clearPick(); return; }
    const c = G.pickAsk;
    if (c && (incoming || s.stun || s.action || G.time - c.at >= 0.9)) clearPickAsk();
    if (s.stun || s.action || s.z > 0.05) {
      P.bumped = true;
      P.until = Math.max(P.until, Math.min(P.at + 2.85, G.time + 1.0));
      return;
    }
    if (!incoming && !P.replanned && G.time >= P.nextLook && G.time < P.until - 0.40) {
      P.nextLook = G.time + 0.18;
      const ahead = pickBallPath(h), old = pickSpotScore(P, P.spot, ahead, P.pop);
      const bumped = P.bumped && dist(s, P.spot) > 0.9, retry = bumped && !P.pop;
      if (old.jam || bumped || !P.asked && (old.blocked || old.crowd > 0.9 || old.room < (P.pop ? 1.65 : 1.25))) {
        // 顺下被撞停后换一条路，免得恢复时继续对着同一个人跑。
        const exit = P.pop ? popExit(P, ahead) : rollExit(P, ahead, retry ? old.spot : null);
        if (exit && dist(exit.spot, old.spot) > 0.7 && (!exit.jam && old.jam || exit.jam === old.jam && (retry || exit.value > old.value + 0.48))) {
          P.spot = exit.spot; P.replanned = true;
          P.until = Math.max(P.until, Math.min(P.at + 2.85, G.time + 0.75 + dist(s, P.spot) / (4.3 + s.r.spd)));
          clearPickAsk();
        }
      }
    }
    if (incoming || P.asked || h.ctrl === 'cpu' || h.action?.type === 'airPass' || G.time - P.at < 0.13 || !(GM.K.t3oCall > 0)) return;
    if (!rollReady(P, h, s, gapSoon(s), passRisk(h, s))) return;
    P.asked = true; s.callT = T.callAt = G.time;
    G.pickAsk = { from: s.id, to: h.id, at: G.time, kind: P.pop ? 'pop' : 'roll' };
  }
  function screenHit(P, h, d = P.d, target = P.h) {   // 防守人撞上站定的掩护人：按真实接触减速、计入掩护数据
    const { s } = P, offball = target !== h;
    if (!P.contact && !P.hit && G.time - P.at >= 0.12 && d.z < 0.1 && !d.off && d.stun <= 0 && dist(s, d) < 0.94) {
      const dx = s.x - d.x, dy = s.y - d.y, approach = d.vx * dx + d.vy * dy;
      if (approach > 0.2 || (dist(target, d) > 0.85 && (target.x - d.x) * dx + (target.y - d.y) * dy > 0.18)) {
        const fight = 0.40 * (d.r.lat || d.r.spd) + 0.35 * d.tendency.help + 0.25 * d.r.def + GM.ba(d, 'clamps', 0.12);
        const badge = PH.B5 ? PH.B5.scrK(s, d) : 1, K = GM.K;
        const strength = (0.6 * s.r.str + 0.4 * s.tendency.move) * badge;
        const l = Math.hypot(dx,dy) || 1, nx = dx/l, ny = dy/l;
        const normal = Math.max(0,approach/l), square = normal / Math.max(1,Math.hypot(d.vx,d.vy));
        const plant = clamp((G.time-P.at-0.12)/0.28,0,1);
        const solid = square >= 0.55 && normal >= 1.35;
        const mass = clamp(A.powOf(s)/A.powOf(d),0.6,1.8);
        const load = solid ? clamp((normal-1)/4.3,0,1.4) * (0.28+0.72*strength) *
          (0.76+0.24*plant) * (0.55+0.45*square) * (0.65+0.35*mass) * (1.18-0.30*fight) : 0;
        // 站得好先赚阻挡时间；只有迎面撞实才掷一次失衡，不用持球人的速度替防守人撞墙。
        const severe = solid && plant >= 0.28 && !(d.screenSlow3 > G.time) &&
          G.time >= (d.bodyGuardUntil || 0) && !d.hasBall && !d.action && !d.knock;
        const recover = PH.B5 ? PH.B5.scrRecover(d) : 1;
        const fall = severe && plant >= 0.45 && square >= 0.78 && normal >= K.bdFallV ?
          K.t3ScrFall * recover**2 * clamp((load-1.05)/0.8,0,1) : 0;
        const daze = severe ? clamp((load-0.62)*K.t3ScrDaze*recover,0,0.68) : 0;
        const roll = fall || daze ? A.rnd() : 1;
        const tier = roll < fall ? 4 : roll < fall+(1-fall)*daze ? 3 : solid ? 2 : 1;
        const speed = clamp(0.24 + 0.62*fight - 0.18*strength - Math.min(0.25,0.16*load),0.18,0.82);
        d.vx *= speed; d.vy *= speed;
        const hit = { scrD:clamp(0.72 + 0.24*strength - 0.64*fight + 0.34*load,0.2,1.35) };
        if (tier >= 3) A.knock(d,-nx,-ny,tier === 4 ? 1.45 : 0.82,
          tier === 4 ? 0.90 + 0.12*Math.min(load,1.5) : 0.28 + 0.13*Math.min(load,1.5),tier === 4 ? 'fall' : 'daze');
        if (solid) A.bpop(s, 'bully');
        A.bpop(d, 'clamps');
        if (PH.B5) {
          PH.B5.scrT(s, d, tier, offball ? 'off' : 'pnr');
          PH.B5.scrD(s, d, tier, hit);
          const sway = 0.25 * PH.B5.scrSway(s);
          s.vx -= nx*sway; s.vy -= ny*sway;
        }
        hit.scrD = Math.max(hit.scrD, solid ? K.t3ScrFloor : 0, d.stun);
        d.screenSlow3 = G.time + hit.scrD;
        d.screenSpeed3 = speed;
        const side = nx*Math.sin(d.face) - ny*Math.cos(d.face) >= 0 ? 1 : -1;
        d.scrHit = { from:s.id, t:G.time, tier, side, dx:-nx, dy:-ny, dur:tier>=3 ? d.stun : Math.min(hit.scrD,0.42) };
        s.scrImp = { t:G.time, tier, nx, ny };
        if (tier >= 3) A.sfx('bump');
        P.contact = { d, target, offballLocked: offball && !P.manualUse };
        P.hit = target === P.h; P.release = G.time + (!offball && stretchPick(s) ? 0.09 : 0.24);
        if (!offball && P.hit) rememberPickEdge(P);
        A.legendScreen(s, d, target);
        A.float(tier === 4 ? '挡倒' : '掩护', s, tier === 4 ? '#ffd24a' : '#9ef0ff', s.ctrl !== 'cpu' ? 2 : 0);
        if (h && !offball && P.hit && screenDefense(h, d)) T.cover = null;
        // 无球掩护只在实际接触、两人都在附近且没有参与持球补防时交换。
        if (offball && T.switchRule === 'switch' && !G.needClear && !T.cover && !T.swap && !T.show &&
            G.time >= T.switchAt && markOf(d) === P.h && dist(P.h, s) < 3.1) {
          const big = [...T.marks.keys()].find(q => markOf(q) === s);
          if (big && available(big) && dist(big, P.h) < GM.K.t3hTake + 1) switchScreen(P, d, big);
        }
      }
    }
  }
  // 2K：无球按住 B = 原地站定、双手护裆做掩护；按住期间不动，谁的防守人撞上来就挡谁，松开结束
  function holdTick(P, h) {
    const s = P.s;
    if (h ? h.tm !== s.tm : G.off !== s.tm) { clearPick(); return; }
    const end = () => {
      if (!G.needClear && h && h === P.h && !P.offball && !s.off && (P.hit || P.manualUse?.passed))
        T.manualRoll = { s, h, until:G.time + 2, spot:P.planted };
      clearPick();
    };
    if (!canScreen(s) || G.needClear) { end(); return; }
    plant(s);
    // 有用的有球掩护认准持球人；其他防守人仍能真撞上，但不会抢走后卫的路线。
    const newHolder = h && P.manualUse && P.manualUse.h !== h;
    if (newHolder) Object.assign(P, { manualUse: null, edgeAt:null, hit: false, offball: true });
    const d0 = !P.manualUse && manualPickDef(s, h);
    if (d0 && !P.contact?.offballLocked) {
      P.manualUse = { h, d: d0, at: G.time };
      Object.assign(P, { h, d: d0, offball: false, hit: P.contact?.d === d0 && P.contact.target === h });
    }
    // 真人仍然站定，但电脑借挡超时后必须把这条路线移出持球决策。
    const use = P.manualUse;
    if (use && (!P.planted || G.time - use.at > 1.35)) use.closed = true;
    if (!P.hit && !P.contact) {
      const ds = teams(1 - s.tm).filter((r) => r.opp && r.opp !== s && r.opp.tm === s.tm).sort((a, b) => dist(a, s) - dist(b, s));
      for (const d of ds) {
        if (!P.manualUse) Object.assign(P, { d, h: d.opp, offball: !d.opp.hasBall, side: s.x < d.x ? -1 : 1 });
        screenHit(P, h, d, d.opp);
        if (P.contact) break;
      }
      if (!P.manualUse && !P.contact && ds[0]) Object.assign(P, { d: ds[0], h: ds[0].opp, offball: !ds[0].opp.hasBall, side: s.x < ds[0].x ? -1 : 1 });
    }
    if (!T.inputs[s.id]?.screen && (G.time - P.at >= 0.35 || h && P.contact?.target === h)) {
      s.screen3 = false;
      if (P.hit && P.offball && !P.h.hasBall) { P.phase = 'curl'; P.at = G.time; }
      else end();   // 松开后看玩家实际往哪里跑；被撞开也沿用这次已生效的掩护。
    }
  }
  function recoverHandoffScreen(h) {
    // 交球瞬间若中锋正被挤开，等他重新站稳才能挡人。换人持球或错过窗口就作废。
    const pass = T.lastPass;
    if (pass?.screenSide && !T.pick && h === pass.to && G.time-pass.at <= 0.15 && canScreen(pass.from)) {
      screenAfterExchange(pass.from,h,pass.screenSide);
      delete pass.screenSide;
    }
  }
  function pickTick(h) {
    recoverHandoffScreen(h);
    const P = T.pick;
    if (P && P.s.ctrl !== 'cpu' && P.phase === 'set') { holdTick(P, h); return; }
    if (T.handoff?.spot) return;
    if (!P && h && benchFor(h.tm) && h.ai.ballRead?.cut?.until>G.time) return;
    if (P) {
      if (P.phase === 'roll') { rollTick(P, h); return; }
      const { s } = P;
      if (P.offball ? !h || P.h.hasBall || h.tm !== P.h.tm : h !== P.h) { clearPick(); return; }
      if (!canScreen(s)) {
        // 撞击先于出掩护判定落下时，也保留已经完成的挡拆；硬直结束后再起跑。
        if (P.phase === 'set' && !P.offball && !s.off && !s.hasBall && s.stun > 0 && P.hit) releasePick(P);
        else clearPick();
        return;
      }
      let leftScreen = false;
      if (P.phase === 'approach' || P.phase === 'set' && !P.hit) {   // 补防换人后跟着新的防守人，别去掩护已经不盯这个人的球员
        const nd = teams(1 - P.h.tm).find((r) => r.opp === P.h);
        if (P.phase === 'set' && !P.offball && nd !== P.d) leftScreen = true;
        else if (!nd) { clearPick(); return; }
        else if (nd !== P.d) { P.d = nd; if (P.phase === 'approach') P.side = P.s.x < nd.x ? -1 : 1; }
      }
      const drive = pickDrive(P), stretch = !P.offball && stretchPick(s);
      if (dist(P.h, P.d) > 4) {
        if (P.phase === 'set' && !P.offball) leftScreen = true;
        else if (P.phase === 'approach' && stretch && drive) { releasePick(P, 'abort'); return; }
        else { clearPick(); return; }
      }
      if (P.phase === 'approach') {
        const read = drive && approachRead(P, drive);
        if (drive && (read.jam || pickPassed(P, drive) || stretch && P.turned && dist(s, read.spot) > 1.8)) {
          if (stretch) releasePick(P, 'abort'); else clearPick();
          return;
        }
        if (dist(s, read ? read.spot : pickSpot(P)) < 0.36) {
          P.phase = 'set'; P.at = G.time; plant(s); P.planted = { x: s.x, y: s.y };
          if (!P.offball) teamAsk('screenReady', s, h);
        }
        else if (G.time - P.at > 1.7) clearPick();
      } else if (P.phase === 'set') {
        if (!leftScreen) screenHit(P, h);
        const age = G.time - P.at;
        const leaves = drive && (pickPassed(P, drive) || segDist(s, h, drive) < 1.25);
        const slipped = P.handoff && !P.hit && age>=0.28 &&
          (P.read.passed || dist(h,s)>2.35 || age>=0.68);
        if (slipped || age >= (stretch ? 0.52 : 0.95) || P.hit && G.time >= P.release ||
            age >= 0.15 && (leftScreen || !P.hit && leaves)) releasePick(P);
      } else if (G.time - P.at > 2) clearPick();
      return;
    }
    const hm = mOf(h);
    if (!h || G.needClear || settingPost(h) || clearForLead(h) || G.time < T.nextPick || G.time - T.acquired < (hm === 'pnr' ? 0.35 : 0.6) ||
      (T.clock && G.shotClock < 4) || GM.distHoop(h) < 4.2 || Math.abs(h.x) > 5.3) return;
    const rip = teams(h.tm).find(p => identity(p) === 'rip' && !p.hasBall && !p.action);
    const rd = rip && teams(1 - h.tm).find(p => p.opp === rip);
    const rs = rd && nearest(teams(h.tm).filter(p => p !== rip && p !== h && p.ctrl === 'cpu' && canScreen(p)), rd);
    if (rs && identity(h) !== 'nash' && dist(rs, rd) < GM.K.lgScreenSeek) { startPick(rs, rip, rd); return; }
    if (hm === 'lone' || hm === 'rim' || hm === 'post') return;   // 单打 / 冲框 / 背打的回合不叫挡拆
    const scr = teams(h.tm).find((p) => mOf(p) === 'screen' && p.ctrl === 'cpu' && canScreen(p));
    const mover = teams(h.tm).find((p) => mOf(p) === 'move' && p.ctrl === 'cpu' && !p.hasBall && !p.action), md = mover && teams(1 - h.tm).find((q) => q.opp === mover);
    if (scr && md && hm !== 'pnr' && dist(scr, md) < GM.K.lgScreenSeek) { startPick(scr, mover, md); return; }   // 掩护手给无球跑位的队友做无球掩护
    // 真人仍可由球队安排挡拆；电脑持球的叫掩护必须经持球选择。
    const pair = h.ctrl !== 'cpu' && pickPair(h);
    if (pair) startPick(pair.s, h, pair.d);
  }
  // 拉开单打允许发起人先试探。推进停滞后队友可重新上提，真人叫挡仍走专用入口。
  function clearForLead(h) {
    const plan=benchFor(h.tm)?.plan;
    return plan?.attack==='iso' && (plan.core<0 || plan.core===h.id%3) && !h.ai.ballRead?.attack?.stuck;
  }
  function pickPair(h, onCatch = false) {
    if (clearForLead(h)) return null;
    const hm = mOf(h), d = teams(1 - h.tm).find(q => q.opp === h) || (onCatch ? defOf(h) : null);
    if (!d || d.off || dist(h, d) >= (onCatch || hm === 'pnr' ? 3.6 : 2.8)) return null;
    if (!onCatch && (hm === 'lone' || hm === 'rim' || hm === 'post' || Math.abs(h.x) > 5.3 ||
        G.time - T.acquired < (hm === 'pnr' ? 0.35 : 0.6))) return null;
    const players = teams(h.tm).filter(q => q !== h && q.ctrl === 'cpu' && canScreen(q));
    const fixed = !onCatch && (hm === 'pnr' || hm === 'org' || hm === 'three') &&
      players.find(q => mOf(q) === 'screen' && dist(q,d) < 6);
    const s = fixed || nearest(players.filter(q => q.cutUntil <= G.time && dist(q,d) < (onCatch || hm === 'pnr' ? 5 : 4.2) &&
      (onCatch || hm === 'pnr' || q.r.str * 0.55 + q.tendency.move * 0.45 > 0.66 || shooter(q) && q.tendency.move > 0.74)), d);
    return s ? {s,d} : null;
  }
  function pickInput(p) {
    const P = T.pick;
    if (!P || P.s !== p) return null;
    if (P.phase === 'set') return A.zeroInp();
    if (p.ctrl !== 'cpu') return null;
    if (P.phase === 'approach') { const spot = pickSpot(P); return go(p, spot.x, spot.y, true); }
    if (P.phase === 'roll') {
      const pass = T.pass;
      const incoming = pass?.to === p;
      const spot = incoming && pass.sx != null ? { x: pass.sx, y: pass.sy } : incoming && pass.route?.pop ? pass.route.spot : P.spot;
      const o = go(p, spot.x, spot.y, !P.pop || dist(p, spot) > 2.6, P.pop ? null : 'roll');
      if (!incoming) {
        // 持球人临时改线时先让一步；球已经传来则保持接球路线。
        const h = P.h, ahead = pickBallPath(h);
        const vx = ahead.x - h.x, vy = ahead.y - h.y, dd = vx * vx + vy * vy;
        const spacing = P.pop && stretchPick(p) && h.ctrl !== 'cpu' && dd >= 0.85 ** 2;
        const u = spacing ? clamp(((p.x - h.x) * vx + (p.y - h.y) * vy) / dd, 0, 1) : 0.4;
        const dx = p.x - lerp(h.x, ahead.x, u), dy = p.y - lerp(h.y, ahead.y, u), n = Math.hypot(dx, dy);
        const width = spacing ? 1.98 : 1.75;
        if (n > 0.01 && n < width) {
          const x = dx / n, y = dy / n;
          // 赶来掩护的惯性还在把人带进突破线，先沿垂线让开再追外弹点。
          if (spacing && p.vx*x + p.vy*y < -0.2) return { ...o, mx:x, my:y };
          const give = (spacing ? 0.64 : 0.45) * clamp((width - n) / 0.65, 0, 1) - (o.mx * x + o.my * y);
          if (give > 0) {
            const vx = o.mx + give * x, vy = o.my + give * y, len = Math.max(1, Math.hypot(vx, vy));
            o.mx = vx / len; o.my = vy / len;
          }
        }
      }
      return o;
    }
    return P.pop ? go(p, P.side * 6.65, 8.8, false) : go(p, P.side * 0.95, 11.3, true);
  }
  // 掩护还在路上，用小步把领防带到挡点。起点固定，不能追着移动中的领防一路运走。
  function leadScreen(P, spot) {
    const { h, s, d, side } = P;
    const a = P.start ??= { x:h.x, y:h.y };
    const l = GM.distHoop(a) || 1, x = (hoop.x-a.x)/l, y = (hoop.y-a.y)/l;
    const left = dist(s,spot), space = dist(h,d);
    const skill = clamp((h.r.hnd-.5)*2,0,1);
    const across = side * (0.52 + .32*skill);
    const depth = clamp((space-1.55)*.65,-.28,.52);
    const o = go(h, clamp(a.x+y*across+x*depth,-6.85,6.85), clamp(a.y-x*across+y*depth,.85,13), false);
    const pace = h.stam < GM.K.ai_cb_stMin ? .16 : clamp(.22+.16*skill+.18*(1.6-left),.23,.56);
    o.mx *= pace; o.my *= pace;
    return o;
  }
  // 持球人读掩护人的两侧肩膀：两段都要走得通。有新的封路才换边；可以借掩护急停，也能拒绝掩护走另一侧。
  function pickHandler(p, rolling = false) {
    const P = T.pick, K = GM.K;
    if (!P || P.h !== p || P.offball || G.needClear || lastLook() || p.action || p.stun || p.post || p.dribDead || p.z > 0.05) return null;
    if (P.manualUse) return manualPickHandler(P, p);
    if (P.phase === 'approach') {
      const s = pickSpot(P), d = dist(p, s);
      if (benchFor(p.tm) && d <= 2.8) return leadScreen(P,s);
      if (d > 2.8) return go(p, lerp(p.x, s.x, 0.33), lerp(p.y, s.y, 0.33), false);
      return A.zeroInp();
    }
    if (!(P.phase === 'set' || rolling && P.phase === 'roll' && P.read && G.time - P.at < 0.55)) return null;
    const lead = K.t3oDriveLead * (0.55 + 0.65 * p.tendency.iq), old = P.read, s = P.planted || P.s;
    const routes = [-1, 1].map(side => {
      const {gate,out,passed,entry} = pickShoulder(P,p,side);
      const room = Math.min(laneRoom(p, p, entry, lead), laneRoom(p, gate, out, lead));
      // 算掩护人本身的身体宽度，不能把穿过掩护人的路线当成空档。
      const body = Math.max(0, 0.8 - segDist(s, p, entry));
      const value = room - 1.45 * body - 0.12 * dist(p, entry) + (side === P.side ? 0.12 : 0);
      return { side, entry, room, value, passed };
    });
    let R = old;
    if (!R) {
      const best = routes[0].value > routes[1].value ? routes[0] : routes[1];
      R = P.read = { side: best.side, at: G.time + orgReact(p) * 0.68, crossed: false };
    }
    const curr = routes.find(q => q.side === R.side), alt = routes.find(q => q.side !== R.side);
    let use = curr, cross = false;
    if (!P.hit && !R.passed && !R.crossed && G.time >= R.at && alt.value > curr.value + 0.32 && alt.room > curr.room + 0.18) {
      R.side = alt.side; R.crossed = true; use = alt;
      cross = p.r.hnd > 0.72 && p.cd <= 0 && !p.prev.a3 && dist(P.d, p) < 2.35;
    }
    if (use.passed && !R.passed) { R.passed = true; rememberPickEdge(P); }
    const o = go(p, use.entry.x, use.entry.y, use.room > K.t3oDriveGap);
    if (cross && (o.mx || o.my)) { o.a3 = true; o.dx = o.mx; o.dy = o.my; }
    return o;
  }
  // 绕肩点只用来转向，不能像跑到接球点那样提前收步。
  function screenStride(p, q, fast) {
    const o = go(p, q.x, q.y, fast);
    if (fast && Math.hypot(o.mx, o.my) > 0.2) o.sprint = true;
    return o;
  }
  // 站定时的肩位同时供选边和出挡使用。顺下或外弹时，挡点不跟着掩护人跑。
  function pickShoulder(P,p,side) {
    const s = P.planted || P.s, len = GM.distHoop(s) || 1, hx = (hoop.x - s.x) / len, hy = (hoop.y - s.y) / len;
    const point = (forward,width) => ({
      x: clamp(s.x + hx * forward + side * hy * width, -6.95, 6.95),
      y: clamp(s.y + hy * forward - side * hx * width, 0.7, 13.1)
    });
    const gate = point(-0.27,0.93), out = point(1.9,1.38);
    const forward = (p.x-s.x)*hx + (p.y-s.y)*hy, across = side*((p.x-s.x)*hy - (p.y-s.y)*hx);
    const passed = forward > 0.03 && across > 0.55;
    return {gate,out,len,forward,across,passed,point,entry:passed || dist(p,gate)<0.55 ? out : gate};
  }
  function pickExit(P,p) {
    const R=P.read, lane=pickShoulder(P,p,R.side);
    if (lane.passed && !R.passed) { R.passed=true; rememberPickEdge(P); }
    // 过肩后只迈到能看清协防的位置。绝不能折返追已经走过的入口。
    if (R.closed || lane.forward>=1.05 || lane.across>=2.65) { R.closed=true; return null; }
    const spot=lane.across>1.45 ? lane.point(1.9,lane.across) :
      R.passed || lane.across>.78 && lane.forward>-.85 ? lane.out : lane.entry;
    const step=Math.min(1,1.45/Math.max(.01,dist(p,spot)));
    const next={x:lerp(p.x,spot.x,step),y:lerp(p.y,spot.y,step)};
    const open=q=>laneRoom(p,p,q,.16)>.8 && !passMates(p).some(m=>m!==P.s && segDist(m,p,q)<.8);
    const r=p.r, shoot = (arc(p.x,p.y) ? r.three : r.mid);
    const drop = teams(1-p.tm).some(q=>q!==P.d && !q.off && GM.distHoop(q)<2.7 &&
      dist(q,p)>3.3 && segDist(q,p,hoop)<1.55);
    const pull = mOf(p)!=='rim' && (shoot>=.78 && shoot>=Math.max(r.lay,r.dunk)-.04 ||
      drop && shoot>=.74 && p.tendency.shot>=.65);
    const clear = open(next);
    if (clear && (!pull || lane.across<.62 || lane.forward<-.85)) return screenStride(p,spot,true);
    // 大个上提堵住内侧，沿原肩再横运一步找挡投，不能绕回领防面前。
    // 横移落点要留在本人的射程里，长两分和三分都必须重新检查实际扑防。
    const width=2.95, range=shotRange(p)-.25;
    const depth=lane.len-Math.sqrt(Math.max(0,range*range-width*width));
    const wide=lane.point(Math.max(lane.forward,depth,pull ? -.45 : .32),width);
    if (lane.across>.45 && dist(p,wide)>.5 && open(wide)) return screenStride(p,wide,true);
    if (clear) return screenStride(p,spot,true);
    R.closed=true;
    return null;
  }
  function manualPickHandler(P, p) {
    const R = P.manualUse, K = GM.K, s = P.planted;
    if (R.closed) return null;
    const dh = GM.distHoop(p), len = GM.distHoop(s) || 1;
    const hx = (hoop.x - s.x) / len, hy = (hoop.y - s.y) / len;
    const ahead = (p.x - s.x) * hx + (p.y - s.y) * hy;
    const lateral = (p.x - s.x) * hy - (p.y - s.y) * hx;
    const lead = K.t3oDriveLead * (0.55 + 0.65 * p.tendency.iq);
    const stop = () => { R.closed = true; return null; };
    if (!R.passed) {
      const routes = [-1, 1].map(side => {
        const point = (f, w) => ({ x: clamp(s.x + hx * f + side * hy * w, -7, 7), y: clamp(s.y + hy * f - side * hx * w, 0.7, 13.25) });
        const gate = point(-0.25, 0.97), out = point(Math.min(1.5, len * 0.55), 1.15);
        const past = ahead >= 0.12 && lateral * side >= 0.62 || lateral * side >= 0.78 && dist(p, gate) < 0.58;
        const room = Math.min(laneRoom(p, p, past ? out : gate, lead), laneRoom(p, gate, out, lead));
        const body = Math.max(0, 0.82 - segDist(s, p, gate));
        // 领防追这条出口会撞到挡人的身体，且接下来有空间，才是更好的借挡肩。
        const shield = R.d.off ? 0 : 0.62 * clamp((1.14 - segDist(s, R.d, out)) / 0.56, 0, 1);
        const value = room + shield - body * 1.7 - 0.19 * dist(p, gate) + (past ? 0.24 : 0);
        return { side, gate, room, value, body, past };
      });
      const best = routes[0].value >= routes[1].value ? routes[0] : routes[1];
      if (!R.side) R.side = best.side;
      else if (!R.changed && R.side !== best.side && G.time - R.at > orgReact(p) * 0.66) {
        const old = routes.find(q => q.side === R.side);
        if (best.value > old.value + 0.34 && best.room > old.room + 0.18) { R.side = best.side; R.changed = true; }
      }
      const route = routes.find(q => q.side === R.side);
      if (!route.past) {
        if (route.body > 0.46 || route.room < 0.35 && G.time - R.at > 0.36) return stop();
        return screenStride(p, route.gate, route.room > 0.8);
      }
      R.passed = true; R.goAt = G.time; rememberPickEdge(P);
    }
    // 越过肩后目标随比赛走，不在掩护人前两米的固定点刹停。
    const f = A.finPlan(p), inside = dh < 2.7;
    if (G.time - R.goAt > 0.58 || dh < 0.78) return stop();
    const lane = catchLane(p, lead, defOf(p));
    const close = { x: p.x + f.h.x * Math.min(1.65, f.d), y: p.y + f.h.y * Math.min(1.65, f.d) };
    const clear = laneRoom(p, p, close, lead * 0.6) > (inside ? 0.68 : 0.85);
    // 这里只走掩护路线，框下终结由持球选择发起。
    if (!clear && (inside || lane.room < K.t3oDriveGap * 0.67)) return stop();
    return screenStride(p, clear ? close : lane, true);
  }
  function blocksPass(q, from, p, radius = .7) {
    const dx = p.x - from.x, dy = p.y - from.y, d2 = Math.max(0.25 ** 2, dx * dx + dy * dy);
    const u = ((q.x - from.x) * dx + (q.y - from.y) * dy) / d2;
    return u > 0.15 && u < 0.92 && Math.hypot(q.x - from.x - dx * u, q.y - from.y - dy * u) < radius;
  }
  const passRisk = (from, p) => teams(1 - from.tm).some(q => !q.off && !(q.stun > 0) && blocksPass(q, from, p));
  function passRead(from, p) {
    const d = Math.max(0.25, dist(from, p));
    const width = gap(p), three = arc(p.x, p.y), close = GM.distHoop(p) < 2.5;
    const risk = passRisk(from, p), rolling = rollReady(T.pick, from, p, width, risk);
    const m = from.ctrl === 'cpu' && mOf(p), dH = m === 'seal' && defOf(p);
    const fit = m === 'seal' && GM.distHoop(p) < 3.2 ? 0.6 * (p.r.post || 0) + clamp(2 * (p.h - (dH ? dH.h : p.h)), 0, 0.6) :
      m === 'cut' && p.cutUntil > G.time ? 0.5 : m === 'move' && T.pick?.offball && T.pick.h === p && T.pick.phase === 'curl' && three ? 0.5 : 0;   // 按队友本回合想要的球：要位、空切、绕掩护出来
    const dblOpen = from.hasBall && width > 2.5 && doubled(from) ? GM.K.t3DblV * (0.4 + 0.6 * from.tendency.vision) : 0;   // 被包夹时被放空的队友更值钱
    // 队友举手要球。三对三大脑按实际头向判断，旧版仍按身体方向。
    const cE = p.callT != null ? G.time - p.callT : 9, turn = bearing(from,p) - (T.brain ? PH.headYaw(from) : from.face);
    const call = GM.K.t3oCallV > 0 && cE >= 0 && cE < 1 && Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 0.7 + 2.5 * from.tendency.vision ?
      GM.K.t3oCallV * (1 - cE) * (0.4 + 0.6 * from.tendency.vision) * (mOf(from) === 'lone' ? 0.5 : 1) : 0;
    const value = call + dblOpen + fit + Math.min(3, width) * (0.31 + 0.24 * from.tendency.vision) + (three ? p.r.three * 0.8 : close ? p.r.lay * 0.8 : p.r.mid * 0.25) - 0.06 * d - (risk ? 1.5 : 0) + (G.needClear && three ? 3 : 0) + (rolling ? 1.3 : 0) + (PH.B5 ? PH.B5.passV(from, p, d) : 0);
    return { p, value, width, risk, rolling, call };
  }
  function manualRollRead(h) {
    const P = T.manualRoll, s = P?.s;
    if (P?.h !== h || !s || s.ctrl === 'cpu' || s.off || s.stun || s.action || !P.spot || dist(s, P.spot) < 0.44 ||
        dist(s, h) > 7 || dist(s, h) < 1.5 || GM.distHoop(s) > 4.7 || !A.passRecoveryReady(h)) return false;
    // 松键不是顺下指令：必须由真人已经跑向篮筐，且前方有干净的接球空间。
    const dh = GM.distHoop(s) || 1, velocity = ((hoop.x - s.x) * s.vx + (hoop.y - s.y) * s.vy) / dh;
    if (velocity < 1.35 || gapSoon(s) < 1.35 || passRisk(h, s)) return false;
    const f = A.finPlan(h), blocked = teams(1 - h.tm).some(q => !q.off && q.stun < 0.2 && cutsOffRim(h, q, f));
    return blocked ? s : null;
  }
  // 真人从挡人点向外跑才算外弹；跑向篮下、还在挡人或只松了 B 都不算。
  function popRead(h) {
    const P = T.pick, M = T.manualRoll, cpu = P?.h === h && P.phase === 'roll' && P.pop;
    const s = cpu ? P.s : M?.h === h && M.s;
    if (!s || s.off || s.stun || s.action || s.screen3) return null;
    let foot = s;
    if (cpu) {
      if (P.planted && dist(s,P.planted) < 0.55 && dist(s,P.spot) > 0.65) return null;
    } else {
      if (!M.spot || dist(s,M.spot) < 0.62) return null;
      const gain = GM.distHoop(s) - GM.distHoop(M.spot);
      const around = arc(s.x,s.y) && gain >= -0.15 && dist(s,h) - dist(M.spot,h) > 0.75;
      if (gain < 0.32 && !around) return null;
    }
    // 球在路上时外弹人还会走：按球程看落脚点，只给到他照现在的速度能到的地方。
    const arrival = Math.min(GM.K.t3oDriveLead, A.passTime(h,dist(h,s),'chest') + 0.07);
    const dt = Math.min(arrival, 1.65 / Math.max(1,s.speed));
    if (s.speed > 1.2) {
      const k = cpu ? Math.min(dt,dist(s,P.spot)/s.speed) : dt;
      foot = Object.assign(Object.create(s), { x:s.x+s.vx*k, y:s.y+s.vy*k, vx:0, vy:0 });
    }
    if (Math.abs(foot.x) > 7.35 || foot.y < 0.45 || foot.y > 13.3 || dist(h,foot) < 1.5 ||
        !popShot(s,foot) || cpu && arc(foot.x,foot.y) !== arc(P.spot.x,P.spot.y) || !jumpWindow(foot, { pop:true, arrival })) return null;
    return { s, foot, blocked:passRisk(h,foot) };
  }
  // 射手到了、回传角度却短暂被追防人挡住：边运边挪半步，下一拍再看。不能挪开就正常找别的机会。
  function passAngle(h, foot) {
    const lead = GM.K.t3oDriveLead, len = dist(h,foot), dx=(foot.x-h.x)/len, dy=(foot.y-h.y)/len;
    const defs = teams(1-h.tm).filter(q=>!q.off && q.stun<=0.15);
    const next = defs.map(d=>({x:d.x+d.vx*lead,y:d.y+d.vy*lead}));
    let best, room = 0.55;
    for (const side of [-1,1]) {
      const spot = { x:h.x+side*dy*1.25, y:h.y-side*dx*1.25 };
      if (Math.abs(spot.x)>7.15 || spot.y<0.65 || spot.y>13.2 || next.some(q=>blocksPass(q,spot,foot))) continue;
      const space = laneRoom(h,h,spot,lead);
      if (space>room) { room=space; best=spot; }
    }
    return best;
  }
  function target(from, inp, turn) {
    if (inp && from.ctrl !== 'cpu') {
      const v = inp.passView;
      const aim = PH.PassAim.choose(from, teams(from.tm), inp.mx || 0, inp.my || 0,
        v && ((q, dx, dy) => ({ x: dx - v[0] * dy, y: v[1] * dy })), turn);
      if (aim) return { ...aim, via: 'stick' };
    }
    let best = { p: null, value: -Infinity };
    for (const p of teams(from.tm)) {
      if (p === from || p.off || cornerReturn(from, p) || emptyReturn(from, p)) continue;
      const read = passRead(from, p);
      if (read.value > best.value) best = read;
    }
    return best;
  }
  // 看得见与送得准是两项本事。护球主要影响受压出手；徽章只补各自擅长的一项。
  function alleyPasser(from) {
    const t = from.tendency, B = PH.B5, badge = k => B && !B.dry ? B.tier(from, k) * (PH.T5?.TV?.['t5_b5k_' + k] ?? 1) / 4 : 0;
    const heat = clamp((2 - gap(from)) / 1.55, 0, 1), fatigue = clamp((52 - from.stam) / 52, 0, 1);
    const vision = clamp(0.50 * t.vision + 0.33 * t.passIQ + 0.12 * t.accuracy + 0.05 * from.r.hnd + 0.035 * badge('needle'), 0, 1);
    const touch = clamp(0.58 * t.accuracy + 0.23 * t.passIQ + 0.12 * from.r.hnd + 0.07 * t.vision + 0.04 * badge('dimer')
      - heat * (0.06 + 0.17 * (1 - from.r.hnd)) - fatigue * 0.09, 0, 1);
    return { vision, touch, heat };
  }
  const alleyLead = q => GM.K.t3AlleyLead + 0.025 * (0.78 - q.lift);
  const alleyEndZ = (q, lead) => clamp(q.reach + 0.62 * q.vz * lead, 2.28, 3.16);
  const alleyArc = (ap, t) => Math.min(ap, Math.max(0.26, 0.64 * t * t * PASS_G / 8));
  const groundWindup = (accuracy,kind,d) => PH.PassMotion.prep(lerp(PH.T5?.TV?.t5_pass_wSlow ?? 0.2, PH.T5?.TV?.t5_pass_wFast ?? 0.06, clamp((accuracy * 100 - 69) / 40 + 0.5, 0, 1)),kind,d);
  const passLowEnough = (b, d) => b.z <= d.z + d.h + 0.35;
  // 看吊球刚离手的低段。守方现在封住球路、按他的惯性到时也仍够得到，才算封死出口。
  // 使用未抽误差的计划弧线；不代抽真实截传，也不为持球人预知防守人之后的输入。
  function alleyOutletClosed(from, spot, duration, profile, passDist) {
    const airborne = from.z > 0.05, start = airborne ? G.ball : A.catchPt(from), path = dist(start, spot);
    const windup = airborne ? 0 : groundWindup(from.tendency.accuracy);
    const guards = [];
    for (const q of teams(1 - from.tm)) {
      if (q.off || q.stun) continue;
      const radius = A.passReach(q, from, 'alley');
      if (dist(start, q) <= path * 0.55 + radius) guards.push({ q, radius });
    }
    if (!guards.length) return false;
    const ap = A.passProfiles.alley.ap * clamp((passDist - 1) / 5, 0.3, 1);
    const plan = { kind: 'alley', oop: true, t: 0, duration, x: start.x, y: start.y,
      z: airborne ? start.z : Math.min(A.alleyProfile(from).reach - 0.18, start.z + 0.45), tx: spot.x, ty: spot.y,
      tz: alleyEndZ(profile, alleyLead(profile)), ap: alleyArc(ap, duration) };
    // 原版经理人的贴身包夹，球飞到 1/8 时可能已越过肩头。只把这之前的低段细分为四段。
    for (let i = T.manager && !T.brain ? 1 : 4; i <= 16; i += i < 4 ? 1 : 2) {
      const ahead = duration * i / 32, pt = passPoint(plan, ahead), t = windup + ahead;
      for (const { q, radius } of guards) if (passLowEnough(pt, q) && dist(q, pt) < radius &&
        Math.hypot(q.x + q.vx * t - pt.x, q.y + q.vy * t - pt.y) < radius) return true;
    }
    return false;
  }
  function alleyRead(from, to, passer = null) {
    if (!to || to === from || to.tm !== from.tm || to.off || to.stun || to.action || G.needClear) return null;
    const d = GM.distHoop(to), gapPass = dist(from, to), K = GM.K;
    if (d > K.t3AlleyRange || to.y > hoop.y + 0.12 || gapPass < 1.05 || gapPass > 11.5) return null;
    const cx = (hoop.x - to.x) / (d || 1), cy = (hoop.y - to.y) / (d || 1);
    const into = (to.vx || 0) * cx + (to.vy || 0) * cy;
    const roll = T.pick?.s === to && T.pick.phase === 'roll' && !T.pick.pop;
    if (d > 3.1 && into < 1.25 && !roll) return null;
    passer ||= alleyPasser(from);
    const { vision, touch, heat } = passer, duration = clamp(A.passTime(from, gapPass, 'alley'), 0.44, 1.05);
    const lead = (duration + 0.10) * (0.35 + 0.51 * vision);
    let x = to.x + (to.vx || 0) * lead + cx * 0.18, y = Math.min(hoop.y - 0.22, to.y + (to.vy || 0) * lead + cy * 0.18);
    const run = Math.max(0, into), remain = GM.distHoop({ x, y });
    if (d >= 0.95 && (remain < 0.98 || (x - hoop.x) * cx + (y - hoop.y) * cy > 0)) { x = hoop.x - cx * 0.98; y = hoop.y - cy * 0.98; }
    else if (into < 0 && remain > Math.max(0.98, d)) {
      // 横切带着离筐速度时保留接球侧，吊点不再顺着惯性把终结者带得离筐更远。
      const k = Math.max(0.98, d) / remain;
      x = lerp(hoop.x, x, k); y = Math.min(hoop.y - 0.22, lerp(hoop.y, y, k));
    }
    if (GM.distHoop({ x, y }) > 3.25) return null;
    const spot = { x, y }, reach = A.alleyProfile(to);
    let pressure = 0, lane = 0, planted = false, closing = 0, fronted = false;
    for (const q of teams(1 - to.tm)) if (!q.off && !q.stun) {
      const e = Math.min(0.36, duration), nx = q.x + (q.vx || 0) * e, ny = q.y + (q.vy || 0) * e;
      const close = Math.min(dist(q, spot), Math.hypot(nx - x, ny - y) + 0.12);
      closing = Math.max(closing, clamp((dist(q, spot) - close) / 1.35, 0, 1) * clamp(1 - close / 3.1, 0, 1));
      const rim = Math.min(GM.distHoop(q), GM.distHoop({ x: nx, y: ny }) + 0.2);
      const read = 0.45 * q.r.blk + 0.30 * q.r.intD + 0.25 * q.tendency.help;
      pressure = Math.max(pressure, clamp(1 - close / 2.14, 0, 1) * (0.68 + 0.32 * read), clamp(1 - rim / 1.85, 0, 1) * (0.55 + 0.43 * read));
      if (rim < 1.35 && close < 2.3 && q.r.blk >= 0.80 && rim < GM.distHoop(spot) + 0.15) {
        pressure = Math.max(pressure, 0.57 + 0.16 * read);
        planted ||= GM.distHoop(q) < 1.35;
      }
      if (blocksPass(q, from, spot)) {
        if (dist(q, from) < gapPass * 0.55) lane = Math.max(lane, q.z > 0.23 || q.action?.type === 'block' ? 0.36 : 0.15);
        else if (close < 2.5 && GM.distHoop(q) > GM.distHoop(spot) + 0.8 && !(q.z > 0.23 || q.action?.type === 'block')) fronted = true;
      }
    }
    const finish = 0.48 * Math.max(to.r.dunk, to.r.sdunk * 0.94, to.r.lay * 0.91) + 0.27 * reach.lift + 0.25 * reach.hands;
    const quality = touch;
    const value = finish + 0.12 * Math.min(4, run) + quality * 0.30 - 0.94 * pressure - lane - Math.max(0, gapPass - 6) * 0.06;
    const outletClosed = from.ctrl === 'cpu' && alleyOutletClosed(from, spot, duration, reach, gapPass);
    const cutClosed = from.ctrl === 'cpu' && alleyCutClosed(from, to, duration, reach);
    return { ...spot, p: to, duration, into, run, pressure, lane, closing, planted, fronted, outletClosed, cutClosed, finish, vision, quality, heat, value };
  }
  // 抛球前也看接球人能不能跑过去。只估计起跳前的一小段，不预知之后的摇杆或防守决策。
  function alleyCutClosed(from, p, duration, reach) {
    const speed = Math.hypot(p.vx, p.vy), body = GM.K.bdR;
    if (speed < 2) return false;
    const horizon = Math.min(0.48, duration + groundWindup(from.tendency.accuracy) - alleyLead(reach));
    const cross = [];
    for (const q of G.players) {
      if (q === p || q === from || q.off || q.stun || q.z > 1.1) continue;
      const dx = q.x - p.x, dy = q.y - p.y, vx = q.vx - p.vx, vy = q.vy - p.vy, d = Math.hypot(dx, dy);
      if ((dx*p.vx + dy*p.vy) / speed < -body * 0.25) continue;
      const t = clamp(-(dx*vx + dy*vy) / Math.max(0.01, vx*vx + vy*vy), 0, horizon);
      const near = Math.hypot(dx + vx*t, dy + vy*t), foe = q.tm !== p.tm;
      if (t <= 0 || d - near < body * 0.12) continue; // 同速伴跑和正在让路都不封空接。
      if (foe && near < body && (near < body * 0.82 || Math.hypot(dx + vx*horizon, dy + vy*horizon) < body)) return 'contact';
      const across = Math.abs(p.vx * q.vy - p.vy * q.vx) / speed;
      if (near < body * GM.K.t3AlleyCutRoom && across > speed * 0.4) cross.push({ t, foe });
    }
    // 两人几乎同拍横穿起跳路线：至少一名是对手，才把这段狭缝当作拥堵。
    for (const a of cross) for (const b of cross) if (a !== b && a.foe && Math.abs(a.t - b.t) <= body / speed) return 'traffic';
    return false;
  }
  function alleyTarget(from, inp) {
    const passer = alleyPasser(from), list = teams(from.tm).map(to => alleyRead(from, to, passer)).filter(Boolean);
    const v = inp?.passView, mx = inp?.mx || 0, my = inp?.my || 0;
    if (PH.PassAim.directed(mx, my)) {
      const aim = PH.PassAim.choose(from, list.map(p => p.p), mx, my, v && ((q, dx, dy) => ({ x: dx - v[0] * dy, y: v[1] * dy })));
      if (aim) return { p: aim.p, via: 'stick' };
      return { p: null };
    }
    const call = T.request?.kind === 'alley' && T.request.h === from && T.request.until > G.time ? T.request.p : null;
    return list.find(q => q.p === call) || list.sort((a, b) => b.value - a.value)[0] || { p: null };
  }
  function aiAlley(S, read, requested = false, feed = null) {
    if (!read || read.planted || read.outletClosed || T.clock && G.shotClock < read.duration + 0.34) return 0;
    const K = GM.K, { p, vision, quality, finish, run, heat } = read;
    if (read.cutClosed) {
      // 留出一步确认人已穿出拥堵，避免速度刚转向一帧又马上抛。
      if (read.cutClosed === 'traffic') (S.cutClearAt ||= {})[p.id] = G.time + clamp(K.bdR / Math.max(2, p.speed), 0.08, 0.18);
      return 0;
    }
    if (G.time < S.cutClearAt?.[p.id]) return 0;
    const skill = clamp((0.60 * vision + 0.40 * quality - 0.45) / 0.51, 0, 1);
    const risk = read.pressure + read.lane + 0.13 * read.closing;
    if (risk >= 0.72 || K.t3AlleyAiFreq <= 0 || finish < (requested ? 0.65 : 0.70) + 0.09 * (1 - skill)) return 0;
    // 每段连续机会只作一次选择。要球能提示接应点，但不会每帧重抽，或压过守筐的人。
    const seen = S.lobLooks || (S.lobLooks = {}), now = G.time;
    let look = seen[p.id];
    if (!look || now - look.last > 0.33) look = seen[p.id] = { at: now, roll: A.rnd() };
    look.last = now;
    const margin = K.t3AlleyAiRisk + 0.23 * (skill - 0.72) - 0.08 * (1 - finish) - 0.07 * heat;
    // 低视野偶尔漏看正往落点补的防守人，球出手后仍按真实站位飞行和拦截。
    const seenRisk = risk - read.closing * 0.24 * (1 - skill);
    // 已经持球看到人迎框跑，或接应人就在干净的口袋主动要球，不必从这一帧重新等完整反应时间。
    const clearLead = clamp(1 - seenRisk * 2, 0, 1) * (requested ? 0.22 : 0.14) * clamp((run - 0.55) / 1.8, 0, 1);
    const reaction = Math.max(0, Math.max(0, 0.94 - skill) * (requested ? 0.23 : 0.29) - clearLead);
    if (seenRisk >= margin || now - look.at + 1e-6 < reaction) return 0;
    const chance = clamp(K.t3AlleyAiFreq * (0.10 + 1.08 * skill ** 0.78 + (requested ? 0.14 : 0)
      + 0.09 * clamp((run - 2) / 2, 0, 1) - 0.24 * seenRisk - 0.12 * heat), 0, 1);
    // 用前面同一次判断的随机数。视野和准确度决定能否把握机会，传球偏好只调选择意愿。
    // 顺下人全速摆脱、地面难送而篮下高点干净时，允许好的传手更常给空接。
    const free = feed && !feed.ground && !read.pressure && gap(p)>2.65 && read.lane<=.15 && run>4.5;
    let rate = 1;
    if (feed?.roll) {
      // 默认意愿从三成连续升到七成。传手能力决定起点，受压、终结能力和高低线路决定这球怎么给。
      const t = feed.from.tendency, ability = A.passAbility(t);
      const feel = .6 + .8 * Math.sqrt(clamp((ability - .75) / .06, 0, 1));
      const target = clamp(1 + 1.4 * (finish - .92), .75, 1);
      const route = free ? 1.35 : feed.ground ? 1 : 1.15;
      rate = K.t3AlleyRoll * feel * target * (.5 + .5 * t.pass) * route;
    } else if (feed) {
      const touch = skill * skill * clamp((finish - .64) / .30, 0, 1);
      const high = !feed.ground && GM.distHoop(read) < 2.35 && (read.lane > 0 || read.fronted || passRisk(feed.from,p));
      const over = high ? clamp((run-3)/3,0,1) * clamp((finish-.82)/.12,0,1) *
        clamp((skill-.60)/.24,0,1) * clamp((.32-seenRisk)/.16,0,1) : 0;
      // 低位线路被封，顺下人已甩开防守、篮下无人时，抛球是直接的得分机会。
      rate = K.t3AlleyFeed * (.15 + touch + (high && free ? 14 * skill * finish : 5 * over)) * feed.from.tendency.pass;
    }
    if (look.roll >= chance * rate || read.value < (requested ? 0.79 : 0.91) + 0.14 * (1 - skill)) return 0;
    if (benchFor(p.tm) && run>1.65 && p.r.dunk>0.8 && seenRisk<0.22 && skill>0.45 && GM.distHoop(read)<2.1)
      return 1.46+0.12*skill;
    return (requested ? 1.16 : 1.10) + 0.20 * skill + 0.13 * clamp((run - 0.6) / 2.4, 0, 1) +
      0.11 * (finish - 0.7) - 0.22 * seenRisk;
  }
  function askAlley(p, h) {
    if (!h || h === p || h.tm !== p.tm || G.needClear || p.stun || GM.distHoop(p) > GM.K.t3AlleyRange + 1 ||
        T.request?.kind === 'alley' && T.request.p === p && T.request.until > G.time) return;
    T.request = { p, h, at: G.time, until: G.time + 1.15, kind: 'alley' };
    A.float('空接', p, '#9ef0ff', 0.8);
  }
  function sendQueued(h, command) {
    const { inp, to, via } = command;
    if (inp.passKind === 'alley' && !alleyRead(h, to)) { A.float('空接路线未打开', h, '#ffc388', 0.8); return true; }
    if (!send(h, to, inp.passKind)) return false;
    if (T.dish?.from === h) T.dish.record = { via, at: command.at, input: command.input, aimInput: command.aimInput };
    else PH.TAPE?.pass?.(G, h, to, T.pass.kind, via, command);
    if (inp.giveGo) { T.giveGo = { p: h, to, until: G.time + 2.5 }; A.float('传切', h, '#9ef0ff', 2); }
    return true;
  }
  function declineCall() {
    A.float('暂不传球', T.request.p, '#ffd24a', 1);
    T.request = null;
  }
  // 持球提示与实际出球共用距离、接应空间和近筐条件。传球风险仍走原来的拦截判断。
  function signatureTarget(from, to, route, d) {
    if (d < 2.5) return false;
    if (route === 'dish') return gap(to) > 1.45;
    if (route === 'outlet') return d >= 5;
    return route === 'feed' && (GM.distHoop(to) <= 5.2 ||
      identity(from) === 'isiah' && gap(from) < 1.7 && gap(to) > 1.45);
  }
  function signaturePassReady(from) {
    const route = A.legacyRoute(from);
    if (!route || !from.hasBall || from.action || !A.passRecoveryReady(from)) return false;
    return G.players.some(to => to !== from && to.tm === from.tm && !to.off &&
      !cornerReturn(from,to) && signatureTarget(from,to,route,dist(from,to)));
  }
  function send(from, to, kind = 'chest', exchange = null, delivery = null) {
    const air = PH.AirPass.timing(from);
    const interrupt = delivery?.route === 'movePass' && T.brain && from.ctrl === 'cpu' &&
      !G.needClear && !T.pass && !T.dish && !exchange && kind !== 'alley' && A.canPassFromMove(from);
    if (!to || to.off || to.tm !== from.tm || from === to || !from.hasBall || from.action && !air && !interrupt || !A.passRecoveryReady(from) || G.phase !== 'live' || (!delivery && cornerReturn(from, to))) return false;
    const alley = kind === 'alley' ? delivery?.alley || alleyRead(from, to) : null;
    if (kind === 'alley' && (!alley || alley.outletClosed || alley.cutClosed)) return false;
    const pocket = !delivery && !exchange && A.legendPass(from, to, kind);
    if (pocket?.roll) kind = 'bounce';
    if (air) {
      // 输入这帧就认准队友和早 / 晚窗口；球仍在手上，等转肩送臂结束时才传。
      const jump = from.action.type !== 'fake' || from.z > 0;
      const badgeState = PH.B5 ? PH.B5.passState(from, to, kind, jump) : null;
      const source = from.action.type, action = PH.AirPass.begin(from, to, from.action, delivery?.target);
      if (delivery?.wrap) {
        action.wrapSide = Math.sign(from.x-delivery.target.x);
        action.side = action.wrapSide>0 ? 'R' : 'L';
        action.style = 'wrap';
      }
      T.dish = { from, to, kind, pocket, air, jump, source, action, badgeState,
        delivery:delivery && {target:delivery.target,inStride:delivery.inStride} };
      from.finQ = null;
      return true;
    }
    const sent = launchPass(from, to, kind, pocket, null, alley, exchange, delivery);
    if (sent && interrupt) {
      // 已按实持手、当前球位和姿势启动传球。不能再执行上一个动作缓存的连招。
      from.action = from.buf = from.ib = from.finQ = null;
      from.lastMoveT = from.mvEndT = G.time;
    }
    return sent;
  }
  // 合球且暂时传不出去时，一人斜向迎球。接应人跑动和传球提前量共用一个落点。
  const reliefRoute = h => h?.dribDead && !G.needClear && !T.pick && !T.handoff && !T.request &&
    !T.manualRoll && h.ai?.ballRead?.attack?.relief;
  function showForPass(h) {
    if (T.pick || T.handoff || T.request || T.manualRoll || h.post || G.needClear) return null;
    const mates=passMates(h);
    let best, score=-Infinity;
    for (const q of mates) {
      const d=dist(h,q);
      if (!available(q) || q.cutUntil>G.time || q.screen3 || d<2.2 || d>12.5) continue;
      const x=(h.x-q.x)/d, y=(h.y-q.y)/d;
      for (const side of [-1,0,1]) {
        const spot={x:q.x+2.3*x+side*y*1.8, y:q.y+2.3*y-side*x*1.8};
        if (Math.abs(spot.x)>7.1 || spot.y<.7 || spot.y>13.2 || dist(h,spot)<1.8 || passRisk(h,spot) ||
            mates.some(m=>m!==q && dist(m,spot)<1.8) || laneRoom(q,q,spot,.2)<.6) continue;
        const value=gapSoon({...spot,tm:q.tm,vx:0,vy:0})-0.15*dist(h,spot);
        if (value>score) {best={q,spot};score=value;}
      }
    }
    return best;
  }
  function receiveRoute(from, to, kind) {
    if (to.ctrl !== 'cpu' || kind === 'alley') return null;
    const show=reliefRoute(from);
    if (show?.q===to) return {spot:show.spot};
    if (G.needClear) {
      if (from.ctrl==='cpu' && from.ai.boardOut) return boardRoute(from,to);
      // 已在线外的大空位要原地接球，不让清球跑位把人和传球提前量一起带离底角。
      if (from.ctrl === 'cpu' && arc(to.x,to.y) && gapSoon(to) >= GM.K.t3oCSGap) return { spot:{x:to.x,y:to.y} };
      return { spot: liftSpot(to, from), clear: true };
    }
    // 顺下和空切仍按篮下路线跑；跑位射手的终点按传球时已经在跑的路线锁定。
    const P = T.pick;
    if (P?.phase === 'roll' && P.pop && P.s === to && P.h === from) {
      const now = popReady(P, to) && dist(to, P.spot) > 1.25;
      return { spot: now ? { x: to.x, y: to.y } : P.spot, pop: true };
    }
    if (P?.phase === 'roll' && P.s === to) return null;
    if (to.cutUntil > G.time) {
      const cut=from.ai?.ballRead?.cut;
      return benchFor(from.tm) && cut?.q===to && cut.until===to.cutUntil && !cut.via ?
        {spot:cut.spot,cut:true} : null;
    }
    const S = to.o3, m = mOf(to), foot = { x: to.x, y: to.y };
    if (!(shooter(to) || m === 'move' || m === 'spot')) return null;
    if (benchFor(from.tm) && GM.distHoop(from)<5.6 && GM.distHoop(to)>4 &&
        gapSoon(to)>2.45 && jumpWindow(to,{early:true})) return {spot:foot};
    const outside = arc(foot.x, foot.y);
    // 站稳的空位射手不用继续追旧跑位点，避免把原本畅通的传球带进协防。
    if (outside && to.speed < 1 && gapSoon(to) >= GM.K.t3oCSGap && jumpWindow(to)) return { spot:foot };
    const staysOut = s => [0.25, 0.5, 0.75, 1].every(u => arc(lerp(foot.x, s.x, u), lerp(foot.y, s.y, u)));
    if (S?.spot && G.time - S.seen < 0.15 && arc(S.spot.x, S.spot.y)) {
      if (outside && !staysOut(S.spot)) {
        // 对侧目标要绕弧过去；接球时先留在当前一侧，别抄穿三分线。
        return { spot: foot };
      }
      return { spot: S.spot };
    }
    if (outside) {
      const lead = GM.K.t3oCSLead;
      const moving = { x: clamp(to.x + to.vx * lead, -7, 7), y: clamp(to.y + to.vy * lead, 0.7, 13.2) };
      return { spot: staysOut(moving) ? moving : foot };
    }
    return null;
  }
  // 传球预判和真正出手共用未计随机误差、徽章修正的球速与弧顶。
  function passFlight(t, d, kind, fk = 1) {
    const V = PH.T5 && PH.T5.TV, ua = clamp((t.accuracy * 100 - 69) / 40, -0.5, 0.5);
    let duration = Math.max(0.2, A.passTime({ tendency:t }, d, kind) / (PASS_ROLE[kind].v * fk));
    let ap = kind === 'chest' || kind === 'skip' ? A.passProfiles[kind].ap * Math.max(0.05, 1 - (V?.t5_pass_arc ?? 1.4) * ua) : A.passProfiles[kind].ap;
    if (kind === 'lob' || kind === 'alley') ap *= clamp((d - 1) / 5, 0.3, 1);
    if (kind === 'lob') duration = Math.max(duration, Math.sqrt(8 * ap / PASS_G));
    return { duration, ap };
  }
  // 交球前的防守判断和实际传球都按接应人绕向另一肩的速度算提前量。
  function handoffAim(t, to, turn, duration) {
    const wind = Math.min(.12, groundWindup(t.accuracy));
    const lead = (duration+wind)*(.55+.4*t.vision);
    const w = Math.min(1,lead*Math.hypot(to.vx,to.vy)/(dist(to,turn)||1));
    return {wind,x:to.x+(turn.x-to.x)*w,y:to.y+(turn.y-to.y)*w};
  }
  function canRecoverDish(from, to, action) {
    const dish = T.dish;
    if (!dish || dish.action !== action || to.stun) return false;
    const spot = dish.delivery?.target;
    if (!spot) return gapSoon(to) >= GM.K.t3JpOpen && !passRisk(from, to);
    // 领传已经选定跑动终点。检查能否跑到和接住，不能拿脚下位置的接投空位要求否决这条线。
    const flight = passFlight(from.tendency, dist(from, to), dish.kind);
    const wind = Math.max(0, action.releaseAt - action.t), eta = wind + flight.duration;
    const gather = action.inGather && action.bump;
    if (dist(to, spot) > .75 + clearSpeed(to) * eta || !gather && passRisk(from, spot)) return false;
    return !teams(1 - to.tm).some(d => {
      if (d.off || d.stun > eta) return false;
      if (gather) {
        // 收球跨步被撞，按剩余送臂和球飞行的时间验线。扑过头的身体不再静止堵住刚才的位置。
        const start = { x:from.x - d.vx*wind, y:from.y - d.vy*wind };
        const end = { x:spot.x - d.vx*eta, y:spot.y - d.vy*eta };
        if (segDist(d, start, end) < GM.K.bdR/2 + PH.render.BALL_R) return true;
      }
      const reach = A.passReach(d, from, dish.kind) * PASS_ROLE[dish.kind].reach + PH.render.BALL_R;
      return dist(d, spot) <= reach || Math.hypot(d.x + d.vx * eta - spot.x, d.y + d.vy * eta - spot.y) <= reach;
    });
  }
  function launchPass(from, to, kind, pocket, dish, read, exchange, delivery) {
    const air = dish ? dish.air : 0, LK = GM.K;
    const b = G.ball, t = from.tendency, d = dist(from, to), R = PASS_ROLE[kind];
    const alley = kind === 'alley' ? read || alleyRead(from, to) : null;
    if (kind === 'alley' && (!alley || alley.outletClosed || alley.cutClosed)) return false;
    // 花式传球：传球能力高、接球人在身侧/身后或突破中时按概率抽到背后传球 / 不看人传球（前摇短、更难读、能力越高越快）
    const off = Math.abs(Math.atan2(Math.sin(Math.atan2(to.y - from.y, to.x - from.x) - from.face), Math.cos(Math.atan2(to.y - from.y, to.x - from.x) - from.face)));
    const drive = GM.distHoop(from) < 5 && GM.distHoop({ x: from.x + (from.vx || 0) * 0.1, y: from.y + (from.vy || 0) * 0.1 }) < GM.distHoop(from) - 0.15;   // 正在冲向篮筐
    // 为转向横跑的接应人配步时，临时改成出手更快的花传会让球赶在人前面。
    let flash = kind === 'chest' && !exchange && !pocket && !air && from.z < 0.05 &&
      A.rnd() < clamp((t.pass - 0.7) * 2.5, 0, 0.6) * (off > 1 ? 1 : drive ? 0.7 : 0.25) &&
      !delivery?.turnLead ? (off > 1.6 ? 'btb' : 'nolook') : null;
    // 外分给定点接应人时，换成不转身的花传会改变出手位置。原路线安全而新路线能被截就保留胸传。
    if (flash && T.brain && from.ctrl==='cpu' && delivery?.target && !delivery.inStride && !dish && !G.needClear) {
      const start=A.catchPt(from), end=A.catchPt(to);
      for (const g of teams(1-from.tm)) {
        if (g.off || g.stun || g.action) continue;
        const reach=A.passReach(g,from,kind);
        if (segDist(g,start,end)<reach*PASS_ROLE.flash.reach && segDist(g,from,delivery.target)>=reach*R.reach) {
          flash=null;
          break;
        }
      }
    }
    const FR = flash ? PASS_ROLE.flash : null, fk = FR ? 1 + FR.vPass * clamp((t.pass - 0.7) / 0.3, 0, 1) : 1;
    // 弧线跟距离走：近距离高吊 / 空接不再拉满固定高度；吊球的飞行时间由弧线高度按重力定（最慢、最飘），平传弧线不超过飞行时间允许的高度
    const { duration, ap } = passFlight(t, d, kind, fk);
    let error = A.passErr(from, d, kind) * R.err * (FR ? FR.err : 1) * (pocket?.error ?? 1);
    const relocate = !air && !exchange && !alley && !pocket && !G.needClear && G.phase === 'live' &&
      identity(from) === 'nash' && !from.sk.cd && d >= 3 && gap(from) < 1.8 && gap(to) > 1.7;
    if (relocate) error *= .85;
    const playmaker = !air && !exchange && !alley && signatureTarget(from,to,A.legacyRoute(from),d);
    if (playmaker) error *= .82;
    if (from.sk.outletUntil > G.time && identity(from) === 'rodman') {
      if (!air && !exchange && kind !== 'alley') error *= .85;
      from.sk.outletUntil = null;
    }
    let drift = 0;
    if (dish?.jump) {
      // 空中分球准度：传球准确和视野越低越偏；身边贴着人、出手偏晚再加
      const dn = gap(from), spread = Math.sqrt(A.rnd());
      drift = LK.t3JpErr * (dish.action.balanceError || 0) * spread;
      error += LK.t3JpErr * (0.2 + 2.2 * Math.max(0, 0.85 - t.accuracy) + (dn < 1.2 ? 0.3 : dn < 2 ? 0.12 : 0) + 0.4 * dish.action.late) * (1.35 - 0.7 * t.vision) * spread + drift;
      T.cnt.jp = (T.cnt.jp || 0) + 1;
    }
    const angle = A.rnd() * Math.PI * 2;
    // 空中分球已完成送臂，不再叠地面传球前摇。
    // 侧翼改向领传的短暂配步已经计入传线预估，直接衔接送臂，不另留运球帧。
    const prepare = groundWindup(t.accuracy,kind,d) * (FR ? FR.windup : 1) + (delivery?.turnLead || 0);
    const meet = exchange && handoffAim(t,to,exchange.turn||exchange.spot,duration);
    const windup = air || from.z > 0.05 ? 0 : meet ? meet.wind : prepare;
    const motion = windup && !alley && !exchange && !flash && PH.PassMotion.styles[kind];
    const lead = (duration + windup) * (0.55 + 0.4 * t.vision) + (pocket?.lead || 0), aim = A.catchPt(to,motion && kind);
    const badgeState = dish ? dish.badgeState : PH.B5 ? PH.B5.passState(from, to, kind) : null;
    const postOut = !!from.post;
    const shown=motion && from.pose.showBall && PH.dishRig(from);
    delete from.pose.showBall;
    from.hasBall = false; from.post = false;
    if (!windup && !flash && !air) from.face = Math.atan2(to.y - from.y, to.x - from.x);
    // 接球人正跑向自己的无球点位：提前量不超过他离那个点的距离，球不会传到他要停下的位置后面
    // 高位手递手的接应点只负责触发交球。球离手时，传球提前量和接球人的跑位都看向另一肩。
    const route = exchange ? { spot: exchange.turn || exchange.spot, exchange: true } : delivery ? null : receiveRoute(from, to, kind);
    const sp = !delivery && to.ctrl === 'cpu' && to.o3 && G.time - to.o3.seen < 0.1 ? to.o3.spot : null;
    const lv = Math.hypot(to.vx || 0, to.vy || 0) * lead, lk = sp && lv > dist(to, sp) ? dist(to, sp) / lv : 1;
    let dx = (to.vx || 0) * lead * lk, dy = (to.vy || 0) * lead * lk;
    if (delivery) { dx = delivery.target.x - to.x; dy = delivery.target.y - to.y; }
    if (meet) {
      dx = meet.x-to.x; dy = meet.y-to.y;
    } else if (route) {
      const n = dist(to, route.spot), speed = route.clear ? clearSpeed(to) : Math.max(0, Math.hypot(to.vx, to.vy));
      const w = clamp(lead * speed / (n || 1), 0, 1);
      dx = (route.spot.x - to.x) * w; dy = (route.spot.y - to.y) * w;
    }
    const outside = !air && !alley && T.manualRoll?.s === to && popRead(from);
    const manualPop = !!outside && outside.s === to && !outside.blocked;
    T.pass = { from, to, kind, flash, air, postOut, groundFake: !!dish && !dish.jump, route, manualPop, pointC: A.highPostPass(from, GM.distHoop(from)), fromSpot: { x: from.x, y: from.y },
      x: b.x, y: b.y, z: b.z, x0: b.x, y0: b.y, z0: b.z, t: -windup, windup, duration, error, ap, tz: aim.z,
      tx: aim.x + dx + Math.cos(angle) * error, ty: aim.y + dy + Math.sin(angle) * error };
    if (dish?.source==='layup'||dish?.source==='dunk') T.pass.finishFeed=true;
    if (motion) {
      const k = shown || PH.dishRig(from);
      Object.assign(T.pass,{pose0:{...from.pose},face0:from.face, L:k.handL, R:k.handR});
      from.catchW = 0; from.catchHold = false;
    }
    if (delivery) {
      T.pass.delivery = { ...delivery.target };
      T.pass.inStride = !!delivery.inStride;
    }
    // 收球途中改传也把接应路线交还给大脑。跟随传出时选择的落点，不偷看球的随机偏差。
    else if (T.brain && dish && from.ctrl === 'cpu' && to.ctrl === 'cpu')
      T.pass.delivery = route ? { ...route.spot } : { x:to.x + dx, y:to.y + dy };
    if (T.brain || benchFor(from.tm)) {
      if (exchange?.side) { route.handoff=exchange.side; route.meet=exchange.spot; }
      // 已经收进禁区的协防人要看清球离手才转身回扑，其他人照常轮转、抢断。
      if (!G.needClear && !exchange && !alley && GM.distHoop(from)<5.8 &&
          GM.distHoop(to)>GM.distHoop(from)+1.3) {
        const help = T.cover?.helper || T.show?.d || defOf(to);
        if (help && !help.off && dist(help,to)>2.45 && dist(help,from)<3.35 &&
            GM.distHoop(help)<GM.distHoop(to)-1.45) {
          T.pass.help = {d:help, x:help.x+help.vx*0.16, y:help.y+help.vy*0.16,
            read:clamp(0.29-0.24*(help.r.dcon??help.r.def),0.055,0.2)};
        }
      }
      const last=T.lastPass;
      // 只记本次进攻最近三次接稳的地点与间距。球离手后 lastPass 会清空，接稳才交给下一人。
      if (T.brain && last?.to===from && !G.needClear && !exchange?.side && !last.exchange && G.time-last.at<3) {
        const touch={id:from.id, at:last.at, gap:last.catchGap, depth:last.catchDist, arc:last.catchArc};
        T.pass.recentCatches=[touch,...(last.recentCatches || []).slice(0,2)];
      }
      if (last?.to===from && last.from===to && G.time-last.at<3) T.pass.returns=(last.returns||0)+1;
    }
    const request = T.request;
    const manual = request?.manual && request.h === from && request.p === to && request.until > G.time;
    T.pass.invited = !G.needClear && (manual || A.invitedPass(G.teamAsk, from, to, G.time) || A.invitedPass(G.pickAsk, from, to, G.time));
    if (pocket) { T.pass.skill = 'nash'; A.fireSkill(from); }
    else if (relocate) A.fireSkill(from, '纳什 · 转移', true);
    else if (playmaker) A.fireSkill(from);
    if (flash) A.float(flash === 'btb' ? '背后传球' : '不看人传球', from, '#9ef0ff', 1.2);
    if (air && dish.source !== 'shot' && dish.source !== 'fake') A.float('突破分球', from, '#9ef0ff', 1.2);
    if (PH.B5) {
      Object.assign(T.pass, { badgeState, T: duration, er: error });
      PH.B5.pass(from, to, kind, T.pass, duration, null);
      T.pass.duration = T.pass.T; T.pass.error = T.pass.er;
    }
    if (drift > 0) {
      // 跟随跑动仍对准队友，撞偏的部分按徽章结算后的比例保留。能否伸手够回由接球判定负责。
      const miss = drift * T.pass.error / error;
      T.pass.drift = { x: Math.cos(angle) * miss, y: Math.sin(angle) * miss };
    }
    if (kind !== 'alley') T.pass.ap = Math.min(T.pass.ap, PASS_G * T.pass.duration * T.pass.duration / 8);   // 徽章提速后弧线同样不超过飞行时间允许的高度
    if (alley) {
      const P = T.pass, q = A.alleyProfile(to);
      const manual = !T.control && to.ctrl !== 'cpu';
      const plan = { ...alley, p: undefined, manual, lead: alleyLead(q),
        down: !!(T.inputs[to.id]?.oopDown || !T.inputs[to.id]?.k3 && T.inputs[to.id]?.a1) };
      P.duration = Math.max(0.44, P.duration, alley.sprint ? alley.duration : 0.88 * alley.duration);
      const touch = clamp((alley.quality - 0.45) / 0.53, 0, 1), hazard = clamp(alley.pressure + alley.lane + 0.45 * alley.heat, 0, 1);
      const err = P.error + (0.055 + 0.09 * hazard + (1 - touch) ** 1.7 * (0.28 + 0.85 * hazard + 0.10 * d)) * A.rnd();
      P.error = err;
      P.tx = clamp(alley.x + Math.cos(angle) * err, -7.45, 7.45);
      P.ty = clamp(alley.y + Math.sin(angle) * err, 0.3, 13.65);
      const heightError = Math.sin(angle) * Math.min(0.72, err * 0.60);
      P.tz = clamp(alleyEndZ(q, plan.lead) + heightError, 1.95, 3.78);
      // 同一个接球人也要看球送得怎样：准、好伸手且有空间才放宽真正的起跳判定。
      const delivery = clamp(0.70 * touch + 0.30 * alley.vision - 0.14 * Math.min(1, err) - 0.10 * hazard, 0, 1);
      const window = A.alleyWindow(to).width * (0.70 + 0.20 * q.hands + 0.16 * q.lift);
      plan.width = clamp(window * (0.46 + 0.64 * delivery) * (1 - 0.16 * hazard), 0.020, 0.135);
      if (manual) {
        plan.id = Math.round(G.time * 1000);
        // 在最早可能碰球前收完绿圈。好球原本就宽，宽限更多给难球。
        const limit = Math.max(0.04, plan.lead - 0.08);
        plan.width = Math.min(limit, plan.width + Math.min(LK.t3AlleyTap, Math.max(0, limit - plan.width) * 0.7));
      }
      plan.autoErr = manual ? 0 : (A.rnd() * 2 - 1) * LK.alleyCpu * (1.23 - 0.55 * alley.finish - 0.52 * delivery);
      plan.quality = clamp(alley.quality - 0.16 * err, 0, 1);
      P.oop = plan; updateAlleyCue(P);
      P.ap = alleyArc(P.ap, P.duration);
      A.alleyStat(from.id, 'alleyPass'); A.alleyStat(to.id, 'alleyTarget');
      T.cnt.alley = (T.cnt.alley || 0) + 1;
      if (from.ctrl === 'cpu') {
        const request = T.request?.kind === 'alley' && T.request.p === to ? T.request : null;
        PH.TAPE?.pass?.(G, from, to, 'alley', request ? 'alley-call' : 'alley-read', { at: request?.at ?? G.time });
      }
    } else if (kind === 'lob') {
      // 高吊的弧线和飞行时间按出手点到落点（含提前量）的距离定：接球人迎上来时近距离吊球不再按原距离飞得老高
      const P = T.pass;
      // 电脑接球人去落点接球（落点留在场内），落点只在附近跟人；真人接球人落点照旧一路跟人（见 passStep）
      if (to.ctrl === 'cpu') { P.sx = P.tx = clamp(P.tx, -6.9, 6.9); P.sy = P.ty = clamp(P.ty, 0.65, 12.8); }
      const dl = Math.hypot(P.tx - P.x, P.ty - P.y);
      P.ap = Math.min(P.ap, A.passProfiles.lob.ap * clamp((dl - 1) / 5, 0.3, 1));
      P.duration = Math.min(P.duration, Math.max(0.2, A.passTime(from, dl, kind) / R.v, Math.sqrt(8 * P.ap / PASS_G)));
    }
    Object.assign(b, { state: 'pass', holder: -1, lastTouch: from.id, wasShot: false, shot: null, trail: null, vx: 0, vy: 0, vz: 0, dead: false });
    if (!windup) passDeparture(T.pass);
    const ask = G.teamAsk;
    if (ask?.kind === 'call' && ask.from === to.id && ask.to === from.id && G.time - ask.at < 0.32) ask.answered = true;
    if (manual) PH.TAPE?.pass?.(G, from, to, kind, 'call', request);
    T.nextPass = G.time + 0.85; T.request = null; T.lastPass = null;
    return true;
  }
  function passDeparture(P) {
    A.sfx('pass');
    if (P.invited) P.replied = A.courtTalk('passReply', P.from, P.to);
  }
  const PASS_DRAG = { chest: 0.5, skip: 0.5, bounce: 0.4, lob: 0.25, alley: 0.25 };
  // 3V3 各种传球的定位：平传球速适中、最常用但最容易被断；击地最快但更吃传球准确和徽章（失误更大）；高吊最慢但最难被断；花式见 send
  // v 乘在共用的传球速度上，err 乘传球误差，reach 乘防守人的够球范围
  const PASS_ROLE = { chest: { v: 1, err: 1, reach: 1 }, skip: { v: 1, err: 1, reach: 1 }, bounce: { v: 1.55, err: 1.5, reach: 1 }, lob: { v: 1, err: 1, reach: 0.6 }, alley: { v: 1, err: 1, reach: 1 },
    flash: { windup: 0.45, err: 1.15, reach: 0.75, vPass: 0.25 } };
  const PASS_G = 16;   // 传球弧线用的重力（街机感，比真实重力略大）
  function clearDishes() {
    T.dish = null;
    clearAlley(T.pass);
    for (const p of G.players) if (p.action?.type === 'airPass' || p.pose?.passHands?.dish) PH.AirPass.cancel(p);
  }
  function clearAlley(P) {
    if (!P?.oop) return;
    P.to.oopCue = null;  // 增量快照要显式通知客机清除，不等下一份完整快照。
    if (P.to.pose?.passHands?.oop) delete P.to.pose.passHands;
    if (P.from.pose?.passHands?.oop) delete P.from.pose.passHands;
  }
  function updateAlleyCue(P) {
    const S = P.oop, p = P.to, left = P.duration - P.t;
    p.oopCue = (left > 0 || S.manual && S.drop) && !p.off ? { x: P.tx, y: P.ty, left, lead: S.lead, width: S.width, manual: S.manual && p.ctrl !== 'cpu',
      released: P.t >= 0, used: S.used ? P.finish.grade : '', id: S.id, tapLeft: S.tapLeft, span: P.duration + P.windup } : null;
  }
  // 接稳和空中出手是两件事。跑到位可以起跳摘球，只有想顺势上篮才掷一次概率。
  function tryAlleySave(P, left, o) {
    const S = P.oop, p = P.to, dx = P.tx - p.x, dy = P.ty - p.y, d = Math.hypot(dx, dy);
    const miss = Math.hypot(dx - p.vx * left, dy - p.vy * left);
    if (GM.K.t3AlleySave <= 0 || S.planted || d > 1.55 || miss > 1.06 ||
        d > 0.32 && (dx*p.vx + dy*p.vy < -0.45 || dx*o.mx + dy*o.my < -0.35*d) || G.needClear) return;
    const cover = Math.max(S.pressure, A.alleyWindow(p).pressure * 0.82);
    const chance = GM.K.t3AlleySave * S.quality * (0.50 + 0.50 * S.finish) * (1 - cover) * (1 - 0.45 * Math.min(1, miss)) /
      (1 + P.error);
    if (A.startAlleyReach(p, { x: P.tx, y: P.ty }, left)) {
      S.jumped = true;
      P.finish = { error: null, grade: A.rnd() < chance ? 'save' : 'gather' };
    }
  }
  // 错过最高接球点后仍可点一下救球。只预测下落途中手能到的球，不移动落点或扩大手臂。
  function reachFallingAlley(P) {
    const b = G.ball, p = P.to, r = A.alleyProfile(p);
    if (b.vz >= 0 || b.z <= r.reach || p.action || p.z > 0.05) return false;
    for (const t of [0.10, 0.15, 0.20]) {
      const x = b.x + b.vx*t, y = b.y + b.vy*t, z = b.z + b.vz*t - 0.5*PASS_G*t*t;
      const miss = Math.hypot(x - p.x - p.vx*t, y - p.y - p.vy*t);
      if (z > r.reach && z <= r.reach + r.vz*t - 0.5*A.GP*t*t && miss < 0.68 + t*1.65)
        return A.startAlleyReach(p, { x,y }, t);
    }
    return false;
  }
  function alignAlleyAtRelease(P) {
    const S = P.oop, p = P.to, max = GM.K.t3AlleyAim;
    if (!S.manual || !max || S.planted || Math.hypot(p.vx, p.vy) < 1.7) return;
    const read = alleyRead(P.from, p);
    if (!read || read.into < 0.6 || read.outletClosed || read.cutClosed || read.planted ||
        read.lane > S.lane + 0.10 || read.pressure > Math.min(0.68, S.pressure + 0.18)) return;
    const dx = read.x - S.x, dy = read.y - S.y, d = Math.hypot(dx, dy);
    if (d < 0.18) return;
    const k = Math.min(1, max * (0.55 + 0.45 * S.vision) / d);
    // 抬手时接球人可能改变切入方向；只把原来的传球偏差带到新落点，离手后球路锁定。
    const x = clamp(P.tx + dx * k, -7.45, 7.45), y = clamp(P.ty + dy * k, 0.3, 13.65);
    if (alleyOutletClosed(P.from, { x, y }, P.duration, A.alleyProfile(p), dist(P.from, p))) return;
    P.tx = x; P.ty = y;
    S.pressure = Math.max(S.pressure, read.pressure);
  }
  function alleyAlign(P, o, point) {
    const p = P.to, S = P.oop, x = point.x - p.x, y = point.y - p.y;
    const speed = Math.hypot(p.vx, p.vy), d = Math.hypot(x, y), stick = Math.hypot(o.mx || 0, o.my || 0);
    return !S.planted && S.pressure < 0.68 && speed >= 1.7 &&
      x * p.vx + y * p.vy >= -0.12 * d * speed &&
      (stick < 0.25 || x * o.mx + y * o.my >= -0.25 * d * stick);
  }
  function alleyInput(P, o) {
    const S = P.oop, p = P.to, left = P.duration - P.t, down = !!(o.oopDown || !o.k3 && o.a1);
    const manual = S.manual && p.ctrl !== 'cpu', press = down && !S.down;
    S.down = down;
    if ((left > 0 || manual && S.drop) && !p.off) {
      const e = S.lead - left, ae = Math.abs(e), point = { x: P.tx, y: P.ty };
      if (manual) {
        if (!S.used && (press || S.id != null && o.oopTap === S.id)) {
          S.used = true; S.tapLeft = left;
          S.tapGreen = P.t >= 0 && ae <= S.width;
          P.finish = { error: e, grade: S.tapGreen ? 'green' : 'ok' };
        }
        // 先点就记住，最佳拍再起跳；错过最佳拍也可在来球够得着时出手。松键不参与判定。
        if (!p.stun && !S.jumped && P.t >= 0) {
          if (S.used && left <= S.lead && left > 0.065 && dist(p, point) < 0.94 + left * 6.2) {
            S.jumped = A.startAlleyReach(p, point, left, alleyAlign(P, o, point));
            if (S.jumped && e > S.width) P.finish.grade = 'ok';
          } else if (S.used && S.drop && reachFallingAlley(P)) { S.jumped = true; P.finish.grade = 'ok'; }
          else if (!S.used && left > 0.065 && left <= S.lead - Math.min(0.055, S.width * 0.5)) tryAlleySave(P, left, o);
        }
      } else if (!p.stun && P.t >= 0 && !S.used && left <= clamp(S.lead - S.autoErr, 0.14, S.lead + 0.09)) {
        // 终结失准也要尝试起跳接球。被挡住时可在剩余起跳窗口内重试，不能反复掷判定。
        if (left > 0.065 && dist(p, point) < 0.94 + left * 6.2 && A.startAlleyReach(p, point, left, alleyAlign(P, o, point))) {
          S.used = S.jumped = true;
          const error = Math.abs(S.autoErr) > ae ? S.autoErr : e;
          P.finish = { error, grade: Math.abs(error) <= S.width ? 'green' : Math.abs(error) <= S.width * GM.K.alleyOk ? 'ok' : 'bad' };
        }
      }
    }
    if (p.ctrl === 'cpu' && !p.action) {
      const point = { x: P.tx, y: P.ty }, d = dist(p, point);
      // 空接要在球到前起跳，只在会过早跑到时收小步幅，留出空中的最后一段。
      const early = T.brain && P.delivery && S.run>1.25 && left>S.lead &&
        dist(p,P.delivery)<(left-S.lead)*p.speed;
      o = early
        ? meetInput(p,P.delivery,left-S.lead*.55)
        : d < 0.23 ? A.zeroInp() : go(p, point.x, point.y, d > 2 || d > Math.max(0.1, left) * 4);
    }
    return { ...o, a1: false, a2: false, a3: false, dx: 0, dy: 0, screen: false, padFin: false };
  }
  function missedAlley(P) {
    const b = G.ball, p = P.to;
    if (P.oop.tapGreen && p.ring && p.ctrl !== 'cpu') A.float('按准了 · 没接到', p, '#ffe1a6', 1);
    clearAlley(P); T.missedPass = P.from; T.pass = null;
    A.looseBall({ x: b.x, y: b.y, z: b.z }, b.vx, b.vy, b.vz || 0, P.from.id, 'alley');
  }
  function alleyCatchStep(P, left) {
    const q = P.oop, p = P.to, b = G.ball;
    if (p.off || p.stun > 0.25) { if (left <= 0) missedAlley(P); return; }
    const rising = p.action?.type === 'alleyReach';
    if (!rising && left > 0.12) return;
    const miss = dist(b, p), r = A.alleyProfile(p);
    const w = clamp(rising ? p.action.t / 0.12 : (0.16 - left) / 0.125, 0, 1);
    const reach = rising || miss <= 1.14 ? A.alleyHands(p, b, w, true) : Infinity;
    if (miss <= 1.14 && reach <= PH.render.BALL_R && left <= 0.075) {
      const timing = P.finish || (P.finish = { error: null, grade: 'bad' });
      q.pressure = Math.max(q.pressure, 0.82 * A.alleyWindow(p).pressure);
      const skill = clamp(0.55 * q.quality + 0.24 * r.hands + 0.21 * r.lift - reach * 0.38 - P.error * 0.23, 0.1, 1);
      if (timing.grade === 'bad' && q.pressure > 0.4 && reach > PH.render.BALL_R * 0.8 && A.rnd() < (1 - r.hands) * q.pressure * GM.K.alleyFumble) { missedAlley(P); return; }
      q.caught = skill;
      catchPass(P, miss); return;
    }
    if (left <= 0) {
      // 正在追下落球时让接球手做完这一下。没跟过来或球已低过腰就转争抢，防守人仍可先触球。
      const closing = (b.x - p.x)*p.vx + (b.y - p.y)*p.vy > 0;
      const chasing = q.manual && p.ctrl !== 'cpu' && (q.used || q.jumped) && (miss < 0.8 || closing);
      const contested = left < -0.32 && chasing && teams(1 - p.tm).some(d => !d.off && !d.stun &&
        dist(d, b) < Math.min(miss, GM.K.bdR) && b.z < d.z + A.alleyProfile(d).reach);
      if (miss > 1.5 || left < -0.32 && (!chasing || contested) || b.z < 1.03) missedAlley(P);
      else q.drop = true;  // 预定接球点没有碰撞，球继续按原有速度飞行。
    }
  }
  // 实际弹道和抢断预判用同一个取点；预判不越过这段传球的末端。
  function passArc(P) {
    return P.kind === 'bounce' ? P.ap : Math.max(P.ap, 0.6 * 9.8 * P.duration ** 2 / 8);
  }
  function passPoint(P, ahead = 0) {
    if (P.ext) {
      const E = P.ext, t = E.t + ahead;
      if (ahead > 0 && t > E.T) return null;
      const a = A.catchPt(P.to,P.pose0 && P.kind), w = clamp(t / E.T, 0, 1);
      return { x: lerp(E.x, a.x, w), y: lerp(E.y, a.y, w), z: lerp(E.z, a.z, w) };
    }
    if (ahead > 0 && P.t + ahead > P.duration) return null;
    const u = clamp((P.t + ahead) / P.duration, 0, 1), k = PASS_DRAG[P.kind] || 0;
    const s = k ? (1 - Math.exp(-k * u)) / (1 - Math.exp(-k)) : u;
    const end = P.kind === 'alley' && !P.oop ? Math.min(A.passProfiles.alley.tz, P.to.h + 0.5) : P.tz;
    return { x: lerp(P.x, P.tx, s), y: lerp(P.y, P.ty, s), s,
      z: A.passHeight(P.kind, P.z, end, passArc(P), u) };
  }
  function claimPass(P, d, touch) {
    const { from } = P;
    G.stats[d.id].stl++; G.stats[from.id].tov++; A.spop(d, 'stl'); A.legacyRecovery(d); learn(from, from.m3on, -GM.K.aiPlTurn);
    if (touch) Object.assign(G.ball, touch.at);
    A.passIntercept(d, A.interceptionTeam(), touch?.hand);
    A.pickup(d, 'intercept');
    if (!touch) A.float('抢断传球', d, '#7dff8a', 1);
    A.vo(d, 'steal', 'pri'); if (A.vic) A.vic(from, 'stolen');
  }
  // 与场上头部绘制使用同一个朝向。触球前的位置和当前球位都要可见，
  // 避免从背后飞过肩膀的球刚出现在眼前就被吸住。侧视只减弱自动截传。
  function passSight(P, d, old, dt, u, automatic=false) {
    if (d.stun || d.ctrl === 'cpu' && (d.ai?.dm?.lapse > 0 || P.help?.d === d && P.t < P.help.read)) return 0;
    const f = PH.headYaw(d);
    const b = G.ball, dx = b.x - old.x - d.vx * dt, dy = b.y - old.y - d.vy * dt;
    const x = b.x - d.x - (1 - u) * dx, y = b.y - d.y - (1 - u) * dy;
    const alignment = angle => {
      const fx = Math.cos(angle), fy = Math.sin(angle);
      const cosine = (x, y) => (x * fx + y * fy) / (Math.hypot(x, y) || 1);
      return Math.min(cosine(x, y), cosine(x - dx * 0.06 / dt, y - dy * 0.06 / dt));
    };
    // 眼睛已追上球时，脚和髋也得来得及迎向球路。转头本身不扩大自动截传范围。
    const view = alignment(f);
    return clamp((!automatic || d.pose.neckYaw==null ? view : Math.min(view,alignment(PH.torsoYaw(d)))) / 0.55, 0, 1);
  }
  // 用相对位移扫过骨架上的实体，保留最先碰到的球面。伸手距离不算身体厚度。
  function passBody(P, old, dt) {
    const b = G.ball, dx = b.x - old.x, dy = b.y - old.y, dz = b.z - old.z;
    let hit = null;
    for (const d of G.players) {
      if (d.off || d.tm === P.from.tm || P.tried?.has(d.id)) continue;
      const vx = dx - d.vx * dt, vy = dy - d.vy * dt, vz = dz - d.vz * dt;
      if (Math.abs(b.x - d.x) > 1 + Math.abs(vx) || Math.abs(b.y - d.y) > 1 + Math.abs(vy)) continue;
      const a = vx * vx + vy * vy + vz * vz;
      if (a < 1e-10) continue;
      const k = PH.rig(d, d.pose, false), width = clamp(d.r.bw || 1, 0.85, 1.3);
      function test(center, size) {
        const x = b.x - center[0] - vx, y = b.y - center[1] - vy, z = b.z - center[2] - vz;
        const approach = x * vx + y * vy + z * vz;
        if (approach >= 0) return;
        const r = PH.render.BALL_R + size, c = x * x + y * y + z * z - r * r;
        const disc = approach * approach - a * c;
        if (disc <= a * (r * r - (r - 0.025) ** 2)) return; // 只擦到衣角的球顺着球路走。
        const u = Math.max(0, (-approach - Math.sqrt(disc)) / a);
        if (u > 1 || hit && u >= hit.u) return;
        // 已经看到来球的防守人仍走原有的伸手窗口，没截住可以让球过去。
        if (passSight(P, d, old, dt, u) > 0) return;
        const nx = x + u * vx, ny = y + u * vy, nz = z + u * vz, len = Math.hypot(nx, ny, nz);
        if (len < 1e-6) return;
        hit = { d, u, nx: nx / len, ny: ny / len, nz: nz / len, vx: vx / dt, vy: vy / dt, vz: vz / dt,
          at: { x: old.x + dx * u, y: old.y + dy * u, z: old.z + dz * u } };
      }
      for (let i = 0; i <= 3; i++) test(k.pelvis.map((v, j) => lerp(v, k.chest[j], i / 3)), 0.145 * width);
      test(k.head, 0.125);
      for (const side of ['L', 'R']) {
        test(k['sh' + side], 0.075 * width);
        if (Math.min(b.z, old.z) > k.pelvis[2] + 0.25) continue;
        const hip = k['hip' + side], knee = k['knee' + side], foot = k['foot' + side];
        test(hip, 0.08 * width);
        test(hip.map((v, j) => (v + knee[j]) / 2), 0.08 * width);
        test(knee, 0.065 * width);
        test(foot.map((v, j) => (v + knee[j]) / 2), 0.055 * width);
        test(foot, 0.055 * width);
      }
    }
    return hit;
  }
  function deflectPass(P, hit) {
    const { d, at, nx, ny, nz, vx, vy, vz } = hit;
    // 法向速度按体格和力量反弹，切向速度衰减，擦碰会顺着原球路偏出去。
    const hard = clamp(0.6 * (d.r.str - 0.4) + 0.75 * ((d.r.bw || 1) - 0.85), 0, 1);
    const normal = vx * nx + vy * ny + vz * nz, tangent = 0.44;
    const impulse = -(tangent + 0.18 + 0.26 * hard) * normal;
    const x = d.vx + tangent * vx + impulse * nx, y = d.vy + tangent * vy + impulse * ny;
    const z = d.vz + tangent * vz + impulse * nz;
    clearAlley(P); clearPick(); P.to.catchIn = 0;
    T.pass = T.lastPass = T.handoff = T.giveGo = T.manualRoll = T.passQueue = T.request = null;
    T.missedPass = P.from;
    A.looseBall(at, x, y, clamp(z, -4, 3), d.id, 'passTip');
    G.ball.wasShot = false;
    A.sfx('poke');
  }
  function passContact(P, old, dt, passive) {
    if (!(dt > 0)) return false;
    P.readHand = null;
    const body = passBody(P, old, dt), end = body?.u ?? 1;
    const hand = A.passStealHit(P, old, dt, end, (d, u) => passSight(P, d, old, dt, u) > 0);
    if (hand) { claimPass(P, hand.p, hand); return true; }
    if (passive || !P.ext && !P.oop?.drop) {
      // 只在来球进入截传范围的前半段判断一次。高速传球可能在一帧内越过正面。
      const { from, kind } = P, b = G.ball;
      let pick = null;
      for (const d of G.players) {
        if (d.tm === from.tm || d.off || d.stun || d.action || A.passStealBlocked(d, P) || P.tried?.has(d.id)) continue;
        const dx = b.x - old.x - d.vx * dt, dy = b.y - old.y - d.vy * dt;
        const x = b.x - d.x - dx, y = b.y - d.y - dy, v2 = dx * dx + dy * dy, toward = -(x * dx + y * dy);
        if (toward <= 0 || Math.hypot(x, y) > 1.5 + Math.sqrt(v2) * (1 + 0.1 / dt)) continue;
        const reach = A.passReach(d, from, kind) * PASS_ROLE[kind].reach * (P.flash ? PASS_ROLE.flash.reach : 1);
        const disc = toward * toward - v2 * (x * x + y * y - reach * reach);
        if (disc <= 0) continue;
        const u = Math.max(0, (toward - Math.sqrt(disc)) / v2);
        if (u > end) {
          // 只预摆手臂，不提前掷数或确权。看不见球的人保持原防守动作。
          const lead = (u - 1) * dt;
          if (!body && lead <= 0.1 && lead < (P.readHand?.lead ?? Infinity) &&
              passSight(P, d, old, dt, 1) > 0 && passSight(P, d, old, dt, u) > 0) {
            const z = b.z + (u - 1) * (b.z - old.z);
            if (z > d.z + d.h * 0.32 && z < d.z + d.h + 0.15)
              P.readHand = { d, lead, at: [b.x + dx * (u - 1), b.y + dy * (u - 1), z] };
          }
          continue;
        }
        if (!passive || pick && u >= pick.u) continue;
        const at = { x: lerp(old.x, b.x, u), y: lerp(old.y, b.y, u), z: lerp(old.z, b.z, u) };
        if (!passLowEnough(at, d)) continue;
        const sight = passSight(P, d, old, dt, u, true);
        if (!sight) continue;
        // 够球半径只负责筛选。用有限臂长试摆接球姿势，至少一只手碰到球面才可接稳。
        const hands = catchGrip(d, [at.x, at.y, at.z], 1, true);
        const k = PH.dishRig({ ...d, pose: { ...d.pose, passHands: hands } });
        const gap = h => Math.hypot(h[0] - at.x, h[1] - at.y, h[2] - at.z);
        if (Math.min(gap(k.handL), gap(k.handR)) <= PH.render.BALL_R) pick = { d, u, reach, sight, at, hands };
      }
      if (pick) {
        const { d, reach, sight, at } = pick;
        (P.tried || (P.tried = new Set())).add(d.id);
        const first = A.passCatchCh(P, d, reach);
        if (PH.B5) PH.B5.passChance(P.badgeState, first);
        first.ch *= sight * A.passRisk(P);
        P.int = first;
        if (A.rnd() < first.ch) {
          Object.assign(b, at);
          d.pose.passHands = pick.hands;
          claimPass(P, d);
          d.catchHold = true; d.catchW = 1;
          return true;
        }
      }
    }
    if (!body || P.tried?.has(body.d.id)) return false;
    deflectPass(P, body);
    return true;
  }
  function passStep(dt) {
    const P = T.pass, b = G.ball;
    if (!P) return;
    const { from, to, kind } = P, px = b.x, py = b.y, old = { x: px, y: py, z: b.z };
    P.t += dt;
    if (P.oop?.drop) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += (b.vz - 0.5 * PASS_G * dt) * dt; b.vz -= PASS_G * dt;
      b.spin += dt * 10;
      if (passContact(P, old, dt, false)) return;
      alleyCatchStep(P, P.duration - P.t);
      return;
    }
    if (P.pose0 && !P.faced) {
      // 保留真正的离手帧。前摇最后不足一帧的部分平摊到收臂各帧，避免球顿一下。
      if (dt<=0) return;
      P.prepSpan ??= dt*Math.ceil(P.windup/dt - 1e-8);
      const w = P.t >= -1e-9 ? 1 : clamp((P.windup+P.t)/P.prepSpan,0,1);
      const turn = Math.atan2(to.y-from.y,to.x-from.x)-P.face0;
      from.face = P.face0 + Math.atan2(Math.sin(turn),Math.cos(turn))*w;
      const H = PH.PassMotion.send(P,w), S = PH.PassMotion.styles[kind];
      P.x = b.x = lerp(P.x0,H[0],w); P.y = b.y = lerp(P.y0,H[1],w); P.z = b.z = lerp(P.z0,H[2],w);
      const hand = (start,s) => [lerp(start[0],H[0]+s*.104*Math.sin(from.face),w),
        lerp(start[1],H[1]-s*.104*Math.cos(from.face),w),lerp(start[2],H[2],w)];
      from.pose.passHands = { L:hand(P.L,-1),R:hand(P.R,1),send:kind,follow:.14+S.follow };
      if (w===1) { P.t = 0; P.faced = true; passDeparture(P); }
      return;
    }
    if (P.t < 0) {
      // 出手准备：球从运球手平滑收到传球人胸前，再从这里出手
      const g = A.catchPt(from), w = clamp(1 + P.t / P.windup, 0, 1), bk = P.flash === 'btb' ? 0.35 * Math.sin(Math.PI * w) : 0;
      if (P.oop) g.z = Math.min(A.alleyProfile(from).reach - 0.18, g.z + 0.45);
      b.x = lerp(P.x0, g.x, w) - Math.cos(from.face) * bk; b.y = lerp(P.y0, g.y, w) - Math.sin(from.face) * bk; b.z = lerp(P.z0, g.z, w);   // 背后传球：球从身后绕过去
      P.x = b.x; P.y = b.y; P.z = b.z;
      if (P.oop) A.alleyHands(from, b, w);
      if (P.flash) return;   // 花式传球不转身看接球人
      const turn = Math.atan2(to.y - from.y, to.x - from.x) - from.face;
      from.face += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt / (dt - P.t));   // 收球时转身面向接球人，出手时正好转到（不在按键那一帧瞬间扭过去）
      return;
    }
    if (!P.faced) {
      P.faced = true;
      if (!P.flash && !P.air) from.face = Math.atan2(to.y - from.y, to.x - from.x);
      if (P.oop && P.windup) alignAlleyAtRelease(P);
      if (P.windup) passDeparture(P);   // 收球动作结束，球第一次离手
      if (P.oop && P.windup) {
        // 抬手收球到可见的掌面才抛；保留离手帧，下帧再走原来的弧线。
        A.alleyHands(from, b, 1);
        const k = PH.dishRig(from), palm = h => Math.hypot(h[0] - b.x, h[1] - b.y, h[2] - b.z);
        const h = palm(k.handL) < palm(k.handR) ? k.handL : k.handR, w = Math.min(1, PH.render.BALL_R / (palm(h) || 1));
        P.x = b.x = lerp(h[0], b.x, w); P.y = b.y = lerp(h[1], b.y, w); P.z = b.z = lerp(h[2], b.z, w);
        P.t = 0; return;
      }
      P.t = Math.max(P.t, dt);
    }   // 空中送球由上身转向；普通传球收球后正对队友
    if (P.oop && !P.air) {
      if (P.t < 0.12) {
        const u = 1 - P.t / 0.12;
        A.alleyHands(from, { x: P.x + Math.cos(from.face) * 0.27, y: P.y + Math.sin(from.face) * 0.27, z: P.z + 0.23 }, u);
      } else if (from.pose.passHands?.oop) delete from.pose.passHands;
    }
    const aim = A.catchPt(to,P.pose0 && kind);
    // 传球最后一段先看扑防；换防、接偏或临时封路仍以接到时为准。
    if (!P.scan && !P.oop && !G.needClear && benchFor(to.tm) && to.ctrl==='cpu' &&
        P.duration-P.t <= .18 && arc(to.x,to.y)) {
      const mark = nearest(teams(1-to.tm).filter(q=>!q.off && !q.stun),to);
      if (mark) P.scan = { mark, gap:dist(mark,to), at:G.time };
    }
    if (P.ext || P.duration - P.t < 0.25) to.catchIn = G.time + 0.05;
    if (P.ext) {
      // 偏球：接球人伸手把球够回来（球按原速飞到手上），不瞬间吸到身上
      P.ext.t += dt;
      const w = Math.min(1, P.ext.t / P.ext.T);
      const point = passPoint(P);
      b.x = point.x; b.y = point.y; b.z = point.z;
      b.vx = (b.x - px) / dt; b.vy = (b.y - py) / dt;
      if (passContact(P, old, dt, false)) return;
      if (w === 1) catchPass(P, P.miss);
      else if (to.off || to.stun > 0.3) { T.pass = null; T.missedPass = from; A.looseBall({ x: b.x, y: b.y, z: b.z }, b.vx * 0.2, b.vy * 0.2, 0, from.id); }
      return;
    }
    const u = Math.min(1, P.t / P.duration);
    // 领传先对准移动中的接球手位。越接近到球时刻越以实际手位为准，保留原有误差修正速度上限。
    if (P.inStride && P.kind!=='bounce' && !P.oop && to.ctrl==='cpu' && !to.stun) {
      const left=Math.max(0,P.duration-P.t), d=dist(to,P.delivery);
      const lead=Math.min(1,Math.hypot(to.vx,to.vy)*left/(d||1));
      aim.x+=(P.delivery.x-to.x)*lead;
      aim.y+=(P.delivery.y-to.y)*lead;
    }
    const dx = aim.x + (P.drift?.x || 0) - P.tx, dy = aim.y + (P.drift?.y || 0) - P.ty, correction = Math.min(1, (Math.hypot(to.vx || 0, to.vy || 0) + (P.air && !P.groundFake ? 0.3 : 1) * (2 + 5 * from.tendency.accuracy)) * dt / (Math.hypot(dx, dy) || 1));   // 追得上跑动中的接球人，准确度只决定收回偏差的快慢
    if (!P.oop) { P.tx += dx * correction; P.ty += dy * correction; }
    if (P.sx != null && to.ctrl === 'cpu') {   // 高吊传给电脑：落点最多跟人挪 t3LobDrift 米，球路不在空中拐弯
      const ox = P.tx - P.sx, oy = P.ty - P.sy, o = Math.hypot(ox, oy), r = GM.K.t3LobDrift;
      if (o > r) { P.tx = P.sx + ox / o * r; P.ty = P.sy + oy / o * r; }
    }
    if (!P.oop && u > 0.4) P.tz += clamp(aim.z - P.tz, -4 * dt, 4 * dt);
    // 出手最快、空气阻力下逐渐减速（到手时约为出手速度的 6 成），平均速度 / 飞行时间不变；高度按时间走抛物线，至少有重力该有的弧度
    const point = passPoint(P), s = point.s;
    b.x = point.x; b.y = point.y; b.z = point.z;
    b.vx = (b.x - px) / dt; b.vy = (b.y - py) / dt; b.spin += dt * 10;
    if (P.oop) {
      b.vz = (b.z - old.z) / dt;
      if (u === 1) {
        // 最后一帧通常只剩半步。取原抛物线末端切速并走完余下时间，避免帧率改变漏接球路。
        const k = PASS_DRAG.alley, v = k / (Math.expm1(k) * P.duration), extra = P.t - P.duration;
        b.vx = (P.tx - P.x) * v; b.vy = (P.ty - P.y) * v;
        b.vz = (P.tz - P.z - 4 * passArc(P)) / P.duration;
        b.x += b.vx * extra; b.y += b.vy * extra; b.z += (b.vz - 0.5 * PASS_G * extra) * extra;
        b.vz -= PASS_G * extra;
      }
    }
    if (kind === 'bounce' && u >= 0.55 && !P.bounced) { P.bounced = true; A.sfx('bounce'); }
    if (passContact(P, old, dt, s > 0.12)) return;
    if (P.oop) { alleyCatchStep(P, P.duration - P.t); return; }
    if (u === 1) {
      const miss = Math.hypot(aim.x - b.x, aim.y - b.y);
      if (to.off || to.stun > 0.3 || miss > 1.05 + 0.4 * to.r.hnd) {
        T.pass = null;
        T.missedPass = from;
        A.looseBall({ x: b.x, y: b.y, z: b.z }, b.vx * 0.2, b.vy * 0.2, 0, from.id);
        return;
      }
      const gap = Math.hypot(aim.x - b.x, aim.y - b.y, aim.z - b.z);
      if (kind !== 'alley' && gap > 0.12) {
        P.miss = miss;
        P.ext = { x: b.x, y: b.y, z: b.z, t: 0, T: clamp(gap / Math.max(6, Math.hypot(P.tx - P.x, P.ty - P.y) / P.duration), 1 / 60, 0.22) };
        return;
      }
      catchPass(P, miss);
    }
  }
  function catchGrip(p, c, w, secured) {
    const k = PH.rig(p, p.pose, false), rx = Math.sin(p.face) * 0.11, ry = -Math.cos(p.face) * 0.11;
    const at = (h, s) => [lerp(h[0], c[0] + s * rx, w), lerp(h[1], c[1] + s * ry, w), lerp(h[2], c[2], w)];
    const hands = { L: at(k.handL, -1), R: at(k.handR, 1), follow: 0, t3: true };
    if (secured) hands.secured = true;
    return hands;
  }
  // 接球双手包球：来球将到时双手渐渐伸到接球点两侧，接住后合球期间双手一直扣在球上，起步运球时 0.1 秒内松开
  function catchHands(dt) {
    const b = G.ball;
    for (const p of G.players) {
      const Q = p.pose && p.pose.passHands;
      if (Q?.send) {
        if (T.pass?.from !== p || T.pass.t > 0) PH.PassMotion.follow(p,dt);
        continue;
      }
      if (!p.pose || Q && !Q.t3) continue;
      // 已接稳后，亮球由双手持球骨骼接管。来球和真正送出的手势不能被试探覆盖。
      if (p.hasBall && p.gather && !p.action && p.showBall && p.catchHold && !(b.cT>0)) {
        delete p.pose.passHands; continue;
      }
      // 背身单打时球本来就由骨骼双手夹住（updateBall 按手的位置摆球），这里不再扣手，否则手和球互相跟随会让球漂走
      if (p.catchHold && (p.post || !(p.hasBall && p.gather && !p.action && b.holder === p.id && b.state === 'held'))) p.catchHold = false;
      if (Q?.receive && (p.action || p.post || p.stun || p.off)) {
        delete p.pose.passHands; p.catchW = 0; p.catchIn = 0; continue;
      }
      const read = T.pass?.readHand?.d === p && !p.action && !p.hasBall ? T.pass.readHand : null;
      // 空中改传没有地面出球前摇，但接球手同样需要提前打开。仍迎向原合球点，
      // 不改传球落点、偏球延长、空接、截传或手递手的判定。
      const pass = T.pass?.to === p && !T.pass.oop && (T.pass.pose0 ||
        T.pass.air && PH.PassMotion.styles[T.pass.kind] && !T.pass.route?.exchange) && T.pass;
      const kind = pass ? pass.kind : p.catchHold && T.lastPass?.to === p && T.lastPass.receive;
      if (kind && !read && !p.action && !p.stun && !p.post) {
        const S = PH.PassMotion.styles[kind], left = pass && !pass.ext ? pass.duration-pass.t : 0;
        const show = pass ? Math.min(pass.duration,S.show+.10) : S.show;
        const w = clamp(1-left/show,0,1);
        p.catchW = w;
        if (w>0) {
          const a = pass ? A.catchPt(p,pass.pose0 && kind) : b;
          const load = pass ? w : clamp(1-(G.time-p.passCatchT)/.12,0,1);
          p.pose.lean = lerp(p.pose.lean,S.lean,load);
          const hands = PH.PassMotion.receive(p,kind,[a.x,a.y,a.z],w*w*(3-2*w));
          p.pose.passHands = {...hands,t3:true};
        } else if (Q) delete p.pose.passHands;
        continue;
      }
      const on = !p.post && (p.catchHold || !p.hasBall && p.catchIn > G.time && !p.action);
      p.catchW = read ? Math.min(1 - read.lead / 0.11, (p.catchW || 0) + dt / 0.08)
        : clamp((p.catchW || 0) + (on ? dt / 0.15 : -dt / 0.1), 0, 1);
      if (!p.catchW || !PH.rig) { if (Q) delete p.pose.passHands; continue; }
      const c = read ? read.at : p.catchHold ? [b.x, b.y, b.z] : (({ x, y, z }) => [x, y, z])(A.catchPt(p));
      p.pose.passHands = catchGrip(p, c, p.catchW * p.catchW * (3 - 2 * p.catchW), read || Q?.secured && p.catchHold);
    }
  }
  function catchPass(P, miss) {
    const { from, to, kind } = P, b = G.ball;
    const touch = P.oop && PH.dishRig(to);  // pickup 会清掉传球伸手姿势，先留下这一帧真实触球的手。
    A.pickup(to);
    to.catchHold = true;
    if (b.z > to.z + to.h * 0.85) to.catchAt = G.time;
    to.passCatchT = G.time;
    to.catchT = G.time;
    A.legendCatch(to);
    to.passQuality = clamp(0.65 + (from.tendency.accuracy - 0.65) * 0.7 - 0.32 * miss - 0.42 * P.error, 0.1, 1);
    // 弱侧连续跑动后甩开防守，奖励接球质量。保留原有绕掩护和退角出手的优先权。
    if (!P.oop && !G.needClear && !to.sk.cd && to.sk.runCatch && gap(to) > 1.5 &&
        G.phase === 'live' && !G.tips && to.passQuality < 1) {
      const ray = identity(to) === 'rallen' && GM.isThree(to.x, to.y) &&
        G.time - (to.sk.rayMoveT ?? -Infinity) > GM.K.rayWindow;
      const rip = identity(to) === 'rip' && to.sk.curl == null && GM.distHoop(to) > 2.7 && !GM.isThree(to.x, to.y);
      const catchRun = A.legacyRoute(to) === 'catch' && GM.distHoop(to) > 3;
      if (ray || rip || catchRun) {
        to.passQuality = Math.min(1, to.passQuality + .07);
        A.fireSkill(to, ray ? '雷 · 外线接应' : rip ? '面具 · 跑出空位' : to.arch.skill.name + ' · 跑空', true,
          catchRun ? '接应质量↑' : undefined);
      }
    }
    T.lastPass = { from, to, at: G.time, postOut: P.postOut, pop: !!(P.route?.pop || P.manualPop), catchGap: gap(to), fromSpot: P.fromSpot };
    if (P.finishFeed) T.lastPass.finishFeed=true;
    T.lastPass.catchDist = GM.distHoop(to);
    if (T.brain) {
      T.lastPass.catchArc=GM.isThree(to.x,to.y);
      if (P.recentCatches) T.lastPass.recentCatches=P.recentCatches;
    }
    if (P.pose0) T.lastPass.receive = kind;
    if (P.scan && !P.ext) T.lastPass.scan = P.scan;
    if (P.returns) T.lastPass.returns=P.returns;
    if (P.route?.handoff && (T.brain || benchFor(to.tm))) {
      if (T.brain) T.lastPass.exchange = true;
      screenAfterExchange(from,to,P.route.handoff);
    }
    if (P.oop) {
      A.alleyStat(to.id, 'alleyCatch');
      to.passQuality = P.oop.caught;
      if (to.action?.type === 'alleyReach' && P.finish.grade === 'green') {
        if (P.oop.manual) A.alleyStat(to.id, 'alleyTimed');
        A.sfx('grab');
        G.fx.rings.push({ x: b.x, y: b.y, z: b.z, t: 0, T: 0.16, col: '#ffe1a6', R: 0.46 });
      }
      if (A.finishTeamAlley(P, to.passQuality, P.finish.grade, touch)) { to.catchHold = false; to.catchAt = -1; }
      else if (to.ctrl !== 'cpu' && T.inputs[to.id]?.oopDown) to.prev.a1 = true;
    } else if (kind === 'alley' && !G.needClear && !to.action && !to.stun && GM.distHoop(to) < 4.2) {
      A.alleyFinish(P, to.passQuality);
    }
    if (to.hasBall && b.holder === to.id) {
      A.sfx('catch');
      if (!P.replied && !G.needClear && kind !== 'alley' && (miss > 0.42 || kind === 'skip' && dist(from, to) > 7)) {
        A.courtTalk('catchReply', to, from);
      }
    }
  }

  // 只比较当前能看出的移动方向。沿弧左右各试近、中、远一步，仍有空位时原地接球。
  function freeBoardWing(p,q) {
    const mates=teams(q.tm).filter(o=>o!==q && o!==p && !o.off), opp=teams(1-q.tm).filter(o=>!o.off);
    const angle=Math.atan2(q.x,hoop.y-q.y);
    let best=null, top=-Infinity;
    for (const step of [0,-.22,.22,-.38,.38,-.55,.55]) {
      const a=clamp(angle+step,-1.65,1.65);
      const s=step ? {x:clamp(7.03*Math.sin(a),-6.97,6.97),y:hoop.y-7.03*Math.cos(a)} : q;
      const travel=dist(q,s), pass=dist(p,s);
      if (step && (travel>4.4 || pass>10.8 || mates.some(m=>{
        const target=m.ai.boardLook;
        return dist(m,s)<2.65 || target?.since===T.acquired && target.until>G.time &&
          target.spot && dist(target.spot,s)<2.65;
      }) || laneRoom(q,q,s,.23)<.53)) continue;
      const eta=clamp(.4+travel*.1,.4,.68);
      let room=4.25, line=1.6;
      for (const d of opp) {
        const u=clamp(((d.x-p.x)*(s.x-p.x)+(d.y-p.y)*(s.y-p.y))/(pass*pass||1),0,1);
        room=Math.min(room,dist(s,d)+.65,Math.hypot(s.x-d.x-eta*d.vx,s.y-d.y-eta*d.vy));
        line=Math.min(line,segDist({x:d.x+eta*u*d.vx,y:d.y+eta*u*d.vy},p,s));
      }
      const value=1.1*room+.65*line-.3*travel-.12*pass+(step ? 0 : .25);
      if (value>top) { top=value; best=step?s:null; }
    }
    return best;
  }
  // 沿底角、两翼和弧顶找可达的接应点。一起外弹时优先保留已经站住的空位，第二人让开。
  function boardLanes(plan, list, opponents, primary, old) {
    const outlets = list.filter(p => p.ctrl==='cpu' && p!==primary && p!==plan.seal?.p &&
      !plan.follow.includes(p) && (plan.prefs[p.id].outlet>.54 || p.tm===G.off && shooter(p)));
    if (!outlets.length) return;
    const priority = p => plan.prefs[p.id].outlet + .48*arc(p.x,p.y) + .08*!!old?.lanes?.[p.id];
    const reserved = list.filter(p => p.ctrl!=='cpu');
    for (const p of outlets.sort((a,b) => priority(b)-priority(a))) {
      const prev = old?.lanes?.[p.id];
      let best, top = -Infinity;
      const consider = s => {
        let room = p.tm===G.off ? 3.8 : 5.6, line = 2.2, track = 6.4;
        const escape=p.tm!==G.off, backLine=atCorner(s);
        const chase=p.opp && !p.opp.off && Math.sign(p.opp.x)===Math.sign(p.x);
        for (const q of opponents) {
          const x = q.x+.22*q.vx, y = q.y+.22*q.vy;
          room = Math.min(room, Math.hypot(x-s.x,y-s.y));
          if (escape) {
            const ahead=Math.hypot(s.x-x-.22*q.vx,s.y-y-.22*q.vy);
            track = Math.min(track,Math.min(ahead,dist(q,s)+1.2)+(q===p.opp?0:.85));
          }
          line = Math.min(line, segDist({x,y},plan.spot,s));
        }
        let value = .68*room + .46*line - .63*dist(p,s) + (prev && dist(prev,s)<.6 ? .72 : 0);
        if (escape) {
          // 追防已在这侧时，底角的横移余量比弧顶少。先选还有两条接应路线的一侧。
          value += .44*track - (backLine && chase ? 2.4 : 0) - .09*dist(plan.spot,s);
        }
        for (const mate of reserved) {
          value -= 2.3*Math.max(0,3.55-dist(mate,s));
          // 接应终点分开也可能从队友身前穿过。给已经占住的投篮点留出跑动通道。
          if (dist(p,mate)>1.45) value -= 2.4*Math.max(0,1.55-segDist(mate,p,s));
        }
        if (value>top) { best=s; top=value; }
      };
      // 弧外已经空了就稳住等球，踩线或过远则调整到正常接投距离。
      if (arc(p.x,p.y) && GM.distHoop(p)<7.45 && Math.abs(p.x)<7.18) consider({x:p.x,y:p.y});
      for (let i=0;i<7;i++) consider(ARC_SPOTS[i]);
      plan.lanes[p.id] = best;
      reserved.push(best);
    }
  }
  // 投篮后每队有一个主抢点的人。近侧主抢、弱侧最多一人跟进，余下的人留接应和回防空间。
  function reboundPlan() {
    const b = G.ball, lane = G.phase === 'ft' && G.ft?.lane;
    if (!lane && (G.phase !== 'live' || b.dead) || !(b.state === 'shot' || b.state === 'loose' && b.wasShot)) return null;
    const flight = b.state === 'shot', spot = A.rebSpot(b), pivot = flight ? hoop : b;
    const available = p => !p.off && (!lane || A.ftLane(p));
    const old = T.board, off = G.off, offP = teams(off).filter(available), defP = teams(1 - off).filter(available);
    const prefs = T.brain && !lane && (flight || old?.prefs) ? old?.prefs ?? G.players.map(p => GM.playProfile(p.arch)) : null;
    const intent = (p,atk) => atk ? prefs[p.id].crash : prefs[p.id].protect;
    const ready = (p) => p.ctrl === 'cpu' && !p.stun && (!p.action || p.action.type === 'block');
    const tip = !lane && b.state === 'loose' && b.z > 1.6 ? b.boardTip : null;
    const rank = (p, atk, last) => {
      const d = dist(p, spot), read = A.boardRead(p);
      // 弹出、改向后按新来球重新分工。原点球人若能追到自己点出的球，优先沿原路线跟进。
      const keep = tip != null ? (tip === p.id && d < 2.2 ? .15 * read : 0) :
        (p === last && (lane || old?.flight === flight) ? .12 : 0);
      // 只在球还在飞时让意愿拉开相近的起点。弹框改向后，实际能赶到的人优先。
      const eager = prefs && flight ? .29*(intent(p,atk) - .32*prefs[p.id].outlet) : 0;
      return d / (4.2 + 1.7 * p.r.spd) - .2 * (atk ? p.r.oreb : p.r.dreb) - (d < 4.2 ? .19 * read * read : 0) - keep - eager;
    };
    const chaser = (list, atk, last) => {
      const next = list.filter(ready).reduce((best,p) =>
        !best || rank(p,atk,last)<rank(best,atk,last) ? p : best, null);
      // 内侧人短暂碰撞、在空中或落地时仍比远端队友先够到球，保持原有分工。点远后立即重选。
      if (prefs && next) {
        const close = list.find(q=>q.ctrl==='cpu' && (
          q.action?.reb && dist(q,spot)<1.85 && dist(next,spot)>3.25 ||
          q===last && flight && q.stun>0 && q.stun<.3 && dist(q,hoop)<1.8 &&
            dist(q,hoop)<dist(next,hoop) && b.shot?.T-b.shot?.t>q.stun+.12));
        if (close) return close;
      }
      return next;
    };
    const attack = chaser(offP, true, old?.attack), defend = chaser(defP, false, old?.defend);
    let seal, foe, min = Infinity;
    if (defend && (b.state === 'shot' || b.z > 1.1 || b.vz > 0.3)) for (const o of offP) {
      const len = dist(o, pivot);
      if (len < 0.6 || dist(o, spot) > 4.5) continue;
      // 还在外围等球的人不构成眼下的冲板威胁，只有向筐移动才需要提前卡位。
      if (prefs && flight && len>3.45 && (pivot.x-o.x)*o.vx+(pivot.y-o.y)*o.vy<len) continue;
      // 主抢人已经挡在这名冲板人身前时，另一人留给其他对手。
      if (!lane && flight && defend.box && dist(defend, o) < GM.K.rbBoxR && dist(defend, pivot) < len) continue;
      const x = o.x + (pivot.x - o.x) * 0.7 / len, y = o.y + (pivot.y - o.y) * 0.7 / len;
      for (const p of defP) {
        if (p === defend || !ready(p) || p.z > 0.05) continue;
        // 近身卡位优先。队友已经占住内线时，留在外围的接应人不跨区去重复卡同一人。
        if (prefs && dist(p,{x,y})>1.85 && prefs[p.id].outlet>prefs[p.id].protect &&
            dist(defend,spot)<2.6 && (dist(o,defend)<1.65 || len>3.45 && dist(o,p)>1.6)) continue;
        const cost = dist(p, { x, y }) + 0.4 * len - 0.65 * o.r.oreb - 0.4 * p.r.str - (old?.seal?.p === p && old.foe === o ? 0.5 : 0)
          - (prefs ? .95*prefs[p.id].protect : 0);
        if (dist(p, { x, y }) < 3.5 && cost < min) { min = cost; seal = { p, x, y }; foe = o; }
      }
    }
    const helper = (p,atk) => {
      if (p === (atk ? attack : defend) || p.ctrl !== 'cpu') return false;
      const d = dist(p, spot), glass = GM.ptIs(p, 'glass');
      if (lane) return glass || mOf(p) === 'seal' && d < 2.2;
      // 从出手起就能读球的冲板人，允许从更远处起步。改向后只留附近的人跟进。
      const read = A.boardRead(p), range = flight ? 4.2 + Math.max(0, read - .8) * 4.5 : 4.2;
      if (!ready(p)) return false;
      if (prefs) {
        const will = intent(p,atk) - .16*prefs[p.id].outlet + .12*read + (old?.follow.includes(p) ? .08 : 0);
        return tip===p.id && d<2.2 || d<Math.max(range,flight ? 4.85 : 0) && will>.38+.1*Math.max(0,d-2.4);
      }
      return (glass || read >= .8) && d < range || (mOf(p) === 'seal' || tip === p.id) && d < 2.2;
    };
    const helpers = offP.filter(p=>helper(p,true));
    const follow = lane ? helpers : helpers.sort((a,b)=>rank(a,true)-rank(b,true)).slice(0,1);
    if (prefs && !seal && defend) {
      const guard = defP.filter(p=>helper(p,false)).sort((a,b)=>rank(a,false)-rank(b,false))[0];
      if (guard) follow.push(guard);
    }
    const plan = { spot, pivot, attack, defend, seal, foe, follow, flight, prefs };
    if (prefs) {
      // 角色变化、弹框或观察间隔结束时才重选接应点；不每帧改变方向。
      if (old?.lanes && G.time<old.nextLook && old.flight===flight && attack===old.attack && defend===old.defend &&
          seal?.p===old.seal?.p && follow.length===old.follow.length && follow.every((p,i)=>p===old.follow[i])) {
        plan.lanes=old.lanes; plan.nextLook=old.nextLook;
      } else {
        plan.lanes=[]; plan.nextLook=G.time+.2;
        boardLanes(plan,offP,defP,attack,old);
        boardLanes(plan,defP,offP,defend,old);
      }
    }
    return plan;
  }
  // 出手后只看出手方向和已占据的空间。主抢人守住内侧，冲板者绕到空肩，跟进人分守另一边。
  function boardPosition(p, spot, help) {
    if (help) {
      const primary = p.tm===G.off ? T.board.attack : T.board.defend;
      const side = Math.sign(p.x - primary.x) || -Math.sign(spot.x) || 1;
      return go(p, spot.x * .35 + side * 1.2, spot.y, true);
    }
    const read = A.boardRead(p);
    if (read < .6) return;
    const lead = (read - .6) / .4, rim = dist(p, hoop);
    let x = lerp(spot.x, hoop.x, lead * .65), y = lerp(spot.y, hoop.y - .5, lead * .6);
    const q = nearest(teams(1 - p.tm).filter(o => !o.off && !o.stun && !o.action && o.z <= .05), p);
    if (q && rim > .1 && dist(p, q) < 1.85) {
      const dx = q.x - p.x, dy = q.y - p.y, gap = Math.hypot(dx, dy);
      const fx = (hoop.x - p.x) / rim, fy = (hoop.y - p.y) / rim;
      const along = dx * fx + dy * fy, across = dx * fy - dy * fx;
      if (gap < GM.K.rbBoxR && along < -.25 * gap && rim < 2.25) {
        const hold = go(p, lerp(p.x, x, .25), lerp(p.y, y, .25));
        hold.a3 = true;
        return hold;
      }
      if (along > .1 && Math.abs(across) < GM.K.bdR && dist(q, hoop) > .45) {
        const side = -Math.sign(across) || Math.sign((x - q.x) * fy - (y - q.y) * fx) || 1;
        // 先横移让开接触半径，再从肩侧往前追。直接斜冲会先撞上卡位人的后背。
        const offset = side * (GM.K.bdR + .12);
        const advance = .18 - Math.sqrt(offset * offset - across * across);
        x = lerp(x, q.x + fy * offset + fx * advance, lead);
        y = lerp(y, q.y - fx * offset + fy * advance, lead);
      }
    }
    return go(p, x, y, p.stam > 12);
  }
  function reboundInput(p, dt) {
    const { spot, pivot, attack, defend, seal, foe } = T.board, b = G.ball;
    if (identity(p) === 'bwallace' && (p === defend || seal?.p === p) && dist(p, spot) < 2.5) return A.aiInput(p, dt);
    if (p.sk.rodUntil > G.time && p.sk.hint === 'ready') return A.aiInput(p, dt);
    const help = T.board.follow.includes(p);
    if (p === attack || p === defend || help) {
      if (G.phase === 'live' && b.state === 'shot' && !p.action && p.z <= .05) {
        const input = boardPosition(p, spot, help);
        if (input) return input;
      }
      return A.aiInput(p, dt, { noBox: true });
    }
    if (seal?.p === p) {
      const o = go(p, seal.x, seal.y, true);
      if (dist(p, pivot) < dist(foe, pivot) && A.aiBox(p, foe, pivot.x, pivot.y)) { o.a3 = true; o.sprint = false; }
      return o;
    }
    const lane = T.board.lanes?.[p.id];
    if (lane) return go(p,lane.x,lane.y,p.stam>15);
    // 已有人争板、卡位或接第一传时，终结者留在侧面等二次进攻。
    if (p.tm===G.off && T.manager && T.brain?.rimRunner(p))
      return go(p,(Math.sign(p.x) || (p.id%2 ? -1 : 1))*2.65,11.3,false);
    if (p.tm === G.off) return go(p, (p.x < 0 || !p.x && p.id % 2 ? -1 : 1) * (shooter(p) ? 6.2 : 4.5), shooter(p) ? 8.2 : 6.2, false);
    const m = p.opp;
    // 弱侧兜长篮板，同时保留和外线对位人的距离。
    return m && !m.off ? go(p, m.x * 0.75 + b.x * 0.15, m.y * 0.75 + spot.y * 0.25, false) : A.zeroInp();
  }
  // 每次持球观察一次局面：候选只读，选中后才发指令或改战术状态。
  const shotOpen3 = (p, d, L, t, dt, state, pop, beaten, pull) => {
    const K = GM.K, three = arc(p.x, p.y), P = T.pick;
    const screen = pickEdge(p) || P?.h === p && !P.offball && (P.hit || P.manualUse?.passed && G.time - P.manualUse.goAt > 0.12);
    const created = screen || p.mvEndT >= p.gotT && G.time - p.mvEndT <= K.t3oCSLead &&
      (p.lastMove === 'stepback' || defOf(p)?.stun > 0 || T.cover?.h === p);
    if (d < 2.7 || three && d > Math.min(shotRange(p), state.rangeGoal ?? Infinity)) return null;
    const fresh = L && catchCanJump(p, L, t);
    const room = gap(p), clean = L && fresh && Math.min(L.catchGap ?? Infinity, room) >= K.t3oCSQuickGap;
    const s = three ? p.r.three : p.r.mid;
    // 射手接到的球够空、而且出手确实快，就看防守能不能赶上他的起手。
    const quick = fresh && !pop && !p.post && s >= 0.80 && (three || d <= 5.7) && K.t3oShotRoom > 0 &&
      Math.min(L.catchGap ?? room, room) >= Math.min(K.t3oCSQuickGap, K.t3oCSGap + 0.65) &&
      teams(1 - p.tm).some(q => {
        const x = p.x - q.x, y = p.y - q.y, reach = Math.hypot(x, y);
        return !q.off && q.stun < 0.12 && reach < K.t3oCSQuickGap + 1.2 && x * q.vx + y * q.vy > 1.65 * reach;
      });
    const held = !fresh && !pop && !p.post && (p.catchDribbled || G.time - p.gotT > 0.6) && K.t3oShotRoom > 0;
    const space = held ? K.t3oShotRoom * clamp((s - 0.65) / 0.2, 0, 1) * (0.75 + 0.25 * p.tendency.shot) : 0;
    // 接应射手接球的余量由真实起手时间决定。扑防的预计位置、干扰和射程仍要同时过关。
    const kickOut = fresh && benchFor(p.tm) && L.fromSpot && GM.distHoop(L.fromSpot)<5.5 &&
      d>GM.distHoop(L.fromSpot)+1.35 && d>4.5;
    const spotUp = fresh && !pop && !p.post && !!benchFor(p.tm) && s>=0.72 && room>=1.65 &&
      (three || d<=6) && p.passQuality>=0.42 && K.t3oShotRoom>0;
    const lead = clean || quick || held || spotUp ? Math.min(K.t3oCSLead, A.jumpLead3(p, dt, !!fresh)) : K.t3oCSLead;
    // 假投后的短横移先等脚步收住，不能在刚迈出第一帧就被原地投篮抢走。
    const counter=state.feint?.counter;
    const lateral=counter?.spot && !state.feint.done && G.time-counter.at<.66;
    if (lateral && (p.speed>1.65 || dist(p,counter.spot)>.35)) return null;
    // 上下步和收住运球后的横移都只读实际落脚点，协防赶到仍可优先分球。
    const stepped=counter?.step && !state.feint.done && p.uuShot && p.uuShot.until>=G.time+dt;
    if ((stepped || lateral) && !doubled(p) &&
        jumpWindow(p,{risk:true,offDribble:true,horizon:A.jumpLead3(p,dt,false),airborne:stepped?state.feint.close:null}))
      return {kind:'shot', value:stepped?1.32:1.23, reason:stepped?'上下步让出出手点':'横移后空位出手'};
    if (pop && t < 0.18 && (p.speed > 2.2 || p.passQuality < 0.54 && t < 0.1)) return null;
    if (!pop && L && t < 0.5 && !fresh && !state.afterClear && !p.catchDribbled && !created) return null;
    // 接球第一眼没空位，防守人移走后还可以再看；冒险投的机会仍只在接球当拍给一次。
    if (fresh && !pop && !clean && !quick && state.catchChecked && room < K.t3oCSQuickGap &&
        !(K.t3oShotRoom > 0 && room - (L.catchGap ?? room) > 0.35)) return null;
    const wide = K.t3oShotRoom > 0 && !pop && room >= K.t3oCSQuickGap && gapSoon(p) >= K.t3oCSGap;
    // 掩护或变向后完全甩开追防，普通中投手也能就地拔起。仍逐个检查到出手时的干扰。
    const freeMid = wide && !three && !p.post && d>=3.25 && d<=5.9 && (created || held) && !fresh;
    const normal = jumpWindow(p, { midFloor:freeMid ? .72 : .74, offDribble: created || !!pull, pop, horizon: lead+(pull ? Math.max(0,p.cd) : 0),
      space:Math.max(space,K.t3oShotRoom*pull), wide,
      threeFloor: state.range > G.time && !wide ? RANGE_READ_THREE : 0.72 });
    if (freeMid && normal) return {kind:'shot',value:1.38,freeMid:true,reason:'甩开防守，大空位急停中投'};
    if (beaten && !normal && !three && d>3.1 && d<=5.7 && s>=.74 && room>1.55 &&
        jumpWindow(p,{risk:true,offDribble:true,horizon:lead}))
      return {kind:'shot', value:1.14,reason:'甩开领防，急停中投'};
    const rhythm = !normal && spotUp && jumpWindow(p,{risk:true,horizon:lead,
      space:K.t3oShotRoom*clamp((s-0.65)*5,0.3,1),wide:!!kickOut,kickOut:kickOut && clean && p.speed<1.5});
    const early = !normal && quick && lead + 2 * dt < K.t3oCSLead && jumpWindow(p, { early:true, horizon:lead });
    if (!normal && !early && !rhythm && !(fresh && !pop && !state.catchChecked && state.risk && jumpWindow(p, { risk: true }))) return null;
    const value = (three ? 1.10 : 1.02) + 0.26 * (s - 0.7) + (mOf(p) === 'three' && three ? 0.08 : 0) +
      0.17 * clamp((room - 2.6) / 2.6, 0, 1) +
      (clean ? 0.22 : early ? 0.10 : 0) + (pop || screen ? 0.16 : 0) + (spotUp ? 0.26 : 0) - (normal || early || rhythm ? 0 : 0.20);
    return { kind: 'shot', value, reason: early ? '射手抢在扑防前出手' : rhythm ? '接球趁扑防未到直接出手' : clean ? '接球大空位' : pop ? '外弹出手点' :
      normal ? '扑防赶不上' : '边缘机会' };
  };

  function observeBall(p, L) {
    const old = p.ai.ballRead;
    if (!old || old.at !== p.gotT) p.ai.ballRead = { at: p.gotT, since: G.time };
    const S = p.ai.ballRead;
    if (L && S.catchAt !== L.at) {
      S.catchAt = L.at;
      S.catchSpeed = p.speed;
      S.catchChecked = false;
      S.afterClear = false;
      S.risk = !L.pop && A.rnd() < GM.K.t3oCSRisk * clamp((0.82 - p.tendency.shot) / 0.42, 0, 1);
    }
    if (L && G.clearOk != null && G.clearOk > L.at) S.afterClear = true;
    if (p.lastMove === 'stepback' && p.mvEndT >= p.gotT && S.moveEnd !== p.mvEndT) {
      S.moveEnd = p.mvEndT;
      const d = GM.distHoop(p), limit = shotRange(p);
      // 后撤已经把自己带出射程，回到可从容起手的落脚点，再重新看防守。
      S.rangeGoal = arc(p.x,p.y) && d > limit ?
        Math.max(Math.min(6.84, limit), Math.min(limit - 0.12, d - 0.87)) : null;
    }
    if (L?.pop) L.popRead ||= {};
    if (!p.action && G.time > T.nextPass && mOf(p) === 'org') {
      const q = target(p).p;
      if (q !== S.outlet) { S.outlet = q; S.outletAt = G.time; }
    } else S.outlet = null;
    return S;
  }

  // 只决定愿不愿做。实际投篮、脚步能力、剩余运球权和防守空间另行检查。
  const FACE_STYLE = {
    curry:   { drift:1.8, side:1.3, fade:.35 },
    klay:    { step:.55 },
    kyrie:   { drift:1.45, step:2.1, fake:1.25 },
    harden:  { draw:1.7, fake:1.35, drift:1.1 },
    luka:    { draw:1.45, fake:1.3, fade:1.2, step:1.8 },
    sga:     { draw:1.45, step:2.3, fake:1.5 },
    butler:  { draw:1.6, step:2, fake:1.5 },
    derozan: { step:3.4, fake:1.65, fade:1.45, draw:1.28 },
    brunson: { step:2.5, fake:1.2, draw:1.22 },
    ginobili:{ step:2, fake:1.35, draw:1.22 },
    embiid:  { step:1.8, fake:1.3, draw:1.4 },
    kobe:    { fade:2, step:2.4, fake:1.2 },
    durant:  { fade:1.6, drift:.65 },
    booker:  { fade:1.25, drift:1.25, step:1.9 },
    tmac:    { fade:.5, drift:.45 }
  };
  function faceStyle(p) {
    const style = GM.styOf(p), pull = style === 'pull', chain = style === 'chain';
    return { drift:chain ? 1.2 : pull ? .95 : .45, fade:pull ? 1.1 : .55,
      fake:pull || chain ? 1 : style === 'slash' ? .45 : .75, side:1,
      step:pull ? 1.8 : style==='post' ? 1.5 : 1, draw:.65, ...FACE_STYLE[identity(p)], ...p.arch.tend?.face };
  }
  // 只认冲向持球点的扑防，横穿、从身后经过、已经跳起均不算。
  function rushingDefender(p) {
    let close, arrival = Infinity;
    for (const q of teams(1-p.tm)) {
      if (q.off || q.stun > .12 || q.z > .1) continue;
      const x = p.x-q.x, y = p.y-q.y, d = Math.hypot(x,y), v = (x*q.vx+y*q.vy)/(d||1);
      if (d < .9 || d > 3.8 || v < 1.65 || d-v*.36 > 1.65 ||
          segDist(p,q,{x:q.x+q.vx*.38,y:q.y+q.vy*.38}) > 1.25) continue;
      if (d/v < arrival) { close=q; arrival=d/v; }
    }
    return close;
  }
  // 一次接球或一次运球收招只读一个偏好样本，不按帧重复抽签。
  function faceOptions(p, f, S, L, add, jumper, age, queued) {
    const K=GM.K, {d,h}=f, r=p.r, three=arc(p.x,p.y), rating=three?r.three:r.mid;
    if (d<3.05 || rating<.72 || d>shotRange(p) || p.stam<24 || S.feint || S.afterClear ||
        p.uuFake || p.uuShot || p.postMove || G.time-p.fakeT<1.8 || doubled(p) || A.legendShot(p)) return;
    const fresh=L && catchCanJump(p,L,G.time-L.at);
    const exit=p.lastMove && p.mvEndT>=p.gotT && G.time-p.mvEndT<.44;
    if (exit && (p.lastMove==='stepback' || p.lastMove==='spin') || !fresh && age<.26) return;
    const mark=nearest(teams(1-p.tm).filter(q=>!q.off),p);
    if (!mark || mark.stun>.08 || mark.z>.08 || dist(p,mark)>3.8) return;
    const gap=dist(p,mark), forward=(mark.x-p.x)*h.x+(mark.y-p.y)*h.y;
    if (gap<.85 || forward<-.3 || jumper && gap>=K.t3oCSQuickGap) return;
    const pref=S.faceStyle ||= faceStyle(p);
    const closing=rushingDefender(p);
    const shake=exit && d<=5.6 && forward>.65 && gap<2.25 && p.speed<4.8;
    const catchFake=fresh && closing && (!three || S.catchSpeed<2.8) && p.speed<2.6 && G.time-L.at<.24 && gap<3.55;
    const dribbleFake=!fresh && !three && d<=6 && forward>.75*gap && (shake || closing && p.speed<3);
    // 单防封正面时先试探空侧。普通接球与运停共用选择，已有直接出手机会时不抢投。
    const steps=T.steps;
    const retreat=((mark.x-p.x)*mark.vx+(mark.y-p.y)*mark.vy)/gap;
    // 中段起也读迎面扑防时的空侧；刚识别出的空切先留给传球，避免抢占出球前一拍。
    const score=Math.max(...G.score), explore=steps.count<2 && score>=8;
    const squared=fresh && mark.stance && mark.speed<1 && forward>.95*gap;
    const press=!squared && K.uuCpu>0 && G.time-steps.last>10 && (!closing || p.catchDribbled || explore) && retreat<1.6 &&
      gap<=(explore?3:2.7) && forward>.28*gap && p.speed<5.7 && (fresh || age>.32 && (!L || p.catchDribbled)) &&
      (three || rating>=.74) && A.hasUpStep(p) && !teams(p.tm).some(q=>feedCut(p,q) ||
        q!==p && !q.off && (q.ctrl!=='cpu' && T.inputs[q.id]?.screen ||
          mOf(p)==='pnr' && mOf(q)==='screen' && G.time>=T.nextPick));
    const fake=rating>=.76 && (catchFake || dribbleFake);
    if (!jumper && !queued && (press || fake) && (!T.clock || G.shotClock>2.7) && !p.prev.a3 && K.aiFake0>0) {
      // 接球窗口过了但尚未下球时仍沿用同一次判断。
      const key=L && !p.catchDribbled ? L.at : p.mvEndT;
      if (!S.fakeRead || S.fakeRead.key!==key) S.fakeRead={key,roll:A.rnd()};
      const roll=S.fakeRead.roll;
      const interest=K.aiFake0*(fresh && three?4:closing?6:3)*pref.fake*(.85+.25*bt(p,'fakes'));
      let pivot=false;
      if (press) {
        // 前两次优先让脚步型球员找机会；随后逐次降频，不限制临场骗跳。
        const rhythm=steps.count>=2 ? .035*Math.pow(.2,steps.count-2) : score<6 ? .36 : 1;
        const alternative=Math.max(1,pref.side,pref.fade,pref.draw);
        const style=pref.step*(.65+.35*pref.fake)/alternative;
        const rate=K.aiFake0*K.uuCpu*92*rhythm*style*(.8+.2*A.uuQuality(p));
        pivot=roll<1-Math.exp(-rate) && !!popSideLook(p,A.upStepSpan(p,'uuLeft'),0,null,true);
      }
      if (pivot || fake && roll<interest)
        add({kind:'fake',value:pivot?1.035:fresh?1.10:1.02,close:pivot?mark:closing||mark,pivot,
          reason:pivot?'正面受阻，假投找空侧':fresh?'接球迎扑防，虚晃':'运球收住，假投读重心'});
    }
    if (rating<.75 || fresh || p.gather || !p.catchDribbled && !exit || p.stam<=30) return;
    const lat=p.vy*h.x-p.vx*h.y, across=(mark.y-p.y)*h.x-(mark.x-p.x)*h.y;
    // 借已有横向速度避开防守。预计离手点、落地空间和防守人的补位都合适才侧蹬。
    // 长两分和三分先要有正常出手窗口，不能只靠预计的横移硬造远投。
    const trailing=across*Math.sign(lat);
    const createDrift=!closing && !three && d<6.05 && gap>2.08 && trailing<-.44;
    if (p.speed>3 && Math.abs(lat)>Math.max(2.5,.72*p.speed) && gap<3.2 && gap>1.35 && forward>.75 &&
        trailing<.3 && (jumper || createDrift) && r.hnd>=.7 && r.spd>=.68 && rating>=.78 && (exit || p.speed>4.1)) {
      const mx=-h.y*Math.sign(lat), my=h.x*Math.sign(lat);
      const q={...p,x:p.x+mx*.9,y:p.y+my*.9,vx:0,vy:0};
      if (Math.abs(p.x+mx*2)<7.15 && p.y+my*2>.4 && p.y+my*2<13.55 &&
          (!arc(q.x,q.y)||r.three>=.75 && GM.distHoop(q)<=shotRange(p)) &&
          dist(q,mark)>gap+.3 && laneRoom(p,p,q,.25)>.85 &&
          jumpWindow(q,{offDribble:true,risk:true,horizon:.45})) {
        S.driftRoll ??= A.rnd();
        if (S.driftRoll<.46*pref.drift) {
          const dir={mx,my};
          if (jumper) jumper.dir=dir;
          else add({kind:'shot',value:1.09,dir,reason:'横移甩开追防，漂移跳投'});
          return;
        }
      }
    }
    // 横移速度还在、追防已落后，刹车能得到射程内的干净起手。正面追来或协防补到则继续找队友。
    if (!jumper && exit && p.speed>3 && rating>=.8 && gap>2 && !closing && forward<gap*.65 &&
        jumpWindow(p,{offDribble:true,risk:true,horizon:K.t3oCSLead})) {
      add({kind:'shot',value:1.06,reason:'运球摆脱追防，急停跳投'});
      return;
    }
    if (jumper || three || d>5.9 || gap>=1.9 || forward<.62 || closing && gap>1.65 || r.fade<.78 || r.mid<.8 ||
        Math.abs(p.x-h.x)>7.05 || p.y-h.y<.55 || p.y-h.y>13.45) return;
    const foot={x:p.x-h.x,y:p.y-h.y};
    if (laneRoom(p,p,foot,.26)<.8 || teams(1-p.tm).some(q=>q!==mark && !q.off && dist(foot,q)<1.6)) return;
    S.fadeRoll ??= A.rnd();
    if (S.fadeRoll<.5*pref.fade) add({kind:'shot',value:1.06,dir:{mx:-h.x,my:-h.y},reason:'中距离后仰避开贴防'});
  }

  // 外弹、一般接球和运球收招共享同一段假投。出手动作真正转为假投才读防守。
  function observeFeint(p,S) {
    const R=S.feint, a=p.action;
    if (!R || R.done) return;
    if (!R.close || G.needClear || p.post || p.stun || G.time-R.at>1.55) { R.done=true; return; }
    if (a?.type==='fake' && !a.postFake) R.seen ??= G.time;
    if (R.seen==null) return;
    if (a?.kind==='uu') {
      if (!R.counter) { R.counter={step:true}; T.steps.count++; T.steps.last=G.time; }
      return R;
    }
    // 起步运球即已结束这次合球。只有明确选好的短横移还能继续，不能再借旧假投走上下步。
    if (a && a.type!=='fake' || !R.counter && !p.gather) { R.done=true; return; }
    if (!R.bite && !R.counter) {
      // 换防或延误时，真正起跳封盖的可能是另一名防守人。
      const close=nearest(teams(1-p.tm).filter(q=>!q.off && q.action?.type==='block' &&
        !q.action.reb && q.z>.08 && dist(q,p)<3.3 && q.action.t<=G.time-R.at+.05),p);
      if (close) { R.close=close; R.bite=true; R.bitAt=G.time; }
    }
    return R;
  }

  // 骗跳时判断脚下是否能过去。只按实际步幅选方向，等脚步走完才读投篮窗口。
  function stepPastBlock(p,R) {
    const d=GM.distHoop(p)||1, hx=(hoop.x-p.x)/d, hy=(hoop.y-p.y)/d;
    let best;
    for (const [mv,dx,dy] of [['uuLeft',-hy,hx],['uuRight',hy,-hx],['uuForward',hx,hy],['uuBack',-hx,-hy]]) {
      const span=A.upStepSpan(p,mv), x=p.x+dx*span, y=p.y+dy*span;
      const edge=GM.K.mvEdge;
      if (Math.abs(x)>7.5-edge || y<edge || y>14-edge) continue;
      const q={...p,x,y,vx:0,vy:0};
      if ((mv==='uuBack' && GM.distHoop(q)>shotRange(p)) || gap(q)<1.05 || laneRoom(p,p,q,.16)<.68 ||
          passMates(p).some(m=>segDist(m,p,q)<.7)) continue;
      const space=gapSoon(q);
      const value=look(q,.12)+.12*Math.min(space,3) + .08*Math.min(3,dist(q,R.close)) +
        (mv==='uuForward' ? .3*(p.r.lay-p.r.three) : mv==='uuBack' ? .3*(p.r.three-p.r.lay) : 0);
      if (!best || value>best.value) best={dx,dy,value};
    }
    return best;
  }

  function biteResponse(p,R,dt) {
    if (!R?.bite || lastLook()) return;
    if (!R.counter) {
      if (GM.K.uuCpu<=0 || G.time-R.bitAt>.62 || !p.gather || !A.canUpStep(p,G.time+dt)) return;
      if (p.prev.a3) return {kind:'wait',reason:'等跨步按键松开'};
      const side=stepPastBlock(p,R);
      if (side) return {kind:'upstep',side,reason:'防守已跳，跨出封盖路线'};
    } else if (R.counter.step && p.uuShot && p.uuShot.until>=G.time+dt) {
      if (p.cd>0 || p.prev.a1) return {kind:'wait',reason:'上下步落脚稳住球'};
      // 低投篮意识对补防的提前量估计不足，可能误判边缘空位。实投干扰仍按真实位置结算。
      const read=clamp((p.tendency.shot-.5)/.4,0,1);
      const horizon=Math.min(A.jumpLead3(p,dt,false),GM.K.t3oCSLead,lerp(.14,.24,read));
      const touch=arc(p.x,p.y)?p.r.three:p.r.mid;
      const space=GM.K.t3oShotRoom*clamp((touch-.7)/.25,0,1);
      R.done=true;
      if (!doubled(p) && jumpWindow(p,{risk:true,offDribble:true,horizon,space,airborne:R.close}))
        return {kind:'shot',reason:'上下步落脚，空位出手'};
    }
  }
  // 选择正常起跳，让已经冲进出手路径的封盖自然结算。垂直起跳和已飞过的防守人不算。
  function drawWindow(p,d,pref,dt) {
    if (!A.foulsOn(p,true) || !GM.K.foulJump || d.action?.type!=='block' || d.action.verticalArm ||
        d.z<=.08 || d.vz<=0 || p.r.drawFoul<.78 || p.r.drawFoul*pref.draw<1 || dist(p,d)>2.1) return false;
    const x=d.x-p.x,y=d.y-p.y,lead=A.jumpLead3(p,dt,false);
    const speed=-(x*d.vx+y*d.vy)/(dist(p,d)||1);
    if (speed<.95 || A.airTimeLeft(d)<lead-dt) return false;
    const travel=A.airTravel(lead), ci=A.contestInfo(p,d,'shot',x+d.vx*travel,y+d.vy*travel);
    if (ci.zone==='back' || ci.c<=GM.K.foulContestMin) return false;
    // 极重干扰只给仍在高速迎面扑来的对手和擅长博犯规的进攻人。
    return ci.c<.95 || speed>1.25 && dist(p,d)>.9 && p.r.drawFoul*pref.draw>1.28;
  }
  function counterOptions(p,S,R,add,dt) {
    const d=R.close, pref=S.faceStyle ||= faceStyle(p), C=R.counter;
    if (lastLook() || doubled(p)) return;
    if (C) {
      if (C.step) {
        // 上下步完成后再看一次落脚点。补防堵住时仍能出球，不预存第二个投篮键。
        if (p.action) return;
        if (p.uuShot && p.uuShot.until>=G.time+dt && p.cd>0) {
          add({kind:'wait',value:1.06,reason:'上下步落脚稳住球'});
          return;
        }
        R.done=true;
        return;
      }
      if (p.dribDead) return;
      const elapsed=G.time-C.at;
      if (elapsed<.48 && dist(p,C.spot)>.20 && laneRoom(p,p,C.spot,.14)>=.65) {
        add({kind:'move',value:1.14,spot:C.spot,reason:'假投后横移'});
      } else if (elapsed<.66) add({kind:'wait',value:1.02,reason:'等脚步收住'});
      return;
    }
    if (d.off) return;
    const jumped=R.bite && G.time-R.bitAt<=.62;
    if (jumped && !p.action && p.cd<=0 && !p.prev.a1 && drawWindow(p,d,pref,dt))
      add({kind:'shot',value:1.29,reason:'骗起前扑，迎着封盖出手'});
    // 防守没跳也能靠脚步让出投篮点。对手退开或补防封路时放弃，不标记为骗跳。
    // 地面脚步让假投先抬手；真有封盖扑来则立即读空侧。
    const press=R.pivot && !R.bite && G.time-R.seen>=.06 && dist(p,d)<2.9 &&
      (d.x-p.x)*d.vx+(d.y-p.y)*d.vy<1.6*dist(p,d);
    if (press && GM.K.uuCpu>0 && p.gather && !p.prev.a3 && A.canUpStep(p,G.time+dt)) {
      const side=popSideLook(p,A.upStepSpan(p,'uuLeft'),0,d,R.pivot);
      if (side) add({kind:'upstep',value:1.36,side,reason:'假投后跨向无人侧'});
    }
    if (!jumped) return;
    if (p.action || p.dribDead || p.catchDribbled || p.gaUsed || p.r.hnd<.48 || p.stam<12) return;
    const side=popSideLook(p,lerp(.95,1.5,p.r.hnd),arc(p.x,p.y)?0:.16,d);
    if (side) add({kind:'move',value:1.13*pref.side,spot:side,feint:R,reason:'防守吃假投，挪开一步'});
  }

  function popOptions(p, R, e, add) {
    const K=GM.K, shot=popShot(p), a=p.action, r=p.r;
    if (lastLook()) return;
    if (a || p.dribDead || p.catchDribbled && R.drive == null) return;
    if (R.drive != null) {
      if (e - R.drive < 0.34) {
        const lane = catchLane(p, K.t3oDriveLead * 0.7, R.close, !!R.close);
        if (lane.room >= 0.65) add({kind:'move', value:1.11, spot:lane, fast:true, reason:'延续已打开的冲筐路线'});
      }
      return;
    }
    if (e < 0.18 && (p.speed > 2.2 || p.passQuality < 0.54 && e < 0.1)) {
      add({kind:'wait', value:0.98, reason:'外弹接球收脚'}); return;
    }
    const close = rushingDefender(p);
    const grade = 0.31 * r.hnd + 0.27 * Math.max(r.lay, r.dunk) + 0.22 * r.acc + 0.20 * r.spd;
    const lane = catchLane(p, K.t3oDriveLead * 0.7, close, !!close);
    const need = Math.max(0.85, K.t3oDriveGap), drive = grade >= 0.69 && p.stam >= 17 && lane.room >= need;
    const rating = arc(p.x,p.y) ? r.three : r.mid;
    if (shot && !R.fake && close && !doubled(p) && e < 0.46 && rating >= 0.76 && (!T.clock || G.shotClock > 2.7) &&
        (!drive || grade < rating - 0.03 || lane.room < need + 0.22)) {
      add({kind:'fake', value:1.10, pop:R, close, reason:'扑防正在冲来'});
    }
    if (drive && (close || !shot || grade >= 0.83 && lane.room > need + 0.4) && (R.drive == null || e - R.drive < 0.34)) {
      add({kind:'move', value:1.03 + 0.28 * (grade - rating), spot:lane, fast:true, pop:R, close, age:e, reason:'扑防身侧能攻筐'});
    }
    if (e < (R.fake ? 0.96 : 0.58)) add({kind:'wait', value:0.55, reason:'看扑防有没有跳'});
  }

  function callSpace(p) {
    const hm = mOf(p);
    return (2.15 - 1.15 * p.tendency.pass) * (hm === 'lone' ? 1 + GM.K.t3mSelf * 0.5 : hm === 'org' ? 0.8 : 1);
  }
  function centerOutletLane(h, to) {
    return !passRisk(h, to) && laneRoom(h, h, to, GM.K.t3oDriveLead) >= 0.85;
  }
  function centerExchange(p, mates) {
    let best, value = -Infinity;
    const foes = teams(1 - p.tm).filter(q => !q.off);
    // 找离持球人一臂远的固定肩侧点，同时检查队友跑来的路和球离手的短线路。
    for (const q of mates) {
      if (q.ctrl !== 'cpu') continue;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, spot = { x: p.x + 1.42 * Math.cos(a), y: p.y + 1.42 * Math.sin(a) };
        if (Math.abs(spot.x) > 6.75 || spot.y < 0.85 || spot.y > 13.1) continue;
        const length = dist(q, spot);
        if (length > 6.4 || !centerOutletLane(p, spot)) continue;
        const width = Math.min(3, ...foes.map(d => dist(d, spot)));
        const lane = laneRoom(q, q, spot, GM.K.t3oDriveLead);
        if (width < 1.14 || lane < 0.95) continue;
        const score = 0.65 * width + 0.45 * lane - length * 0.30 + handle(q);
        if (score > value) { value = score; best = { h: p, to: q, spot, until: G.time + clamp(0.61 + length / 4.8, 0.8, 1.95) }; }
      }
    }
    return best;
  }
  // 持球决策已统一由 ballInput 评分。只补被堵时的短交接，不恢复旧版持球 AI。
  function centerRelief(p, S, d, age) {
    if (S.exchanged || S.retryAt > G.time || age < 0.5 || d < 2.65 || p.post || shooter(p) ||
        position(p.arch) !== '内线' || p.r.hnd >= Math.min(0.68, GM.K.t3oBeatHnd) ||
        T.pick && (T.pick.hit || T.pick.s.ctrl !== 'cpu') || !A.passRecoveryReady(p)) return null;
    const close = teams(1 - p.tm).filter(q => !q.off && q.stun < 0.25 && dist(q,p) < 2.1);
    if (close.length < 2 || !close.some(q => dist(q,p) < 1.35)) return null;
    S.retryAt = G.time + 0.24;
    const mates = teams(p.tm).filter(q => q !== p && !q.off && !q.stun && !q.action && q.z < 0.05 &&
      !cornerReturn(p,q) && (handle(q) > handle(p) + 0.04 || look(q,0.1) > look(p,0.3) + 0.16));
    const safe=mates.find(q=>dist(p,q)<=8 && gapSoon(q)>1.45 && centerOutletLane(p,q));
    if (safe) return {kind:'pass',to:safe,pass:'chest',planned:true,value:1.24,reason:'双人合围前直传空位接应'};
    const route = centerExchange(p, mates);
    if (route && (!T.clock || G.shotClock > route.until - G.time + 2.2))
      return { kind:'exchange', route, value:1.24, reason:'夹击封住直传，护球等近身接应' };
    return null;
  }
  // 经理人每次持球只发起一条主切入线。按人和接球时刻持有，换手、清球、已有掩护时让位。
  function motionCut(h, S, f, plan) {
    const K = GM.K, now = G.time;
    if (T.pick || T.handoff || h.post || f.d < 4.35 || K.t3oCutV <= 0 || plan === 'iso' ||
        T.clock && G.shotClock < 3.4) return;
    if (S.cut?.until>now || now < (S.scanAt || 0) || now-S.since < (plan === 'cut' ? 0.10 : 0.32)) return;
    S.scanAt = now + 0.18;
    const mates = passMates(h);
    if (mates.length!==2 || mates.some(q => q.cutUntil > now || GM.distHoop(q) < 2.7) ||
        teams(1-h.tm).some(d => !d.off && GM.distHoop(d)<1.9)) return;
    let best;
    for (const q of mates) {
      const d = defOf(q), depth = GM.distHoop(q);
      if (!available(q) || !d || q.screen3 || depth < 3.4 || depth > 8.8 || q.stam < 14 ||
          q.nextCut > now || dist(h,q)<2.6 || segDist(h,q,hoop)<2.15) continue;
      // 贴在外侧时走后门。射手已经有空位时留在射程内。
      const over = GM.distHoop(d)>depth-0.35 && dist(d,q)<2.2;
      const finish = Math.max(q.r.lay,q.r.dunk);
      const giveGo = plan==='cut' && T.lastPass?.from===q && now-T.lastPass.at<0.9;
      if (shooter(q) && gapSoon(q)>2.35 && jumpWindow(q)) continue;
      if (!over && (shooter(q) && !giveGo || plan==='pick' || finish<0.72 || f.fv>2.5)) continue;
      if (!over && plan!=='cut' && finish<0.82) continue;
      const side = Math.sign(q.x-h.x*0.32) || 1;
      const spot = {x:side*0.86, y:hoop.y-0.85};
      let room = laneRoom(q,q,spot,0.28), via;
      if (segDist(mates.find(m=>m!==q),q,spot)<1.15) continue;
      // 防守站在内侧直线上时，从底线绕到身后。先走到底线附近再切篮下，避免直撞防守。
      if (room < (over ? 0.66 : plan==='cut' ? 0.73 : 0.92)) {
        if (Math.abs(q.x)<3.2 || q.y<6.5 || q.y>10.9 || side*q.x<0 || depth<4.5 ||
            plan!=='cut' && !giveGo && finish<0.84) continue;
        via={x:q.x-side*0.65,y:Math.min(12.15,q.y+2.65)};
        room=Math.min(laneRoom(q,q,via,0.24),laneRoom(q,via,spot,0.32));
        if (room<0.84) continue;
      }
      const value = finish + (giveGo?0.22:0) + q.tendency.move*0.3 + 0.18*room - 0.04*depth + (over?0.4:0);
      if (!best || value>best.value) best = {q,spot,via,value};
    }
    if (!best) return;
    const {q,spot,via} = best;
    const length = via ? dist(q,via)+dist(via,spot) : dist(q,spot);
    q.cutUntil = now+clamp(length/5+0.26,0.85,2.1);
    q.nextCut = now+3.1;
    S.cut = {q,spot,via,until:q.cutUntil};
    callCut(q,h);
  }

  // 低运控内线在高位接应。先选后卫经过的肩侧，留出绕过掩护后的第二步。
  function handoffPath(s,side) {
    const len = GM.distHoop(s) || 1, x = (hoop.x-s.x)/len, y = (hoop.y-s.y)/len;
    const point = (across, forward) => ({
      x:s.x + x*forward + side*y*across, y:s.y + y*forward - side*x*across
    });
    return { x,y, spot:point(-0.51,-1.06), turn:point(1.18,-0.95), gate:point(1.12,-0.55),
      exit:point(1.42,2.05), wide:point(3.15,1.8) };
  }

  function elbowExchange(p,S,f) {
    const now = G.time;
    const plan=benchFor(p.tm).plan;
    if (settingPost(p) || plan.attack==='iso' && plan.core===p.id%3 && now-S.since<1.15) return;
    if (S.exchanged || T.pick || S.cut?.until>now || p.post || p.gather || f.d<4.25 || f.d>9.2 || f.fv>2.2 ||
        now-S.since<0.26 || now<S.exchangeAt || !A.passRecoveryReady(p) || doubled(p) ||
        position(p.arch)!=='内线' || p.r.hnd>0.74 || T.clock && G.shotClock<5) return;
    S.exchangeAt = now+0.24;
    const {x,y} = f.h;
    let route, best = -Infinity;
    for (const q of passMates(p)) {
      if (T.lastExchange?.from===p && T.lastExchange.to===q && now<T.lastExchange.until) continue;
      if (T.lastPass?.from===q && now-T.lastPass.at<1.6) continue;
      if (!available(q) || q.stam<15 || q.cutUntil>now || handle(q)<Math.max(0.66,handle(p)+0.07) ||
          cornerReturn(p,q) || gapSoon(q)>2.7 && scoringOutlet(q) && !passRisk(p,q)) continue;
      const side = (q.x-p.x)*y-(q.y-p.y)*x>0 ? 1 : -1;
      // 后卫从背侧拿球，沿原跑动方向绕另一肩。让中锋处在追防人和出口之间。
      const {spot,turn,gate,exit} = handoffPath(p,-side);
      const length = dist(q,spot);
      if ([spot,turn,gate].some(v=>Math.abs(v.x)>6.9 || v.y<0.8 || v.y>13) ||
          length>7.9 || Math.abs(exit.x)>7.1 || exit.y<0.7 || exit.y>13.3 ||
          !centerOutletLane(p,spot) || laneRoom(q,q,spot,0.24)<0.78) continue;
      const room = Math.min(laneRoom(q,spot,gate,0.24),laneRoom(q,gate,exit,0.24));
      const chase = defOf(q);
      const behind = chase && segDist(p,chase,exit)<1.25;
      const value = handle(q)+0.16*q.r.spd+0.23*room-0.065*length+(behind?0.22:0);
      if (room<0.88 || value<=best) continue;
      best=value;
      route={h:p,to:q,spot,turn,side:-side,at:now,until:now+clamp(0.51+length/4.6,0.68,2.04),distance:length};
    }
    if (route) return {kind:'exchange',route,value:1.06,reason:'高位护球，等队友绕肩接手'};
  }

  function exchangeClosed(H) {
    if (H.h.stun || H.to.stun || H.to.action || H.h.dribDead || doubled(H.h) ||
        dist(H.h,H.spot)>1.7 || !centerOutletLane(H.h,H.spot)) return true;
    // 追防封住接应点、或后卫卡在路上，及时取消本次交接，由持球人重新读场。
    const left = dist(H.to,H.spot);
    if (left < H.distance-0.22) { H.distance=left; H.at=G.time; }
    return G.time-H.at>0.48 || teams(1-H.h.tm).some(d=>!d.off && !d.stun && dist(d,H.spot)<0.85);
  }
  function screenAfterExchange(s,h,side) {
    if (T.brain && s.ctrl !== 'cpu') return;
    const d = defOf(h);
    if (!d || !h.hasBall || G.needClear || dist(s,h)>2.1 || T.clock && G.shotClock<2.3) return;
    if (!canScreen(s)) {
      if (s.stunK === 'off' && s.stun > 0 && s.stun < 0.15) T.lastPass.screenSide = side;
      return;
    }
    clearPick();
    startPick(s,h,d);
    const P = T.pick;
    if (G.teamAsk?.kind==='pickComing' && G.teamAsk.from===s.id) G.teamAsk=null;
    // 必须站定且真实撞上才记掩护，防守绕过则照常跟防。沿后卫原来的跑动方向绕背侧。
    plant(s);
    Object.assign(P,{handoff:handoffPath(s,side),phase:'set',side,planted:{x:s.x,y:s.y},
      read:{side,at:G.time,crossed:true,attack:{s,key:G.time,moves:0}}});
  }

  // 撞到掩护不代表持球人已经过肩。沿接球来向绕过站定点，再向篮筐转弯。
  function handoffStep(P,p) {
    const {x,y,turn,exit,wide} = P.handoff, dx = p.x-P.planted.x, dy = p.y-P.planted.y;
    const across = (dx*y-dy*x)*P.side, forward = dx*x+dy*y;
    // 两人围住递球人、其中一人正扑向交接点时，保留收步找顺下的节奏。
    P.read.trapped ??= doubled(P.s) && teams(1-p.tm).some(q=>!q.off && q.stun<=.15 &&
      Math.hypot(q.x+.2*q.vx-p.x,q.y+.2*q.vy-p.y)<.85);
    if (P.hit) P.read.trapped = false;
    if (P.read.closed || P.read.passed) return null;
    if (across >= 0.82 && forward >= 0.4) {
      P.read.passed = true;
      rememberPickEdge(P);
      return null;
    }
    if (across >= 0.82) P.read.turned = true;
    // 已绕到另一肩，换防人堵住内侧时顺势走宽。被夹、边线或有队友占路时交回常规判断。
    const late = G.time-P.read.at > 0.65;
    const target = P.read.turned ? exit : turn;
    if (late || laneRoom(p,p,target,0.12) < 0.65) {
      if (!late && !P.read.trapped && P.read.turned && !doubled(p) && Math.abs(wide.x)<7 && wide.y>0.7 && wide.y<13.3 &&
          laneRoom(p,p,wide,0.16)>0.95 && !passMates(p).some(q=>segDist(q,p,wide)<0.8))
        return screenStride(p,wide,true);
      P.read.closed = true;
      if (P.phase === 'set' && !P.hit) releasePick(P);
      return null;
    }
    return P.read.trapped ? go(p,target.x,target.y,true) : screenStride(p, target, true);
  }

  // 手递手绕肩路线结束后，内侧被封仍可沿原肩拉开一步。固定相对挡点的落脚位置，
  // 不追着外弹的递球人跑，下一拍仍按真实射程、脚步和扑防决定能不能投。
  function handoffSpace(P,p) {
    const lane=pickShoulder(P,p,P.side), width=3.65;
    if (lane.across<.45 || lane.across>width-.45) return null;
    const range=shotRange(p)-.3;
    const depth=lane.len-Math.sqrt(Math.max(0,range*range-width*width));
    const spot=lane.point(clamp(depth,lane.forward,lane.forward+.7),width);
    if (dist(p,spot)<.5 || laneRoom(p,p,spot,.16)<.84 || passMates(p).some(q=>segDist(q,p,spot)<.8)) return null;
    return {kind:'move',spot,fast:true,value:1.16,reason:'手递手内侧被封，沿空侧拉开'};
  }

  // 持球人和接应人共用这次触球的进展。只记实际推进和已经发生的动作，
  // 重新选战术、横移、短暂退出低位、碰撞顿帧都不能刷新组织时间。
  function attackRead(p,S,d) {
    if (G.needClear) { S.attack=null; return {phase:'clear'}; }
    const now=G.time, K=GM.K;
    const a=S.attack ??= {start:now,progress:now,depth:d,moves:0};
    if (d<a.depth-.85) { a.depth=d; a.progress=now; a.lift=null; }
    if (p.action?.type==='move' && a.lastMove!==p.action) {
      a.lastMove=p.action;
      if (!p.action.postOrigin && !['uu','jab','jabgo'].includes(p.action.kind)) a.moves++;
    }
    if (d<=4) a.insideAt??=now;
    else if (d>4.35) a.insideAt=null;
    const skill=clamp((p.r.hnd-.62)/.30,0,1), iso=mOf(p)==='lone' ? K.t3mSelf : 0;
    const patience=clamp((.7*skill+.3*p.tendency.shot)*(1+.3*iso),0,1);
    const duration=clamp(K.t3SuK*(K.aiSu0+(K.aiSu1-K.aiSu0)*patience),1.2,6);
    a.idle=now-a.progress;
    a.age=now-a.start;
    a.stuck=a.idle>K.t3Stuck+.28+patience || a.age>duration+1;
    a.inside=a.insideAt!=null;
    a.exhausted=p.stam<=GM.ST.act;
    a.phase=lastLook()?'clock':p.dribDead?'dead':a.inside?'finish':a.exhausted?'recover':a.stuck?'reset':'create';
    // 贴防变向、预排后撤和连招共享一次持球的运球余量。大个子在近筐仍有背打和脚步。
    const budget=Math.round(1+patience*(K.ai_cb_max-1));
    a.canHandle=!p.dribDead && !lastLook() && !a.exhausted && !a.stuck && a.moves<budget &&
      (!a.inside || p.r.hnd>=K.t3oBeatHnd && now-a.insideAt<.7 && a.moves<2);
    return a;
  }

  // 第一条路挤不进去时，先脱离身体接触再换角度，避免沿防守人的身体擦着走。
  // 退一步仍在场内、没有队友挡路，才把它当作调整路线。
  function resetLane(p,h,side,a) {
    let best,room=.74;
    // 每次实质推进前只允许退开一次。远离篮筐或已退过，沿弧横移，避免反复退到射程外。
    const back=a.resetDepth===a.depth || GM.distHoop(p)>6.75 ? -.2 : 1.15;
    for (const sign of [side,-side]) {
      const spot={x:p.x-h.x*back-sign*h.y*1.7,y:p.y-h.y*back+sign*h.x*1.7};
      if (Math.abs(spot.x)>7 || spot.y<.8 || spot.y>13 || passMates(p).some(q=>segDist(q,p,spot)<.78)) continue;
      const space=laneRoom(p,p,spot,.22);
      if (space>room) { best=spot; room=space; }
    }
    return best;
  }

  // 已有战术、脚步和投射优先参与比较。没有明确机会时，所有 3v3 模式
  // 都由这一层选择推进、背身或重新组织，不调用另一套单打决策再丢掉投篮输入。
  function developAttack(p,S,f,low,add,readOutlet) {
    const a=S.attack, d=f.d, h=f.h, mode=mOf(p), r=p.r;
    if (a.phase==='finish') return shortFinish(p,f,a,low,add,readOutlet);
    // 高位没有直接攻筐或投篮机会，弱控球人可以先找能组织的队友。
    const organize=(!benchFor(p.tm) || a.stuck && a.idle>2.65) && !T.request && !T.manualRoll && !p.post && passMates(p).every(q=>q.ctrl==='cpu') &&
      d>5.6 && r.hnd<.76 && a.age>.35 && f.fv<2.2;
    if (a.stuck || a.exhausted || organize) {
      if (!T.pick && A.passRecoveryReady(p) && (G.time>T.nextPass || organize) && (!T.clock || G.shotClock>2.2)) {
        for (const q of passMates(p)) {
          if (!available(q) || q.screen3 || dist(p,q)>=10 || emptyReturn(p,q)) continue;
          if (organize && !a.stuck && !a.exhausted && q.r.hnd<r.hnd+.08) continue;
          const pass=dist(p,q)>8?'skip':'chest', read=readOutlet(q,pass);
          if (read===BLOCKED || read!==SCORING && (gapSoon(q)<(a.idle>3.2?1:organize?1.25:1.55) ||
              !a.exhausted && a.idle<2.6 && handle(q)<=handle(p)+.05)) continue;
          add({kind:'pass',to:q,pass,planned:true,value:read===SCORING?1.2:1.02,reason:organize?'高位接应，交给队友组织':'推进受阻，交给队友重新组织'});
        }
      }
      if (a.exhausted) {
        add({kind:'wait',value:1.06,reason:'收脚恢复体力，观察接应'});
        return;
      }
    }
    if (!a.stuck && (p.post || mode==='post' && r.post>=.65 && d<5.65 && !T.pick)) {
      add({kind:'post',value:.69,o:{...A.zeroInp(),post:true,mx:h.x,my:h.y},reason:'背身推进到低位'});
      return;
    }
    // 只在路线可用时沿短目标推进。无路就从另一侧启动，避免每帧反复改变方向。
    let route=a.route;
    if (!route || G.time>=route.until || dist(p,route.spot)<.25) {
      const lane=catchLane(p,.2,defOf(p));
      // 边线一侧没有纵深时往场内调整，别用占据边线的同一侧反复试探。
      const side=Math.abs(p.x)>5.5 ? Math.sign(p.x) : lane.side;
      const front={x:p.x+h.x*2.4,y:p.y+h.y*2.4};
      const clear=pt=>laneRoom(p,p,pt,.2)>.94 && !passMates(p).some(q=>segDist(q,p,pt)<.78);
      const open=clear(front)?front:clear(lane)?lane:null;
      // 换防已封原肩，短步收住观察掩护人，别横切回防守人身上。
      // 真人顺下要留出接球通道，带球向后侧调整而不追着顺下人跑。
      const closed=T.pick?.h===p && T.pick.read?.closed && !T.pick.handoff;
      const depth=T.manualRoll?.h===p ? -1 : 1, width=closed ? 0 : 1.55;
      const reset=!open && a.stuck && !T.pick && !T.manualRoll && resetLane(p,h,side,a);
      const spot=open || reset || {x:clamp(p.x+h.x*depth-side*h.y*width,-7,7),y:clamp(p.y+h.y*depth+side*h.x*width,.8,13)};
      route={spot,reset:!!reset,fast:!!(open || reset) && p.stam>18,until:G.time+(open ? .30 : .46)};
    }
    add({kind:'move',spot:route.spot,fast:route.fast,route,value:a.stuck && route.fast ? .79 : .34,
      reason:route.reset?'受阻换角度，重新拉开传投空间':route.fast?'抓住空侧向筐推进':'调整持球角度再读防守'});
    if (a.stuck && a.idle>2.65 && !T.pick && !p.post && !p.prev.a1 && p.cd<=0 &&
        d<=shotRange(p) && gap(p)>1.55 && jumpWindow(p,{risk:true,horizon:A.jumpLead3(p,1/60,false)}))
      add({kind:'shot',value:1.1,reason:'推进受阻，利用现有出手窗口'});
  }

  function manualCallChoice(p, stopped) {
    const request = T.request, to = request?.p;
    if (!request?.manual || request.h !== p || request.until <= G.time || !to ||
        to.off || to.stun || to.action || to.ctrl === 'cpu' || !A.passRecoveryReady(p)) return null;
    // 真人要球保留线路和开放度判断，不被接球射程、出手偏好或自主传球冷却挡住。
    if (G.needClear && !arc(to.x, to.y) || !G.needClear && !stopped && T.clock && G.shotClock <= 2.2 ||
        gap(to) < callSpace(p) || passRisk(p, to) || cornerReturn(p, to)) return null;
    return { kind:'pass', to, pass:dist(p,to)>8 ? 'skip' : 'chest', planned:true, called:true, value:1.72, reason:'回应真人要球，线路畅通' };
  }
  // 真人发出的指令共用既有的操作限制和传球风险判定。候选交回大脑比较，不在这里传球或出手。
  function playerCall(p) {
    const req = T.request, roll = T.manualRoll?.h === p, wall = T.pick?.manualUse;
    if (!req && !roll && !wall && !T.shootCall || p.action || p.stun || p.z > .05) return;
    if (T.shootCall?.h === p && p.cd <= 0 && !p.prev.a1)
      return { kind:'shot', value:2.3, why:'队友叫投' };
    const feed = (q, pass, value, why) => ({ kind:'pass', to:q.id, target:{ x:q.x, y:q.y }, pass, value, why });
    if (A.passRecoveryReady(p)) {
      const call = manualCallChoice(p, p.dribDead);
      if (call) return feed(call.to, call.pass, call.value, call.reason);
      if (req?.h === p && req.p.ctrl !== 'cpu' && !req.p.off && !req.p.stun && !req.p.action) {
        if (req.kind === 'alley') {
          const lob = alleyRead(p, req.p);
          const value = aiAlley(req, lob, true);
          if (value) return { ...feed(req.p, 'alley', value, '回应空接'), target:{ x:lob.x, y:lob.y } };
        } else if (req.go && !passRisk(p,req.p) && !cornerReturn(p,req.p)) {
          return feed(req.p, 'chest', 1.19, '传切回传');
        }
      }
      if (roll) {
        const q = manualRollRead(p);
        if (q) return feed(q, dist(p,q)<4.5 ? 'bounce' : 'chest', 1.19, '真人掩护后顺下');
        const pop = popRead(p);
        if (pop && !pop.blocked) return feed(pop.s, dist(p,pop.s)>8 ? 'skip' : 'chest', 1.25, '真人掩护后外弹');
      }
    }
    if (wall?.h === p && !wall.closed && !p.dribDead && !p.post && !lastLook()) {
      return { kind:'useScreen', value:1.15, why:'借队友站定的掩护' };
    }
  }
  // 同一接应人只生成一条提前量传球。短距离或有人追时，准确的传手可打快一拍的击地。
  function groundFeed(p,q,roll,read) {
    const d = dist(p,q), t = p.tendency;
    const bounce = read(q,'bounce') === SCORING;
    if (A.legendPass(p,q)?.roll) return bounce ? 'bounce' : null;
    const direct = read(q,'chest') === SCORING;
    if (bounce && (!direct || d < 2 + 3*t.accuracy && (roll || gapSoon(q)<GM.K.t3oCSGap))) return 'bounce';
    return direct ? 'chest' : null;
  }
  function passOptions(p, L, pop, age, stopped, S, add, readOutlet, early) {
    if (!A.passRecoveryReady(p) || !stopped && T.clock && G.shotClock <= 2.2) return;
    const K = GM.K, t = p.tendency, hm = mOf(p), recent = L && G.time - L.at < 1.7;
    const closedPick = T.pick?.manualUse?.h === p && T.pick.manualUse.closed;
    const beatingClose = S.feint?.bite && !S.feint.done && G.time-S.feint.bitAt<.62 && !doubled(p);
    const deniedPop = pop && !beatingClose && G.time - L.at >= (pop.fake ? 0.48 : 0.28);
    const candidate = (to, value, kind, reason, planned = false, popOpen = false) => {
      if (to && !to.off && !to.stun) add({kind:'pass', to, value, pass:kind, reason, planned, popOpen});
    };
    if (identity(p) === 'nash' && !closedPick) {
      for (const roller of teams(p.tm)) {
        const read = A.legendPass(p, roller);
        if (!read || passRisk(p, roller) || gap(roller) <= .8) continue;
        if (read.roll) candidate(roller, 1.28, 'bounce', '两人夹击，击地送给切入队友', true);
        else candidate(roller, 1.25, 'chest', '突破吸引协防，分给外线空位', true);
      }
    }
    const roll = manualRollRead(p);
    if (roll) candidate(roll, 1.19, dist(p, roll) < 4.5 ? 'bounce' : 'chest', '真人顺下，前路封住', true);
    const exit = popRead(p);
    if (exit && !exit.blocked && (!T.pick?.handoff ||
        readOutlet(exit.s,dist(p,exit.s)>8?'skip':'chest')===SCORING)) {
      const popper = exit.s;
      const helps = teams(1-p.tm).some(d => !d.off && markOf(d) === popper && dist(d,p) < K.t3hTake + K.t3oDriveGap &&
        dist(d,p) + 0.5 < dist(d,popper));
      const value = 1.25 + 0.09*t.vision + (helps && GM.distHoop(p) > 2.7 ? 0.13 : 0);
      candidate(popper, value, dist(p,popper) > 8 ? 'skip' : 'chest', '掩护人外弹到出手点', true, true);
    } else if (exit?.blocked && !stopped && !p.post) {
      const spot = passAngle(p,exit.foot);
      if (spot) {
        const crowded = GM.distHoop(p) > 2.7 && teams(1-p.tm).filter(d => !d.off && d.stun <= 0.15 &&
          dist(d,p) < K.t3hTake + 0.65 && dist(d,p) < dist(d,exit.foot)).length >= 2;
        add({kind:'move', value:crowded ? 1.45 : 1.22, spot, popAngle:true, reason:'外弹人已拉开，调整回传角度'});
      }
    }
    const req = T.request;
    const ready = G.time > T.nextPass;
    // 主攻内线要在站定要位时主动生成喂球机会，不能只给已经跑起来的空切加权。
    const paintPlan=benchFor(p.tm)?.plan.attack==='paint';
    if (!stopped && !pop && !T.pick && !p.post && !beatingClose && age>.35 && GM.distHoop(p)>4.4 &&
        (paintPlan && early || S.attack.stuck && ready)) {
      for (const q of passMates(p)) {
        if (!available(q) || mOf(q)!=='seal' || q.screen3 || q.speed>1.2 || GM.distHoop(q)>3.55 ||
            dist(p,q)<2 || dist(p,q)>10 || emptyReturn(p,q)) continue;
        if (outletRead(p,q,'chest',null,false,{seal:true})!==BLOCKED)
          candidate(q,paintPlan?1.27:1.08,'chest','低位卡住身位，传到要位人手上',true);
        else if ((paintPlan && age<2.4 || S.attack.idle<2.8) && passRisk(p,q)) {
          const spot=passAngle(p,q);
          if (spot) add({kind:'move',value:1.04,spot,reason:'运一步找低位传球角度'});
        }
      }
    }
    if (req?.h === p && req.kind === 'alley') {
      const lob = (ready || stopped || age > 0.35) && alleyRead(p, req.p);
      const score = aiAlley(S, lob, true);
      if (score) candidate(lob.p, score, 'alley', '应接应人的空接，路线畅通');
    } else if (req?.h === p && !req.manual && (ready && (recent || age > 0.3) || stopped)) {
      const to = req.p, read = passRead(p, to);
      if (!to.off && !to.stun && !read.risk && (req.go || read.width >= callSpace(p))) candidate(to, req.go ? 1.19 : 1.06, req.kind, '队友要球，线路畅通', req.go);
    }
    if (recent && G.time - L.at >= (pop ? pop.fake ? 0.48 : 0.28 : orgReact(p))) {
      const q = catchOutlet(p, L);
      if (q) candidate(q, 0.88 + 0.20 * look(q, 0.1), dist(p, q) > 8 ? 'skip' : 'chest', '队友接球机会更好');
    }
    if (deniedPop || closedPick) {
      const reset = deniedPop && gapSoon(p) < Math.max(1.55, K.t3JpOpen + 0.4);
      const outlets = teams(p.tm).filter(q => q !== p && !q.off && !q.action && !q.stun &&
        dist(p,q) <= 10 + 3*t.vision && !passRisk(p,q) && (reset || !emptyReturn(p, q)) && gapSoon(q) >= 1.15);
      const q = outlets.sort((a,b) => (look(b,0.15)-look(a,0.15)) + 0.055*(dist(p,a)-dist(p,b)))[0];
      candidate(q, 0.79, q && dist(p,q)>8?'skip':'chest', '第一选择被封，安全转移', reset);
    }
    // 传球恢复前也能提前看一眼顺下，真正离手仍走原有的准备时间。
    if (age > 0.12) for (const q of teams(p.tm)) {
      if (q === p || q.off || q.action || q.stun || req?.kind === 'alley' && req.p === q) continue;
      const roll = rollingTo(p,q), rolling = roll || T.manualRoll?.s === q;
      const depth = GM.distHoop(q), auto = q.ctrl === 'cpu' && (roll || !!benchFor(p.tm));
      let ground = null;
      if (auto && !stopped && depth>1.2 && depth<5.5 && dist(p,q)>1.6 && dist(p,q)<11.8 &&
          (early || ready && age>.3) && (roll || K.t3oCutV>0)) {
        const run = ((hoop.x-q.x)*q.vx + (hoop.y-q.y)*q.vy) / depth;
        if (run>1.15 && (roll || q.cutUntil>G.time || early && run>2.9 && q.r.lay>.76)) {
          ground = groundFeed(p,q,roll,readOutlet);
          if (ground && !roll && q.cutUntil>G.time && !sawCut(p,q)) ground = null;
          if (ground) candidate(q,1.37,ground,roll?'提前给到顺下':'提前给到空切',true);
          else if (roll && !p.post && passRisk(p,q) && gap(p) > .8 && gap(q) > 1.2) {
            const lead = K.t3oDriveLead * t.vision;
            const spot = passAngle(p,{x:q.x+q.vx*lead,y:q.y+q.vy*lead});
            if (spot) add({kind:'move',spot,value:.7+.2*t.pass,reason:'顺下人已启动，横移找传球角度'});
          }
        }
      }
      if (q.cutUntil > G.time || rolling || q.speed > 2.55 && depth <= K.t3AlleyRange || depth < 2.5 && t.vision >= 0.85) {
        const lob = alleyRead(p, q);
        if (!lob) continue;
        const crossing = lob.vision >= 0.65 && depth < 3.35 && lob.into >= -0.33 * q.speed && q.speed > 2.55 && lob.pressure + lob.lane < 0.40;
        const seal = lob.vision >= 0.85 && lob.fronted && depth < 2.5 && lob.finish > 0.78 && lob.into > -0.6;
        // 弱侧横切、绕前后留出的篮下和更远的提前球，都是脚下与防守造出来的窗口。
        if ((!rolling && lob.run < 1.1 && !crossing && !seal) || (depth >= 4.4 && !(lob.vision >= 0.85 && lob.run > 2.7))) continue;
        // 顺下时停球仍看传手能力，其他空切保留原有的停球解围逻辑。
        const feed = auto && (roll || !stopped && lob.run >= 1.1 && !seal);
        const score = aiAlley(S, lob, false, feed ? {ground, from:p, roll} : null);
        // 已经能提前给顺下人传地面球时，空接也可以在同一拍竞争。
        const deliver = roll && ground || age > 0.3 && (ready || stopped || benchFor(p.tm) && lob.run>2 && lob.pressure+lob.lane<0.22);
        if (score && deliver) candidate(q, score, 'alley', '空切接应，空接路线畅通');
      }
    }
    if (!ready && !stopped) return;
    const best = target(p);
    if (stopped) {
      // 停球后两侧都按接球落点判断。安全横传优先短距离，不把隔人长传当成解围。
      for (const q of passMates(p)) {
        const kind=dist(p,q)>8?'skip':'chest', read=readOutlet(q,kind);
        if (read===BLOCKED) continue;
        candidate(q,(read===SCORING?1.1:.90)-.018*dist(p,q),kind,'停球后的出球点');
      }
    }
    if (age <= 0.3) return;
    if (pop && L && G.time - L.at > 0.28 && best.p && !best.risk && best.width > 2.05 &&
        (GM.distHoop(best.p) < 3.1 || jumpWindow(best.p))) {
      candidate(best.p, 0.93, dist(p,best.p)>8 ? 'skip' : 'chest', '外弹被封，转移到空位');
    }
    for (const q of teams(p.tm)) {
      if (feedCut(p,q) && readOutlet(q,'chest')!==BLOCKED) candidate(q, 1.23, 'chest', '空切已经甩开');
    }
    if (!best.p || best.risk) return;
    const q = best.p, back = recent && L.from === q, self = hm === 'lone' ? 1 + K.t3mSelf : hm === 'org' ? 0.8 : 1;
    // 传球线通不等于接到就能得分。常规转移只把队友能投的位置当作更好机会；包夹、停球、真人要球另行处理。
    const low = GM.distHoop(p) < 4 && gap(p) < 1.4 && arc(q.x, q.y) && gap(q) > 1.7;
    const trapped = gap(p) < 1.2 && (Math.abs(p.x) > 7.1 || p.y > 13.6 || p.y < 0.4);
    const improve = K.t3oPassEV > 0 && !back && best.width > 1.7 && age > 0.5 &&
      look(q, 0.2) > look(p, 0.4) * self + 0.05 && K.t3oPassEV * look(q, 0.2) > (0.62 + 0.5 * (0.8 - t.pass) - 0.3 * best.call) * self;
    const org = hm === 'org' && q === S.outlet && G.time - S.outletAt >= orgReact(p) && best.width > 2.3 - 0.6 * t.vision;
    if (trapped || (improve || org || low) && scoringOutlet(q) || best.rolling ||
        doubled(p) && best.width > 1.4 - K.t3DblBar && (t.pass > 0.6 - K.t3DblBar || hm === 'post') ||
        best.value > 1.85 * self - K.t3BarK * (t.pass - 0.7) && gap(p) < 1.6 / self && (t.pass > 0.72 * self || GM.distHoop(q) < 2.7)) {
      const kind = best.rolling && GM.distHoop(q) < 2.7 ? 'bounce' : dist(p, q) > 8 ? 'skip' : 'chest';
      // 看到队友举手且预计接球后仍能得分时，把正在衰减的要球意愿带入与持球推进的比较。
      const call = improve && q.ctrl === 'cpu' && best.call > 0 && readOutlet(q, kind) === SCORING ?
        Math.min(0.10, 0.15 * best.call) : 0;
      candidate(q, best.rolling ? 1.13 : trapped ? 1.06 : 0.82 + 0.17 * look(q, 0.2) + call, kind,
        best.rolling ? '掩护人顺下' : '转给更好的机会', best.rolling);
    }
  }

  // 只调整个人持球意愿。能做几招、能否过人仍由运球包、体力和实际对抗决定。
  function isolationBias(p) {
    // 艾弗森自带试探和续招，保留专属节奏。
    if (identity(p) === 'iverson' || !/后卫/.test(p.arch.pos)) return 0;
    const style = GM.styOf(p);
    // 同样擅长突破，出手意愿越接近或超过分球意愿，越倾向自己继续试探。
    if (style==='slash') return clamp(.5+3.5*(p.tendency.shot-p.tendency.pass+.18),.5,1);
    return style==='chain' ? .7 : 0;
  }
  // 变向落地后先看向筐的两条斜线。下一步也被堵时，只在收招的短窗口内
  // 借空侧横移，不能在同一处来回运。两条线路都沿用已有的防守和队友碰撞判断。
  function dribbleExit(p,f,elapsed) {
    const mark = defOf(p), route = catchLane(p,.18,mark,true);
    if (route.room>.7 && route.help>1.1 && !passMates(p).some(q=>segDist(q,p,route)<.82))
      return {kind:'move',spot:route,fast:true,value:1.18,reason:'变向后沿空肩加速'};
    if (!mark || f.d<=4.6 || elapsed>=.38) return null;
    const lane = shoulderLanes(p,f.h,mark).filter(q=>q.room>.78 && q.help>1.05)
      .sort((a,b)=>b.value-a.value)[0];
    return lane && {kind:'move',spot:lane.spot,fast:true,value:1.16,reason:'收招后横移一步找投篮点'};
  }
  // 外线后卫都有基本变向，其他位置沿用持球能力门槛。换防后也沿用同一判断。
  const canFaceUp = (p,d) => p.r.hnd>=GM.K.t3oBeatHnd || d>5.7 && position(p.arch)==='后卫';
  function shoulderOption(p, f, S, probe, guard) {
    const K = GM.K, h = f.h;
    if (!canFaceUp(p,f.d) || p.stam < K.ai_cb_stMin || p.gather || p.post ||
        p.prev.a3 || p.cd > 0 || (!guard && mOf(p) === 'post') || T.pick?.h === p || f.d < 2.7) return null;
    const d = nearest(teams(1-p.tm).filter(q=>!q.off && !q.stun &&
      dist(q,p)<=Math.max(K.aiDrvSet, guard ? 2.6 : 2.15) && (q.x-p.x)*h.x+(q.y-p.y)*h.y>0),p);
    if (!d) return null;
    // 横移和迎面贴近会缩短读防时间。站稳留步时先看传球和突破，不统一在接球后第几帧启动。
    const sideVel=Math.abs(d.vx*h.y-d.vy*h.x), gap=dist(d,p);
    const press=clamp((2.3-gap)/.95,0,1), shift=clamp(sideVel/1.8,0,1);
    const read=orgReact(p)+K.cbWin;
    const delay=guard && !S.attack.moves ? lerp(read+.12,.14,.45*press+.55*shift) : probe ? .16 : read;
    if (G.time-Math.max(T.acquired,p.mvEndT??-Infinity,p.lastMoveT??-Infinity)<delay) return null;
    const lanes = shoulderLanes(p,h,d);
    const lane = lanes.filter(o=>o.room>=Math.max(0.66,K.t3oDriveGap*0.56) && o.help>=K.t3oDriveGap)
      .reduce((a,b)=>!a||b.value>a.value?b:a,null);
    if (lane) {
      const { dx,dy }=lane, lean=sideVel>=1.35;
      const mismatch = A.firstStepEdge(p,d) * clamp((2.1-dist(d,p))/.85,0,1) * clamp(f.d-4,0,1);
      const control=clamp((p.r.hnd-.58)/.19,0,1);
      const value=guard ? Math.max(.84+.25*control*Math.max(press,shift),lean?1.07:.84) : lean?1.07:.84;
      return {kind:'handle', value:value+.31*mismatch, shoulder:true,
        reason:lean?'领防重心已偏，变向攻反肩':mismatch>.5?'贴防脚步吃亏，抢空侧第一步':'第一步有空侧，向空侧变向',
        o:{...A.zeroInp(),mx:dx,my:dy,dx,dy,a3:true}};
    }
    // 人都站在路上时先试探一次，之后还没有路就换位置，避免向同一面墙连做花式。
    const waitingForScreen = !clearForLead(p) && passMates(p).some(q=>mOf(q)==='screen');
    if (!waitingForScreen && lanes.length===2 && sideVel<1.25 && p.speed<1.25 && !S.probed && gap<1.65)
      return {kind:'handle', value:0.72, probe:true, reason:'两边被罩住，先试探重心', o:{...A.zeroInp(),a3:true,hesi:true}};
    return null;
  }
  function rangeOptions(p, f, limit, S, add, freshCatch) {
    const K = GM.K, d = f.d, read = S.range > G.time;
    const created = p.lastMove === 'stepback' && p.mvEndT >= p.gotT && G.time - p.mvEndT <= K.t3oCSLead;
    if (!arc(p.x,p.y) || d <= limit) return;
    // 刚好站在射程外的大空位也可以垫一步。这里仅开放短调整，不能借此直接远投或强行突破。
    const atEdge = d <= limit + K.aiDeepTol && !read && !created && S.rangeGoal == null;
    if (atEdge && !freshCatch) return;
    const mark = nearest(teams(1-p.tm).filter(q => !q.off), p);
    const lane = catchLane(p, K.t3oDriveLead*(0.5 + 0.5*p.tendency.iq), mark);
    const blocked = lane.room < K.t3oDriveGap;
    if (!atEdge && blocked && lane.helpRoom < K.t3oDriveGap && G.time > T.nextPass && A.passRecoveryReady(p)) {
      const best = target(p);
      let q = catchOutlet(p, T.lastPass || {});
      if (!q && best.p && !best.risk && !best.p.action && !best.p.stun &&
          gapSoon(best.p) > K.t3JpOpen && GM.distHoop(best.p) < d) q = best.p;
      if (q) add({kind:'pass', value:1.13, to:q, pass:dist(p,q)>8?'skip':'chest', reason:'推进路线有协防，转给侧翼'});
    }
    if (!created && (atEdge || !blocked) && (read || !S.range) && p.r.three >= RANGE_READ_THREE && cleanThreeSpace(p)) {
      const scale = (limit - 0.14) / d;
      const spot = {x:hoop.x+p.x*scale, y:hoop.y+(p.y-hoop.y)*scale};
      if (arc(spot.x,spot.y) && laneRoom(p,p,spot,K.t3oDriveLead)>=K.t3oDriveGap) {
        add({kind:'move', value:0.99, spot, fast:d-limit>1.25, range:true, reason:'进射程后在线外收脚'});
        return;
      }
    }
    if (atEdge) return;
    if (blocked) {
      const h=f.h, side=lane.side;
      if (!S.attack.stuck) {
        // 锁住一小段真实的位移目标，开放通道和队友机会仍逐帧参与竞争。
        if (!S.slide || G.time>S.slide.until) {
          const dir = S.slide && G.time-S.slide.until<0.5 && Math.abs(p.x)<6.5 ? S.slide.dir : side;
          S.slide = {dir,until:G.time+0.62,x:clamp(p.x-dir*h.y*2,-7,7),y:clamp(p.y+dir*h.x*2,0.7,13.3)};
        }
        if (laneRoom(p,p,S.slide,0.2)>0.73 && dist(p,S.slide)>0.22)
          add({kind:'move',value:0.62,spot:S.slide,reason:'封路时沿弧线移动'});
        return;
      }

    } else add({kind:'move', value:1.01, spot:lane, fast:true, reason:'距离超出射程，向里推进'});
  }

  // 持球人重新看两边的出口，包括掩护人和正在空切的队友；换防人封一侧并不等于两条路都死了。
  function screenCounter(p, f, edge) {
    const K = GM.K, h = f.h;
    if (!canFaceUp(p,f.d) || f.d <= 2.7 || edge.moves >= (p.r.hnd >= 0.8 && p.stam >= K.ai_cb_stLo ? 2 : 1)) return null;
    const guards = teams(1-p.tm).filter(d => !d.off && d.stun < 0.16 &&
      (d.x-p.x)*h.x + (d.y-p.y)*h.y > -0.2 && dist(p,d) <= K.ai_cb_beatD + 0.6);
    const mark = nearest(guards,p);
    if (!mark) return null;
    // 两人真正封在前方且第三人能得分，直接出球。被掩护挡在身后的追防不占这两个名额。
    const front = teams(1-p.tm).filter(d => !d.off && d.stun < 0.15 && (d.x-p.x)*h.x + (d.y-p.y)*h.y > 0.45 &&
      dist(p,d) < K.ai_cb_beatD + 1 && Math.abs((d.x-p.x)*h.y - (d.y-p.y)*h.x) < K.t3oDriveGap + 0.5);
    if (front.length >= 2 && teams(p.tm).some(q => q !== p && q !== edge.s && !q.off && !q.stun &&
        !q.action && gapSoon(q) >= K.t3oCSGap && scoringOutlet(q) && !passRisk(p,q))) return null;
    const near = Math.max(0.6, K.t3oDriveGap * 0.54);
    const best = shoulderLanes(p,h,mark).filter(o=>o.room>=near).reduce((a,b)=>!a||b.value>a.value?b:a,null);
    if (!best) return null;
    const { dx, dy, spot } = best;
    if (p.cd > 0 || p.prev.a3 || p.gather) return { kind:'move', value:1.16, spot, fast:true, reason:'借挡沿空侧起步' };
    // 正面守住且重心未动，可先顿一下。收招后再算一次出口；有空篮或射手外弹就直接用它。
    const lean = -mark.vx*h.y + mark.vy*h.x;
    const pause = !edge.moves && !p.gather && p.speed < K.t3hAtk && Math.abs(lean) < K.ai_cb_lean &&
      p.r.hnd >= 0.80 && dist(mark,p) > 1.2 && gap(p) > 1.2;
    const o = pause ? { ...A.zeroInp(), a3:true } : { ...A.zeroInp(), mx:dx, my:dy, dx, dy, a3:true };
    return { kind:'handle', value:1.17, o, edge, reason:pause ? '借挡停顿，读换防重心' :
      edge.moves ? '收招后重读空侧，再变向' : '借挡看空侧，变向攻肩' };
  }
  function attackFromPick(p, f, drive, hm, edge) {
    const K = GM.K, r = p.r;
    if (!edge || p.post || p.stam < K.ai_cb_stMin || T.clock && G.shotClock <= 2.2) return null;
    const use = T.pick?.h === p && T.pick.manualUse, s = edge.s;
    // 先走完原有的借挡肩。领防撞墙时后卫可能还在墙后，不能提前变向离开掩护。
    if (use && !use.closed && T.inputs[s.id]?.screen && (!use.passed ||
        G.time - use.goAt < 0.32 && (p.x-s.x)*f.h.x + (p.y-s.y)*f.h.y < 0.22)) return null;
    const scorer = hm === 'rim' || hm === 'lone';
    if (!scorer && p.tendency.pass + p.tendency.vision > 1.85 && T.manualRoll?.h === p &&
        GM.distHoop(s) < GM.distHoop(T.manualRoll.spot) - 0.35 && f.d > 2.7) return null;
    // 善于组织的人仍保留原本的终结判断和找顺下选择；得分手更愿意用干净的通道自己打。
    const fit = 0.52 * Math.max(r.lay, r.dunk) + 0.27 * r.hnd + 0.21 * r.spd;
    if (fit < 0.73 && !drive?.a2) return null;
    const step = Math.min(3.15, f.d), spot = { x:p.x + step * f.h.x, y:p.y + step * f.h.y };
    // 全速冲框时 openDrive 已按双方抵达时间读过追防，不再用静态落点把落到身后的人算回来。
    if ((!drive && laneRoom(p, p, spot, K.t3oDriveLead) < K.t3oDriveGap) || s.screen3 &&
        (s.x - p.x) * f.h.x + (s.y - p.y) * f.h.y > 0 && segDist(s, p, spot) < 0.86) return screenCounter(p, f, edge);
    const value = 1.18 + 0.18 * fit + (scorer ? 0.06 : 0);
    if (drive?.a2) return { kind:'finish', value:value + 0.08, o:drive, drive:true, reason:'借挡甩开防守，自己终结' };
    if (f.d <= 2.7) return null;
    return { kind:'move', value, spot, fast:true, reason:'借挡后前路畅通，自己推进' };
  }

  // 已向篮筐推进、第二名防守人真封到路线时，优先读被补防放掉的接应点。
  function driveKick(p, f, gathering, readOutlet) {
    const K = GM.K, cover = T.cover?.h === p ? T.cover : null;
    const coach = benchFor(p.tm);
    if (p.post || f.d > K.t3hMax || !A.passRecoveryReady(p) || T.clock && G.shotClock <= 2.2) return null;
    if (!gathering && (G.time <= T.nextPass && !(coach && G.time-T.acquired>.22) ||
        f.fv < p.speed * .65 || f.fv <= K.t3hAtk && !(cover && f.fv>.45 || coach && f.fv>1.35 && f.d<5.8))) return null;
    // 冲得越快，越要在真正收球前看见下一步的协防；等防守人贴身才读已经偏晚。
    const reach = Math.max(coach || gathering ? 3.3 : 0, Math.max(K.t3hTake, f.fv * K.t3oDriveLead) + K.t3oDriveGap);
    const free = new Set();
    for (const d of teams(1 - p.tm)) {
      if (gathering && !p.action.si && (p.action.entryGuard & (1 << d.id))) continue;
      const mark = markOf(d);
      if (mark && mark !== p && !d.off && d.stun <= 0.15 && dist(d, p) <= reach &&
          cutsOffRim(p, d, f)) free.add(mark);
    }
    if (!gathering && coach && cover?.helper && !cover.helper.off && f.d<6.2 && f.fv>1.5) {
      const d=cover.helper, q=markOf(d);
      const shade=segDist(d,p,hoop);
      if (q && q!==p && dist(d,p)<reach+1.6 && dist(d,q)>2.15 &&
          dist(d,cover.spot)<2.3 && shade<1.7 && GM.distHoop(d)<f.d) free.add(q);
    }
    if (!free.size) return null;
    const scoring = q => {
      const kind = dist(p,q)>8 ? 'skip' : 'chest';
      return (gathering ? outletRead(p,q,kind,null,true,{air:true}) : readOutlet(q,kind,true)) === SCORING;
    };
    const choices = passMates(p).filter(q => !q.action && !q.stun && !q.screen3 && q.z < .1 &&
      (!gathering || arc(q.x,q.y) && q.r.three >= .72 && GM.distHoop(q) > f.d + 1.35) &&
      gapSoon(q) >= (gathering ? 1.95 : K.t3JpOpen + .25) && (coach || gathering ?
        scoring(q) : !passRisk(p,q) && scoringOutlet(q)) &&
      (gathering ? passWindow(p,q).seen : !arc(q.x,q.y) || seesKick(p,q)));
    const rank = q => look(q, .15) + (free.has(q) ? .24 : 0) - .035 * dist(q,p);
    const to = choices.reduce((a, b) => !a || rank(b) > rank(a) ? b : a, null);
    return to && { kind:'pass', to, pass:dist(p,to)>8 ? 'skip' : 'chest', planned:true, kick:true,
      value:(coach && (free.has(to) || arc(to.x,to.y))?1.36:1.17) + 0.13 * p.tendency.vision, reason:'突破吸引协防，分给真正空位' };
  }

  // 每拍按场上站位找实际对抗的人，背打、近筐终结、空中出球共用。换防后原来的盯人关系可能还没更新。
  function postMatchup(p,f) {
    const h = f.h, r = p.r, foes = teams(1-p.tm).filter(q => !q.off);
    const along = q => (q.x-p.x)*h.x + (q.y-p.y)*h.y;
    const side = q => (q.y-p.y)*h.x - (q.x-p.x)*h.y;
    const front = foes.filter(q => q.stun <= .15 && along(q) > -.18 && Math.abs(side(q)) < 1.1 && dist(q,p) < 2.35);
    const mark = nearest(front,p) || nearest(foes,p), near = mark ? dist(mark,p) : Infinity;
    const route = {x:p.x+h.x*Math.max(.5,f.d-.77), y:p.y+h.y*Math.max(.5,f.d-.77)};
    const help = laneRoom(p,p,route,.25,mark) < .82 ||
      foes.some(q => q !== mark && q.stun <= .15 && dist(q,p)<1.65 && along(q)>-.55);
    const body = mark ? .55*Math.log(Math.max(.1,A.powOf(p)/A.powOf(mark))) + .17*(r.str-mark.r.str) : 0;
    const edge = mark ? body + .35*((r.post || 0)-(mark.r.intD ?? mark.r.def)) : 0;
    const dunk = p.action ? '' : A.postDunkWindow(p,f);
    // 能顶动和能在对方面前完成出手缺一不可。背打技术影响推进，不限制接到前板后能否直接站扣。
    const dk = p.action ? p.action.type === 'dunk' : dunk ? r.sdunk >= r.lay : f.dunk && r.dunk >= r.lay;
    const margin = !help && near < 2.15 && f.d <= 3.85 && (p.action || p.stam >= 15) && body > 0 ?
      Math.min(body, contactEdge(p,mark,f,dk)) : 0;
    const mismatch = margin >= GM.K.t3oMismatch ? Math.min(1,margin) : 0;
    return {mark, near, along, side, help, edge, dunk, mismatch};
  }

  // 只给没有现成立即终结、脚步或背打选择的近筐回合补一个出口。
  // 接近篮筐才开始计时，熟练持球人有更多时间调整，离开低位或换手后重新观察。
  function shortFinish(p,f,a,low,add,readOutlet) {
    const {d,h}=f, elapsed=G.time-a.insideAt;
    const protect=p.r.hnd>=.70 && !a.stuck && !a.exhausted && elapsed<1.25;
    if (!p.post && elapsed<.65 && mOf(p)==='post' && p.r.post>=.72 && !a.exhausted && d>1.8)
      add({kind:'post',value:.92,o:{...A.zeroInp(),post:true,mx:h.x,my:h.y},reason:'低位落背身，观察防守脚步'});
    if (a.exhausted || low?.help || doubled(p) || elapsed>.85) {
      const out=postOutlet(p);
      if (out && readOutlet(out.to,out.pass,true)===SCORING) add(out);
    }
    if (a.exhausted) {
      if (A.passRecoveryReady(p) && G.time>T.nextPass) {
        for (const q of passMates(p)) {
          if (!available(q) || q.screen3 || gapSoon(q)<1.65 || emptyReturn(p,q)) continue;
          const pass=dist(p,q)>8?'skip':'chest';
          if (readOutlet(q,pass)!==BLOCKED)
            add({kind:'pass',value:1.06,to:q,pass,planned:true,reason:'低位无力起跳，交给安全接应'});
        }
      }
      add({kind:'wait',value:.96,reason:'低位体力不足，收脚护球'});
      return;
    }
    const ready=p.cd<=0 && !p.prev.a2 && !p.prev.a1 && !(p.rebLandEnd>G.time);
    const finish=ready && (canFinish(p,f,f.back?'back':'normal') || canFinish(p,f,'stand') || canFinish(p,f,'dunk'));
    const contested=low && low.near<1.55 && low.mark.stun<=.15 && low.along(low.mark)>0;
    // 行进间的直冲终结已由 openDrive 判断，不能仅因速度够快就越过它的护框判断。
    if (!protect && finish && (elapsed>.65 || !contested && d<=2.15)) {
      add({kind:'finish',value:1.13,drive:true,o:{...A.zeroInp(),mx:h.x,my:h.y,a2:true},reason:'低位收球，迎着单防终结'});
    } else if (!protect && ready && elapsed>.95 && d>.45) {
      if (p.post) add({kind:'finish',value:1.12,o:{...A.zeroInp(),post:true,a1:true},reason:'低位背身就地出手'});
      else add({kind:'shot',value:1.12,reason:'低位受阻，收球短投'});
    } else {
      // 正下方没有合法起跳点。向场内迈出篮板投影，再用同一套终结判断。
      const side=contested ? -Math.sign(low.side(low.mark))*.72 : 0;
      const spot=d<.75 ? {x:hoop.x,y:hoop.y-1.2} : {x:p.x+h.x-h.y*side,y:p.y+h.y+h.x*side};
      add({kind:'move',spot,value:.77,fast:false,reason:'低位护球，短步靠近起跳点'});
    }
  }

  function postOutlet(p) {
    if (G.time <= T.nextPass || !A.passRecoveryReady(p)) return null;
    const open = teams(p.tm).filter(q => q!==p && !q.off && !q.stun && !q.action && scoringOutlet(q))
      .map(q => ({q, read:passRead(p,q)}))
      .filter(x => !x.read.risk && x.read.width >= Math.max(1.6,GM.K.t3JpOpen))
      .sort((a,b) => look(b.q,.15)-look(a.q,.15))[0];
    return open ? {kind:'pass',to:open.q,pass:dist(open.q,p)>8?'skip':'chest',value:1.39,planned:true,reason:'低位协防收缩，分给空位'} : null;
  }

  function powerPostChoice(p, f, S, mode, low) {
    const r = p.r, middle = .5*(r.mid + (r.fade ?? r.mid)), h = f.h;
    const {mark, near:gap, along, side, help, edge, dunk, mismatch} = low;
    if (f.d < GM.K.sdMin || p.stam < 15 || r.sdunk < .83 || (r.str < .84 && !(mismatch && f.d <= 2.7)) ||
        ((r.post || 0) < .71 && !mismatch) || r.sdunk - middle < .18) return null;
    const plan = S.powerPost || { start:G.time, progress:G.time, depth:f.d, turn:false };
    const engaged = p.post || mode === 'post' || S.powerPost;
    if (!engaged && f.d > 3.85) return null;
    if (help) return engaged ? postOutlet(p) : null;

    if (f.d < plan.depth - 0.18) { plan.depth = f.d; plan.progress = G.time; }
    const leverage = mark && edge >= 0.14 && along(mark) > 0.12 && gap < 2.15 && mark.z < 0.30;
    const past = !mark || along(mark) < 0.17 || mark.stun > 0.15 || mark.seal > G.time;
    const jumping = mark?.action?.type === 'block' && mark.z > 0.12 && gap < 1.4 && along(mark) > 0;
    if (dunk && !jumping && (mismatch || leverage || past || gap >= 1.65)) {
      const o = { ...A.zeroInp(), post:p.post };
      if (dunk !== 'brake' && p.cd <= 0 && !p.prev.a2) {
        o.a2 = true;
        return {kind:'finish',value:1.52,o,reason:dunk==='skill'?'顶深后用专属暴扣':'占住篮下双脚发力扣'};
      }
      return {kind:'backDown',value:1.20,plan,o,reason:'到站扣点先收住脚步'};
    }

    const idle = G.time - plan.progress, elapsed = G.time - plan.start;
    if (!leverage && !(past && (S.powerPost || p.post || f.d <= 2.75))) return null;
    if (jumping || elapsed > 2.5 || idle > 0.95 && (plan.turn || gap > 1.45)) return null;
    if (T.clock && G.shotClock < 2.65) return null;
    if (idle > 0.54 && p.post && !plan.turn && gap <= 1.45 && f.d >= 2.08 && f.d <= 3.75 &&
        p.cd <= 0 && !p.prev.a3) {
      const sd = side(mark)>0 ? -1 : 1, dx = 0.73*h.x-0.68*sd*h.y, dy = 0.73*h.y+0.68*sd*h.x;
      const foot = {x:p.x+1.16*dx,y:p.y+1.16*dy};
      if (Math.abs(foot.x)<7.18 && foot.y<13.15 && GM.distHoop(foot)<f.d-0.22 && laneRoom(p,p,foot,0.20,mark)>=0.85) {
        return {kind:'backDown',value:1.19,plan,turn:true,o:{...A.zeroInp(),post:true,a3:true,dx,dy},reason:'正面推不动，卸到空侧沉底'};
      }
    }
    const v = Math.min(1,Math.max(0.31,(f.d-1.55)*1.45));
    const useBack = mark && along(mark)>0.12 && gap<2.15 && !p.postFaceLock && (leverage || p.post);
    // 保留用于背打的向前推杆，不让通用运球包反复退出背身；已经过肩就短步面筐。
    const o = { ...A.zeroInp(), mx:h.x*v, my:h.y*v, post:useBack };
    return {kind:'backDown',value:leverage?1.14:1.10,plan,o,reason:useBack?'有吨位优势，背身顶深':'防守在后，短步走进站扣点'};
  }

  const POST_MIX_NAMES = { power:'强起', dream:'梦幻脚步', turn:'转身切入', hook:'勾手', fade:'背身后仰', face:'面框进攻' };
  function postMixRead(p,f,low) {
    const h=f.h, {mark,near,along:ad,side:lat}=low;
    const bite=!!mark && near<2.3 && mark.z>0.12 && (mark.action?.type==='block'||mark.vz<1);
    const sides=[-1,1].map(s=>{
      const x=p.x+h.x*0.80-h.y*s*0.74, y=p.y+h.y*0.80+h.x*s*0.74, foot={x,y};
      if(Math.abs(x)>7.16||y>13.3)return null;
      const clear=laneRoom(p,p,foot,0.16,bite?mark:null);
      return {s,clear,value:clear+(mark ? -Math.sign(lat(mark))*s*0.24 : 0)};
    }).filter(Boolean).sort((a,b)=>b.value-a.value);
    return {mark,near,bite,side:sides[0],front:mark?ad(mark):-1};
  }
  function postMixWeights(p,f,R,power) {
    const r=p.r, post=r.post||0, hook=r.hook||0.4, fade=r.fade??r.mid, dq=bt(p,'dream');
    const room=R.side?.clear||0, tight=R.near<1.50;
    const feet=clamp((0.5*r.spd+0.5*r.acc-0.45)/0.40,0,1);
    return {
      power: power?.kind==='backDown' ? 2.0*Math.max(0,(r.sdunk-(r.mid+fade)/2))*r.str : 0,
      dream: dq>0 && post>=0.79 && r.lay>=0.73 && f.d<3.25 && tight && !R.bite ?
        (0.70 + 1.85*dq) * post * (0.70+0.65*feet) * (R.mark?.stance ? 1.12 : 1.28) : 0,
      turn: room>=0.73 && post>=0.74 && f.d>1.60 ? 1.40*post*r.lay : 0,
      hook: hook>=0.5 && f.d<=Math.min(4.8,GM.K.hkRng0+GM.K.hkRngS*hook) ? 1.95*hook*post*(R.front>0?1.13:0.82) : 0,
      fade: fade>=0.64 && f.d>=1.8 ? 1.85*fade*fade*(tight?1.14:0.9) : 0,
      face: r.lay>=0.70 && (R.near>1.35||room>1.07) ? 1.25*r.hnd*r.lay*(R.front>0.3?0.8:1.24) : 0
    };
  }
  function mixPostChoice(p,f,S,power,low) {
    const P=S.postMix;
    if ((!p.post && !P) || p.r.post<0.72 || f.d<0.60 || f.d>4.15 || !f.inside || p.stam<14 ||
        (T.clock && G.shotClock<2.6) || (P && (P.done || G.time>P.until))) return null;
    if (power?.kind==='finish'||power?.kind==='pass') return null; // 已顶开或协防明朗，直接兑现优势。
    if (power?.kind==='backDown' && p.r.sdunk - (p.r.mid + (p.r.fade ?? p.r.mid))/2 > 0.30) return null;
    if (low.help) return postOutlet(p);
    const R=postMixRead(p,f,low);
    let set=P;
    if (!set) {
      const weights=postMixWeights(p,f,R,power), sum=Object.values(weights).reduce((a,b)=>a+b,0);
      if (sum<=0) return null;
      let u=A.rnd()*sum, kind;
      for(const [k,v] of Object.entries(weights)) if(v>0 && (u-=v)<0){kind=k;break;}
      set=S.postMix={kind,start:G.time,until:G.time+2.25,moved:false,fakes:p.postFakeN||0,side:-Math.sign((R.mark && R.side?.s) || -1),weights};
    }
    if (set.kind==='power') return power || null;
    return postMixStep(p,f,R,set);
  }
  // 只把本人的低位脚步翻译成按键。由各自的观察层提供对位和空侧，动作层仍校验脚步与冷却。
  function postMixStep(p,f,R,set) {
    const h=f.h;
    const s=R.counter?.s||R.side?.s||set.side;
    const move=(mx,my,reason)=>({kind:'postMix',value:1.20,set,moved:true,o:{...A.zeroInp(),post:true,a3:true,dx:mx,dy:my},reason});
    const wait=()=>({kind:'postMix',value:1.06,set,o:{...A.zeroInp(),post:p.post},reason:'低位收脚等下一拍'});
    const shot=(kind,fakeSide)=>{
      if (p.cd>0 || p.prev.a1) return wait();
      const fake=kind==='fake', away=kind==='fade';
      const o={...A.zeroInp(),post:p.post||kind!=='face',a1:true,postFakeSide:fake?fakeSide:0,mx:away?-h.x:0,my:away?-h.y:0};
      return {kind:'postMix',value:1.18,set,o,fake,done:!fake,reason:fake?'梦幻脚步 · '+(fakeSide>0?'左晃':'右晃'):'低位选择 · '+POST_MIX_NAMES[kind]};
    };
    const lay=kind=>{
      if (p.cd>0 || p.prev.a2) return wait();
      const o={...A.zeroInp(),a2:true,post:p.post,postFinish:kind,mx:h.x*0.71-h.y*s*0.71,my:h.y*0.71+h.x*s*0.71};
      if (kind==='under' && set.rhythm) {
        o.postPivot=set.side;
        if (set.plant?.feet) o.postFeet=set.plant.feet;
        o.postSlip=R.wide || R.counter?.kind==='postSlip';
      }
      return {kind:'postMix',value:1.46,set,done:true,o,reason:R.wide?'绕开起跳守将的落点，横跨上下步':R.counter?'守将压向一侧，反向上下步':kind==='under'?'守将起跳，空侧上下步':'转开后走空侧上篮'};
    };
    const escape=()=>p.r.fade>=0.70&&R.near<1.58?'fade':p.post||p.postMove?'hook':'face';
    if (set.kind==='dream') {
      const n=(p.postFakeN||0)-set.fakes;
      if ((R.counter || R.bite && !R.covered && R.side?.clear>=0.84) && f.lay && f.d<=3.1 && p.r.lay>=0.73) return lay('under');
      // 实际收球虚晃才换肩。防守不跳、没有退开、时间和体力都够时再接下一拍。
      const again = !set.beats || GM.postFakeAllowed(p) && p.stam>16+4*n &&
        (!T.clock || G.shotClock>=3.1+.55*n) && (n<2 || R.near<1.35 && f.d<=3.1 && R.side?.clear>=.84);
      if (n<(set.beats||2) && again && p.post && R.near<1.65 && !R.bite && (n===0||!T.clock||G.shotClock>=3.65)) {
        const step = shot('fake',n%2?-set.side:set.side);
        if (set.beats && step.fake) {
          step.o.postFakeBeat=n+1;
          step.o.postRhythm=set.rhythm;
          if (set.shake) {
            // 整串动作只建一次脚印，退出这次背身随 set 释放。
            step.o.postRock=set.plant ??= {amount:set.shake};
          }
        }
        return step;
      }
      return shot(escape());
    }
    if (set.kind==='turn'||set.kind==='face') {
      if (!set.moved && p.post && p.cd<=0 && !p.prev.a3) {
        if (set.kind==='face') return move(-h.x,-h.y,'背身转面框，重新看护框');
        if (R.side?.clear>=0.70) return move(h.x*0.24-h.y*s*0.97,h.y*0.24+h.x*s*0.97,'转身踩向防守空侧');
      }
      if (set.moved && f.lay && f.d<=3.45 && (R.bite||R.front<0.25||R.near>1.2) && R.side?.clear>=0.84 && p.r.lay>=0.70)
        return lay(R.bite&&f.d<=3.1?'under':'face');
      return shot(escape());
    }
    return shot(set.kind);
  }

  // 外线没读到投传突时，沿空侧带一步，再看领防重心。一次只走一个方向。
  function probeStep(p, S) {
    const K = GM.K, d = GM.distHoop(p);
    if (d < 4.2 || p.stam < K.ai_cb_stMin || p.dribDead || p.post || p.stun || p.z > .05 || doubled(p)) return null;
    const x = (hoop.x-p.x)/d, y = (hoop.y-p.y)/d;
    let step = S.step;
    if (!step || G.time >= step.until) {
      const lane = catchLane(p,.2,defOf(p));
      const side = lane.side, depth = d>shotRange(p) ? .58 : .08;
      const spot = { x:clamp(p.x-y*side*1.15+x*depth,-6.95,6.95),
        y:clamp(p.y+x*side*1.15+y*depth,.8,13) };
      if (dist(spot,p)<.6) return null;
      step = { ...spot, from:{x:p.x,y:p.y}, until:G.time+.45 };
    }
    if (laneRoom(p,p,step,.16)<.85 || passMates(p).some(q=>segDist(q,p,step)<1.12)) return null;
    S.step = step;
    const o = go(p,step.x,step.y,false);
    const pace = .28+.36*p.r.hnd;
    o.mx *= pace; o.my *= pace;
    return o;
  }
  function runBallChoice(p, S, win, dt) {
    switch (win.kind) {
      case 'wait':
        if (win.show && !S.attack.relief) S.attack.relief=showForPass(p);
        return A.zeroInp();
      case 'shot': {
        const o = pressJumpShot(p);
        if (o.a1 && win.dir) Object.assign(o,win.dir);
        if (win.call && o.a1) T.shootCall = null;
        return o;
      }
      case 'pass':
        send(p, win.to, win.pass || 'chest');
        return A.zeroInp();
      case 'exchange':
        S.exchanged = true; clearPick(); T.handoff = win.route;
        if (win.route.side) T.lastExchange={from:p,to:win.route.to,until:G.time+5};
        return { ...A.zeroInp(), post:true };
      case 'clear':
        if (!win.step) return liftInput(p);
        if (!S.boardStep) {
          S.boardStep=win;
          // 同一条沿弧路线用于跑位、预判接球和实际送球，不能在发球时另选接应点。
          if (win.wing) win.to.ai.boardLook={since:T.acquired,spot:win.wing,until:G.time+.55};
        }
        return go(p,win.step.x,win.step.y,true);
      case 'pick': return win.o || pickHandler(p, true) || A.zeroInp();
      case 'screen':
        startPick(win.s, p, win.d);
        if (benchFor(p.tm)) return pickHandler(p) || A.zeroInp();
        return A.zeroInp();
      case 'postMix':
        p.ai.postChain=0;
        if (win.fake!=null) p.ai.fakeNext=win.fake;
        if (win.done || win.moved) win.set.pending = win.moved ? 'move' : 'finish';
        return win.o;
      case 'backDown':
        S.powerPost = win.plan;
        if (win.turn) { win.plan.turn = true; win.plan.progress = G.time; }
        p.ai.fakeNext = false;
        return win.o;
      case 'finish':
        if (win.o.a1 || win.o.a2 || win.o.a3) p.ai.fakeNext = false;
        return win.o;
      case 'handle':
        p.ai.fakeNext = false;
        if (win.edge) {
          win.edge.moves++;
          win.edge.until = Math.min(win.edge.key + 2.4, G.time + 0.85 + GM.K.cbWin);
        }
        if (win.queued) p.ai.comboAt = -1;
        if (win.shoulder) S.shoulder = G.time;
        if (win.chain) S.chain = win.chain;
        if (win.probe) S.probed = true;
        if (win.answer) p.ai.probeT = G.time + 3.5;
        return win.o;
      case 'fake': {
        const o = pressJumpShot(p);
        if (o.a1) {
          p.ai.fakeNext = true;
          S.feint={at:G.time,close:win.close,pivot:win.pivot};
          if (win.pop) win.pop.fake=true;
        }
        return o;
      }
      case 'upstep':
        return { ...A.zeroInp(), plannedStep:true, a3:true, dx:win.side.dx, dy:win.side.dy };
      case 'post': return win.o;
      case 'probe': return probeStep(p,S) || A.zeroInp();
      case 'move':
        if (win.route) {
          S.attack.route=win.route;
          if (win.route.reset) S.attack.resetDepth=S.attack.depth;
        }
        if (win.reject) {
          S.rejectedUntil = G.time+.42;
          if (stretchPick(T.pick.s)) releasePick(T.pick, 'abort');
          else clearPick();
        }
        if (win.attackClose) S.attackClose = true;
        if (win.cancelCombo) p.ai.comboAt = -1;
        if (win.range) {
          if (!S.range) S.range = G.time + 1.45;
        }
        if (win.feint) win.feint.counter={at:G.time,spot:win.spot};
        if (win.pop) { win.pop.drive ??= win.age; win.pop.close = win.close; }
        if (win.settle && !S.settle) S.settle = win.spot;
        return go(p, win.spot.x, win.spot.y, win.fast);
      default: return A.zeroInp();
    }
  }

  function ballInput(p, dt) {
    const K = GM.K, a = p.action, d = GM.distHoop(p), age = G.time - T.acquired;
    const L = K.t3oCS > 0 && T.lastPass?.to === p && T.lastPass.at === p.passCatchT ? T.lastPass : null;
    const e = L ? G.time - L.at : Infinity, S = observeBall(p, L);
    // 碰撞顿帧时 T3 已选好输入但还没推进球员。看到实际动作再消费这一步。
    const attack=attackRead(p,S,d);
    const post = S.postMix;
    if (a && post?.pending) {
      if (post.pending === 'move' && a.type === 'move') post.moved = true;
      if (post.pending === 'finish' && shooting(p)) post.done = true;
      post.pending = null;
    }
    const pop = L?.pop && !p.post && !S.afterClear && e >= 0 && e <= (L.popRead?.fake ? 1.55 : 0.9) ? L.popRead : null;
    const feint = observeFeint(p,S);
    const urgent = lastLook(), stopped = !!p.dribDead, P = T.pick;
    const usingPick = P?.h===p && !a && !p.stun && !p.post && !G.needClear && !stopped && !urgent;
    const automatic = usingPick && P.read && !P.manualUse && !P.handoff && !P.offball && !pop &&
      d>2.7 && (P.hit || P.read.passed) && pickEdge(p);
    const through = automatic ? pickExit(P,p) : usingPick && P.handoff && handoffStep(P,p);
    // 交接后的第一攻只跟本次接球走。两人真贴住、停球或读秒，马上恢复常规出球。
    const handoff = usingPick && P.handoff && !P.read.trapped && G.time-P.read.at<1.4 &&
      p.stam>=K.ai_cb_stMin && d>2.7 && (!doubled(p) || gap(p)>1.2 && !doubled(p,true));
    // 过肩这一拍就能读到新产生的借挡优势，直接接上突破或急停。
    const edge = pickEdge(p);
    const screen = edge?.s || (T.manualRoll?.h === p && T.manualRoll.s) ||
      (P?.h === p && !P.offball && (P.hit || P.manualUse || P.phase === 'roll') && P.s);
    const bias = benchFor(p.tm) && isolationBias(p);
    // 单打意愿只延长先自己攻的时间。面对单防做变向、接下一招，不以风格为开关。
    const faceUp = !G.needClear && !stopped && !urgent && !p.post && !pop && !feint && !edge &&
      !P && p.stam >= K.ai_cb_stMin && (!T.clock || G.shotClock > 3) && !doubled(p);
    const single = faceUp && bias && !S.afterClear;
    const probe = single && age < 1.45 && d > 4;
    const handler = faceUp && !T.request && !T.manualRoll && canFaceUp(p,d) &&
      !passMates(p).some(q=>q.ctrl!=='cpu' && (T.inputs[q.id]?.screen || q.screen3 || q.cutUntil>G.time ||
        q.speed>1.5 && GM.distHoop(q)<5));
    const link = handler && attack.canHandle;
    let advantage = 0, attacking = false;
    const choices = [], outlets = new Map();
    function readOutlet(q, kind, kick) {
      const key = q.id + ':' + kind + (kick ? ':kick' : '');
      if (!outlets.has(key)) outlets.set(key,outletRead(p,q,kind,screen,kick));
      return outlets.get(key);
    }
    const insidePlay = c => c.called || c.pass==='alley' || GM.distHoop(c.to)<=2.7 ||
      c.planned && (rollingTo(p,c.to) || c.to.cutUntil>G.time);
    const add = c => {
      if (c.kind==='handle' && !attack.canHandle) return;
      if (stopped && c.kind==='pass' && !c.called && c.pass!=='alley' && readOutlet(c.to,c.pass||'chest',c.kick)===BLOCKED) return;
      // 还在绕肩且出口畅通时，按实际弧线读防守。掩护旁有人不等于已经堵住突破。
      if (through && c.kind !== 'pick' && c.kind !== 'pass' && c.kind !== 'shot' &&
          !(c.kind === 'finish' && c.o?.a2) && !c.brake) return;
      if (c.kind !== 'pass' || c.to && !c.to.off && !c.to.stun && !cornerReturn(p,c.to) &&
          (c.planned || c.pass === 'alley' || !emptyReturn(p,c.to))) {
        // 普通横传等过肩再比。真人要球、夹击、顺下、空切和篮下机会仍按原有线路判断。
        if (through && !P.read.trapped && !doubled(p) && c.kind==='pass' && !insidePlay(c)) return;
        // 单防下真有得分手段时，贴身不等于突破被封。普通转移要和自己的机会比，保留战术切入、空接和真人要球。
        if (advantage && c.kind === 'pass' && !c.called) {
          if (c.kick) return;
          if (!c.planned && c.pass !== 'alley') c.value *= 1 - advantage;
        }
        if (c.kind==='pass' && !G.needClear && !stopped && !urgent && !c.called && c.pass!=='alley' &&
            !p.post && arc(c.to.x,c.to.y) && (c.kick || attacking) &&
            !seesKick(p,c.to)) return;
        if (c.kind==='pass' && benchFor(p.tm) && !G.needClear && !stopped && !urgent && !c.called) {
          // 清球后向外围转移也要看接球落点，不能让低分的危险传球在没有其他候选时胜出。
          if (!screen && !c.planned && d > 5.5 && c.pass !== 'alley' &&
              readOutlet(c.to,c.pass || 'chest',c.kick) === BLOCKED) return;
          if (c.to.screen3 && !doubled(p)) return;  // 先让掩护人离开原位，不能把球塞回还在挡人的队友手里
          if (L?.from===c.to && e<2.4 && !doubled(p) && c.pass!=='alley' && !c.popOpen && !c.kick) {
            const moved=L.fromSpot && dist(c.to,L.fromSpot)>1.3;
            if ((L.returns || !moved) && readOutlet(c.to,c.pass||'chest')!==SCORING) return;
          }
        }
        if (c.kind === 'pass' && screen && !G.needClear && !stopped && !urgent && !c.called && !c.popOpen && c.pass !== 'alley') {
          // 包夹允许安全转移，但不能用接球人此刻的间距覆盖飞行途中被截、落点被封的判断。
          const read = readOutlet(c.to,c.pass || 'chest',c.kick);
          if (read === BLOCKED || read === SWING && !(doubled(p) && gapSoon(c.to)>gap(p)+0.65)) return;
        }
        choices.push(c);
      }
    };
    let ownScreenLook = false, firstAttack = false;
    if (p.stun || p.z > 0.05 && !a) return A.zeroInp();
    if (a && !G.needClear && airDish(p)) return A.zeroInp();
    if (a?.kind==='uu') return A.zeroInp();
    // 只给实际启动的攻肩动作挂一次连招。遇到协防或收招后由持球决策重新读场。
    if (S.chain && a?.type === 'move') {
      if (link) A.cbStart(p,S.chain.tok,S.chain.side);
      S.chain = null;
    }
    if (!link || a?.type !== 'move') {
      S.chain = null;
      p.ai.cb = null;
    }
    if (a && !(feint && a.type === 'fake')) {
      const o = A.aiInput(p, dt);
      if (link && a.type === 'move' && o.a3) {
        const landing = A.retreatSpot(p,o);
        if (landing && GM.distHoop(landing) > shotRange(p)) { p.ai.cb = null; return A.zeroInp(); }
        o.rsNoFin = true;
      }
      return o;
    }
    const response=biteResponse(p,feint,dt);
    if (response) choices.push({...response,value:1});
    else if (!a) { const call = manualCallChoice(p, stopped); if (call) add(call); }
    if (!response && G.needClear) {
      if (!a && !stopped) add({kind:'clear', value:0.70, reason:'先清球'});
      const outlet = clearReceiver(p);
      if (outlet) add(outlet);
    } else if (!response && !a) {
      const outside = arc(p.x, p.y), f = A.finPlan(p), hm = mOf(p), r = p.r;
      attacking = d<5.5 && f.fv>1.35 && f.fv>=.65*p.speed;
      const limit = Math.min(shotRange(p), S.rangeGoal ?? Infinity), last = T.shootCall;
      const readRange = S.range > G.time;
      const recv = L && e < 0.75 && !pop && outside && r.three >= 0.76 && r.three + 0.1 >=
        0.65 * Math.max(r.lay, r.dunk) + 0.2 * r.str + 0.15 * r.spd;
      const ready = p.cd <= 0 && !p.prev.a1;
      // 已能续上的运球先看落点和改线，不能再为新假投中途合球。
      const queued = attack.canHandle && !automatic && !pop && !recv && p.ai.comboAt > 0 && G.time >= p.ai.comboAt && p.cd <= 0 &&
        p.stam > 20 && gap(p) < 2.4 && !p.prev.a3;
      const catchDisabled = !L && T.lastPass?.to === p && G.time - T.lastPass.at < 0.56;
      const turned = p.lastMove && p.lastMove !== 'stepback' && p.mvEndT >= p.gotT && G.time - p.mvEndT <= (single ? .85 : .40);
      const mark = turned && defOf(p);
      const past = turned && (T.cover?.h === p || mark && (mark.stun > .09 || (mark.x-p.x)*f.h.x + (mark.y-p.y)*f.h.y < .75));
      const usedShoulder = S.shoulder != null && p.lastMoveT >= S.shoulder;
      // 远处守筐的人还没上提时，过肩后的空当归持球人。协防到位就恢复出球。
      const downhill = f.fv > 2.6 && f.fv >= p.speed * .65;
      const beaten = past && (single && (usedShoulder || downhill) || handoff) &&
        !teams(1-p.tm).some(q=>!q.off && q.stun<=.15 && dist(p,q)<2.65 && cutsOffRim(p,q,f));
      if (single && beaten) advantage = .83*bias;
      // 刚结束自己的变向时，得分手先看能否急停或再攻空肩。只跟随本次持球，
      // 不接管真人掩护、追防夹击、清球和教练已经选定的接球战术。
      const lastDribble = Math.max(p.mvEndT ?? -Infinity,p.lastMoveT ?? -Infinity);
      const afterScreen = usingPick && !through && !P.manualUse && !P.offball && P.phase==='roll' && !P.read?.trapped;
      const pull = bias && (afterScreen || single) && !pop && !feint && d>2.9 && p.stam>=K.ai_cb_stMin &&
        !doubled(p) && p.lastMove && lastDribble>=Math.max(p.gotT,T.acquired) && G.time-lastDribble<.5+.4*bias &&
        p.tendency.shot>=.6 ? bias : 0;
      const window = !catchDisabled ? shotOpen3(p, d, L, e, dt, S, pop, beaten, pull) : null;
      // 清楚的大空位沿用接投节奏；运球后的短窗口按投篮意识读一次，不逐帧抽出手概率。
      if (window) S.openSince ??= G.time;
      else S.openSince = null;
      // 变向后已完全甩开追防，趁还保有运球速度起跳。窄窗口仍按投篮意识判断。
      const pullNow = window?.freeMid && turned && p.speed > 3;
      const readTime = !pop && !pullNow && !(L && catchCanJump(p, L, e)) ? 0.10 * clamp((0.87 - p.tendency.shot) / 0.45, 0, 1) : 0;
      const reading = window && G.time - S.openSince + 1e-8 < readTime;
      const trueShot = ready && !reading ? window : null;
      const low = !stopped && !urgent && !pop && (f.inside || f.back && d <= K.t3oRim) && d <= 5.25 ? postMatchup(p,f) : null;
      const drive = !stopped && openDrive(p, f, low);
      const power = low && f.inside && (!edge || p.post || d <= 2.7) ? powerPostChoice(p,f,S,hm,low) : null;
      const mix = low && f.inside && !edge ? mixPostChoice(p,f,S,power,low) : null;
      const postAction = mix || power;
      // 抢板的惯性可能把人带到筐后。落地护球期间不能起跳，但也不能把转身当作突破吸引了协防。
      // 每拍重读：背后有人补上或没有合法终结时，立即恢复比较出球。
      const board = p.orebT === p.gotT && G.time-p.gotT < 1.55 && d <= K.t3oRim && low && !low.help &&
        (low.mismatch || !rimCutOff(p,f)) && (f.back ? canFinish(p,f,'back') : canFinish(p,f,'normal'));
      if (board && !drive?.a2 && (p.rebLandEnd > G.time || p.prev.a2)) {
        advantage = 1;
        add({kind:'wait',value:1.6,reason:'前板落地，护球等起跳'});
      }
      // 只有能继续推进或已经能终结的错位才值得保留。受阻超时、死球、协防到位立刻放开出球。
      if (low?.mismatch && (drive?.a2 || postAction && postAction.kind !== 'pass')) advantage = low.mismatch;
      if (board && drive?.a2) advantage = 1;
      if (postAction) add(postAction);
      // 低位转面框后 p.post 可能已经解除，已选的脚步、强起和分球仍归低位战术处理。
      const readPaint = !urgent && !pop && !p.post && !postAction && !drive;
      // 传球已制造空侧，接到就压向篮筐。一路重读护框，不在第一拍空等变向。
      const attackCatch = benchFor(p.tm) && L && !feint?.counter && !S.afterClear && !edge && !stopped && !urgent &&
        !p.post && !pop && !drive && !trueShot && d>3 && p.stam>18;
      const approaching = P?.h===p && P.phase==='approach' && !P.offball && !P.manualUse && !P.handoff;
      const reject = (approaching || G.time<S.rejectedUntil) && benchFor(p.tm) && !stopped && !urgent && !p.post &&
        !trueShot && !drive && !edge && d>3 && p.stam>K.ai_cb_stMin;
      if ((attackCatch && e<0.8 || reject) && d<7.4) {
        const front={x:p.x+f.h.x*3,y:p.y+f.h.y*3};
        if (laneRoom(p,p,front,0.22)>1.12 && !passMates(p).some(q=>segDist(q,p,front)<0.88))
          add({kind:'move',spot:front,fast:true,reject:approaching,value:1.16,reason:reject?'掩护未到，直接走空侧':'接球中路有空间，直攻篮筐'});
      }
      // 突破后接球只剩一步，若面前有人追但两侧有空档，用肩侧突破接上这次进攻。
      if (attackCatch && e<0.65 && !T.pick && !p.gather && d<7.5 &&
          L.fromSpot && GM.distHoop(L.fromSpot)<5.5 && GM.distHoop(L.fromSpot)<d-1.35) {
        const lane=catchLane(p,0.2,defOf(p),true);
        if (lane.room>0.95 && lane.help>K.t3oDriveGap && !passMates(p).some(q=>segDist(q,p,lane)<0.85))
          add({kind:'move',spot:lane,fast:true,value:1.14,reason:'接突分走空侧'});
      }
      const deep = outside && d > limit;
      const brake = trueShot && (readRange || recv && (S.afterClear || !catchCanJump(p, L, e))) && p.speed > 1.5;
      if (!stopped && !urgent && !pop && !edge && !p.post && !drive && !trueShot &&
          ready && !p.sk.cd && age > .26 && p.stam > 30 && !p.gather) {
        const mark = defOf(p), range = gap(p);
        if (identity(p) === 'iverson' && mark && !p.prev.a3 && d > 3.4 && d < 8.5 &&
            range > 1.05 && range < 2.1 && age > .45 && !doubled(p) &&
            (!T.clock || G.shotClock > 6) && G.time > (p.ai.probeT || 0)) {
          add({kind:'handle', value:.98, o:{...A.zeroInp(),a3:true}, answer:true, reason:'贴防犹豫步换手'});
        }
        if (identity(p) === 'tmac' && d > 3.6 && d < 6.15 && range > 1.22 && range < 2.05 &&
            !doubled(p) && A.legendShot(p) === 'tmac') {
          add({kind:'shot',value:1.01,reason:'迎着防守高点干拔'});
        }
      }
      if (ready && !stopped && !urgent && !pop && !postAction && !p.post && !drive && !through &&
          !edge && !brake && !reading && !deep && !catchDisabled && !(T.pick?.h===p && !T.pick.offball))
        faceOptions(p,f,S,L,add,trueShot,age,queued);
      if (readPaint && !stopped && !trueShot && L && !S.afterClear && e >= 0 && e < .65) {
        const cut = cutFinish(p, f);
        if (cut) add(cut);
      }
      if (ready && last?.h === p && G.time < last.until) add({kind:'shot', value:2.3, call:true, reason:'真人叫投'});
      if (ready && urgent) add({kind:'shot', value:1.85, reason:'进攻读秒'});
      if (ready && identity(p) === 'rip' && A.legendShot(p) === 'rip' && jumpWindow(p, { early:true })) {
        add({kind:'shot', value:1.28, reason:'绕出接球，肘区中投'});
      }
      // 真有出手窗口才比较挡投与继续推进。投手愿意急停，冲筐手保留最后一步。
      if ((automatic || handoff && !through || pull) && trueShot && !drive?.a2) {
        const touch = outside ? r.three : r.mid;
        trueShot.value += clamp(.10 + .65*(touch-.78) + .2*(p.tendency.shot-.7),0,.28);
      }
      // 同一拍的篮下脚步和突破分球共用一次接球落点判断。
      const paint = readPaint && !window?.freeMid && !brake && !reading && paintOptions(p, f, S, add, trueShot, readOutlet);
      // 只在有可投窗口且收招即将结束时收脚。下一拍重查射程和扑防。
      const settle = window && (pull && !drive || window.freeMid && !drive?.a2) && !paint && p.cd<=.12 && !p.prev.a1;
      if (settle) window.value=Math.max(window.value,1.21+.23*pull);
      if (trueShot && !brake && !paint) add(trueShot);
      // 刚松开加速时，投篮预测会随速度改变。给同一次收招几帧减速，仍逐帧重查扑防和传球。
      const slowing = single && pull && S.brakeMove===lastDribble && G.time<S.brakeUntil && !window && !drive && !paint && gap(p)>1.8;
      if (brake || settle && !trueShot || slowing)
        add({kind:'wait',value:slowing?1.19:window.value,brake:true,brakeMove:settle && pull ? lastDribble : null,reason:'有窗口，先稳脚'});
      else if (reading) add({kind:'wait', value:0.52, reason:'读刚打开的出手窗口'});
      const kick = !advantage && driveKick(p, f, false, readOutlet);
      // 借用同一套直攻、读防变向；绕肩没走通时只记尝试次数，不虚构掩护命中。
      let ownAttack = !through && (!kick || handoff) && !stopped && !urgent && !pop &&
        attackFromPick(p, f, drive, hm, edge || handoff && P.read.attack);
      // 不能执行的变向也不能占住第一攻，挡掉真正可用的传投线路。
      if (ownAttack?.kind==='handle' && !attack.canHandle) ownAttack=null;
      if (pull && !settle && !slowing && !drive && !ownAttack && !kick && !p.gather && d>3.6)
        ownAttack = dribbleExit(p,f,G.time-lastDribble);
      if (handoff && !through && !trueShot && !drive && !ownAttack) ownAttack = handoffSpace(P,p);
      const drivePlayable = drive && (!recv || !outside) && (!readRange || !cleanThreeSpace(p));
      firstAttack = handoff && (through || ownAttack || trueShot || reading || drivePlayable) ||
        pull && (settle || !kick && (ownAttack || drivePlayable));
      ownScreenLook = !!(edge && (ownAttack || trueShot || drivePlayable && drive.a2));
      if (ownAttack) add(ownAttack);
      else if (drivePlayable) {
        const beat = p.lastMove && p.lastMove !== 'stepback' && p.mvEndT >= p.gotT && G.time - p.mvEndT <= K.cbWin + K.t3oDriveLead;
        add({kind:'finish', value:drive.a2 ? 1.29 : beat ? 1.31 : 0.97 + (hm === 'rim' ? 0.12 : 0), o:drive, drive:true, reason:advantage && drive.a2 ? '单防错位，直接攻筐' : '攻筐线畅通'});
      }
      const pick = T.pick;
      if (through) add({kind:'pick',o:through,value:automatic ? 1.16 : 1.03,
        reason:automatic ? '沿已选掩护肩继续突破' : '手递手沿来向绕肩推进'});
      else if (!automatic && !pick?.read?.closed && !stopped && !urgent && !p.post && pick?.h === p && !pick.handoff && !pick.offball &&
          (pick.manualUse ? !pick.manualUse.closed : pick.phase === 'approach' || pick.phase === 'set' || pick.phase === 'roll' && pick.read && G.time - pick.at < 0.55)) {
        add({kind:'pick', value:pick.manualUse ? 1.15 : pick.hit ? 0.92 : 1.03, reason:'已有掩护路线'});
      }
      if (kick) add(kick);
      if (!stopped && !urgent && !pop && !edge && !drivePlayable && !trueShot) {
        const relief = centerRelief(p, S, d, age) || (benchFor(p.tm) && elbowExchange(p,S,f));
        if (relief) add(relief);
      }
      const plan = benchFor(p.tm)?.plan.attack;
      const flow = plan && !stopped && !urgent && !pop && !trueShot;
      if (flow && !drivePlayable && !edge && !settingPost(p)) motionCut(p,S,f,plan);
      const early = flow && !drive?.a2;
      if (!stopped && !urgent && !pop && !postAction && !drive?.a2 && !paint && !window && !through && !feint?.counter)
        developAttack(p,S,f,low,add,readOutlet);
      passOptions(p, L, pop, age, stopped, S, add, readOutlet, early && G.time-S.since >= .16);
      if (pop && !feint?.bite) popOptions(p, pop, e, add);
      if (stopped) {
        if (ready) {
          attack.deadAt??=G.time;
          // 第一拍仍可在射程内从容起手时，不把窗口等成被封盖。
          const room=G.time===attack.deadAt && d<=shotRange(p) && gapSoon(p)>=Math.max(1.8,K.t3oCSGap-.5);
          const covered=!urgent && !window && d>3 && !room && !jumpWindow(p,{risk:true});
          if (covered && G.time-attack.deadAt < orgReact(p)+K.t3oDriveLead)
            add({kind:'wait',show:true,value:.5,reason:'停球被贴住，护球等接应'});
          else add({kind:'shot',value:.5,reason:'停球无更好出球点'});
        }
      } else if (!urgent) {
        const lane = !p.post && !pop && (L && e < 0.85 || hm === 'rim' || hm === 'lone') ?
          catchLane(p, K.t3oDriveLead * 0.75, defOf(p)) : null;
        const fin = 0.65 * Math.max(r.dunk, r.lay) + 0.2 * r.str + 0.15 * r.spd;
        const slash = (outside ? r.three : r.mid) + 0.10 < fin || !recv && (hm === 'rim' || hm === 'lone');
        if (lane && !recv && slash && d > 2.7 && lane.room >= Math.max(0.65, K.t3oLane - 0.65 * r.str)) {
          add({kind:'move', value:0.91 + (hm === 'rim' ? 0.05 : 0), spot:lane, fast:true, reason:'前两步通畅'});
        }
        const s = !pick && !settingPost(p) && G.time >= T.nextPick && (!T.clock || G.shotClock > 4) && !p.post &&
          d >= 4.2 && pickPair(p, !!L && r.hnd >= 0.7 && e < 0.5);
        if (s && !(S.cut?.until>G.time) && (!recv || gap(p) < K.t3oCSGap)) add({kind:'screen', value:hm === 'pnr' ? 0.85 : 0.66, ...s, reason:'借掩护能产生机会'});
        if (deep && !p.post && !pop) rangeOptions(p, f, limit, S, add, L && e >= 0 && e < 0.75);
        if (readRange && !deep && outside && p.speed > 1.5 && cleanThreeSpace(p)) add({kind:'wait', value:0.94, reason:'回到射程，刹住脚'});
        // 接球遇到高速扑防，沿空侧突第一步。只在短窗口内延续，补防一到就重选。
        if (benchFor(p.tm) && L && !feint?.counter && !S.afterClear && e < 0.55 && p.stam >= 17 &&
            !pop && !p.post && !trueShot && !drivePlayable && d > 3 && !edge && !doubled(p)) {
          const mark = nearest(teams(1-p.tm).filter(q => !q.off && !q.stun),p);
          const closing = mark && L.scan?.mark===mark && e<.18 && L.scan.gap-L.catchGap > 2*(L.at-L.scan.at);
          const rushed = mark && dist(p,mark) < 3.8 &&
            (closing || (p.x-mark.x)*mark.vx + (p.y-mark.y)*mark.vy > 2*dist(mark,p));
          if (rushed || S.attackClose) {
            const exit = catchLane(p,K.t3oDriveLead*0.7,mark,true);
            if (exit.room > 0.98 && exit.help >= K.t3oDriveGap && !passMates(p).some(q=>segDist(q,p,exit)<.9))
              add({kind:'move', value:1.09, spot:exit, fast:true, reject:approaching, attackClose:true, reason:'迎着扑防攻空侧'});
          }
        }
        if (recv) {
          if (!S.settle && e >= 0.1 && p.speed <= 1.5 && !S.settleTried && !trueShot) {
            const q = catchResetSpot(p);
            if (q) add({kind:'move', value:0.64, spot:q, settle:true, reason:'短挪一步保留三分'});
          } else if (S.settle && e < 0.60 && dist(p, S.settle) > 0.20 && laneRoom(p,p,S.settle,0.2) >= 0.8) {
            add({kind:'move', value:0.64, spot:S.settle, reason:'短挪一步保留三分'});
          }
          const seen = L.scan && !S.afterClear && L.scan.mark===defOf(p) ? L.at-L.scan.at : 0;
          // 手递手后已在读顺下和包夹，给原有的传球线路留出时间。
          if (!benchFor(p.tm) || pick?.handoff || e + seen < orgReact(p) || p.stam < K.ai_cb_stMin)
            add({kind:'wait', value:0.61, reason:'线外收脚重看防守'});
          else if (!trueShot && !reading && !pick && !p.post)
            add({kind:'probe', value:.49, reason:'接球带一步试探空侧'});
        }
        if (!mix && power?.kind !== 'backDown' && p.post && d < 3.6 && ready && (age > 1.0 || gap(p) > 2.1)) add({kind:'shot', value:0.93, reason:'低位终结点'});
        // 已接上的连招由射程判断决定续招或改线。同一拍不再发起另一套攻肩动作。
        const probed = S.step && G.time<S.step.until && dist(p,S.step.from)>.15;
        // 空位、直线突破和正在执行的战术优先。外线第一步没过人，允许读重心再次变向。
        // 两次完整动作之间沿用收招和反应时间。已过人或协防到位时不再开新招。
        // 合围正在形成时取消抢第一步的加权。按实际人数判断，换防后单人补位仍是单防。
        const guard = handler && !(s && hm==='pnr') && d>5.7 && !drivePlayable && !past &&
          !doubled(p,false,K.t3oDriveLead);
        const shoulder = !queued && !edge && !pop && (!settingPost(p) || age>.35) && (!recv || probed || probe || guard) && !trueShot && !paint && !past &&
          shoulderOption(p,f,S,probe,guard);
        if (shoulder && link) {
          const {dx=0,dy=0} = shoulder.o;
          shoulder.chain = {tok:shoulder.probe ? 'H' : 'D', side:Math.sign(dy*f.h.x-dx*f.h.y)||1};
          if (probe) shoulder.value += .19*bias;
        }
        if (shoulder) add(shoulder);
        if (queued) {
          const o = { ...A.zeroInp(), a3:true, dx:p.ai.cdx, dy:p.ai.cdy }, at = A.retreatSpot(p, o);
          if (!at || GM.distHoop(at) <= limit) add({kind:'handle', value:0.94, o, queued:true, reason:'后撤后仍在射程内'});
          else {
            const lane = catchLane(p,K.t3oDriveLead,defOf(p));
            if (lane.room >= 0.65) add({kind:'move', value:0.92, spot:lane, cancelCombo:true, reason:'后撤会出射程，改走可用路线'});
          }
        }
        if (turned && !pop && !p.post) {
          const h = f.h, t = K.t3oDriveLead;
          const route = {x:p.x+h.x*Math.min(f.d,2.2),y:p.y+h.y*Math.min(f.d,2.2)};
          const room = laneRoom(p,p,route,t);
          if ((usedShoulder || downhill) && room >= 0.96 && past) {
            if (!beaten || !trueShot && !drive?.a2) add({kind:'move', value:drive ? 1.18 : 1.0, spot:route, fast:true, reason:'变向已过肩，推进到框'});
          } else if (!single && !usedShoulder && room < K.t3oDriveGap && A.passRecoveryReady(p) && age > 0.3 && (!T.clock || G.shotClock > K.aiClk)) {
            // 横移收招时若有人真扑向持球点、篮下也被堵住，允许安全转移。静止单防仍只比较得分机会。
            const pressure = !benchFor(p.tm) && attack.inside && p.speed>1.5 && Math.abs(f.fv)<.65*p.speed && rushingDefender(p);
            const escape = !trueShot && (doubled(p) || pressure);
            const q = teams(p.tm).filter(q => q !== p && !q.off && !q.stun && !q.action && !passRisk(p,q) &&
              gapSoon(q) > K.t3JpOpen && dist(p,q) < 11 && (escape || scoringOutlet(q))).sort((a,b) => look(b,0.1)-look(a,0.1))[0];
            if (q) add({kind:'pass', value:1.19, to:q, pass:dist(p,q)>8?'skip':'chest', reason:'过人后补防封线，分给空位'});
          }
        }
        if (atCorner(p) && age > 0.9 && !trueShot) {
          const spot = liftSpot(p);
          if (spot && laneRoom(p,p,spot,K.t3oDriveLead) > 0.82) add({kind:'move', value:0.42, spot, reason:'从被堵的底角回翼侧'});
        }
      }
    }
    if (!response && feint && !feint.done && !urgent && !G.needClear) counterOptions(p,S,feint,add,dt);
    // 借挡已经创造出第一机会时，别用普通横传把它提前放掉。真正吸来夹击后的空位仍可出球。
    const rollLook = edge && choices.some(c => c.kind === 'pass' && c.to === edge.s && (c.planned || c.pass === 'alley'));
    // 外弹回传及为回传调整角度都等第一攻。保留顺下、空切、空接及近筐接应。
    const attackLane = handoff && choices.some(c=>(!c.route || bias && !c.route.reset) && c.kind==='move' && c.fast && c.spot && GM.distHoop(c.spot)<d-.5);
    const reads = firstAttack || attackLane ? choices.filter(c=>!c.popAngle && (c.kind!=='pass' || insidePlay(c))) :
      ownScreenLook || rollLook ? choices.filter(c => c.kind !== 'pass' || c.to === edge.s || c.planned ||
      doubled(p) && scoringOutlet(c.to)) : choices;
    const coach = benchFor(p.tm);
    if (coach && !urgent && !G.needClear && !stopped) {
      const relief = doubled(p) || gap(p) < 1.2 && (Math.abs(p.x) > 7.1 || p.y > 13.6 || p.y < 0.4);
      for (const c of reads) {
        // 不能因为接应人是核心、或选了传切，就给没有得分机会的横传加分。
        // 保留真正的解围、战术球和切入后的二过一。
        if (c.kind === 'pass' && !screen && !relief && !c.planned && !c.called && c.pass !== 'alley') {
          const read = readOutlet(c.to,c.pass || 'chest',c.kick);
          // 已过第一人或单防试探尚未完成时，核心加权不能挤掉自己的突破。
          // 真正的协防分球、空切和篮下机会仍独立竞争。
          if (probe && !advantage && gapSoon(c.to)<3.1 && GM.distHoop(c.to)>3.5 && !cutOpen(p,c.to)) {
            c.value *= 1 - .83*bias;
            continue;
          }
          if (read !== SCORING && !cutOpen(p,c.to)) {
            const back = L?.from === c.to && e < 3 && L.fromSpot && dist(c.to,L.fromSpot) < 2.5;
            c.value *= back || read === BLOCKED ? 0.18 : e<1.45 ? 0.25 : 0.48;
            continue;
          }
        }
        // 顺下已能接稳直接得分时，先于自己再运一步；只给实际跑向篮下的接应人。
        if ((handoff || firstAttack) && c.kind==='pass' && rollingTo(p,c.to) &&
            (c.pass==='alley' || c.planned && readOutlet(c.to,c.pass)===SCORING))
          c.value=Math.max(c.value,1.55);
        coach.weigh(p,c);
      }
    }
    const win = reads.reduce((best, c) => !best || c.value > best.value ? c : best, null) || {kind:'wait', reason:'等待下一次合法动作'};
    if (L && e >= 0 && !G.needClear) S.catchChecked = true;
    if (L && e > 0.1 && win.kind === 'wait' && p.speed <= 1.5) S.settleTried = true;
    if (win.brakeMove!=null && S.brakeMove!==win.brakeMove) {
      S.brakeMove=win.brakeMove;
      S.brakeUntil=G.time+.10;
    }
    if (win.drive && win.o.a2) {
      win.o.finishPick = openFinish(p, A.finPlan(p), S);
      if (!win.o.finishPick) win.o.a2 = false;
    }
    if (T.decisionTest) T.decisionTest({ t:G.time, player:p.id, phase:attack.phase, moves:attack.moves, legal:!G.needClear, choice:win.kind, reason:win.reason,
      finish:win.o?.finishPick?.v,
      candidates:reads.map(c => [c.kind, c.reason, +c.value.toFixed(3)]) });
    const o = runBallChoice(p, S, win, dt);
    // 定向运球和摇杆终结共用 a3。变向、借挡或试探时禁止底层按冲筐速度把运球改成上篮。
    if (o.a3 && (win.kind === 'handle' || win.kind === 'pick')) o.rsNoFin = true;
    return o;
  }

  function sampleGuard(h) {
    if (!GM.K.t3dTurnRead) { T.guardFrames.length = T.guardPads.length = 0; return; }
    const frames = T.guardFrames, at = G.time, last = frames.at(-1);
    if (last && (at < last.at || at - last.at > 0.20)) frames.length = T.guardPads.length = 0;
    while (frames.length && at - frames[0].at > 0.43) frames.shift();
    const spots = G.players.map(q=>({x:q.x,y:q.y,vx:q.vx,vy:q.vy}));
    frames.push({at,spots});
    observeDribbler(h,spots,at);
  }
  function guardDelay(p) {
    const r = p.r, skill = clamp((.50*r.def + .30*(r.dcon ?? r.def) + .20*(r.lat ?? r.spd) - .42)/.50,0,1);
    return GM.K.t3dTurnRead*lerp(1.55,.52,skill)*lerp(1.12,.84,clamp((G.diff ?? 1)/2,0,1));
  }
  // 外线单防时按个人反应周期看一次对手。换防、抵近和收球等阶段有自己的跟踪时机。
  // 只记已经发生的位移和速度，不看对手本拍的按键、招式目的地或下一帧位置。
  function observeDribbler(h,spots,at) {
    const frames = T.guardPads;
    if (!h || G.needClear || shooting(h) || T.pass || T.board) { frames.length = 0; return; }
    // 运招已有动作反应，协防与掩护也有交接时机。仅在正面一对一稳定后接管预测。
    const single = !T.cover && !doubleTeamActive(h) && !h.post && !h.dribDead &&
      GM.distHoop(h)>4.7 && !approachingScreen(h);
    for (const p of G.players) {
      if (p.tm === h.tm || p.ctrl !== 'cpu' || p.off || p.stun > 0 || p.screenSlow3 > at) {
        delete frames[p.id];
        continue;
      }
      const old = frames[p.id];
      const continuous = old && old.h === h && old.at <= at &&
        dist(old.spots[h.id],h)<=1.6 && dist(old.spots[p.id],p)<=1.6;
      const facing = single && p.opp === h && dist(p,h)<=2.7;
      // 刚起的变向不能让防守人提前刷新视线。到下一拍再交还已有的运招反应。
      const between = continuous && at + 1e-8 < old.next;
      const reacting = h.action && !(between && old.since != null && h.action.type === 'move');
      const since = facing && !reacting ? (continuous ? old.since ?? at : at) : null;
      if (between) {
        old.since = since;
        if (since == null) old.ready = false;
        continue;
      }
      const delay = guardDelay(p);
      const ready = since != null && at-since+1e-8 >= delay;
      const spot = spots[h.id];
      let vx = spot.vx, vy = spot.vy;
      if (ready && old) {
        // 连续两拍已看见速度变化。急停时还会押一点上次的冲势，反应快的人更早收回重心。
        const before = old.spots[h.id], speed = Math.hypot(before.vx,before.vy);
        if (speed>1) {
          const brake = speed-(before.vx*vx+before.vy*vy)/speed;
          const lean = clamp(brake/speed,0,1)*clamp(2*delay,0,.4);
          vx = lerp(vx,before.vx,lean);
          vy = lerp(vy,before.vy,lean);
        }
      }
      frames[p.id] = {h,at,since,next:at+delay,spots,ready,vx,vy,pad:continuous ? old.pad : null};
    }
  }
  function guardRead(p, mark, horizon=.19) {
    // 扑球后只沿最后见到的方向短暂预判，转头之前不能跟随背后的变向。
    const eye=T.brain?.guardEyes?.[p.id], prior=eye?.seen[mark.id];
    const missed=p.ctrl==='cpu' && eye?.watchedMark===mark && G.time-eye.trackingBall<.4 && !mark.hasBall && mark===p.opp && prior &&
      G.time-prior.at<.27+.36*(1-p.tendency.read) && !T.pass && !T.swap && !T.board;
    if ((missed || eye?.help && G.time-eye.helpAt<.55) && prior && G.time>prior.at && G.time-prior.at<.85) {
      const age=Math.min(horizon,G.time-prior.at);
      return {...prior,x:prior.x+prior.vx*age,y:prior.y+prior.vy*age};
    }
    const frame = T.guardPads[p.id];
    if (!frame?.ready || frame.h !== mark || p.opp !== mark || dist(p,mark)>2.7) return watchCut(p, mark);
    const q = frame.spots[mark.id], age = G.time-frame.at;
    // 把视线内最后看见的速度沿左右和突退两个方向延续到现在。急停、反向后会先押错，
    // 下一拍才纠正。领防的截线和无球的切入提前量仍由各自已有的判断给出。
    return {x:q.x+age*frame.vx,y:q.y+age*frame.vy,vx:frame.vx,vy:frame.vy};
  }
  // 反切、绕掩护、追防继续使用原有横向惯性，不重复叠加一对一的观察周期。
  function watchCut(p, mark) {
    const frames = T.guardFrames, base = GM.K.t3dTurnRead;
    if (!base || frames.length < 2 || mark.off) return mark;
    const delay = guardDelay(p);
    const at = G.time - delay;
    let i = frames.length - 1;
    while (i>0 && frames[i].at>at) i--;
    const a = frames[i], b = frames[i+1], q = a.spots[mark.id];
    if (dist(q,mark)>1.6) return mark; // 开球、换边或传送后直接重建，不能追上一次的位置。
    const t = b ? clamp((at-a.at)/(b.at-a.at || 1),0,1) : 0, n = b?.spots[mark.id] || q;
    const dx = hoop.x-mark.x, dy = hoop.y-mark.y, d = Math.hypot(dx,dy) || 1;
    const sx = -dy/d, sy = dx/d;
    const oldV = sx*lerp(q.vx,n.vx,t)+sy*lerp(q.vy,n.vy,t), nowV = sx*mark.vx+sy*mark.vy;
    const side = oldV - nowV;
    // 直线跟跑不减速；横移后急停、反向时，先带着上一拍的横移方向再重新站位。
    if (Math.abs(oldV)<1 || side*oldV<=0) return mark;
    const w = clamp((Math.abs(side)-0.65)/1.5,0,1);
    if (!w) return mark;
    const drift = clamp((lerp(q.x,n.x,t)-mark.x)*sx + (lerp(q.y,n.y,t)-mark.y)*sy + oldV*delay*0.7,-1,1)*w;
    return { x:mark.x+drift*sx,y:mark.y+drift*sy,vx:mark.vx+sx*side*w,vy:mark.vy+sy*side*w };
  }
  function cpuPad(p, h, o) {
    // 回避边线等修正可能让两轴合起来超过满杆。所有电脑走同一个摇杆圆盘。
    const length = Math.hypot(o.mx,o.my);
    if (length>1+1e-9) o = {...o,mx:o.mx/length,my:o.my/length};
    const f = T.guardPads[p.id];
    if (!f) return o;
    // 传球、起跳、伸手和掩护接触已有各自的执行时机。绝不缓存动作按键。
    if (G.phase !== 'live' || f.h !== h || T.pass || T.board || shooting(h) || p.action ||
        p.z>.05 || p.stun>0 || p.screenSlow3>G.time || o.a1 || o.a2) {
      f.pad = null;
      return o;
    }
    // 改任务只换目标。已拨出去的杆还在原处，不能因协防或换防跳到另一侧。
    const pad = f.pad || (f.pad = {x:o.mx,y:o.my,at:G.time});
    const dx = o.mx-pad.x, dy = o.my-pad.y, change = Math.hypot(dx,dy);
    // 每秒最多跨过 16 次摇杆直径，60Hz 满杆反打约 4 帧。比赛暂停时不累计行程。
    const travel = 32*Math.max(0,G.time-pad.at);
    // 普通跟防限制超过直角的反打。对位明确时，斜向推进中的单轴反打也受限。
    const crossing = pad.turn || pad.x*o.mx+pad.y*o.my < 0 || f.ready && (pad.x*o.mx<0 || pad.y*o.my<0);
    pad.at = G.time;
    pad.turn = crossing && length>.2 && change>travel;
    if (!pad.turn) { pad.x=o.mx; pad.y=o.my; return o; }
    const k = travel/change;
    pad.x += dx*k; pad.y += dy*k;
    const center = Math.hypot(pad.x,pad.y) <= .2;
    return {...o,mx:center ? 0 : pad.x,my:center ? 0 : pad.y};
  }
  // 转为护筐或轮换到另一侧时，原对位可能还在身旁切入。
  // 内侧这一步能接近新目标才顺势绕开，紧急封盖、近处接手仍直奔目标。
  function rotationTarget(p, h, target) {
    const prior = (T.manager || T.brain) && markOf(p);
    if (!h || !prior || prior === h || dist(p, prior) > 1.45 || dist(p, target) < 2.4 || shooting(h)) return target;
    // 看下一步直奔新目标是否真的会相撞。能平行退到筐前时，不为身后的顺下人刻意减速。
    const track = guardRead(p, prior);
    const stride = Math.max(4.5, Math.hypot(p.vx, p.vy)) / dist(p, target);
    const dx = (target.x-p.x)*stride - track.vx, dy = (target.y-p.y)*stride - track.vy;
    const x = track.x-p.x, y = track.y-p.y;
    const t = clamp((x*dx + y*dy)/(dx*dx + dy*dy || 1), 0, .18);
    if (Math.hypot(x-dx*t, y-dy*t) > .85) return target;
    const via = readCut(p, prior, track, guardRead(p, h), benchFor(p.tm)?.plan.defense);
    return via && dist(via, target) < dist(p, target) - .3 ? via : target;
  }
  // 弱射手站远时守住他到篮筐的路线。只读本次看到的人球位置，靠近持球人时缩小让距，留出延误和交接的脚步。
  function offBallDrop(p, m, depth, toBall, policy) {
    const {slack,paint} = A.outsideSlack(m.r, depth);
    if (!slack) return null;
    const read = .42*p.tendency.read + .33*p.r.dcon + .25*p.tendency.help;
    const away = clamp((toBall-1.8)/3,0,1);
    const deep = Math.max(0,depth-7);
    const cover = policy==='arc' ? .45 : policy==='rim' ? 1.15 : 1;
    const time = T.clock ? clamp((G.shotClock-1.5)/2,0,1) : 1;
    // 开球先读第一步，不能所有人看见弱射手就同时全速回退。队内倒球不重置观察。
    const age = G.time - (T.brain.guardEyes[p.id]?.since ?? -Infinity);
    const ready = clamp((age-guardDelay(p))/.23,0,1);
    const room = 1.22 + .72*read + away*(.94+deep) + (1-away)*Math.min(.58,deep);
    const base = slack * cover * time * Math.min(depth-3.95,lerp(1.16,room,ready));
    // 离球远才放到护筐位。贴近持球人时留下延误距离，不能预知掩护或传球目标。
    const anchor = .4*p.r.intD + .2*p.r.blk + .25*p.tendency.help + .15*read;
    const release = paint * ready * time * clamp((toBall-2.6)/1.9,0,1) * (policy==='arc' ? .25 : 1);
    const rimGap = depth - (3.55-2.05*anchor) + (policy==='rim' ? .35 : 0);
    return { gap:lerp(base, Math.max(base,rimGap), release), help:release*anchor };
  }
  // 盯无球切入先抢到篮筐与人之间的下一步。两套经理人共用可见运动信息，
  // 不看对手的战术指令、传球目标或下一帧。横移拉开时交回原来的外线跟防。
  function readCut(p, m, track, ball, policy) {
    if ((!T.manager && !T.brain) || G.needClear || m.off || m.hasBall || m.stun || m.screen3 || m.z > .1) return;
    const x = hoop.x - track.x, y = hoop.y - track.y, depth = Math.hypot(x,y);
    if (depth < 2.1 || depth > 8.4 || dist(track,ball) < 2.65) return;
    const ux = x/depth, uy = y/depth, run = track.vx*ux + track.vy*uy;
    const r = p.r, t = p.tendency;
    const skill = clamp((.42*t.read + .28*r.dcon + .2*r.intD + .1*t.help - .46) / .44, 0, 1);
    // 先有朝筐的跑速才预判。射手横跑和靠近持球人的掩护不触发抢内侧。
    const drift = track.vx*uy - track.vy*ux;
    if (run < 3.42 - 2.8*skill || Math.abs(drift) > run*(.55 + .28*skill)) return;
    const shooter = clamp((m.r.three - .64) / .24, 0, 1);
    const slack = (policy === 'rim' ? .24 : policy === 'arc' ? -.23 : 0) - .25*shooter;
    const time = .055 + .28*skill + .13*(1-r.lat);
    const lead = Math.min(depth-.82, .85 + .79*skill + slack + run*time);
    // 已掌握内线两个身位时，按常规收缩迎上，不再继续提前退到篮下。
    if (dist(p,hoop) < Math.min(2.45, depth - 2*GM.K.bdR)) return;
    // 身处底线的一侧沿内线平行退防，避免斜冲对方肩膀而被撞停。接近篮下后收回到人球之间。
    const side = clamp((p.x-track.x)*uy - (p.y-track.y)*ux, -.62, .62) * clamp((depth-2.1)/2.6,0,1);
    const shift = side + drift * Math.min(.16,time);
    return { x:track.x + ux*lead + uy*shift, y:track.y + uy*lead - ux*shift };
  }
  // 延误、协防、后追共同使用当前终结人计算这一次输入，不改后续的对位分配。
  function guardBall(p, h, dt, pursuit) {
    const track = guardRead(p, h), mark = p.opp;
    p.opp = h;
    try { return A.aiInput(p, dt, {track, pursuit}); }
    finally { p.opp = mark; }
  }
  const yawGap = a => Math.atan2(Math.sin(a),Math.cos(a));
  const bearing = (p,q) => Math.atan2(q.y-p.y,q.x-p.x);
  // 领防只读已经画出来的上一拍。近身感知足以防撞，但看不清脸或没看到接应人时不能猜传线。
  // 先看上帧手臂和球。只从视野内的接应人推断方向，不能读出球指令或预定的接球人。
  function readOffer(h) {
    const brain=T.brain, now=G.time, pose=h?.pose.showBall;
    if (!brain || !pose || pose.w<.34 || G.needClear || !h.hasBall) return;
    const cue=brain.offer;
    // 最后一拍真实推向侧翼，人在向筐加速时也能给出分球信号。原地运球沿用较短的观察。
    const depth=dist(h,hoop);
    const driving=depth<5.05 && h.vx*(hoop.x-h.x)+h.vy*(hoop.y-h.y)>(depth<3.6?.45:1.75)*depth;
    const downhill=!pose.dribble && h.action?.inSteps && dist(h,hoop)<5.5 || driving;
    if (!cue || cue.owner!==h || cue.got!==T.acquired || cue.read) return;
    let best;
    for (const p of T.marks.keys()) {
      const eye=brain.guardEyes?.[p.id];
      if (!eye || p.ctrl!=='cpu' || p.off || p.action || p.stun>0 || p.z>.05 || eye.seek ||
          eye.seen[h.id]?.at!==now || dist(p,h)>3.1 || Math.abs(yawGap(bearing(p,h)-PH.headYaw(p)))>1.48 ||
          T.swap || p.ai.dm?.lapse>0 || now-(eye.reach?.at??-10)<1.15) continue;
      for (const q of passMates(h)) {
        const seen=eye.seen[q.id];
        if (!seen || now-seen.at>(downhill?.5:0)) continue;
        const aimed=bearing(h,seen);
        const follows=downhill && Math.abs(yawGap(aimed-PH.headYaw(h)))<1;
        if (Math.abs(yawGap(aimed-pose.angle))>(follows?1.29:downhill?1.08:.87)) continue;
        const a=aimed, side=yawGap(a-bearing(h,hoop));
        if (Math.abs(side)<(downhill?.32:.36) || dist(seen,h)<.85 || segDist(p,h,seen)>2.65) continue;
        // 篮下优先由能守两路的人决定，补位已经站在篮筐和球之间时也能截球。
        const front=downhill && dist(p,hoop)<depth+.85 && segDist(p,h,hoop)<2.22;
        if (markOf(p)!==h && markOf(p)!==q && T.cover?.helper!==p && !(front && dist(p,h)<2.24)) continue;
        // 收步面对强传手时兼顾接球人下一步能接到的位置，已经有人站稳覆盖就不离开。
        const craft=PH.Brain3.dishSkill(h.tendency);
        const lead=front ? {x:seen.x+.17*seen.vx,y:seen.y+.17*seen.vy} : seen;
        if (eye.support?.some(d=>{
          const at=front ? {x:d.x+.16*d.vx,y:d.y+.16*d.vy} : d;
          return dist(d,seen)<(pose.dribble?1.35-(front?.38*craft:0):.92) || dist(at,lead)<(front?.95-.18*craft:1.35) || segDist(at,h,lead)<(front?.33:.62);
        })) continue;
        // 还隔着两三步、持球人正快速靠近时先守篮下。能摸到传线后再抢，不在外圈提早扑空。
        const gap=dist(p,h), close=((h.x-p.x)*(p.vx-h.vx)+(h.y-p.y)*(p.vy-h.vy))/Math.max(.1,gap);
        // 电脑可连续送肩到合球。真人短按的运球假传仍保留当拍截线机会。
        if (front && h.ctrl==='cpu' && gap>1.65+.26*p.h && close>.6) continue;
        if (front && close>(pose.dribble?2.4:1.8) && gap>1.47+.36*p.h && segDist(p,h,seen)>1.12) continue;
        // 追在球后的防守人只能回追，不能先于看清传线的最后一名护筐者耗掉信号。
        if (!front && downhill && depth<4.75 && dist(seen,hoop)<4.7 && dist(p,hoop)>depth+.6) continue;
        const score=gap+.42*segDist(p,h,seen)+.4*(markOf(p)!==h)-
          (front?1.4:0)+.6*Math.abs(yawGap(a-pose.angle));
        if (!best || score<best.score) best={p,q,eye,score,a,seen,front,craft};
      }
    }
    if (!best) return;
    const {p,q,eye,a,seen,front,craft}=best;
    if (cue.guard!==p || cue.outlet!==q || now-cue.seen>.04) {
      cue.guard=p; cue.outlet=q; cue.start=now;
    }
    cue.seen=now;
    const read=clamp(.58*p.tendency.read+.42*p.r.dcon,0,1);
    const reaction=front && pose.w>.5 ? .015+.022*read : .026+.044*read;
    if (now-cue.start<reaction) return;
    cue.read=true;
    const gamble=(p.arch.tend?.stl ?? 1)*(p.ai.dm?.gamble ?? 1);
    const danger=dist(seen,hoop)<3 || q.r.three>.73;
    const repeated=eye.reach?.owner===h && now-eye.reach.at<7;
    // 收球后球向外送比活球看人更有威胁，越会读球的人越能守住脚下。
    // 看人和出球方向一致才多信一分。阅读出色的护筐人仍以自己的站位为先。
    const glance=clamp(1-Math.abs(yawGap(PH.headYaw(h)-a))/1.45,0,1);
    const lure=.53*craft*pose.w*(.45+.55*glance)*clamp((.84-read)/.24,0,1);
    const commit=clamp((.84-read)/.14,0,1);
    const sell=front ? (.07+.14*pose.w+.06*danger+lure+.12*commit)*clamp(1.48-read,.45,1)*(pose.dribble?.85:1) : 0;
    const cutting=front && dist(seen,hoop)<4.6 &&
      (seen.vx*(hoop.x-seen.x)+seen.vy*(hoop.y-seen.y))>1.65*dist(seen,hoop);
    const bite=(cutting?.16*glance*pose.w*(1.12-read):0)+.44+.32*gamble+.16*pose.w+.15*danger-.55*read+sell-(repeated?.21:0);
    if (bite<.43) return;
    // 已经合球时，朝空位射手送肩的强传手能让防线多压半步。只有余光的试探仍只偏身。
    const range=front && !pose.dribble && !repeated ? craft*(.06+.13*glance) : 0;
    const weight=bite+range<.62 ? .36 : clamp(bite+.18,.68,1);
    const step=clamp(.57*dist(h,seen),1.25,2.65);
    let dx=h.x+Math.cos(a)*step-p.x, dy=h.y+Math.sin(a)*step-p.y;
    if (front) {
      // 夹在两路之间时横跨一步去截球。向传球中点回跑会迎头撞上攻筐人。
      const rim=bearing(h,hoop), ux=Math.cos(rim), uy=Math.sin(rim);
      const side=Math.sign(ux*(seen.y-h.y)-uy*(seen.x-h.x));
      if (side*(ux*(seen.y-p.y)-uy*(seen.x-p.x))<.28) return;
      // 身体已经贴到、正随攻筐人退守时也要保留退速，不能突然迎面站定。
      const retreat=p.vx*ux+p.vy*uy;
      const close=dist(h,p)<1.55 && driving;
      // 转髋回追时沿退防方向斜切传线；上抢时截刚离开手的近端，避免在两路间原地转身。
      const cross=side*(ux*p.vy-uy*p.vx);
      const along=close ? clamp(.52+.23*retreat,.4,1.22) :
        retreat>1.65 ? clamp(.26*retreat,.45,1.18) : clamp(dx*ux+dy*uy,-.28,.54);
      const carry=cross< -1.6 && Math.abs(retreat)>1.4 && !close ? clamp(.28*retreat,-.7,1.35) : along;
      dx=carry*ux-side*uy; dy=carry*uy+side*ux;
    }
    const len=Math.hypot(dx,dy);
    if (len<.24) return;
    // 只有收步时确实读到眼神、已经全力横扑的防守人才会多追半步，跳封和造撞仍能随时接管。
    const chase=front && weight>.78 && !repeated ? .055*commit+.13*lure : 0;
    const turn=front && weight>.78 && p.vx*dx+p.vy*dy< -1.5*len ? .075 : 0;
    eye.reach={owner:h,to:q,got:T.acquired,at:now,until:now+.08+.16*weight+chase+turn,x:dx/len,y:dy/len,weight,front};
  }
  function shadePass(p,h,o) {
    const r=T.brain?.guardEyes?.[p.id]?.reach;
    if (!r || r.got!==T.acquired || G.time>=r.until+.12 || G.time<r.at || p.tm===G.off || G.phase!=='live' || p.action ||
        p.stun>0 || p.z>.05 || o.a2 || o.plantCharge || T.board || T.swap ||
        !(h===r.owner || T.pass?.from===r.owner && T.pass.t<=0)) return o;
    if (o.a1) {
      // 抢线后脚尖仍朝外。用眼前持球人的速度估算到达起跳点的横距，能追上就保留原封盖。
      if (!h || !h.gather && h.z<.05) return o;
      const dx=h.x-p.x, dy=h.y-p.y;
      const away=(p.vx*dx+p.vy*dy)/Math.max(.1,Math.hypot(dx,dy));
      const gap=Math.hypot(dx+.13*(h.vx-p.vx),dy+.13*(h.vy-p.vy));
      const sideways=p.vx*r.x+p.vy*r.y;
      const wrong=r.front && sideways>3 && away< -1.45 && gap>1;
      if (!wrong && (G.time>=r.until || away>-.35 || gap<.6+.33*p.h+.33*p.r.blk)) return o;
      // 已经扑错，先蹬回有球侧。下一帧仍按原对位重看，不给固定迟滞。
      const len=Math.max(.1,Math.hypot(dx,dy));
      return {...o,a1:false,mx:dx/len,my:dy/len};
    }
    if (G.time>=r.until) return o;
    const w=r.weight;
    // 明确扑向传线时退出碎步，仍受体力、惯性和现有加速约束。
    if (r.front && w>.78 && p.stam>15) o={...o,a3:false,sprint:true};
    return {...o,mx:(o.mx||0)*(1-w)+w*r.x,my:(o.my||0)*(1-w)+w*r.y};
  }
  // 不排队，不占用动作槽，不停止运球或延长收步。真出球、投篮和换权可随时打断。
  function showStep(h) {
    const brain=T.brain, now=G.time;
    for (const p of G.players) if (p.showBall) p.showBall=null;
    if (!brain) return;
    const inp=h && T.inputs[h.id], down=!!inp?.k3?.showBall;
    const press=down && brain.showDown!==h;
    brain.showDown=down ? h : null;
    const a=h?.action;
    if (!h || !h.hasBall || G.phase!=='live' || G.needClear || T.board || T.pass || h.post || h.stun>0 ||
        a && !(a.inSteps && (a.type==='layup' || a.type==='dunk'))) {
      brain.offer=null; return;
    }
    let r=brain.offer;
    if (r && (r.owner!==h || r.got!==T.acquired || h.ctrl!==r.ctrl || now>=r.end)) r=brain.offer=null;
    if (a?.type==='layup' && h.ctrl==='cpu' && brain.last?.[h.id]?.pocket &&
        !a.sigMove && !a.stepScoop && !a.alley && !a.oopCatch && !a.finishMove &&
        a.v!=='spin') a.highCarry=true;
    const plan=h.ctrl==='cpu' ? brain.last?.[h.id]?.offerBall : press && target(h,inp).p;
    if (r && h.pose.showBall?.w>.25 && !r.visible) {
      r.visible=true;
      (brain.showNext??=[])[h.id]=r.startAt+.95;
    }
    if (r?.approach && a?.inSteps) {
      // 上一拍运球的外送和合球是同一次动作，收球后仍只允许一次读防。
      r.approach=false;
      r.end=Math.min(now+.33,r.startAt+.53);
      if (!r.visible) brain.showNext[h.id]=r.end;
    }
    if (!r && plan && now>=(brain.showNext?.[h.id]??-1)) {
      const span=a ? clamp(a.wp.slice(a.si).reduce((s,w)=>s+w.T,0)-a.st,.14,.34) : .34;
      r=brain.offer={owner:h,ctrl:h.ctrl,got:T.acquired,approach:plan.approach,runner:plan.runner,x:plan.x,y:plan.y,high:!!plan.high,startAt:now,end:now+span};
      // 未送到掌下的电脑试探只占用当前动作。真人按键和已露球的尝试仍冷却 .95 秒。
      (brain.showNext??=[])[h.id]=h.ctrl==='cpu' ? r.end : now+.95;
    }
    if (r) {
      // 合球已经选择高举护球时，朝侧翼的试探也走上盘。固定本次手势，避免伸到一半翻手。
      if (a?.type==='layup' && a.highCarry && h.ctrl==='cpu' && !h.pose.showBall)
        r.high=true;
      const t=(now-r.startAt)/(r.end-r.startAt);
      // 高水平传球手在收步时更快把球送到肩外，留出读防的时间。总时长和真人操作不变。
      const quick=a && h.ctrl==='cpu' ? clamp((PH.Brain3.dishSkill(h.tendency)-.52)/.48,0,1) : 0;
      // 最后一拍的推球随手上升，实际振幅仍受运球相位、腕速和回手约束。
      const rise=r.approach ? .22 : r.runner!=null ? .24-.07*quick : .37-.105*quick;
      const w=clamp(Math.min((t+.05)/rise,(1-t)/.42),0,1);
      const hands=h.pose.passHands;
      if (h.gather && !a && h.catchHold && hands?.t3 && !hands.send && !(G.ball.cT>0))
        delete h.pose.passHands;
      h.showBall={x:r.x,y:r.y,w:w*w*(3-2*w),high:r.high};
    }
  }
  function followGlance(p,h,o) {
    if (h.pose.showBall?.w>.12 || T.brain.guardEyes?.[p.id]?.reach?.until>G.time) return o;
    const eye=T.brain.guardEyes?.[p.id], dm=p.ai.dm;
    if (!eye || eye.player!==p || p.action || p.z>.05 || o.a1 || o.a2 || dm?.lapse>0 ||
        h.gather || T.cover || T.dbl || T.swap || T.pass || T.board || dist(h,p)>2.55) return o;
    const now=G.time;
    let r=eye.glance;
    if (!r || r.owner!==h || r.got!==T.acquired)
      r=eye.glance={ owner:h, got:T.acquired, until:-1, last:-Infinity };
    const read=clamp(.58*p.tendency.read+.42*p.r.dcon,0,1);
    const shoulder=h.pose.lookTwist || 0;
    if (Math.abs(shoulder)<.09) r.committed=false;
    if (!r.committed && now>=r.until && now-r.last>1.1 && Math.abs(shoulder)>.18 && eye.seen[h.id]?.at===now &&
        Math.abs(yawGap(bearing(p,h)-PH.headYaw(p)))<1.04 && Math.abs(yawGap(bearing(h,p)-h.face))<1.08) {
      const face=PH.headYaw(h);
      const q=passMates(h).find(w=>eye.seen[w.id]?.at===now && dist(h,w)>2.7 &&
        Math.abs(yawGap(bearing(h,w)-face))<.27 && yawGap(bearing(h,w)-bearing(h,hoop))*Math.sign(shoulder)>.55);
      // 只检查自己能看见的同伴。已有人贴住接应人或横在传线上，继续守突破。
      if (q && eye.support && !eye.support.some(d=>dist(d,q)<1.75 || segDist(d,h,q)<.86)) {
        if (r.to!==q || now-r.seen>.04) { r.to=q; r.start=now; }
        r.seen=now;
        const gamble=(p.arch.tend?.stl ?? 1)*(dm?.gamble ?? 1);
        const trust=clamp((now-r.last-1.1)/4,0,1);
        const bite=(.54+.32*gamble+.14*clamp(Math.abs(shoulder)/.32,0,1)-.5*read)*trust;
        if (bite>.6 && now-r.start>=.045+.045*read) {
          // 只多迈一小步。真传可以提前占线，假传后的反打完全交给原有摇杆、加速和制动。
          const across=bearing(h,p)+Math.sign(shoulder)*Math.PI/2;
          r.x=Math.cos(across); r.y=Math.sin(across);
          r.weight=clamp(bite,.52,.92);
          r.committed=true; r.last=now; r.until=now+.065+.105*r.weight;
        }
      }
    }
    if (now>=r.until) return o;
    const w=r.weight;
    return {...o,mx:o.mx*(1-w)+w*r.x,my:o.my*(1-w)+w*r.y};
  }
  function cpu(p, h, dt) {
    // 自由反切与战术空切共用接球标记。同一路线保持稳定的截止时间，任何改道先让出名额。
    const lastRead=p.ai.offRead;
    if (T.pass?.to!==p) {
      if (lastRead?.cutEnd && p.cutUntil===lastRead.cutEnd) p.cutUntil=0;
      p.ai.offRead=null;
    }
    if (G.phase !== 'live' || p.action?.type === 'airPass') return A.zeroInp();
    const seek=T.brain?.guardEyes?.[p.id]?.seek;
    const closeLob=T.pass?.oop && T.brain?.guardEyes?.[p.id]?.flight && dist(p,G.ball)<1.4;
    if (p.tm!==G.off && seek && !closeLob && !p.action && !p.stun && !T.board)
      return go(p,seek.x,seek.y,false);
    const airPass = T.pass;
    if (airPass?.oop && p.tm !== airPass.to.tm && !p.action && !p.stun) {
      const spot = { x: airPass.tx, y: airPass.ty }, left = airPass.duration - airPass.t;
      const defender = nearest(teams(p.tm).filter(q => !q.off && !q.stun), spot);
      if (defender === p && dist(p, spot) < 2.45 && p.tendency.help + p.r.blk > 1.27) {
        const o = go(p, spot.x, spot.y - 0.18, true);
        if (airPass.t > 0 && left < 0.22 && left > 0.035 && dist(p, spot) < 0.95 && !p.prev.a1) o.a1 = true;
        return o;
      }
    }
    if (T.pass?.route?.handoff && T.pass.from === p) return A.zeroInp();
    if (T.handoff?.spot && T.handoff.h === p) return { ...A.zeroInp(), post:true };
    if (p === h) return ballInput(p, dt);
    if (T.board) return reboundInput(p, dt);
    if (T.handoff?.to === p) {
      const spot = T.handoff.spot || T.handoff.h;
      return go(p, spot.x, spot.y, true);
    }
    if (T.pass?.to === p && T.pass.route && !p.action && !p.stun) {
      const R = T.pass.route;
      if (R.handoff && T.pass.t < 0) return go(p,R.meet.x,R.meet.y,false);
      if (R.cut) return go(p,R.spot.x,R.spot.y,true,'cut');
      return go(p, R.spot.x, R.spot.y, R.clear || dist(p, R.spot) > 2.5);
    }
    if (T.pass?.to === p && T.pass.sx != null) {
      const o = go(p, T.pass.sx, T.pass.sy, true);   // 接高吊：跑到落点
      if (p.cutUntil > G.time && A.rimRun(p, o)) o.contactRun = 'cut';
      return o;
    }
    if (T.dbl?.p === p) {
      if (!doubleTeamActive(h)) T.dbl = null;
      else {
        const q = guardRead(p,h);
        return go(p, q.x + (hoop.x - q.x) * 0.15, q.y + (hoop.y - q.y) * 0.15 + 0.35, true);
      }
    }
    if (T.pick?.offball && T.pick.h === p && !p.hasBall) {   // 接到球就按正常持球思路打
      const P = T.pick, side = Math.sign(p.x) || 1;
      if (P.hit && mOf(p) === 'move') return go(p, side * 5.9, 7.2, true);   // 无球跑位借掩护是去找三分，绕到侧翼线外
      return P.hit ? go(p, side * GM.K.lgCurlX, hoop.y - GM.K.lgCurlY, true, 'cut') : go(p, P.s.x, P.s.y, true);
    }
    const t = p.tendency, b = G.ball, team = p.tm === G.off;
    if (b.state === 'loose' || b.state === 'shot') {
      const spot = b.state === 'shot' ? hoop : b;
      const contenders = b.passTip ? teams(p.tm).filter(q => !q.off && !q.stun) : teams(p.tm);
      if (nearest(contenders, spot) === p || team && mOf(p) === 'seal' && (b.state === 'shot' || dist(p, b) < 4)) return A.aiInput(p, dt);   // 内线要位的人也冲前场板，球弹出来近的话继续抢
    }
    if (team) {
      const anchor = h || (T.pass && T.pass.to) || nearest(teams(p.tm), b);
      const mates = teams(p.tm).filter((m) => m !== anchor);
      const side = mates.length === 2 ? (mates[0] === p ? (mates[0].x <= mates[1].x ? -1 : 1) : (mates[0].x <= mates[1].x ? 1 : -1)) : (p.id % 2 ? -1 : 1);
      if (G.needClear && h?.ai.boardOut && h.ctrl==='cpu') {
        const {spot}=boardRoute(h,p);
        return go(p,spot.x,spot.y,true);
      }
      const show=reliefRoute(h);
      if (show?.q===p && !h.action && available(p) && !(p.cutUntil>G.time))
        return go(p,show.spot.x,show.spot.y,true);
      const sniper = shooter(p), hm = mOf(h), om = mOf(p);
      if (om==='seal' && settingPost(h)) return modeMove(p,h,om,side,t,mates);
      callBall(p, h);
      const cutter = !om && Math.max(p.r.lay, p.r.dunk) > 0.75 && !sniper;
      // 拉开：独狼 / 冲框一开始就让出空间；其余按持球人是否在单打 / 背打，空切、跑位、要位的人继续做自己的事
      const clear = hm === 'lone' ? G.time - T.acquired > 0.4 : hm === 'rim' ? G.time - T.acquired > 0.6 :
        (h?.post || h?.action?.type === 'move' || G.time - T.acquired > 0.95 && Math.abs(h?.x || 0) > 2.5) && (!hm || hm === 'post' || om !== 'cut' && om !== 'move' && om !== 'seal');
      // 高位迟迟没有推进，弱侧已经超出重组传球距离时，沿外线回弧顶接应。
      // 一次只上提一人，保留低位要位、空切、已有掩护和真人指令。
      const a=h?.ai.ballRead?.attack;
      if (a?.stuck && a.idle>4 && h.ctrl==='cpu' && !G.needClear && !T.pick && !T.handoff && !T.request && !T.manualRoll &&
          !h.action && !h.post && GM.distHoop(h)>4.4 && (om==='spot' || om==='move') &&
          available(p) && p.cutUntil<=G.time && (a.lift===p || !a.lift && dist(p,h)>=10)) {
        const top=SPOTS[6];
        if (dist(h,top)>3 && mates.every(q=>q===p || dist(q,top)>2)) {
          a.lift=p;
          const o=p.o3 ??= {};
          o.spot=top; o.seen=G.time; o.at=G.time+.3;
          return go(p,top.x,top.y,true);
        }
      }
      if (h && !G.needClear && benchFor(h.tm) && !T.handoff) {
        // 弱侧接应点已经跑出来就留给持球人。球路被封或防守回位时，恢复换点和反跑。
        if (atCorner(p) && arc(p.x,p.y) && shooter(p) && GM.distHoop(p)<=shotRange(p) &&
            p.cutUntil<=G.time && !p.action && dist(h,p)>3.8 && gapSoon(p)>2.35 && !passRisk(h,p)) {
          if (p.o3) p.o3.seen=-Infinity;
          return A.zeroInp();
        }
        // 协防收进突破侧，原对位射手留在传球线上，不跟着跑进禁区。
        const helper = T.cover?.helper || T.show?.d;
        // 轮转后真正无人接管的可能是另一侧射手。不要在队友收球时主动离开空位。
        const attack = h.action?.type==='layup' || h.action?.type==='dunk' || A.finPlan(h).fv>2.6;
        const vacated = attack && (helper || doubled(h)) && gapSoon(p)>2.45 && arc(p.x,p.y);
        if ((helper && markOf(helper)===p || vacated) && T.pick?.s!==p && !p.action &&
            p.cutUntil<=G.time && p.r.three>=RANGE_READ_THREE && GM.distHoop(h)<5.9) {
          const open = arc(p.x,p.y) && GM.distHoop(p)<=shotRange(p) && gapSoon(p)>2.25 && !passRisk(h,p);
          if (open) {
            if (p.o3) p.o3.seen=-Infinity;
            return A.zeroInp();
          }
          const stand=spotGo(p,h,mates,{like:'corner',weak:Math.sign(p.x)});
          if (stand) return stand;
        }
      }
      if (h && !G.needClear && benchFor(h.tm) && !T.pick && !T.handoff) {
        const cut = h.ai.ballRead?.cut;
        if (cut && cut.until>G.time && cut.q.cutUntil===cut.until && !cut.q.off && !cut.q.stun) {
          if (cut.q===p && available(p)) {
            if (cut.via && dist(p,cut.via)<0.7) cut.via=null;
            const end=cut.via||cut.spot;
            return go(p,end.x,end.y,true,'cut');
          }
          const stand = spotGo(p,h,mates,{like:'corner',weak:-Math.sign(cut.spot.x)});
          if (stand) return stand;
        }
      }
      // 清空强侧只服务正在发生的突破。低位战术已指定要位人，或持球人受阻后，
      // 让原有接应任务重新生效，不把非射手整回合锁在底角。
      const support=h && (h.ai.ballRead?.attack?.stuck || benchFor(h.tm)?.plan.attack==='paint') &&
        (om==='seal' || om==='cut' || om==='screen') && GM.distHoop(h)>4.4;
      const iso = h && !support && !G.needClear && !T.pick && clear && !(benchFor(h.tm) && p.cutUntil>G.time && GM.distHoop(h)>4.5);
      if (iso) {
        p.cutUntil = 0;
        const weak = h.x >= 0 ? -1 : 1;
        const corner = mates.reduce((best, m) => m.r.three > best.r.three ? m : best, mates[0]);
        return spotGo(p, h, mates, { like: p === corner ? 'corner' : 'wing', weak }) || (p === corner ? go(p, weak * 7, 12, false) : go(p, weak * 5.6, 5.9, false));
      }
      if (h && GM.K.t3oSpot && !G.needClear && !T.pick && !T.handoff && !T.manualRoll && !T.request && !support &&
          !h.dribDead && !h.uuShot && (!h.gather || h.ctrl!=='cpu' && mates.every(q=>q===p || dist(p,q)>3.4)) &&
          !h.action && !h.post && !a?.stuck && available(p) &&
          (!om || om==='move' || om==='spot' || om==='cut') && !(p.cutUntil>G.time) && G.shotClock>2) {
        const previous=lastRead?.owner===h.id && G.time-lastRead.time<.05 ? lastRead : null;
        const driving=GM.distHoop(h)<7.7 && (-h.x*h.vx+(hoop.y-h.y)*h.vy)>1.55*GM.distHoop(h);
        const read=GM.offBallRead(p,h,mates,teams(1-p.tm).filter(q=>!q.off),{
          play:p.ai.offPlay??=GM.playProfile(p.arch), move:t.move, iq:t.iq, previous, driving,
          canCut:mates.every(q=>q===p || q.cutUntil<=G.time) && benchFor(h.tm)?.plan.attack!=='paint'
        });
        if (read) {
          p.ai.offRead={...read,time:G.time,owner:h.id};
          if (read.motion==='hold') return A.zeroInp();
          const cut=read.motion==='backdoor';
          if (cut) {
            p.ai.offRead.cutEnd=p.cutUntil=previous?.cutEnd>G.time ? previous.cutEnd : G.time+1.6;
            if (previous?.motion!=='backdoor') callCut(p,h);
          }
          return go(p,read.target.x,read.target.y,cut || dist(p,read.target)>1.75,cut?'cut':null);
        }
      }
      if (om && h && !G.needClear) { const o = modeMove(p, h, om, side, t, mates); if (o) return o; }
      if (cutter && h && !G.needClear && G.time > p.nextCut && h.y < 8 && gap(p) > 1.05 && mates.every((m) => m === p || m.cutUntil <= G.time)) {
        p.nextCut = G.time + 4.2 - t.move * 1.4; p.cutUntil = G.time + 1.05 + t.move * 0.55;
        callCut(p, h);
      }
      if (!G.needClear && p.cutUntil > G.time) return go(p, side * 0.9, 11, true, 'cut');
      const crowded = anchor && anchor.x * side > 3.6;
      return !G.needClear && spotGo(p, anchor, mates, { like: sniper ? 'corner' : 'wing' }) || go(p, side * (sniper ? 7 : crowded ? 6.9 : 5.8), sniper ? 12 : crowded ? 12.1 : 7.15, false);
    }
    const help=T.pass?.help;
    if (help?.d===p && T.pass.t<help.read && available(p) && dist(p,G.ball)>1.2) {
      return go(p,help.x,help.y,false);
    }
    const C = T.cover;
    const show = T.show?.d === p && T.show.h === h && !p.action;
    // 持球人已收球，领防人或参与这次补位的人才能追。弱侧射手的防守人继续原任务。
    const chasing = T.brain && h && (p.opp === h || C?.helper === p || (C && markOf(p) === h) || show) &&
      A.chaseRead3(p, h);
    if (chasing && (chasing.possible || p.opp === h || C?.took && C.helper === p))
      return guardBall(p, h, dt, chasing);
    if (show) {
      const l = GM.distHoop(h) || 1, lead = GM.K.t3oDriveLead * 0.55;
      const x = h.x + (hoop.x - h.x) / l * 0.6 + h.vx * lead;
      const y = h.y + (hoop.y - h.y) / l * 0.6 + h.vy * lead;
      if (dist(p, h) <= GM.K.t3hTake || shooting(h)) {
        if (p.opp === h || (!managerPlan() && !T.brain)) return A.aiInput(p, dt, {track:guardRead(p,h), cutLayup:!!T.brain && !chasing});
        return guardBall(p, h, dt, chasing);
      }
      return go(p, x, y, true);
    }
    // 补防人先抢到筐前；到位、或明显比持球人更靠近篮筐且贴近、或持球人已起步而补防人快到补防点时，交给和 1V1 一样的持球防守（站位、封盖），之后不再退回补防点
    // 只是平行不接手，否则只会跟在扣篮人屁股后面追
    if (!T.brain && C?.helper === p && !C.took && canTakeBall(p, C.h, C.spot)) C.took = true;
    if (C?.helper === p) {
      const fin = h?.action;
      // 补防封盖：持球防守 AI 要等收球脚步走完才"看见"终结动作，再起跳已经晚了；升空（上篮看到起步）且够近就直接跳。
      // 扣篮飞行极快，等飞到自己身边再跳只能跟在后面；按持球人离篮筐的距离提前起跳，他飞到时手正好升起来
      const air = fin && ['dunk', 'layup'].includes(fin.type) && !fin.released && (C.h.z > 0.25 || !fin.inSteps && fin.type === 'layup');
      // 起跳时机：没到补防点就先不出手（从侧面老远起跳够不到球），等快到位、或持球人已经飞到面前不得不起跳时再跳
      const dunkJ = fin?.type === 'dunk' && dist(p, C.h) < GM.K.aiJmpD && dist(C.h, hoop) < GM.K.t3hJumpD && (dist(p, C.spot) < 0.9 || dist(C.h, hoop) < 1.6);
      const jump = !chasing && air && p.ai.cutAttempt !== fin && (fin.type === 'dunk' ? dunkJ : dist(p, C.h) < GM.K.t3hJumpD);
      if (!C.took && !jump) {
        const target = rotationTarget(p, h, C.spot);
        const o = go(p, target.x, target.y, true);
        const effort = 0.68 + 0.32 * t.help;
        o.mx *= effort; o.my *= effort;
        return o;
      }
      // 协防尚未正式换人就起跳时，本次封盖的对手与跟踪点必须一致。
      // 到位接管后与领防共用一次切球/跳封选择。尚未接管且只是赶来补跳的人保留封盖任务。
      const o = T.brain && jump && p.opp !== h ? guardBall(p, h, dt) :
        A.aiInput(p, dt, h ? {track:guardRead(p,h), cutLayup:!!T.brain && C.took && p.opp===h && !chasing} : undefined);
      if (jump && !o.a1 && !o.a2 && !p.action && !p.stun && p.z < 0.05) o.a1 = true;
      return o;
    }
    if (p.opp === h || !h) {
      if (!h) {
        const eye=T.brain?.guardEyes?.[p.id], m=markOf(p);
        // 看见球离手之前按原本的防守职责站位，不按预计接球人决定转身。
        if (T.pass && eye?.help && G.time-eye.helpAt<.4 && m && T.pass.t<=0) {
          const prior=eye.seen[m.id];
          if (!prior || G.time-prior.at>=.85) return go(p,p.x+p.vx*.065,p.y+p.vy*.065,false);
          if (prior.at<G.time) return A.aiInput(p,dt,{track:guardRead(p,m,.55)});
        }
        return A.aiInput(p,dt);
      }
      // 只调正常领防。扑接球、掩护、递手和已经出招的追防沿用各自的反应。
      const lead = containDrive(p, h);
      // 已经观察到对手投突选择时，跟着持球人的连续运球保持取舍。
      // 试探和普通变向并不会抹去记忆。失位、收球、扑防和掩护后的换人交回原逻辑。
      const known = GM.K.aiLnOn && h.attackTrend && containDrive(p, h, true);
      const square = !T.cover && (known || lead && G.time-(T.brain.guardTouch?.since ?? T.acquired) > GM.K.t3dTurnRead + .16) &&
        (h.passCatchT == null || G.time - h.passCatchT > .4) && GM.distHoop(p) < GM.distHoop(h) + .12;
      // 只有看得见持球人、仍负责外线单防的电脑才可试探。掩护交接、追身与收球都由原任务接管。
      const eye=T.brain?.guardEyes?.[p.id];
      const readBody=h.action?.type==='move' && !h.gather && !h.jabFoot && !h.pose?.stepFake &&
        !p.action && !p.z && !p.stun && !T.cover && !T.dbl && !T.pass && !chasing &&
        containDrive(p,h,true) && eye?.seen[h.id]?.at===G.time && GM.distHoop(h)>3.7 && dist(p,h)<2.65 &&
        GM.distHoop(p)<GM.distHoop(h) && !approachingScreen(h);
      const o=A.aiInput(p, dt, { track:guardRead(p,h), readBody, postRead:!!T.brain && !T.cover && !T.dbl && !chasing,
        plant:lead && !!T.manager && !T.cover && !T.dbl, contain:lead && GM.distHoop(h)>4.7,
        cutLayup:!!T.brain, policy:benchFor(p.tm)?.plan.defense, attackTrend:square ? h.attackTrend || 0 : null });
      return lead ? followGlance(p,h,o) : o;
    }
    const m = p.opp;
    const order = T.brain?.coverage?.orders[p.id];
    if (order && order.mark === m.id && !T.show && !T.cover)
      return go(p, order.spot.x, order.spot.y, order.sprint);
    // 弱侧收缩：离球越远、协防意识越高，越往篮下靠；盯的是外线射手就少缩，保证能扑出去
    const keep = arc(m.x, m.y) ? clamp((threat(m) - 0.6) / 0.3, 0, 1) : 0;
    let sag = 0.12 + GM.K.t3hSag * (0.4 + 0.6 * t.help) * clamp(dist(m, h) / 8, 0, 1) * (1 - keep * (1 - GM.K.t3hShK));
    const coach = benchFor(p.tm);
    if (coach) {
      if (coach.plan.defense === 'arc' && arc(m.x,m.y)) sag *= .28;
      if (coach.plan.defense === 'rim') sag = Math.min(.63, sag + .17);
    }
    const track = !T.brain && T.pass?.to===m ? m : guardRead(p,m);
    const inside = !C && !T.show && readCut(p,m,track,h,coach?.plan.defense);
    if (inside) return go(p,inside.x,inside.y,true);
    // 看见对位者往篮下跑时，要及早转身守住内侧。只使用读到的位置和速度，不读对手的切入指令。
    const dx = hoop.x-track.x, dy = hoop.y-track.y, left = Math.hypot(dx,dy);
    const inward = (dx*track.vx + dy*track.vy) / Math.max(.1,left);
    const chase = inward > 2.4 && left > 1 && dist(p,hoop) > left-.8;
    const lead = chase ? Math.min(.15, (left-1)/inward) :
      left>4.6 && inward<.8 && m.r.three>=.69 && Math.hypot(track.vx,track.vy)>2.4 ? .12*t.read : 0;
    const home = { x:track.x + dx*sag + track.vx*lead, y:track.y + dy*sag + .5 + track.vy*lead };
    // 同伴延误或补位时，无关的第三人仍按原对位的射程防守。接手和轮转不改道。
    if (T.brain && !G.needClear && !chase && C?.next !== p && (T.show || C)) {
      const drop = offBallDrop(p,m,left,dist(track,guardRead(p,h)),coach?.plan.defense);
      if (drop && drop.gap > dist(home,track)) return go(p,track.x+dx*drop.gap/left,track.y+dy*drop.gap/left,false);
    }
    const target = C?.next === p ? rotationTarget(p, h, home) : home;
    return go(p, target.x, target.y, chase || C?.next === p && t.help > 0.66);
  }
  // 持球 A 传球（同方向有远近人才辨别按键时长），普通传出后继续按 A 是传切；B 击地，Y 高吊，RB 图标传球。
  // 无球 A 要球，按住 B 做掩护，Y 要空接，X 叫队友投篮，LB 叫队友来掩护，右摇杆 空切；防守 按住 B 造进攻犯规，LB 包夹
  const HOLD3 = 0.25;
  // 确认最多等两个逻辑帧（约 30 毫秒）；检测转向仍保留之前四帧的历史。
  const AIM_GRACE3 = 2 / 60, AIM_TRACE3 = 4 / 60, AIM_TURN3 = Math.PI / 18, AIM_TIE3 = Math.PI / 15;
  const aimDelta3 = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  function passMotion3(s, inp, t) {
    const x = inp.mx || 0, y = inp.my || 0;
    if (!PH.PassAim.directed(x, y)) { s.aimTrail = null; return null; }
    const a = Math.atan2(y, x), trail = s.aimTrail || (s.aimTrail = []);
    while (trail.length && (trail.length >= 5 || t - trail[0].at > AIM_TRACE3 + 1e-8)) trail.shift();
    const last = trail[trail.length - 1], step = last ? aimDelta3(last.a, a) : 0;
    const swept = trail.length > 1 ? aimDelta3(trail[0].a, last.a) : 0;
    trail.push({ a, at: t });
    const turning = step * swept > 0 && Math.abs(step) >= AIM_TURN3 / 4 && Math.abs(step + swept) >= AIM_TURN3;
    return { a, step, turn: turning ? Math.sign(step) : 0 };
  }
  function keys3(p, inp, h) {
    const k = inp.k3, s = T.k3[p.id] || (T.k3[p.id] = { prev: {} }), pv = s.prev, t = G.time, o = { ...inp };
    const press = (b) => k[b] && !pv[b];
    s.prev = { ...k };
    o.oopDown = !!(k.X || inp.xDown);
    if (G.phase !== 'live') { s.aT = s.yPass = s.range = s.aimHold = s.aimTrail = s.cT = null; s.go = s.aH = s.scrB = false; return o; }
    const fire = (kind, extra) => { o.pass = true; o.passKind = kind; Object.assign(o, extra); };
    const inputIndex = G.tapeLastInput?.[inputSeat(p)]?.index;
    const locked = (read, at = t, index = inputIndex) => ({ to: read.p, passVia: read.via || 'auto', passAt: at, passInput: index });
    if (p.hasBall || G.off !== p.tm) s.scrB = false;   // 防守卡位 / 持球时就按住的 B 不算无球掩护：传球出手后得重新按
    if (p.hasBall) {
      s.cT = null;
      // 卡位和背打共用 LT。摘板时一直按着的 LT 不算新按背打；左摇杆照常起步。
      if (p.rebBoxHeld) { if (k.LT) o.post = false; else p.rebBoxHeld = false; }
      if (k.RB) {
        if (p.action?.dishAim) delete p.action.dishAim;
        if (!PH.AirPass.timing(p)) o.a1 = false;   // 开图标不新起投，也不替已起手的球员松开投篮键
        s.aT = s.yPass = s.range = s.aimHold = s.aimTrail = null;
        const mates = passMates(p);
        ['A', 'B'].forEach((b, i) => { if (press(b) && mates[i]) fire('chest', { to: mates[i], passVia: 'icon' }); });
        return o;
      }
      const groundAim = !k.X && !p.action && p.z < 0.05;
      const finish = (key, read, at, index, aimIndex) => {
        const cmd = locked(read, at, index);
        if (aimIndex != null) cmd.passAimInput = aimIndex;
        if (key === 'A') {
          const range = groundAim && PH.PassAim.hold(read, cmd.passAt);
          if (range && (!T.clock || G.shotClock > range.wait - (t - range.at))) {
            const to = PH.PassAim.release(range, t, k.A);
            if (to) fire('chest', { ...cmd, to });
            else s.range = { ...range, command: cmd };
          } else if (read.p) { fire('chest', cmd); s.aT = cmd.passAt; }
        } else if (read.p) {
          if (dist(p, read.p) < 2.2 && !PH.AirPass.timing(p)) { fire('chest', { ...cmd, passVia: 'handoff' }); A.float('手递手', read.p, '#9ef0ff', 2); }
          else fire('bounce', cmd);
        }
      };
      const motion = passMotion3(s, inp, t);
      const begin = key => {
        const read = target(p, inp);
        if (!read.p && (p.action?.type === 'shot' || p.action?.type === 'fake')) {
          fire(key === 'A' ? 'chest' : 'bounce', locked(read)); return;
        }
        // 只在摇杆已经持续转动、而且还没对准某人时等几帧；方向已明确和空中改传立即锁人。
        if (motion?.turn && (!read.p || read.off > AIM_TURN3) && groundAim && !o.pass && !press('Y') && (!T.clock || G.shotClock > AIM_GRACE3)) {
          s.aimHold = { key, read, at: t, inputIndex, a: motion.a, turn: motion.turn };
        } else finish(key, read);
      };
      if (k.X || press('B') || press('Y')) s.range = null;
      if (k.X || press('A') || press('B') || press('Y') || o.pass) s.aimHold = null;
      const aim = s.aimHold;
      if (aim) {
        const held = k[aim.key], left = aim.at + AIM_GRACE3 - t;
        if (held && motion && aimDelta3(aim.a, motion.a) * aim.turn >= AIM_TURN3 / 4) {
          const turn = left <= 1e-8 && motion.turn === aim.turn ? aim.turn * Math.min(AIM_TIE3, Math.abs(motion.step)) : 0;
          aim.read = target(p, inp, turn); aim.aimInput = inputIndex;
        }
        if (!held || !motion || !groundAim || left <= 1e-8 || T.clock && G.shotClock <= left) {
          s.aimHold = null; finish(aim.key, aim.read, aim.at, aim.inputIndex, aim.aimInput);
        }
      }
      // 同向选远近时，松手选近，按够时间自动选远。
      if (s.range) {
        const q = s.range, to = PH.PassAim.release(q, t, k.A);
        if (to) { s.range = null; fire('chest', { ...q.command, to }); }
      }
      if (press('A') && !press('B')) {
        s.yPass = null;
        s.aT = null; s.aH = false;
        begin('A');
      }
      if (s.aT != null && k.A && t - s.aT > HOLD3 - 0.01) s.aH = true;   // 运球动作把传球缓住时，按满时长就算传切
      if (press('B')) {
        s.aT = s.yPass = null;
        begin('B');
      }
      if (press('Y')) {
        const cmd = locked(target(p, inp));
        if (PH.AirPass.timing(p)) { fire('lob', cmd); s.yPass = s.aT = null; }
        else if (s.yPass && t - s.yPass.passAt < HOLD3) {
          const lob = locked(alleyTarget(p, inp));
          if (lob.to) fire('alley', lob);
          else A.float('空接路线未打开', p, '#ffc388', 0.8);
          s.yPass = s.aT = null;
        }
        else s.yPass = cmd;
      }
      if (s.yPass && t - s.yPass.passAt >= HOLD3) {
        if (s.yPass.to) fire('lob', s.yPass);
        s.yPass = s.aT = null;
      }
      if (press('LB')) callPick(p, inp.sprint);
      const wall = T.pick;
      if (wall?.h === p && !wall.offball && wall.s.ctrl === 'cpu' && (wall.phase === 'approach' || wall.phase === 'set')) {
        // 真人持球时，长按 LB 记住想打外弹；不用掐在分拆的那一帧还按着。
        if (k.LB) { wall.popPressAt ??= t; if (t - wall.popPressAt >= HOLD3) wall.wantPop = true; }
        else wall.popPressAt = null;
      }
      return o;
    }
    if (s.aT != null && (!k.A || t - s.aT > HOLD3 - 0.01)) {
      const lp = T.lastPass, pp = T.pass;
      const to = pp && pp.from === p ? pp.to : lp && lp.from === p && t - lp.at < 1 ? lp.to : null;
      if ((k.A || s.aH) && to && to.tm === p.tm) { T.giveGo = { p, to, until: t + 2.5 }; A.float('传切', p, '#9ef0ff', 2); s.go = true; }
      s.aT = null; s.aH = false;
    }
    s.yPass = s.range = s.aimHold = s.aimTrail = null;
    if (G.off === p.tm) {
      s.cT = null;
      const mate = h && h !== p && h.tm === p.tm;
      if (s.go && (!T.giveGo || t > T.giveGo.until)) s.go = false;
      if (s.go && !k.A && mate) {
        s.go = false;
        const go = T.giveGo;
        if (mate && go && go.p === p && go.to === h && t < go.until && h.ctrl === 'cpu') { T.request = { p, h, until: t + 0.9, go: true }; A.float('传回来', p, '#9ef0ff', 2); }
      }
      if (T.pass) o.a1 = false;   // 球在传的路上不起跳（双击 Y 空接后传球人别跟着跳）
      if (press('B')) s.scrB = true; else if (!k.B) s.scrB = false;
      if (k.B && s.scrB && (mate || !h)) o.screen = true;   // 球在空中也保持掩护
      if (!mate) return o;
      o.a1 = o.a2 = false;
      if (press('A')) o.pass = true;
      if (press('Y') || inp.passKind === 'alley' && inp.pass) { askAlley(p, h); o.pass = false; }
      if (press('X') && h.ctrl === 'cpu') { T.shootCall = { h, until: t + 0.8 }; A.float('投！', p, '#ffd24a', 2); }
      if (press('LB')) callScreen(p, h);
      if (o.cut) { const dx = hoop.x - p.x, dy = hoop.y - p.y, l = Math.hypot(dx, dy) || 1; o.mx = dx / l; o.my = dy / l; o.sprint = true; }
      return o;
    }
    if (press('B')) s.cT = t;
    if (!k.B) s.cT = null;
    if (s.cT != null && t - s.cT > 0.15) { o.mx = o.my = 0; o.sprint = false; o.a3 = true; o.charge = true; }
    if (press('LB')) toggleDouble(p, h);
    return o;
  }
  function callPick(h, pop) {
    const d = teams(1 - h.tm).find((q) => q.opp === h);
    if (!d || G.needClear) return;
    const P = T.pick;
    if (P?.h === h) {
      if (P.called && !P.contact && !P.hit && !P.offball && P.phase !== 'roll' && P.s.ctrl === 'cpu' && canScreen(P.s)) {
        P.early = true;
        releasePick(P, pop ? 'pop' : 'roll');
        A.float(P.pop ? '假挡外弹' : '假挡顺下', P.s, '#9ef0ff', 2);
      }
      return;
    }
    const c = teams(h.tm).filter((q) => q !== h && q.ctrl === 'cpu' && !q.off && canScreen(q));
    const s = c.sort((a, b) => dist(a, h) - dist(b, h))[0];
    if (!s) return;
    clearPick(); startPick(s, h, d); T.pick.called = true;
    A.float('挡拆', s, '#9ef0ff', 2);
  }
  function callScreen(p, h) {
    const d = teams(1 - p.tm).find((q) => q.opp === p);
    if (!d || G.needClear || T.pick && (!T.brain || T.pick.command || T.pick.contact)) return;
    const s = teams(p.tm).find((q) => q !== p && q !== h && q.ctrl === 'cpu' && !q.off && canScreen(q));
    if (!s) return;
    clearPick(); startPick(s, p, d);
    A.float('来掩护', s, '#9ef0ff', 2);
  }
  function toggleDouble(p, h) {
    if (T.dbl) { A.float('取消包夹', T.dbl.p, '#ffd24a', 2); T.dbl = null; return; }
    if (!h || h.tm === p.tm) return;
    const c = teams(p.tm).filter((q) => q !== p && q.ctrl === 'cpu' && q.opp !== h);   // 包夹人不能是本来就盯持球人的那个
    const d = c.sort((a, b) => dist(a, h) - dist(b, h))[0];
    if (d) { T.dbl = { p: d, h, until: G.time + 4 }; A.float('包夹', d, '#ff9a5a', 2); }
  }
  // 真人从容运球时会看一眼余光里的要球队友。只响应本次球权的新呼应，突破中仍看筐。
  function handlerLook(p) {
    const c=G.teamAsk;
    if (!c || c.to!==p.id || c.at<T.acquired || G.time<c.at || G.time-c.at>.24 ||
        G.needClear || T.pass || p.speed>1.9 || p.gather || p.dribDead) return hoop;
    const q=G.players[c.from];
    if (!q || q.off || q===p || q.tm!==p.tm ||
        Math.abs(yawGap(bearing(p,q)-PH.headYaw(p)))>PH.Brain3.peripheralAngle(p.tendency.vision)) return hoop;
    const rim=bearing(p,hoop), turn=clamp(yawGap(bearing(p,q)-rim),-.63,.63);
    return {x:p.x+Math.cos(rim+turn),y:p.y+Math.sin(rim+turn)};
  }
  // 进攻用实际观察角，防守用协防观察的同一条视线。真人图标传球只借用瞄准方向，
  // 回中不自动选人，摇杆照常移动。出球前后、掉球、换控都不能沿用旧的送肩。
  // 转身经过背向来球的分界时，最短角的符号会翻转。收肩和回头都有行程，
  // 物理步前后都以帧首颈角为准，不能把一帧的转动预算花两遍。
  function neckAngle(p, aim, start, dt) {
    const cap=PH.Brain3.neckLimit;
    const goal=clamp(yawGap(aim-PH.torsoYaw(p)),-cap,cap);
    return start==null ? goal : start+clamp(goal-start,-10*dt,10*dt);
  }
  function lookStep(dt) {
    const brain=T.brain, live=G.phase==='live';
    const {turnGaze}=PH.Brain3;
    const angles=[];
    const glance=brain.iconLook;
    brain.iconLook=null;
    for (const p of G.players) {
      const P=p.pose;
      if (!live || p.off || P.dishLook!=null || P.stripLook!=null) {
        // 球进或出界后有一拍死球。刚追着高球转到极限的头不能瞬间弹回肩线。
        const step=6*dt;
        if (G.phase==='dead' && !p.off && P.dishLook==null && P.stripLook==null && Math.abs(P.neckYaw)>step)
          P.neckYaw-=Math.sign(P.neckYaw)*step;
        else delete P.neckYaw;
        delete P.lookTwist;
        continue;
      }
      // 传球的物理推进排在视线之后。前摇期间也要连续转头，手脚仍按实际离手时机处理。
      const receiving=T.pass?.to===p && !T.pass.oop ||
        !p.action && !p.post && (P.passHands?.t3 && !P.passHands.secured ||
          // 接到即传时，送球手势会替换接球手势，颈部仍须跟着转肩走完这一拍。
          p.passCatchT!=null && G.time>=p.passCatchT &&
          (P.passHands?.send ? G.time-p.passCatchT<.6 : p.hasBall && G.time-p.passCatchT<.3));
      // 接稳后立即背身时只延续颈部转速，背身动作仍独立控制肩髋。
      const postCatch=p.post && !p.action && p.hasBall && p.passCatchT!=null &&
        G.time>=p.passCatchT && G.time-p.passCatchT<.3;
      const start=receiving || postCatch ? P.neckYaw ?? 0 : null;
      const guard=brain.guardEyes?.[p.id];
      // 出手后球还在飞。卡位、起跳、点板只让颈部追球，肩膀留给篮板动作。
      const free=!T.board && PH.Brain3.canTurn(p);
      const view=p.tm===G.off ? p.ctrl==='cpu' && brain.sight?.[p.id] : guard?.player===p && guard;
      let aim=view?.angle, show=view?.show;
      if (aim==null) {
        const inp=p.ctrl!=='cpu' && T.inputs[p.id];
        const icon=free && p.hasBall && inp?.k3?.RB && !inp.pass && !T.pass && !G.needClear;
        const pointing=icon && PH.PassAim.directed(inp.mx,inp.my);
        const pick=pointing && target(p,inp);
        // 点一次方向后松杆可以站住再送肩。只记这一眼的位置，不追踪看不见的跑动，也不锁定传球。
        if (pick?.via==='stick' && pick.off<.53 && pick.p) {
          brain.iconLook={ owner:p, got:T.acquired, x:pick.p.x, y:pick.p.y, until:G.time+.32 };
        } else if (icon && !pointing && glance?.owner===p && glance.got===T.acquired && G.time<glance.until) {
          brain.iconLook=glance;
        }
        show=icon && !!brain.iconLook;
        const focus=T.board?.flight && T.shotBy===p ? hoop :
          show ? brain.iconLook : pointing ? {x:p.x+inp.mx,y:p.y+inp.my} :
          !p.hasBall ? holder() || G.ball : free && !icon && p.ctrl!=='cpu' ? handlerLook(p) : hoop;
        aim=turnGaze(p,PH.headYaw(p),focus,p.tendency.vision,dt);
      }
      if (p.showBall && !view) {
        show=true; aim=turnGaze(p,PH.headYaw(p),p.showBall,p.tendency.vision,dt);
      }
      if (free) {
        const angle=yawGap((view?.aim??aim)-p.face-(P.yaw||0));
        const offer=show && p.hasBall && !p.dribDead && !p.gather && !G.needClear && !T.pass;
        const away=yawGap(aim-bearing(p,hoop));
        const targetTurn=offer && Math.abs(away)>.45 && Math.abs(away)<1.85
          ? Math.sign(away)*clamp(Math.abs(away)-.4,0,.33)
          : Math.sign(angle)*clamp(Math.abs(angle)-(p.hasBall ? 1.18 : .75),0,PH.Brain3.shoulderLimit(p));
        const turn=P.lookTwist || 0;
        const rate=offer ? 3.6 : p.hasBall ? 6 : 10;
        P.lookTwist=turn+clamp(targetTurn-turn,-rate*dt,rate*dt);
      } else if (receiving && Math.abs(P.lookTwist)>dt*6) {
        P.lookTwist-=Math.sign(P.lookTwist)*dt*6;
      } else delete P.lookTwist;
      P.neckYaw=neckAngle(p,aim,start,dt);
      angles[p.id]={aim,start};
    }
    return angles;
  }
  function tick(dt, inputs, cameraDt = dt) {
    if (!T.on) return;
    if (G.replay) { A.replayTick(dt); return; }
    if (T.jump?.active()) {
      if (!G.intro && A.teamPace(dt,cameraDt)) {
        G.time += dt;
        T.jump.tick(dt);
        A.trackReplay();
      }
      return;
    }
    if (T.manager) {
      refreshManagerOffense();
      if (G.off===1) refreshManagerDefense();
    }
    T.inputs = { ...(inputs || {}) };
    T.k3 = T.k3 || {};
    {
      const h0 = holder();
      for (const p of G.players) {
        const inp = T.inputs[p.id];
        if (!T.control || p === T.control.p) PH.TAPE?.input?.(G, inputSeat(p), p, p.ctrl === 'cpu' ? null : inp);
        if (!inp?.k3 || p.ctrl === 'cpu') {
          const s = T.k3[p.id]; if (s) s.range = s.yPass = s.aimHold = s.aimTrail = null;
          continue;
        }
        const o = T.inputs[p.id] = keys3(p, inp, h0);
        if (o.handoff && p === h0 && G.phase === 'live') {
          const to = target(p, o).p;
          if (to) { clearPick(); T.handoff = { h: p, to, until: G.time + 4 }; A.float('手递手', to, '#9ef0ff', 2); }
        }
      }
    }
    if (G.phase === 'foul' || G.phase === 'ft') {
      T.board = reboundPlan();
      if (T.brain) lookStep(dt);
      const o = G.players.map(p => p.ctrl === 'cpu' ? T.board && A.ftLane(p) ? reboundInput(p, dt) : A.zeroInp() : T.inputs[p.id] || A.zeroInp());
      const stepped=A.step(o, dt, null, null, false, cameraDt);
      T.manager?.rotation?.tick(dt);
      if (stepped && !G.replay) A.trackReplay();
      return;
    }
    const h = holder(), owner = h || (G.phase === 'check' && G.chk ? G.players[G.chk.o] : null);
    if (G.ball.state === 'shot') T.shotBy = G.players[G.ball.lastTouch];   // 补篮也算最后出手的人
    if (PH.B5) PH.B5.tick(badges, dt);
    for (const p of G.players) {
      const inp = T.inputs[p.id], pass = !!(inp?.pass && p.ctrl !== 'cpu');
      // keys3 已按键沿去重。瞄空后下一帧改用另一种传球或选图标，新按键优先。
      const fresh = pass && (!T.prev[p.id] || inp.passVia === 'icon' || p.action?.dishAim && inp.passVia);
      if (p === owner && p.ctrl !== 'cpu' && p.action?.type !== 'airPass' && G.phase === 'live' && (fresh || p.action?.dishAim)) {
        const index = G.tapeLastInput?.[inputSeat(p)]?.index;
        const cmd = fresh ? { kind: inp.passKind, at: inp.passAt ?? G.time, input: inp.passInput ?? index } : null;
        const pick = fresh && inp.to ? { p: inp.to, via: inp.passVia || 'fixed' } : cmd?.kind === 'alley' ? alleyTarget(p, inp) : target(p, inp);
        const retry = (p.action?.dishAim || (!pick.p && cmd?.kind !== 'alley')) && PH.AirPass.aim(p, cmd, pick.p);
        if (fresh || retry) T.passQueue = pick.p ? { p, inp: fresh ? inp : { ...inp, passKind: retry.kind },
          to: pick.p, via: pick.via || 'auto', until: G.time + 1, at: (cmd || retry).at, input: (cmd || retry).input,
          aimInput: fresh ? inp.passAimInput : index } : null;
        if (!pick.p && cmd?.kind === 'alley') A.float('空接路线未打开', p, '#ffc388', 0.8);
      }
      if (p === h || G.phase !== 'live') T.prev[p.id] = pass;
    }
    // 先缓存真人传球按键。抢断慢镜的停顿帧不重算防守、AI 或提前传走刚断下的球。
    const paceChecked = !!T.brain || G.fx.slowScale != null;
    if (paceChecked && !A.teamPace(dt,cameraDt)) return;
    T.jump?.clearReach();
    if (G.phase === 'live') {
      // 轮转和无球防守也消耗实战时间。慢放跳帧、暂停、纯回放不推进。
      if (T.brain) for (const p of G.players) if (!p.off && p.ctrl==='cpu') p.ai.stealCd -= dt;
      sampleGuard(h);
      defense(h);
      readOffer(h);
      const request = T.request;
      if (request?.manual && request.h === h && !request.p.off && request.p.ctrl !== 'cpu') {
        const held = T.inputs[request.p.id];
        if (held?.k3?.A || held?.pass) request.until = G.time + MANUAL_CALL_LIFE;
      }
      if (request && (request.h !== h || request.until <= G.time || request.manual && (request.p.off || request.p.ctrl === 'cpu'))) declineCall();
      for (const p of G.players) {
        const inp = T.inputs[p.id], pass = !!(inp && inp.pass && p.ctrl !== 'cpu');
        const screen = !!(inp && inp.screen && p.ctrl !== 'cpu');
        // 2K：无球按住 B = 原地站定做掩护（双手护裆），按住期间不动，谁的防守人撞上来就挡谁
        if (screen && !T.screenPrev[p.id] && h && p.tm === h.tm && !p.hasBall && !G.needClear && canScreen(p) &&
            (!T.pick || T.pick.s.ctrl === 'cpu' && (T.pick.phase === 'approach' || T.pick.phase === 'roll' && !T.pass ||
              T.brain && !T.pick.command && !T.pick.contact))) {
          const d = nearest(teams(1 - h.tm).filter((r) => r.opp && r.opp !== p && r.opp.tm === h.tm), p);
          if (d) { clearPick(); startPick(p, d.opp, d); A.float('掩护', p, '#9ef0ff', 2); T.screenPrev[p.id] = true; }
        }
        if (!screen) T.screenPrev[p.id] = false;   // 硬直中按住 B：硬直一结束就站定
        if (pass && !T.prev[p.id] && h && p !== h && p.tm === h.tm) {
          p.callT = G.time; teamAsk('call', p, h);
          if (h.ctrl === 'cpu') {
            T.request = { p, h, manual:true, at:G.time, until:G.time + MANUAL_CALL_LIFE,
              input:G.tapeLastInput?.[inputSeat(p)]?.index };
            A.float('要球', p, '#9ef0ff', 1);
          }
        }
        T.prev[p.id] = pass;
      }
    }
    const queued = T.passQueue;
    if (queued && (queued.p !== owner || queued.to.off || queued.until <= G.time || h && sendQueued(h, queued))) T.passQueue = null;
    const HO = T.handoff;
    if (HO && (holder() !== HO.h || G.time > HO.until || G.phase !== 'live' || HO.spot &&
        (G.needClear || HO.to.off || HO.h.ctrl !== 'cpu' || HO.to.ctrl !== 'cpu' || T.clock && G.shotClock <= 2.2))) {
      T.handoff = null;
    } else if (HO?.side && exchangeClosed(HO)) {
      T.handoff = null;
    } else if (HO?.spot) {
      const ready = !HO.h.action && !HO.h.stun && HO.h.z < 0.05 && A.passRecoveryReady(HO.h);
      const call = ready && manualCallChoice(HO.h, HO.h.dribDead);
      if (T.request?.h === HO.h && T.request.manual) T.request = null;
      if (call && send(HO.h, call.to, call.pass)) T.handoff = null;
      else if (ready && !HO.to.action && !HO.to.stun && HO.to.z < 0.05 && dist(HO.to, HO.spot) < 0.5 &&
          dist(HO.h, HO.to) < 1.75 && gapSoon(HO.to) >= 1.0 && centerOutletLane(HO.h, HO.to) &&
          send(HO.h, HO.to, 'chest', HO)) T.handoff = null;
    } else if (HO && dist(HO.h, HO.to) < 1.6 && send(HO.h, HO.to, 'chest')) T.handoff = null;
    const current = holder();
    if (T.shootCall && (T.shootCall.h !== current || G.time >= T.shootCall.until)) T.shootCall = null;
    T.board = reboundPlan();
    if (T.board) { T.dbl = null; T.shootCall = null; }
    // 清球、散球、篮板和罚球仍由原有专项处理。在途球继续启动时的选择，不重复分配进攻任务。
    let plans = null;
    if (T.brain) {
      // 换控和结束托管后，不允许继承上一个电脑的站定动作。
      if (T.pick && (T.pick.command?.ctrl === 'cpu' || T.pick.s.ctrl !== 'cpu' && T.pick.command !== T.pick.s)) clearPick();
      if (G.phase === 'live' && T.pick?.command) pickTick(current);
      if (G.phase === 'live' && !G.needClear && !T.board && (current || T.pass)) {
        if (current) recoverHandoffScreen(current);
        plans = T.brain.step(current, dt);
        // 经理人全员由电脑控制。我方按已有跑位喊话，不写举手时间，也不给传球加分。
        const managerVoice = !!T.manager && current?.tm === 0;
        if (managerVoice) managerScreenVoice(current, plans);
        if (current && (current.ctrl !== 'cpu' || managerVoice)) {
          for (const p of teams(current.tm)) if (p !== current && !p.off && plans[p.id] && !p.screen3) {
            const route = T.brain.last?.[p.id]?.route;
            if (route === 'cut' || managerVoice && route === 'postCut') callCut(p, current);
            else callBall(p, current, managerVoice);
          }
        }
      } else {
        clearPick();
        const clearing = current || T.pass?.to;
        if (G.phase === 'live' && G.needClear && clearing && !T.board) T.brain.clearStep(clearing, dt);
        else T.brain.reset();
      }
    } else if (G.phase === 'live') pickTick(current);
    else clearPick();
    const roll = T.manualRoll;
    if (roll && (G.phase !== 'live' || G.needClear || roll.s.hasBall || roll.s.tm !== G.off || G.time >= roll.until ||
        current !== roll.h && !(T.pass?.from === roll.h && T.pass.to === roll.s))) T.manualRoll = null;
    const inputTime = G.time;
    const commands=G.players.map((p) => {
      const human = p.ctrl !== 'cpu';
      let o = human ? pickInput(p) || T.inputs[p.id] || A.zeroInp() :
        plans?.[p.id] || (!T.board && p !== current && pickInput(p)) || cpu(p, current, dt);
      if (T.pass?.oop && T.pass.to === p) return alleyInput(T.pass, T.inputs[p.id] || o);
      if (T.handoff?.h === p && p.ctrl !== 'cpu') {
        if (o.a1 || o.a3 || o.post) T.handoff = null;
        else o = { ...o, mx: 0, my: 0, sprint: false };
      }
      // 硬直时的封盖指令会被动作层缓存。电脑恢复后需要重读对位，不能把上一次的跳封带给另一个人。
      if (T.brain && !human && p.tm !== G.off && p.stun > 0 && o.a1) o = { ...o, a1: false };
      if (!human) {
        if (p.hasBall && G.phase === 'live') o = keepIn(p, o);
        o = shadePass(p,current,cpuPad(p,current,o));
      }
      if (p.ctrl !== 'cpu') {
        o = GM.padHold(T.padX || (T.padX = {}), p, o);   // 和 5V5 一样：RT + X 冲框 = 终结
        if (!p.hasBall && !o.screen && T.pick?.s !== p && A.rimRun(p, o)) {
          if (T.manualRoll?.s === p) o = { ...o, contactRun: 'roll' };
          else if (current?.tm === p.tm && (o.cut || o.sprint)) o = { ...o, contactRun: 'cut' };
        }
      }
      if (T.pass?.kind === 'alley' && T.pass.to === p) return { ...o, a1: false, a2: false, a3: false, dx: 0, dy: 0 };
      return p.screenSlow3 > G.time ? { ...o, mx: o.mx * p.screenSpeed3 || 0, my: o.my * p.screenSpeed3 || 0, sprint: false } : o;
    });
    showStep(holder());
    const angles=T.brain && lookStep(dt);
    if (!A.step(commands, dt, T.pass?.to, null, paceChecked, cameraDt)) return;
    // 脚步和动作会在物理步内转身。用同一次观察抵消随体转动，不再向目标多走一拍。
    if (angles) for (const p of G.players) if (angles[p.id]!=null && p.pose.neckYaw!=null) {
      const {aim,start}=angles[p.id];
      p.pose.neckYaw=p.pose.shotLook ?? neckAngle(p,aim,start,dt);
    }
    if (T.lastPass && T.lastPass.to === current) A.playmakerShot(T.lastPass, inputTime);
    T.manager?.rotation?.tick(dt);
    T.jump?.settle(dt);
    let airReleased = false;
    if (G.phase === 'live') {
      if (T.dish && (T.dish.action !== T.dish.from.action || holder() !== T.dish.from)) {
        PH.AirPass.cancel(T.dish.from); T.dish = null;
      }
      for (const p of G.players) {
        if (p.action?.type !== 'airPass') continue;
        PH.AirPass.step(p, dt, (action, origin) => {
          const dish = T.dish;
          if (!dish || dish.action !== action || holder() !== p) return;
          T.dish = null;
          Object.assign(G.ball, origin);
          airReleased = launchPass(p, dish.to, dish.kind, dish.pocket, dish, null, null, dish.delivery);
          if (airReleased && dish.record) PH.TAPE?.pass?.(G, p, dish.to, dish.kind, dish.record.via, dish.record);
        }, canRecoverDish, T.clock ? G.shotClock : Infinity);
        if (T.dish?.from === p && p.action !== T.dish.action) T.dish = null;   // 硬直、接球人离场等中断
        if (T.dish?.from === p && G.ball.state !== 'held') T.dish = null;     // 抛成活球没有接球人，不登记成传球
      }
    } else clearDishes();
    A.trackReplay();
    if (G.replay) {
      if (G.replay.q.shortBeat) G.phaseT -= dt;
      return;
    }
    if (G.phase === 'check' || G.phase === 'dead') {
      G.phaseT -= dt;
      if (G.phase === 'check' ? A.checkStep(dt) : G.phaseT <= 0) {
        if (G.phase === 'check') {
          G.phase = 'live';
          T.brain?.receiveCheck(holder());
          // 第一传在途就会用到两翼的跟踪点，等接稳才更新会先追向上一攻的底角。
          // 原版持球领防仍由 game.js 起步，大脑领防沿用洗球结束时的观察。
          for (const [d, mark] of T.marks) {
            if (!T.brain && mark.hasBall) continue;
            d.ai.hx = mark.x; d.ai.hy = mark.y;
            d.ai.rx = d.ai.stealPlan = null;
          }
        } else if (G.winner >= 0) { G.phase = 'over'; G.phaseT = 0; A.sfx('win'); }
        else check(T.next);
      }
      return;
    }
    if (G.phase === 'over') G.phaseT += dt;
    if (G.phase !== 'live') return;
    if (!airReleased) passStep(dt);   // 离手这一帧的球心就在手上，下帧才走弹道
    if (T.pass?.oop) updateAlleyCue(T.pass);   // 画面显示刚走完的弹道进度，正好对应下一次输入判定。
    catchHands(dt);
    const ballCarrier = holder();
    if (T.lastPass && ballCarrier === T.lastPass.to) astMark(T.lastPass, ballCarrier, dt);
    // 被撞开 / 硬直中的持球人和电脑持球人停在线内：不是自己走出去的不吹踩线
    if (ballCarrier && !shooting(ballCarrier) && (ballCarrier.ctrl === 'cpu' || ballCarrier.stun)) {
      const c = ballCarrier, x = clamp(c.x, -7.4, 7.4), y = clamp(c.y, 0.1, 13.9);
      if (x !== c.x) { c.x = x; c.vx = 0; }
      if (y !== c.y) { c.y = y; c.vy = 0; }
    }
    if (ballCarrier && !shooting(ballCarrier)) {
      if (A.outsideCourt(ballCarrier)) { lost(ballCarrier, '踩线出界'); return; }
      if (G.needClear && arc(ballCarrier.x, ballCarrier.y)) { G.needClear = false; G.illId = -1; G.clearOk = G.time; A.float('可以进攻', ballCarrier, '#7dff8a', 1); }
    }
    if (T.clock) {
      const s0 = G.shotClock; G.shotClock = Math.max(0, s0 - dt);
      const b = G.ball, rebounding = b.state === 'loose' && b.wasShot;
      if (b.state !== 'shot' && !rebounding) {
        if (!G.shotClock) lost(ballCarrier || T.missedPass || G.players[b.lastTouch], T.manager ? '进攻超时' : T.clock + ' 秒违例', null, 'buzzer');
        else A.clockCue(s0, G.shotClock);
      }
    }
  }
  function rearm() {
    if (T.jump?.active()) T.jump.rearm();
    T.acquired = G.time; T.nextPass = G.time + 1.4; T.passQueue = null; T.request = null; T.prev = {}; T.screenPrev = {}; T.k3 = {}; T.handoff = T.manualRoll = null; }
  // 调试用：本回合各人抽到的模式和概率（正常比赛不显示）
  const modes = () => G.players.filter((p) => p.m3).map((p) => ({ p, name: p.arch.name, m: p.m3.m, label: M_NAME[p.m3.m], on: p.m3.on, P: p.m3.P }));
  PH.T3 = { T, signaturePassReady, badges, start, stop, tick, holder, passMates, switchDefense, matchup, autoMatchups, refreshManagerOffense, refreshManagerDefense, cardOpponent, position, rearm, modes, pickAskFor, teamAskFor, defCallFor, clearCueFor, passPoint, M_NAME, ON_M, OFF_M, _qa: { setMode } };
})();
