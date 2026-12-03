// PIXEL HOOPS - 街区之王：五站赛程、三人阵容、真实技术统计与本机赛前存档
(function () {
  const PH = window.PH, KEY = 'ph_street_circuit_v1';
  const crews = [
    { name: '传切工坊', style: '东契奇持球，等阿德巴约顺下再喂球。', players: ['luka', 'bridges', 'bam'] },
    { name: '追风快线', style: '爱德华兹冲筐，哈特和莫布里跟进抢板。', players: ['edwards', 'hart', 'mobley'] },
    { name: '外线引力', style: '布克借掩护跳投，霍姆格伦拉开禁区。', players: ['booker', 'og', 'chet'] },
  ];
  const stages = [
    { name: '铁网街口', team: '街坊联队', court: 'street', rivals: ['trejones', 'dosunmu', 'capela'],
      style: '多孙姆喜欢往里冲，卡佩拉守在篮下。', tip: '先带走卡佩拉，再把球分给空位队友。',
      stamp: '穿针引线', challenge: '全队送出 1 次助攻', metric: 'assist', goal: 1, unit: '次助攻', target: 7, clock: 24, diff: 0 },
    { name: '彩绘广场', team: '底角电台', court: 'art', rivals: ['klay', 'drobinson', 'horford'],
      style: '克莱和邓·罗宾逊都能接球投，霍福德也能拉到外线。', tip: '别从底角去夹击。先封接球后的出手，再收篮板。',
      stamp: '静音电台', challenge: '让对手整场最多投进 1 记三分', metric: 'awayThree', ceiling: true, goal: 1, unit: '记对手三分', target: 9, clock: 24, diff: 0 },
    { name: '红砖仓库', team: '禁区重工', court: 'loft', rivals: ['white', 'zion', 'kessler'],
      style: '锡安冲前场板，凯斯勒等在篮下封盖。', tip: '用挡拆把大个子带出禁区；他不跟，就在外面投。',
      stamp: '拆墙高手', challenge: '全队投进 2 记三分', metric: 'three', goal: 2, unit: '记三分', target: 11, clock: 20, diff: 1 },
    { name: '日落天台', team: '日落掩护队', court: 'rooftop', rivals: ['nash', 'rip', 'ad'], opening: [8, 10],
      style: '纳什找顺下的浓眉，汉密尔顿在弱侧找中投。', tip: '落后两分仍有球权。先拿稳妥的两分，别把每球都当绝杀。',
      stamp: '逆风接力', challenge: '开球后我方至少 2 人得分', metric: 'scorers', goal: 2, unit: '人得分', target: 13, clock: 18, diff: 1 },
    { name: '冠军球馆', team: '王座三人组', court: 'arena', rivals: ['curry', 'lebron', 'shaq'],
      style: '贴库里会让出突破，收缩又会漏射手；奥尼尔守着篮筐。', tip: '用掩护找库里的对位；詹姆斯一补，立刻找他漏掉的人。',
      stamp: '三人成王', challenge: '我方三人全部得分', metric: 'scorers', goal: 3, unit: '人得分', target: 15, clock: 18, diff: 2 },
  ];
  // 赛程比分和回合长度用同一套调参台；球员强度来自阵容和引擎已有的难度，没有关卡命中加成。
  stages.forEach((s, i) => {
    if (!s.opening) s.opening = [0, 0];
    const rules = [['target', '目标分', '越大比赛通常越长，仍需领先两分', Math.max(...s.opening) + 2, 31],
      ['clock', '回合秒数', '越大每次进攻可用的时间越长', 12, 30]];
    for (const [field, label, note, min, max] of rules) {
      const v = s[field], k = 'circuit' + (i + 1) + (field === 'target' ? 'Pts' : 'Sec');
      PH.TUNE.reg([{ k, g: 'rules', cat: 'pace', sub: '时长与规则', gm: '3v3', label: s.name + ' ' + label, note, v, min, max, step: 1, mode: 'int', wide: false }]);
      Object.defineProperty(s, field, { get: () => Math.min(max, Math.max(min, PH.TUNE.get(k))), enumerable: true });
    }
  });

  const count = (x) => Number.isSafeInteger(x) && x >= 0;
  const validCrew = (x) => count(x) && x < crews.length;
  const validRecord = (r) => r && count(r.stage) && r.stage < stages.length && typeof r.win === 'boolean' &&
    typeof r.earned === 'boolean' && (!r.earned || r.win) && count(r.value) && Array.isArray(r.score) && r.score.length === 2 && r.score.every(count);
  const fresh = (crew = 0, best = null, titles = 0, revision = 0) => ({ version: 1, revision, crew, stage: 0, started: false, records: [], losses: stages.map(() => 0), last: null, best, titles });
  function valid(r) {
    return r && r.version === 1 && (r.revision == null || count(r.revision)) && validCrew(r.crew) && count(r.stage) && r.stage <= stages.length && typeof r.started === 'boolean' &&
      Array.isArray(r.records) && r.records.length === r.stage && r.records.every((v, i) => validRecord(v) && v.win && v.stage === i) &&
      Array.isArray(r.losses) && r.losses.length === stages.length && r.losses.every(count) && (r.last === null || validRecord(r.last)) &&
      (r.started || !r.stage && !r.last && !r.losses.some(Boolean)) && count(r.titles) && (r.best === null ||
      r.best && validCrew(r.best.crew) && count(r.best.seals) && r.best.seals <= stages.length && count(r.best.losses));
  }
  let run = fresh(), pending = null, persistent = true, snapshot = null;
  // 同一站可以在两窗打开。只有改阵、开新届或记成绩才更新存档；普通查看/续打不抢占球权。
  function sync() {
    let raw;
    try { raw = localStorage.getItem(KEY); } catch (err) { persistent = false; return false; }
    if (raw === snapshot) return false;
    snapshot = raw;
    let saved = null;
    try { saved = JSON.parse(raw); } catch (err) { /* 损坏的旧档不挡住开赛。 */ }
    run = valid(saved) ? saved : fresh();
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
  function selectCrew(i) {
    if (sync() || !validCrew(i) || run.started) return false;
    if (run.crew === i) return true;
    run.crew = i; return save();
  }
  function reset(i = run.crew) {
    if (sync() || !validCrew(i)) return false;
    pending = null; run = fresh(i, run.best, run.titles, run.revision || 0); return save();
  }
  function begin() {
    if (sync()) return null;
    const s = stages[run.stage];
    if (!s) return null;
    const target = s.target;
    if (!run.started) { run.started = true; if (!save()) return null; }
    pending = { stage: run.stage, target, snapshot, revision: run.revision || 0 };
    return { mode: 't3', slots: crews[run.crew].players.concat(s.rivals).map((arch, i) => ({ arch, role: i ? 'cpu' : 'human' })),
      clock: s.clock, target, diff: s.diff, court: s.court, opening: s.opening.slice() };
  }
  function valueFor(metric, rows) {
    const side = (metric === 'awayThree' ? rows.slice(3, 6) : rows.slice(0, 3));
    const stat = (p, k) => count(p && p[k]) ? p[k] : 0;
    return side.reduce((n, p) => n + (metric === 'assist' ? stat(p, 'ast') : metric === 'scorers' ? Number(stat(p, 'pts') > 0) : stat(p, 'tp')), 0);
  }
  function finish(winner, score, stats) {
    if (!pending || ![0, 1].includes(winner) || !Array.isArray(score) || score.length !== 2 ||
        !score.every(count) || score[winner] < pending.target || score[winner] - score[1 - winner] < 2 || !Array.isArray(stats) || stats.length !== 6) return null;
    sync();
    if (pending.snapshot !== snapshot || pending.revision !== (run.revision || 0) || pending.stage !== run.stage) { pending = null; return { conflict: true }; }
    const i = pending.stage, s = stages[i], win = winner === 0, value = valueFor(s.metric, stats);
    const result = { stage: i, win, score: score.slice(), earned: win && (s.ceiling ? value <= s.goal : value >= s.goal), value };
    pending = null; run.last = result;
    if (win) {
      run.records.push(result); run.stage++;
      if (run.stage === stages.length) {
        const seals = run.records.filter((r) => r.earned).length, losses = run.losses.reduce((a, b) => a + b, 0);
        run.titles++;
        if (!run.best || seals > run.best.seals || seals === run.best.seals && losses < run.best.losses) run.best = { crew: run.crew, seals, losses };
      }
    } else run.losses[i]++;
    return save() ? { ...result, score: result.score.slice() } : { conflict: true };
  }
  PH.circuit = { crews, stages, storageKey: KEY, sync, get, selectCrew, reset, begin, finish };
})();
