// node qa/brain-guard-turn.cjs [--profile C1.json]
// 只控制进攻传球和初始视线。协防、转头、换防、球飞行和接球均由实战执行。
'use strict';
const assert=require('node:assert/strict');
const {stage}=require('./brain-teamwork.cjs');
const {T3,game}=PH,{T}=T3,{G,t5:A}=game;
function trial(side,face,throwAt,guard='holiday') {
  return stage({
    keys:['harden','klay','markkanen','curry',guard,'jjj'],
    at:[[0,10.94],[1.4,5.9],[6.6,8.6],[.75,10.09],[0,9],[6.5,9.7]],side,run(){
      const [h,w,,,p]=G.players;
      for (const q of G.players) if(q!==p) q.ctrl='p1';
      p.face=face*Math.PI/2;
      const r={side,guard,face};
      for (let i=0;i<65;i++) {
        T3.tick(1/60,{0:{...A.zeroInp(),pass:i===throwAt,passKind:'chest',to:w}});
        const eye=T.brain.guardEyes?.[p.id];
        if (T.cover?.helper===p) r.help??=i;
        if (eye?.seen[h.id]) r.first??=i;
        if (T.pass?.t>0) r.release??=i;
        if (eye?.recover) r.turn??=i;
        if (eye?.seek?.search) r.search??=i;
        if (r.turn!=null && !eye?.recover) r.resume??=i;
        if (w.hasBall && T.lastPass?.from===h && T.lastPass?.to===w) r.caught??=i;
        if (r.release!=null && eye?.seen[w.id]?.at>G.time-.021) r.sight??=i;
        if (r.release!=null && p.vy<-1) r.chase??=i;
      }
      return r;
    }
  });
}
for(const side of [-1,1]) {
  const blind=trial(side,1,4), front=trial(side,-1,4), scan=trial(side,-1,-1);
  assert.equal(blind.help,0);
  assert.equal(front.help,undefined);
  assert(scan.first>0 && scan.first<45 && scan.help>=scan.first,'背对球不能立刻夹击，也不能始终看不到球');
  assert(blind.release<blind.turn && blind.turn<blind.search && blind.search<=blind.resume,
    '出球后才允许先转头、再恢复追防');
  assert(blind.sight>blind.release && blind.resume>=blind.sight && blind.chase>blind.release+3 &&
    blind.chase<blind.caught && blind.caught<55,JSON.stringify(blind));
  assert(front.sight<=front.release+1 && front.turn==null && front.chase<blind.chase &&
    front.caught<55,JSON.stringify(front));
  console.log({blind,front,scan});
}

// 曾看见原对位，协防后丢失视野。左右变向使用实际跑动输入，不能提前跟着背后的人变向。
function behind(side,direction) {
  return stage({keys:['harden','klay','markkanen','curry','holiday','jjj'],
    at:[[0,10.94],[.5,5.9],[6.6,8.6],[.75,10.09],[0,9],[6.5,9.7]],side,run(){
      const [h,w,,,p]=G.players;
      for (const q of G.players) if(q!==p) q.ctrl='p1';
      p.face=side>0?0:Math.PI;
      const r=[];
      for (let i=0;i<24;i++) {
        T3.tick(1/60,{0:{...A.zeroInp(),pass:i===8,passKind:'chest',to:w},
          1:{...A.zeroInp(),mx:i>=10?direction:0,sprint:true}});
        const eye=T.brain.guardEyes?.[p.id];
        if(i<10)continue;
        assert.equal(eye?.help,h);
        const prior=eye.seen[w.id];
        assert(prior && G.time-prior.at>.025 && G.time-prior.at<.24,'必须曾看见对位、随后丢失视野');
        assert(T.pass && T.pass.from===h && T.pass.to===w && G.ball.state==='pass');
        r.push({i,t:T.pass.t,x:w.x,state:[prior.x,prior.y,prior.at,p.x,p.y,p.vx,p.vy,p.face,p.ai.hx,p.ai.hy]});
        if(T.pass.t>0)break;
      }
      assert(r.length>=4 && r.at(-1).t>0 && r.at(-2).t<=0);
      return r;
    }
  });
}
for(const side of [1,-1]){
 const left=behind(side,-1),right=behind(side,1);
 assert(right.at(-2).x-left.at(-2).x>.12,'接球人须在球离手前真正向两侧分开');
 assert.deepEqual(left.map(r=>r.state),right.map(r=>r.state),'未观察到变化前守方不得提前跟随后方变向');
 console.log({side,frames:left.length,flight:left.at(-1).i,hidden:[left.at(-2).x,right.at(-2).x],track:left.at(-2).state.slice(-2)});
}
