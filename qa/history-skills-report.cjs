// node qa/history-skills-report.cjs <trial-dir> <revision> for a completed full-cohort run.
// All counts come from the four raw rows per seed, checked against the runner's own export.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const [target,revision]=process.argv.slice(2);
assert(target && /^[a-f0-9]{16}$/.test(revision || ''),'provide a trial directory and revision');
const out=path.resolve(target),read=f=>fs.readFileSync(path.join(out,f),'utf8');
const result=JSON.parse(read('history-skills-'+revision+'.json'));
assert.equal(result.revision,revision);
assert.equal(result.engine,'3v3');
assert.equal(result.target,11);
assert(!result.override);
const records={};
if (fs.existsSync(path.join(out,'engine-check.json'))) {
  const reference=JSON.parse(read('engine-check.json'));
  assert.equal(reference.revision,revision);
  assert.equal(Object.keys(reference.changes).length,0);
  for (const [k,a] of Object.entries(reference.inputs)) if (a.historical && a.legend) records[k]=a;
} else {
  const P=require('./replay-record.cjs').load(null,null,true);
  for(const k of P.game.ROSTER) {
    const a=P.game.ARCH[k];
    if (a.historical && a.legend) records[k]={...a,name:a.full || a.name,roleName:P.PT.types[a.roleType].name};
  }
}
const keys=Object.keys(records);
assert.deepEqual(result.results.map(r=>r.key).sort(),keys.slice().sort());
const sum=(rows,k)=>rows.reduce((v,r)=>v+(typeof k==='function'?k(r):r[k]),0);
const win=r=>r.winner===r.side;
const margin=r=>r.score[r.side]-r.score[1-r.side];
const routeNames={lift:'迎防急停',post:'低位强打',pivot:'背身转身',bank:'侧面出手',range:'三分与关键中投',elbow:'中距离跳投',
  catch:'跑空接应与接投',slash:'突破上篮与助跑扣篮',finish:'篮下终结',roll:'近筐出手',help:'协防干扰',paint:'禁区干扰',
  wing:'外线干扰',press:'远端压迫',dish:'空位分球',feed:'内线传球',outlet:'长传发动',board:'篮板后回体'};
const rows=[],players={};
for(const exported of result.results) {
  const k=exported.key,actor=records[k],route=actor.skill.route;
  const live=[],locked=[];
  for(let pair=0;pair<result.pairs;pair++) {
    const batch=read('skill-samples/'+revision+'/'+k+'-'+pair+'.jsonl').trim().split('\n').map(line=>JSON.parse(line));
    assert.equal(batch.length,4);
    for(let i=0;i<4;i++) {
      const r=batch[i];
      assert.equal(r.revision,revision);
      assert.equal(r.key,k);
      assert.equal(r.pair,pair);
      assert.equal(r.side,i>>1);
      assert.equal(r.on,i%2===0);
      assert.equal(r.seed,batch[0].seed);
      assert.deepEqual(r.players,batch[i&2].players);
      assert.equal(Math.floor(r.players.indexOf(k)/3),r.side);
      assert.equal(new Set(r.players).size,6);
      assert([0,1].includes(r.winner) && r.score[r.winner]>=11 && r.score[r.winner]>r.score[1-r.winner],k);
      assert.equal(r.sk,r.casts.length,k);
      assert.equal(r.sk,Object.values(r.labels).reduce((a,b)=>a+b,0),k);
      assert(r.casts.every(([,name,,cd])=>name.startsWith(actor.skill.name) && cd===24),k);
      if (!r.on) assert.equal(r.sk,0);
      (r.on?live:locked).push(r);
    }
    assert.deepEqual(batch[2].players,batch[0].players.slice(3).concat(batch[0].players.slice(0,3)));
    rows.push(...batch);
  }
  const games=live.length,seen=live.filter(r=>r.sk>0).length,casts=sum(live,'sk');
  const enabledWins=live.filter(win).length,lockedWins=locked.filter(win).length;
  for (const [field,v] of Object.entries({games,seen,casts,enabledWins,lockedWins})) assert.equal(v,exported[field],k);
  const plus=live.filter((r,i)=>win(r) && !win(locked[i])).length;
  const minus=live.filter((r,i)=>!win(r) && win(locked[i])).length;
  const scoreChanges=live.filter((r,i)=>r.score.some((v,j)=>v!==locked[i].score[j])).length;
  const marginChange=sum(live,margin)-sum(locked,margin);
  const note=seen ? '正常样本 '+seen+'/'+games+' 场触发，共 '+casts+' 次。' :
    '正常样本 '+games+' 场未观察到触发，需扩大阵容样本。';
  players[k]={name:actor.name,en:actor.en,role:actor.roleName,ovr:actor.ovr,peakTeam:actor.peakTeam,
    skill:actor.skill.name,route,condition:actor.skill.cond,effect:actor.skill.eff,status:seen?'实战已见':'待复测',note,
    games,seen,casts,enabledWins,lockedWins,plus,minus,scoreChanges,marginChange,labels:exported.labels,
    box:Object.fromEntries(['touches','fga','fg','pts','ast','reb','stl','blk','tov'].map(f=>[f,sum(live,f)]))};
}
const entries=Object.values(players),unseen=entries.filter(p=>!p.seen);
const combined=group=>Object.fromEntries(['games','seen','casts','enabledWins','lockedWins','plus','minus','scoreChanges','marginChange'].map(f=>[f,sum(group,f)]));
const total=combined(entries);
const byRoute=Object.entries(routeNames).map(([route,label])=>{
  const group=entries.filter(p=>p.route===route);
  return {route,label,actors:group.length,observed:group.filter(p=>p.seen>0).length,...combined(group)};
}).filter(r=>r.actors).sort((a,b)=>(a.seen/a.games)-(b.seen/b.games));
assert.equal(sum(byRoute,'actors'),entries.length);
const seconds=rows.map(r=>r.sec).sort((a,b)=>a-b);
const runtime={median:seconds[Math.floor(seconds.length/2)],max:seconds.at(-1),over400:seconds.filter(s=>s>400).length};
const pct=(n,d)=>(100*n/d).toFixed(1)+'%';
const summary={revision,pairs:result.pairs,actors:entries.length,observed:entries.length-unseen.length,
  matches:rows.length,runtime,...total,byRoute};
