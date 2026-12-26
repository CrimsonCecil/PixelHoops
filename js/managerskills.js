// 街区经理人专属。编号对应经理人半身像，只在本届阵容和本地 3V3 教练对象里生效。
(function () {
  const PH=window.PH;
  // 评级沿用球员色阶。condition 为解锁条件，boost 为解锁后本场我方全员的属性增量。
  const staff=[
    {name:'周算盘',ovr:92,skill:'一道送分题',key:'mid',condition:'assist',boost:{mid:5,three:4},line:'答案写在空位上。'},
    {name:'大熊',ovr:84,skill:'篮板包邮',key:'oreb',boost:{oreb:4,dreb:2},line:'签收人写我的名字。'},
    {name:'林小满',ovr:89,skill:'末班地铁',key:'spd',condition:'behind',boost:{spd:6,acc:5},line:'还有三十秒关门！'},
    {name:'银狐',ovr:98,skill:'留了一手',key:'three',condition:'final',boost:{three:7,mid:7,hnd:5},line:'这页战术，刚才没给你看。'},
    {name:'严主任',ovr:90,skill:'暴脾气',key:'def',boost:{def:6,lat:5},technical:.25,line:'不许在走廊里过人。'},
    {name:'阿卷',ovr:68,skill:'多蹦一下',key:'vert',boost:{vert:2},line:'蹦床的钱省了。'},
    {name:'老高',ovr:49,skill:'这球算我的',condition:'score',flavor:true,line:'我刚才在场边也投进了！'},
    {name:'胡教头',ovr:86,skill:'低位烤肉',key:'post',boost:{post:4,hook:4},line:'背身，翻面，出锅！'},

    {name:'红姐',ovr:96,skill:'全场续杯',key:'sta',condition:'half',refill:true,effect:'我方在场球员体力回满，疲劳清零一次',line:'今天续杯不收钱。'},
    {name:'薄荷',ovr:82,skill:'顺手牵球',key:'stl',boost:{stl:4},line:'你掉的是这颗球吗？'},
    {name:'毛线哥',ovr:58,skill:'场边织毛衣',condition:'miss',flavor:true,line:'又打铁？够我织件球衣了！'},
    {name:'紫电',ovr:94,skill:'技能快充',key:'hnd',cooldown:.25,effect:'我方在场球员的专属技能冷却速度 +25%',line:'插座在替补席下边。'},
    {name:'阿蓝',ovr:80,skill:'溜进后门',key:'lay',boost:{lay:4,spdB:2},line:'前门排队，后门请进。'},
    {name:'金毛',ovr:76,skill:'弹簧鞋垫',key:'dunk',boost:{dunk:3,vert:2},line:'穿上就别站电梯了。'},
    {name:'渔叔',ovr:91,skill:'再捞一网',redraw:true,effect:'每次赛后补强可免费重抽一包',line:'网里还有一包。'},
    {name:'樱桃',ovr:73,skill:'手心抹胶',key:'hnd',boost:{hnd:3},line:'先别跟我握手。'},

    {name:'顾老爷子',ovr:95,skill:'禁区房东',key:'blk',boost:{blk:6,intD:5,dreb:3},line:'进来可以，先交房租。'},
    {name:'石墩',ovr:81,skill:'原地扎根',key:'str',boost:{str:4,intD:2},line:'搬家得叫吊车。'},
    {name:'柯老师',ovr:88,skill:'打铁也算课',key:'mid',condition:'miss',boost:{mid:5,close:4},line:'错题本翻到下一页。'},
    {name:'小麦',ovr:93,skill:'耳麦省电',key:'sta',saving:.25,effect:'我方在场球员的疲劳累积速度 −25%',line:'少说两句，省着点跑。'},
    {name:'八字胡',ovr:66,skill:'胡来一勾',key:'hook',boost:{hook:2},line:'这弧线照着胡子画。'},
    {name:'罗教练',ovr:85,skill:'抢完就跑',key:'stl',condition:'steal',boost:{acc:5,spdB:4},line:'拿到球再开导航！'},
    {name:'铁耳',ovr:79,skill:'不听假动作',key:'lat',boost:{lat:3,def:2},line:'耳机里放的是白噪音。'},
    {name:'白西装',ovr:99,skill:'三分返现',key:'three',condition:'triple',boost:{three:8,spdB:4},line:'第一单已到账。'}
  ];
  const labels={mid:'中投',three:'三分',oreb:'前板',dreb:'后板',spd:'速度',acc:'加速',def:'外防',lat:'横移',
    vert:'弹跳',post:'背打',hook:'勾手',sta:'体力',stl:'抢断',hnd:'控球',lay:'上篮',spdB:'持球速度',dunk:'跑扣',
    blk:'盖帽',intD:'内防',str:'力量',close:'近投'};
  const triggers={
    assist:['我方累计 2 次助攻',g=>sum(g,'ast')>=2],
    behind:['首次落后 3 分',g=>g.score[1]-g.score[0]>=3],
    final:['任一队达到 15 分',g=>Math.max(...g.score)>=15],
    half:['我方达到 10 分',g=>g.score[0]>=10],
    score:['我方首次得分',g=>g.score[0]>0],
    miss:['我方首次投失',g=>g.ball.state!=='shot' && sum(g,'fga')>sum(g,'fg')],
    steal:['我方首次抢断',g=>sum(g,'stl')>0],
    triple:['我方首次命中三分',g=>sum(g,'tp')>0],
  };
  function sum(g,k) {
    let n=0;
    for(let i=0;i<3;i++) n+=g.stats[i][k]||0;
    for(const row of PH.T3.T.manager.rotation.extras()) n+=row.stats[k]||0;
    return n;
  }
  // 声线绑定头像编号，不随选秀位置、重赛或补强更换。
  const roles=[
    'calm','hot','warm','calm','hot','comic','comic','hot',
    'warm','calm','comic','hot','warm','comic','comic','warm',
    'calm','hot','warm','calm','comic','warm','hot','calm'
  ];
  staff.forEach((d,id)=>{
    d.role=roles[id];
    d.id=id;
    d.when=d.redraw?'每次补强':triggers[d.condition]?.[0] || '开场生效';
    if(d.boost) d.effect='全队'+Object.entries(d.boost).map(([k,v])=>labels[k]+' +'+v).join('、');
    if(d.technical) d.risk='我方送罚时 '+Math.round(100*d.technical)+'% 吃技犯，对手加罚一球，每场限一次';
    if(d.flavor) d.effect='只负责喊话，不改变比赛数值';
  });
  const valid=id=>Number.isInteger(id) && !!staff[id];
  const get=id=>valid(id) ? staff[id] : null;
  function fit(d,team) {
    if(!d.key || d.redraw) return null;
    const best=team.map(k=>PH.game.ARCH[k]).sort((a,b)=>b[d.key]-a[d.key])[0];
    return {name:best.name,value:Math.round(best[d.key]*99),label:labels[d.key]};
  }
  const pick=arr=>arr[Math.floor(Math.random()*arr.length)];
  function draw(team) {
    // 一号位从本阵容最强的四项适配中抽；二号位保证另一个实战方向，末位保留趣味签。
    const fits=staff.filter(d=>d.key && !d.redraw).map(d=>({d,...fit(d,team)}))
      .sort((a,b)=>b.value-a.value);
    const first=pick(fits.slice(0,4)).d;
    const second=pick(staff.filter(d=>d.ovr>=80 && d.key!==first.key));
    const third=pick(staff.filter(d=>d!==second && (!d.key || d.key!==first.key && d.key!==second.key)));
    return [first.id,second.id,third.id];
  }
  function create(id) {
    const d=get(id);
    if(!d) return null;
    let touched,announced;
    function boost(player) {
      if(!d.boost || touched.has(player)) return;
      touched.add(player);
      // 只改当场球员副本。主宰中途触发时，基础层和当前层需要同时更新。
      for(const r of new Set([player.r,player.rBase])) if(r) {
        for(const [k,v] of Object.entries(d.boost)) r[k]=Math.max(r[k],Math.min(.99,r[k]+v/99));
      }
    }
    const skill={info:d,active:false,
      start() {
        touched=new WeakSet(); announced=false; skill.technical=false;
        skill.active=!d.condition;
        if(skill.active) PH.game.G.players.slice(0,3).forEach(boost);
      },
      // 技犯附加在对手本次罚球的最前面，沿用普通罚球的命中、数据统计与最后一罚的篮板逻辑。
      onTrip(shooter,ft,random) {
        if(!d.technical || skill.technical || shooter.tm!==1 || !ft || random()>=d.technical) return;
        skill.technical=true;
        ft.coachTechnical=true;
        ft.total++;
      },
      enter(p) { if(skill.active) boost(p); },
      tick(dt,levels) {
        const g=PH.game.G;
        if(!skill.active) {
          if(!triggers[d.condition][1](g)) return;
          skill.active=true;
          if(d.boost) g.players.slice(0,3).forEach(boost);
          if(d.refill) for(let i=0;i<3;i++) {
            const p=g.players[i];
            levels.set(p,100); p.stam=100;
          }
        }
        if(!announced && !d.redraw) { announced=true; skill.notify?.(d); }
        if(d.cooldown) for(let i=0;i<3;i++){
          const p=g.players[i];
          if(p.sk.cd>0) p.sk.cd=Math.max(0,p.sk.cd-d.cooldown*dt);
        }
      }
    };
    return skill;
  }
  PH.managerSkills={staff,get,valid,fit,draw,create};
})();
