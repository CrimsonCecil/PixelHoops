// 「米切尔等 12-07 18:14」录像 2:54.27 的六人站位。录像不存电脑的战术意图，两种意图都跑到球离手。
(() => {
  const roster = ['mitchell','mcdaniels','clingan','klay','drobinson','horford'];
  const frame = [ // x, y, vx, vy, 朝向, 体力, 硬直
    [1.833,6.913,-0.286,6.045,-11.212,96.826,0], [5.435,9.882,-0.646,5.337,1.751,73.959,0],
    [-6.03,11.837,-4.482,0.754,2.967,96.329,0], [-0.144,6.784,0,0,-6.719,100,0.155],
    [4.638,9.805,-0.297,4.634,1.469,99.987,0], [-3.059,12.023,5.929,-1.427,-7.005,99.244,0]
  ];
  function trial(PH, scene, mode, seed, draw = () => {}) {
    const { game, T3 } = PH, { G, t5:A } = game, T=T3.T, dt=1/60;
    const manual=scene==='manual', weak=scene==='weak'||scene==='weak-open', set=scene==='secondary'||weak;
    T3.stop(); game.seed(seed);
    // 换人对照固定另外五名球员，避免同一个人同时在场两次。
    const lineup=set ? [weak?'clingan':'drobinson','mcdaniels','kessler','klay','herb','horford'] : roster;
    T3.start({ slots:lineup.map((arch,i)=>({arch,
      role:i===1||manual&&i===0?'human':'cpu'})),local:1,clock:24,replay:false,fouls:false });
    Object.assign(G,{time:180.383,phase:'live',off:0,needClear:false,shotClock:19,score:[5,3],chk:null,tape:null,intro:null,clearOk:null});
    const [p,wing,big,mark,help,rim]=G.players, dt0=G.time, at=179.117;
    G.players.forEach((q,i)=>{
      const [x,y,vx,vy,face,stam,stun]=frame[i];
      Object.assign(q,{x,y,vx,vy,z:0,vz:0,speed:Math.hypot(vx,vy),face,stam,stun,stunK:stun?'daze':'off',action:null,cd:0,hasBall:false});
    });
    const put = (q,x,y)=>Object.assign(q,{x,y,vx:0,vy:0,speed:0,stun:0});
    if (scene==='lane') { put(rim,-6,11); put(help,6,10); }
    if (scene==='wall') { put(mark,p.x-0.65,p.y+0.6); put(rim,p.x+0.1,p.y+1.1); put(help,-5.7,11.8); put(wing,6.5,8); }
    if (set) { put(p,0,7.7); put(mark,-4,8); put(rim,scene==='weak-open'?-6:0,12.6); put(help,5,10); }
    Object.assign(G.ball,{state:'loose',holder:-1,x:p.x,y:p.y,z:1,dead:false,wasShot:false});
    A.pickup(p); G.needClear=scene==='clear';
    Object.assign(p,{gotT:at,passCatchT:at,catchDribbled:true,gather:false,dribDead:false,gaUsed:true,
      lastMove:set?'':'cross',lastMoveT:set?-9:179.983,mvEndT:set?-9:180.25,m3:{m:mode,on:true}});
    Object.assign(T,{acquired:at,lastPass:{from:wing,to:p,at,catchGap:1.62},nextPass:0,nextPick:999,pick:null,request:null,shootCall:null});
    T.marks=new Map([[mark,p],[help,wing],[rim,big]]);
    G.players.forEach((q,i)=>{q.opp=G.players[(i+3)%6];});
    let gather=null;
    draw({G,p,phase:'start'});
    // 沿用原起手时限，已收球则继续记录至离手，计入对抗顿帧。
    for(let n=0;n<105 || gather && n<180;n++) {
      T3.tick(dt,{});
      if(!gather&&p.action&&['shot','layup','dunk'].includes(p.action.type)) {
        gather={kind:p.action.type,variant:p.action.v,d:game.distHoop(p),at:G.time-dt0};
        draw({G,p,phase:'gather'});
      }
      if(T.pass?.from===p) {draw({G,p,phase:'pass'});return {out:'pass',to:T.pass.to.arch.key,gather};}
      const s=G.lastShot;
      if(s?.who===p.id) {draw({G,p,phase:'release'});return {out:'shot',zone:s.zone,gather,contest:s.contest,elapsed:G.time-dt0};}
      if(!p.hasBall||G.phase!=='live'||scene==='clear'&&!G.needClear) break;
    }
    return {out:'other',gather};
  }
  if(typeof module==='object' && module.exports) module.exports={trial};
  else window.MitchellShotQA={trial};
})();

if(typeof require==='function' && require.main===module) {
  const fs=require('node:fs'),assert=require('node:assert/strict'),{load}=require('./replay-record.cjs');
  const arg=process.argv[2], profile=arg&&!arg.startsWith('--') ? JSON.parse(fs.readFileSync(arg,'utf8')) : null;
  const {trial}=module.exports;
  for(const tune of profile?[null,profile]:[null]) {
    let rand=17;
    const ph=load(null,()=>((rand=(Math.imul(rand,1664525)+1013904223)>>>0)/2**32));
    if(tune) ph.TUNE.load(tune);
    for(const mode of ['rim','org']){
      const rows=Array.from({length:12},(_,i)=>trial(ph,'drop',mode,17+37*i));
      const mids=rows.filter(o=>o.out==='shot'&&o.zone==='mid'&&o.gather.at<0.5);
      console.log(tune?'C1':'默认',mode,'末攻站位急停出手',mids.length+'/'+rows.length);
      assert(mids.length>=10,'撤守的大个封住篮下时，在追防前抓住中投');
    }
    const free=trial(ph,'lane','rim',23), covered=trial(ph,'wall','org',23);
    const role=trial(ph,'secondary','org',23), weak=trial(ph,'weak','org',23);
    console.log('路线畅通/正面包夹/空位角色球员/弱投手',JSON.stringify([free,covered,role,weak]));
    assert(free.out==='shot'&&['layup','dunk'].includes(free.gather.kind),'通路继续攻筐');
    assert(covered.out==='pass'&&covered.to==='mcdaniels'&&!covered.gather,'真包夹分给空位队友');
    assert(role.out==='shot'&&role.zone==='mid'&&role.gather.at<0.3,'空位在能力范围内，角色球员也出手');
    const freeBig=trial(ph,'weak-open','org',23);
    assert(freeBig.gather?.at<.3 && ['layup','dunk'].includes(freeBig.gather.kind),'同一非投手前方无护框时及时起步攻筐');
    assert(weak.gather?.at>.3 && weak.gather.d<freeBig.gather.d && weak.contest<.5,
      '护框人堵住直线时不能照搬空路的收球点，应靠近后再找低干扰机会');
    assert(weak.out==='shot' && weak.zone==='lay' && ['layup','dunk'].includes(weak.gather.kind) &&
      weak.gather.d<role.gather.d-.5,'同一位置的非投手要把球带近篮筐再终结，不照搬急停');
    for(const scene of ['clear','manual']) assert(!trial(ph,scene,'rim',23).gather,scene);
  }
}
