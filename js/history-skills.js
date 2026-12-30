// 经典阵容沿用现有比赛判定。roleType 决定有球、无球选择，团队徽章由 b5.js 再按属性评定。
(function (PH) {
  'use strict';
  // 名称采用比赛中的实际动作。三人传球、接应、回体分支与主路线共享 24 秒冷却。
  const conditions = {
    lift: '距筐至少 2.65 米，在三分线内迎防或变招后跳投',
    post: '三分线内勾手、背身出手，或距筐不到 2.45 米终结',
    pivot: '三分线内背身、转身跳投，或距筐 3.6 米以内迎防出手',
    bank: '在篮筐两侧距筐不足 5.8 米处出手',
    range: '三分跳投，或关键时刻中投',
    elbow: '三分线内距筐至少 2.65 米跳投',
    catch: '距筐至少 3 米，三人局跑出空位接应或接球后快速跳投，单挑运球后跳投',
    slash: '突破上篮或助跑扣篮',
    finish: '上篮、抛投或扣篮',
    roll: '距筐 3.6 米以内出手',
    help: '正面干扰距筐 4.5 米以内的出手',
    paint: '正面干扰距筐 3.6 米以内的出手',
    wing: '贴防距筐至少 3 米的出手',
    press: '贴防距筐至少 3.8 米的出手',
    dish: '三人局传球至少 2.5 米，找到空位队友。单挑运球后跳投',
    feed: '三人局传球至少 2.5 米，交给距筐 5.2 米内的队友。单挑运球后跳投',
    outlet: '三人局地面发起至少 5 米的传球。单挑运球后跳投',
    board: '体力未满时，抢到前场篮板或在对手距自己不足 2.2 米时拿下后场篮板'
  };
  const effects = {
    board: '篮板归属确定后，恢复至多 6 点体力',
    catch: '跑空接应时接球质量至多加 7 点，或跳投命中率至多加 2.4 个百分点',
    pass: '普通传球落点误差降低 18%，仍可能被截。单挑跳投命中率至多加 2.4 个百分点',
    stop: '非完美出手命中率至多降 2 个百分点。三人局抢断或盖帽后可恢复至多 5 点体力',
    shot: '把握时机，命中率至多加 2.4 个百分点，随干扰减弱，仍可被盖'
  };
  function signature(key, route, name, en) {
    const kind = ['dish', 'feed', 'outlet'].includes(route) ? 'pass' :
      ['help', 'paint', 'wing', 'press'].includes(route) ? 'stop' :
      route === 'catch' || route === 'board' ? route : 'shot';
    return { id: key, name, en, type: 'legacy', route, cond: conditions[route], eff: effects[kind] + '。冷却 24 秒' };
  }
  // 代表季的数据是总量。生涯早期缺乏抢断、封盖等记录，保留 null，不能把缺测当作零。
  function season(p) {
    const [g, mp, pts, trb, ast, stl, blk, attempts, made] = p.stats || [];
    const rate = n => Number.isFinite(n) && g > 0 ? n / g : null;
    return {
      games: g || 0, min: rate(mp), pts: rate(pts), reb: rate(trb), ast: rate(ast),
      stl: rate(stl), blk: rate(blk), three: rate(attempts),
      accuracy: attempts > 0 && made != null ? made / attempts : null
    };
  }

  // 估计团队 AI 八项能力（非历史实测）。场次很少时收缩到位置先验，避免单场数据制造顶级传球手。
  // 顺序遵循 r5.js。分配徽章仍走 b5.js 的统一门槛，不手造团队徽章。
  const rating = x => Math.max(25, Math.min(99, Math.round(x)));
  function teamwork(p, s, guard, big) {
    // 统计表可在卡面完成前用于预检。缺少卡面时只使用位置先验，并不改写卡片。
    const { ovr = 72, hnd = guard ? .70 : big ? .48 : .60, stl = .56, blk = .50,
      def = .64, lay = .65, mid = .60, three = .48, sta = .74 } = p;
    const confidence = Math.min(1, s.games / 24);
    const estimate = (n, prior) => n == null ? prior : prior + confidence * (n - prior);
    const ast = estimate(s.ast, guard ? 2.8 : big ? 1.1 : 1.7);
    const pts = estimate(s.pts, 7), reb = estimate(s.reb, big ? 5 : 3);
    const swipes = estimate(s.stl, stl), blocks = estimate(s.blk, big ? blk : 0.25);
    const min = Math.min(40, estimate(s.min, Math.min(36, 14 + pts)));
    const paint = p.ext?.[3] ?? def * 100;
    const pass = 29 + 31 * hnd + .15 * ovr + 3.0 * ast;
    const vision = 10 + 40 * hnd + .10 * ovr + 4.1 * ast;
    const passIQ = .58 * pass + .28 * vision + .15 * ovr;
    const shotIQ = .35 * ovr + 34 * Math.max(mid, lay, three) + Math.min(32, 9 + .75 * pts);
    const iq = .37 * ovr + 25 * sta + .65 * min + .75 * ast;
    const help = 55 * def + .25 * paint + 11 + .9 * reb + 2 * blocks;
    const read = 40 * stl + 38 * def + 14 + 3 * swipes + ast;
    const hands = 35 * hnd + 25 * lay + .3 * ovr + 9 + .6 * reb;
    return [pass, passIQ, vision, shotIQ, iq, help, read, hands].map(rating);
  }

  // 角色球员中曾入选最佳防守阵容的球员（源表 End of Season Teams.csv，NBA / All-Defense）。
  // 抢断量不能完整反映盯防质量，早年更没有完整记录。
  const defenders = new Set([
    'allento01', 'battish01', 'bellra01', 'beverpa01', 'blaylmo01', 'bledser01', 'bogutan01', 'bolma01',
    'bowenbr01', 'bradlav01', 'bradldu01', 'breweji01', 'bridgbi01', 'brownpj01', 'bucknqu01', 'busedo01',
    'caldwjo01', 'carrml01', 'chanedo01', 'chrisdo01', 'cleamji01', 'colemec01', 'covinro01', 'denglu01',
    'dunntr01', 'grantho01', 'greenac01', 'greenda02', 'grossbo01', 'hanzlbi01', 'harpede01', 'hibbero01',
    'hinriki01', 'hollili01', 'hughela01', 'ibakase01', 'iguodan01', 'johnsed02', 'johnsge02', 'jonesca01',
    'jonesed02', 'kirilan01', 'leverfa01', 'lovebo01', 'lucasma01', 'mahorri01', 'majerda01', 'masonan01',
    'mccraro01', 'mckeyde01', 'mcmilna01', 'millspa01', 'nancela01', 'oaklech01', 'oladivi01', 'phillbo01',
    'presspa01', 'priceji01', 'princta01', 'ratlith01', 'richami01', 'riordmi01', 'roberan03', 'robincl02',
    'rollitr01', 'rondora01', 'roundda01', 'sefolth01', 'sheltlo01', 'silaspa01', 'smithjo03', 'smithph01',
    'snower01', 'sprewla01', 'starkjo01', 'taylobr01', 'vanardi01', 'vanlino01', 'varejan01', 'vraneda01',
    'wallage01', 'washike01', 'wattssl01', 'wedmasc01', 'whiteha01', 'willibu01', 'willimi02',
  ]);

  // 历史外线防守角色中多次入选者，按球员编号区分同名球员。次数只定外防下限。
  // https://www.nba.com/news/history-all-defensive-team
  const perimeterHonors = {
    johnsde01:9, bowenbr01:8, coopemi01:8, vanlino01:8,
    allento01:6, blaylmo01:6, roberal01:6, sloanje01:6,
    dumarjo01:5, cheekma01:5, moncrsi01:5, chanedo01:5,
    artesro01:4, princta01:4, chrisdo01:4, jonesed02:3, dunntr01:3,
    bradlav01:2, iguodan01:2, battish01:2, bellra01:2, robincl02:2, mckeyde01:2, majerda01:2
  };

  // 总计数据无法区分某些打法。这里给经典轮换手配角色和少量常规徽章，不增加专属。
  const specialists = {
    princta01: ['lockdown', 'clamps motor'],
    battish01: ['threeD', 'clamps quick'],
    bellra01: ['threeD', 'clamps deadeye'],
    greenda02: ['threeD', 'clamps quick'],
    horryro01: ['threeD', 'clutch quick'],
    grantho01: ['glass', 'clamps motor'],
    oaklech01: ['glass', 'bully clamps'],
    kirilan01: ['twoway', 'clamps rim pick'],
    boguemu01: ['playmaker', 'tight pick'],
    marbust01: ['playmaker', 'tight ankle'],
    willija02: ['playmaker', 'tight ankle'],
    alstora01: ['playmaker', 'tight ankle'],
    francst01: ['slasher', 'ankle launch'],
    ellismo01: ['slasher', 'acrobat tight'],
    richaja01: ['slasher', 'launch poster'],
    fishede01: ['threeD', 'quick clutch'],
    starkjo01: ['threeD', 'clamps quick'],
    kerrst01: ['sniper', 'quick deadeye'],
    redicjj01: ['sniper', 'quick motor'],
    korveky01: ['sniper', 'deadeye quick'],
    scottde01: ['sniper', 'quick deadeye'],
    curryde01: ['sniper', 'quick deadeye'],
    odomla01: ['pointC', 'tight motor'],
    scolalu01: ['post', 'dream'],
    wallara01: ['stretch', 'rim quick'],
    jianlyi01: ['stretch', 'quick'],
    zhizhwa01: ['stretch', 'quick'],
    anderch01: ['rim', 'rim launch'],
    bolma01: ['rim', 'rim'],
    bradlsh01: ['rim', 'rim']
  };

  function role(p, s, guard, big, defense) {
    const [,, post = 0,, oreb = 0, dreb = 0] = p.ext || [];
    const sample = s.games >= 12;
    const shooter = sample && s.three >= 2 && s.accuracy >= .32 && p.three >= .72;
    const play = sample && s.ast >= 4 && (s.ast >= 6 || s.ast * 4 >= s.pts);
    if (big) {
      if (play) return 'pointC';
      if (defense && (s.blk >= 1.2 || p.blk >= .7)) return 'rim';
      if (shooter) return 'stretch';
      if (s.blk >= 1.6 || p.blk >= .83) return 'rim';
      if (post >= 76 && s.pts >= 13) return 'post';
      if (s.reb >= 8 || Math.max(oreb, dreb) >= 77) return 'glass';
      if (p.dunk >= .70 && p.vert >= .68 && p.dunk >= p.lay) return 'lob';
      if (defense || p.blk >= .57 && p.def >= .58) return 'rim';
      if (post >= 56 || s.pts >= 10 && p.lay > p.mid) return 'post';
      return s.reb >= 5 || Math.max(oreb, dreb) >= 65 ? 'glass' : 'twoway';
    }
    if (play || (guard && sample && s.ast >= 3 && s.ast * 3 > s.pts)) return 'playmaker';
    if (shooter && (defense || p.def >= .69 && s.pts < 17)) return 'threeD';
    if (defense || p.def >= .69 && s.pts < 15 && s.stl >= 1.1) return 'lockdown';
    if (shooter && (p.three >= p.mid || p.hnd < .78)) return 'sniper';
    if (p.hnd >= .78 && p.mid >= .72 && p.mid >= p.lay - .06) return 'creator';
    if (p.lay >= .72 && p.spd >= .73 && p.lay >= p.mid || p.dunk >= .78) return 'slasher';
    if (!guard) return 'twoway';
    return p.def > p.mid && p.def > p.hnd ? 'lockdown' : p.lay > p.mid ? 'slasher' : 'creator';
  }
  // 只配通用手动徽章。hustle、pogo、fakes、接投与团队徽章由引擎派生。
  function badges(p, type, s, defense) {
    const chosen = new Set();
    const add = (name, ok) => { if (ok) chosen.add(name); };
    add('clamps', defense && type !== 'rim');
    add('tight', ['creator', 'playmaker'].includes(type) && p.hnd >= .69);
    add('dream', type === 'post' && p.ext?.[2] >= 58);
    add('rim', type === 'rim' && (p.blk >= .58 || defense));
    add('clamps', ['lockdown', 'threeD', 'twoway'].includes(type) && p.def >= .67);
    add('quick', ['sniper', 'stretch', 'threeD'].includes(type) && p.three >= .72);
    add('acrobat', type === 'slasher' && p.lay >= .72 && s.games >= 10);
    add('launch', type === 'lob' && p.vert >= .70);
    add('bully', ['post', 'pointC', 'glass'].includes(type) && p.str >= .73);
    add('pick', p.stl >= .68 && s.stl >= 1.4);
    add('quick', type === 'twoway' && p.mid >= .72);
    add('motor', type === 'glass' && s.reb >= 7);
    add('motor', type === 'twoway' && p.sta >= .8 && s.min >= 20);
    add('deadeye', p.three >= .80 && s.three >= 3 && s.accuracy >= .36);
    add('poster', p.dunk >= .85 && p.vert >= .76);
    add('pullup', type === 'creator' && p.mid >= .81 && p.hnd >= .8);
    add('fade', p.sig?.[2] >= .80 && p.mid >= .76);
    add('clamps', p.def >= .84);
    add('motor', p.sta >= .84 && s.min >= 32);
    return Array.from(chosen).slice(0, p.legend ? 4 : p.ovr >= 82 ? 3 : p.ovr >= 74 ? 2 : 1);
  }

  // 以球员 ID 区分同姓与同名球员。每列依次为电脑打法、比赛路线、中文名、英文名与手配徽章。
  // 三分线设立之前的卡按当季真实的中投、内线和组织侧重选路线，不把缺省的三分统计解释为射程。
  const milestones = {
    // 延续原卡的电脑打法、基础徽章与能力，用专属体现代表性贡献。
    couside01: ['post', 'post', '禁区强吃', 'Cousins Power Post', 'bully dream'],
    willide01: ['playmaker', 'dish', '德隆分球', 'Deron Split Pass'],
    sprewla01: ['playmaker', 'slash', '狂人冲筐', 'Spree Drive', 'clamps tight pick'],
    walkeke02: ['creator', 'lift', '变向急停', 'Kemba Pull Up'],
    mariosh01: ['twoway', 'help', '骇客扫荡', 'Matrix Help', 'motor pick launch'],
    roybr01: ['creator', 'elbow', '玫瑰城中投', 'Roy Midrange'],
    iguodan01: ['twoway', 'wing', '侧翼封锁', 'Iguodala Wing Stop', 'clamps pick launch'],
    rondora01: ['playmaker', 'feed', '隆指导喂饼', 'Rondo Inside Feed', 'tight pick clamps'],
    stojape01: ['sniper', 'catch', '佩贾接投', 'Peja Quick Release', 'deadeye quick'],
    blaylmo01: ['playmaker', 'press', '鹰眼逼防', 'Mookie Pressure', 'clamps tight pick'],
    chambto01: ['post', 'finish', '钱伯斯飞跃', 'Chambers Flight'],
    willilo02: ['creator', 'lift', '路威急停', 'Lou Pull Up'],
    jonesed02: ['threeD', 'wing', '外线追防', 'Jones Perimeter', 'clamps quick pick'],
    bakervi01: ['post', 'pivot', '低位翻身', 'Baker Pivot'],
    ricegl01: ['sniper', 'range', '莱斯远炮', 'Rice Range'],
    schrede01: ['pointC', 'dish', '高位策应', 'Schrempf Kickout'],
    vanlino01: ['playmaker', 'press', '风城紧逼', 'Stormin Pressure'],
    birdsot01: ['slasher', 'elbow', '鸟鸣中投', 'Birdsong Touch'],
    lucasma01: ['glass', 'board', '禁区拼抢', 'Lucas Glass'],
    lovebo01: ['glass', 'elbow', '甜心中投', 'Love Midrange'],
    crawfja01: ['creator', 'lift', '运球急停', 'Jamal Handle', 'ankle stepper'],
    willibu01: ['rim', 'board', '巴克争板', 'Buck Rebound'],
    roundda01: ['rim', 'paint', '鹰巢护筐', 'Roundfield Paint'],
    cheniph01: ['creator', 'elbow', '切尼尔跳投', 'Chenier Jumper', 'tight pick pullup'],
    garmadi01: ['creator', 'elbow', '加马克中投', 'Garmaker Midrange'],
    seymopa01: ['playmaker', 'dish', '西摩分球', 'Seymour Pass'],
    piercri01: ['creator', 'finish', '替补强攻', 'Ricky Instant Offense'],
    maxwece01: ['twoway', 'post', '绿军低位', 'Maxwell Post'],
    silaspa01: ['glass', 'board', '贴身争板', 'Silas Glass'],
    bowenbr01: ['threeD', 'wing', '鲍文锁翼', 'Bowen Lock', 'clamps quick'],
    allento01: ['lockdown', 'press', '第一防线', 'Grindfather Pressure', 'clamps pick'],
    chanedo01: ['lockdown', 'wing', '长臂盯防', 'Chaney Stop'],
    loveke01: ['stretch', 'outlet', '长传快攻', 'Outlet Pass', 'deadeye bully'],
    lowryky01: ['playmaker', 'press', '后场压迫', 'Backcourt Pressure', 'pick tight clamps'],
    paulch01: ['playmaker', 'dish', '蜂群穿针', 'Open Man', 'tight pick pullup'],
    westbru01: ['slasher', 'slash', '雷霆冲筐', 'Thunder Drive', 'acrobat launch motor'],
    rosede01: ['slasher', 'finish', '玫瑰拉杆', 'Rose Finish', 'acrobat ankle tight'],
    griffbl01: ['lob', 'roll', '快船起飞', 'Power Roll', 'poster launch bully'],
    walljo01: ['playmaker', 'outlet', '快攻领传', 'Fast Break Lead', 'tight launch pick'],
    aldrila01: ['post', 'elbow', '肘区高点', 'High Release', 'fade dream'],
    howardw01: ['rim', 'paint', '魔兽禁区', 'Paint Wall', 'rim poster bully'],
    johnsjo02: ['creator', 'lift', '单打急停', 'Isolation Pull-Up', 'tight pullup stepper'],
    gasolma01: ['pointC', 'dish', '高位分球', 'High Post Pass', 'rim bully'],
    chandty01: ['lob', 'board', '篮下拼抢', 'Rim Rebound', 'rim launch'],
    noahjo01: ['pointC', 'dish', '弧顶策应', 'High Post Hub', 'rim motor'],
    gasolpa01: ['post', 'pivot', '低位转身', 'Low Post Pivot', 'dream rim'],
    parketo01: ['slasher', 'finish', '禁区抛投', 'Teardrop', 'acrobat tight'],
    artesro01: ['lockdown', 'wing', '侧翼铁闸', 'Wing Lock', 'clamps pick bully'],
    boshch01: ['post', 'elbow', '龙王中投', 'Elbow Jumper', 'fade quick'],
    stoudam01: ['lob', 'roll', '小霸王顺下', 'Power Finish', 'launch poster'],
    billuch01: ['playmaker', 'range', '关键远投', 'Big Shot', 'clutch tight deadeye'],
    onealje01: ['rim', 'help', '弱侧封堵', 'Weak Side Help', 'rim dream'],
    cambyma01: ['rim', 'help', '协防长臂', 'Help Block', 'rim motor'],
    hillgr01: ['twoway', 'dish', '锋线传导', 'Point Forward', 'tight acrobat'],
    arenagi01: ['creator', 'range', '零号远投', 'Agent Zero', 'limitless pullup tight'],
    hardaan01: ['playmaker', 'feed', '便士妙传', 'Penny Pass', 'tight ankle acrobat'],
    mournal01: ['rim', 'paint', '禁区封锁', 'Rim Protection', 'rim bully'],
    webbech01: ['pointC', 'elbow', '高位干拔', 'High Post Jumper', 'dream pullup'],
    kukocto01: ['playmaker', 'dish', '侧翼分球', 'Wing Playmaker', 'tight quick'],
    divacvl01: ['pointC', 'feed', '内线传切', 'High Low Feed', 'dream rim'],
    hardati01: ['playmaker', 'dish', '变向分球', 'Crossover Pass', 'ankle tight'],
    kempsh01: ['lob', 'slash', '雨人冲筐', 'Reign Drive', 'poster launch rim'],
    sabonar01: ['pointC', 'dish', '中锋视野', 'Center Vision', 'bully dream'],
    ewingpa01: ['rim', 'paint', '纽约护筐', 'New York Anchor', 'rim dream fade'],
    richmmi01: ['creator', 'range', '国王远投', 'Kings Range', 'deadeye pullup'],
    mullich01: ['creator', 'catch', '左手接投', 'Lefty Catch', 'quick deadeye'],
    johnske02: ['playmaker', 'feed', '太阳突分', 'Drive And Feed', 'tight acrobat'],
    dumarjo01: ['twoway', 'wing', '活塞盯防', 'Wing Pressure', 'clamps quick'],
    pricema01: ['playmaker', 'range', '弧顶冷箭', 'Above The Break', 'deadeye quick tight'],
    marcisa01: ['slasher', 'slash', '强侧突破', 'Strong Side Drive', 'acrobat bully'],
    parisro01: ['post', 'post', '酋长勾手', 'Chief Hook', 'dream rim'],
    riverdo01: ['playmaker', 'feed', '底线输送', 'Inside Feed', 'pick tight'],
    roberal01: ['lockdown', 'press', '持球压制', 'Ball Pressure', 'pick clamps'],
    daughbr01: ['post', 'pivot', '低位脚步', 'Post Footwork', 'dream bully'],
    worthja01: ['slasher', 'slash', '快攻切入', 'Fast Break Cut', 'launch acrobat'],
    cheekma01: ['playmaker', 'press', '贴身盯防', 'On Ball Defense', 'pick clamps tight'],
    eatonma01: ['rim', 'paint', '犹他屏障', 'Utah Wall', 'rim bully'],
    kingbe01: ['creator', 'lift', '纽约急拔', 'New York Pull-Up', 'pullup quick'],
    petrodr01: ['sniper', 'catch', '跑位快投', 'Quick Catch', 'quick deadeye'],
    daviswa03: ['creator', 'elbow', '轻盈中投', 'Soft Jumper', 'quick pullup'],
    sampsra01: ['rim', 'help', '双塔协防', 'Twin Tower Help', 'rim launch'],
    dantlad01: ['post', 'pivot', '背身强攻', 'Back Down', 'bully dream'],
    englial01: ['creator', 'elbow', '丹佛中投', 'Denver Jumper', 'quick pullup'],
    moncrsi01: ['lockdown', 'press', '雄鹿锁防', 'Bucks Pressure', 'clamps pick'],
    sikmaja01: ['post', 'pivot', '西克马转身', 'Sikma Pivot', 'dream fade'],
    coopemi01: ['lockdown', 'wing', '湖人封线', 'Wing Denial', 'clamps pick'],
    johnsde01: ['lockdown', 'press', '后卫紧逼', 'Guard Pressure', 'clamps pick'],
    johnsma01: ['slasher', 'bank', '斜侧切入', 'Angle Cut', 'acrobat launch'],
    gilmoar01: ['post', 'post', '左手勾射', 'Left Hook', 'rim bully'],
    waltobi01: ['pointC', 'help', '开拓者协防', 'Blazers Help', 'rim motor'],
    jonesbo01: ['twoway', 'help', '弱侧补位', 'Weak Side Cover', 'clamps rim pick'],
    wilkeja01: ['creator', 'catch', '底线接投', 'Baseline Catch', 'quick'],
    isselda01: ['post', 'elbow', '高位跳投', 'High Post Shot', 'quick motor'],
    architi01: ['playmaker', 'dish', '小个穿针', 'Tiny Dimes', 'tight acrobat motor'],
    laniebo01: ['post', 'post', '左手低勾', 'Low Hook', 'bully dream rim'],
    thompda01: ['slasher', 'slash', '天行者起飞', 'Skywalker', 'launch poster'],
    westppa01: ['creator', 'finish', '错步终结', 'Off Step Finish', 'acrobat tight'],
    cowenda01: ['glass', 'board', '绿军冲板', 'Celtic Glass', 'motor bully'],
    haywosp01: ['post', 'roll', '篮下强起', 'Inside Power', 'bully launch'],
    murphca01: ['playmaker', 'lift', '小个急停', 'Quick Stop', 'tight pullup'],
    dandrbo01: ['twoway', 'bank', '侧翼切入', 'Wing Cut', 'clamps quick'],
    mcginge01: ['twoway', 'board', '强力争板', 'Power Rebound', 'bully pick'],
    collido01: ['creator', 'catch', '绕出接投', 'Curl Jumper', 'quick'],
    tomjaru01: ['creator', 'elbow', '火箭中投', 'Houston Jumper', 'quick motor'],
    unselwe01: ['glass', 'outlet', '长传反击', 'Outlet Break', 'bully motor'],
    whitejo01: ['creator', 'lift', '绿军急停', 'Boston Pull-Up', 'pullup motor'],
    barryri01: ['creator', 'lift', '金州拔投', 'Golden State Pull-Up', 'quick pullup pick'],
    jacksph01: ['glass', 'board', '替补冲板', 'Second Unit Glass', 'motor'],
    maravpe01: ['creator', 'lift', '手枪急停', 'Pistol Pull-Up', 'ankle tight pullup'],
    monroea01: ['slasher', 'finish', '珍珠拉杆', 'Pearl Finish', 'ankle acrobat'],
    scottch01: ['creator', 'slash', '太阳快攻', 'Suns Drive', 'tight acrobat'],
    goodrga01: ['creator', 'elbow', '左手中投', 'Lefty Midrange', 'quick pullup'],
    hudsolo01: ['creator', 'catch', '老鹰接投', 'Atlanta Catch', 'quick pick'],
    bingda01: ['creator', 'lift', '活塞干拔', 'Detroit Jumper', 'tight pullup'],
    bradlbi01: ['playmaker', 'dish', '转移球', 'Swing Pass', 'quick'],
    thurmna01: ['glass', 'board', '篮板支柱', 'Glass Anchor', 'rim motor'],
    cunnibi01: ['slasher', 'slash', '袋鼠切入', 'Kangaroo Drive', 'launch motor'],
    hawkico01: ['slasher', 'finish', '长臂挑篮', 'Long Reach', 'acrobat launch'],
    nelsodo01: ['post', 'bank', '侧面擦板', 'Side Bank', 'quick'],
    rileypa01: ['creator', 'catch', '弱侧接投', 'Weak Side Catch', 'quick'],
    sloanje01: ['lockdown', 'wing', '公牛封线', 'Chicago Defense', 'clamps motor'],
    adelmri01: ['playmaker', 'dish', '开拓者调度', 'Portland Swing', 'tight'],
    beatyze01: ['post', 'post', '内线高举', 'High Finish', 'dream bully'],
    bellawa01: ['post', 'post', '篮下高点', 'High Point', 'bully motor'],
    walkech01: ['creator', 'bank', '斜角强攻', 'Angle Attack', 'quick'],
    wilkele01: ['playmaker', 'feed', '西雅图分球', 'Seattle Feed', 'tight'],
    barnedi01: ['creator', 'elbow', '左手跳投', 'Lefty Jumper', 'quick pullup'],
    debusda01: ['twoway', 'help', '前场协防', 'Forward Cover', 'clamps bully'],
    lucasje01: ['glass', 'board', '落点预判', 'Rebound Read', 'motor bully'],
    reedwi01: ['post', 'post', '队长强攻', 'Captain Finish', 'dream bully'],
    greerha01: ['creator', 'lift', '费城急停', 'Philly Pull-Up', 'quick pullup'],
    johnsgu01: ['glass', 'board', '高空争板', 'High Rebound', 'launch bully'],
    sandeto01: ['twoway', 'help', '绿军补位', 'Celtic Cover', 'clamps'],
    attleal01: ['lockdown', 'press', '贴身压迫', 'Tight Pressure', 'clamps'],
    howelba01: ['post', 'roll', '近筐挤位', 'Inside Position', 'bully'],
    thornro01: ['creator', 'catch', '空位接投', 'Open Catch', 'quick'],
    gueriri01: ['slasher', 'finish', '纽约突破', 'New York Drive', 'tight acrobat'],
    ohldo01: ['creator', 'lift', '急停中投', 'Stop And Pop', 'pullup'],
    rodgegu01: ['playmaker', 'dish', '后场指挥', 'Court Vision', 'tight'],
    embrywa01: ['glass', 'board', '禁区卡位', 'Paint Rebound', 'bully'],
    jonessa01: ['creator', 'bank', '斜角打板', 'Angle Bank', 'quick clutch'],
    larusru01: ['post', 'bank', '底线强打', 'Baseline Attack', 'bully'],
    costela01: ['playmaker', 'dish', '外线调度', 'Perimeter Pass', 'tight'],
    joneskc01: ['lockdown', 'press', '绿军紧逼', 'Boston Pressure', 'clamps'],
    golato01: ['twoway', 'outlet', '篮板长传', 'Long Outlet', 'motor'],
    hagancl01: ['post', 'post', '侧身勾手', 'Side Hook', 'dream'],
    twymaja01: ['creator', 'lift', '皇家急拔', 'Royals Jumper', 'quick pullup'],
    heinsto01: ['post', 'pivot', '肘区转身', 'Post Turn', 'dream'],
    lovelcl01: ['post', 'post', '中锋勾射', 'Center Hook', 'bully'],
    ramsefr01: ['slasher', 'slash', '替补快攻', 'Sixth Man Drive', 'acrobat'],
    schaydo01: ['post', 'elbow', '高弧中投', 'High Arc', 'quick motor'],
    shuege01: ['playmaker', 'dish', '底特律分球', 'Detroit Pass', 'tight motor'],
    leonasl01: ['playmaker', 'feed', '近筐直塞', 'Post Entry', 'tight'],
    arizipa01: ['creator', 'lift', '高点跳投', 'Elevated Jumper', 'quick motor'],
    braunca01: ['playmaker', 'elbow', '纽约中投', 'New York Midrange', 'quick'],
    foustla01: ['glass', 'board', '韦恩堡冲板', 'Fort Wayne Glass', 'bully'],
    sharmbi01: ['creator', 'catch', '绿军快投', 'Boston Release', 'quick'],
    lloydea01: ['twoway', 'board', '前锋拼抢', 'Forward Rebound', 'motor'],
    martisl01: ['playmaker', 'feed', '湖人喂球', 'Lakers Feed', 'tight'],
    mcguidi01: ['playmaker', 'dish', '纽约调度', 'New York Swing', 'tight'],
    yardlge01: ['slasher', 'finish', '侧翼终结', 'Wing Finish', 'acrobat motor'],
    johnsne01: ['post', 'post', '转身勾手', 'Turn Hook', 'dream motor'],
    macaued01: ['pointC', 'feed', '中路策应', 'Center Feed', 'dream'],
    mikkeve01: ['post', 'roll', '湖人强攻', 'Lakers Inside', 'bully'],
    cliftna01: ['glass', 'board', '纽约拼板', 'New York Rebound', 'bully'],
    gallaha01: ['glass', 'board', '铁人争板', 'Iron Rebound', 'motor'],
    houbrbo01: ['post', 'post', '禁区勾射', 'Paint Hook', 'dream'],
    phillan01: ['playmaker', 'outlet', '勇士长传', 'Warriors Outlet', 'tight motor'],
    risenar01: ['glass', 'board', '皇家冲板', 'Royals Rebound', 'bully'],
    stokema01: ['pointC', 'dish', '前场组织', 'Frontcourt Pass', 'bully motor'],
    hannual01: ['glass', 'board', '卡位拼板', 'Box Out', 'bully'],
    wanzebo01: ['creator', 'elbow', '皇家中投', 'Royals Midrange', 'quick'],
    coopech01: ['glass', 'board', '侧翼争板', 'Wing Rebound', 'motor'],
    mikange01: ['post', 'post', '麦肯勾手', 'Mikan Hook', 'dream bully'],
    barksdo01: ['post', 'bank', '侧面强攻', 'Side Attack', 'bully'],
    daviebo01: ['playmaker', 'dish', '皇家分球', 'Royals Pass', 'tight'],
    pollaji01: ['slasher', 'slash', '湖人切入', 'Lakers Cut', 'launch'],
    fulksjo01: ['creator', 'lift', '先锋跳投', 'Jump Shot', 'quick pullup'],
    holzmre01: ['playmaker', 'feed', '皇家直传', 'Royals Feed', 'tight']
  };

  function profile(p) {
    if (!p?.historical || p.team !== 'LEG') return null;
    const guard = /后卫/.test(p.pos), big = /中锋|大前/.test(p.pos);
    const s = season(p);
    const id = p.key.slice(1), defense = defenders.has(id);
    const mark = p.legend === true ? milestones[id] : null;
    const classic = !p.legend && specialists[id];
    const type = mark?.[0] || classic?.[0] || role(p, s, guard, big, defense);
    const skill = mark ? signature(p.key, mark[1], mark[2], mark[3]) : null;
    const assigned = (mark?.[4] || classic?.[1])?.split(' ') || badges(p, type, s, defense);
    const stopper = type === 'threeD' || type === 'lockdown' || skill?.route === 'wing' || skill?.route === 'press';
    const honors = !big && stopper ? perimeterHonors[id] || (defense ? 1 : 0) : 0;
    const def = honors ? Math.max(p.def ?? 0, Math.min(96,80+2*honors)/100) : p.def;
    return { roleType: type, badges: assigned, skill, def, r5: teamwork({...p,def}, s, guard, big) };
  }

  function apply(players) {
    for (const p of players) {
      const spec = profile(p);
      if (!spec) continue;
      p.roleType = spec.roleType;
      p.def = spec.def;
      p.badges = spec.badges;
      if (spec.skill) p.skill = spec.skill;
      else delete p.skill;
      PH.R5.P[p.key] = spec.r5;
    }
    return players;
  }
  PH.historySkills = { apply, profile };
})(window.PH = window.PH || {});
