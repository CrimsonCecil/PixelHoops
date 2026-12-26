// PH_FLOW=1 node qa/manager-assist.cjs --game cut 765 0
// 只读引擎状态，以我方为统计口径。PH_TRACE 指定导出坐标与决策，便于复查单个回合。
module.exports = function observe({game, T3:t}, row) {
  const g = game.G, T = t.T, path = process.env.PH_TRACE, frames = [], events = [];
  const stat = k => g.stats.slice(0,3).reduce((s,p)=>s+(p[k]||0),0);
  const inc = k => row[k] = (row[k] || 0) + 1;
  const now = () => +g.time.toFixed(3);
  const note = (kind,...args) => { if (path) events.push([now(),kind,...args]); };
  let contact, release, exchange;
  let pass, last, tags=[], ast=0, trail=[], owner, episode, previous, dir=0, flips=[], shot, ho, pick;
  const rim = game.distHoop;
  if (path) T.decisionTest = e => {
    if (previous !== e.player+e.reason) note('choice',e.player,e.reason);
    previous = e.player+e.reason;
  };
  function frame(f) {
    const p = t.holder(), r = T.lastPass, q = T.pass;
    if (T.handoff && ho!==T.handoff) {
      if (T.handoff.h.tm===0) inc('show');
      note('offer',T.handoff.h.id,T.handoff.to.id);
    }
    ho=T.handoff;
    if (T.pick?.handoff && pick!==T.pick) {
      note('screen',T.pick.s.id,T.pick.h.id);
      if (T.pick.s.tm===0) inc('screen');
    }
    pick=T.pick;
    if (pick?.handoff && pick.contact && contact!==pick) {
      contact=pick;
      note('hit',pick.s.id,pick.contact.d.id);
      if (!pick.s.tm) inc('hit');
    }
    if (pick?.handoff && pick.phase==='roll' && release!==pick) {
      release=pick;
      note(pick.pop?'pop':'roll',pick.s.id);
      if (!pick.s.tm) inc(pick.pop?'pop':'roll');
    }
    if (exchange && (g.phase!=='live' || g.off || g.time-exchange.t>3)) exchange=null;
    if (q && q!==pass) {
      const d = rim(q.from), inward = trail.some(([time,depth])=>g.time-time<=1.1 && depth-d>=1.15);
      const run = q.to, h=game.t5.HOOP;
      const toward = ((h.x-run.x)*run.vx+(h.y-run.y)*run.vy)/Math.max(.1,rim(run));
      tags=[];
      if (q.route?.exchange) tags.push('dho');
      if (q.route?.handoff) tags.push('elbow');
      if (q.to.cutUntil>g.time && toward>1 && rim(run)<5.5) tags.push('cut');
      if (exchange && q.from===exchange.to && q.to===exchange.from && release===exchange.pick &&
          !release.pop && toward>1 && rim(run)<5.5) tags.push('pocket');
      exchange=null;
      if (q.kind==='alley') tags.push('lob');
      if (q.kind==='bounce' && toward>1 && rim(run)<5) tags.push('bounce');
      if (q.from===owner && inward && d<=5.5 && rim(run)>=d+1.5 && rim(run)>4.5) tags.push('kick');
      if (q.from.tm===0) tags.forEach(inc);
      note('pass',q.from.id,run.id,q.kind,tags);
      pass=q;
    }
    if (r && last!==r) {
      if (pass?.from!==r.from || pass?.to!==r.to) tags=[];
      if (!r.from.tm && tags.includes('elbow') && pick?.handoff)
        exchange={from:r.from,to:r.to,pick,t:g.time};
      if (!r.from.tm) tags.forEach(k=>inc(k+'Catch'));
      note('catch',r.to.id,tags);
      shot=false;
    }
    if (r && !shot && r.shotAt!=null && /^(shot|dunk|layup)$/.test(r.to.action?.type)) {
      shot=true;
      if (!r.from.tm && r.shotAt-r.at<=1) tags.forEach(k=>inc(k+'Quick'));
      note('shot',r.to.id,r.to.action.type);
    }
    last=r;
    if (stat('ast')>ast) {
      tags.forEach(k=>inc(k+'Ast'));
      note('assist',tags,stat('alleyDunk'));
      ast=stat('ast');
    }
    const active = g.phase==='live' && !g.needClear && p && !p.tm;
    if (!active || p!==owner) {
      trail=[]; flips=[]; dir=0; episode={}; owner=active?p:null;
    }
    // 同一持球最多计一次。滚动窗口里三次横向反向且没向筐推进，捕捉反复横摆。
    if (active) {
      const d=rim(p), big=['中锋','大前锋'].includes(p.arch.pos);
      trail.push([g.time,d]);
      while (g.time-trail[0][0]>3.55) trail.shift();
      if (big && !episode.stuck && g.time-trail[0][0]>=3.5 && d>=3.5 &&
          Math.max(...trail.map(a=>a[1]))-d<1) {
        inc('stuck'); episode.stuck=true; note('stuck',p.id);
      }
      if (Math.abs(p.vx)>1 && d>=3 && !p.action && !p.post) {
        if (dir && dir*p.vx<0) flips.push([g.time,d]);
        dir=Math.sign(p.vx);
        while (flips.length && g.time-flips[0][0]>1.6) flips.shift();
        if (!episode.shake && flips.length>=3 && flips[0][1]-d<.8) {
          inc('shake'); if (big) inc('bigShake');
          episode.shake=true; note('shake',p.id);
        }
      }
    }
    if (path && f%3===0 && g.phase==='live') {
      const pt=o=>[o.x,o.y,o.z||0].map(x=>+x.toFixed(2));
      frames.push([now(),p?.id??-1,...g.players.map(pt),pt(g.ball),g.off,...g.score]);
    }
  }
  return {frame,end(){
    for (const k of ['alley','alleyDunk','alleyFga','alleyCatch']) row[k]=stat(k);
    if(path) require('node:fs').writeFileSync(path,JSON.stringify({row,hoop:game.t5.HOOP,events,frames}));
  }};
};
