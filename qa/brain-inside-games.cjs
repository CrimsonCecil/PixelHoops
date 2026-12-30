'use strict';
// 在镜像阵容统计两边中锋的真实站位，按比赛帧数加权。每组包括大本、戈贝尔、卡佩拉和罗威。
const {start}=require('./brain-teamwork.cjs');
// 同时保留旧开球的对照入口。--jump 使用正式服的经理人争球。
if(process.argv.includes('--jump'))require('../js/managerjump.js');
const {game,T3}=PH,{G}=game,{T}=T3,H=game.t5.HOOP;
const d=(a,b=H)=>Math.hypot(a.x-b.x,a.y-b.y);
const teams=[['hcoopemi01','mccollum','bwallace'],['hsloanje01','gordon','gobert'],['harden','mccollum','capela'],['holiday','strus','robwilliams']];
const first=+(process.argv[2]||0),n=+(process.argv[3]||4);
for(let i=first;i<first+n;i++){
  const team=teams[i%4];
  start(team.concat(team),'auto',19201+799*i,11);
  let catchAt=-Infinity,receiver;
  let z={i,key:team[2],off:0,arc:0,drive:0,far:0,near:0,four:0,mid:0,five:0,slot:0,low:0,slip:0,close:0,feed:0,caught:0,rim:0,shots:0,hard:0,bigShots:0,dunks:0,quickDunks:0};
  for(let k=0;k<72000&&G.phase!=='over';k++){
    const h=T3.holder(),last=G.lastShot,old=T.pass;
    if(h&&G.phase==='live'&&!G.needClear&&h.id%3!==2&&h.hasBall&&!old){
      const q=G.players[h.tm*3+2],a=T.brain.last?.[q.id],depth=d(h);
      z.off++;z.arc+=+game.isThree(q.x,q.y);
      if(depth<4.5&&((H.x-h.x)*h.vx+(H.y-h.y)*h.vy)>1.55*depth){
        z.drive++;z.far+=+game.isThree(q.x,q.y);const r=d(q);z.near+=+(r<3.2);z.four+=+(r<4);z.mid+=+(r<4.5);z.five+=+(r<5);z.close+=+(d(h,q)<1.5);
        z.slot+=+['slot','wing','corner','cross'].includes(a?.route);z.low+=+(a?.route==='low');z.slip+=+(a?.route==='slip');
      }
    }
    T3.tick(1/60,{});
    if(T.pass&&T.pass!==old&&T.pass.to.id%3===2)z.feed++;
    if(old&&old!==T.pass&&old.to.id%3===2&&T3.holder()===old.to&&T.lastPass?.from===old.from&&T.lastPass.to===old.to){z.caught++;z.rim+=+(d(old.to)<3.2);catchAt=k;receiver=old.to}
    if(T3.holder() && T3.holder()!==receiver || T.pass || G.phase!=='live' && !G.lastShot)receiver=null;
    const s=G.lastShot;
    if(s&&s!==last&&s.id!=null&&s.who!=null&&!s.dropped){
      z.shots++;z.hard+=+((s.effectiveContest??s.contest)>.7);
      if(s.who%3===2){
        const dunk=s.name.includes('扣');
        z.bigShots++;z.dunks+=+dunk;
        z.quickDunks+=+(dunk && receiver?.id===s.who && k-catchAt<=60);
      }
      receiver=null;
    }
  }
  if(G.phase!=='over')throw Error('未完赛 '+i);
  z.time=G.time;z.tov=G.stats.reduce((a,p)=>a+p.tov,0);console.log(JSON.stringify(z));
}
