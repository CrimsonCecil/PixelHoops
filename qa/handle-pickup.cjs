// 3V3 右杆、方向配运球键和投篮键。浏览器先加载 qa/spin-footwork.cjs，再调 HandlePickup.run(PH, SpinReview.stage)。
(function (root) {
  function run(PH,stage) {
    const gm=PH.game, stats={shots:0,taps:0,waits:0,delay:0,hop120:0,impacts:0,stick:0};
    const check=(ok,msg)=>{if (!ok) throw Error(msg);};
    function scene({key='kyrie',stick=-45,hz=120,hand=1,at=.30,gap=4,angle=-45,seed=17,button=false}) {
      const s=stage(PH,key,{hand,dt:1/hz,stick:hand*stick,gap,angle:angle*hand});
      const {p,d,G,tick,start}=s, b=G.ball, hits=[];
      d.stun=0; p.handX=.33*hand; p.drib=1.4;
      Object.assign(b,{x:p.x+p.handX,y:p.y+.34,z:.13+.65*Math.sin(p.drib)});
      gm.seed(seed);
      gm.setAudioSink((kind,name)=>{if (kind==='play' && name==='bounce') hits.push(b.z);});
      if (button) tick(false,0,{mx:-hand,a3:true});
      const a=button ? p.action : start();
      check(a?.handle,key+' 起手');
      while (p.action===a && a.t/a.T<at) tick(false);
      const id=[a.handle,key,hz,hand,at,gap].join('/')+' ';
      check(p.action===a,id+' 按键前动作失效');
      return {...s,a,b,hits,id};
    }
    function cancel(o) {
      const {hz,hand,tap,side=0}=o;
      const {p,G,tick,a,b,hits,id}=scene(o), pressed=G.time, x=p.x,y=p.y, before=hits.length;
      let n=0, last;
      G.shotClock=.85;
      while (p.action===a && ++n<15) {
        last=[b.x,b.y,b.z];
        tick(false,0,{a1:!tap || n===1,mx:side*hand});
        if (p.action===a) check(b.z<=last[2] && Math.hypot(p.x-x,p.y-y)<1e-6,id+' 按下后前冲或空中反弹');
      }
      const hop=Math.hypot(b.x-last[0],b.y-last[1],b.z-last[2]), wait=(n-1)/hz;
      check(!p.buf && wait<=.065,id+' 等待时间 '+wait);
      if (wait) {stats.waits++; check(hits.length===before+1,id+' 未真实触地');}
      if (o.immediate || before===(o.stick===90?2:1)) check(!wait,id+' 已落地或仍贴手');
      if(!o.early) check(hits.length===(o.stick===90?2:1) && hits.every(z=>z===.13),id+' 拍地次数 '+hits.length);
      stats.delay=Math.max(stats.delay,wait);
      if (!tap) {
        check(p.action?.v===(side?'drift':'pullup') && Math.abs(p.action.vt-(G.time-pressed))<1e-6,id+' 出手或计时');
        check(hop*hz<15,id+' 首帧跳位 '+hop);
        if (hz===120) stats.hop120=Math.max(stats.hop120,hop);
      }
      const shot=p.action, ideal=shot?.ideal;
      while (p.action?.type==='shot' && !p.action.released && ++n<150)
        tick(false,0,{a1:!tap && G.time-pressed<ideal-1/hz});
      if (tap) {check(p.action?.type==='fake' && p.hasBall,id+' 点按丢失');stats.taps++;}
      else {
        check(shot.released && b.state==='shot' && Math.abs(G.time-pressed-ideal)<=1.01/hz && G.shotClock>0,id+' 读秒出手');
        stats.shots++;
      }
      return {vx:shot?.jumpVX*hand,route:a.handle};
    }
    try {
      for(const hz of [120,60,30]) for(const hand of [1,-1]) {
        for(const [key,stick,at] of [['curry',90,.71],['curry',-45,.35],['curry',-90,.4],['kyrie',-45,.30]])
          for(const tap of [false,true]) cancel({key,stick,at,hz,hand,tap});
        cancel({hz,hand,gap:1.45});
        cancel({hz,hand,at:.08,immediate:true,early:true});
        for(const side of [-1,1]) {
          const cut=cancel({hz,hand,side}), free=cancel({hz,hand,side,at:.51,immediate:true});
          check(side*cut.vx>0 && Math.abs(cut.vx-free.vx)<1e-6,'制动吞侧蹬或逆向借速 '+hz+'/'+hand+'/'+side);
        }
      }
      // 新增球路走原来的方向配运球键。换人、换防时都要先拍地。
      const paths=new Set();
      for(const key of ['kyrie','luka','curry']) for(const gap of [1.6,4])
        paths.add(cancel({key,gap,angle:0,hz:120,hand:1,stick:-90,at:.39,button:true}).route);
      check(paths.size===6,'不同球员、不同防守情境的球路');
      // 右杆一直推住也能接急停，包括没有随时干拔徽章的球员。半途取消第二拍不能吞触地声。
      for(const [key,hz,count] of [['sengun',30,1],['sengun',60,1],['sengun',120,1],['curry',30,2]]) {
        const {p,tick,a,id,hits}=scene({key,hz,angle:0,stick:90,at:0,seed:7});
        for(let i=0;i<hz && p.action===a;i++) tick(true);
        check(p.action?.v==='pullup' && hits.length===count && hits.every(h=>h===.13),id+' 右杆长推漏拍');
        stats.stick++;
      }
      // 主动扑防仍可撞停，等硬直恢复才响应同一次按键。
      for(const tap of [true,false]) {
        const {d,p,tick,G,id}=scene({hz:60,gap:1.45,seed:500});
        const range=Math.hypot(d.x-p.x,d.y-p.y);
        d.vx=8*(p.x-d.x)/range; d.vy=8*(p.y-d.y)/range; d.speed=8;
        let queued=false, responded=false;
        for(let i=0;i<90;i++) {
          tick(false,0,{a1:!tap || i===0});
          if (p.stun>0 && p.ib?.k==='a1') {
            check(!p.action && p.hasBall && !p.buf,id+' 重复消费');
            if (tap && p.ib.hd!=null) check(Math.abs(p.ib.hd-1/60)<1e-6,id+' 点按时长');
            queued=true;
          }
          if (tap ? p.action?.type==='fake' : G.ball.state==='shot') {responded=true;break;}
        }
        check(queued && responded && !p.ib,id+' 碰撞硬直吞键');
        stats.impacts++;
      }
      for(const expired of [true,false]) {
        const {p,G,tick,b,id}=scene({});
        if(expired) G.shotClock=.004;
        tick(false,0,{a1:true});
        if(!expired) {
          check(p.buf?.a1,id+' 未进入等待');
          gm.t5.looseBall({x:b.x,y:b.y,z:b.z},1,-1,.7,p.id,'handle');
        }
        for(let i=0;i<90;i++) {
          tick(false);
          check(!p.buf && !p.ib && p.action?.type!=='shot' && p.action?.type!=='fake',id+' 超时或失球后补投');
        }
        if(expired) check(G.off===1,id+' 球钟没有换权');
      }
      return stats;
    } finally { gm.setAudioSink(null); }
  }
  if(typeof module==='object') {
    module.exports={run};
    if(require.main===module) console.log('PASS',run(require('./replay-record.cjs').load(null,()=>.36,true),require('./spin-footwork.cjs').stage));
  } else root.HandlePickup={run};
})(typeof window==='undefined'?globalThis:window);
