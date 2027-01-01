// node qa/brain-outside-drop.cjs [--profile file] [--root path] [--report]
// 定格 01-02 02:38 的弱侧回合，让进攻人停住或真实向内走。只对钱德勒所在防守位置开 CPU。
'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const root=process.argv.includes('--root')?path.resolve(process.argv[process.argv.indexOf('--root')+1]):path.resolve(__dirname,'..');
require(root+'/qa/brain-teamwork.cjs');
function probe({mark='y1967BOS_hhowelba01',def='hchandty01',side=1,mode='wing',draw}={}) {
  const {game:g,T3}=PH,{G,t5:A}=g,{T}=T3;
  T3.stop();g.seed(647);
  const keys=['ingram','mcdaniels',def,'y1977BOS_hwhitejo01','pgeorge',mark];
  T3.start({slots:keys.map((arch,i)=>({arch,role:i===2?'cpu':'human'})),local:0,clock:mode==='untimed'?0:24,brain:true,replay:false,target:21});
  A.checkStep(2);
  const P=G.players,d=P[2],m=P[5],h=mode==='ball'?m:P[4],H=A.HOOP;
  Object.assign(G,{time:30,phase:'live',off:1,score:[2,2],shotClock:mode==='untimed'?0:mode==='late'?2.2:18,chk:null,intro:null,ft:null,tape:null,banner:null,needClear:false,clearOk:null});
  const spots=mode==='high'?[[-3.78,7.263],[.821,4.833],[2.017,4.525],[-5.055,7.433],[.517,4.093],[2.433,3.841]]:
    [[-3.564,8.15],[1.172,9.828],[-1.151,7.044],[-3.836,6.736],[2.743,7.094],[-1.319,5.612]];
  if(mode==='mid')spots[5]=[-1.319,7.416];
  if(mode==='corner'){spots[5]=[-6.85,11.4];spots[2]=[-5.8,11.55]}
  const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
  P.forEach((p,i)=>{
    const [x,y]=spots[i];
    Object.assign(p,{x:x*side,y,z:0,vx:0,vy:0,vz:0,speed:0,stam:90,cd:0,stun:0,off:false,action:null,opp:P[(i+3)%6],
      hasBall:p===h,gotT:30,gather:false,post:false,dribDead:false,passCatchT:null,catchDribbled:true,prev:A.zeroInp(),screen3:false,screenSlow3:0,knock:null});
    Object.assign(p.ai,{dm:null,rx:null,trackAt:null,hold:false});
  });
  for(const p of P){p.face=Math.atan2(p.opp.y-p.y,p.opp.x-p.x);Object.assign(p.ai,{hx:p.opp.x,hy:p.opp.y})}
  Object.assign(G.ball,{state:'held',holder:h.id,x:h.x,y:h.y,z:1,dead:false,shot:null,wasShot:false,lastTouch:h.id,noPick:0});
  Object.assign(T,{marks:new Map(P.slice(0,3).map(p=>[p,p.opp])),defTeam:0,acquired:30,switchRule:'stay',show:null,swap:null,cover:null,
    screenMarks:new Map(),pick:null,handoff:null,pass:null,passQueue:null,request:null,lastPass:null,guardFrames:[]});
  const rounded=n=>+n.toFixed(3),steps=[];
  for(let f=0;f<(mode==='cut'?103:72);f++){
    const go=mode==='cut'&&f>=45;
    T3.tick(1/60,{5:{...A.zeroInp(),my:go?1:0,sprint:go}});
    if(draw)draw(f);
    const order=T.brain.coverage?.orders[d.id];
    steps.push({f,gap:rounded(dist(d,m)),depth:rounded(dist(d,H)),mark:rounded(dist(m,H)),kind:order?.kind,who:d.opp?.id,holder:G.ball.holder});
  }
  return {mark:m.arch.key,def:d.arch.key,mode,side,three:m.r.three,mid:m.r.mid,steps};
}
module.exports={probe};
if(require.main===module){
  for(const side of [1,-1]){
    const cases=[{}, {mark:'gobert'}, {mark:'markkanen'}, {mark:'curry'}, {def:'nash'}, {mode:'corner'}, {mode:'mid'}, {mode:'high'}, {mode:'ball'}, {mode:'ball',mark:'curry'}, {mode:'late'}, {mode:'cut'}, {mode:'untimed'}];
    const rows=cases.map(c=>probe({...c,side}));
    const end=rows.map(r=>r.steps.at(-1));
    const [weak,roll,stretch,shooter,other,corner,mid,high,onBall,onShooter,late,cut,untimed]=end;
    console.table(rows.map((r,i)=>({side,opponent:r.mark,def:r.def,mode:r.mode,...end[i]})));
    if(process.argv.includes('--report'))continue;
    assert(rows.every(r=>r.steps.every(v=>v.who===5&&v.holder===(r.mode==='ball'?5:4))));
    assert(weak.gap>2.1 && roll.gap>2.1 && corner.gap>2.1 && untimed.gap>2.1,'弧外弱射手留出护筐空间');
    assert(stretch.gap<1.35 && shooter.gap<1.35 && stretch.kind==='shooter','换成射手必须紧跟');
    assert(other.gap>2 && weak.gap>other.gap,'沉退深度保留换防者的协防判断差异');
    assert(high.depth<6.75 && high.gap<2.55,'近球高位保留延误距离');
    assert(mid.gap<1.35 && late.gap<1.35,'中投和读秒恢复紧跟');
    assert(onBall.gap>onShooter.gap+.35 && onBall.gap<weak.gap,'持球与无球不能用同一个间距');
    assert(cut.mark<3 && cut.depth<cut.mark && cut.gap<1.5 && rows[11].steps.some(q=>q.kind==='cut'),'真实切入先守内侧');
  }
}
