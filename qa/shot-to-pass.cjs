// 真实比赛引擎、全卡档案及急停改传。浏览器验收和 Node 共用同一批输入。
(function(root) {
'use strict';
function check(PH, play) {
  const {game:gm,AirPass:d,history:h}=PH;
  const ok=(v,msg)=>{if(!v)throw Error(msg);};
  const base=Object.keys(gm.ARCH), eras=h.clubIds.flatMap(id=>h.eraRoster(id));
  const ids=new Set([...base,...eras]), bins=new Set();
  const example={};
  let min=1,max=0;
  for (const id of ids) {
    const arch=gm.ARCH[id], {quality,grace}=d.profile(arch);
    ok(quality>=0 && quality<=1 && grace>=.02 && grace<=.1,id+' 的假投真传无效');
    const p={arch,r:arch,face:0,pose:{},x:0,y:0}, prep=d.prep(p,{x:1,y:0});
    ok(prep.grace===grace && prep.windup>0,id+' 动作页和改传能力不一致');
    bins.add(grace);
    min=Math.min(min,grace); max=Math.max(max,grace);
    if (['jokic','shaq','kyrie','curry'].includes(id)) example[id]=Math.round(grace*1000);
  }
  ok(eras.length>28000 && base.length>5100 && bins.size>=70,'球员覆盖或区分度不足');
  const timing=[];
  for (const key of ['kyrie','curry','jokic','shaq']) {
    for(const lag of [0,.075,.16]) {
      let prev,original,action,launch,step=0,legs;
      const dt=1/60, diff=(u,v)=>u.map((x,i)=>x-v[i]);
      const feet=k=>['L','R'].map(s=>diff(k['foot'+s],k['hip'+s]));
      // 在真实出手帧按传球，观察腾空脚步、送臂、离手与出手统计。
      play(PH,'stride',{key,hz:60,error:lag, dish:true},({p,G,b,k,a,n})=>{
        if(!a) return;
        if(p.action===a){prev=feet(k);original=p.pose.shotLegs;}
        if(!action && p.action?.type==='airPass'){
          action=p.action;
          ok(action.source==='shot',key+' 必须从投篮改传');
          if (action.releaseAt>dt) ok(p.hasBall && b.state==='held',key+' 送臂期间持球');
          else ok(action.released && b.state==='pass',key+' 落地前最后一帧必须完成传球');
          if (original && original!=='keep') {
            if(p.z>0) ok(original===p.pose.shotLegs,key+' 丢了投篮腿姿');
            step=Math.max(...feet(k).map((v,i)=>Math.hypot(...diff(v,prev[i]))));
            ok(step<.14,key+' 改传瞬移 '+step);
          }
        }
        if(action && p.action===action) {
          const current=['L','R'].flatMap(s=>['knee','foot'].map(part=>diff(k[part+s],k['hip'+s])));
          if(legs) ok(current.every((v,i)=>Math.hypot(...diff(v,legs[i]))<.18),key+' 收势时反折 '+n);
          legs=current;
        }
        if (action?.released && !launch) launch={n,state:b.state};
      });
      ok(action && launch?.state==='pass' && gm.G.stats[1].fga===0,key+' 改传未成功');
      ok(lag>0 || action.late===0,'压最佳出手点不追加偏差');
      timing.push({key,lag,late:+action.late.toFixed(3),footCm:+(step*100).toFixed(1)});
    }
  }
  const late=(id,lag)=>timing.find(t=>t.key===id&&t.lag===lag).late;
  ok(late('jokic',.075)===0 && late('shaq',.075)>0,'相同时机有不同晚传容错');
  ok(late('jokic',.16)>0 && late('jokic',.16)<late('shaq',.16),'过宽限后逐步加大误差');
  return {players:base.length,eras:eras.length,total:ids.size,grace:[min,max],distinct:bins.size,example,timing};
}
if(typeof module==='object'){
  const {play,loadVersion}=require('./new-shots.cjs');
  console.log(JSON.stringify(check(loadVersion(),play)));
} else root.checkShotPass=check;
})(globalThis);
