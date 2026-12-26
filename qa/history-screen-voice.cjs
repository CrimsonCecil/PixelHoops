// node qa/history-screen-voice.cjs
// 比较真实 MP3 帧。虚拟时钟只复测时序和选句，不用于判断听感。
const assert = require('node:assert/strict'), vm = require('node:vm');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = fs.existsSync(path.join(__dirname,'..','js/audio.js')) ? path.join(__dirname,'..') : process.cwd();
const read = f => fs.readFileSync(path.resolve(root, f));
const {load} = require(path.resolve(root,'qa/replay-record.cjs'));
const {game,PT,historyData} = load(null, () => .4, true);
const manifest = JSON.parse(read('vo/manifest.json'));
const book = JSON.parse(read('vo/requests/catalog.json'));
const own = manifest.voices.curry.court;
const inside = own.lines.cut, cut = manifest.voices.reaves.court.lines.cut;
const slice = (p,t) => read('vo/'+p.s).subarray(120*t.o,120*(t.o+t.n));
assert.equal(inside.t, '我切进去啦！');
assert.equal(crypto.createHash('sha256').update(slice(own,inside)).digest('hex'),
  'f1583142d3f3cbb5c31d0bee0eeeaf27f3ac4c3e9cbc4ddce09ae76dac9eebc0','请重听改动过的口令');
assert.equal(cut.t,'我切篮下了！');
assert.equal(crypto.createHash('sha256').update(slice(manifest.voices.reaves.court,cut)).digest('hex'),
  '13721a08ff7ce5b05433df7c8d7c634603b1fb4b06f4bf9eb847a408953f8904','请重听改动过的篮下口令');
let now=0;
const calls=[], ticks=new Map(), flush=()=>new Promise(setImmediate);
const node = options => ({connect(to){return to;}, ...options});
class AudioContext {
  state='running'; currentTime=0; sampleRate=24000;
  createGain(){return node({gain:{value:0,setValueAtTime(){},linearRampToValueAtTime(){},cancelScheduledValues(){}}});}
  createBuffer(){return {getChannelData:()=>new Float32Array(24000)};}
  createBufferSource(){return node({start(){calls.push(this);},stop(){this.onended?.();}});}
  decodeAudioData(b,done){done({data:Buffer.from(b),duration:b.byteLength/5000});}
}
const c=vm.createContext({PH:{game,PT},AudioContext,performance:{now:()=>now},
  setTimeout(f,n){ticks.set(f,now+n);return f;},clearTimeout(f){ticks.delete(f);},
  fetch:async url=>({ok:true,json:async()=>url.includes('catalog')?book:manifest,
    arrayBuffer:async()=>Uint8Array.from(read(url.split('?')[0])).buffer})});
c.window=c;
vm.runInContext(String(read('js/history-voice.js')),c);
const source=String(read(process.argv[2]||'js/audio.js'));
vm.runInContext(source.replace('PH.audio = {','PH.probe={voIdx,requestPool,get packs(){return voM;}}; PH.audio = {'),c);
const A=c.PH.audio,Q=c.PH.probe,context={from:1,to:0};
async function run(){
  const groups=new Map();
  await A.warmPickVoices(['hellismo01','hzhizhwa01','curry']);
  for(const [key] of historyData.cards){
    const pack=Q.packs[key];
    assert(pack.sharedHistory);
    const id=pack.voice+'|'+Q.requestPool(key,'roll')[1].join();
    if(!groups.has(id))groups.set(id,key);
  }
  const files=new Set([cut.f,'curry_court_cut.mp3',own.lines.roll.f,
    ...['pickComing','screenReady','roll','pop','open','call','corner'].flatMap(e=>book.shared[e])]);
  const lookup=new Map([...files].map(f=>[slice(Q.voIdx[f],Q.voIdx[f].it).toString('base64'),f]));
  const latest=()=>lookup.get(calls.at(-1).buffer.data.toString('base64'));
  const finish=async()=>{
    const b=calls.at(-1);now+=b.buffer.duration*1000+5;b.onended();await flush();
  };
  const emit=async(k,e,ctx=context)=>{
    const start=calls.length;
    assert(A.pickVoice(k,e,()=>true,ctx),k+' '+e);
    await flush();assert.equal(calls.length,start+1);
    const f=latest();assert(f,k+' '+e+' 未知录音');
    return f;
  };
  const voice=f=>Q.voIdx[f].voice;
  for(const key of groups.values()){
    for(const branch of ['roll','pop'])for(let i=0;i<2;i++){
      A.voStop();
      const k=i?'y'+game.ARCH[key].peakTeam+'_'+key:key;
      const opening=await emit(k,'pickComing'),v=voice(opening);
      if(['puck','umbriel'].includes(Q.packs[key].voice))assert.equal(v,Q.packs[key].voice);
      if(i) {
        const count=calls.length;
        now+=120;assert(A.pickVoice(k,'screenReady',()=>true,context));await flush();
        assert.equal(calls.length,count);await finish();assert.equal(calls.length,count+1);
      } else {
        await finish();now+=150;await emit(k,'screenReady');
      }
      assert.equal(voice(latest()),v);await finish();
      const f=await emit(k,branch);
      assert.equal(voice(f),v,k+' 同一次掩护换声');
      assert(book.shared[branch].includes(f)||branch==='roll'&&f===inside.f);
      await finish();
    }
  }
  for(const [gap,ctx] of [[700,context],[0,{from:1,to:2}],[0,{from:2,to:0}]]){
    A.voStop();await emit('hellismo01','pickComing');await finish();now+=gap;
    assert(book.shared.roll.includes(await emit('hellismo01','roll',ctx)),'不沿用其他席位或过期的预告');await finish();
  }
  A.voStop();
  assert.equal(await emit('hzhizhwa01','open'),'curry_court_open.mp3');await finish();
  assert.equal(voice(await emit('hzhizhwa01','pickComing')),'puck','接应后保留前一句音色');await finish();
  assert.equal(await emit('hzhizhwa01','roll'),inside.f);await finish();
  A.voStop();assert.equal(await emit('curry','roll'),own.lines.roll.f,'现有私人录音不变');await finish();
  A.voStop();assert.equal(await emit('hellismo01','screenReady'),own.lines.screen.f);await finish();
  assert.equal(await emit('hellismo01','roll'),inside.f);await finish();
  for(const k of ['hbateeme01','hzhizhwa01'])for(let i=0;i<3;i++){
    A.voStop();const ready=voice(await emit(k,'screenReady'));await finish();
    const roll=await emit(k,'roll');assert.equal(voice(roll),ready);await finish();
    if(k==='hbateeme01')assert.equal(roll,cut.f);
  }
  const n=calls.length;assert(!A.pickVoice('hellismo01','pickComing',()=>false,context));
  await flush();assert.equal(calls.length,n);
  console.log('PASS',groups.size,'voice/role groups,',historyData.cards.length,'historical identities,',calls.length,'audio requests');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
