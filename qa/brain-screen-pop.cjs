// node qa/brain-screen-pop.cjs [--profile file]
// 只摆初态。逐帧读掩护实撞、交接、球权和技术统计，判断实际完成的配合。
'use strict';
function verifyScreenPop(PH, stage) {
  const {game,T3}=PH, {G}=game, {T}=T3;
  const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const check=(ok,why,trace)=>{if(!ok)throw Error(why+' '+JSON.stringify(trace));};
  const rounded=x=>x==null?null:+x.toFixed(2);
  function probe(setup,s,h) {
    const track=[],tick=T3.tick;
    let call;
    T3.tick=function(...args) {
      const r=tick.apply(this,args),a=G.players[s],b=G.players[h],choices=T.brain.last;
      call??=choices?.[0]?.link?.spot;
      const choice=choices?.[s];
      track.push({x:a.x,y:a.y,held:a.hasBall,owner:b.hasBall,depth:game.distHoop(a),other:game.distHoop(b),
        arc:game.isThree(a.x,a.y),gap:Math.min(...G.players.slice(3).map(p=>d(p,a))),
        route:choice?.route,aim:choice?.target&&game.distHoop(choice.target)});
      return r;
    };
    try {
      const r=stage(setup),exchange=s===0,first=exchange&&r.passes[0];
      const give=first?.ex && first.from===s && first.to===h && first.catch>first.f && track[first.catch].owner;
      const hit=r.hits.find(e=>!e.off&&e.h===h&&e.s===s&&e.exchange===exchange&&(!exchange||give&&e.f>=first.catch));
      const q=r.passes[exchange?1:0];
      const back=hit && q?.from===h && q.to===s && q.f>hit.f && q.catch>q.f && track[q.catch].held;
      const caught=back&&track[q.catch];
      const pop=hit && track.findIndex((x,i)=>i>hit.f&&i<(q?.f??track.length)&&x.route==='pop');
      const shot=caught && G.stats[s].fga===1 && G.lastShot?.who===s && track.length-q.catch<=50 &&
        track.slice(q.catch,-1).every(x=>x.held);
      return {side:setup.side,seed:setup.seed0,player:setup.keys[s],guard:setup.keys[h],
        meetX:call&&rounded(call.x*setup.side),meet:call&&rounded(game.distHoop(call)),
        give:give?first.catch:null,giveDepth:give?rounded(track[first.catch].other):null,
        hit:hit?.f,depth:hit&&rounded(game.distHoop(hit.spot)),roll:hit&&rounded(hit.roll),
        pop:pop>=0&&pop!=null?pop:null,aim:rounded(track[pop]?.aim),
        pass:back?q.f:null,catch:back?q.catch:null,at:rounded(caught?.depth),gap:rounded(caught?.gap),
        moved:caught?rounded(d(caught,hit.spot)):null,arc:!!caught?.arc,
        shot:shot?G.lastShot.zone:null,contest:shot?rounded(G.lastShot.effectiveContest):null};
    } finally {T3.tick=tick;}
  }
  const results=[];
  for(const side of [-1,1]) {
    const exchange=(big,def)=>probe({keys:[big,'jgreen','mccollum','clingan','scoot','avdija'],
      at:[[0,4.65],[-3.6,6.35],[6.8,9],def,[-3.24,8.7],[6.12,10.5]],attack:'auto',side,seed0:19201},0,1);
    const pop=exchange('markkanen',[.25,7.1]),roll=exchange('gafford',[.25,7.1]),show=exchange('markkanen',[-.8,7.1]);
    check(pop.give!=null && pop.hit>pop.give && pop.pop>pop.hit && pop.aim>6.75 && pop.pass>pop.pop &&
      pop.catch>pop.pass && pop.moved>2 && pop.arc && pop.gap>2 && pop.shot==='three',
      '递手后须真实挡住人、拉开、在线外接回并投三分',pop);
    check(roll.give!=null && roll.hit!=null && roll.pop==null && roll.roll>1.5,'换成吃饼型内线应真实顺下',roll);
    check(show.give!=null && show.hit>show.give && show.roll>2 && show.pop==null && !show.shot,
      '只把防守人横移到递手侧，射手应能改为顺下',show);
    // 传球人和防守距离不同，按实际出现的中投空位验收。不能用踩线的长两分代替肘区跑位。
    const mid=[['haliburton',[5,8.5]],['harden',[4.6,8.25]]].map(([guard,def])=>probe({
      keys:[guard,'klay','jokic','kgeorge','strus','nurkic'],attack:'pick',side,seed0:6051,
      at:[[0,6.1],[-6.8,9],[5.8,9],[0,7.6],[-6.1,10.9],def]},2,0));
    check(mid.some(r=>r.pop>r.hit && r.aim>4 && r.aim<6 && r.pass>r.pop && r.moved>2 && r.gap>2 &&
      r.at>4 && r.at<6 && !r.arc && r.shot==='mid'),'约基奇须在真实掩护后外弹到中距离接球投篮',mid);
    const spots=[19201,19217,19219,19219].map(seed0=>probe({side,seed0,attack:'pick',
      keys:['curry','klay','draymond','scoot','avdija','clingan'],
      at:[[0,4.65],[-6.8,9],[6.8,9],[0,7],[-6.1,10.9],[6.1,10.05]]},2,0));
    const [base,wide,deep,repeat]=spots;
    check(spots.every(r=>r.hit!=null&&r.depth>6.75) && wide.meetX>base.meetX+.4 &&
      deep.meet>base.meet+.25 && deep.depth>base.depth+.5 && JSON.stringify(deep)===JSON.stringify(repeat),
      '同站位应能拉宽、拉远且同种子可重复实际接触',spots);
    const handoffs=[19201,19219].map(seed0=>probe({side,seed0,attack:'auto',
      keys:['draymond','curry','klay','clingan','scoot','avdija'],
      at:[[0,4.65],[-3.6,4.65],[6.8,9],[0,7],[-3.24,5.75],[6.12,10.5]]},0,1));
    check(handoffs.every(r=>r.give!=null) && handoffs[1].giveDepth>handoffs[0].giveDepth+.1,
      '递手改变会合点后实际接稳的位置也要变化',handoffs);
    results.push({side,pop,roll,show,mid,spots,handoffs});
  }
  return results;
}
if(typeof window==='undefined') {
  const {stage}=require('./brain-teamwork.cjs');
  console.log(JSON.stringify(verifyScreenPop(PH,stage)));
}
