// node qa/history-voice.cjs [--browser] [--report <directory>]
// Verify actual audio routing against the approved Mandarin clips. No generation or file changes by default.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const root = path.resolve(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const manifest = require('../vo/manifest.json'), catalog = require('../vo/requests/catalog.json');
const accepted = require('./history-voice-lines.json');
const helper = read('js/history-voice.js'), source = read('js/audio.js');
const events = 'dunk three make ankle block steal taunt miss dom win hurt poster fall pin clutch hot stop rejected dropped posterized stolen'.split(' ');
const positions = ['控球后卫','得分后卫','小前锋','大前锋','中锋'];
const out = process.argv.includes('--report') ? path.resolve(process.argv[process.argv.indexOf('--report')+1]) : null;
const load = file => fs.readFileSync(path.join(root,'vo',file));
function validateAudio(index) {
  const digests = new Set();
  for (const [f,[voice,text,hash]] of Object.entries(accepted)) {
    const clip = index[f];
    assert.equal(clip?.voice,voice,f);
    assert.equal(clip.it.t,text,f);
    const { o,n } = clip.it;
    assert(!/[a-z0-9]|球衣|号位|几号|我是|湖人|勇士|公牛|费城|绿军/i.test(text),f);
    const bytes = load(clip.s).subarray(o*120,(o+n)*120);
    assert.equal(bytes.length,n*120,f);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),hash,'Re-audition '+f);
    digests.add(hash);
  }
  return digests.size;
}
async function verify() {
  const PH = {};
  const context = vm.createContext({PH,performance:{now:()=>1000},fetch:async url=>{
    assert(url.startsWith('vo/manifest.json')||url.startsWith('vo/requests/catalog.json'));
    return {ok:true,json:async()=>url.startsWith('vo/manifest') ? manifest : catalog};
  }});
  context.window=context;
  const loadScript = name => vm.runInContext(read('js/'+name+'.js'),context,{filename:name+'.js'});
  // Probe candidate lists at the existing selection point, before random choice or playback.
  const probe=source.replace('if (busy && !pri) return null;','return L.map(it=>it.f);')
    .replace('PH.audio = {','PH.probe={requestBook,requestPool,matchingReplies,voiceKey,contactTake,walkClip,voIdx,PICK_LINES,get packs(){return voM;}};PH.audio = {');
  vm.runInContext(helper,context);
  vm.runInContext(probe,context);
  await new Promise(resolve=>PH.audio.voWhenReady(resolve));
  const {audio,probe:Q} = PH;
  await Q.requestBook();
  const distinct=validateAudio(Q.voIdx);
  for(const script of ['tune','tape','ptype','render','roster','measurements','r5','r2k','history-data','history-skills','history','game']) loadScript(script);
  const A=PH.game.ARCH, contactCounts={};
  if(!Object.hasOwn(A,PH.history.eraRoster(PH.history.clubIds[0])[0])) PH.history.install(A);
  const {cards,clubs}=PH.historyData;
  const used = new Set(), packs = new Set(), castCounts={}, rows={};
  for (const row of cards) {
    const [key,full]=row;
    assert(!manifest.voices[key], 'Historical key collides with a recording '+key);
    const a=A[key],pack=Q.packs[key],take=Q.contactTake(key);
    assert.equal(a.legend,!!(row[13]&1));
    assert(['light','mid','low'].includes(take));
    contactCounts[take]=(contactCounts[take]||0)+1;
    assert(a.historical && pack?.sharedHistory && catalog.outcomes[pack.voice],key);
    assert(!pack.s);
    packs.add(pack);
    castCounts[pack.voice]=(castCounts[pack.voice]||0)+1;
    const entries=Object.values(pack.lines).flat();
    assert.equal(new Set(entries.map(it=>it.t)).size,entries.length,key+' repeats itself');
    for (const it of entries) {
      assert.equal(accepted[it.f]?.[0],pack.voice,key+' '+it.f);
      assert.equal(Q.voIdx[it.f].it,it);
      used.add(it.f);
    }
    const walk=Q.walkClip(key), reserved=new Set([walk.it.f]);
    assert.equal(walk.voice,pack.voice);
    const alternate=Q.walkClip(key,reserved);
    assert(accepted[alternate.it.f] && alternate.it.t!==walk.it.t,key+' duplicate walk');
    for (const ev of ['dom','taunt','taunt']) {
      const line=audio.voLine(key,ev,0,reserved);
      assert(line?.t && !reserved.has(line.f),key+' '+ev);
      reserved.add(line.f);
    }
    for (const ev of [...events,'contestStop','bodyDrive','bodyHold']) {
      const files=audio.vo(key,ev);
      assert(files?.length,key+' missing '+ev);
      for(const f of files) {
        assert.equal(Q.voIdx[f]?.voice,pack.voice,key+' '+ev);
        if(events.includes(ev)) assert(accepted[f],f);
      }
    }
    for (const kind of Q.PICK_LINES) {
      const [exact,common]=Q.requestPool(key,kind);
      assert(exact.length || common.length,key+' '+kind);
    }
    const [,coming]=Q.requestPool(key,'pickComing'), [,ready]=Q.requestPool(key,'screenReady');
    for (const f of coming) {
      const voice=Q.voIdx[f].voice, matches=ready.filter(id=>Q.voIdx[id].voice===voice);
      const backup=(catalog.shared.screenReady || []).filter(id=>Q.voIdx[id]?.voice===voice);
      assert.deepEqual(Array.from(Q.matchingReplies(ready,voice,'screenReady')),
        Array.from(matches.length ? matches : backup.length ? backup : ready),key);
      assert.equal(Q.matchingReplies(ready,'no-such-voice','roll'),ready);
    }
    assert.equal(Q.matchingReplies(ready,null),ready);
    rows[key]={voice:pack.voice,contact:take,positions:entries.length,first:pack.lines.walk[0].f,
      files:entries.map(i=>i.f),milestone:!!a.legend};
  }
  // 两人入场加三对开场对答。即使六名球员恰好同一音色，也要有八句不重复的候选。
  for (const cast of Object.keys(castCounts)) {
    const members=Object.keys(rows).filter(k=>rows[k].voice===cast);
    for (let i=0;i<members.length;i++) {
      const ids=Array.from({length:6},(_,j)=>members[(i+j)%members.length]), reserved=new Set();
      for(const k of ids.slice(0,2)) reserved.add(Q.walkClip(k,reserved).it.f);
      ids.forEach((k,j)=>{
        const line=audio.voLine(k,j%2?'taunt':'dom',i+j,reserved);
        assert(line,cast+' 3v3 '+k);reserved.add(line.f);
      });
      assert.equal(new Set(Array.from(reserved,f=>Q.voIdx[f].it.t)).size,8);
    }
  }
  assert.equal(used.size,Object.keys(accepted).length);
  assert.equal(Object.keys(Q.packs).length,Object.keys(manifest.voices).length);
  for (const [key,v] of Object.entries(manifest.voices)) assert.equal(Q.packs[key],v,'existing pack '+key);
  // 仅季后赛出场及新注册球员可能没有常规赛数据。主包只跟随身份和身形，赛季版应始终回到原卡。
  const testKey = '__postseason_only__', seasonKey = 'y2009SAS_' + testKey;
  assert(!A[testKey] && !A[seasonKey] && !Q.packs[testKey]);
  A[testKey] = {key:testKey,historical:true,h:1.89,pos:'控球后卫'};
  Object.defineProperty(A,seasonKey,{value:{key:seasonKey,baseKey:testKey},configurable:true});
  const pack = Q.packs[testKey];
  assert(pack?.sharedHistory && Q.walkClip(testKey)?.it?.f);
  assert.equal(Q.walkClip(seasonKey)?.it.f,Q.walkClip(testKey).it.f);
  for(const ev of events) {
    const original=audio.vo(testKey,ev);
    assert(original?.length && original.every(f=>accepted[f]?.[0]===pack.voice),ev);
    assert.deepEqual(audio.vo(seasonKey,ev),original,ev);
  }
  delete A[seasonKey]; delete A[testKey];
  assert(!Q.packs[testKey]);
  let variants=0;
  for (const [club,players] of Object.entries(clubs)) for (const [baseKey] of players) {
    const key='y'+club+'_'+baseKey;
    assert.equal(A[key].baseKey,baseKey);
    assert.equal(Q.voiceKey(key),baseKey);
    assert.equal(audio.voLine(key,'dom',0)?.f,audio.voLine(baseKey,'dom',0)?.f,key);
    assert.equal(audio.voHas(key,'reply'),audio.voHas(baseKey,'reply'),key);
    assert.equal(Q.walkClip(key)?.it.f,Q.walkClip(baseKey)?.it.f,key);
    for(const ev of ['make','three','bodyDrive','win']) {
      const orig=audio.vo(baseKey,ev), copy=audio.vo(key,ev);
      assert(orig?.length || ev==='three',baseKey+' missing '+ev);
      assert.deepEqual(copy,orig,key+' '+ev);
    }
    variants++;
  }
  const stats={players:cards.length,milestones:Object.values(rows).filter(r=>r.milestone).length,variants,approved:used.size,
    distinct,templates:packs.size,castCounts,contactCounts,bytes:Buffer.byteLength(helper),baseline:Object.keys(manifest.voices).length};
  if(process.argv.includes('--browser')) stats.chromium=await browserTest(cards);
  if(out) {
    fs.mkdirSync(out,{recursive:true});
    fs.writeFileSync(path.join(out,'history-voice.json'),JSON.stringify({stats,rows},null,2)+'\n');
  }
  console.log('PASS',JSON.stringify(stats));
}
async function browserTest(cards) {
  const {chromium}=require(process.env.PH_PLAYWRIGHT||'playwright');
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true});
  try {
    const page=await browser.newPage({serviceWorkers:'block'});
    await page.route('**/*',r=>{
      const u=new URL(r.request().url());
      if (u.origin!=='http://127.0.0.1') return r.abort();
      if (u.pathname==='/') return r.fulfill({body:'<!doctype html>',contentType:'text/html'});
      if (!u.pathname.startsWith('/vo/')) return r.abort();
      const file=u.pathname.slice(4);
      return r.fulfill({body:load(file),contentType:file.endsWith('.json')?'application/json':'audio/mpeg'});
    });
    await page.goto('http://127.0.0.1/');
    await page.addScriptTag({content:helper});
    await page.addScriptTag({content:source.replace('PH.audio = {','PH.readClip=voBuf; PH.isWarm=f=>!!voCache[f]; PH.audio = {')});
    await page.evaluate(()=>new Promise(resolve=>PH.audio.voWhenReady(resolve)));
    await page.mouse.click(4,4);
    return await page.evaluate(async ({cards,files,positions})=>{
      const ARCH={};
      for(const row of cards) ARCH[row[0]]={key:row[0],historical:true,h:row[5]*.0254,pos:positions[row[10]]};
      PH.game={ARCH};
      const A=PH.audio,first=cards[0][0],version='y2024TEST_'+first;
      ARCH[version]={key:version,baseKey:first};
      if(!A.ensure() || !await A.voPrepareWalk([first,version]).ready) throw Error('walk unavailable');
      if(!await A.voPreload([first,version,'hewingpa01'],true)) throw Error('warmup unavailable');
      const ankle=A.voLine('hewingpa01','ankle',0);
      if(!ankle || !PH.isWarm(ankle.f)) throw Error('ankle reply may cut off a cold voice clip');
      if(A.voLine(first,'dom',0)?.f!==A.voLine(version,'dom',0)?.f) throw Error('year key mismatch');
      let count=0;
      async function worker(){
        while(files.length){
          const f=files.pop(),buf=await PH.readClip(f);
          if(!buf || buf.numberOfChannels!==1 || !buf.getChannelData(0).some(x=>Math.abs(x)>.01)) throw Error(f);
          count++;
        }
      }
      await Promise.all(Array.from({length:5},worker));
      return count;
    },{cards,files:Object.keys(accepted),positions});
  } finally { await browser.close(); }
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
