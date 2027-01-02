// 街区经理人 · 霓虹联赛。只读球员库，独立存档。比赛只接收本机本场的战术对象。
(function () {
  const PH = window.PH, G = PH.game, baseKey = 'ph_manager_v1';
  let key = baseKey;
  const maxLives = 3;
  const draftRating = 76, rewardRatings = [80,83,86,89,92];
  // 前两站按我方首发匹配，第三站起恢复原联赛强度，并给三个位置都设下限。
  const openingDiscount = [2,1]; // 匹配时电脑首发人均比我方低的总评分。
  const stageRatings = [draftRating,78,86,89,92];
  const ratingFloors = [0,0,80,83,86];
  const original = [
    { name:'巷口新秀', court:'street', keys:['dmitchell','hauser','missi'], tip:'豪瑟守在外线。贴住射手，小心米西顺下。' },
    { name:'天桥快车', court:'art', keys:['schroder','rui','claxton'], tip:'施罗德切入后会找队友。留一人护筐，别放空底角。' },
    { name:'霓虹射手', court:'loft', keys:['herro','mpj','turner'], tip:'特纳也能投三分。盯紧外线，逼他们持球进攻。' },
    { name:'禁区风暴', court:'rooftop', keys:['trae','zion','bwallace'], tip:'锡安冲击篮下，大本抢板。收缩时注意吹杨的远投。' },
    { name:'午夜王座', court:'arena', keys:['booker','kawhi','ad'], tip:'伦纳德和浓眉内外协防。用掩护创造错位，再找空位。' }
  ];
  const encore = { name:'传奇明星队', court:'arena', keys:['magicjohnson','jordan','shaq'], tip:'仅此一场，胜负不影响冠军战绩。' };
  const positions = ['持球手','侧翼','内线'], tests = [/后卫/,/前锋|得分后卫/,/中锋|大前锋/];
  // 只在发包时限制范围。保存过的阵容仍按完整球员库校验。
  const roster = new Set(G.ROSTER);
  // 每人一票。离队池不冒充现役，历史组包括原有传奇和普通历史代表卡。
  const candidates = tests.map(test => {
    const groups = [[], []];
    for (const k of roster) {
      const a = G.ARCH[k];
      if (test.test(a.pos) && a.team !== 'FA') groups[+(a.team === 'LEG')].push(k);
    }
    return groups;
  });
  const total = team => team.reduce((v,k) => v + G.ARCH[k].ovr, 0);
  const average = team => team.length ? Math.round(total(team) / team.length) : 0;
  // 预演与比赛共用阵容下标。优先发起人负责送球；均衡发起时三人都可成为低位目标。
  function paintTarget(team,core=-1) {
    let best=-1, score=-Infinity;
    team.forEach((key,i)=>{
      const r=G.ARCH[key];
      if (!r || i===core) return;
      const fit=.30*r.post+.22*r.str+.20*r.sdunk+.14*r.lay+.14*r.oreb+.35*(r.h-2);
      if (fit>score) { best=i; score=fit; }
    });
    return best;
  }
  const attack = {
    auto:['自由发挥','按球员特长寻找机会。'],
    pick:['挡拆','提前叫掩护，持球人借挡突破，掩护人顺下或外弹。'],
    iso:['拉开单打','队友让出突破路线，发起人优先自己创造出手机会。'],
    paint:['主攻内线','先找卡住身位的低位队友，绕前换角度，夹击分空位。'],
    cut:['传切','鼓励空手切入和传球，利用防守换位找空位。']
  };
  const defense = {
    auto:['均衡','根据对位和持球威胁决定补防距离。'],
    arc:['紧盯外线','弱侧贴近射手，减少收缩，篮下补防会更晚。'],
    rim:['保护禁区','弱侧提前收缩协防，可能让出外线空位。']
  };
  const initial = () => ({ core:-1, attack:'auto', defense:'auto', matchups:null, switchRule:'auto' });
  const validMarks = a => a == null || Array.isArray(a) && a.length === 3 && [0,1,2].every(i => a.includes(i));
  const validPlan = p => p && Number.isInteger(p.core) && p.core >= -1 && p.core < 3 &&
    typeof p.attack === 'string' && typeof p.defense === 'string' &&
    Object.hasOwn(attack,p.attack) && Object.hasOwn(defense,p.defense) && validMarks(p.matchups) &&
    (p.switchRule === undefined || ['auto','switch','stay'].includes(p.switchRule));
  const copyPlan = p => ({ core:p.core, attack:p.attack, defense:p.defense,
    matchups:p.matchups?.slice() || null, switchRule:p.switchRule || 'auto' });
  const identity = k => G.ARCH[k].baseKey || k;
  const club = k => G.ARCH[k].edition || G.ARCH[k].team;
  const franchise = k => PH.history.logo(club(k));
  const pick = pool => pool[Math.floor(Math.random()*pool.length)];
  const clubPools = new Map();
  // 只为抽到的队建轻量索引。赛季档案、徽章与动作包等到入选后再读。
  function poolsFor(team) {
    if (clubPools.has(team)) return clubPools.get(team);
    const H = PH.history, current = [], past = [];
    for (const key of G.ROSTER) {
      const a = G.ARCH[key];
      if (a.team === team) current.push({ key, id:key, ovr:a.ovr, pos:a.pos, year:0 });
    }
    for (const season of H.clubIds) {
      if (H.logo(season) !== team) continue;
      for (const row of PH.historyData.clubs[season]) {
        const info = H.editionPreview(G.ARCH,season,row,'ovr');
        past.push({ ...info, id:row[0], year:H.yearOf(season) });
      }
    }
    const pools = PH.circuit.roles.map(({pos}) => {
      const history = past.filter(p => pos.test(p.pos));
      return { current:current.filter(p => pos.test(p.pos)), past:history, minPast:Math.min(...history.map(p=>p.ovr)) };
    });
    clubPools.set(team,pools);
    return pools;
  }
  // 同一人打过多个合适的赛季仍然只有一票，抽中本人再抽年份。
  function drawCard(pool,want,radius,used,lineup,limit,floor) {
    const byPlayer = new Map();
    for (const p of pool) {
      const gap = Math.abs(p.ovr-want);
      if (gap>radius || used.has(p.id) || p.ovr>limit || p.ovr<floor ||
          lineup.some(q => q.id===p.id || q.year===p.year)) continue;
      // 定当站名单时，末席只在能把总分补得最近的球员里抽。
      if (lineup.length===2 && gap<radius) {
        radius = gap;
        byPlayer.clear();
      }
      if (!byPlayer.has(p.id)) byPlayer.set(p.id,[]);
      byPlayer.get(p.id).push(p);
    }
    if (!byPlayer.size) return;
    const versions = pick([...byPlayer.values()]);
    return pick(versions);
  }
  function drawTrio(team,points,used,mixed,{floor=0,stars=3,peak=Infinity,match=false,reserve=false}={}) {
    const pools = poolsFor(team), seats = [0,1,2], lineup = [], keys = [];
    let left = points;
    while (seats.length) {
      const seat = pick(seats), pool = pools[seat];
      const active = mixed && !lineup.length;
      const want = Math.round(left/seats.length);
      const radius = seats.length===1 ? (match ? Infinity : 1) :
        active ? (match ? Infinity : 6) : match && floor ? 6 : 4;
      // 首席之后只抽历史卡。为剩余位置预留各自最低分，避免低分首发的预算被前两张用完。
      const budget = reserve && seats.length>1 ?
        left-seats.reduce((n,j)=>n+(j===seat ? 0 : pools[j].minPast),0) : Infinity;
      const limit = Math.min(peak,stars>0 ? Infinity : 79,budget);
      const card = drawCard(active ? pool.current : pool.past,want,radius,used,lineup,limit,floor);
      if (!card) return;
      keys[seat] = card.key;
      lineup.push(card);
      seats.splice(seats.indexOf(seat),1);
      left -= card.ovr;
      if (card.ovr>=80) stars--;
    }
    return keys;
  }
  function drawRivals(completed,previous,used) {
    const teams = new Set(), table = completed.slice();
    // 先抽后面的强队，给高分位置留出选择。队史按已有沿革归队，五站不重复。
    let hasCurrent = false;
    for (let i=original.length-1; i>=completed.length; i--) {
      const last = previous?.[i] && franchise(previous[i][0]);
      const choices = PH.history.current.filter(t => !teams.has(t) && t!==last);
      // 每届至少一队有现役。第一站补足仍未出现的现役席。
      const needCurrent = i===0 && !hasCurrent;
      const points = stageRatings[i]*3, floor = ratingFloors[i];
      const mixed = needCurrent || Math.random()<.75;
      while (choices.length) {
        const team = pick(choices);
        choices.splice(choices.indexOf(team),1);
        let keys;
        for (let n=0; !keys && n<8; n++) keys = drawTrio(team,points,used,mixed,{floor});
        // 现役阵容达不到目标时改试三代历史球员，所有位置仍须满足当站下限。
        if (!keys) keys = drawTrio(team,points,used,needCurrent,{floor});
        if (!keys) continue;
        table[i] = keys;
        teams.add(team);
        keys.forEach(k => used.add(identity(k)));
        hasCurrent ||= keys.some(k => !G.ARCH[k].edition);
        break;
      }
    }
    return table;
  }
  // 只在选秀或晋级签约完成时确定本轮阵容。
  function matchStarters(r) {
    const i = r.wins.length, row = r.rivals?.[i];
    if (!row || !PH.circuit) return;
    const floor = ratingFloors[i];
    let points = floor ? stageRatings[i]*3 : total(r.team)-openingDiscount[i]*3;
    // 后三站在抽赛程时已达标。旧档未过的关卡若仍是低分预选队，晋级时再补齐。
    if (floor && row.every(k => G.ARCH[k].ovr>=floor) && Math.abs(total(row)-points)<=1) return;
    const used = new Set([...r.team,...r.reserves,...encore.keys,
      ...r.rivals.filter((_,j) => j!==i).flat()].map(identity));
    const team = franchise(row[0]), mixed = row.some(k => !G.ARCH[k].edition);
    // 现役保留一席时，若目标低于该队能给出的最低总分，按可选下限预留预算。
    if (!floor && mixed) {
      const pools = poolsFor(team);
      const minimum = pools.map(({current},i) => {
        const low = Math.min(...current.filter(p=>!used.has(p.id)).map(p=>p.ovr));
        return pools.reduce((sum,p,j)=>sum+(i===j ? low : p.minPast),0);
      });
      const low = Math.min(...minimum);
      if (Number.isFinite(low)) points = Math.max(points,low);
    }
    const ratings = r.team.map(k => G.ARCH[k].ovr);
    const limits = floor ? { match:true, floor } : { match:true, stars:ratings.filter(v => v>=80).length, peak:Math.max(...ratings)+2 };
    // 前两站保持现役席数。旧档后三站若现役不够强，后半轮改用同队历史名单。
    let gap = Infinity;
    for (let n=0; n<32 && gap>0; n++) {
      // 前半轮按预算抽，目标过低时后半轮允许取最接近的可用组合。
      limits.reserve = !floor && n<16;
      const keys = drawTrio(team,points,used,mixed && (!floor || n<16),limits);
      if (!keys) continue;
      const diff = Math.abs(points-total(keys));
      if (diff<gap) {
        r.rivals[i] = keys;
        gap = diff;
      }
    }
  }
  const legacy = (row,i) => original[i].keys.every((k,j) => row[j] === k);
  function stage(r,i) {
    if (i === original.length) return encore;
    const keys = r?.rivals?.[i];
    if (!keys || legacy(keys,i)) return original[i];
    // 上一版的单季球队保留原名。跨年阵容只在球员卡标注各自赛季。
    const id = club(keys[0]);
    const team = G.NBA[keys.every(k => club(k)===id) ? id : franchise(keys[0])];
    const name = (team.year ? String(team.year).slice(-2)+'·' : '') + team.name;
    const shooter = keys.map(k => G.ARCH[k]).sort((a,b) => b.three-a.three)[0];
    const tip = shooter.three >= .8 ? shooter.name+'三分最准，别让他空位接球。' :
      '留人保护篮下，注意'+G.ARCH[keys[2]].name+'的顺下和前场篮板。';
    return { name, keys, court:original[i].court, tip };
  }
  const opponent = r => stage(r,r.wins.length);
  // 旧档保留已赢的比赛及选秀卡，只为未过关的站点抽队。赛季卡和基础卡按同一人排除。
  function ensureRivals(r,previous) {
    if (!PH.circuit) return false; // 独立战术演练不载入联赛和历史队库。
    const excluded = [...r.team, ...r.reserves, ...(r.pack || []), ...encore.keys];
    const used = new Set(excluded.map(identity)), clubs = new Set();
    const validRow = (row,i) => {
      if (!Array.isArray(row) || row.length !== 3 ||
          !row.every(k => typeof k === 'string' && Object.hasOwn(G.ARCH,k))) return false;
      if (!legacy(row,i) || i >= r.wins.length) {
        const team = franchise(row[0]);
        if (!PH.history.current.includes(team) || clubs.has(team) ||
            row.some(k => franchise(k)!==team)) return false;
        clubs.add(team);
      }
      for (const k of row) {
        if (used.has(identity(k))) return false;
        used.add(identity(k));
      }
      return true;
    };
    if (Array.isArray(r.rivals) && r.rivals.length === original.length && r.rivals.every(validRow)) return false;
    const completed = original.slice(0,r.wins.length).map(o => o.keys);
    r.rivals = drawRivals(completed,previous,new Set([...excluded, ...completed.flat()].map(identity)));
    if (r.wins.length < original.length) r.plan.matchups = null;
    return true;
  }
  function draw(r, previous=[]) {
    // 首发只看此前出局次数。补强只看本届已消耗的命，旧档历史败场不叠加。
    const draft = r.team.length < 3;
    const stage = r.last?.i ?? Math.max(0,r.wins.length-1);
    const excluded = new Set([...previous, ...r.team, ...r.reserves, ...(r.rivals || original.map(o => o.keys)).flat(), ...encore.keys].map(identity));
    const base = draft ? draftRating + (r.draftBoost || 0) : rewardRatings[stage] + (maxLives-r.lives);
    const radius = draft ? 2 : 1;
    const diff = k => Math.abs(G.ARCH[k].ovr - base);
    const options = [0,1,2].map(i => candidates[draft ? r.team.length : i].map(pool =>
      pool.filter(k => !excluded.has(identity(k)))));
    // 每包随机一席保底现役，另两席各有 25% 概率抽现役，期望为 1 + 2 × 0.25 = 1.5 人。
    const guaranteed = PH.history ? pick([0,1,2].filter(i=>options[i][0].length)) : -1;
    const seats = options.map((groups,i) => {
      const pool = PH.history ? groups[i===guaranteed || Math.random()<.25 ? 0 : 1] : groups.flat();
      return {i, pool, near:pool.filter(k => diff(k)<=radius)};
    }).sort((a,b)=>a.near.length-b.near.length); // 先选人少的位置，避免跨位置抢卡。
    const pack = [];
    for (const {i,pool,near} of seats) {
      const available = k => !excluded.has(identity(k));
      let choices = near.filter(available);
      if (!choices.length) {
        // 极端档位或不含历史库的独立训练环境，取最近可用档。
        let rest = pool.filter(available);
        if (!rest.length) rest = options[i].flat().filter(available);
        const min = Math.min(...rest.map(diff));
        choices = rest.filter(k=>diff(k)===min);
      }
      pack[i] = pick(choices);
      excluded.add(identity(pack[i]));
    }
    return pack;
  }
  function fresh(previous, draftBoost=0) {
    const r = { team:[], reserves:[], pack:null, wins:[], losses:0, lives:maxLives, draftBoost, plan:initial(), last:null, exhibitions:0 };
    ensureRivals(r,previous);
    r.pack = draw(r);
    return r;
  }
  const trio = a => Array.isArray(a) && a.length <= 3 && a.every(k => roster.has(k)) && new Set(a).size === a.length;
  const validTeam = (team, reserves) => trio(team) && trio(reserves) && reserves.length <= 2 &&
    (!reserves.length || team.length===3) && reserves.every(k=>!team.includes(k));
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const validScore = score => Array.isArray(score) && score.length === 2 && score.every(count);
  function valid(r) {
    return r && validTeam(r.team,r.reserves) && validPlan(r.plan) && Array.isArray(r.wins) && r.wins.length <= original.length &&
      (r.draftBoost===undefined || [0,1,2].includes(r.draftBoost)) &&
      count(r.losses) && count(r.exhibitions) && count(r.lives) && r.lives <= maxLives &&
      r.wins.every(w => w && trio(w.team) && w.team.length === 3 && validScore(w.score)) &&
      (r.team.length === 3 || !r.wins.length && r.pack) &&
      (r.pack === null || trio(r.pack) && r.pack.length === 3 && r.pack.every(k => !r.team.includes(k) && !r.reserves.includes(k)));
  }
  let run, raw, persistent = true, pending = null;
  function save() {
    const next = JSON.stringify(run);
    if (persistent) try { localStorage.setItem(key,next); } catch { persistent = false; }
    raw = next;
  }
  // 首发齐备才生成经理人签。候选和结果都跟随本届存档，旧球队只补签，不重建阵容。
  function ensureCoaches() {
    const S=PH.managerSkills;
    if (!S) return false;
    if (run.team.length<3 || run.pack || S.valid(run.coachId)) {
      if (!('coachPack' in run)) return false;
      delete run.coachPack;
      return true;
    }
    const a=run.coachPack;
    if (Array.isArray(a) && a.length===3 && new Set(a).size===3 && a.every(S.valid)) return false;
    run.coachPack=S.draw(run.team);
    return true;
  }
  function hire(id) {
    if (sync() || pending || run.pack || run.team.length!==3 || !PH.managerSkills.valid(id) ||
        PH.managerSkills.valid(run.coachId) || !run.coachPack?.includes(id)) return false;
    run.coachId=id; delete run.coachPack;
    save(); return true;
  }
  function canRedraw(r) {
    return !!(r.pack && r.team.length===3 && !r.redrawn && PH.managerSkills?.get(r.coachId)?.redraw);
  }
  function redraw() {
    if (sync() || pending || !canRedraw(run)) return false;
    run.pack=draw(run,run.pack);
    run.redrawn=true;
    save(); return true;
  }
  function sync() {
    if (!persistent && run) return false;
    let text;
    try { text = localStorage.getItem(key); } catch { persistent = false; if (run) return false; }
    if (run && text === raw) return false;
    let parsed;
    try { parsed = JSON.parse(text); } catch {}
    if (parsed && typeof parsed==='object') {
      if (parsed.reserves===undefined) parsed.reserves=[];
      // 原版没有败场上限。保留历史战绩，从首次使用新规则开始扣命。
      if (parsed.lives===undefined) parsed.lives=maxLives;
    }
    if (valid(parsed)) {
      run = parsed; run.plan = copyPlan(parsed.plan); raw = text;
      const migrated = ensureRivals(run);
      if (ensureCoaches() || migrated) save();
    } else { run = fresh(); save(); }
    return true;
  }
  // 首份档案直接沿用原进度。进行中的比赛、仅存于内存的进度都不能被切走。
  function useProfile(id) {
    if (!/^[a-z0-9-]+$/.test(id) || pending) return false;
    const next = id === 'local' ? baseKey : baseKey + '_' + id;
    if (key === next) return true;
    if (!persistent && run) return false;
    const prev = {key,run,raw,persistent};
    key = next; run = null; raw = null;
    sync();
    if (persistent) return true;
    ({key,run,raw,persistent} = prev);
    return false;
  }
  function choose(k, out = -1) {
    if (sync() || pending || !run.pack) return false;
    const draft = run.team.length < 3;
    if (k === null && !draft) run.pack = null;
    else {
      if (!run.pack.includes(k)) return false;
      if (draft) run.team.push(k);
      else if (out==='reserve' && run.reserves.length<2) run.reserves.push(k);
      else if (run.reserves.length===2 && (out===3 || out===4)) run.reserves[out-3]=k;
      else {
        if (!Number.isInteger(out) || out < 0 || out > 2) return false;
        if (run.reserves.length<2) run.reserves.push(run.team[out]);
        run.team[out] = k;
        run.plan.matchups = null;
        if (run.plan.core === out) run.plan.core = -1;
      }
      run.pack = run.team.length === 3 ? null : draw(run);
    }
    // 再战不跟涨，换位和替补也不能用来刷新对手。跳过晋级补强同样按原首发匹配。
    if (!run.pack && (draft || run.last?.win)) matchStarters(run);
    ensureCoaches(); save(); return true;
  }
  function reset() {
    if (sync() || pending) return false;
    // 只有真正出局才增加下届选秀加成，手动重选不累积，夺冠归零。
    const boost = run.wins.length===original.length ? 0 : Math.min(2,(run.draftBoost || 0) + (run.lives ? 0 : 1));
    run = fresh(run.rivals,boost); save(); return true;
  }
  // 排阵只接受本队已签球员的排列，换位、替补和战术一次保存。
  function arrange(team, next, reserves=run?.reserves) {
    if (sync() || pending || run.pack || run.coachPack || !validPlan(next) || !validTeam(team,reserves) ||
        team.length!==3 || reserves.length!==run.reserves.length ||
        ![...run.team,...run.reserves].every(k=>team.includes(k) || reserves.includes(k))) return false;
    run.team = [...team];
    run.reserves = [...reserves];
    run.plan = copyPlan(next);
    save();
    return true;
  }
  function plan(next) {
    if (!validPlan(next) || sync() || run.pack || run.coachPack || pending && pending.raw !== raw) return false;
    run.plan = copyPlan(next); save();
    if (pending) {
      const old = pending.bench.plan;
      if (old.core !== next.core) pending.bench.starts = 0;
      pending.raw = raw; pending.bench.plan = run.plan;
      if (PH.T3?.T.manager === pending.bench) {
        if (G.G.off===0 && (old.attack !== next.attack || old.core !== next.core)) PH.T3.refreshManagerOffense();
        PH.T3.refreshManagerDefense();
      }
    }
    return true;
  }
  function begin(exhibition=false) {
    if (sync() || pending || !run.lives || run.pack || run.coachPack || run.team.length !== 3) return null;
    if (exhibition !== (run.wins.length===original.length) || (exhibition && run.exhibitions)) return null;
    const other = opponent(run);
    const config = { mode:'t3', slots:run.team.concat(other.keys).map(arch => ({ arch, role:'cpu' })),
      target:21, clock:18, diff:1, court:other.court };
    pending = { raw, bench:coach(run.plan) };
    const b=pending.bench;
    b.signature=PH.managerSkills?.create(run.coachId);
    b.foe=coach(initial());
    b.coach=PH.managerCoach?.create(b);
    PH.managerRotation?.attach(b,run.reserves.slice());
    return { config, bench:pending.bench, other };
  }
  function finish(winner, score, forfeit = false) {
    if (!pending || ![0,1].includes(winner) || !validScore(score) || (forfeit && winner !== 1)) return null;
    const match = pending;
    pending = null;
    if (sync() || match.raw !== raw) return { conflict:true };
    const i = run.wins.length, exhibition = i === original.length;
    const result = { win:winner === 0, score:[...score], team:[...run.team], i, exhibition };
    if (forfeit) result.forfeit = true;
    run.last = result;
    if (exhibition) run.exhibitions++;
    else if (result.win) {
      run.wins.push(result);
      if (run.wins.length===original.length) result.champion=true;
      // 盯人名单仅适用于本关。换防偏好跨关保留。
      run.plan.matchups = null;
    } else {
      run.losses++;
      run.lives--;
    }
    if (!exhibition && run.lives > 0) {
      delete run.redrawn;
      run.pack = draw(run);
    }
    result.lives = run.lives;
    save(); return result;
  }

  // 两队各有自己的教练，发起人按本队下标记录。先分配接应任务，再按球员特长选打法。
  function coach(plan) {
    return {
      plan, starts:0,
      inbound(next) {
        const core = this.plan.core;
        if (core < 0) return next;
        // 每三次弧顶开球留一次给队友，核心仍可通过切入接球。
        return ++this.starts % 3 === 0 ? (core + (this.starts / 3 % 2 ? 1 : 2)) % 3 : core;
      },
      target(tm) {
        return paintTarget(G.G.players.filter(q=>q.tm===tm).map(q=>q.arch.key),this.plan.core);
      },
      modes(p,on,w) {
        const {core,attack:a} = this.plan, lead = core < 0 || p.id % 3 === core;
        if (on) {
          if (!lead) w.org *= 2;
          if (a === 'pick') w.pnr *= 8;
          if (a === 'iso' && lead) w.lone *= 7;
          if (a === 'paint') {
            if (this.target(p.tm)===p.id%3) { w.post *= 5; w.rim *= 2; w.three *= .55; }
            else w.org *= 2;
          }
          if (a === 'cut') w.org *= 5;
        } else {
          if (p.id % 3 === core) { w.cut *= 1.6; w.seal *= 2; w.move *= 1.6; }
          if (a === 'pick') w.screen *= 5;
          if (a === 'iso') { w.spot *= 4; w.screen *= .3; }
          if (a === 'paint') {
            // 有且只有一个低位接应人。另一名队友保留外线接球和弱侧换位。
            if (this.target(p.tm)===p.id%3) return 'seal';
            delete w.seal; delete w.cut; delete w.screen;
          }
          if (a === 'cut') { w.cut *= 5; w.move *= 2; }
        }
      },
      weigh(p,c) {
        const {core,attack:a} = this.plan;
        if (c.kind === 'pass') {
          if (c.to.id % 3 === core && a!=='paint') c.value += .22;
          if (a === 'paint' && G.distHoop(c.to) < 4) c.value += .2;
          if (a === 'cut') c.value += .13;
        }
        if (c.kind === 'screen' && a === 'pick') c.value += .29;
        if (c.kind === 'shot' || c.kind === 'finish' || c.kind === 'postMix') {
          if (a==='iso' && p.id%3===core) c.value += .12;
          if (a === 'paint' && G.distHoop(p) < 4) c.value += .14;
        }
      }
    };
  }
  PH.manager = { get key() { return key; }, useProfile, maxLives,
    get stages() {
      if (!run && PH.circuit) sync();
      return original.map((_,i) => stage(run,i));
    },
    positions, attack, defense, paintTarget, average, opponent, sync, choose, hire, canRedraw, redraw, reset, arrange, plan, copyPlan, begin, finish,
    cancel() { pending = null; }, get persistent() { return persistent; }, get() { if (!run) sync(); return run; } };
})();
