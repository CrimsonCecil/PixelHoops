// 街区经理人 · 霓虹联赛。只读球员库，独立存档。比赛只接收本机本场的战术对象。
(function () {
  const PH = window.PH, G = PH.game, key = 'ph_manager_v1';
  const stages = [
    { name:'巷口新秀', court:'street', keys:['dmitchell','hauser','missi'], tip:'豪瑟守在外线。贴住射手，小心米西顺下。' },
    { name:'天桥快车', court:'art', keys:['schroder','rui','claxton'], tip:'施罗德切入后会找队友。留一人护筐，别放空底角。' },
    { name:'霓虹射手', court:'loft', keys:['herro','mpj','turner'], tip:'特纳也能投三分。盯紧外线，逼他们持球进攻。' },
    { name:'禁区风暴', court:'rooftop', keys:['trae','zion','bwallace'], tip:'锡安冲击篮下，大本抢板。收缩时注意吹杨的远投。' },
    { name:'午夜王座', court:'arena', keys:['booker','kawhi','ad'], tip:'伦纳德和浓眉内外协防。用掩护创造错位，再找空位。' }
  ];
  const encore = { name:'传奇明星队', court:'arena', keys:['magicjohnson','jordan','shaq'], tip:'冠军表演赛 · 用最终阵容挑战传奇，重复挑战不再发卡。' };
  const positions = ['持球手','侧翼','内线'], tests = [/后卫/,/前锋|得分后卫/,/中锋|大前锋/];
  const average = team => team.length ? Math.round(team.reduce((v,k) => v + G.ARCH[k].ovr, 0) / team.length) : 0;
  const attack = {
    auto:['自由发挥','按球员特长寻找机会。'],
    pick:['挡拆','提前叫掩护，持球人借挡突破，掩护人顺下或外弹。'],
    iso:['拉开单打','队友让出突破路线，核心优先自己创造出手机会。'],
    paint:['主攻内线','大个子往低位要球，外线优先找篮下队友。'],
    cut:['传切','鼓励空手切入和传球，利用防守换位找空位。']
  };
  const defense = {
    auto:['均衡','根据对位和持球威胁决定补防距离。'],
    arc:['紧盯外线','弱侧贴近射手，减少收缩，篮下补防会更晚。'],
    rim:['保护禁区','弱侧提前收缩协防，可能让出外线空位。']
  };
  const initial = () => ({ core:-1, attack:'auto', defense:'auto' });
  const validPlan = p => p && Number.isInteger(p.core) && p.core >= -1 && p.core < 3 &&
    typeof p.attack === 'string' && typeof p.defense === 'string' &&
    Object.hasOwn(attack,p.attack) && Object.hasOwn(defense,p.defense);
  const opponent = r => stages[r.wins.length] || encore;
  function draw(r) {
    const win = r.wins.length, excluded = new Set([...r.team, ...stages.flatMap(o => o.keys), ...encore.keys]);
    // 首轮按位置选人。补强包覆盖三个位置，各自可以替换任意一人。
    const base = win ? [0,85,88,91,94,97][win] : 81;
    return [0,1,2].map(i => {
      const seat = win ? i : r.team.length;
      const pool = G.ROSTER.filter(k => !excluded.has(k) && tests[seat].test(G.ARCH[k].pos));
      const diff = k => Math.abs(G.ARCH[k].ovr - base);
      const min = Math.min(...pool.map(diff));
      const near = pool.filter(k => diff(k) <= min + (win ? 1 : 2));
      const k = near[Math.floor(Math.random() * near.length)];
      excluded.add(k);
      return k;
    });
  }
  function fresh() {
    const r = { team:[], pack:null, wins:[], losses:0, plan:initial(), last:null, exhibitions:0 };
    r.pack = draw(r);
    return r;
  }
  const trio = a => Array.isArray(a) && a.length <= 3 && a.every(k => G.ROSTER.includes(k)) && new Set(a).size === a.length;
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const validScore = score => Array.isArray(score) && score.length === 2 && score.every(count);
  function valid(r) {
    return r && trio(r.team) && validPlan(r.plan) && Array.isArray(r.wins) && r.wins.length <= stages.length &&
      count(r.losses) && count(r.exhibitions) &&
      r.wins.every(w => w && trio(w.team) && w.team.length === 3 && validScore(w.score)) &&
      (r.team.length === 3 || !r.wins.length && r.pack) &&
      (r.pack === null || trio(r.pack) && r.pack.length === 3 && r.pack.every(k => !r.team.includes(k)));
  }
  let run, raw, persistent = true, pending = null;
  function save() {
    const next = JSON.stringify(run);
    if (persistent) try { localStorage.setItem(key,next); } catch { persistent = false; }
    raw = next;
  }
  function sync() {
    if (!persistent && run) return false;
    let text;
    try { text = localStorage.getItem(key); } catch { persistent = false; if (run) return false; }
    if (run && text === raw) return false;
    let parsed;
    try { parsed = JSON.parse(text); } catch {}
    if (valid(parsed)) { run = parsed; raw = text; }
    else { run = fresh(); save(); }
    return true;
  }
  function choose(k, out = -1) {
    if (sync() || pending || !run.pack) return false;
    const draft = run.team.length < 3;
    if (k === null && !draft) run.pack = null;
    else {
      if (!run.pack.includes(k)) return false;
      if (draft) run.team.push(k);
      else {
        if (!Number.isInteger(out) || out < 0 || out > 2) return false;
        run.team[out] = k;
        if (run.plan.core === out) run.plan.core = -1;
      }
      run.pack = run.team.length === 3 ? null : draw(run);
    }
    save(); return true;
  }
  function reset() {
    if (sync() || pending) return false;
    run = fresh(); save(); return true;
  }
  function plan(next) {
    if (!validPlan(next) || sync() || run.pack || pending && pending.raw !== raw) return false;
    run.plan = { ...next }; save();
    if (pending) {
      if (pending.bench.plan.core !== next.core) pending.bench.starts = 0;
      pending.raw = raw; pending.bench.plan = run.plan;
    }
    return true;
  }
  function begin() {
    if (sync() || pending || run.pack || run.team.length !== 3) return null;
    const other = opponent(run);
    const config = { mode:'t3', slots:run.team.concat(other.keys).map(arch => ({ arch, role:'cpu' })),
      target:21, clock:24, diff:1, court:other.court };
    pending = { raw, bench:coach(run.plan) };
    return { config, bench:pending.bench, other };
  }
  function finish(winner, score) {
    if (!pending || ![0,1].includes(winner) || !validScore(score)) return null;
    const match = pending;
    pending = null;
    if (sync() || match.raw !== raw) return { conflict:true };
    const i = run.wins.length, exhibition = i === stages.length;
    const result = { win:winner === 0, score:[...score], team:[...run.team], i, exhibition };
    run.last = result;
    if (exhibition) run.exhibitions++;
    else if (result.win) {
      run.wins.push(result);
      run.pack = draw(run);
    } else run.losses++;
    save(); return result;
  }

  // 调整已有选择的权重。球员能力、命中判定、全局调参和对手决策不变。
  function coach(plan) {
    return {
      plan, starts:0,
      inbound(next) {
        const core = this.plan.core;
        if (core < 0) return next;
        // 每三次弧顶开球留一次给队友，核心仍可通过切入接球。
        return ++this.starts % 3 === 0 ? (core + (this.starts / 3 % 2 ? 1 : 2)) % 3 : core;
      },
      modes(p,on,w) {
        const {core,attack:a} = this.plan, lead = core < 0 || p.id === core;
        if (on) {
          if (!lead) w.org *= 2;
          if (a === 'pick') w.pnr *= 8;
          if (a === 'iso' && lead) w.lone *= 7;
          if (a === 'paint') { w.post *= 5; w.rim *= 2; w.three *= .55; }
          if (a === 'cut') w.org *= 5;
        } else {
          if (p.id === core) { w.cut *= 1.6; w.seal *= 2; w.move *= 1.6; }
          if (a === 'pick') w.screen *= 5;
          if (a === 'iso') { w.spot *= 4; w.screen *= .3; }
          if (a === 'paint') { w.seal *= 5; w.cut *= 1.5; }
          if (a === 'cut') { w.cut *= 5; w.move *= 2; }
        }
      },
      weigh(p,c) {
        const {core,attack:a} = this.plan;
        if (c.kind === 'pass') {
          if (c.to.id === core) c.value += .22;
          if (a === 'paint' && G.distHoop(c.to) < 4) c.value += .2;
          if (a === 'cut') c.value += .13;
        }
        if (c.kind === 'screen' && a === 'pick') c.value += .29;
        if (c.kind === 'shot' || c.kind === 'finish' || c.kind === 'postMix') {
          if (p.id === core) c.value += .12;
          if (a === 'paint' && G.distHoop(p) < 4) c.value += .14;
        }
      }
    };
  }
  PH.manager = { key, stages, positions, attack, defense, average, opponent, sync, choose, reset, plan, begin, finish,
    cancel() { pending = null; }, get persistent() { return persistent; }, get() { if (!run) sync(); return run; } };
})();
