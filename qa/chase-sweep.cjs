// node qa/chase-sweep.cjs [--seed 293513] [--profile file] [--root dir] [--out file]
// 只变追防人；每个落点使用同一场内种子做一对左右镜像。另一个随机流只负责几何。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {trial}=require('./chase-drill.cjs');
const opt=(k,d)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:d;
const root=path.resolve(opt('--root',path.join(__dirname,'..'))),profile=opt('--profile');
const hash=f=>crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex');
const hashes=Object.fromEntries(['game','team3','brain3'].map(k=>[k,hash(path.join(root,'js',k+'.js'))]));
let init=Number(opt('--seed',293513)),rng=init;
const uniform=(a,b)=>+(a+(b-a)*((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/2**32)).toFixed(3);
const keys=['lebron','wemby','robwilliams','jjj','holiday','kgeorge'], rows=[],traits={};
const points=[];
function add(scene,n,lag,lat,speed){
  for(let i=0;i<n;i++){
    const p={lag:uniform(...lag),lat:uniform(...lat)*(i%2?-1:1),speed:uniform(...speed),pace:uniform(3.9,4.35),depth:uniform(2.86,3.06),sd:Math.floor(uniform(10000,9999999))};
    for(const side of [-1,1])points.push({scene,...p,side});
  }
}
add('shoulder',12,[.63,.97],[1.08,1.52],[5.85,6.75]);
add('narrow',6,[.82,1.13],[.35,.82],[5.85,6.75]);
add('trailing',8,[1.19,1.55],[.83,1.44],[5.85,6.75]);
add('slow',8,[.63,.97],[1.08,1.52],[.05,1.35]);
add('far',6,[3.35,3.94],[.6,1.44],[5.85,6.75]);
for(const key of keys)for(const [i,{scene,...p}] of points.entries()){
  const x=trial({...p,key,wings:['nurkic','portis']});
  const d=PH.game.G.players[3],a=d.action;
  traits[key]??={skill:d.arch.skill?.name||null,blk:d.r.blk,vert:d.r.vert,def:d.r.def,dcon:d.r.dcon,spd:d.r.spd,h:d.h,wing:d.r.wing};
  const valid=!!(x.block&&x.blk&&x.touch&&!x.lateTouch);
  // 旧、新两版同样按起跳时的身体方向和投影算，不看技能名与追帽动画。
  const rear=!!(x.jump&&!x.reb&&x.jumpLead<0&&x.rel<-.3);
  const chase=rear&&valid,skill=!!(valid&&x.skill&&d.sk.cd>0);
  rows.push({...x,i,scene,rear,valid,chase,trigger:skill?(a?.rimB?'rim':'chase'):null,engineChase:!!(valid&&a?.pursuit)});
  assert.equal(x.action,'layup');assert.equal(x.start,4);assert(x.air&&x.resolved);
  assert.equal(!!x.block,!!x.blk);
  if(x.block)assert(x.touch&&x.jump&&x.jump<=x.touch&&x.touch===x.block&&!x.made&&!x.foul);
  if(x.foul)assert(x.ft===(x.made?1:2)&&x.and===(x.made?2:0)&&x.fg===+x.made);
}
function summarize(selected){
  const result={};
  for(const key of keys){
    const r=selected.filter(x=>x.key===key);
    const n=fn=>r.filter(fn).length;
    result[key]={n:r.length,jump:n(x=>x.jump&&!x.reb),rear:n(x=>x.rear),touch:n(x=>x.touch&&!x.lateTouch),block:n(x=>x.valid),
      chase:n(x=>x.chase),left:n(x=>x.chase&&x.side<0),right:n(x=>x.chase&&x.side>0),skill:n(x=>x.chase&&x.trigger),
      plain:n(x=>x.chase&&!x.trigger),pursuit:n(x=>x.engineChase),late:n(x=>x.block&&x.lateTouch),made:n(x=>x.made),foul:n(x=>x.foul),and1:n(x=>x.and)};
  }
  return result;
}
const summary=summarize(rows);
const groups=Object.fromEntries([...new Set(points.map(x=>x.scene))].map(k=>[k,summarize(rows.filter(x=>x.scene===k))]));
console.log(root,hashes,profile);console.table(summary);
for(const [scene,g] of Object.entries(groups))console.log(scene+' x'+g.lebron.n,keys.map(k=>k+':'+g[k].chase+'/'+g[k].foul).join(' '));
if(opt('--out'))fs.writeFileSync(opt('--out'),JSON.stringify({hashes,profile,seed:init,points,traits,summary,groups,rows},null,2)+'\n');
