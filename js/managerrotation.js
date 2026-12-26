// 经理人单场轮换。只挂在本地教练对象上，不改变普通 3V3 的比赛配置和存档。
(function (root) {
  const PH = root.PH = root.PH || {};
  const MIN_CAP = 50, RECOVERY = .4;
  function attach(bench, reserves = []) {
    const GM = PH.game, { G, t5:A } = GM;
    const initial = [...new Set(reserves)].filter(k => typeof k === 'string' && Object.hasOwn(GM.ARCH, k)).slice(0, 2);
    // 两队可能选到同名球员。场上的体力按球员对象存，只有本方替补按 key 索引。
    const levels = new Map(), resting = new Map();
    let players = null, pending = null, subs = initial.slice();
    const active = () => players && players === G.players && PH.T3.T.manager === bench && PH.T3.T.on;
    function start() {
      players = G.players;
      levels.clear(); resting.clear(); pending = null;
      for (const p of players) levels.set(p, 100);
      subs = initial.filter(k => !players.some(p => p.tm === 0 && p.arch.key === k));
      bench.starts = 0;
      bench.signature?.start();
    }
    function energy(key) {
      if (typeof key !== 'string') return levels.get(key) ?? 100;
      const p = resting.get(key)?.p || players?.find(p => p.arch.key === key);
      return levels.get(p) ?? 100;
    }
    function cap(p) {
      return MIN_CAP + (100 - MIN_CAP) * (levels.get(p) ?? 100) / 100;
    }
    function tick(dt) {
      if (!active() || !(dt > 0)) return;
      // 引擎在部分死球帧仍会恢复瞬时体力，此时只限上限，不计消耗和休息时间。
      if (G.phase !== 'live' || G.replay) {
        for (const p of players) p.stam = Math.min(p.stam, cap(p));
        return;
      }
      bench.signature?.tick(dt,levels);
      for (const p of players) {
        // 长期负荷只看比赛时间、跑动和持球/对抗，瞬时体力的回充和开球补给不会冲抵它。
        const work = .15 + .1 * Math.min(1, p.speed / 7) + (p.hasBall ? .06 : 0)
          + (p.action || p.post || p.box ? .07 : 0);
        const level = levels.get(p), rate = work * (p.tm===0 ? 1-(bench.signature?.info.saving || 0) : 1) * (1 + .55 * (.75 - (p.arch.sta ?? .75)));
        // 超长局进入低体力区后逐渐放缓，避免双方长时间同时空槽。
        levels.set(p, Math.max(0, level - rate * dt * Math.min(1, level / 30)));
        p.stam = Math.min(p.stam, cap(p));
      }
      for (const { p } of resting.values()) {
        levels.set(p, Math.min(100, levels.get(p) + RECOVERY * dt));
        p.stam = Math.min(cap(p), p.stam + 8 * dt);
        p.sk.cd = Math.max(0, p.sk.cd - dt);
        // 主宰按活球时长消耗，下场不能暂停增益。
        if (p.tkOn > 0) {
          const left = Math.max(0, p.tkOn - dt);
          p.tk *= left / p.tkOn; p.tkOn = left;
          if (!left && p.rBase) { p.r = p.rBase; p.rBase = null; }
        } else p.tk = Math.max(0, p.tk - .12 * dt);
      }
    }
    function request(slot, key) {
      if (!active() || G.phase === 'over' || G.winner >= 0) return false;
      if (key === null) {
        const kept = slot === null ? [] : pending?.filter(s => s.slot !== slot);
        pending = kept?.length ? kept : null;
        return true;
      }
      if (!Number.isInteger(slot) || slot < 0 || slot > 2 || !subs.includes(key)) return false;
      if (pending?.some(s => s.slot === slot || s.key === key)) return false;
      pending = [...(pending || []), { slot, key }];
      return true;
    }
    function replace({slot, key, i}) {
      const outgoing = players[slot], out = outgoing.arch.key, back = resting.get(key);
      const fresh = A.makePlayer(slot, key, 'cpu', GM.TEAMS[0]);
      const p = back?.p || fresh;
      if (back) {
        // 上次下场可能正处在失误、扣篮或倒地动作中。重置姿势和输入，保留个人技能、主宰与体力。
        Object.assign(p, { pose:fresh.pose, prev:fresh.prev, ai:fresh.ai, anim:'idle', animT:0, runPh:0,
          ghosts:[], ghT:0, sq:1, sqv:0, armS:null, armSv:null, grip:null, flash:0, gather:false,
          dribDead:false, gaUsed:false, cd:0, boost:0, combo:0 });
      } else {
        p.tm = 0; p.ring = false; p.tendency = A.passTend(p);
        levels.set(p, 100);
      }
      // 每个数组以当前场上位置为下标，下场时连同热区和对手学习记录一起移出。
      resting.set(out, { p:outgoing, stats:G.stats[slot], streak:G.streak[slot],
        scout:G.scout[slot], hz:G.hz[slot], learn:G.learn[slot] });
      resting.delete(key); subs[i] = out;
      outgoing.opp = null; outgoing.hasBall = false;
      p.id = slot; p.nextCut = G.time + 1 + slot;
      players[slot] = p;
      bench.signature?.enter(p);
      G.stats[slot] = back?.stats || { ...A.newStats(), ast:0 };
      G.streak[slot] = back?.streak || 0;
      G.scout[slot] = back?.scout || {};
      G.hz[slot] = back?.hz || {};
      if (back?.learn) G.learn[slot] = back.learn;
      else delete G.learn[slot];
      // 这些提示和镜头按场上位置追踪，避免把上一球的得分/徽章显示给刚上场的人。
      for (const list of ['spops','bpops','floats']) G[list] = G[list].filter(x => x.pid !== slot);
      if (G.lastShot?.who === slot) G.lastShot = null;
      if (G.fx.actionZoom) G.fx.actionZoom = G.fx.actionZoom.filter(x => x.id !== slot);
      return { slot, out, key };
    }
    function check() {
      if (!pending || !active() || G.winner >= 0) return null;
      // 同一次重新开球只处理一批。先在原名单上确认所有配对，再一起重建球衣和对位。
      const batch = pending.map(s => ({ ...s, i:subs.indexOf(s.key) }));
      pending = null;
      if (batch.some(s => s.i < 0 || players[s.slot]?.tm !== 0)) return null;
      const changes = batch.map(replace);
      const keys = changes.map(s => s.key);
      PH.audio?.warmPickVoices?.(keys);
      PH.audio?.warmOutcomeVoices?.(keys);
      // 旧回放帧保留了 col 引用，重新配色前隔离所有人的球衣。
      for (const on of players) on.col = { ...on.col };
      GM.applyTeamKits(players);
      const T = PH.T3.T;
      T.guardFrames.length = 0;
      T.board = null;
      return changes;
    }
    function extras() {
      return Array.from(resting, ([arch, row]) => ({arch, stats:row.stats}));
    }
    return bench.rotation = { start, tick, request, check, cap, energy, extras,
      get pending() { return pending; }, get reserves() { return subs; } };
  }
  PH.managerRotation = { attach };
})(typeof window !== 'undefined' ? window : globalThis);
