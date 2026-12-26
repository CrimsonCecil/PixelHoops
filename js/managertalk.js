// 街区经理人场边喊话。台词按事件触发，节流用实际时间，不占用实战随机数。
(function(){
  const PH=window.PH, $=id=>document.getElementById(id);
  let pending,expiry,sequence=0,quietUntil=0,coach=null,live=null;
  let planned=null;
  const line=(role,n)=>PH.managerLines[role].lines[n];
  const duration=(role,n)=>line(role,n).n*24;
  function dismiss(){
    clearTimeout(expiry);
    $('ml-call')?.remove();
    PH.audio.stopCoachVoice();
  }
  function clear(){
    ++sequence;
    clearTimeout(pending);
    dismiss();
  }
  function stop(){
    clear();
    coach=live=null;
    quietUntil=0;
  }
  function inMatch(){
    const g=PH.game.G;
    return live && PH.T3.T.manager===live && PH.T3.T.on && g.winner<0
      && !PH.audio.paused && !document.hidden;
  }
  function available(){
    const g=PH.game.G;
    return inMatch() && !g.intro && !g.replay && !PH.managerCutin.active;
  }
  function occupied(){
    const g=PH.game.G;
    // 进球死球后可能接回放和对方变阵。此时比分牌下的气泡会被遮住。
    return g.intro || g.replay || PH.managerCutin.active || $('mh-trigger') ||
      g.phase==='dead' || (g.phase==='check' && g.hlQ && PH.T3.T.replay && PH.game.replayFlow.enabled());
  }
  function show(d,role,n,title,scene,valid,side){
    clear();
    const seq=sequence,it=line(role,n),ref=role==='ref';
    const box=document.createElement('div');
    box.id='ml-call';box.dataset.scene=scene;box.dataset.role=role;
    const comic=!ref && (scene==='game' || scene==='duel');
    const team=side ?? 0;
    if(comic) box.dataset.side=team;
    box.className=ref?'ml-ref':comic?'ml-comic':'ml-notice '+PH.vcl(d.ovr);
    box.setAttribute('role','status');
    let onStart;
    if(ref){
      box.setAttribute('aria-label','裁判');
      box.textContent=it.t;
    }else{
      box.innerHTML=`<canvas width="40" height="40" aria-hidden="true"></canvas>
        <div class="ml-copy"><strong>${d.name} · ${title}</strong><p>${it.t}</p></div>`;
      const canvas=box.querySelector('canvas');
      if(comic) onStart=PH.managerBubble.draw(canvas,d.id,team,it.short);
      else PH.managerPortrait.draw(canvas,d.id);
    }
    $(comic || ref?'scorebar':'stage').append(box);
    const alive=()=>sequence===seq && box.isConnected && valid();
    PH.audio.coachVoice(role,n,alive,scene==='duel' || scene==='game' && !ref && n<6,onStart);
    expiry=setTimeout(()=>{ if(seq===sequence)dismiss(); },Math.max(1850,duration(role,n)+360));
  }
  function plan(d){
    if(!d) return;
    planned={id:d.id,at:performance.now()};
    show(d,d.role,0,'布阵','plan',()=>$('menu').dataset.view==='manager' && !!document.querySelector('.mg-planning'));
  }
  function cutin(){
    if(!coach || !live) return;
    quietUntil=performance.now()+3700;
    show(coach,coach.role,1,'变阵','cutin',()=>PH.T3.T.manager===live && !PH.audio.paused);
  }
  function after(ms,fn){
    const seq=sequence;
    clearTimeout(pending);
    // 只保留下一句。过场等画面恢复，暂停、结束、换场和新口令会取消旧任务。
    function deliver(){
      if(sequence!==seq || !inMatch()) return;
      if(occupied()){ pending=setTimeout(deliver,80); return; }
      fn();
    }
    pending=setTimeout(deliver,ms);
  }
  function afterPlayer(wait,fn) {
    // 进球后球员也可能稍晚接话，真正开口前再检查一次。
    after(Math.max(wait,Math.min(2350,PH.audio.voiceRemaining()+60)),()=>{
      const left=PH.audio.voiceRemaining();
      if(left>0) after(Math.min(1650,left+50),fn);
      else fn();
    });
  }
  function start(bench){
    stop();
    live=bench;
    coach=bench.signature?.info;
    if(!coach) return;
    const d=coach, role=d.role;
    // 对方只参与场边对白，不给电脑队增减属性，也不改变比赛随机序列。
    const round=PH.manager.get().wins.length;
    const rivalRole=role==='hot'?'comic':role==='comic'?'hot':null;
    const candidates=PH.managerSkills.staff.filter(c=>c.role===rivalRole);
    const rival=candidates.length ? candidates[round % candidates.length] : null;
    let scores=[0,0],fouls=0,exchanged=false;
    function duel(tm) {
      const g=PH.game.G;
      if(!rival || exchanged || scores[0]+scores[1]<3 || Math.abs(g.score[0]-g.score[1])>4) return false;
      const first=tm?rival:d, second=tm?d:rival;
      // 每两句为一组。进球方先挑衅，另一队用不同声线回嘴。
      let pair=(round + d.id + g.score[tm]) % 4;
      // 「先看看比分再吹吧」只让领先一方用。
      if(first.role==='comic' && pair===0 && g.score[tm]>=g.score[1-tm]) pair=2;
      const n=8+2*pair;
      const valid=()=>available() && !PH.game.G.ft && !$('mh-trigger');
      const say=(c,i,side)=>show(c,c.role,i,side?'对方教练':'我方教练','duel',valid,side);
      quietUntil=performance.now()+11000;
      afterPlayer(850,()=>{
        if(!valid())return;
        exchanged=true;
        say(first,n,tm);
        afterPlayer(duration(first.role,n)+140,()=>{
          if(valid())say(second,n+1,1-tm);
        });
      });
      return true;
    }
    if(rival)PH.audio.warmCoachVoice(rival.role);
    PH.audio.warmCoachVoice(role); PH.audio.warmCoachVoice('ref');
    // 跳过赛前布阵也能听见签约教练。最近刚布置过战术时不重复。
    if(planned?.id!==d.id || performance.now()-planned.at>30000){
      afterPlayer(350,()=>{
        if(PH.game.G.score.every(n=>n===0) && !PH.game.G.ft) show(d,role,0,'开场','game',available);
      });
    }
    planned=null;
    bench.onScore=(tm,assisted)=>{
      if(!inMatch() || performance.now()<quietUntil) return;
      const variant=scores[tm]++%2;
      // 纯趣味卡第一次得分或打铁改由技能台词接管。
      if(d.flavor && !bench.signature.active && d.condition==='score' && tm===0) return;
      if(duel(tm))return;
      quietUntil=performance.now()+(role==='hot'?5900:8200);
      let n=(tm?4:2)+variant;
      if(!tm && role==='calm') n=assisted?2:3;
      if(!tm && role==='warm') n=assisted?3:2;
      if(!tm && d.id===6) n=3;
      afterPlayer(880,()=>{
        show(d,role,n,tm?'失分':'好球','game',available);
      });
    };
    bench.onFoul=(tm,technical)=>{
      if(!available()) return;
      if(tm===0){
        if(!PH.game.G.ft?.blocking && performance.now()>=quietUntil){
          quietUntil=performance.now()+4600;
          afterPlayer(980,()=>show(d,'ref',0,'防守犯规','game',available));
        }
        return;
      }
      fouls++;
      if(!technical && (fouls%2===0 || performance.now()<quietUntil-4200))return;
      const n=role==='hot' && technical?7:6;
      const reply=technical?3:role==='hot'?(fouls%4===1?7:1):role==='comic'?5:
        PH.game.G.ft?.blocking?6:(fouls%4===1?4:2);
      quietUntil=performance.now()+8500;
      afterPlayer(920,()=>{
        show(d,role,n,technical?'抗议过激':'质疑判罚','game',available);
        after(duration(role,n)+160,()=>{
          show(d,'ref',reply,technical?'场边判罚':'维持判罚','game',available);
          if(!technical && (role==='calm'||role==='warm') && fouls===1){
            after(duration('ref',reply)+180,()=>show(d,role,7,'提醒队员','game',available));
          }
        });
      });
    };
    bench.signature.notify=info=>{
      if(!info.flavor) { PH.managerStaff.notify(info);return; }
      quietUntil=performance.now()+5300;
      afterPlayer(620,()=>show(info,role,info.condition==='miss'?7:2,info.skill,'game',available));
    };
  }
  PH.managerTalk={plan,cutin,start,clear,stop};
})();
