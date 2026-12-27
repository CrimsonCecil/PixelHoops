// node qa/brain-center-touches.cjs hartenstein 8 [--profile file] [--root dir]
// 固定同队外线、对手和种子。清球后的第一帧开始计时，每次球权只记一次交接。
'use strict';
require('./brain-patience.cjs');
const {manager:m,game,T3}=PH, {G}=game, {T}=T3;
const key=process.argv[2], games=Number(process.argv[3]);
if(!game.ARCH[key] || !Number.isInteger(games) || games<1) throw Error('请提供球员键与场次');
const keys=['hrosede01','harden',key,'y2008BOS_rallen','y2008BOS_pierce','y2008BOS_garnett'];
const touches=[];
let contacts=0;
for(let j=0;j<games;j++){
  T3.stop(); m.cancel(); game.seed(19201+799*j);
  m.plan({core:-1,attack:'auto',defense:'auto',switchRule:'auto'});
  const {config,bench}=m.begin();
  T3.start({...config,clock:24,replay:false,target:15,brain:true,slots:keys.map(arch=>({arch,role:'cpu'}))},bench);
  const center=G.players[2], screens=new Set();
  let active, pending;
  for(let f=0;f<70000 && G.phase!=='over';f++){
    const pass=T.pass;
    if(T3.holder()!==center || G.phase!=='live' || G.needClear) active=null;
    else if(!active){
      active={game:j,frame:f,start:game.distHoop(center)};
      touches.push(active);
    }
    T3.tick(1/60,{});
    if(T.pick?.s===center && T.pick.contact && !T.pick.offball)screens.add(T.pick.contact);
    if(active){
      active.frames=f-active.frame;
      if(T.brain.last?.[2]?.route==='offer')active.offer=true;
      if(T.pass?.from===center && T.pass!==pass){
        active.pass=T.pass.to.id;
        active.handoff=!!T.pass.route?.exchange;
        pending=active;
      }
      if(['shot','layup','dunk'].includes(center.action?.type))active.shot=center.action.type;
    }
    if(pass?.from===center && T.pass!==pass && pending){
      pending.caught=!!(pass.to.hasBall && T.lastPass?.to===pass.to && T.lastPass?.from===center);
      pending=null;
    }
  }
  if(G.phase!=='over')throw Error('比赛未结束 '+j);
  contacts+=screens.size;
}
const outer=touches.filter(r=>r.start>=4.85);
const count=fn=>outer.filter(fn).length;
console.log(JSON.stringify({key,games,contacts,outer:outer.length,offered:count(r=>r.offer),
  handoffs:count(r=>r.handoff),caught:count(r=>r.handoff && r.caught),
  long:count(r=>r.frames>120),rim:count(r=>r.shot==='dunk'||r.shot==='layup'),
  frames:outer.reduce((n,r)=>n+r.frames,0),detail:process.argv.includes('--detail')?outer:undefined}));
