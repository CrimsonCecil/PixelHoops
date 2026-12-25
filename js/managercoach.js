// 经理人临场指挥。每场独立观察比分和出手，暂停回应与死球调整共用次数。
(function () {
  const PH = window.PH;
  const initial = () => ({core:-1, attack:'auto', defense:'auto', switchRule:'auto', matchups:null});
  const lineup = side => PH.game.G.players.slice(3*side, 3*side+3);
  const best = (team, rating) => team.reduce((a,b) => rating(b)>rating(a) ? b : a);
  const stat = (p,k) => PH.game.G.stats[p.id][k] || 0;
  const attacks = {
    auto:['无招之境','自由发挥','自由攻'], pick:['双星破阵','挡拆','挡拆'], iso:['一骑当千','拉开单打','单打'],
    paint:['重锤破城','主攻内线','攻筐'], cut:['流星穿阵','传切','传切']
  };
  const defenses = {
    auto:['铁阵归一','均衡防守','均衡防守'], arc:['外线天网','紧盯外线','盯外线'], rim:['禁区封锁','保护禁区','护筐']
  };
  const switches = {
    auto:['见招拆招','自动换防','自动换防'], switch:['移形换影','逢挡换防','换防'], stay:['如影随形','坚持原对位','追防']
  };

  // 只比较实际选项，复制出的同一套对位不触发演出。
  function event(side, before, after) {
    const a = {...initial(), ...before}, b = {...initial(), ...after};
    const core = a.core!==b.core, attack = a.attack!==b.attack, defense = a.defense!==b.defense;
    const cover = a.switchRule!==b.switchRule;
    const marks = a.matchups?.join() !== b.matchups?.join();
    if (!core && !attack && !defense && !cover && !marks) return null;
    const team = lineup(side), rivals = lineup(1-side);
    const compact = [core,attack,defense,cover,marks].filter(Boolean).length>2;
    let who = team[b.core], title;
    const parts = [];
    if (core) {
      title = who ? '王牌觉醒' : '三位一体';
      parts.push(who ? who.arch.name+'发起' : '均衡发起');
    }
    if (attack) {
      title = attacks[b.attack][0];
      const play = attacks[b.attack][compact?2:1];
      if (core && who) parts[0] = who.arch.name+play;
      else parts.push(play);
    }
    if (defense) {
      title ||= defenses[b.defense][0];
      parts.push(defenses[b.defense][compact?2:1]);
    }
    if (cover) {
      title ||= switches[b.switchRule][0];
      parts.push(switches[b.switchRule][compact?2:1]);
    }
    if (marks) {
      title ||= b.matchups ? '锁魂追击' : '阵形归一';
      const keys = players => players.map(p=>p.arch.key);
      const auto = PH.T3.autoMatchups(keys(team),keys(rivals));
      const prev = a.matchups || auto, next = b.matchups || auto;
      const i = next.findIndex((target,n)=>target!==prev[n]);
      if (!core && !attack && i>=0) who = team[i];
      if (!b.matchups) parts.push('自动对位');
      else if (i>=0 && !parts.length) parts.push(team[i].arch.name+'盯'+rivals[next[i]].arch.name);
      else parts.push(compact ? '盯人' : '指定盯人');
    }
    if (!core && !attack && !marks) {
      who = best(team,p=>defense && b.defense==='rim' ? p.r.blk : p.r.lat + p.tendency.read);
    }
    who ||= team[a.core] || best(team,p=>p.tendency.pass + p.r.hnd);
    if ((core || attack) && (defense || cover || marks)) title = '攻守双绝';
    return {side, title, detail:parts.join('·'), key:who.arch.key};
  }

  function pressure(bench) {
    // 轮换会替换场上槽位的统计。把休息球员的出手加回，确保换人前后取差仍然有效。
    const rows = PH.game.G.stats.slice(0,3);
    for (const {stats} of bench.rotation?.extras() || []) rows.push(stats);
    const sum = k => rows.reduce((v,s)=>v+(s[k]||0),0);
    return {arc:sum('tpa')+3*sum('tp'), rim:sum('ina')+2*sum('inm')};
  }
  function defend(plan, home, away, recent) {
    // 命中比一次出手更有分量。明确的战术倾向可以打破小样本平局。
    const arc = recent.arc, rim = recent.rim + (home.attack==='paint' ? 4 : home.attack==='cut' ? 3 : 0);
    const next = {...plan};
    if (arc>rim && arc>=3) next.defense = 'arc';
    if (rim>arc && rim>=3) next.defense = 'rim';
    // 内线横移慢时让外线绕过掩护追人，避免主动换出小打大。
    next.switchRule = home.attack==='pick' ? (away.every(p=>p.r.lat>=.65) ? 'switch' : 'stay') : 'auto';
    return next;
  }
  function attack(plan, home, away, trailing) {
    const impact = p => stat(p,'pts') - (stat(p,'fga')-stat(p,'fg')) - stat(p,'tov');
    const handler = best(away,p=>p.r.hnd + p.tendency.pass + .08*(stat(p,'ast')-stat(p,'tov')));
    const wing = best(away,p=>p.r.hnd + p.r.three + p.tendency.shot + .07*impact(p));
    const finisher = best(away,p=>Math.max(p.r.lay,p.r.dunk) + p.r.str + .07*impact(p));
    const use = (p,attack) => ({...plan, core:away.indexOf(p), attack});
    if (home.defense==='arc' || home.defense!=='rim' && stat(finisher,'inm')>=2 && impact(finisher)>=4)
      return use(finisher,'paint');
    if (home.switchRule==='switch' || wing.r.hnd>=.82 && (impact(wing)>=4 || wing.tendency.shot>=.84))
      return use(wing,'iso');
    if (home.defense!=='rim' && (handler.tendency.pass>=.8 || stat(handler,'ast')>=2))
      return use(handler,'cut');
    if (trailing && plan.attack==='pick') return use(wing,'iso');
    return use(handler,'pick');
  }

  function create(bench) {
    let changes = 0, checks = 0, responded = false, last = {arc:0,rim:0};
    const finished = () => PH.game.G.winner>=0 || PH.game.G.phase==='over' || changes>=3;
    function reset() {
      changes = checks = 0;
      responded = false;
      last = {arc:0,rim:0};
      bench.foe.plan = initial();
      bench.foe.starts = 0;
    }
    function commit(next, now) {
      const plan = bench.foe.plan, change = event(1,plan,next);
      if (!change) return null;
      if (next.core!==plan.core) bench.foe.starts = 0;
      bench.foe.plan = next;
      changes++;
      checks = 0;
      last = now;
      return change;
    }
    function respond(before, after) {
      if (responded || finished() || changes && checks<3) return null;
      const a = {...initial(),...before}, b = {...initial(),...after};
      const away = lineup(1);
      let next = bench.foe.plan;
      if (a.attack!==b.attack) {
        next = defend(next,b,away,{arc:0,rim:0});
        if (b.attack==='iso') {
          const scorer = lineup(0)[b.core] || best(lineup(0),p=>stat(p,'pts')+p.r.hnd);
          next.defense = scorer.r.three>=Math.max(scorer.r.lay,scorer.r.dunk) ? 'arc' : 'rim';
        }
      }
      if (a.defense!==b.defense || a.switchRule!==b.switchRule) next = attack(next,b,away,false);
      const change = commit(next,pressure(bench));
      if (change) responded = true;
      return change;
    }
    function counter() {
      const g = PH.game.G;
      if (finished()) return null;
      // 21 分制的试探、中段和决胜阶段。至少隔三次洗球，领先且有效时不强行换招。
      const [us,them] = g.score;
      if (++checks<3 || Math.max(us,them)<[5,11,16][changes]) return null;
      const away = lineup(1), now = pressure(bench), plan = bench.foe.plan;
      const recent = {arc:now.arc-last.arc, rim:now.rim-last.rim};
      const defense = defend(plan,bench.plan,away,recent);
      const behind = us-them>=3;
      const needStop = defense.defense!==plan.defense || defense.switchRule!==plan.switchRule;
      let next;
      // 第一招已补过防守，中段先建立自己的进攻，避免连续追着一两次命中来回收放。
      if (needStop && (plan.attack!=='auto' || changes===0 && us>=them)) next = defense;
      else if (plan.attack==='auto' || behind) next = attack(plan,bench.plan,away,behind);
      else return null;
      return commit(next,now);
    }
    return {counter, respond, event, reset};
  }
  PH.managerCoach = {create};
})();
