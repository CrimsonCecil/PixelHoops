// node qa/audit-voice.cjs <output directory>   (PH_PLAYWRIGHT and CHROME_PATH optional)
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {inventory,decode,audio} = require('./audit-voice-decode.cjs');
const reviews = require('./audit-voice-listens.json');
const manifest = require('../vo/manifest.json'), book = require('../vo/requests/catalog.json');
const PH = require('./replay-record.cjs').load(), {ARCH,ROSTER} = PH.game;
const edits = require('../vo/requests/outcome-edits.json');
const out = path.resolve(process.argv[2] || 'artifacts/voice');
const count = rows => rows.reduce((a,k)=>{a[k]=(a[k]||0)+1;return a;},{});
const range = values => {
  const a=values.filter(Number.isFinite).sort((a,b)=>a-b);
  return a.length ? [a[0],a[Math.floor(a.length/2)],a.at(-1)] : [];
};
// Observe the actual candidates before random selection, Web Audio and the mixer.
// Mock only the local JSON fetch. Never modify the game file or open the network.
async function routing() {
  const ctx=vm.createContext({PH, performance:{now:()=>1000}, fetch:async url=>({
    ok:true, json:async()=>url.startsWith('vo/manifest') ? manifest : book
  })});
  ctx.window=ctx;
  const probe=audio
    .replace('if (busy && !pri) return null;', 'return L.map(it=>it.f);')
    .replace('PH.audio = {','PH.probe={requestBook,requestPool,requestRole,PICK_LINES,OUTCOME_LINES,CONTACT_OWN,CONTACT_TAKES,dunkFallLine,VO_FOUL};PH.audio = {');
  vm.runInContext(probe,ctx);
  await new Promise(resolve=>PH.audio.voWhenReady(resolve));
  await PH.probe.requestBook();
  if(!PH.audio.vo('jordan','make')?.length) throw Error('vo probe unavailable');
  return PH.probe;
}
async function main() {
  fs.mkdirSync(out,{recursive:true});
  require('./audit-voice-packs.cjs')();
  const inv=inventory(), {items,errors}=inv, probe=await routing(), A=PH.audio;
  const {data,sfx,version}=await decode(inv,out);
  const owners={}, byKey={}, samples=Object.keys(inv.unique).map(d=>data[d]);
  const broken = new Set(), changed=[], trims=[], heard=[];
  for(const i of Object.values(items)){
    if(i.k) (owners[i.digest] ||= new Set()).add(i.k);
    const m=data[i.digest];
    if(i.error || !m || m.error || m.channels!==1 || !(m.peak<1 && m.rms>-46.02) ||
        !i.f.startsWith('contact/') && Math.abs(m.ms-(inv.unique[i.digest].end-inv.unique[i.digest].o)/120*24)>25){
      errors.push('音频异常 '+i.f); broken.add(i.f);
    }
  }
  for(const [f,r] of Object.entries(reviews)){
    const base=f.match(/^base-(\w+)-(\w+)\.mp3$/);
    const edit=base && Object.entries(edits[base[1]]||{}).find(([e])=>e.toLowerCase()===base[2])?.[1];
    if(items[f]?.digest!==r.hash || items[f]?.text!==r.text || r.frames &&
       (book.clips[f]?.n!==r.frames || edit?.[4]?.playFrames!==r.frames)){
      changed.push(f); if(r.frames) errors.push('截点变更，请复听 '+f);
    } else { heard.push(f); if(r.frames) trims.push(f); }
  }
  const baseEvents='dunk three make ankle block steal taunt miss dom win hurt poster fall pin clutch hot stop rejected dropped posterized stolen'.split(' ');
  const events=['walk',...baseEvents,...probe.OUTCOME_LINES,...Object.keys(probe.VO_FOUL)];
  for(const k of ROSTER){
    const V=manifest.voices[k], a=ARCH[k];
    if(!V) { byKey[k]={status:'缺包',note:'无语音清单'}; errors.push(k+' 无语音清单'); continue; }
    const ids=Object.values(V.lines).flat().map(i=>i.f);
    const pool=new Set(ids), sources={}, clipsByEvent={}, absent=[], sharedFiles=[], casts=[], referenced=new Set();
    const add=f=>{ pool.add(f); referenced.add(f); };
    const record=(e,names)=>{
      clipsByEvent[e]=names||[];
      if(!names?.length){absent.push(e); sources[e]='缺句'; return;}
      names.forEach(add);
      const label=f=>{
        const i=items[f];
        if(!i) return '索引缺失';
        if(probe.VO_FOUL[e]===f) return '公共判罚';
        if(i.k===k) return owners[i.digest]?.size>1 ? '本包共用' : '本包独立';
        if(book.stars[k]?.[e.replace(/^call[.]/,'')]?.includes(f)) return '球星口令';
        return i.k ? '借用 '+i.k : '公共';
      };
      sources[e]=Array.from(new Set(names.map(label))).join('/');
      if(names.some(f=>items[f]?.voice && items[f].voice!==V.voice)) casts.push(e);
    };
    for(const e of events) record(e,A.vo(k,e));
    const contact=probe.CONTACT_OWN[k]||probe.CONTACT_TAKES[k.charCodeAt(0)%probe.CONTACT_TAKES.length];
    const breath='contact/'+contact+'.mp3';
    record('contactEffort',[breath]); record('dunkFall',[probe.dunkFallLine(k)?.f||breath]);
    const opener=a.intro||A.voHas(k,'intro')?'intro':'dom';
    const reply=a.intro?'intro':A.voHas(k,'reply')?'reply':'taunt';
    for(const [e,kind,j] of [['openTalk',opener,0],['replyTalk',reply,a.intro?1:0]]){
      const it=A.voLine(k,kind,j,new Set());
      record(e,it?[it.f]:[]);
    }
    for(const kind of probe.PICK_LINES){
      const [primary,secondary]=probe.requestPool(k,kind);
      record('call.'+kind,primary.length?primary:secondary);
      for(const f of secondary) pool.add(f);
    }
    for(const spot of ['elbow','high','seal','corner']) {
      const [primary,secondary]=probe.requestPool(k,'call',{open:true,spot});
      record('call@'+spot,primary.length?primary:secondary);
      for(const f of secondary) pool.add(f);
    }
    const invalid=[...pool].filter(f=>!items[f]||broken.has(f));
    for (const f of ids) if(owners[items[f]?.digest]?.size>1) sharedFiles.push(f);
    const measured=ids.map(f=>data[items[f]?.digest]).filter(Boolean);
    const leadRisk=ids.filter(f=>data[items[f]?.digest]?.before>-27);
    const leadPending=leadRisk.filter(f=>!heard.includes(f));
    const heardOwn=ids.filter(f=>heard.includes(f)), heardShared=[...referenced].filter(f=>!ids.includes(f)&&heard.includes(f));
    const trimmed=[...referenced].filter(f=>trims.includes(f));
    const calls=Object.keys(sources).filter(e=>e.startsWith('call.'));
    const tactOther=casts.filter(e=>e.startsWith('call.'));
    const alias=baseEvents.map(e=>sources[e]).find(s=>s.startsWith('借用 '));
    const pack=V.shared?'全共用基础包':V.lines.walk?'基础包':ids.length<=3?'开场包':'常规包';
    const status=invalid.length?'技术异常':absent.length?'缺事件台词':heardOwn.length===ids.length?'主包已听':heardOwn.length?'主包抽听':'主包待听';
    const note=[pack+' '+ids.length+' 句，跨包同录音 '+sharedFiles.length+' 句',
      invalid.length?'异常 '+invalid.join('、'):'解码通过',
      '主包已听 '+heardOwn.length+'/'+ids.length,
      absent.length?'缺 '+absent.join('、'):'',
      alias?'部分事件'+alias:'',
      leadRisk.length?'起音已听 '+(leadRisk.length-leadPending.length)+'/'+leadRisk.length+' 句':'',
      tactOther.length?'战术口令可能换音色 '+tactOther.length+' 类':''].filter(Boolean).join('。');
    byKey[k]={status,note,name:a.full,cast:V.voice,pack,shared:sharedFiles.length,clips:ids.length,technical:!invalid.length,
      rmsDb:range(measured.map(x=>x.rms)),lufs:range(measured.map(x=>x.lufs)),peak:range(measured.map(x=>x.peak)).at(-1),
      leadRisk,leadPending,heardOwn,heardShared,trimmed,missing:absent,invalid,events:sources,clipsByEvent,
      calls:calls.length,callRole:probe.requestRole(k),otherCast:casts,otherTactical:tactOther.length};
  }
  const rows=Object.values(byKey), tally=fields=>count(rows.flatMap(p=>p[fields]||[]));
  const n=fn=>rows.filter(fn).length;
  const human=rows.filter(p=>p.heardOwn?.length);
  const risk=rows.flatMap(p=>p.leadRisk||[]), pending=rows.flatMap(p=>p.leadPending||[]);
  const distinctHeard=new Set(heard.map(f=>items[f].digest)).size;
  const contacts=heard.filter(f=>f.startsWith('contact/')).map(f=>data[items[f].digest].rms);
  const missing=tally('missing'), sfBad=Object.keys(sfx).filter(k=>!(sfx[k]>0&&sfx[k]<1));
  const sum={roster:rows.length,paths:Object.keys(items).length,unique:samples.length,errors,broken:broken.size,missing,
    playersMissing:n(p=>p.missing?.length),shared:n(p=>p.shared),signature:Object.keys(book.stars).length,
    lead:n(p=>p.leadRisk?.length),other:n(p=>p.otherTactical>0),status:count(rows.map(p=>p.status)),
    heard:heard.length,changed,trims:trims.length,affected:n(p=>p.trimmed?.length),sfx:Object.keys(sfx).length,sfBad};
  console.log(JSON.stringify(sum));
  fs.writeFileSync(path.join(out,'voice.json'),JSON.stringify(byKey,null,2)+'\n');
  const fmt=arr=>arr.join(' / ');
  const proposed=heard.filter(f=>reviews[f].candidate);
  const fallback={three:['three'], steal:['steal'], ankle:['ankle','fall'],
    dunk:['dunk','poster'],block:['block','pin'],dom:['dom'],taunt:['taunt','stop']};
  const plan=proposed.map(f=>{
    const ev=reviews[f].candidate, {voice,text}=items[f];
    const n=rows.filter(p=>p.cast===voice && fallback[ev].some(e=>p.missing?.includes(e))).length;
    return {ev,voice,n,line:'| '+voice+' | '+fallback[ev].join(' / ')+' | '+n+' | '+text+' | '+f+' |'};
  }).sort((a,b)=>a.voice.localeCompare(b.voice)||a.ev.localeCompare(b.ev));
  const matched=rows.filter(p=>p.missing?.length && p.missing.every(e=>plan.some(x=>x.voice===p.cast&&fallback[x.ev].includes(e)))).length;
  console.log('candidate lines',plan.length,'matched missing players',matched);

  const lines=[
    '# 球员语音与共用音效核验','',
    '本地名单 '+rows.length+' 人，Chromium '+version+'。通过游戏 js/audio.js 的真实台词选择逻辑取候选，逐片解码。未连接线上服务器，没有模拟每人每场触发概率。',
    '',
    '## 检测范围','',
    '- 球员主包、站位与挡拆扩展、球场口令与对抗公共库、碰撞气声共 '+sum.paths+' 个播放位置，按 MP3 字节去重 '+samples.length+' 个。异常片段 '+broken.size+' 个。文件中未索引的填充或留空不算损坏。',
    '- 原始单声道响度按 24 kHz K 加权、400 毫秒块及门限估计。最低、中位、最高为 '+fmt(range(samples.map(x=>x.lufs)))+' LUFS。短于 400 毫秒的气声不算 LUFS。原始 RMS 为 '+fmt(range(samples.map(x=>x.rms)))+' dBFS，最大采样峰值 '+range(samples.map(x=>x.peak)).at(-1)+'。未测真峰值、扬声器或多人混音。',
    '- 以 qa/base-voices.cjs 为基准检查帧、时长、单声道、RMS 大于 0.005 及采样峰值小于 1。另标记播放跳过点前 20 毫秒 RMS 高于 −27 dBFS 的主包台词，涉及 '+sum.lead+' 人。共计 '+risk.length+' 个播放位置，待听 '+pending.length+' 个。此项提示试听，不能据此断定吞字。',
    '- 共用程序音效 '+sum.sfx+' 个，调用 mixRender 默认总线逐项离线渲染 3 秒。无输出或采样峰值超界 '+sfBad.length+' 个。球员共用这些音效。',
    '',
    '## 个人与公共映射','',
    '- '+n(p=>p.technical)+' 人所查语音可解码。'+sum.playersMissing+' 人至少一个比赛事件没有候选句。缺句不会破坏比赛，仍可能有动作音效。',
    '- 缺少的事件与人数为 '+Object.entries(missing).map(([k,v])=>k+' '+v).join('、')+'。建议先用合适的同音色中性台词补三分、抢断及晃倒，再补麦迪、纳什、汉密尔顿的扣篮和封盖，避免套用与动作不符的得分词。',
    '- '+sum.shared+' 人主包存在其他主包也收录的相同字节。独立文件只说明字节不同，无法证明专录。口令表为 '+sum.signature+' 人指定部分事件。'+sum.other+' 人至少一类战术口令可能使用别的预设音色。',
    '- 比赛正常播放前还有触发门槛。非排队得分、受撞和防守成功抽取 75%，普通投失抽取 35%。身体对抗全场间隔 2.2 秒，同人 4.5 秒。回放、演示、语音占用和迟到也可令候选不播。开场映射只测独立台词备选，实战会去重。',
    '',
    '## 听审与修订','',
    '- 对照历史试听记录，当前音频和字幕匹配 '+heard.length+' 条，按音频字节去重 '+distinctHeard+' 条。主包有直接试听记录的 '+human.length+' 人。其他球员即使调用听过的公共片段，主包仍标待听。所有试听均为 AI 听辨，未作人工验收。',
    '- 碰撞气声已听 '+contacts.length+' 个，原始 RMS 最低与最高相差 '+(contacts.length?(Math.max(...contacts)-Math.min(...contacts)).toFixed(2):'待测')+' dB。气声长短不同，需在重对抗和对话混音中另听，暂不按单项响度调低。',
    '- 试听记录以文件名及音频摘要核对，包含待选素材。跨包相同录音不会自动视作已听。共用结果、抽样主包和候选句均归入记录。',
    '- 共用结果句中 '+trims.length+' 条仅缩短目录中的帧数，复听未再听到下一句的残音。当前 '+sum.affected+' 人有对应比赛候选。投失已有自带或借用句，公共投失作为后备。',
    '- 两名新增轮换球员采用同音色共享句。德鲁·彼得森侧重接应与空位，泰里克·基偏快攻和急停。两套均逐句听过。台词本身有情绪变化，不代表真人声线。',
    '',
    '| 主包球员 | 已听 / 总句数 | 听辨记录 |','|---|---:|---|',
    ...human.map(p=>'| '+p.name+' | '+p.heardOwn.length+' / '+p.clips+' | '+reviews[p.heardOwn[0]].note+' |'),
    '','## 共用句尾复听','',
    '| 片段 | 字幕 | 保留帧 | 播放终点（毫秒） | 实际候选人数 |','|---|---|---:|---:|---:|',
    ...trims.map(f=>'| '+f+' | '+items[f].text+' | '+reviews[f].frames+' | '+reviews[f].frames*24+' | '+n(p=>p.trimmed?.includes(f))+' |'),
    '','## 待选中性台词，未接入比赛','',
    '按动作和预设音色逐句试听，优先避免明显队名、身份、球衣号码及特定位置。以下 '+plan.length+' 句可为 '+matched+' 人提供缺失事件候选。保留原球员的优先级，借用时仍需复核声线是否一致、单句重复及网络加载。晃人和跌倒共用进攻方的变向台词。隔扣和钉板分别参考普通扣篮和封盖。防成时的挑衅可沿用原有 stop 到 taunt 的规则。没有更改这些事件的运行逻辑。',
    '','| 预设音色 | 缺少的事件 | 潜在使用人数 | 试听台词 | 原片段 |','|---|---|---:|---|---|',
    ...plan.map(x=>x.line),
    '','## 复查方法','',
    '新增语音可执行 `node qa/audit-voice-packs.cjs` 在内存中重建，并核对片段字节和索引。可选目录参数会导出两套 MP3 和语音清单片段。公共台词的截点由 vo/requests/outcome-edits.json 中的编码帧数、播放帧数两项共同确认。切换 FFmpeg 版本后音频字节可能改变，届时应重新试听。',
    '',
    '设置 PH_PLAYWRIGHT 和 CHROME_PATH 或安装 Playwright 及 Chromium，从项目根目录执行 `node qa/audit-voice.cjs 输出目录`。voice.json 以球员键记录事件、可能换音色的口令、响度范围、缺句和抽听证据。voice-measures.json 是基于音频字节及浏览器版本的测量缓存。复听记录有变化 '+changed.length+' 条，技术错误 '+errors.length+' 条。',
    ...errors.map(e=>'- '+e),...changed.map(e=>'- 待重听 '+e)
  ];
  fs.writeFileSync(path.join(out,'voice.md'),lines.join('\n')+'\n');
  if(errors.length||sfBad.length)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
