// node qa/brain-post-report.cjs <brain-post-audit 的结果目录> [--verify]
// 按档案中的背打倾向选人，先按球员统计，再汇总。分母包括快传、空接和篮下直接终结。
'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const dir=process.argv[2], games=fs.readdirSync(dir).filter(f=>/^\d+\.json$/.test(f))
  .map(f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'))).sort((a,b)=>a.i-b.i);
assert(games.length,'没有比赛结果');
const groups=new Map(), total=[];
for(const g of games){
  assert.equal(g.postPreference.length,6);
  for(const t of g.touches){
    const pref=g.postPreference[t.id];
    assert(Number.isFinite(pref));
    if(pref<.75)continue;
    if(!groups.has(t.key))groups.set(t.key,{pref,items:[]});
    groups.get(t.key).items.push(t);
    total.push(t);
  }
}
function report(key,pref,items){
  const valid=items.filter(t=>t.post>=6), n=valid.length, N=items.length;
  const count=f=>valid.filter(f).length;
  return {key,pref,touches:N,post:n,pct:+(100*n/N).toFixed(2),continuous:count(t=>t.streak>=6),
    sustained:count(t=>t.post>=18),push:count(t=>t.deep),step:count(t=>t.postStep),
    high:count(t=>t.d0>6.78),pass:count(t=>t.to),badge:count(t=>t.pm),assist:count(t=>t.pm&&t.assist),
    support:count(t=>t.postSpaceMove||t.postCutMove)};
}
const rows=Array.from(groups,([key,g])=>report(key,g.pref,g.items));
assert(rows.length,'未覆盖高倾向球员');
console.log(games.length+' games');
console.table([...rows,report('all',null,total)]);
if(process.argv.includes('--verify')){
  assert.equal(games.length,72);
  games.forEach((g,i)=>assert.equal(g.i,i));
  for(const r of rows)assert(r.post*2>=r.touches,r.key+' 未达全部有效持球的 50%');
}
