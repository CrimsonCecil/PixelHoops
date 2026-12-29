// node qa/head-vision-probe.cjs。比较观察瞬间的肩向与物理步结束后的实际绘制角，旧版可用相同脚本。
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {start} = require('./brain-teamwork.cjs');
const {trial} = require('./brain-clear-look.cjs');
const {game, T3} = PH, {G} = game, hoop = game.t5.HOOP;
const diff = (a,b) => Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))*180/Math.PI;
const rows = [], pending=[];
const byRole = {};
function record(id, gaze) {
  const p = G.players[id];
  const role=p.hasBall ? p.action?.type || 'holder' : 'offball';
  const sample=byRole[role]??={count:0,torsoMax:0,turns:0,drawGap:0};
  sample.count++;
  sample.torsoMax=Math.max(sample.torsoMax,diff(gaze,PH.torsoYaw?.(p)??p.face));
  if(diff(gaze,PH.headYaw(p))>45)sample.turns++;
  pending.push({p,gaze,sample});
  if (p.hasBall) rows.push({id, gaze, before:p.action?.type ?? null});
}
// observe 的 E 是闭包私有变量。仅给本次 Node 进程的模块副本加读数，球员、输入、时钟和随机流原样保留。
const src = fs.readFileSync(path.join(__dirname,'../js/brain3.js'),'utf8');
const hook = src.match(/^ +E\.gaze = [^;]+;/m)?.[0];
assert.ok(hook);
assert.equal(src.split(hook).length,2,'请重新核对视线采样位置');
new Function('recordHeadAngle',src.replace(hook,hook+' recordHeadAngle(id,E.gaze);'))(record);
const tick = T3.tick;
T3.tick = function (...args) {
  const n = rows.length, result = tick.apply(this,args);
  for (const {p,gaze,sample} of pending) if(diff(gaze,PH.headYaw(p))>45)sample.drawGap++;
  pending.length=0;
  for (let i=n;i<rows.length;i++) {
    const r=rows[i], p=G.players[r.id], head=PH.headYaw(p), rim=Math.atan2(hoop.y-p.y,hoop.x-p.x);
    Object.assign(r,{key:p.arch.key, time:G.time, after:p.action?.type ?? null, stillHeld:p.hasBall,
      gap:diff(r.gaze,head), eyeToRim:diff(r.gaze,rim), headToRim:diff(head,rim)});
  }
  return result;
};
const fmt = n=>Number(n.toFixed(2));
const pack = r=>({key:r.key,time:fmt(r.time),eyeToRim:fmt(r.eyeToRim),headToRim:fmt(r.headToRim),gap:fmt(r.gap)});
for(const mode of ['','short','reset']){
  rows.length=0;
  const t=trial(PH,8128,'rsheppard',mode);
  console.log('8128',mode||'full',{first:t.first,wait:t.wait||0,...pack(rows[0])});
}
rows.length=0;
for(const key of Object.keys(byRole))delete byRole[key];
start(['rsheppard','draymond','gobert','mccollum','daniels','ejiofor'],'auto',19201,21);
for(let n=0;n<3600 && G.phase!=='over';n++) T3.tick(1/60,{});
const held=rows.filter(r=>!r.before&&!r.after&&r.stillHeld);
console.log('active holder samples',held.length,'gap > 45°',held.filter(r=>r.gap>45).length);
console.table(Object.entries(byRole).map(([role,r])=>({role,count:r.count,
  torsoMax:fmt(r.torsoMax),prevHeadOver45:r.turns,drawHeadOver45:r.drawGap})));
if(PH.Brain3.neckLimit){
  // 不剔除背身、动作用球或接球。达不到目标时必须由余光和记忆接续。
  for(const r of Object.values(byRole))assert(r.torsoMax<113,JSON.stringify(r));
  assert(held.length>100 && held.filter(r=>r.gap>45).length<.05*held.length);
}
for(const time of [39.01667,49.81667]) {
  const r=held.find(r=>Math.abs(r.time-time)<.001);
  if (r) console.log('sample',pack(r));
}
T3.stop();
PH.manager.cancel();
