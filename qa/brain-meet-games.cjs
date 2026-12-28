// node qa/brain-meet-games.cjs [--profile file]，用相同开局和种子比较真实接球、失误与终结。
'use strict';
const {start,lineups,play,stats}=require('./brain-teamwork.cjs');
const {game,T3}=PH,{G}=game,{T}=T3;
const teams=[['draymond','rsheppard','randle','mccollum','daniels','ejiofor'],...lineups];
const games=[],step=T3.tick;
const a={passes:0,caught:0,arc:0,still:0,running:0,cross:0,air:0,airCaught:0,alley:0,alleyCaught:0,alleyMoving:0,shots:0,made:0,tov:0,seconds:0};
const speed=p=>Math.hypot(p.vx,p.vy);
T3.tick=function(...args){
  const old=T.pass, v=old&&speed(old.to);
  step(...args);
  if(T.pass&&T.pass!==old){
    const p=T.pass;
    p.startArc=game.isThree(p.to.x,p.to.y);
    p.clearing=G.needClear;
    a.passes++;if(p.air)a.air++;if(p.oop)a.alley++;
  }
  if(!old||old===T.pass||T3.holder()!==old.to||T.lastPass?.from!==old.from||T.lastPass.to!==old.to)return;
  a.caught++;
  if(old.air)a.airCaught++;
  if(old.oop){a.alleyCaught++;if(old.to.z>.1&&v>1)a.alleyMoving++;}
  if(old.oop||old.clearing||!game.isThree(old.to.x,old.to.y))return;
  a.arc++;if(!old.startArc)a.cross++;
  if(v<.5)a.still++;
  if(v>2)a.running++;
};
for(let i=0;i<+(process.env.N||8);i++){
  start(teams[i%teams.length],'auto',19201+i*799,11);
  const r=play(72000);
  if(r.phase!=='over')throw Error('比赛没有结束 '+i);
  games.push(r);
  for(const s of G.stats){a.shots+=s.fga;a.made+=s.fg;a.tov+=s.tov}
  a.seconds+=G.time;
}
console.log(JSON.stringify({games:games.length,...a,shotsPerMinute:a.shots*60/a.seconds,teamwork:stats(games)}));
