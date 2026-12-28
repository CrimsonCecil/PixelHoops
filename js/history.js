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
  const cap = (n,a=1,b=97) => Math.min(b,Math.max(a,Math.round(n)));
  const ability = (n,a=25,b=96) => cap(n,a,b)/100;
  function build(row) {
    const [key,en,full,name,extra,inches,pounds,y,ab,num,i,s,ovr,flags,phase] = row;
    const [g,mp,pts,trb,ast,stl,blk,tpa,tpm,fg,fga,ft,fta]=s;
    const guard=i<2, big=i>2, height=inches*.0254, mass=pounds||Math.round(24.5*height*height/.45359237);
    const minutes=mp??g*22, prior=160, per=(value,mean)=>value==null?mean:(36*value+prior*mean)/(Math.max(0,minutes)+prior);
    const score=per(pts,12), boards=per(trb,big?8:4), assists=per(ast,i===0?5:2);
    const steals=per(stl,guard?1.25:.94), blocks=per(blk,big?1.15:.35);
    const touch=((ft||0)+24*(big?.68:.77))/((fta||0)+24);
    const extraSkill=ovr-75, muscle=mass-2.55*inches;
    const outside=tpa>=12 ? 42+75*((tpm+12)/(tpa+36))+Math.min(14,per(tpa,1)*1.7)
      : (y<1980 ? (guard?63:big?38:56)+(touch-.70)*72 : (big?34:60)+(touch-.70)*55);
    const reach=inches-77;
    const rim=cap(45+12*blocks+1.25*reach+(big?7:0)+extraSkill*.45,41,96);
    const offensive=cap(28+boards*3.4+(big?9:0),28,95), defensive=cap(37+boards*3.65+(big?6:0),42,96);
    const close=cap(61+score*.66+(big?5:1)+extraSkill*.38,63,97);
    const id=y+ab, label=teams[id]?.name || teams[ab]?.name || ab;
    const player={key,en,full,name,team:'LEG',historical:true,playoffs:phase==='po',legend:!!(flags&1),hall:!!(flags&4),peakYear:y,
      peakTeam:id,pos:positions[i],num,ovr,stats:s,h:height,bw:Math.max(.78,Math.min(1.4,mass/222)),wing:1,
      matchKit:teams[id]||teams[ab]||club(id),badges:[],form:big?'high':outside>=78?'quick':'std',dpk:big?'big':guard?'std':'wing',
      desc:season(y)+' '+label+' · '+(phase==='po'?'季后赛 ':'')+g+' 场 · 场均 '+(pts/Math.max(g,1)).toFixed(1)+' 分',
      three:ability(outside+.14*extraSkill,29),mid:ability(55+(touch-.55)*55+score*.42+extraSkill*.45),
      lay:ability(62+score*.62+extraSkill*.48+(guard?4:0)),dunk:ability(48+reach*2.4+extraSkill*.8+(big?8:2),27),
      spd:ability(78-reach*1.65+extraSkill*.46,50),acc:ability(77-reach*1.75+extraSkill*.56,48),
      hnd:ability((guard?69:big?46:61)+assists*1.8+extraSkill*.42),str:ability(59+reach*1.6+muscle*.24+extraSkill*.45),
      def:ability(55+steals*7+extraSkill*.59-(big?4:0),54,94),blk:ability(28+reach*2+blocks*14+extraSkill*.58),
      stl:ability(44+steals*12+extraSkill*.50),vert:ability(66+blocks*3+extraSkill*.48,48,94),
      sta:ability(72+Math.min(37,minutes/Math.max(1,g))*.4+extraSkill*.36,71,96),
      sig:[ability((big?48:19)+score*.7+extraSkill),ability((guard?55:38)+assists+extraSkill),ability(32+score+extraSkill)],
      ext:[close,cap(36+reach*3+(big?13:0)+extraSkill),cap(40+reach*2.5+score*.45+extraSkill),rim,offensive,defensive],
      skin:'#aa7350',hair:'#271d18',style:'short',beard:''};
    PH.measurements[key]=[inches,mass];
    PH.buildTags[key]=muscle<-15?'lean':muscle<13?'balanced':muscle<36?'muscular':'heavy';
    PH.R2K.FT[key]=[cap(touch*99,36,98),cap(54+per(fta,3)*3+extraSkill*.48,44,93)];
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
  const rating = (base,year,grade) => base.peakSeason===season(year).replace('–','-') ? base.ovr : grade;
  const adjusted = (base,item,delta) => delta ? ability(base[item]*100+delta*(item==='str'||item==='spd'?.25:.68),12,99) : base[item];
  function editionPreview(ARCH,id,[key,grade,pos],sort) {
    const base=ARCH[key], ovr=rating(base,yearOf(id),grade);
    const info={key:'y'+id+'_'+key, pos:positions[pos], ovr};
    if (sort!=='ovr') info[sort]=adjusted(base,sort,ovr-base.ovr);
    return info;
  }
  // 同名球员不合并。队内评分由该年出场、贡献及奖项决定，保留原来的动作、专属和体型。
  function install(ARCH, packages=[], shootsLeft) {
    for (const id of clubIds) for (const row of raw.clubs[id]) {
      const [baseKey,grade,pos,num,g,mp,pts,trb,ast,gs,phase] = row;
      const key='y'+id+'_'+baseKey;
      Object.defineProperty(ARCH,key,{configurable:true,get(){
        const base=ARCH[baseKey], year=yearOf(id);
        const ovr=rating(base,year,grade);
        const delta=ovr-base.ovr, label=season(year)+' '+teams[id].name;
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
        for (const item of ['three','mid','lay','dunk','spd','acc','hnd','str','def','blk','stl','vert','sta','close','sdunk','post','intD','oreb','dreb','lat']) {
          if (delta) a[item]=adjusted(base,item,delta);
        }
        for (const pkg of packages) if (pkg[baseKey] != null) pkg[key]=pkg[baseKey];
        PH.measurements[key]=PH.measurements[baseKey];
        PH.buildTags[key]=PH.buildTags[baseKey];
        PH.R5.P[key]=PH.R5.P[baseKey];
        PH.R2K.FT[key]=PH.R2K.FT[baseKey];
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
    shoot: ['外线接投','range catch rallen rip'],
    pull: ['急停中投','lift elbow kobe tmac'],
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
  PH.history={featured,legendGroups,legendGroup,emblem,install,editionPreview,top,stops,aliases,periods,clubIds,current,season,yearOf,logo,historic,eraRoster,
    active:a=>a.team!=='LEG'&&a.team!=='FA',
    legend:a=>!a.edition&&a.team==='LEG'&&(!a.historical||a.legend),
    describe:id=>season(yearOf(id))+' '+teams[id].city+teams[id].name,
    title:a=>a.playoffs?season(a.peakYear)+' '+teams[a.peakTeam].name+' · 季后赛':a.edition?season(a.year)+' '+teams[a.edition].name:a.historical?(a.legend?'传奇':'历史')+' · '+(teams[a.peakTeam]?.name||''):''
  };
})(window.PH);
