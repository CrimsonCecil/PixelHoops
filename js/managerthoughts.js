// PIXEL HOOPS - 经理人头顶短词。只读当下已经选中的意图和动作，不再选招或预判结果。
(function () {
  const PH = window.PH;
  const MOVES = {
    uu: '上下步', jab: '试探', jabgo: '突破', stepback: '后撤', spin: '转身',
    postspin: '转身', postdrop: '转身', postface: '面框', postshim: '晃肩', hesi: '试探'
  };
  // 已经起招才区分具体动作。候选中的后撤、假投和跳投仍然可能被防守改写。
  const HANDLES = { cross: '变向', behind: '背后', legs: '胯下', inout: '内外晃' };
  const FINISHES = { hop: '跳步', euro: '欧洲步', reverse: '反篮', spin: '转身', floater: '抛投', power: '强起', back: '背筐' };
  const SHOTS = { drift: '漂移投', stepback: '后撤投', pullup: '急停投' };
  const ROUTES = {
    cross: '换侧', relocate: '换位', outlet: '接应', pocket: '找中投',
    offer: '手递手', take: '手递手', handoff: '手递手', showPick: '借挡', turn: '借挡', wide: '绕挡',
    ballScreen: '掩护', offScreen: '掩护', roll: '顺下', pop: '外弹', short: '短接应', relief: '接应', cut: '空切',
    seal: '要位', curl: '绕切', corner: '拉开', wing: '拉开', slot: '拉开', reset: '退运', circle: '护球'
  };
  const DEFENSE = { cut: '防切', shooter: '盯射手', tag: '协防', front: '绕前', track: '跟防' };
  const ROLES = { lone: '单打', org: '组织', pnr: '挡拆', three: '找三分', rim: '突破', post: '背打',
    spot: '拉开', move: '跑位', cut: '空切', screen: '掩护', seal: '要位' };

  function defense(p, T) {
    if (T.dbl?.p === p) return '包夹';
    if (T.swap?.a === p || T.swap?.b === p) return '换防';
    if (T.show?.d === p) return T.show.swap ? '换防' : '延误';
    if (T.show?.swap && T.show.original === p) return '换防';
    if (T.cover?.helper === p) return '补防';
    if (T.cover?.next === p) return '轮转';
    if (T.pass && T.pass.to === p.opp) return '扑防';
    if (p.opp?.hasBall) return '领防';
    // 临时换防和补防会覆盖原分工。只展示仍然有效的防守任务。
    const order = T.brain?.coverage?.orders[p.id];
    if (order && !T.cover && !T.show && order.mark === p.opp?.id) return DEFENSE[order.kind] || '盯人';
    return '盯人';
  }

  function offense(p, T, now) {
    const c = T.brain?.last?.[p.id], pick = T.pick;
    if (!p.hasBall && (p.screen3 || c?.kind === 'screen')) return '掩护';
    if (p.hasBall) {
      if (c?.kind === 'pass') return c.exchange ? '手递手' : '传球';
      if (c?.kind === 'shot') return '投篮';
      if (c?.kind === 'finish') return '攻筐';
      if (c?.kind === 'fake') return '假投';
      if (c?.route === 'pumpRead') return '等下落';
      if (c?.kind === 'upstep') return '上下步';
      if (p.dribDead || p.uuShot) return '护球';
      if (p.post) return '背打';
      if (T.handoff?.h === p) return '手递手';
      if (c?.kind === 'wait') return '观察';
      if (c?.route && ROUTES[c.route]) return ROUTES[c.route];
      if (pick?.h === p && pick.phase !== 'roll') return '借挡';
      if (c?.kind === 'handle') return '单打';
      if (c?.kind === 'move') {
        const plan = (p.tm ? T.manager.foe : T.manager)?.plan;
        if (plan?.attack === 'iso' && (plan.core < 0 || plan.core === p.id % 3)) return '单打';
        return c.sprint ? '突破' : '试探';
      }
    } else {
      if (T.handoff?.to === p) return '手递手';
      if (c?.kind === 'wait') return ROUTES[c.route] || '等球';
      if (c?.route && ROUTES[c.route]) return ROUTES[c.route];
      if (pick?.s === p) return pick.phase === 'roll' ? (pick.pop ? '外弹' : '顺下') : '掩护';
      if (p.cutUntil > now) return '空切';
    }
    // 原版没有逐帧决策表，只取该回合实际分配的打法。
    if (!T.brain && p.m3 && p.m3.on === p.hasBall && ROLES[p.m3.m]) return ROLES[p.m3.m];
    return p.hasBall ? '观察' : '跑位';
  }

  function intent(p, G, T) {
    const a = p.action, pass = T.pass, board = T.board;
    if (p.stun > 0) return '受阻';
    if (a?.type === 'dive') return '扑球';
    if (a?.type === 'steal') return a.cutSpeed ? '切球' : '抢断';
    if (a?.type === 'block' && !p.hasBall) return a.reb ? '抢板' : '封盖';
    if (pass?.from === p) return pass.route?.handoff ? '手递手' : pass.oop ? '传空接' : '传球';
    if (pass?.to === p) return pass.oop ? '空接' : '接球';
    if (T.brain && !a && p.hasBall && p.gather && p.pose?.showBall?.w>.25 && !p.pose.passHands) return '假传';
    if (T.brain && a?.kind==='jab' && a.type==='move') return '试探步';
    if (a?.type === 'airPass') return '传球';
    if (a?.stepScoop) return '挑篮';
    if (a?.type === 'layup') return (T.brain && FINISHES[a.v]) || '上篮';
    if (a?.type === 'dunk') return '扣篮';
    if (a?.type === 'fake') return a.stepFake ? '虚步' : '假投';
    if (a?.type === 'shot') {
      if (!a.jumped && !a.released) return '起手';
      if (T.brain) return SHOTS[a.v] || (a.catchShot ? '接投' : '投篮');
      return '投篮';
    }
    if (T.brain && a?.type === 'move' && a.mv === 'hang') return a.dragStep ? '拖拽步' : '悬停';
    if (a?.type === 'move') return MOVES[a.kind] || (T.brain && HANDLES[a.kind]) || '单打';
    if (board && !p.hasBall) {
      if (p === board.attack || p === board.defend || board.follow?.includes(p)) return '抢板';
      if (p === board.seal?.p || p.box) return '卡位';
      return p.tm === G.off ? '拉开' : '盯人';
    }
    if (G.ball.state === 'loose') return '抢球';
    if (p.tm !== G.off) return defense(p, T);
    if (G.needClear) return p.hasBall ? '清球' : '接应';
    return offense(p, T, G.time);
  }

  // 连续跑位时，观察、等球等意图可能只闪过一帧。只在同一人、同一攻防角色内消抖。
  // 传接球、补防、出手等明确动作立即显示，换人和易边不继承旧字。
  const quiet = new Set(['观察', '等球', '拉开', '跑位', '跟防', '盯人', '盯射手', '防切', '试探', '突破']);
  const recent = new WeakMap();
  function label(p, G, T) {
    const word = intent(p, G, T), now = G.time, old = recent.get(p);
    if (!quiet.has(word)) {
      recent.delete(p);
      return word;
    }
    if (!old || old.off !== G.off || old.held !== p.hasBall || now < old.at || now - old.at > .2) {
      recent.set(p, { off: G.off, held: p.hasBall, at: now, shown: word, next: word, since: now });
      return word;
    }
    old.at = now;
    if (word !== old.next) { old.next = word; old.since = now; }
    if (now - old.since >= .1) old.shown = word;
    return old.shown;
  }

  // 同一屏幕坐标系下避开头、球、脚标和投篮反馈。先试正上方，拥挤时向两侧错开。
  const boxH = 12, tipH = 2, stride = boxH + tipH + 1;
  function position(cx, top, w, busy, W, H) {
    // 首选最靠近本人的空位，人物重叠时沿旁边的标签边缘排开。
    let best, cost = Infinity;
    for (const dy of [0, -7, 7, -stride, boxH + 1, -23, 20, 26, 33]) {
      const y = top + dy;
      if (y < 1 || y + stride > H || Math.abs(dy) >= cost) continue;
      const side = dy > boxH, margin = w + 1 + (side ? tipH : 0);
      const row = busy.filter(r => y + stride > r.y0 && y - 1 < r.y1);
      const xs = [Math.max(margin, Math.min(W - margin, cx))];
      if (side) xs.push(cx - w - 10, cx + w + 10);
      for (const r of row) xs.push(Math.floor(r.x0 - margin), Math.ceil(r.x1 + margin));
      for (const x of xs) {
        const delta = Math.abs(x - cx);
        const distance = Math.abs(dy) * 1.35 + delta + (dy > 0 ? 6 : 0);
        // 信息卡占满头顶时才改放肩侧，不能压在球员正中。
        if (side && delta < w + 5) continue;
        if (distance >= cost || delta > w + 21 || x < margin || x > W - margin) continue;
        if (row.some(r => x + margin > r.x0 && x - margin < r.x1)) continue;
        best = { x, y, side };
        cost = distance;
      }
    }
    return best;
  }

  function draw(G, T, busy) {
    if (!T.manager || G.ball.dead || T.jump?.active()) return;
    const R = PH.render, ctx = R.getCtx(), { W, H } = R;
    function reserve(q, r) {
      busy.push({ x0: q.x - r, x1: q.x + r, y0: q.y - r, y1: q.y + r });
    }
    reserve(R.proj(R.HOOP.x, R.HOOP.y, R.HOOP.z), 10);
    const b = G.ball, ball = R.proj(b.x, b.y, b.z);
    reserve(ball, Math.max(4, ball.s * R.BALL_R + 2));
    const visible = G.players.filter(p => !p.off && !p.dummy && p.headScreen?.d > 1);
    for (const p of visible) {
      const h = p.headScreen;
      reserve(h, Math.max(5, h.s * .32));
      if (p.action?.meter) {
        const x = h.x + h.s * .42 + 3, height = Math.min(44, Math.max(24, h.s * .75));
        busy.push({ x0: x - 2, x1: x + 7, y0: h.y - height * .55 - 2, y1: h.y + height * .45 + 2 });
      }
    }
    ctx.save();
    // 标签宽高取原来的 75%，用原生 10px 字形和更窄的留白，避免缩放像素字造成笔画模糊。
    ctx.font = "10px 'Fusion Pixel 10px Proportional SC', 'Fusion Pixel 12px Proportional SC', monospace";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of visible) {
      const h = p.headScreen;
      if (h.x < 0 || h.x > W || h.y < 0 || h.y > H) continue;
      const text = label(p, G, T);
      if (G.floats.some(f => f.shot && f.pid === p.id && f.text === text)) continue;
      const width = Math.max(9 * text.length + 6, Math.ceil(ctx.measureText(text).width) + 3);
      const w = Math.ceil(width / 2);
      const cx = Math.round(h.x), top = Math.round(h.y - Math.max(7, h.s * .42)) - stride;
      const spot = position(cx, top, w, busy, W, H);
      if (!spot) continue;
      const { x, y, side } = spot;
      const left = x - w, right = left + width;
      busy.push({ x0: left - (side && cx < x ? tipH : 0), x1: right + (side && cx > x ? tipH : 0),
        y0: y, y1: y + boxH + (side ? 0 : tipH) });
      const ink = p.tm === G.off ? '#ffda70' : '#86e2ff';
      ctx.fillStyle = '#0b1027eb';
      ctx.fillRect(left, y + 1, width, boxH - 2);
      ctx.fillRect(left + 1, y, width - 2, boxH);
      ctx.fillStyle = ink;
      if (side) {
        const toRight = cx > x;
        for (let i = 0; i < tipH; i++) ctx.fillRect(toRight ? right + i : left - 1 - i, y + 4 + i, 1, 3 - 2 * i);
      } else {
        const tip = Math.max(left + 3, Math.min(right - 3, cx));
        for (let i = 0; i < tipH; i++) ctx.fillRect(tip - 1 + i, y + boxH + i, 3 - 2 * i, 1);
      }
      ctx.fillText(text, x, y + 7);
    }
    ctx.restore();
  }
  PH.managerThoughts = { draw, label };
})();
