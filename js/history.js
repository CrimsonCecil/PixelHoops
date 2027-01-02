// 历史球员按身份收录，每季球队引用同一个人。只在查看或上场时建立赛季版本。
(function (PH) {
  'use strict';
  const raw = PH.historyData, RX = PH.RX;
  const teams = RX.teams, current = Object.keys(teams).filter(k => k !== 'LEG');
  const positions = ['控球后卫','得分后卫','小前锋','大前锋','中锋'];
  const top = new Set(raw.top), periods = new Map(), aliases = new Map(), stops = new Map();
  const past = {
    BRK:'BKN', PHO:'PHX', CHO:'CHA', NJN:'BKN 新泽西 篮网 #002a60 #ce1141', SEA:'OKC 西雅图 超音速 #00653a #f6c548',
    VAN:'MEM 温哥华 灰熊 #016f77 #e45043', CHH:'CHA 夏洛特 黄蜂 #00788c #462a74', NOH:'NOP 新奥尔良 黄蜂 #008ca8 #ffd34e',
    NOK:'NOP 新奥尔良/俄城 黄蜂 #008ca8 #ffd34e', WSB:'WAS 华盛顿 子弹', CAP:'WAS 首都 子弹', BAL:'WAS 巴尔的摩 子弹',
    KCK:'SAC 堪萨斯城 国王 #2455a0 #e33b40', KCO:'SAC 堪萨斯城/奥马哈 国王 #2455a0 #e33b40', CIN:'SAC 辛辛那提 皇家', ROC:'SAC 罗切斯特 皇家',
    SDC:'LAC 圣迭戈 快船', NOJ:'UTA 新奥尔良 爵士', BUF:'LAC 布法罗 勇敢者', NYN:'BKN 纽约 篮网',
    SFW:'GSW 旧金山 勇士', PHW:'GSW 费城 勇士', SDR:'HOU 圣迭戈 火箭', MLH:'ATL 密尔沃基 老鹰',
    STL:'ATL 圣路易斯 老鹰', TRI:'ATL 三城 黑鹰', CHZ:'WAS 芝加哥 西风', CHP:'WAS 芝加哥 包装工',
    SYR:'PHI 锡拉丘兹 民族', MNL:'LAL 明尼阿波利斯 湖人 #6598c4 #ffcc41', FTW:'DET 韦恩堡 活塞',
    BLB:'- 巴尔的摩 子弹', INO:'- 印第安纳波利斯 奥林匹亚', WSC:'- 华盛顿 国会', AND:'- 安德森 包装工',
    CHS:'- 芝加哥 雄鹿', DNN:'- 丹佛 掘金', SHE:'- 希博伊根 红人', STB:'- 圣路易斯 轰炸机',
    WAT:'- 滑铁卢 老鹰', INJ:'- 印第安纳波利斯 喷气机', PRO:'- 普罗维登斯 蒸汽压路机',
    CLR:'- 克利夫兰 反叛者', DTF:'- 底特律 猎鹰', PIT:'- 匹兹堡 铁人', TRH:'- 多伦多 哈士奇'
  };
  const season = y => (y - 1) + '–' + String(y).slice(-2);
  const yearOf = id => +id.slice(0,4);
  const historic = id => !!id && Object.hasOwn(raw.clubs,id);
  const clubIds = Object.keys(raw.clubs).sort((a,b)=>yearOf(b)-yearOf(a)||a.localeCompare(b));
  const featured = ('1996CHI 2001LAL 2017GSW 2013MIA 2016CLE 2008BOS 2004DET 2011DAL 1995HOU 2014SAS 1986BOS 1987LAL 2001PHI 1998UTA 2000TOR 1996SEA 1972LAL 1965BOS 1983PHI 1995ORL 2005PHO 2019TOR 2021MIL 2023DEN 2025OKC').split(' ').filter(historic);
  const logo = id => teams[id]?.logo || id;
  function club(id) {
    const y = yearOf(id), code = id.slice(4);
    const [modern,city,name,jersey,trim] = (past[code] || code).split(' ');
    const base = teams[modern] || { jersey:'#294562', shorts:'#243650', trim:'#ffd378', num:'#ffffff' };
    const team = { ...base, name:name || (code==='CHA' ? '山猫' : base.name),
      city:city || base.city, logo:modern, year:y, code };
    if (jersey) Object.assign(team,{jersey,shorts:jersey,trim,num:'#ffffff'});
    if (code==='CHA') Object.assign(team,{jersey:'#e35521',shorts:'#e35521',trim:'#143b63',num:'#ffffff'});
    if (code==='CLE' && y>=1984 && y<=1994) Object.assign(team,{jersey:'#144b9f',shorts:'#144b9f',trim:'#ee7027',num:'#ffffff'});
    if (code==='DET' && y>=1997 && y<=2001) Object.assign(team,{jersey:'#007c81',shorts:'#007c81',trim:'#ec703a',num:'#ffffff'});
    if (code==='UTA' && y<=2004) Object.assign(team,{jersey:'#57318b',shorts:'#57318b',trim:'#f5c44b',num:'#ffffff'});
    if (code==='TOR' && y<=2005) Object.assign(team,{jersey:'#53348a',shorts:'#53348a',trim:'#ce1141',num:'#ffffff'});
    return team;
  }
  for (const id of clubIds) {
    const t=club(id);
    // 旧版使用 Object.keys(teams) 遍历现役联盟，历史队另从 clubIds 选取。
    Object.defineProperty(teams,id,{value:t});
    if (!periods.has(t.year)) periods.set(t.year,[]);
    periods.get(t.year).push(id);
    for (const row of raw.clubs[id]) {
      const key=row[0];
      if (!stops.has(key)) stops.set(key,[]);
      stops.get(key).push(id);
    }
  }
  // 离线按球员编号、赛季和球队匹配。固定长度字段与球队行一一对应，
  // 排序直接读取单项，不用生成全库的赛季卡或复制代表年的团队能力。
  const width=raw.fields.length+PH.R5.F.length;
  const offsets=new WeakMap(), peaks=new Map();
  for (const id of clubIds) raw.clubs[id].forEach((row,i)=>offsets.set(row,i*width));
  function value(id,row,i) {
    return raw.profiles[id].charCodeAt(offsets.get(row)+i)-35;
  }
  const scale=(name,v)=>v/(name==='ft'||name==='drawFoul'?99:100);
  function readRatings(a,id,row) {
    raw.fields.forEach((f,i)=>a[f]=scale(f,value(id,row,i)));
    PH.R5.P[a.key]=PH.R5.F.map((f,i)=>value(id,row,raw.fields.length+i));
    PH.R2K.FT[a.key]=[Math.round(a.ft*99),Math.round(a.drawFoul*99)];
    a.sig={hook:a.hook,flo:a.flo,fade:a.fade};
  }
  function applyPeak(a) {
    const id=raw.legacy[a.key]?.[1] || peaks.get(a.key);
    if (!id) return;
    const row=raw.clubs[id].find(r=>r[0]===a.key);
    readRatings(a,id,row);
    a.ovr=row[1];
    a.tier=a.ovr>=90?'star':a.ovr>=79?'mid':'avg';
    a.star=a.ovr>=90;
  }
  function build(row) {
    const [key,en,full,name,extra,inches,pounds,y,ab,num,i,s,ovr,flags,phase] = row;
    const [g,,pts]=s, big=i>2, height=inches*.0254, mass=pounds||Math.round(24.5*height*height/.45359237);
    const muscle=mass-2.55*inches;
    const id=y+ab, label=teams[id]?.name || teams[ab]?.name || ab;
    const player={key,en,full,name,team:'LEG',historical:true,playoffs:phase==='po',legend:!!(flags&1),hall:!!(flags&4),peakYear:y,
      peakTeam:id,pos:positions[i],num,ovr,stats:s,h:height,bw:Math.max(.78,Math.min(1.4,mass/222)),wing:1,
      matchKit:teams[id]||teams[ab]||club(id),badges:[],dpk:big?'big':i<2?'std':'wing',
      desc:season(y)+' '+label+' · '+(phase==='po'?'季后赛 ':'')+g+' 场 · 场均 '+(pts/Math.max(g,1)).toFixed(1)+' 分',
      skin:'#aa7350',hair:'#271d18',style:'short',beard:''};
    peaks.set(key,id);
    applyPeak(player);
    player.form=big?'high':player.three>=.78?'quick':'std';
    player.sig=[player.hook,player.flo,player.fade];
    player.ext=['close','sdunk','post','intD','oreb','dreb'].map(f=>Math.round(player[f]*100));
    PH.measurements[key]=[inches,mass];
    PH.buildTags[key]=muscle<-15?'lean':muscle<13?'balanced':muscle<36?'muscular':'heavy';
    RX.directory[key]=[en,0]; aliases.set(key,extra);
    return player;
  }
  // 权重覆盖同一入口的默认值，不解锁动作或增加命中。未列球员用比赛引擎按打法推导。
  const finishing = {
    hparketo01:{floater:3.1,spin:1.9,dunk:.05,reverse:1.6},
    harchiti01:{floater:1.85,reverse:2,clutch:1.5,dunk:.09},
    hmonroea01:{clutch:2.2,reverse:2.1,spin:2.35,dunk:.32},
    hgoodrga01:{pull:2.1,floater:1.5,dunk:.15},
    hbilluch01:{pull:1.9,hop:1.35,floater:1.25,dunk:.29},
    hpaulch01:{floater:1.75,pull:2.2,reverse:1.35,dunk:.25},
    hrosede01:{clutch:2.65,reverse:2.2,hop:1.8,spin:1.7,floater:1.55},
    hwestbru01:{dunk:2.3,hop:1.9,clutch:1.55,floater:.68},
    hgriffbl01:{dunk:2.7,spin:1.6,hop:1.5,floater:.3},
    hhowardw01:{dunk:2.8,spin:1.35,reverse:.65,floater:.18},
    hwalljo01:{reverse:1.95,clutch:1.8,spin:1.5,dunk:1.45},
    haldrila01:{pull:2.3,spin:1.45,hop:.8,dunk:.85},
    hhillgr01:{spin:2.3,reverse:1.75,dunk:1.45},
    hhardaan01:{reverse:1.8,clutch:1.7,pull:1.5},
    hhardati01:{floater:1.7,spin:1.8,pull:2,dunk:.24},
    hkempsh01:{dunk:2.8,spin:1.8,floater:.25},
    hewingpa01:{pull:1.9,spin:1.7,dunk:1.5},
    hpricema01:{pull:2.05,floater:1.85,dunk:.18},
    hlowryky01:{pull:1.4,hop:1.7,reverse:1.45,dunk:.25},
    harenagi01:{pull:2,reverse:1.75,clutch:1.6},
    hkukocto01:{euro:1.9,reverse:1.6,floater:1.6}
  };
  Object.assign(RX.finish ||= {}, finishing);
  const added=raw.cards.map(build);
  PH.historySkills.apply(added);
  PH.historyLooks?.apply(added);
  RX.players.push(...added);
  const eraRoster = id => raw.clubs[id]?.map(r=>'y'+id+'_'+r[0]);
  // 跨队搜索只读赛季行。分页前不创建几万份档案、徽章和动作包。
  function editionPreview(ARCH,id,row,sort) {
    const [key,ovr,pos]=row;
    const info={key:'y'+id+'_'+key, pos:positions[pos], ovr};
    const i=raw.fields.indexOf(sort);
    if (sort!=='ovr') info[sort]=i>=0 ? scale(sort,value(id,row,i)) : ARCH[info.key][sort];
    return info;
  }
  // 同名球员不合并。队内评分由该年出场、贡献及奖项决定，保留原来的动作、专属和体型。
  function install(ARCH, packages=[], shootsLeft, derived) {
    for (const id of clubIds) for (const row of raw.clubs[id]) {
      const [baseKey,grade,pos,num,g,mp,pts,trb,ast,gs,phase] = row;
      const key='y'+id+'_'+baseKey;
      Object.defineProperty(ARCH,key,{configurable:true,get(){
        const base=ARCH[baseKey], year=yearOf(id);
        const ovr=grade;
        const label=season(year)+' '+teams[id].name;
        const a={...base,key,baseKey,year,team:'LEG',edition:id,ovr,num,pos:positions[pos],matchKit:teams[id],star:ovr>=90,
          tier:ovr>=90?'star':ovr>=79?'mid':'avg',recent:undefined,peakSeason:undefined,peakYear:year,peakTeam:id,
          playoffs:phase==='po',desc:label+' · '+(phase==='po'?'季后赛 ':'')+g+' 场 · 场均 '+(pts/Math.max(1,g)).toFixed(1)+' 分',seasonLine:{g,mp,pts,trb,ast,gs}};
        if (shootsLeft) a.lefty=shootsLeft(baseKey,year);
        // 基础卡可能被详情页或对局访问过。徽章必须按本赛季能力重新计算。
        delete a._bt;
        delete a._b5;
        delete a._b5o;
        // 扣篮资格取本赛季的能力。先打开基础卡也不能沿用它的单手、双手和花式扣篮包。
        delete a._dpk;
        delete a._dpkG;
        readRatings(a,id,row);
        a.badges=base.badges.filter(b=>!['pogo','hustle','fakes'].includes(b));
        derived(a);
        for (const pkg of packages) if (pkg[baseKey] != null) pkg[key]=pkg[baseKey];
        PH.measurements[key]=PH.measurements[baseKey];
        PH.buildTags[key]=PH.buildTags[baseKey];
        Object.defineProperty(ARCH,key,{value:a});
        return a;
      }});
    }
  }
  // 用年代队的简称，避免用今天的队徽指代迁址前的球队。
  function emblem(id) {
    const t=teams[id], mark=logo(id);
    if (historic(id) && (mark==='-' || teams[mark]?.city!==t.city || teams[mark]?.name!==t.name))
      return '<span aria-hidden="true" class="ma-monogram" style="--badge:'+t.jersey+'">'+t.code+'</span>';
    return '<img src="assets/teams/'+mark+'.svg" alt="">';
  }
  // 每位传奇只进一类，按技能实际触发方式划分。早期独立招式没有通用路线。
  const legendGroups = {
    create: ['组织传球','dish feed outlet nash'],
    shoot: ['外线接投','range catch rallen'],
    pull: ['急停中投','lift elbow kobe tmac rip'],
    drive: ['突破终结','slash finish barkley iverson carter ginobili'],
    post: ['内线进攻','post pivot bank roll shaq yao'],
    perimeter: ['外线防守','wing press'],
    paint: ['协防护筐','paint help mutombo'],
    rebound: ['卡位篮板','board rodman bwallace']
  };
  const groupsByRoute = new Map(Object.entries(legendGroups).flatMap(([group,[,routes]]) =>
    routes.split(' ').map(route => [route,group])));
  function legendGroup(a) {
    return groupsByRoute.get(a.skill?.type==='legacy' ? a.skill.route : a.key);
  }
  PH.history={applyPeak,featured,legendGroups,legendGroup,emblem,install,editionPreview,top,stops,aliases,periods,clubIds,current,season,yearOf,logo,historic,eraRoster,
    active:a=>a.team!=='LEG'&&a.team!=='FA',
    legend:a=>!a.edition&&a.team==='LEG'&&(!a.historical||a.legend),
    describe:id=>season(yearOf(id))+' '+teams[id].city+teams[id].name,
    title:a=>a.playoffs?season(a.peakYear)+' '+teams[a.peakTeam].name+' · 季后赛':a.edition?season(a.year)+' '+teams[a.edition].name:a.historical?(a.legend?'传奇':'历史')+' · '+(teams[a.peakTeam]?.name||''):''
  };
})(window.PH);
