// PIXEL HOOPS - 街区之王：三席选秀、五站赛程与本机续关
(function () {
  const PH = window.PH, KEY = 'ph_street_circuit_v1';
  const LEGACY = [
    { name: '传切工坊', players: ['luka', 'bridges', 'bam'] },
    { name: '追风快线', players: ['edwards', 'hart', 'mobley'] },
    { name: '外线引力', players: ['booker', 'og', 'chet'] },
  ];
  const LEVEL = Object.freeze({ key: 'circuitOvr', min: 72, max: 94, base: 86 });
  const RULES = Object.freeze({ target: 21, clock: 24, lead: 2 }); // 普通 3V3 的默认赛制。
  const ROLES = [
    { name: '持球手', note: '发起进攻、组织传切', pos: /后卫/,
      stats: [['hnd', '控球'], ['pac', '传球'], ['three', '三分'], ['mid', '中投'], ['lay', '上篮'], ['spd', '速度'], ['def', '外防'], ['stl', '抢断']] },
    { name: '侧翼', note: '接球得分、追防补位', pos: /前锋|得分后卫|^后卫$/,
      stats: [['three', '三分'], ['mid', '中投'], ['lay', '上篮'], ['dunk', '跑扣'], ['def', '外防'], ['stl', '抢断'], ['spd', '速度'], ['hnd', '控球']] },
    { name: '内线', note: '挡拆顺下、护筐收板', pos: /中锋|大前锋/,
      stats: [['dunk', '跑扣'], ['sdunk', '站扣'], ['oreb', '前板'], ['dreb', '后板'], ['intD', '内防'], ['blk', '盖帽'], ['str', '力量'], ['three', '三分']] },
  ];
  const PACK = [-4, 0, 4]; // 三张卡有总评落差，也各有位置强项。
  const SLOTS = ROLES.length;
  const stages = [
    { name: '铁网街口', team: '街坊联队', court: 'street', rivals: ['trejones', 'dosunmu', 'capela'],
      style: '多孙姆喜欢往里冲，卡佩拉守在篮下。', tip: '先带走卡佩拉，再把球分给空位队友。', diff: 1 },
    { name: '彩绘广场', team: '底角电台', court: 'art', rivals: ['klay', 'drobinson', 'horford'],
      style: '克莱和邓·罗宾逊都能接球投，霍福德也能拉到外线。', tip: '别从底角去夹击。先封接球后的出手，再收篮板。', diff: 1 },
    { name: '红砖仓库', team: '禁区重工', court: 'loft', rivals: ['white', 'zion', 'kessler'],
      style: '锡安冲前场板，凯斯勒等在篮下封盖。', tip: '用挡拆把大个子带出禁区；他不跟，就在外面投。', diff: 1 },
    { name: '日落天台', team: '日落掩护队', court: 'rooftop', rivals: ['nash', 'rip', 'ad'],
      style: '纳什找顺下的浓眉，汉密尔顿在弱侧找中投。', tip: '挡拆时留人守顺下，别从弱侧放掉中投手。', diff: 1 },
    { name: '冠军球馆', team: '王座三人组', court: 'arena', rivals: ['curry', 'lebron', 'shaq'],
      style: '贴库里会让出突破，收缩又会漏射手；奥尼尔守着篮筐。', tip: '用掩护找库里的对位；詹姆斯一补，立刻找他漏掉的人。', diff: 2 },
  ];
  // 其他档位就近换同类型球员，保留每站的首发风格和对手强度梯度。
  const RIVAL_STYLE = [
    [[0, 'hnd', 'spd'], [0, 'lay', 'spd'], [2, 'dreb', 'blk']],
    [[1, 'three', 'def'], [1, 'three', 'mid'], [2, 'three', 'dreb']],
    [[0, 'def', 'three'], [2, 'dunk', 'oreb'], [2, 'blk', 'dreb']],
    [[0, 'hnd', 'three'], [1, 'mid', 'spd'], [2, 'dunk', 'blk']],
    [[0, 'three', 'hnd'], [1, 'lay', 'hnd'], [2, 'str', 'post']],
  ];
  const ALT_SCOUT = [
    '对手持球人喜欢往里冲，内线会守在篮下。', '两名外线能接球投，内线也会往外弹。',
    '对手会冲抢前场板，护筐人留在篮下等封盖。', '盯住对手的挡拆顺下，还要照看弱侧的中投。',
    '对手兼具外线火力、持球突破和内线体型。',
  ];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  PH.TUNE.reg([{ k: LEVEL.key, g: 'rules', cat: 'pace', sub: '街区之王', gm: '3v3', label: '街区之王 球员水平',
    note: '越大抽到的球员总评越高，五站对手也会变强；首次开包后锁定本届档位', v: LEVEL.base,
    min: LEVEL.min, max: LEVEL.max, wide: false, step: 1, mode: 'int' }]);
  // 保留旧配置的键和显示名；各站开球统一使用普通 3V3 的规则。
  const oldRules = [[7, 24], [9, 24], [11, 20], [13, 18], [15, 18]];
  PH.TUNE.reg(stages.flatMap((s, i) => [
    ['Pts', '目标分', oldRules[i][0], i === 3 ? 12 : 2, 31],
    ['Sec', '回合秒数', oldRules[i][1], 12, 30],
  ].map(([key, label, v, min, max]) => ({
    k: 'circuit' + (i + 1) + key, g: 'rules', cat: 'pace', sub: '时长与规则', gm: '3v3', label: s.name + ' ' + label,
    note: '当前版本未使用，改了无效果', v, min, max, step: 1, mode: 'int', wide: false,
  }))));

  const arch = (k) => PH.game?.ARCH[k];
  // 选秀、动态对手和热身共享同一份位置候选表，普通历史球员仅参与自由选人。
  const pools = ROLES.map(role => PH.game.ROSTER.filter(k => {
    const a = arch(k);
    return (!a.historical || a.legend) && role.pos.test(a.pos);
  }));
  const pool = i => pools[i];
  let setupLevel = null; // 选秀页只调整本届；调参台的配置仍是下次默认。
  const level = (r) => r?.level ?? setupLevel ?? clamp(Math.round(PH.TUNE.get(LEVEL.key)), LEVEL.min, LEVEL.max);
  const star = (k, f) => arch(k)[f] ?? 0.5;
  const rivalCache = new Map();
  function rivals(n) {
    if (n === LEVEL.base) return stages.map((s) => s.rivals.slice());
    if (!rivalCache.has(n)) {
      const used = new Set();
      const table = [];
      for (const [i, s] of stages.entries()) {
        const row = [];
        const total = keys => keys.reduce((sum, k) => sum + arch(k).ovr, 0);
        for (const [j, a] of s.rivals.entries()) {
          const [role, ...traits] = RIVAL_STYLE[i][j], target = arch(a).ovr + n - LEVEL.base;
          const rating = (k) => Math.abs(arch(k).ovr - target) + traits.reduce((e, f) => {
            // 同总评时偏向这站战术用得到的能力，同时优先保留原本的球员特点。
            return e + 2 * Math.abs(star(a, f) - star(k, f)) - 2 * star(k, f);
          }, k === a ? -0.5 : 0);
          const available = pool(role).filter(k => !used.has(k));
          // 低档位会有很多同分球员。最后一席优先挑能让下一站略强的同位置人选。
          const floor = i && j === SLOTS - 1 ? total(table[i - 1]) - total(row) : -Infinity;
          const stronger = available.filter(k => arch(k).ovr > floor);
          const k = (stronger.length ? stronger : available).reduce((best, k) => !best || rating(k) < rating(best) ? k : best, null);
          used.add(k); row.push(k);
        }
        table.push(row);
      }
      rivalCache.set(n, table);
    }
    return rivalCache.get(n).map((row) => row.slice());
  }
  const matchRivals = (r, i) => (r.rivals || rivals(level(r)))[i].slice();
  function scout(r, i) {
    const s = stages[i], players = matchRivals(r, i), original = players.every((k, j) => k === s.rivals[j]);
    return { ...s, rivals: players, style: original ? s.style : ALT_SCOUT[i],
      tip: original ? s.tip : ['先把护筐人带出禁区，再给空位传球。', s.tip, s.tip, s.tip, '用掩护牵出第二个人，一出现夹击就转移球。'][i] };
  }
  function deal(i, n, excluded) {
    const available = pool(i).filter((k) => !excluded.has(k));
    return PACK.map((off) => {
      const want = n + off, delta = (k) => Math.abs(arch(k).ovr - want);
      const near = Math.min(...available.map(delta));
      const shortlist = available.filter((k) => delta(k) <= near + 1);
      const k = shortlist[Math.floor(Math.random() * shortlist.length)];
      available.splice(available.indexOf(k), 1);
      return k;
    }).sort((a, b) => arch(b).ovr - arch(a).ovr);
  }
  const team = (r) => ({
    name: r.legacy == null ? '街区选秀队' : LEGACY[r.legacy].name,
    players: r.picks.slice(),
  });
  function warmup(r, i) {
    const away = matchRivals(r, i), used = new Set([...(r.rivals || rivals(level(r))).flat(), ...r.picks.filter(Boolean)]);
    const home = r.picks.map((k, j) => {
      if (k) return k;
      const choice = pool(j).filter((v) => !used.has(v)).reduce((a, b) =>
        !a || Math.abs(arch(b).ovr - level(r)) < Math.abs(arch(a).ovr - level(r)) ? b : a, null);
      used.add(choice); return choice;
    });
    return { home, away };
  }

  const count = (x) => Number.isSafeInteger(x) && x >= 0;
  const validSlot = (i) => count(i) && i < SLOTS;
  const validCrew = (x) => count(x) && x < LEGACY.length;
  const validRecord = (r) => r && count(r.stage) && r.stage < stages.length && typeof r.win === 'boolean' &&
    Array.isArray(r.score) && r.score.length === 2 && r.score.every(count);
  const TOTAL_FIELDS = ['pts', 'reb', 'oreb', 'ast', 'fg', 'fga', 'tp', 'tpa', 'ftm', 'fta', 'stl', 'blk', 'tov', 'pf', 'alley', 'alleyFga'];
  const emptyTotals = () => ({ games: 0, stats: {} });
  const gamesPlayed = (r) => r.stage + r.losses.reduce((a, b) => a + b, 0);
  const validStatLine = (p) => !!p && typeof p === 'object' && TOTAL_FIELDS.every(k => p[k] == null || count(p[k]));
  const sumStats = (rows) => Object.fromEntries(TOTAL_FIELDS.map(k => [k, rows.reduce((n, p) => n + (p[k] ?? 0), 0)]));
  const fresh = (best = null, titles = 0, revision = 0) => ({ version: 2, revision, stage: 0, started: false,
    level: null, picks: ROLES.map(() => null), packs: ROLES.map(() => null), rivals: null, legacy: null,
    records: [], losses: stages.map(() => 0), last: null, best, titles, teamTotals: emptyTotals() });
  function validProgress(r) {
    return r && (r.revision == null || count(r.revision)) && count(r.stage) && r.stage <= stages.length && typeof r.started === 'boolean' &&
      Array.isArray(r.records) && r.records.length === r.stage && r.records.every((v, i) => validRecord(v) && v.win && v.stage === i) &&
      Array.isArray(r.losses) && r.losses.length === stages.length && r.losses.every(count) && (r.last === null || validRecord(r.last)) &&
      (r.started || !r.stage && !r.last && !r.losses.some(Boolean)) && count(r.titles) && (r.best === null || r.best && count(r.best.losses));
  }
  const nextSeat = (r) => r.picks.findIndex((k) => !k);
  const complete = (r) => nextSeat(r) === -1;
  const coins = (r) => r.packs.filter((p) => !p).length * Number(r.legacy == null);
  const unique = (a) => new Set(a).size === a.length;
  function restoreTotals(r) {
    const tracked = (t) => r.started && count(t?.games) && t.games > 0 && t.games <= gamesPlayed(r);
    const t = r.teamTotals;
    if (tracked(t) && validStatLine(t.stats)) return { games: t.games, stats: sumStats([t.stats]) };
    // 把预览版的同队球员小计合并成球队数据；更老的存档仅保留赛程和战绩。
    const preview = r.playerTotals, rows = r.picks.map(k => preview?.players?.[k]);
    if (tracked(preview) && rows.every(validStatLine)) return { games: preview.games, stats: sumStats(rows) };
    return emptyTotals();
  }
  function restore(r) {
    if (!validProgress(r)) return null;
    if (r.version === 1) {
      if (!validCrew(r.crew) || r.best && !validCrew(r.best.crew)) return null;
      const best = r.best && { ...LEGACY[r.best.crew], seals: r.best.seals, losses: r.best.losses };
      const next = fresh(best, r.titles, r.revision || 0);
      if (r.started) Object.assign(next, { started: true, level: LEVEL.base, legacy: r.crew, picks: LEGACY[r.crew].players.slice(),
        rivals: rivals(LEVEL.base), stage: r.stage, records: r.records, losses: r.losses, last: r.last });
      return next;
    }
    if (r.version !== 2 || !Array.isArray(r.picks) || r.picks.length !== SLOTS || !Array.isArray(r.packs) || r.packs.length !== SLOTS ||
        !r.picks.every((k) => k === null || typeof k === 'string' && arch(k)) || r.started && !complete(r)) return null;
    if (r.level === null) return !r.rivals && r.legacy === null && !r.started && !r.picks.some(Boolean) && r.packs.every((p) => p === null) ? r : null;
    if (!count(r.level) || r.level < LEVEL.min || r.level > LEVEL.max || !Array.isArray(r.rivals) || r.rivals.length !== stages.length ||
        !r.rivals.every((row) => Array.isArray(row) && row.length === SLOTS && row.every((k) => typeof k === 'string' && arch(k)))) return null;
    const away = r.rivals.flat();
    if (r.legacy !== null) return validCrew(r.legacy) && r.started && r.packs.every((p) => p === null) &&
      r.picks.every((k, i) => k === LEGACY[r.legacy].players[i]) && unique(away.concat(r.picks)) ? r : null;
    const validPacks = r.packs.every((p, i) => p === null ? r.picks[i] === null :
      Array.isArray(p) && (p.length === PACK.length || p.length === 5) && p.every((k) => typeof k === 'string' && arch(k)) &&
      (r.picks[i] === null || p.includes(r.picks[i])));
    if (!validPacks || !unique(away.concat(r.packs.flat().filter(Boolean)))) return null;
    // 早期试玩的五张卡收为三张，保留已签球员和原卡包，不重抽、不重复扣费。
    r.packs = r.packs.map((p, i) => {
      if (p?.length !== 5) return p;
      const pick = r.picks[i];
      return [p[0], pick && pick !== p[0] && pick !== p[4] ? pick : p[2], p[4]];
    });
    return r;
  }
  let run = fresh(), pending = null, persistent = true, snapshot = null;
  // 同一站可以在两窗打开。只有改阵、开新届或记成绩才更新存档；普通查看/续打不抢占球权。
  function sync() {
    let raw;
    try { raw = localStorage.getItem(KEY); } catch (err) { persistent = false; return false; }
    if (raw === snapshot) return false;
    snapshot = raw; setupLevel = null;
    let saved = null;
    try { saved = JSON.parse(raw); } catch (err) { /* 损坏的旧档不挡住开赛。 */ }
    run = restore(saved) || fresh();
    run.teamTotals = restoreTotals(run);
    delete run.playerTotals;
    return true;
  }
  sync();
  function save() {
    if (sync()) return false;
    run.revision = (run.revision || 0) + 1;
    const raw = JSON.stringify(run);
    try { localStorage.setItem(KEY, raw); snapshot = raw; persistent = true; } catch (err) { persistent = false; }
    return true; // 禁用本地存储时，进度仍在当前页面有效。
  }
  function get() { return { ...JSON.parse(JSON.stringify(run)), persistent }; }
  function setLevel(n) {
    if (run.level != null || !Number.isFinite(n)) return false;
    setupLevel = clamp(Math.round(n), LEVEL.min, LEVEL.max); return true;
  }
  function openPack(i) {
    if (sync() || !validSlot(i) || run.started || i !== nextSeat(run)) return false;
    if (run.packs[i]) return true;
    if (run.level == null) { run.level = level(); run.rivals = rivals(run.level); }
    const excluded = new Set([...run.rivals.flat(), ...run.packs.flat().filter(Boolean)]);
    run.packs[i] = deal(i, run.level, excluded);
    return save();
  }
  function pick(i, k) {
    if (sync() || !validSlot(i) || run.started || i !== nextSeat(run) || !run.packs[i]?.includes(k)) return false;
    run.picks[i] = k; return save();
  }
  function reset() {
    if (sync()) return false;
    setupLevel = null; pending = null; run = fresh(run.best, run.titles, run.revision || 0); return save();
  }
  function begin(slot = 0) {
    if (sync()) return null;
    const s = stages[run.stage];
    if (!s || !complete(run)) return null;
    if (!run.started) { run.started = true; if (!save()) return null; }
    pending = { stage: run.stage, snapshot, revision: run.revision || 0 };
    const local = validSlot(slot) ? slot : 0;
    return { mode: 't3', slots: run.picks.concat(matchRivals(run, run.stage)).map((arch, i) => ({ arch, role: i === local ? 'human' : 'cpu' })),
      clock: RULES.clock, target: RULES.target, diff: s.diff, court: s.court };
  }
  function addTotals(stats) {
    // 本届固定前三个席位为我方。直接合计原始计数，命中率用合计命中除以合计出手。
    const rows = Array.isArray(stats) ? stats.slice(0, SLOTS) : [];
    if (rows.length !== SLOTS || !run.picks.every((_, i) => validStatLine(rows[i]))) return;
    const t = run.teamTotals;
    run.teamTotals = { games: t.games + 1, stats: sumStats([t.stats, ...rows]) };
  }
  function finish(winner, score, stats) {
    if (!pending || ![0, 1].includes(winner) || !Array.isArray(score) || score.length !== 2 ||
        !score.every(count) || score[winner] < RULES.target || score[winner] - score[1 - winner] < RULES.lead) return null;
    sync();
    if (pending.snapshot !== snapshot || pending.revision !== (run.revision || 0) || pending.stage !== run.stage) { pending = null; return { conflict: true }; }
    const i = pending.stage, win = winner === 0, result = { stage: i, win, score: score.slice() };
    pending = null; run.last = result;
    if (win) {
      run.records.push(result); run.stage++;
      if (run.stage === stages.length) {
        const losses = run.losses.reduce((a, b) => a + b, 0);
        run.titles++;
        if (!run.best || losses < run.best.losses) run.best = { ...team(run), losses };
      }
    } else run.losses[i]++;
    addTotals(stats);
    return save() ? { ...result, score: result.score.slice() } : { conflict: true };
  }
  PH.circuit = { roles: ROLES, strength: LEVEL, rules: RULES, stages, storageKey: KEY, sync, get, level, setLevel, scout, warmup, team, coins, nextSeat, complete, openPack, pick, reset, begin, finish, gamesPlayed };
})();
