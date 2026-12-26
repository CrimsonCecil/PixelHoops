// 汇总逐人证据。实机、静态目检、试听和对照比赛各自保留结论，不自动签核。
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const P = require('./replay-record.cjs').load(), { ARCH:A, ROSTER:keys } = P.game;
const dir = path.resolve(process.argv[2] || '.');
const load = name => JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8'));
const write = (name,data) => fs.writeFileSync(path.join(dir,name),data);
const parts = ['face','body','voice','skill','selection','portraits'].map(name=>{
  const obj = load(name), records = obj.results || obj;
  assert.deepEqual(Object.keys(records).sort(),Array.from(keys).sort(),name+' 名单不完整');
  return records;
});
const [face,body,voice,skill,selection,portraits]=parts;
const voices = require('../vo/manifest.json').voices;
global.window = {PH:P};
require('../js/career-data.js');
require('../js/arcade.js');
const history = path.join(dir,'followups.jsonl');
const followups = fs.existsSync(history) ? fs.readFileSync(history,'utf8').split('\n').filter(Boolean).map(x=>JSON.parse(x)) : [];
for (const f of followups) assert(A[f.key] && f.at && f.evidence && f.note && f.area, '复核记录缺少证据');
const tierNames = { grey:'灰',white:'白',green:'绿',blue:'蓝',orange:'橙',gold:'金',purple:'紫' };
const places = {};
for (const ab of P.T5.teamList()) {
  const {start,bench}=P.T5.lineup(ab);
  start.forEach((k,i)=>places[k]='首发 '+['PG','SG','SF','PF','C'][i]);
  bench.forEach(k=>places[k]='替补');
}
const events = {three:'三分', ankle:'晃倒', steal:'抢断', fall:'倒地', taunt:'挑衅', dom:'压制', stop:'防成', dunk:'扣篮', block:'封盖', post:'背打'};
const readable = note=>note.replace(/\b[a-z]+\b/g,t=>Object.hasOwn(events,t)?events[t]:A[t]?.full||t);
const rows = Array.from(keys,k=>{
  const a=A[k], code=a.team, isNew=['tyrekekey','drewpeterson'].includes(k);
  const v=voices[k], f=face[k], b=body[k], u=voice[k], s=skill[k], q=selection[k];
  for (const item of [f,b,u,s,q]) assert(item.status && item.note,k+' 缺少分项记录');
  assert.equal(f.team,code,k+' 造型报告过期');
  assert.equal(q.evidence.team,code,k+' 选人报告过期');
  assert.equal(q.evidence.ovr,a.ovr,k+' 评级过期');
  const { five, street, manager, position3, tierLabel } = q.evidence;
  const slot = five?.slot ? '首发 '+five.slot : five?.on ? '替补' : '不进球队阵容';
  assert.equal(slot, places[k] || '不进球队阵容', k+' 首发或替补复核结果过期');
  const roles = [position3, manager.eligible.join(' / '),
    street.signed ? street.seat+'可签入' : '未进入候选',
    manager.signed ? manager.seat+'可签入' : manager.rival ? '固定对手' : '未达到初选或奖励档位'];
  const sample = v.lines.walk?.[0] || v.lines.intro?.[0] || v.lines.make?.[0] || Object.values(v.lines).flat()[0];
  const bytes = fs.readFileSync(path.resolve(__dirname,'../vo',v.s)).subarray(sample.o*120,(sample.o+sample.n)*120);
  assert(bytes.length && bytes.length===120*sample.n,k+' 试听片段不全');
  const latest = followups.filter(x=>x.key===k);
  const priority = (isNew?120:0) + (/优先|待补/.test(f.status)?54:/同像/.test(f.status)?22:0) +
    (u.leadRisk.length?35:0) + (s.status==='实战未触发'?43:0) + (q.status!=='通过'?12:0);
  return {k,cn:a.full,en:P.arcade.english(a),team:code,club:code==='FA'?'离队球员':code==='LEG'?'传奇':P.game.NBA[code].name,
    number:a.num,pos:a.pos,ovr:a.ovr,grade:tierNames[P.arcade.ratingClass(a.ovr).slice(7)],rook:P.arcade.rookie(a),
    roles,tierLabel,bench:places[k]||'不进球队阵容',height:b.evidence.listedCm,weight:b.evidence.listedKg,photo:portraits[k],
    ref:/^https:\/\//.test(f.reference)?f.reference:null,sheet:f.sheet,hasCareer:!!P.careerData.players[k],
    skill:a.skill?.name||'',condition:a.skill?.cond||'',passive:s.passive.name,cast:s.on?.casts,played:s.on?.n,
    shared:u.pack,heard:u.heardOwn.length,clips:u.clips,lead:u.leadRisk.length,missing:u.missing.length,
    areas:[f,b,u,s,q].map(x=>[x.status,readable(x.note)]),sample:sample.t,sound:bytes.toString('base64'),
    isNew,priority,latest};
});
rows.sort((a,b)=>b.priority-a.priority||b.ovr-a.ovr||a.k.localeCompare(b.k));
const queue = rows.filter(r=>!r.latest.length).concat(rows.filter(r=>r.latest.length).sort((a,b)=>a.latest.at(-1).at.localeCompare(b.latest.at(-1).at)));
const brief = rows.map(({photo,sound,...r})=>r);
write('roster.json',JSON.stringify(brief,null,2));
write('queue.json',JSON.stringify(queue.map(r=>({key:r.k,name:r.cn,areas:r.areas.map(x=>x[0]),reviews:r.latest.length})),null,2));
const fields = ['球员ID','球员','英文名','队码','球队','球衣','位置','五对五','总评','品阶','球员定位','三对三','可打席位','街球','经理','赛季新秀','身高cm','体重kg','专属','打法被动','主包已听','主包总句数','面部发型','身材','语音','专属评估','选人','造型说明','身材说明','语音说明','专属说明','选人说明','后续复核次数'];
const data = rows.map(r=>[r.k,r.cn,r.en,r.team,r.club,r.number,r.pos,r.bench,r.ovr,r.grade,r.tierLabel,...r.roles,r.rook?'是':'否',r.height,r.weight,r.skill,r.passive,r.heard,r.clips,...r.areas.map(x=>x[0]),...r.areas.map(x=>x[1]),r.latest.length]);
const quote = x=>'"'+String(x??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';
write('roster.csv','\ufeff'+[fields,...data].map(a=>a.map(quote).join(',')).join('\r\n'));
const template=fs.readFileSync(path.join(__dirname,'audit-roster.html'),'utf8');
write('index.html',template.replace('/*DATA*/',()=>JSON.stringify(rows).replace(/</g,'\\u003c')));
console.log('逐人汇总',rows.length,'人，首轮后记录',followups.length,'条');
