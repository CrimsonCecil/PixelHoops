// node qa/brain-screen-target.cjs baseA.json baseB.json nextA.json nextB.json
// 每版各用 brain-screen-frequency --games 72 --verify --out 生成两组。B 加 --mixed --offset 72。
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const files=process.argv.slice(2);
assert.equal(files.length,4,'需要前后两版各一组常规阵容和一组混合阵容');
function read(paths) {
  const rows=paths.flatMap(file=>{
    const part=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.equal(part.length,72,file);
    return part;
  });
  rows.forEach((g,i)=>{
    assert(g.index===i&&g.seed===6013+i*47&&g.attack===(i%12<6?'auto':'pick'),'场次、种子或战术不符 '+i);
    assert.equal(g.screens.length,g.contact,'仅按实挡计数');
  });
  assert.equal(new Set(rows.map(g=>g.lineup)).size,12,'两批必须使用不同阵容');
  return rows;
}
const before=read(files.slice(0,2)), after=read(files.slice(2));
assert.deepEqual(before.map(g=>g.lineup),after.map(g=>g.lineup),'前后阵容不符');
const deep=s=>s.depth>=8.5, wide=s=>s.depth>=6.75&&Math.abs(s.x)>=3.5;
function stats(games) {
  const hits=games.flatMap(g=>g.screens);
  const count=test=>hits.filter(test).length;
  const total=key=>games.reduce((sum,g)=>sum+g[key],0);
  return {deep:count(deep),wide:count(wide),both:count(s=>deep(s)&&wide(s)),
    contact:hits.length,arc:count(s=>s.depth>=6.75),regular:count(s=>s.depth>=6.75&&!deep(s)&&!wide(s)),
    tov:total('tov'),seconds:Math.round(total('time'))};
}
const a=stats(before),b=stats(after);
console.table({before:a,after:b,standard:stats(after.slice(0,72)),mixed:stats(after.slice(72))});
for(const key of ['deep','wide']) {
  assert(b[key]>=90&&b[key]<=110,key+' 144 场目标约 100 次，允许上下浮动 10 次');
  assert(b[key]>a[key],key+' 未比调整前增加');
}
for(const fn of [deep,wide]) {
  const events=after.flatMap(g=>g.screens).filter(fn);
  for(const plan of ['auto','pick'])
    assert(events.filter(s=>s.plan===plan).length>=10,plan+' 需稳定打出两类掩护');
  assert(after.filter(g=>g.screens.some(fn)).length>=45,'不能只靠少数几场堆叠次数');
}
for(const key of ['contact','arc','regular'])assert(b[key]>=a[key]*.9,key+' 至少保留九成');
assert(b.tov<=a.tov+after.length*.25&&b.seconds<=a.seconds*1.1,'失误或时长超标');
