// See audit-skill.cjs for sampling and command line. Read only whole, paired sets.
// PH_PREVIOUS may point to the previous 3v3-samples.zip containing after-1600.jsonl.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0);
const pct=(n,total)=>(100*n/total).toFixed(1)+'%';
const labels=xs=>{
  const counts={};
  for(const {labels} of xs)for(const [label,n] of Object.entries(labels))counts[label]=(counts[label]||0)+n;
  return counts;
};
const stats=xs=>({
  n:xs.length,coverage:sum(xs,x=>+(x.sk>0)),casts:sum(xs,x=>x.sk),labels:labels(xs),
  wins:sum(xs,x=>+(x.winner===x.side)),margin:sum(xs,x=>x.score[x.side]-x.score[1-x.side]),
  ...Object.fromEntries('touches holdSec readySec fga fg pts ast reb blk stl tov'.split(' ').map(k=>[k,+sum(xs,x=>x[k]).toFixed(2)]))
});
function paired(rows){
  const on=rows.filter(x=>x.on),off=rows.filter(x=>!x.on);
  const win=i=>i.winner===i.side;
  const changedScore=(x,i)=>x.score.join()!==off[i].score.join();
  const a=stats(on),b=stats(off);
  return {on:a,off:b,
    gained:on.filter((x,i)=>win(x)&&!win(off[i])).length,
    lost:on.filter((x,i)=>!win(x)&&win(off[i])).length,
    changedScore:on.filter(changedScore).length,
    changedWithoutCast:on.filter((x,i)=>!x.sk&&changedScore(x,i)).length};
}
const labelsText=obj=>Object.entries(obj).map(([k,v])=>k+' × '+v).join('、')||'—';
const descriptions={
  legacy:'共享传奇路线',custom:'独立判定',shot:'跳投模板',lay:'上篮模板',post:'背打模板',
  dunk:'扣篮模板',block:'封盖模板',steal:'抢断模板',all:'连续表现',reb:'篮板',seal:'卡位',relo:'接投'
};
// Route-level recommendations are tied to actual legacyAttack, legacyStop and pass logic.
const roles={
  lift:'比较迎防中投与变招后的急停，不用扣篮次数代替。',
  post:'区分勾手、背打与近筐普通出手，避免把所有篮下得分算作招牌动作。',
  pivot:'区分背身脚步、转身与受扰近筐出手。',
  bank:'补记斜侧中近投的出手点，核对是否真正打板。',
  range:'分开记录三分和关键中投，先核对空位三分是否足够。',
  elbow:'先检查肘区中投次数，再看投篮质量。',
  catch:'跑出空位的接球会占用接投冷却，建议分开显示接应与出手。',
  slash:'将冲刺终结与普通上篮分开计数。',
  finish:'确认终结动作区别，普通上篮也会满足此路线。',
  roll:'近框即可满足路线，名字里的顺下并非强制条件。',
  dish:'检查传球距离与接球队友空位，减少失误不等于助攻。',
  outlet:'长传不强制先抢到后场篮板，另记反击发起次数。',
  feed:'检查进攻落点，给内线的普通传球也能满足条件。',
  board:'核对争抢篮板后实际回体量，满体力不触发。',
  press:'区分外线干扰与抢断盖帽后的体力恢复。',
  wing:'区分侧翼封线与抢断盖帽后的体力恢复。',
  help:'区分协防干扰与抢断盖帽后的体力恢复。',
  paint:'区分禁区干扰与抢断盖帽后的体力恢复。'
};
const plans={
  curry:'11 分制需先蓄满两记三分，再等七米外三分。建议首记命中只给预告，另测无免防的接投奖励。',
  iverson:'分开统计双变向与破夹击。电脑已有专门试探决策，先优化真人时机提示。',
  rodman:'争板回体与二跳拨球分开记。保留争抢规则，给二跳机会独立提示，另测拼抢先占冷却的影响。',
  bwallace:'比较卡位与防守反击回体频次，避免把反击计为完成卡位。',
  kobe:'电脑已有专门的后仰选择。将后仰和急停的触发率分列。',
  tmac:'电脑已有专门的干拔选择。把高点干拔和迎防接投分开显示。',
  nash:'区分口袋传球与受压转移，先查挡拆下顺和空位传球机会。',
  rip:'区分绕掩护、空切和接应。核对跑空接球是否先占主招冷却。',
  rallen:'区分退角、接投和无球接应。核对接应是否先占主招冷却。',
  mutombo:'区分实际盖帽和增加干扰，避免将护筐提示算作盖帽。',
  carter:'分别核对风车、对抗起飞、滞空上篮，避免以扣篮命中代替。',
  yao:'区分低位高举与勾手，优先给低位进攻提示。',
  shaq:'保留背打准备时间，单独检验不可封盖与必进叠加的收益。',
  kyrie:'对照电脑连招与人工连续输入，核对强制倒地与后续投篮双重收益。',
  draymond:'优先检查必掏与常规抢断上限的差异，保留护球反制，不要先缩短冷却。',
  tatum:'统计两类成功事件的组合与实际增益时长，检查多属性同时增长。',
  edwards:'按起跳时最近防守人距离小于 1.6 米计，核对必进与免封盖的收益。',
  giannis:'核对起跳距离、蓄力和体力对必进扣篮的限制。',
  mitchell:'核对冲刺起跳点与体力，再检验必进扣篮的强度。',
  barkley:'分开看空路滑翔与前场篮板补扣。',
  ginobili:'先看欧洲步实际启动次数，再查是否满足错拍。',
  luka:'核对贴防后撤、落点和一秒内接三分的完整动作链。',
  brunson:'检查赛点或读秒时是否有球，再统计中距离后仰和转身。',
  sga:'核对变招后中距离急停的频率与免干扰收益。',
  jbrown:'上篮结算清零干扰，先核对额外免盖帽与绿区放宽的叠加强度。',
  cade:'上篮结算清零干扰，先核对额外免盖帽与绿区放宽的叠加强度。',
  trae:'先看变招后七米五外急停、后撤三分的选择率。',
  haliburton:'检查远距离三分的出手机会，五对五长传另算。',
  kawhi:'重度贴防与中距离后仰须同时满足，先检查电脑是否主动避开。',
  durant:'检查受扰中投是否让位于空位出手或传球。',
  booker:'检查受扰急停与后撤三分机会，避免要求电脑强投。',
  harden:'先统计后撤步落点，普通三分不能触发。',
  lebron:'先核对落后距离、追上起跳与手碰球的分步机会。',
  ad:'先核对落后距离、追上起跳与手碰球的分步机会。'
};
const base={block:'分列近框出手、封盖起跳和手碰球的次数。',post:'先核对低位接球、背打时长和指定动作。'};
module.exports=function report({PH,revision,out,file,count,offset}) {
  // The audit may be run against a pinned revision while the roster is still expanding.
  // In that case, allow a live roster overlay only when all trial players retain the same behavior.
  const live=process.env.PH_LIVE_ROSTER?require('./replay-record.cjs').load():PH;
  const {game:{ARCH,ROSTER},PT,B5,RX}=live;
  const players={}, rows=[], matchIds=new Set(), old=process.env.PH_PREVIOUS
    ? execFileSync('unzip',['-p',path.resolve(process.env.PH_PREVIOUS),'after-1600.jsonl'],{encoding:'utf8'})
        .trim().split('\n').map(x=>JSON.parse(x)):[];
  const refKey=r=>[r.key,r.seed,r.side,...r.players].join('/');
  const oldMap=new Map(old.map(r=>[refKey(r),r]));
  for(const key of ROSTER) {
    const a=ARCH[key],s=a.skill,passive=PT.of(a);
    const badges=a.badges||[], grades=Object.fromEntries(Object.entries(B5.tiersOf(a)).filter(([,v])=>v>0));
    const p=players[key]={name:a.name,full:a.full,team:a.team,pos:a.pos,tier:a.tier,ovr:a.ovr,
      passive:passive&&{id:passive.id,name:passive.name,desc:passive.desc},badges,grades,
      five:RX.skill5?.[key]||null,skill:s||null};
    if(!s) {
      p.status='无独立专属';
      p.note=(passive?passive.name+'被动':'未找到打法被动')+'，'+badges.length+' 枚常规徽章，'+Object.keys(grades).length+' 类团队徽章。'+
        (p.five?'另有五对五专属。':'')+'无三对三独立专属，不计入零触发。';
      continue;
    }
    const sample=[];
    for(let j=offset;j<offset+count;j++){
      const f=file(key,j),batch=fs.readFileSync(f,'utf8').trim().split('\n').map(x=>JSON.parse(x));
      assert.equal(batch.length,4,f);
      batch.forEach((x,i)=>{
        assert.equal(x.revision,revision);assert.equal(x.key,key);
        assert.equal(x.pair,j);assert.equal(x.side,i>>1);assert.equal(x.on,i%2===0);
        assert.equal(x.seed,batch[0].seed);assert.deepEqual(x.players,batch[i&2].players);
        assert.equal(x.sk,sum(Object.values(x.labels),n=>n));
        assert.equal(x.sk,x.casts.length);
        if(!x.on)assert.equal(x.sk,0);
        x.players.forEach(k=>matchIds.add(k));
      });
      assert.deepEqual(batch[0].players,batch[2].players.slice(3).concat(batch[2].players.slice(0,3)));
      sample.push(...batch);
    }
    rows.push(...sample);
    const {on,off,...pairedWins}=paired(sample);
    const mechanic=s.type||'custom',template=s.type==='legacy'?'共享传奇路线 '+s.route:
      ['shot','post','block','lay','dunk','steal'].includes(mechanic)&&!['yao','mutombo','barkley'].includes(key)
      ?descriptions[mechanic]:'独立判定';
    const rec=roles[s.route]||plans[key]||base[mechanic]||'按实际动作机会复查。';
    const usedPrimary=on.labels[s.name]||0;
    const status=on.coverage===0?'实战未触发':
      !usedPrimary?'仅见分支':on.coverage*4<=on.n?'低频待复核':'有触发';
    const prior=old.filter(x=>x.key===key);
    Object.assign(p,{template,mechanic,route:s.route||null,status,usedPrimary,revision,on,off,...pairedWins,recommendation:rec,
      history:prior.length?{n:prior.length,coverage:sum(prior,x=>+(x.sk>0)),casts:sum(prior,x=>x.sk),labels:labels(prior)}:null,
      note:s.name+'，'+template+'。'+on.n+' 场中 '+on.coverage+' 场触发，共 '+on.casts+' 次，同名主招 '+usedPrimary+
        ' 次。开启与冷却锁定时球队各胜 '+on.wins+'、'+off.wins+' 场。'+rec});
  }
  assert.equal(Object.keys(players).length,ROSTER.length);
  const resized=[];
  if(live!==PH) {
    // Cosmetic changes and localized descriptions never participate in simulation.
    function relevant(a){
      const skip=new Set('name full desc hair skin beard style band look face head _b5 _b5o ptype'.split(' '));
      const result=Object.fromEntries(Object.entries(a).filter(([k])=>!skip.has(k)));
      if(a.skill){const {cond,eff,...s}=a.skill;result.skill=s;}
      return JSON.parse(JSON.stringify(result));
    }
    for(const k of matchIds){
      const before=relevant(PH.game.ARCH[k]),now=relevant(ARCH[k]);
      if(before.h!==now.h){
        resized.push(k);
        players[k].trialHeight=before.h;players[k].currentHeight=now.h;
        delete before.h;delete now.h;
      }
      assert.deepEqual(now,before,'trial player changed '+k);
    }
  }
  const all=Object.values(players),sk=all.filter(p=>p.skill),none=all.filter(p=>!p.skill);
  const active=p=>p.team!=='LEG';
  const groups=[['现役专属',sk.filter(active)],['传奇原有专属',sk.filter(p=>!active(p)&&p.mechanic!=='legacy')],
    ['传奇共享路线',sk.filter(p=>p.mechanic==='legacy')],['全部',sk]];
  const table=groups.map(([name,list])=>{
    const ids=new Set(list),{on:a,off:b,gained,lost,changedWithoutCast}=paired(rows.filter(r=>ids.has(players[r.key])));
    return '| '+[name,list.length,a.n,a.coverage+' ('+pct(a.coverage,a.n)+')',a.casts,a.wins,b.wins,gained,lost,changedWithoutCast].join(' | ')+' |';
  });
  const ordered=sk.slice().sort((a,b)=>a.on.coverage-b.on.coverage||a.on.casts-b.on.casts);
  const names=ps=>ps.map(p=>p.full).join('、')||'无';
  const history=rows.filter(r=>r.on&&oldMap.has(refKey(r)));
  const beyond=history.filter(r=>r.sk!==oldMap.get(refKey(r)).sk);
  const changed=history.filter(r=>r.score.join()!==oldMap.get(refKey(r)).score.join());
  const report=[
    '# 球员专属与三对三对照',
    '',
    '引擎指纹 `'+revision+'`。共 '+all.length+' 人，其中 '+sk.length+' 人有三对三比赛专属，'+none.length+
      ' 人无独立专属。'+all.filter(p=>p.passive).length+' 人有打法被动。无专属的球员中，'+
      none.filter(p=>!p.badges.length&&!Object.keys(p.grades).length).length+' 人也没有常规或团队徽章。'+
      all.filter(p=>p.five).length+' 人在五对五还有单独的团队专属，本轮未测五对五。',
    '',
    sk.filter(p=>p.mechanic==='legacy').length+' 名传奇共用 '+new Set(sk.map(p=>p.route).filter(Boolean)).size+
      ' 类动作判定。名字独立不能说明效果独立。例如低位路线包含普通近筐出手，顺下路线只查近筐，接应路线可能在接球时已消耗冷却。',
    '',
    ...(resized.length?['本轮比赛保留校准前的身高，挂载清单按最新名单读取。参赛人员中有 '+resized.length+
      ' 人在校准后身高改变，分别为 '+resized.map(k=>players[k].full).join('、')+'。旧版胜负不能用作新版身高校准后的结果。','']:[]),
    '## 配对实战',
    '',
    '每人 '+count+' 组阵容，每组固定随机种子换边，再将受测球员冷却锁定复跑。'+rows.length+
      ' 局均使用三对三实战引擎，电脑对电脑，中等难度，先到 11 分，24 秒进攻。统计只计受测者。每场重建引擎，不预设发动。',
    '',
    '| 分组 | 人数 | 正常场次 | 发动场次 | 发动次数 | 正常胜 | 锁定胜 | 开启后由负转胜 | 由胜转负 | 未发动仍改比分 |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...table,
    '',
    '比分差异包含电脑选择的变化。艾弗森、科比、麦迪有冷却就绪时的定向决策，库里蓄满后也会改变选投。锁定冷却会一并影响选择。每人只有 '+
      count*2+' 场正常对局，换边共享阵容，不能把胜差直接归因于技能强度，也不能当作玩家触发率。',
    '',
    '**未见任何发动**　'+names(ordered.filter(p=>!p.on.casts)),
    '',
    '**只见分支标签**　'+names(ordered.filter(p=>p.on.casts&&!p.usedPrimary)),
    '',
    '同名主招按引擎记录的标签统计。其他标签包括接应、回体与补充招式。同名标签本身不能证明出现专属动作或产生等额收益。就绪提示时长也不等于满足全部判定的时间。',
    '',
    '## 重要复核',
    ''
  ];
  const traces=[],dossier=[];
  for(const [key,p] of Object.entries(players)){
    if(!p.on||p.on.casts>0)continue;
    const paths=Array.from({length:count},(_,i)=>file(key,offset+i).replace('.jsonl','.trace'));
    if(!paths.every(f=>fs.existsSync(f)))continue;
    const batch=paths.flatMap(f=>fs.readFileSync(f,'utf8').trim().split('\n').map(x=>JSON.parse(x)));
    assert.deepEqual(batch.map(({audit,...x})=>x),rows.filter(x=>x.key===key&&x.on));
    traces.push(...batch);
    const shots=batch.flatMap(x=>x.audit.shots),n=f=>shots.filter(f).length,
      zone=n(s=>s.zone),form=n(s=>s.form),combined=n(s=>s.form&&s.zone);
    let note;
    if(['lebron','ad'].includes(key)) {
      const jumps=sum(batch,r=>r.audit.chaseJumps),contacts=batch.flatMap(r=>r.audit.hits).filter(x=>x.chase).length;
      note='就绪提示共 '+p.on.readySec+' 秒，带追身标记起跳 '+jumps+' 次，进入追帽触球判定 '+contacts+' 次。优先提供追防反馈，避免加大必盖范围。';
    } else if(key==='curry') {
      note=shots.length+' 次投篮动作中有 '+n(s=>s.three)+' 次三分，'+n(s=>s.three&&s.d>=7)+' 次在七米外，'+n(s=>s.ready)+' 次起手前已蓄满。建议只在短局给第一记命中增加蓄力反馈。';
    } else if(p.mechanic==='post') {
      note=shots.length+' 次投篮动作中有 '+n(s=>s.postOk)+' 次背打准备充分，'+form+' 次动作匹配，两者同时满足 '+n(s=>s.postOk&&s.form)+' 次。先观察低位接球后的转身和后仰选择。';
    } else {
      const gate=({contest:'干扰达到 30%',clutch:'处于关键时刻',move:'变招后 0.85 秒内'})[p.skill.trig];
      note=shots.length+' 次投篮动作中有 '+zone+' 次位置合适，'+combined+' 次同时匹配动作，其中 '+n(s=>s.zone&&s.form&&s.move)+' 次还满足'+gate+'。'+p.recommendation;
    }
    p.analysis=note;
    dossier.push('- **'+p.name+'**　'+note);
  }
  if(traces.length){
    fs.writeFileSync(path.join(out,'skill-traces.jsonl'),traces.map(r=>JSON.stringify(r)).join('\n')+'\n');
    report.push('### 未发动球员的动作复查','',
      '逐帧复跑 '+traces.length+' 场，校验每场阵容、比分、技术统计及发动记录一致。这里统计跳投起手，包括后续取消的动作，不含上篮和扣篮。动作与区域各自满足还不够，必须在同一次起手满足所有判定。见 [起手与触球记录](skill-traces.jsonl)。','',
      ...dossier,'','### 重点球员','');
  }
  if(process.env.PH_COMPARE){
    const version=process.env.PH_COMPARE;
    assert.match(version,/^[0-9a-f]{16}$/);
    const sample=rows.filter(x=>x.pair===offset);
    const after=Object.keys(players).filter(k=>players[k].on).flatMap(key=>{
      const next=path.join(out,'skill-samples',version,key+'-'+offset+'.jsonl');
      const batch=fs.readFileSync(next,'utf8').trim().split('\n').map(x=>JSON.parse(x));
      const check=x=>[x.key,x.seed,x.players,x.side,x.on,x.pair];
      assert.deepEqual(batch.map(check),sample.filter(x=>x.key===key).map(check));
      batch.forEach(x=>assert.equal(x.revision,version));
      players[key].calibrated={revision:version,...paired(batch)};
      return batch;
    });
    fs.writeFileSync(path.join(out,'skill-calibrated.jsonl'),after.map(r=>JSON.stringify(r)).join('\n')+'\n');
    const pre=paired(sample),post=paired(after);
    const diff=(f)=>sample.filter((r,i)=>f(r)!==f(after[i])).length;
    const different=sample.filter((r,i)=>r.on&&r.sk!==after[i].sk).length;
    const lines=['## 校准身高后复测','',
      '新版指纹 `'+version+'`。按每人第一组阵容、相同种子、换边和冷却对照复跑 '+after.length+' 场。与旧版同一组对照，正常样本中有发动的场次由 '+pre.on.coverage+'/'+pre.on.n+' 变为 '+post.on.coverage+'/'+post.on.n+'，胜场由 '+pre.on.wins+' 变为 '+post.on.wins+'。其中 '+different+' 场发动次数变化。开关两组共 '+diff(r=>r.score.join())+' 场比分变化，'+diff(r=>r.winner)+' 场胜方变化。校准与名单同步并行，结果只作版本回归检查。见 [复测记录](skill-calibrated.jsonl)。',''];
    report.splice(report.indexOf('## 重要复核'),0,...lines);
  }
  for(const k of ['iverson','rodman','kobe','tmac','rallen','rip','nash','draymond','kyrie','tatum','curry']) {
    const p=players[k];if(!p?.on)continue;
    report.push('- **'+p.name+'**　'+p.on.coverage+'/'+p.on.n+' 场出现，'+labelsText(p.on.labels)+
      '。开启和锁定冷却各胜 '+p.on.wins+'、'+p.off.wins+' 场。'+p.recommendation);
  }
  report.push('',
    '艾弗森的试探横移门槛 0.45 米/秒，距离小于 2.9 米。三人局若正面防守人距离小于 2.15 米、另一人在 2.65 米内，满足变向与防守方向条件后也可破夹击。两条路线共用 24 秒冷却。罗德曼的争板回体在篮板归属确定后判定，前场板或 2.2 米内有对手的后场板可回最多 5 点体力，短时降低传球误差，与二跳共用 8 秒冷却。',
    '',
    '詹姆斯与戴维斯的追帽就绪时有 1.2 倍追赶速度，起跳也可能得到额外速度。技能只在真正盖到球后计数。普通上篮、双方对抗差为零且其余系数为 1 时，成功触球并进入追帽分支后的判定率为 0.45 × 1.3 = 58.5%。它不代表整场盖帽概率，也不适用于禁区专属封盖。',
    '',
    '## 平衡建议',
    '',
    '1. 优先分开记录主招、接应、回体和二次机会。先解决提示与实际效果的错位。罗德曼可做分组测试，让普通拼抢短暂提示，保留二跳机会，避免增加额外篮板收益。',
    '2. 低频先查出手机会与动作选择。受扰投篮、后撤步、背打、落后追帽都有多个必要条件，电脑避开强投、选择传球或提前站好位置均会使它们少见。先加训练指引或轻量分支，将必进、必掏保留在严格门槛下。',
    '3. 传奇出手增益为 min(0.024, (1 − 原概率) × 0.08) × (1 − 干扰)，防守至多减 2 个百分点。部分现役技能直接免盖与清空干扰，另有必进扣篮、必掏球。优先做同位置同持球机会的强度对照。频繁的轻提示不能与一次强制结果等量比较。',
    '4. 本轮未改数值。建议下一轮按角色对齐阵容，分开收集真人与电脑操作，在多个难度核对主招发动、进攻回合净得分、失误和防守影响。要据此改强弱，先增加种子和对手数量。',
    '',
    '## 与早期传奇报告复核',
    ''
  );
  if(old.length) {
    report.push('旧包共 '+old.length+' 场，'+old.filter(r=>r.sk).length+' 场有发动，共 '+sum(old,r=>r.sk)+
      ' 次，球队获胜 '+old.filter(r=>r.winner===r.side).length+' 场。按人、种子、边位与阵容严格匹配到本轮 '+history.length+
      ' 场，发动次数不同的有 '+beyond.length+' 场，比分不同的有 '+changed.length+' 场。该对照用于检查旧结果能否沿用。','');
    for(const k of ['iverson','rodman','nash','rip']){
      const p=players[k],r=p?.history;if(!r)continue;
      report.push('- '+p.name+'旧包 '+r.coverage+'/'+r.n+' 场出现，'+labelsText(r.labels)+'。');
    }
  } else report.push('本次未提供早期样本包。');
  report.push('','## 逐人结果','',
    '表中出手和就绪秒数均为正常场次合计。非同名标签列在发动明细中。就绪提示仅供查找操作窗口，部分技能没有就绪提示。','',
    '| 球员 | 类型 | 发动场次 | 次数 | 正常胜 / 锁定胜 | 出手 | 就绪秒 | 发动明细 | 下次核对 |',
    '|---|---|---:|---:|---:|---:|---:|---|---|');
  for(const p of ordered) {
    const a=p.on;
    report.push('| '+[p.full,p.template,a.coverage+'/'+a.n,a.casts,a.wins+' / '+p.off.wins,
      a.fga,a.readySec,labelsText(a.labels),p.recommendation].join(' | ')+' |');
  }
  report.push('','## 数据与复现','',
    '按球员键查询 [skill.json](skill.json)。完整比赛行见 [skill-matches.jsonl](skill-matches.jsonl)。每行包含双方阵容、随机种子、换边信息、受测者的开关状态、技术统计、提示时长、发动时间与标签。原始统计来自 js/game.js 的 fireSkill 和 js/team3.js 的比赛结算。三人局禁用 js/b5.js 的 sk5 团队专属。',
    '',
    '在对应版本运行以下命令即可重新抽样。复核早期传奇包时，为第二行设置 PH_PREVIOUS 环境变量指向原 3v3-samples.zip。'+
    (live!==PH?' 本次抽样固定旧引擎，汇总时通过 PH_LIVE_ROSTER=1 加载新名单，核对参赛球员除已标记的身高外，属性与技能判定配置相同。新增轮换没有进入比赛阵容。':''),
    '','```sh',
    (process.env.PH_REV?'PH_REV='+process.env.PH_REV+' ':'')+'node qa/audit-skill.cjs /tmp/hoops-audit '+count+' 4',
    (process.env.PH_REV?'PH_REV='+process.env.PH_REV+' ':'')+(live!==PH?'PH_LIVE_ROSTER=1 ':'')+'PH_REPORT=1 node qa/audit-skill.cjs /tmp/hoops-audit '+count,
    '```','');
  fs.writeFileSync(path.join(out,'skill-matches.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
  fs.writeFileSync(path.join(out,'skill.json'),JSON.stringify(players,null,2)+'\n');
  fs.writeFileSync(path.join(out,'skill.md'),report.join('\n'));
  console.log(report.slice(0,19).join('\n'));
};