const file=(name,content)=>fs.writeFileSync(path.join(out,name),content+'\n');
for (const [name,data] of Object.entries({players,summary})) file(name+'.json',JSON.stringify(data,null,2));
const md=[
  '# 历史传奇球员 3v3 实战抽样',
  '',
  '版本 `'+revision+'`，'+entries.length+' 位历史传奇，'+rows.length+' 局。使用代表赛季的基础卡。每人 '+result.pairs+' 套阵容，每套换边两次出场，同侧同种子各打一场正常局和一场锁定专属冷却的对照局。对照保留体型、评分、打法、徽章和罚球数据。普通难度，11 分制，24 秒进攻时限。',
  '',
  '## 触发与胜负',
  '',
  '- '+summary.observed+' 名球员至少触发一次，'+unseen.length+' 名需复测。正常组 '+total.games+' 局中有 '+total.seen+' 局触发（'+pct(total.seen,total.games)+'），共 '+total.casts+' 次。锁定组触发 0 次。',
  '- 目标球队在正常组赢 '+total.enabledWins+' 局，锁定组赢 '+total.lockedWins+' 局。配对比分有 '+total.scoreChanges+' 次变化，其中开启后由负转胜 '+total.plus+' 次，由胜转负 '+total.minus+' 次。',
  '- 比赛时长中位数 '+runtime.median+' 秒，最长 '+runtime.max+' 秒。共 '+runtime.over400+' 局超过 400 秒，测试上限为 1,200 秒。所有计入场次均打到真实胜负。',
  '- 每人正常样本仅 '+(2*result.pairs)+' 场。未触发只说明本次未观察到，不代表技能失效。队友和对手来自固定陪测池，胜率不能直接代表天梯强度。',
  '',
  '## 按触发方式汇总',
  '',
  '| 触发方式 | 观察到的球员 | 触发场次 / 正常局 | 次数 | 正常胜 | 锁定胜 |',
  '|---|---:|---:|---:|---:|---:|',
  ...byRoute.map(r=>'| '+r.label+' | '+r.observed+' / '+r.actors+' | '+r.seen+' / '+r.games+' | '+r.casts+' | '+r.enabledWins+' | '+r.lockedWins+' |'),
  '',
  '防守与跑空路线计入同一冷却内实际发动的反击回体或接应，未把提示灯当成发动次数。',
  '',
  '## 待扩大样本的球员',
  '',
  ...byRoute.map(r=>({r,n:unseen.filter(p=>p.route===r.route).map(p=>p.name)})).filter(x=>x.n.length).map(({r,n})=>'- '+r.label+'（'+n.length+'）　'+n.join('、')),
  '',
  '逐人见 [球员明细](players.json)，配对比分和触发时间见 [原始数据](skill-samples/'+revision+'/)。统计汇总见 [summary.json](summary.json)。',
  '',
  '复跑命令',
  '',
  '```sh',
  'node qa/history-skills.cjs --engine /tmp/history-trials '+result.pairs+' 2',
  'node qa/history-skills-report.cjs /tmp/history-trials '+revision,
  '```',
  '',
  '引擎或阵容变动后，复核命令使用本次抽样打印的新版本号。'
];
file('summary.md',md.join('\n'));
console.log({revision,actors:summary.actors,observed:summary.observed,matches:summary.matches,runtime,...total});
